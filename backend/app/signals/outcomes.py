from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from app.config import ASSET_BY_SYMBOL
from app.db.repository import RynexRepository
from app.models.schemas import PerformanceAnalytics, SignalOutcomeRecord


def resolve_pending_outcomes(
    repo: RynexRepository,
    now: Optional[datetime] = None,
) -> int:
    """
    Evaluates ACTIVE signals strictly from completed 1-minute candles after published_at.
    Updates only signal_outcomes — never mutates original published signals.
    """
    now = now or datetime.now(timezone.utc)
    recent = repo.list_recent_signals(limit=250)
    resolved_count = 0

    for sig in recent:
        if sig.outcome_status != "ACTIVE":
            continue

        asset = ASSET_BY_SYMBOL.get(sig.symbol)
        if not asset:
            continue

        if sig.signal == "HOLD":
            if now >= sig.expires_at:
                repo.update_signal_outcome(
                    SignalOutcomeRecord(
                        signal_id=sig.id,
                        symbol=sig.symbol,
                        horizon=sig.horizon,
                        signal="HOLD",
                        status="EXPIRED",
                        entry_price=sig.entry_price,
                        model_version=sig.model_version,
                        published_at=sig.published_at,
                        resolved_at=now,
                        outcome_methodology="HOLD window closed without directional trade.",
                    )
                )
                resolved_count += 1
            continue

        if sig.entry_price is None or sig.stop_loss is None or sig.take_profit is None:
            repo.update_signal_outcome(
                SignalOutcomeRecord(
                    signal_id=sig.id,
                    symbol=sig.symbol,
                    horizon=sig.horizon,
                    signal=sig.signal,
                    status="INVALIDATED",
                    model_version=sig.model_version,
                    published_at=sig.published_at,
                    resolved_at=now,
                    outcome_methodology="Signal lacked valid entry/SL/TP reference levels.",
                )
            )
            resolved_count += 1
            continue

        bars_1m = repo.get_candles(sig.symbol, timeframe="1m", limit=500, only_closed=True)
        window_bars = [
            b
            for b in bars_1m
            if b.open_time >= sig.published_at.replace(second=0, microsecond=0)
            and b.open_time <= sig.expires_at
        ]

        spread_pips = sig.spread_pips if sig.spread_pips is not None else 0.0
        cost_pips = spread_pips + asset.slippage_pips
        cost_price = cost_pips * asset.pip_size
        risk_dist = abs(sig.entry_price - sig.stop_loss)
        if risk_dist <= 0:
            continue

        mfe_pips = 0.0
        mae_pips = 0.0
        final_status: Optional[str] = None
        exit_price: Optional[float] = None
        resolved_at: Optional[datetime] = None

        for bar in window_bars:
            if sig.signal == "BUY":
                fav_pips = (bar.high - sig.entry_price) / asset.pip_size
                adv_pips = (sig.entry_price - bar.low) / asset.pip_size
                mfe_pips = max(mfe_pips, fav_pips)
                mae_pips = max(mae_pips, adv_pips)

                hit_sl = bar.low <= sig.stop_loss
                hit_tp = bar.high >= sig.take_profit
                if hit_sl and hit_tp:
                    # Conservative worst-case tie-break inside 1m candle
                    final_status = "STOP-LOSS HIT"
                    exit_price = sig.stop_loss
                    resolved_at = bar.close_time
                    break
                if hit_sl:
                    final_status = "STOP-LOSS HIT"
                    exit_price = sig.stop_loss
                    resolved_at = bar.close_time
                    break
                if hit_tp:
                    final_status = "TARGET HIT"
                    exit_price = sig.take_profit
                    resolved_at = bar.close_time
                    break
            else:  # SELL
                fav_pips = (sig.entry_price - bar.low) / asset.pip_size
                adv_pips = (bar.high - sig.entry_price) / asset.pip_size
                mfe_pips = max(mfe_pips, fav_pips)
                mae_pips = max(mae_pips, adv_pips)

                hit_sl = bar.high >= sig.stop_loss
                hit_tp = bar.low <= sig.take_profit
                if hit_sl and hit_tp:
                    final_status = "STOP-LOSS HIT"
                    exit_price = sig.stop_loss
                    resolved_at = bar.close_time
                    break
                if hit_sl:
                    final_status = "STOP-LOSS HIT"
                    exit_price = sig.stop_loss
                    resolved_at = bar.close_time
                    break
                if hit_tp:
                    final_status = "TARGET HIT"
                    exit_price = sig.take_profit
                    resolved_at = bar.close_time
                    break

        if final_status is None and now >= sig.expires_at:
            final_status = "EXPIRED"
            exit_price = window_bars[-1].close if window_bars else sig.entry_price
            resolved_at = sig.expires_at

        if final_status is not None and exit_price is not None:
            raw_pnl = (
                (exit_price - sig.entry_price)
                if sig.signal == "BUY"
                else (sig.entry_price - exit_price)
            )
            net_pnl = raw_pnl - cost_price
            net_return_pct = round((net_pnl / sig.entry_price) * 100.0, 4)
            net_r = round(net_pnl / risk_dist, 4)
            repo.update_signal_outcome(
                SignalOutcomeRecord(
                    signal_id=sig.id,
                    symbol=sig.symbol,
                    horizon=sig.horizon,
                    signal=sig.signal,
                    status=final_status,  # type: ignore[arg-type]
                    entry_price=sig.entry_price,
                    stop_loss=sig.stop_loss,
                    take_profit=sig.take_profit,
                    exit_price=round(exit_price, asset.precision),
                    mfe_pips=round(mfe_pips, 2),
                    mae_pips=round(mae_pips, 2),
                    spread_cost_pips=round(spread_pips, 3),
                    slippage_cost_pips=asset.slippage_pips,
                    net_return_pct=net_return_pct,
                    net_r_multiple=net_r,
                    model_version=sig.model_version,
                    published_at=sig.published_at,
                    resolved_at=resolved_at,
                    outcome_methodology="1m completed candle path evaluation with conservative SL-priority on tie and spread+slippage deduction.",
                )
            )
            resolved_count += 1

    return resolved_count


