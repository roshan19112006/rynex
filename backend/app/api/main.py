from __future__ import annotations

import hmac
import logging
import time
from collections import defaultdict, deque
from datetime import datetime, timezone
from typing import Deque, Dict, Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware

from app.config import (
    HORIZON_MINUTES,
    SUPPORTED_ASSETS,
    SUPPORTED_HORIZONS,
    HorizonId,
    Settings,
    get_settings,
    resolve_asset,
)
from app.db.repository import RynexRepository
from app.indicators.strategies import StrategyMode
from app.market_data.service import MarketDataService, resample_1m_candles
from app.ml.predictor import ModelInferenceService
from app.ml.trainer import train_asset_horizon_model
from app.models.schemas import SystemComponentHealth
from app.signals.engine import SignalGenerationEngine
from app.signals.outcomes import compute_performance_analytics, resolve_pending_outcomes

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("rynex.api")

settings = get_settings()
repo = RynexRepository(settings=settings)
market_service = MarketDataService(repo=repo, settings=settings)
predictor = ModelInferenceService(repo=repo, settings=settings)
signal_engine = SignalGenerationEngine(
    repo=repo,
    market_service=market_service,
    predictor=predictor,
    settings=settings,
)


class InMemoryRateLimiter:
    def __init__(self, max_per_minute: int) -> None:
        self.max_per_minute = max(10, max_per_minute)
        self._hits: Dict[str, Deque[float]] = defaultdict(deque)

    def check(self, client_ip: str) -> None:
        now = time.monotonic()
        bucket = self._hits[client_ip]
        while bucket and now - bucket[0] > 60.0:
            bucket.popleft()
        if len(bucket) >= self.max_per_minute:
            raise HTTPException(status_code=429, detail="Rate limit exceeded. Try again shortly.")
        bucket.append(now)


rate_limiter = InMemoryRateLimiter(settings.rate_limit_rpm)


async def enforce_rate_limit(request: Request) -> None:
    ip = request.client.host if request.client else "unknown"
    rate_limiter.check(ip)


def verify_admin_token(authorization: Optional[str] = Header(default=None)) -> None:
    expected = settings.admin_token
    if not expected:
        raise HTTPException(
            status_code=503,
            detail="Admin authentication token (RYNEX_ADMIN_TOKEN) is not configured on backend.",
        )
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer admin token.")
    provided = authorization.removeprefix("Bearer ").strip()
    if not hmac.compare_digest(provided, expected):
        raise HTTPException(status_code=403, detail="Invalid admin token.")


