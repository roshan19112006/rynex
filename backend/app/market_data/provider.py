from __future__ import annotations

import logging
import math
from abc import ABC, abstractmethod
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional

import httpx
import numpy as np

from app.config import AssetSpec, Settings
from app.models.schemas import CandleBar, LiveQuote

logger = logging.getLogger("rynex.market_data.provider")


class MarketDataProvider(ABC):
    name: str = "unconfigured"

    @abstractmethod
    async def fetch_1m_candles(self, asset: AssetSpec, limit: int = 400) -> List[CandleBar]:
        raise NotImplementedError

    @abstractmethod
    async def fetch_live_quote(self, asset: AssetSpec, stale_threshold_sec: int) -> LiveQuote:
        raise NotImplementedError


def _market_status_for_asset(asset: AssetSpec, now: datetime) -> str:
    if asset.asset_class == "Cryptocurrency":
        return "24/7"
    wd = now.weekday()  # Mon=0..Sun=6
    hr = now.hour
    if wd == 5 or (wd == 4 and hr >= 22) or (wd == 6 and hr < 22):
        return "CLOSED"
    return "OPEN"


class UnavailableMarketProvider(MarketDataProvider):
    """Used when production credentials are absent — never invents prices."""

    name = "unconfigured"

    def __init__(self, reason: str = "Provider credentials missing") -> None:
        self.reason = reason

    async def fetch_1m_candles(self, asset: AssetSpec, limit: int = 400) -> List[CandleBar]:
        return []

    async def fetch_live_quote(self, asset: AssetSpec, stale_threshold_sec: int) -> LiveQuote:
        now = datetime.now(timezone.utc)
        return LiveQuote(
            symbol=asset.symbol,
            display_name=asset.display_name,
            asset_class=asset.asset_class,
            precision=asset.precision,
            market_status="UNAVAILABLE",
            connection_status="UNAVAILABLE",
            provider=f"DATA UNAVAILABLE ({self.reason})",
            received_at=now,
            is_stale=True,
            data_age_seconds=None,
        )


class TwelveDataProvider(MarketDataProvider):
    """Twelve Data REST & WebSocket adapter covering all 8 FX, XAU/USD & Crypto symbols."""

    name = "twelvedata"
    BASE_URL = "https://api.twelvedata.com"

    def __init__(self, api_key: str) -> None:
        self.api_key = api_key

    async def fetch_1m_candles(self, asset: AssetSpec, limit: int = 400) -> List[CandleBar]:
        now = datetime.now(timezone.utc)
        params = {
            "symbol": asset.twelvedata_symbol,
            "interval": "1min",
            "outputsize": min(max(limit, 30), 5000),
            "timezone": "UTC",
            "apikey": self.api_key,
        }
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(f"{self.BASE_URL}/time_series", params=params)
            resp.raise_for_status()
            payload = resp.json()

        values = payload.get("values")
        if not isinstance(values, list):
            if payload.get("status") == "error":
                logger.warning("TwelveData error for %s: %s", asset.symbol, payload.get("message"))
            return []

        bars: List[CandleBar] = []
        current_minute = now.replace(second=0, microsecond=0)
        for row in reversed(values):
            try:
                open_dt = datetime.strptime(row["datetime"], "%Y-%m-%d %H:%M:%S").replace(
                    tzinfo=timezone.utc
                )
                close_dt = open_dt + timedelta(minutes=1)
                o = round(float(row["open"]), asset.precision)
                h = round(float(row["high"]), asset.precision)
                l = round(float(row["low"]), asset.precision)
                c = round(float(row["close"]), asset.precision)
                v = float(row.get("volume") or 0.0)
                if h < max(o, c) or l > min(o, c) or open_dt > now:
                    continue
                bars.append(
                    CandleBar(
                        symbol=asset.symbol,
                        timeframe="1m",
                        open_time=open_dt,
                        close_time=close_dt,
                        open=o,
                        high=h,
                        low=l,
                        close=c,
                        volume=v,
                        is_closed=close_dt <= current_minute,
                        provider=self.name,
                    )
                )
            except Exception:
                continue
        return bars

    async def fetch_live_quote(self, asset: AssetSpec, stale_threshold_sec: int) -> LiveQuote:
        now = datetime.now(timezone.utc)
        params = {"symbol": asset.twelvedata_symbol, "apikey": self.api_key}
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(f"{self.BASE_URL}/quote", params=params)
                resp.raise_for_status()
                q = resp.json()
            if q.get("status") == "error" or "close" not in q:
                raise ValueError(q.get("message", "Invalid TwelveData quote response"))

            mid = round(float(q["close"]), asset.precision)
            ts_raw = q.get("timestamp")
            quote_ts = (
                datetime.fromtimestamp(int(ts_raw), tz=timezone.utc)
                if ts_raw
                else now
            )
            age_sec = max(0.0, (now - quote_ts).total_seconds())
            is_stale = age_sec > stale_threshold_sec
            prev_close = float(q["previous_close"]) if q.get("previous_close") else None
            change = round(mid - prev_close, asset.precision) if prev_close else None
            change_pct = (
                round(((mid - prev_close) / prev_close) * 100.0, 4)
                if prev_close and prev_close > 0
                else None
            )
            return LiveQuote(
                symbol=asset.symbol,
                display_name=asset.display_name,
                asset_class=asset.asset_class,
                precision=asset.precision,
                bid=mid,
                ask=mid,
                mid=mid,
                spread=None,
                spread_pips=None,
                daily_change=change,
                daily_change_pct=change_pct,
                market_status=_market_status_for_asset(asset, now) if not is_stale else "DEGRADED",
                connection_status="STALE" if is_stale else "CONNECTED",
                provider=self.name,
                quote_timestamp=quote_ts,
                received_at=now,
                is_stale=is_stale,
                data_age_seconds=round(age_sec, 1),
            )
        except Exception as exc:
            logger.warning("TwelveData quote failed for %s: %s", asset.symbol, exc)
            return LiveQuote(
                symbol=asset.symbol,
                display_name=asset.display_name,
                asset_class=asset.asset_class,
                precision=asset.precision,
                market_status="DEGRADED",
                connection_status="DISCONNECTED",
                provider=self.name,
                received_at=now,
                is_stale=True,
                data_age_seconds=None,
            )


