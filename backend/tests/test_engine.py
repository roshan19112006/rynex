from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import List

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.config import ASSET_BY_SYMBOL, SUPPORTED_ASSETS, SUPPORTED_HORIZONS, Settings
from app.db.repository import RynexRepository
from app.indicators.calculator import bars_to_dataframe, compute_indicator_dataframe, extract_latest_snapshot
from app.market_data.provider import DevSyntheticProvider, UnavailableMarketProvider
from app.market_data.service import MarketDataService, resample_1m_candles
from app.ml.features import build_training_dataset
from app.ml.predictor import ModelInferenceService
from app.ml.trainer import train_asset_horizon_model
from app.models.schemas import CandleBar, LiveQuote, ModelPredictionOut, SignalOutcomeRecord, SignalRecord
from app.signals.engine import SignalGenerationEngine
from app.signals.outcomes import compute_performance_analytics, resolve_pending_outcomes


def _make_settings(tmp_path: Path, dev_mode: bool = False) -> Settings:
    s = Settings()
    s.local_db_path = tmp_path / "test_rynex.sqlite"
    s.artifacts_dir = tmp_path / "artifacts"
    s.dev_mode = dev_mode
    s.market_data_provider = "twelvedata"
    s.twelvedata_api_key = ""
    s.polygon_api_key = ""
    s.supabase_url = ""
    s.supabase_service_key = ""
    s.admin_token = "test-admin-secret-token-123456"
    s.market_stale_seconds = 120
    return s


def test_supported_eight_assets_and_three_horizons():
    expected = {"EUR/USD", "GBP/USD", "USD/JPY", "XAU/USD", "AUD/USD", "USD/INR", "BTC/USD", "ETH/USD"}
    assert {a.symbol for a in SUPPORTED_ASSETS} == expected
    assert len(SUPPORTED_ASSETS) == 8
    assert SUPPORTED_HORIZONS == ("5m", "10m", "15m")
    for asset in SUPPORTED_ASSETS:
        assert asset.twelvedata_symbol
        assert asset.polygon_symbol
        assert asset.tradingview_symbol
        assert asset.precision >= 2


def test_1m_to_5m_10m_15m_resampling_and_unclosed_exclusion():
    now = datetime(2026, 12, 7, 12, 17, 30, tzinfo=timezone.utc)
    start = datetime(2026, 12, 7, 12, 0, 0, tzinfo=timezone.utc)
    bars: List[CandleBar] = []
    for m in range(18):
        ot = start + timedelta(minutes=m)
        ct = ot + timedelta(minutes=1)
        bars.append(
            CandleBar(
                symbol="EUR/USD",
                timeframe="1m",
                open_time=ot,
                close_time=ct,
                open=1.08 + m * 0.0001,
                high=1.0805 + m * 0.0001,
                low=1.0795 + m * 0.0001,
                close=1.0802 + m * 0.0001,
                volume=100.0,
                is_closed=ct <= now,
                provider="test",
            )
        )

    b5 = resample_1m_candles(bars, "5m", 5, now=now)
    b10 = resample_1m_candles(bars, "10m", 10, now=now)
    b15 = resample_1m_candles(bars, "15m", 15, now=now)

    # 12:00..12:15 has 3 complete 5m bars; 12:15..12:20 is NOT closed at 12:17:30
    assert len(b5) == 3
    assert all(b.close_time <= now for b in b5)
    assert len(b10) == 1
    assert len(b15) == 1


def test_indicators_no_lookahead_leakage():
    synth = DevSyntheticProvider()
    bars = asyncio.run(synth.fetch_1m_candles(ASSET_BY_SYMBOL["EUR/USD"], limit=260))

    prefix_df = compute_indicator_dataframe(bars_to_dataframe(bars[:200]))
    full_df = compute_indicator_dataframe(bars_to_dataframe(bars))

    check_cols = ["ema_9", "ema_20", "ema_50", "ema_200", "rsi_14", "macd_hist", "atr_14", "bb_upper", "stoch_rsi_k"]
    for col in check_cols:
        assert np.isclose(prefix_df[col].iloc[199], full_df[col].iloc[199], rtol=1e-9, atol=1e-9)

    snap = extract_latest_snapshot(bars, precision=5, asset_class="Forex")
    assert snap is not None
    assert 0.0 <= snap.rsi_14 <= 100.0
    assert snap.atr_14 > 0
    assert snap.ema_200 is not None


