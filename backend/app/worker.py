from __future__ import annotations

import asyncio
import logging
import signal
from datetime import datetime, timezone

from app.config import SUPPORTED_ASSETS, SUPPORTED_HORIZONS, get_settings
from app.db.repository import RynexRepository
from app.market_data.service import MarketDataService
from app.ml.predictor import ModelInferenceService
from app.ml.trainer import train_asset_horizon_model
from app.models.schemas import SystemComponentHealth
from app.signals.engine import SignalGenerationEngine
from app.signals.outcomes import resolve_pending_outcomes

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("rynex.worker")


async def worker_loop() -> None:
    settings = get_settings()
    repo = RynexRepository(settings=settings)
    market_service = MarketDataService(repo=repo, settings=settings)
    predictor = ModelInferenceService(repo=repo, settings=settings)
    signal_engine = SignalGenerationEngine(repo, market_service, predictor, settings=settings)

    stream_task = asyncio.create_task(market_service.run_streaming_loop())

    async def periodic_signal_cycle() -> None:
        while True:
            try:
                now = datetime.now(timezone.utc)
                await market_service.refresh_all_quotes()
                for asset in SUPPORTED_ASSETS:
                    bars = repo.get_candles(asset.symbol, "1m", limit=500, only_closed=True)
                    if len(bars) >= 180:
                        for h in SUPPORTED_HORIZONS:
                            if repo.get_active_model_version(asset.symbol, h) is None:
                                try:
                                    train_asset_horizon_model(asset.symbol, h, bars, repo, settings)
                                except Exception as exc:
                                    logger.warning("Initial train skipped (%s %s): %s", asset.symbol, h, exc)
                            signal_engine.generate_or_get_locked_signal(asset.symbol, h, now=now)
                resolve_pending_outcomes(repo, now=now)
                repo.upsert_health(
                    SystemComponentHealth(
                        component="signal_worker",
                        status="DEV_MODE" if settings.dev_mode else "HEALTHY",
                        provider_name=market_service.provider.name,
                        last_heartbeat_at=now,
                        details={"storage": repo.storage_mode},
                    )
                )
            except Exception as exc:
                logger.exception("Signal cycle error: %s", exc)
            await asyncio.sleep(30)

    signal_task = asyncio.create_task(periodic_signal_cycle())

    stop_future = asyncio.get_running_loop().create_future()

    def _stop(*_: object) -> None:
        market_service.stop()
        if not stop_future.done():
            stop_future.set_result(None)

    for sig_name in ("SIGINT", "SIGTERM"):
        if hasattr(signal, sig_name):
            try:
                signal.signal(getattr(signal, sig_name), _stop)
            except Exception:
                pass

    try:
        await stop_future
    finally:
        stream_task.cancel()
        signal_task.cancel()


if __name__ == "__main__":
    asyncio.run(worker_loop())