class PolygonProvider(MarketDataProvider):
    """Polygon.io / Massive REST adapter for FX, XAU/USD, BTC/USD & ETH/USD."""

    name = "polygon"
    BASE_URL = "https://api.polygon.io"

    def __init__(self, api_key: str) -> None:
        self.api_key = api_key

    async def fetch_1m_candles(self, asset: AssetSpec, limit: int = 400) -> List[CandleBar]:
        now = datetime.now(timezone.utc)
        start_dt = now - timedelta(minutes=limit + 60)
        from_ms = int(start_dt.timestamp() * 1000)
        to_ms = int(now.timestamp() * 1000)
        url = (
            f"{self.BASE_URL}/v2/aggs/ticker/{asset.polygon_symbol}/range/1/minute/"
            f"{from_ms}/{to_ms}"
        )
        params = {"adjusted": "true", "sort": "asc", "limit": 5000, "apiKey": self.api_key}
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(url, params=params)
            resp.raise_for_status()
            payload = resp.json()

        results = payload.get("results") or []
        bars: List[CandleBar] = []
        current_minute = now.replace(second=0, microsecond=0)
        for row in results:
            open_dt = datetime.fromtimestamp(row["t"] / 1000.0, tz=timezone.utc).replace(
                second=0, microsecond=0
            )
            close_dt = open_dt + timedelta(minutes=1)
            o = round(float(row["o"]), asset.precision)
            h = round(float(row["h"]), asset.precision)
            l = round(float(row["l"]), asset.precision)
            c = round(float(row["c"]), asset.precision)
            v = float(row.get("v") or 0.0)
            if h < max(o, c) or l > min(o, c) or open_dt > now:
                continue
            bars.append(
                CandleBar(
                    symbol=asset.symbol,
                    timeframe="1m",
                    open_time=open_dt,
                    close_time=close_dt,
                    open=o,
                    high=h,
                    low=l,
                    close=c,
                    volume=v,
                    is_closed=close_dt <= current_minute,
                    provider=self.name,
                )
            )
        return bars[-limit:]

    async def fetch_live_quote(self, asset: AssetSpec, stale_threshold_sec: int) -> LiveQuote:
        now = datetime.now(timezone.utc)
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                if asset.asset_class == "Cryptocurrency":
                    pair = asset.symbol.replace("/", "-")
                    url = f"{self.BASE_URL}/v1/last/crypto/{pair.split('-')[0]}/{pair.split('-')[1]}"
                else:
                    base, quote = asset.symbol.split("/")
                    url = f"{self.BASE_URL}/v1/last_quote/currencies/{base}/{quote}"
                resp = await client.get(url, params={"apiKey": self.api_key})
                resp.raise_for_status()
                payload = resp.json()

            last = payload.get("last") or {}
            bid = last.get("bid")
            ask = last.get("ask")
            price = last.get("price")
            if bid is not None and ask is not None:
                mid = round((float(bid) + float(ask)) / 2.0, asset.precision)
                spread = max(0.0, float(ask) - float(bid))
                spread_pips = round(spread / asset.pip_size, 3)
            elif price is not None:
                mid = round(float(price), asset.precision)
                bid = mid
                ask = mid
                spread = None
                spread_pips = None
            else:
                raise ValueError("Missing price/bid/ask in Polygon response")

            ts_ms = last.get("timestamp")
            quote_ts = (
                datetime.fromtimestamp(ts_ms / 1000.0, tz=timezone.utc)
                if ts_ms
                else now
            )
            age_sec = max(0.0, (now - quote_ts).total_seconds())
            is_stale = age_sec > stale_threshold_sec
            return LiveQuote(
                symbol=asset.symbol,
                display_name=asset.display_name,
                asset_class=asset.asset_class,
                precision=asset.precision,
                bid=round(float(bid), asset.precision) if bid is not None else None,
                ask=round(float(ask), asset.precision) if ask is not None else None,
                mid=mid,
                spread=round(spread, asset.precision + 1) if spread is not None else None,
                spread_pips=spread_pips,
                market_status=_market_status_for_asset(asset, now) if not is_stale else "DEGRADED",
                connection_status="STALE" if is_stale else "CONNECTED",
                provider=self.name,
                quote_timestamp=quote_ts,
                received_at=now,
                is_stale=is_stale,
                data_age_seconds=round(age_sec, 1),
            )
        except Exception as exc:
            logger.warning("Polygon quote failed for %s: %s", asset.symbol, exc)
            return LiveQuote(
                symbol=asset.symbol,
                display_name=asset.display_name,
                asset_class=asset.asset_class,
                precision=asset.precision,
                market_status="DEGRADED",
                connection_status="DISCONNECTED",
                provider=self.name,
                received_at=now,
                is_stale=True,
                data_age_seconds=None,
            )