def compute_performance_analytics(
    records: List[SignalOutcomeRecord],
    minimum_required_sample: int = 10,
) -> PerformanceAnalytics:
    total = len(records)
    hold_count = sum(1 for r in records if r.signal == "HOLD")
    hold_freq = round((hold_count / total) * 100.0, 2) if total > 0 else 0.0

    directional = [r for r in records if r.signal in ("BUY", "SELL")]
    active_count = sum(1 for r in records if r.status == "ACTIVE")
    resolved_dir = [
        r
        for r in directional
        if r.status in ("TARGET HIT", "STOP-LOSS HIT", "EXPIRED") and r.net_return_pct is not None
    ]
    resolved_total = sum(
        1 for r in records if r.status in ("TARGET HIT", "STOP-LOSS HIT", "EXPIRED", "INVALIDATED")
    )
    sufficient = len(resolved_dir) >= minimum_required_sample

    def _summarize_bucket(items: List[SignalOutcomeRecord]) -> Dict[str, Any]:
        res = [x for x in items if x.status in ("TARGET HIT", "STOP-LOSS HIT", "EXPIRED") and x.net_r_multiple is not None]
        wins = sum(1 for x in res if (x.net_r_multiple or 0.0) > 0.0)
        win_rate = round((wins / len(res)) * 100.0, 2) if len(res) >= minimum_required_sample else None
        return {
            "total": len(items),
            "resolved": len(res),
            "wins": wins,
            "losses": len(res) - wins,
            "win_rate_pct": win_rate,
            "sufficient_sample": len(res) >= minimum_required_sample,
        }

    buy_stats = _summarize_bucket([r for r in directional if r.signal == "BUY"])
    sell_stats = _summarize_bucket([r for r in directional if r.signal == "SELL"])

    by_inst_map: Dict[str, List[SignalOutcomeRecord]] = defaultdict(list)
    by_hor_map: Dict[str, List[SignalOutcomeRecord]] = defaultdict(list)
    for r in records:
        by_inst_map[r.symbol].append(r)
        by_hor_map[r.horizon].append(r)

    by_instrument = []
    for sym, items in sorted(by_inst_map.items()):
        dir_items = [x for x in items if x.signal in ("BUY", "SELL")]
        stats = _summarize_bucket(dir_items)
        stats["symbol"] = sym
        stats["holds"] = sum(1 for x in items if x.signal == "HOLD")
        by_instrument.append(stats)

    by_horizon = []
    for hor in ("5m", "10m", "15m"):
        items = by_hor_map.get(hor, [])
        dir_items = [x for x in items if x.signal in ("BUY", "SELL")]
        stats = _summarize_bucket(dir_items)
        stats["horizon"] = hor
        stats["holds"] = sum(1 for x in items if x.signal == "HOLD")
        by_horizon.append(stats)

    win_rate_pct: Optional[float] = None
    avg_fav: Optional[float] = None
    avg_adv: Optional[float] = None
    profit_factor: Optional[float] = None
    max_dd: Optional[float] = None

    if sufficient:
        ordered = sorted(resolved_dir, key=lambda x: x.published_at)
        wins = [x for x in ordered if (x.net_r_multiple or 0.0) > 0]
        win_rate_pct = round((len(wins) / len(ordered)) * 100.0, 2)
        mfes = [x.mfe_pips for x in ordered if x.mfe_pips is not None]
        maes = [x.mae_pips for x in ordered if x.mae_pips is not None]
        avg_fav = round(sum(mfes) / len(mfes), 2) if mfes else None
        avg_adv = round(sum(maes) / len(maes), 2) if maes else None

        gross_win_r = sum(max(0.0, x.net_r_multiple or 0.0) for x in ordered)
        gross_loss_r = sum(abs(min(0.0, x.net_r_multiple or 0.0)) for x in ordered)
        profit_factor = round(gross_win_r / gross_loss_r, 3) if gross_loss_r > 0 else None

        # Fixed 1% risk-per-trade simulated equity drawdown curve net of spread/slippage
        equity = 100.0
        peak = 100.0
        worst_dd = 0.0
        for x in ordered:
            equity *= 1.0 + 0.01 * (x.net_r_multiple or 0.0)
            peak = max(peak, equity)
            dd = ((peak - equity) / peak) * 100.0 if peak > 0 else 0.0
            worst_dd = max(worst_dd, dd)
        max_dd = round(worst_dd, 2)

    return PerformanceAnalytics(
        total_generated_signals=total,
        resolved_signals=resolved_total,
        active_signals=active_count,
        hold_signals=hold_count,
        hold_frequency_pct=hold_freq,
        sufficient_sample=sufficient,
        minimum_required_sample=minimum_required_sample,
        win_rate_pct=win_rate_pct,
        buy_stats=buy_stats,
        sell_stats=sell_stats,
        by_instrument=by_instrument,
        by_horizon=by_horizon,
        avg_favorable_pips=avg_fav,
        avg_adverse_pips=avg_adv,
        profit_factor=profit_factor,
        max_drawdown_pct=max_dd,
        methodology_note=(
            f"Simulated 1% risk-per-trade net of spread & slippage across resolved BUY/SELL signals. "
            f"Accuracy metrics withheld until at least {minimum_required_sample} resolved directional signals exist."
        ),
    )