app = FastAPI(
    title="RYNEX AI Quantitative Signal Backend",
    version="3.0.0",
    description="Real-time Forex & Crypto Signal API (5m / 10m / 15m) with XGBoost & Risk Governance",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.get("/health")
async def health_check() -> dict:
    now = datetime.now(timezone.utc)
    repo.upsert_health(
        SystemComponentHealth(
            component="api_server",
            status="DEV_MODE" if settings.dev_mode else "HEALTHY",
            provider_name=market_service.provider.name,
            last_heartbeat_at=now,
            details={"storage": repo.storage_mode, "dev_mode": settings.dev_mode},
        )
    )
    return {
        "status": "ok",
        "service": "rynex-backend",
        "storage": repo.storage_mode,
        "provider": market_service.provider.name,
        "dev_mode": settings.dev_mode,
        "timestamp": now.isoformat(),
    }


@app.get("/api/markets", dependencies=[Depends(enforce_rate_limit)])
async def get_markets() -> dict:
    return {
        "count": len(SUPPORTED_ASSETS),
        "horizons": list(SUPPORTED_HORIZONS),
        "instruments": [
            {
                "symbol": a.symbol,
                "display_name": a.display_name,
                "asset_class": a.asset_class,
                "precision": a.precision,
                "pip_size": a.pip_size,
                "max_spread_pips": a.max_spread_pips,
                "tradingview_symbol": a.tradingview_symbol,
                "trading_hours": a.trading_hours,
            }
            for a in SUPPORTED_ASSETS
        ],
    }


@app.get("/api/quotes", dependencies=[Depends(enforce_rate_limit)])
async def get_quotes(refresh: bool = Query(default=False)) -> dict:
    now = datetime.now(timezone.utc)
    if refresh or not repo.get_latest_quotes():
        await market_service.refresh_all_quotes()
    cached = repo.get_latest_quotes()
    quotes = []
    for asset in SUPPORTED_ASSETS:
        q = cached.get(asset.symbol)
        if q is None:
            q = await market_service.provider.fetch_live_quote(
                asset, settings.market_stale_seconds
            )
        else:
            q = market_service.evaluate_quote_freshness(q, now=now)
        quotes.append(q.model_dump(mode="json"))
    connected_count = sum(1 for q in quotes if q["connection_status"] == "CONNECTED")
    return {
        "count": len(quotes),
        "connected_count": connected_count,
        "provider": market_service.provider.name,
        "dev_mode": settings.dev_mode,
        "timestamp": now.isoformat(),
        "quotes": quotes,
    }


@app.get("/api/candles", dependencies=[Depends(enforce_rate_limit)])
async def get_candles(
    symbol: str = Query(default="EUR/USD"),
    timeframe: str = Query(default="1m"),
    limit: int = Query(default=180, ge=20, le=500),
) -> dict:
    asset = resolve_asset(symbol)
    if not asset:
        raise HTTPException(status_code=400, detail=f"Unsupported instrument: {symbol}")
    if timeframe not in ("1m", "5m", "10m", "15m"):
        raise HTTPException(status_code=400, detail="Supported timeframes: 1m, 5m, 10m, 15m")

    bars_1m = repo.get_candles(asset.symbol, timeframe="1m", limit=500, only_closed=True)
    if not bars_1m and (settings.has_live_provider_credentials or settings.dev_mode):
        await market_service.backfill_all_1m_candles(limit=400)
        bars_1m = repo.get_candles(asset.symbol, timeframe="1m", limit=500, only_closed=True)

    if timeframe == "1m":
        bars = bars_1m[-limit:]
    else:
        mins = HORIZON_MINUTES[timeframe]  # type: ignore[index]
        bars = resample_1m_candles(bars_1m, timeframe, mins)[-limit:]
    return {
        "symbol": asset.symbol,
        "timeframe": timeframe,
        "count": len(bars),
        "candles": [b.model_dump(mode="json") for b in bars],
    }


@app.get("/api/signals", dependencies=[Depends(enforce_rate_limit)])
async def get_signals(
    symbol: str = Query(default="EUR/USD"),
    horizon: Optional[HorizonId] = Query(default=None),
    strategy: StrategyMode = Query(default="auto"),
) -> dict:
    asset = resolve_asset(symbol)
    if not asset:
        raise HTTPException(status_code=400, detail=f"Unsupported instrument: {symbol}")

    # Refresh quote cache & settle any expired signals before issuing
    if not repo.get_latest_quotes():
        await market_service.refresh_all_quotes()
    if not repo.get_candles(asset.symbol, "1m", limit=60):
        await market_service.backfill_all_1m_candles(limit=400)
    resolve_pending_outcomes(repo)

    horizons_to_eval = (horizon,) if horizon else SUPPORTED_HORIZONS
    signals = {
        h: signal_engine.generate_or_get_locked_signal(
            asset.symbol, h, strategy_mode=strategy
        ).model_dump(mode="json")
        for h in horizons_to_eval
    }
    return {
        "symbol": asset.symbol,
        "strategy": strategy,
        "provider": market_service.provider.name,
        "dev_mode": settings.dev_mode,
        "signals": signals,
    }


@app.get("/api/signals/history", dependencies=[Depends(enforce_rate_limit)])
async def get_signal_history(
    symbol: Optional[str] = Query(default=None),
    horizon: Optional[HorizonId] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
) -> dict:
    sym_filter: Optional[str] = None
    if symbol:
        asset = resolve_asset(symbol)
        if not asset:
            raise HTTPException(status_code=400, detail=f"Unsupported instrument: {symbol}")
        sym_filter = asset.symbol

    resolve_pending_outcomes(repo)
    rows = repo.list_signals_with_outcomes(symbol=sym_filter, horizon=horizon, limit=limit)
    return {
        "count": len(rows),
        "history": [r.model_dump(mode="json") for r in rows],
    }


@app.get("/api/performance", dependencies=[Depends(enforce_rate_limit)])
async def get_performance(
    symbol: Optional[str] = Query(default=None),
    horizon: Optional[HorizonId] = Query(default=None),
) -> dict:
    sym_filter: Optional[str] = None
    if symbol:
        asset = resolve_asset(symbol)
        if not asset:
            raise HTTPException(status_code=400, detail=f"Unsupported instrument: {symbol}")
        sym_filter = asset.symbol

    resolve_pending_outcomes(repo)
    records = repo.list_signals_with_outcomes(symbol=sym_filter, horizon=horizon, limit=1000)
    analytics = compute_performance_analytics(records)
    return analytics.model_dump(mode="json")


@app.get("/api/system-health", dependencies=[Depends(enforce_rate_limit)])
async def get_system_health() -> dict:
    now = datetime.now(timezone.utc)
    components = repo.get_all_health()
    quotes = repo.get_latest_quotes()
    active_models = []
    for asset in SUPPORTED_ASSETS:
        for h in SUPPORTED_HORIZONS:
            m = repo.get_active_model_version(asset.symbol, h)
            if m:
                active_models.append(
                    {
                        "symbol": asset.symbol,
                        "horizon": h,
                        "version_tag": m["version_tag"],
                        "validation_accuracy": m.get("validation_accuracy"),
                    }
                )
    return {
        "timestamp": now.isoformat(),
        "storage_mode": repo.storage_mode,
        "supabase_configured": settings.is_supabase_configured,
        "provider": market_service.provider.name,
        "has_live_credentials": settings.has_live_provider_credentials,
        "dev_mode": settings.dev_mode,
        "connected_instruments": sum(
            1 for q in quotes.values() if q.connection_status == "CONNECTED"
        ),
        "total_instruments": len(SUPPORTED_ASSETS),
        "active_model_count": len(active_models),
        "active_models": active_models,
        "components": [c.model_dump(mode="json") for c in components],
    }


@app.post("/api/admin/model/retrain", dependencies=[Depends(verify_admin_token)])
async def retrain_models(
    symbol: Optional[str] = Query(default=None),
    horizon: Optional[HorizonId] = Query(default=None),
) -> dict:
    targets = [resolve_asset(symbol)] if symbol else SUPPORTED_ASSETS
    if any(t is None for t in targets):
        raise HTTPException(status_code=400, detail=f"Unsupported instrument: {symbol}")
    horizons = (horizon,) if horizon else SUPPORTED_HORIZONS

    await market_service.backfill_all_1m_candles(limit=450)
    reports = []
    errors = []
    for asset in targets:
        assert asset is not None
        bars = repo.get_candles(asset.symbol, "1m", limit=500, only_closed=True)
        for h in horizons:
            try:
                rep = train_asset_horizon_model(asset.symbol, h, bars, repo, settings=settings)
                reports.append(
                    {
                        "symbol": rep.symbol,
                        "horizon": rep.horizon,
                        "version_tag": rep.version_tag,
                        "validation_accuracy": rep.validation_accuracy,
                        "validation_log_loss": rep.validation_log_loss,
                        "brier_score": rep.brier_score,
                        "sample_count": rep.sample_count,
                        "walk_forward_folds": rep.walk_forward_folds,
                    }
                )
            except Exception as exc:
                errors.append({"symbol": asset.symbol, "horizon": h, "error": str(exc)})

    repo.upsert_health(
        SystemComponentHealth(
            component="ml_engine",
            status="HEALTHY" if reports else "DEGRADED",
            provider_name=market_service.provider.name,
            last_heartbeat_at=datetime.now(timezone.utc),
            active_model_version=reports[0]["version_tag"] if reports else None,
            details={"trained": len(reports), "errors": len(errors)},
        )
    )
    return {"trained": reports, "errors": errors}
