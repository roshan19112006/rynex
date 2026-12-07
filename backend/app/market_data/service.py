from __future__ import annotations

import asyncio
import json
import logging
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional

import pandas as pd
import websockets

from app.config import ASSET_BY_SYMBOL, SUPPORTED_ASSETS, AssetSpec, Settings, get_settings
from app.db.repository import RynexRepository
from app.market_data.provider import MarketDataProvider, build_market_data_provider
from app.models.schemas import CandleBar, LiveQuote, SystemComponentHealth

logger = logging.getLogger("rynex.market_data.service")


def resample_1m_candles(
    bars_1m: List[CandleBar],
    timeframe: str,
    minutes: int,
    now: Optional[datetime] = None,
) -> List[CandleBar]:
    """
    Aggregates strictly completed 1-minute candles into 5m / 10m / 15m completed bars.
    Guarantees zero future leakage and rejects partial/incomplete horizon windows.
    """
    if not bars_1m or minutes <= 1:
        return bars_1m

    now = now or datetime.now(timezone.utc)
    closed_1m = [b for b in bars_1m if b.is_closed and b.close_time <= now]
    if not closed_1m:
        return []

    rows = [
        {
            "open_time": b.open_time,
            "open": b.open,
            "high": b.high,
            "low": b.low,
            "close": b.close,
            "volume": b.volume,
            "provider": b.provider,
            "symbol": b.symbol,
        }
        for b in sorted(closed_1m, key=lambda x: x.open_time)
    ]
    df = pd.DataFrame(rows).drop_duplicates(subset=["open_time"], keep="last")
    df["bucket"] = df["open_time"].apply(
        lambda ts: ts.replace(
            minute=(ts.minute // minutes) * minutes, second=0, microsecond=0
        )
    )

    aggregated: List[CandleBar] = []
    for bucket_dt, group in df.groupby("bucket", sort=True):
        close_dt = bucket_dt + timedelta(minutes=minutes)
        if close_dt > now:
            # Never emit unclosed live horizon bar into indicator/prediction pipeline
            continue
        # Require majority of bucket minutes so sparse missing feeds don't create false bars
        if len(group) < max(1, minutes - 1):
            continue
        aggregated.append(
            CandleBar(
                symbol=str(group["symbol"].iloc[0]),
                timeframe=timeframe,  # type: ignore[arg-type]
                open_time=bucket_dt.to_pydatetime(),
                close_time=close_dt.to_pydatetime(),
                open=float(group["open"].iloc[0]),
                high=float(group["high"].max()),
                low=float(group["low"].min()),
                close=float(group["close"].iloc[-1]),
                volume=float(group["volume"].sum()),
                is_closed=True,
                provider=str(group["provider"].iloc[-1]),
            )
        )
    return aggregated


class MarketDataService:
    """
    Dedicated market data ingestion engine:
    - Fetches historical 1-minute OHLC bars from verified provider.
    - Streams live quotes via WebSocket with automatic exponential backoff reconnect.
    - Detects stale data, rejects invalid timestamps, deduplicates candles.
    - Reports DATA UNAVAILABLE rather than inventing prices when unconfigured.
    """

    def __init__(
        self,
        repo: RynexRepository,
        settings: Optional[Settings] = None,
        provider: Optional[MarketDataProvider] = None,
    ) -> None:
        self.repo = repo
        self.settings = settings or get_settings()
        self.provider = provider or build_market_data_provider(self.settings)
        self._stop_event = asyncio.Event()
        self._ws_connected = False
        self._minute_buckets: Dict[str, Dict[datetime, Dict[str, float]]] = defaultdict(dict)

    async def backfill_all_1m_candles(self, limit: int = 400) -> Dict[str, int]:
        counts: Dict[str, int] = {}
        tasks = [self._backfill_asset(asset, limit) for asset in SUPPORTED_ASSETS]
        results = await asyncio.gather(*tasks, return_exceptions=True)
        for asset, res in zip(SUPPORTED_ASSETS, results):
            if isinstance(res, Exception):
                logger.warning("Backfill failed for %s: %s", asset.symbol, res)
                counts[asset.symbol] = 0
            else:
                counts[asset.symbol] = int(res)
        return counts

    async def _backfill_asset(self, asset: AssetSpec, limit: int) -> int:
        bars_1m = await self.provider.fetch_1m_candles(asset, limit=limit)
        if not bars_1m:
            return 0
        written = self.repo.upsert_candles(bars_1m)
        now = datetime.now(timezone.utc)
        for tf, mins in (("5m", 5), ("10m", 10), ("15m", 15)):
            agg = resample_1m_candles(bars_1m, tf, mins, now=now)
            if agg:
                self.repo.upsert_candles(agg)
        return written

    async def refresh_all_quotes(self) -> List[LiveQuote]:
        tasks = [
            self.provider.fetch_live_quote(asset, self.settings.market_stale_seconds)
            for asset in SUPPORTED_ASSETS
        ]
        results = await asyncio.gather(*tasks, return_exceptions=True)
        quotes: List[LiveQuote] = []
        now = datetime.now(timezone.utc)
        fresh_count = 0

        for asset, res in zip(SUPPORTED_ASSETS, results):
            if isinstance(res, Exception):
                q = LiveQuote(
                    symbol=asset.symbol,
                    display_name=asset.display_name,
                    asset_class=asset.asset_class,
                    precision=asset.precision,
                    market_status="DEGRADED",
                    connection_status="DISCONNECTED",
                    provider=self.provider.name,
                    received_at=now,
                    is_stale=True,
                    data_age_seconds=None,
                )
            else:
                q = res
            if not q.is_stale and q.mid is not None:
                fresh_count += 1
            self.repo.upsert_quote(q)
            quotes.append(q)

        status = (
            "DEV_MODE"
            if self.provider.name == "DEV_MODE_SYNTHETIC"
            else ("UNAVAILABLE" if not self.settings.has_live_provider_credentials else (
                "HEALTHY" if fresh_count == len(SUPPORTED_ASSETS) else "DEGRADED"
            ))
        )
        latest_ts = max(
            (q.quote_timestamp for q in quotes if q.quote_timestamp is not None),
            default=None,
        )
        self.repo.upsert_health(
            SystemComponentHealth(
                component="market_data_worker",
                status=status,
                provider_name=self.provider.name,
                last_heartbeat_at=now,
                last_market_update_at=latest_ts,
                details={
                    "connected_instruments": fresh_count,
                    "total_instruments": len(SUPPORTED_ASSETS),
                    "ws_connected": self._ws_connected,
                    "dev_mode": self.settings.dev_mode,
                },
            )
        )
        return quotes

    def evaluate_quote_freshness(self, quote: Optional[LiveQuote], now: Optional[datetime] = None) -> LiveQuote:
        now = now or datetime.now(timezone.utc)
        if quote is None:
            raise ValueError("Quote cannot be evaluated when missing")
        if quote.quote_timestamp is None or quote.mid is None:
            quote.is_stale = True
            quote.connection_status = "UNAVAILABLE"
            quote.market_status = "UNAVAILABLE"
            return quote
        age_sec = max(0.0, (now - quote.quote_timestamp).total_seconds())
        quote.data_age_seconds = round(age_sec, 1)
        if age_sec > self.settings.market_stale_seconds:
            quote.is_stale = True
            quote.connection_status = "STALE"
            if quote.market_status not in ("CLOSED", "UNAVAILABLE"):
                quote.market_status = "DEGRADED"
        return quote

    async def run_streaming_loop(self) -> None:
        """
        Persistent background loop: maintains WebSocket quotes (Twelve Data)
        with automatic exponential backoff reconnect & periodic 1m candle sync.
        """
        backoff_sec = 2
        while not self._stop_event.is_set():
            try:
                await self.backfill_all_1m_candles(limit=400)
                await self.refresh_all_quotes()

                if (
                    self.settings.market_data_provider == "twelvedata"
                    and self.settings.twelvedata_api_key
                ):
                    await self._run_twelvedata_ws()
                    backoff_sec = 2
                else:
                    await asyncio.wait_for(self._stop_event.wait(), timeout=30.0)
            except asyncio.TimeoutError:
                continue
            except Exception as exc:
                self._ws_connected = False
                logger.warning("Market stream error (%s). Reconnecting in %ss", exc, backoff_sec)
                try:
                    await asyncio.wait_for(self._stop_event.wait(), timeout=float(backoff_sec))
                except asyncio.TimeoutError:
                    pass
                backoff_sec = min(backoff_sec * 2, 60)

    async def _run_twelvedata_ws(self) -> None:
        ws_url = f"wss://ws.twelvedata.com/v1/quotes/price?apikey={self.settings.twelvedata_api_key}"
        symbols = ",".join(a.twelvedata_symbol for a in SUPPORTED_ASSETS)
        async with websockets.connect(ws_url, ping_interval=20, ping_timeout=10) as ws:
            self._ws_connected = True
            await ws.send(json.dumps({"action": "subscribe", "params": {"symbols": symbols}}))
            while not self._stop_event.is_set():
                raw = await asyncio.wait_for(ws.recv(), timeout=45.0)
                msg = json.loads(raw)
                if msg.get("event") == "price" and "symbol" in msg and "price" in msg:
                    self._handle_ws_price_tick(msg)

    def _handle_ws_price_tick(self, msg: dict) -> None:
        sym = str(msg["symbol"]).upper()
        asset = ASSET_BY_SYMBOL.get(sym)
        if not asset:
            return
        price = round(float(msg["price"]), asset.precision)
        ts_val = msg.get("timestamp")
        tick_dt = (
            datetime.fromtimestamp(int(ts_val), tz=timezone.utc)
            if ts_val
            else datetime.now(timezone.utc)
        )
        now = datetime.now(timezone.utc)
        if tick_dt > now + timedelta(seconds=5):
            return
        bid = round(float(msg["bid"]), asset.precision) if msg.get("bid") else price
        ask = round(float(msg["ask"]), asset.precision) if msg.get("ask") else price
        spread = max(0.0, ask - bid) if msg.get("bid") and msg.get("ask") else None
        spread_pips = round(spread / asset.pip_size, 3) if spread is not None else None
        quote = LiveQuote(
            symbol=asset.symbol,
            display_name=asset.display_name,
            asset_class=asset.asset_class,
            precision=asset.precision,
            bid=bid,
            ask=ask,
            mid=price,
            spread=spread,
            spread_pips=spread_pips,
            market_status="24/7" if asset.asset_class == "Cryptocurrency" else "OPEN",
            connection_status="CONNECTED",
            provider="twelvedata_ws",
            quote_timestamp=tick_dt,
            received_at=now,
            is_stale=False,
            data_age_seconds=round(max(0.0, (now - tick_dt).total_seconds()), 1),
        )
        self.repo.upsert_quote(quote)

    def stop(self) -> None:
        self._stop_event.set()