def test_missing_credentials_returns_unavailable_and_hold(tmp_path: Path):
    settings = _make_settings(tmp_path, dev_mode=False)
    repo = RynexRepository(settings=settings)
    ms = MarketDataService(repo=repo, settings=settings, provider=UnavailableMarketProvider("missing keys"))
    pred = ModelInferenceService(repo=repo, settings=settings)
    engine = SignalGenerationEngine(repo=repo, market_service=ms, predictor=pred, settings=settings)

    quotes = asyncio.run(ms.refresh_all_quotes())
    assert len(quotes) == 8
    assert all(q.mid is None and q.market_status == "UNAVAILABLE" for q in quotes)

    sig = engine.generate_or_get_locked_signal("USD/INR", "5m")
    assert sig.signal == "HOLD"
    assert "DATA UNAVAILABLE" in (sig.hold_reason or "")
    assert sig.stop_loss is None and sig.take_profit is None


def test_stale_quote_and_excessive_spread_force_hold(tmp_path: Path):
    settings = _make_settings(tmp_path, dev_mode=True)
    repo = RynexRepository(settings=settings)
    synth = DevSyntheticProvider()
    ms = MarketDataService(repo=repo, settings=settings, provider=synth)
    bars = asyncio.run(synth.fetch_1m_candles(ASSET_BY_SYMBOL["EUR/USD"], limit=250))
    repo.upsert_candles(bars)
    train_asset_horizon_model("EUR/USD", "5m", bars, repo, settings=settings)

    pred = ModelInferenceService(repo=repo, settings=settings)
    engine = SignalGenerationEngine(repo=repo, market_service=ms, predictor=pred, settings=settings)

    now = datetime.now(timezone.utc)
    # Stale quote (age 500s > 120s)
    repo.upsert_quote(
        LiveQuote(
            symbol="EUR/USD",
            display_name="Euro / US Dollar",
            asset_class="Forex",
            precision=5,
            bid=1.0840,
            ask=1.0842,
            mid=1.0841,
            spread=0.0002,
            spread_pips=2.0,
            market_status="OPEN",
            connection_status="CONNECTED",
            provider="test",
            quote_timestamp=now - timedelta(seconds=500),
            received_at=now,
            is_stale=False,
        )
    )
    stale_sig = engine.generate_or_get_locked_signal("EUR/USD", "5m", now=now, force_new=True)
    assert stale_sig.signal == "HOLD"
    assert "Stale" in (stale_sig.hold_reason or "")

    # Fresh quote but excessive spread (9.5 pips > 2.5 max)
    repo.upsert_quote(
        LiveQuote(
            symbol="EUR/USD",
            display_name="Euro / US Dollar",
            asset_class="Forex",
            precision=5,
            bid=1.08400,
            ask=1.08495,
            mid=1.08448,
            spread=0.00095,
            spread_pips=9.5,
            market_status="OPEN",
            connection_status="CONNECTED",
            provider="test",
            quote_timestamp=now,
            received_at=now,
            is_stale=False,
        )
    )
    spread_sig = engine.generate_or_get_locked_signal("EUR/USD", "5m", now=now, force_new=True)
    assert spread_sig.signal == "HOLD"
    assert "spread" in (spread_sig.hold_reason or "").lower()


def test_xgboost_training_calibration_and_locked_signal_immutability(tmp_path: Path):
    settings = _make_settings(tmp_path, dev_mode=True)
    repo = RynexRepository(settings=settings)
    synth = DevSyntheticProvider()
    ms = MarketDataService(repo=repo, settings=settings, provider=synth)

    bars = asyncio.run(synth.fetch_1m_candles(ASSET_BY_SYMBOL["BTC/USD"], limit=300))
    repo.upsert_candles(bars)
    for h in SUPPORTED_HORIZONS:
        rep = train_asset_horizon_model("BTC/USD", h, bars, repo, settings=settings)
        assert rep.sample_count >= 100
        assert 0.0 <= rep.validation_accuracy <= 1.0
        assert Path(rep.artifact_path).exists()

    asyncio.run(ms.refresh_all_quotes())
    pred = ModelInferenceService(repo=repo, settings=settings)
    engine = SignalGenerationEngine(repo=repo, market_service=ms, predictor=pred, settings=settings)

    now = datetime.now(timezone.utc)
    s1 = engine.generate_or_get_locked_signal("BTC/USD", "5m", now=now)
    s2 = engine.generate_or_get_locked_signal("BTC/USD", "5m", now=now + timedelta(seconds=10))
    assert s1.id == s2.id
    assert s1.published_at == s2.published_at


