from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from app.config import ASSET_BY_SYMBOL, HORIZON_MINUTES, AssetSpec, HorizonId, Settings, get_settings
from app.db.repository import RynexRepository
from app.indicators.calculator import bars_to_dataframe, compute_indicator_dataframe, extract_latest_snapshot
from app.indicators.strategies import StrategyEvaluation, StrategyMode, evaluate_trading_strategies
from app.market_data.service import MarketDataService
from app.ml.predictor import ModelInferenceService
from app.models.schemas import (
    IndicatorSnapshot,
    LiveQuote,
    ModelPredictionOut,
    SignalOutcomeRecord,
    SignalRecord,
)


def _current_candle_window(now: datetime, horizon: HorizonId) -> tuple[datetime, datetime]:
    mins = HORIZON_MINUTES[horizon]
    floored_min = (now.minute // mins) * mins
    start = now.replace(minute=floored_min, second=0, microsecond=0)
    return start, start + timedelta(minutes=mins)


def _technical_agreement_score(direction: str, snap: IndicatorSnapshot) -> tuple[int, list[str]]:
    score = 0
    reasons: list[str] = []
    if direction == "BUY":
        if snap.trend == "Bullish":
            score += 1
            reasons.append("Bullish EMA stack")
        if snap.ema_9 > snap.ema_20:
            score += 1
            reasons.append("EMA9 > EMA20")
        if snap.macd_hist > 0:
            score += 1
            reasons.append("positive MACD histogram")
        if 35.0 <= snap.rsi_14 <= 68.0:
            score += 1
            reasons.append(f"healthy RSI ({snap.rsi_14})")
    elif direction == "SELL":
        if snap.trend == "Bearish":
            score += 1
            reasons.append("Bearish EMA stack")
        if snap.ema_9 < snap.ema_20:
            score += 1
            reasons.append("EMA9 < EMA20")
        if snap.macd_hist < 0:
            score += 1
            reasons.append("negative MACD histogram")
        if 32.0 <= snap.rsi_14 <= 65.0:
            score += 1
            reasons.append(f"healthy RSI ({snap.rsi_14})")
    return score, reasons


class SignalGenerationEngine:
    """
    Hybrid Quantitative Signal Engine combining:
    - Calibrated XGBoost predictions (5m / 10m / 15m from 1m completed bars)
    - Completed-candle technical indicator confluence
    - Spread, staleness, volatility, and ATR Risk/Reward gates
    Strict invariant: never modifies an active/published signal once issued.
    """

    MIN_CALIBRATED_PROB = 0.56

    def __init__(
        self,
        repo: RynexRepository,
        market_service: MarketDataService,
        predictor: ModelInferenceService,
        settings: Optional[Settings] = None,
    ) -> None:
        self.repo = repo
        self.market_service = market_service
        self.predictor = predictor
        self.settings = settings or get_settings()

    def generate_or_get_locked_signal(
        self,
        symbol: str,
        horizon: HorizonId,
        now: Optional[datetime] = None,
        force_new: bool = False,
        strategy_mode: StrategyMode = "auto",
    ) -> SignalRecord:
        now = now or datetime.now(timezone.utc)
        if not force_new and strategy_mode == "auto":
            existing = self.repo.get_active_signal(symbol, horizon, now=now)
            if existing is not None:
                return existing

        asset = ASSET_BY_SYMBOL[symbol]
        quotes = self.repo.get_latest_quotes()
        quote = quotes.get(symbol)
        if quote is not None:
            quote = self.market_service.evaluate_quote_freshness(quote, now=now)

        bars_1m = self.repo.get_candles(symbol, timeframe="1m", limit=450, only_closed=True)
        snap = extract_latest_snapshot(bars_1m, precision=asset.precision, asset_class=asset.asset_class)
        strat_eval: Optional[StrategyEvaluation] = None
        if len(bars_1m) >= 30:
            ind_df = compute_indicator_dataframe(bars_to_dataframe(bars_1m))
            if len(ind_df) >= 30:
                strat_eval = evaluate_trading_strategies(
                    ind_df,
                    precision=asset.precision,
                    asset_class=asset.asset_class,
                    strategy_mode=strategy_mode,
                    now=now,
                )

        pred = self.predictor.predict(symbol, horizon, bars_1m) if snap is not None else None

        sig, outcome = self._evaluate_candidate(
            asset, horizon, quote, snap, pred, len(bars_1m), now, strat_eval
        )
        if strategy_mode == "auto":
            self.repo.insert_signal(sig, outcome)
        return sig

    def _build_hold_record(
        self,
        asset: AssetSpec,
        horizon: HorizonId,
        now: datetime,
        expires_at: datetime,
        quote: Optional[LiveQuote],
        snap: Optional[IndicatorSnapshot],
        pred: Optional[ModelPredictionOut],
        hold_reason: str,
        strat_eval: Optional[StrategyEvaluation] = None,
    ) -> tuple[SignalRecord, SignalOutcomeRecord]:
        sig_id = str(uuid.uuid4())
        data_ts = (
            quote.quote_timestamp
            if quote and quote.quote_timestamp
            else (snap.candle_time if snap else now)
        )
        prob = pred.calibrated_confidence if pred else 0.0
        model_ver = pred.model_version if pred else "untrained_safety_gate"
        entry_ref = quote.mid if quote and quote.mid is not None else None

        ind_payload = snap.model_dump(mode="json") if snap else {}
        if strat_eval is not None:
            ind_payload["strategy"] = {
                "selected_mode": strat_eval.selected_mode,
                "applied_strategy": strat_eval.applied_strategy,
                "market_regime": strat_eval.market_regime,
                "session_window": strat_eval.session_window,
                "in_active_fx_session": strat_eval.in_active_fx_session,
                "bias": strat_eval.bias,
                "confluence_score": strat_eval.confluence_score,
                "fib_levels": strat_eval.fib_levels,
                "range_box": strat_eval.range_box,
                "rationale": strat_eval.rationale,
                "risk_note": strat_eval.risk_note,
            }

        sig = SignalRecord(
            id=sig_id,
            symbol=asset.symbol,
            horizon=horizon,
            signal="HOLD",
            entry_price=entry_ref,
            stop_loss=None,
            take_profit=None,
            risk_reward_ratio=None,
            atr_value=snap.atr_14 if snap else None,
            spread_pips=quote.spread_pips if quote else None,
            model_probability=round(prob, 4),
            confidence_pct=round(prob * 100.0, 2),
            model_version=model_ver,
            reasoning=f"HOLD issued for {asset.symbol} ({horizon}): {hold_reason}.",
            hold_reason=hold_reason,
            indicator_snapshot=ind_payload,
            data_timestamp=data_ts,
            published_at=now,
            expires_at=expires_at,
            outcome_status="ACTIVE",
        )
        outcome = SignalOutcomeRecord(
            signal_id=sig_id,
            symbol=asset.symbol,
            horizon=horizon,
            signal="HOLD",
            status="ACTIVE",
            entry_price=entry_ref,
            spread_cost_pips=quote.spread_pips if quote and quote.spread_pips is not None else 0.0,
            slippage_cost_pips=asset.slippage_pips,
            model_version=model_ver,
            published_at=now,
            outcome_methodology="HOLD signals abstain from directional exposure and are excluded from directional win rate.",
        )
        return sig, outcome

    def _evaluate_candidate(
        self,
        asset: AssetSpec,
        horizon: HorizonId,
        quote: Optional[LiveQuote],
        snap: Optional[IndicatorSnapshot],
        pred: Optional[ModelPredictionOut],
        candle_count: int,
        now: datetime,
        strat_eval: Optional[StrategyEvaluation] = None,
    ) -> tuple[SignalRecord, SignalOutcomeRecord]:
        _, expires_at = _current_candle_window(now, horizon)
        if expires_at <= now:
            expires_at = now + timedelta(minutes=HORIZON_MINUTES[horizon])

        # Gate 1: Live data availability & freshness
        if quote is None or quote.mid is None or quote.market_status == "UNAVAILABLE":
            return self._build_hold_record(
                asset, horizon, now, expires_at, quote, snap, pred,
                "DATA UNAVAILABLE — live market feed unconfigured or offline",
                strat_eval=strat_eval,
            )
        if quote.market_status == "CLOSED":
            return self._build_hold_record(
                asset, horizon, now, expires_at, quote, snap, pred,
                "Market session currently closed",
                strat_eval=strat_eval,
            )
        if quote.is_stale:
            return self._build_hold_record(
                asset, horizon, now, expires_at, quote, snap, pred,
                f"Stale market quote ({quote.data_age_seconds}s > {self.settings.market_stale_seconds}s threshold)",
                strat_eval=strat_eval,
            )

        # Gate 2: Sufficient completed 1m bars & indicator snapshot
        if snap is None or candle_count < 60:
            return self._build_hold_record(
                asset, horizon, now, expires_at, quote, snap, pred,
                f"Insufficient completed 1m candle history ({candle_count} < 60 bars)",
                strat_eval=strat_eval,
            )

        # Gate 3: Spread validation
        spread_pips = quote.spread_pips or 0.0
        if quote.spread_pips is not None and spread_pips > asset.max_spread_pips:
            return self._build_hold_record(
                asset, horizon, now, expires_at, quote, snap, pred,
                f"Excessive bid/ask spread ({spread_pips:.2f} pips > {asset.max_spread_pips} max)",
                strat_eval=strat_eval,
            )

        # Gate 4: Extreme volatility safety gate
        if snap.atr_pct <= 0:
            return self._build_hold_record(
                asset, horizon, now, expires_at, quote, snap, pred,
                "Zero ATR volatility detected — inactive feed",
                strat_eval=strat_eval,
            )

        # Gate 5: Trained & calibrated XGBoost prediction availability + threshold
        if pred is None:
            return self._build_hold_record(
                asset, horizon, now, expires_at, quote, snap, None,
                "Calibrated XGBoost model not yet trained for this asset & horizon",
                strat_eval=strat_eval,
            )
        if pred.predicted_class == "SIDEWAYS":
            return self._build_hold_record(
                asset, horizon, now, expires_at, quote, snap, pred,
                f"Model forecasts SIDEWAYS consolidation (P={pred.prob_sideways * 100:.1f}%)",
                strat_eval=strat_eval,
            )

        direction = "BUY" if pred.predicted_class == "UP" else "SELL"
        dir_prob = pred.prob_up if direction == "BUY" else pred.prob_down
        if dir_prob < self.MIN_CALIBRATED_PROB:
            return self._build_hold_record(
                asset, horizon, now, expires_at, quote, snap, pred,
                f"Calibrated {direction} probability {dir_prob * 100:.1f}% below {self.MIN_CALIBRATED_PROB * 100:.0f}% threshold",
                strat_eval=strat_eval,
            )

        # Explicit Strategy Gate when user chooses a specific playbook mode
        if strat_eval is not None and strat_eval.selected_mode != "auto":
            if strat_eval.bias == "NEUTRAL":
                return self._build_hold_record(
                    asset, horizon, now, expires_at, quote, snap, pred,
                    f"{strat_eval.applied_strategy}: {strat_eval.rationale}",
                    strat_eval=strat_eval,
                )
            if strat_eval.bias != direction:
                return self._build_hold_record(
                    asset, horizon, now, expires_at, quote, snap, pred,
                    f"{strat_eval.applied_strategy} bias ({strat_eval.bias}) conflicts with ML ({direction})",
                    strat_eval=strat_eval,
                )

        # Gate 6: Technical indicator agreement check
        agree_score, reasons = _technical_agreement_score(direction, snap)
        if agree_score < 2 and not (strat_eval and strat_eval.bias == direction and strat_eval.confluence_score >= 3):
            return self._build_hold_record(
                asset, horizon, now, expires_at, quote, snap, pred,
                f"Technical indicators conflict with {direction} ML bias ({agree_score}/4 aligned)",
                strat_eval=strat_eval,
            )

        # Gate 7: ATR-based Stop Loss / Take Profit + strict RR validation
        entry_raw = (
            quote.ask if direction == "BUY" and quote.ask is not None else (
                quote.bid if direction == "SELL" and quote.bid is not None else quote.mid
            )
        )
        entry_price = round(float(entry_raw), asset.precision)
        sl_mult = 1.4 if horizon == "5m" else (1.5 if horizon == "10m" else 1.65)
        rr_mult = 1.65 if horizon == "5m" else (1.8 if horizon == "10m" else 2.0)

        min_stop = max(snap.atr_14 * sl_mult, (quote.spread or 0.0) * 3.0, asset.pip_size * 5.0)
        tp_dist = min_stop * rr_mult

        if direction == "BUY":
            stop_loss = round(entry_price - min_stop, asset.precision)
            take_profit = round(entry_price + tp_dist, asset.precision)
            valid_levels = stop_loss < entry_price < take_profit
        else:
            stop_loss = round(entry_price + min_stop, asset.precision)
            take_profit = round(entry_price - tp_dist, asset.precision)
            valid_levels = take_profit < entry_price < stop_loss

        if not valid_levels:
            return self._build_hold_record(
                asset, horizon, now, expires_at, quote, snap, pred,
                "Invalid stop-loss / take-profit distance at instrument precision",
            )

        actual_risk = abs(entry_price - stop_loss)
        actual_reward = abs(take_profit - entry_price)
        if actual_risk <= 0 or (actual_reward / actual_risk) < 1.5:
            return self._build_hold_record(
                asset, horizon, now, expires_at, quote, snap, pred,
                "Risk-to-reward ratio below 1.50 minimum threshold",
            )

        rr_ratio = round(actual_reward / actual_risk, 2)
        sig_id = str(uuid.uuid4())
        conf_pct = round(dir_prob * 100.0, 2)
        strategy_prefix = f"[{strat_eval.applied_strategy}] " if strat_eval else ""
        strategy_detail = f" Strategy note: {strat_eval.rationale}" if strat_eval else ""
        reasoning = (
            f"{strategy_prefix}Calibrated {pred.model_version} predicts {pred.predicted_class} "
            f"(P={conf_pct:.1f}%) over {horizon}; supported by {', '.join(reasons)} "
            f"with ATR={snap.atr_14} and R:R 1:{rr_ratio}.{strategy_detail}"
        )

        ind_payload = snap.model_dump(mode="json")
        if strat_eval is not None:
            ind_payload["strategy"] = {
                "selected_mode": strat_eval.selected_mode,
                "applied_strategy": strat_eval.applied_strategy,
                "market_regime": strat_eval.market_regime,
                "session_window": strat_eval.session_window,
                "in_active_fx_session": strat_eval.in_active_fx_session,
                "bias": strat_eval.bias,
                "confluence_score": strat_eval.confluence_score,
                "fib_levels": strat_eval.fib_levels,
                "range_box": strat_eval.range_box,
                "rationale": strat_eval.rationale,
                "risk_note": strat_eval.risk_note,
            }

        sig = SignalRecord(
            id=sig_id,
            symbol=asset.symbol,
            horizon=horizon,
            signal=direction,
            entry_price=entry_price,
            stop_loss=stop_loss,
            take_profit=take_profit,
            risk_reward_ratio=rr_ratio,
            atr_value=snap.atr_14,
            spread_pips=quote.spread_pips,
            model_probability=round(dir_prob, 4),
            confidence_pct=conf_pct,
            model_version=pred.model_version,
            reasoning=reasoning,
            hold_reason=None,
            indicator_snapshot=ind_payload,
            data_timestamp=quote.quote_timestamp or snap.candle_time,
            published_at=now,
            expires_at=expires_at,
            outcome_status="ACTIVE",
        )
        outcome = SignalOutcomeRecord(
            signal_id=sig_id,
            symbol=asset.symbol,
            horizon=horizon,
            signal=direction,
            status="ACTIVE",
            entry_price=entry_price,
            stop_loss=stop_loss,
            take_profit=take_profit,
            spread_cost_pips=quote.spread_pips if quote.spread_pips is not None else 0.0,
            slippage_cost_pips=asset.slippage_pips,
            model_version=pred.model_version,
            published_at=now,
            outcome_methodology="Evaluated on completed 1m candles inside validity window; simultaneous SL/TP bar conflict resolves conservatively as STOP-LOSS HIT; net metrics deduct spread + slippage.",
        )
        return sig, outcome