class DevSyntheticProvider(MarketDataProvider):
    """
    Explicitly labeled DEV ONLY provider used strictly when RYNEX_DEV_MODE=true
    and live provider keys are unavailable, for deterministic local pipeline tests.
    Never masked as production live data.
    """

    name = "DEV_MODE_SYNTHETIC"

    BASE_PRICES: Dict[str, float] = {
        "EUR/USD": 1.08420,
        "GBP/USD": 1.29850,
        "USD/JPY": 152.420,
        "XAU/USD": 2740.50,
        "AUD/USD": 0.65420,
        "USD/INR": 84.3800,
        "BTC/USD": 68420.00,
        "ETH/USD": 2640.00,
    }

    async def fetch_1m_candles(self, asset: AssetSpec, limit: int = 400) -> List[CandleBar]:
        now = datetime.now(timezone.utc).replace(second=0, microsecond=0)
        seed = sum(ord(ch) for ch in asset.symbol)
        rng = np.random.default_rng(seed)
        base = self.BASE_PRICES.get(asset.symbol, 100.0)
        vol_scale = 0.0005 if asset.asset_class == "Forex" else 0.0015
        bars: List[CandleBar] = []
        price = base
        for idx in range(limit, 0, -1):
            open_dt = now - timedelta(minutes=idx)
            close_dt = open_dt + timedelta(minutes=1)
            drift = math.sin(idx / 19.0) * vol_scale * 0.4
            ret = float(rng.normal(drift, vol_scale))
            o = round(price, asset.precision)
            c = round(max(asset.pip_size, o * (1.0 + ret)), asset.precision)
            wick = abs(float(rng.normal(0.0, vol_scale * 0.6))) * o
            h = round(max(o, c) + wick, asset.precision)
            l = round(max(asset.pip_size, min(o, c) - wick), asset.precision)
            bars.append(
                CandleBar(
                    symbol=asset.symbol,
                    timeframe="1m",
                    open_time=open_dt,
                    close_time=close_dt,
                    open=o,
                    high=h,
                    low=l,
                    close=c,
                    volume=round(float(rng.uniform(80, 900)), 2),
                    is_closed=True,
                    provider=self.name,
                )
            )
            price = c
        return bars

    async def fetch_live_quote(self, asset: AssetSpec, stale_threshold_sec: int) -> LiveQuote:
        now = datetime.now(timezone.utc)
        bars = await self.fetch_1m_candles(asset, limit=30)
        last = bars[-1]
        first = bars[0]
        spread = round(asset.pip_size * 1.2, asset.precision + 1)
        bid = round(last.close - spread / 2.0, asset.precision)
        ask = round(last.close + spread / 2.0, asset.precision)
        return LiveQuote(
            symbol=asset.symbol,
            display_name=asset.display_name,
            asset_class=asset.asset_class,
            precision=asset.precision,
            bid=bid,
            ask=ask,
            mid=last.close,
            spread=spread,
            spread_pips=round(spread / asset.pip_size, 3),
            daily_change=round(last.close - first.open, asset.precision),
            daily_change_pct=round(((last.close - first.open) / first.open) * 100.0, 4),
            market_status="DEGRADED" if not asset.asset_class == "Cryptocurrency" else "24/7",
            connection_status="CONNECTED",
            provider=self.name,
            quote_timestamp=now,
            received_at=now,
            is_stale=False,
            data_age_seconds=0.0,
        )


def build_market_data_provider(settings: Settings) -> MarketDataProvider:
    if settings.market_data_provider == "twelvedata" and settings.twelvedata_api_key:
        return TwelveDataProvider(settings.twelvedata_api_key)
    if settings.market_data_provider == "polygon" and settings.polygon_api_key:
        return PolygonProvider(settings.polygon_api_key)
    if settings.dev_mode:
        return DevSyntheticProvider()
    return UnavailableMarketProvider(
        reason=f"Missing API credentials for provider '{settings.market_data_provider}'"
    )