def test_outcome_resolution_conservative_sl_tie_and_analytics_guard(tmp_path: Path):
    settings = _make_settings(tmp_path, dev_mode=True)
    repo = RynexRepository(settings=settings)

    pub = datetime(2026, 12, 7, 10, 0, 0, tzinfo=timezone.utc)
    exp = pub + timedelta(minutes=5)

    sig = SignalRecord(
        id="sig-test-1",
        symbol="EUR/USD",
        horizon="5m",
        signal="BUY",
        entry_price=1.08500,
        stop_loss=1.08400,
        take_profit=1.08700,
        risk_reward_ratio=2.0,
        atr_value=0.0007,
        spread_pips=1.0,
        model_probability=0.64,
        confidence_pct=64.0,
        model_version="xgb_test_v1",
        reasoning="Test BUY signal",
        indicator_snapshot={},
        data_timestamp=pub,
        published_at=pub,
        expires_at=exp,
        outcome_status="ACTIVE",
    )
    out = SignalOutcomeRecord(
        signal_id="sig-test-1",
        symbol="EUR/USD",
        horizon="5m",
        signal="BUY",
        status="ACTIVE",
        entry_price=1.08500,
        stop_loss=1.08400,
        take_profit=1.08700,
        spread_cost_pips=1.0,
        slippage_cost_pips=0.2,
        model_version="xgb_test_v1",
        published_at=pub,
        outcome_methodology="test",
    )
    repo.insert_signal(sig, out)

    # Bar hits BOTH stop_loss and take_profit -> conservative tie-break must settle STOP-LOSS HIT
    repo.upsert_candles(
        [
            CandleBar(
                symbol="EUR/USD",
                timeframe="1m",
                open_time=pub + timedelta(minutes=1),
                close_time=pub + timedelta(minutes=2),
                open=1.08510,
                high=1.08750,
                low=1.08350,
                close=1.08600,
                volume=100.0,
                is_closed=True,
                provider="test",
            )
        ]
    )

    resolved = resolve_pending_outcomes(repo, now=pub + timedelta(minutes=3))
    assert resolved == 1
    rows = repo.list_signals_with_outcomes(symbol="EUR/USD")
    assert rows[0].status == "STOP-LOSS HIT"
    assert rows[0].net_r_multiple is not None and rows[0].net_r_multiple < 0

    # Sample size guard (< 10 resolved signals -> sufficient_sample False, win_rate_pct None)
    analytics = compute_performance_analytics(rows, minimum_required_sample=10)
    assert analytics.sufficient_sample is False
    assert analytics.win_rate_pct is None


def test_fastapi_endpoints_and_admin_auth(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    monkeypatch.setenv("RYNEX_LOCAL_DB_PATH", str(tmp_path / "api.sqlite"))
    monkeypatch.setenv("RYNEX_DEV_MODE", "false")
    monkeypatch.setenv("TWELVEDATA_API_KEY", "")
    monkeypatch.setenv("RYNEX_ADMIN_TOKEN", "super-secret-admin-token")

    from app.config import get_settings
    get_settings.cache_clear()
    import importlib
    import app.api.main as api_main
    importlib.reload(api_main)

    client = TestClient(api_main.app)

    assert client.get("/health").status_code == 200
    mkts = client.get("/api/markets").json()
    assert mkts["count"] == 8
    assert mkts["horizons"] == ["5m", "10m", "15m"]

    quotes_res = client.get("/api/quotes?refresh=true").json()
    assert quotes_res["count"] == 8
    assert quotes_res["connected_count"] == 0

    sig_res = client.get("/api/signals?symbol=EUR/USD&horizon=5m").json()
    assert sig_res["signals"]["5m"]["signal"] == "HOLD"

    # Admin protection check
    assert client.post("/api/admin/model/retrain").status_code == 401
    assert (
        client.post(
            "/api/admin/model/retrain",
            headers={"Authorization": "Bearer wrong-token"},
        ).status_code
        == 403
    )


def test_five_trading_strategies_evaluation():
    from app.indicators.strategies import VALID_STRATEGY_MODES, evaluate_trading_strategies

    synth = DevSyntheticProvider()
    bars = asyncio.run(synth.fetch_1m_candles(ASSET_BY_SYMBOL["EUR/USD"], limit=240))
    ind_df = compute_indicator_dataframe(bars_to_dataframe(bars))

    london_ny_dt = datetime(2026, 12, 7, 13, 30, tzinfo=timezone.utc)
    asian_dt = datetime(2026, 12, 7, 3, 30, tzinfo=timezone.utc)

    for mode in VALID_STRATEGY_MODES:
        res = evaluate_trading_strategies(
            ind_df, precision=5, asset_class="Forex", strategy_mode=mode, now=london_ny_dt
        )
        assert res.applied_strategy
        assert res.in_active_fx_session is True
        assert "fib_382" in res.fib_levels and "box_high" in res.range_box

    asian_scalp = evaluate_trading_strategies(
        ind_df, precision=5, asset_class="Forex", strategy_mode="scalp", now=asian_dt
    )
    assert asian_scalp.in_active_fx_session is False
    assert asian_scalp.bias == "NEUTRAL"

