from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Dict, Literal, Optional

import pandas as pd

StrategyMode = Literal[
    "auto",
    "trend_pullback",
    "range",
    "breakout",
    "swing",
    "scalp",
]

VALID_STRATEGY_MODES: tuple[StrategyMode, ...] = (
    "auto",
    "trend_pullback",
    "range",
    "breakout",
    "swing",
    "scalp",
)


@dataclass(frozen=True)
class StrategyEvaluation:
    selected_mode: StrategyMode
    applied_strategy: str
    market_regime: str
    session_window: str
    in_active_fx_session: bool
    bias: Literal["BUY", "SELL", "NEUTRAL"]
    confluence_score: int
    fib_levels: Dict[str, float]
    range_box: Dict[str, float]
    rationale: str
    risk_note: Optional[str] = None


def _session_info(now: datetime, asset_class: str) -> tuple[str, bool]:
    if asset_class == "Cryptocurrency":
        return "24/7 Crypto Spot (High Liquidity Window)", True
    hr = now.astimezone(timezone.utc).hour
    if 12 <= hr < 16:
        return "London / New York Overlap (12:00-16:00 UTC • Peak Liquidity)", True
    if 7 <= hr < 12:
        return "London Session (07:00-16:00 UTC • Active FX)", True
    if 16 <= hr < 21:
        return "New York Session (12:00-21:00 UTC • Active FX)", True
    return "Asian / Off-Peak Session (Lower Volatility • Overtrading Caution)", False


def evaluate_trading_strategies(
    ind_df: pd.DataFrame,
    precision: int,
    asset_class: str,
    strategy_mode: StrategyMode = "auto",
    now: Optional[datetime] = None,
) -> StrategyEvaluation:
    """
    Evaluates the 5 requested trading strategies on strictly completed candles:
      1. Trend Pullback (20/50 EMA + Fibonacci retracement + momentum resumption)
      2. Range Trading (Support/Resistance boundaries + RSI / Bollinger mean-reversion)
      3. Breakout Trading (Tight box / Bollinger squeeze breakout with momentum)
      4. Swing Trading (Macro EMA 50/200 structure + swap/gap risk disclosure)
      5. Day Trading & Scalping (London/NY active session + fast EMA 9/20 + StochRSI turn)
    """
    now = now or datetime.now(timezone.utc)
    session_label, active_session = _session_info(now, asset_class)

    last = ind_df.iloc[-1]
    prev = ind_df.iloc[-2] if len(ind_df) >= 2 else last

    close = float(last["close"])
    ema_9 = float(last["ema_9"])
    ema_20 = float(last["ema_20"])
    ema_50 = float(last["ema_50"])
    ema_200 = float(last["ema_200"]) if len(ind_df) >= 200 else ema_50
    rsi = float(last["rsi_14"])
    macd_h = float(last["macd_hist"])
    prev_macd_h = float(prev["macd_hist"])
    atr = max(float(last["atr_14"]), 1e-9)
    stoch_k = float(last["stoch_rsi_k"])
    stoch_d = float(last["stoch_rsi_d"])
    bb_bw = float(last["bb_bandwidth"])

    lookback = ind_df.iloc[-30:] if len(ind_df) >= 30 else ind_df
    swing_high = float(lookback["high"].max())
    swing_low = float(lookback["low"].min())
    swing_span = max(swing_high - swing_low, atr)

    # Fibonacci retracements on trailing completed swing
    fib_382_up = round(swing_high - 0.382 * swing_span, precision)
    fib_500 = round((swing_high + swing_low) / 2.0, precision)
    fib_618_up = round(swing_high - 0.618 * swing_span, precision)

    # Consolidation box (12 bars prior to latest bar so breakout detects clean exit)
    box_slice = ind_df.iloc[-13:-1] if len(ind_df) >= 14 else ind_df.iloc[:-1]
    box_high = float(box_slice["high"].max()) if not box_slice.empty else swing_high
    box_low = float(box_slice["low"].min()) if not box_slice.empty else swing_low
    box_height = max(box_high - box_low, 1e-9)
    is_compressed = (box_height / atr) <= 3.2 or bb_bw <= float(ind_df["bb_bandwidth"].tail(30).quantile(0.35))

    is_uptrend = ema_20 > ema_50 and close > ema_50
    is_downtrend = ema_20 < ema_50 and close < ema_50
    is_ranging = not is_uptrend and not is_downtrend

    # 1. Trend Pullback check
    pb_bias: Literal["BUY", "SELL", "NEUTRAL"] = "NEUTRAL"
    pb_score = 0
    pb_note = "No clean 20/50 EMA or Fibonacci pullback turn detected."
    if is_uptrend:
        near_ema_or_fib = (
            abs(close - ema_20) <= atr * 1.15
            or (fib_618_up - atr * 0.4 <= close <= fib_382_up + atr * 0.4)
        )
        resuming = macd_h >= prev_macd_h and close >= float(prev["close"]) and 38.0 <= rsi <= 66.0
        if near_ema_or_fib and resuming:
            pb_bias = "BUY"
            pb_score = 4
            pb_note = f"Uptrend (EMA20>EMA50) pullback into {round(ema_20, precision)} / Fib zone with resuming momentum."
    elif is_downtrend:
        near_ema_or_fib = (
            abs(close - ema_20) <= atr * 1.15
            or (swing_low + 0.382 * swing_span - atr * 0.4 <= close <= swing_low + 0.618 * swing_span + atr * 0.4)
        )
        resuming = macd_h <= prev_macd_h and close <= float(prev["close"]) and 34.0 <= rsi <= 62.0
        if near_ema_or_fib and resuming:
            pb_bias = "SELL"
            pb_score = 4
            pb_note = f"Downtrend (EMA20<EMA50) rally into {round(ema_20, precision)} / Fib zone with bearish resumption."

    # 2. Range Trading check
    rng_bias: Literal["BUY", "SELL", "NEUTRAL"] = "NEUTRAL"
    rng_score = 0
    rng_note = "Price sits mid-range; waiting for S/R boundary confirmation."
    support = float(last["support_level"])
    resistance = float(last["resistance_level"])
    if close <= support + atr * 0.75 and (rsi <= 38.0 or stoch_k <= 28.0) and close >= float(last["open"]):
        rng_bias = "BUY"
        rng_score = 3 if is_ranging else 2
        rng_note = f"Range support bounce near {round(support, precision)} confirmed by RSI ({rsi:.1f})."
    elif close >= resistance - atr * 0.75 and (rsi >= 62.0 or stoch_k >= 72.0) and close <= float(last["open"]):
        rng_bias = "SELL"
        rng_score = 3 if is_ranging else 2
        rng_note = f"Range resistance rejection near {round(resistance, precision)} confirmed by RSI ({rsi:.1f})."

    # 3. Breakout Trading check
    brk_bias: Literal["BUY", "SELL", "NEUTRAL"] = "NEUTRAL"
    brk_score = 0
    brk_note = "Consolidation box intact; awaiting clean candle close outside range."
    if close > box_high and macd_h > 0 and rsi < 74.0:
        brk_bias = "BUY"
        brk_score = 4 if is_compressed else 3
        brk_note = f"Clean bullish breakout above {round(box_high, precision)} compression box."
    elif close < box_low and macd_h < 0 and rsi > 26.0:
        brk_bias = "SELL"
        brk_score = 4 if is_compressed else 3
        brk_note = f"Clean bearish breakdown below {round(box_low, precision)} compression box."

    # 4. Swing Align check
    swg_bias: Literal["BUY", "SELL", "NEUTRAL"] = "NEUTRAL"
    swg_score = 0
    swg_note = "Macro structure mixed — wait for EMA 50/200 swing alignment."
    if ema_20 > ema_50 >= ema_200 and macd_h > 0 and 45.0 <= rsi <= 68.0:
        swg_bias = "BUY"
        swg_score = 3
        swg_note = "Bullish multi-bar swing structure above EMA 50 & EMA 200."
    elif ema_20 < ema_50 <= ema_200 and macd_h < 0 and 32.0 <= rsi <= 55.0:
        swg_bias = "SELL"
        swg_score = 3
        swg_note = "Bearish multi-bar swing structure below EMA 50 & EMA 200."

    # 5. Session Day/Scalp check
    scp_bias: Literal["BUY", "SELL", "NEUTRAL"] = "NEUTRAL"
    scp_score = 0
    scp_note = "Scalp requires London/NY liquidity + EMA 9/20 & StochRSI alignment."
    if active_session:
        if ema_9 > ema_20 and macd_h > prev_macd_h and stoch_k > stoch_d and 40.0 <= rsi <= 68.0:
            scp_bias = "BUY"
            scp_score = 3
            scp_note = f"Active session bullish scalp (EMA9>EMA20, StochRSI {stoch_k:.1f} rising)."
        elif ema_9 < ema_20 and macd_h < prev_macd_h and stoch_k < stoch_d and 32.0 <= rsi <= 60.0:
            scp_bias = "SELL"
            scp_score = 3
            scp_note = f"Active session bearish scalp (EMA9<EMA20, StochRSI {stoch_k:.1f} falling)."
    else:
        scp_note = "Outside London/NY active FX hours — standing aside to avoid low-liquidity whipsaw."

    regime = (
        "Volatility Squeeze / Compression"
        if is_compressed
        else ("Trending Bullish" if is_uptrend else ("Trending Bearish" if is_downtrend else "Range-Bound"))
    )

    fibs = {
        "swing_high": round(swing_high, precision),
        "fib_382": fib_382_up,
        "fib_500": fib_500,
        "fib_618": fib_618_up,
        "swing_low": round(swing_low, precision),
    }
    box = {"box_high": round(box_high, precision), "box_low": round(box_low, precision)}

    mode_map = {
        "trend_pullback": ("Trend Pullback (20/50 EMA + Fib)", pb_bias, pb_score, pb_note, None),
        "range": ("Range Trading (S/R + RSI Bounce)", rng_bias, rng_score, rng_note, "Avoid chasing mid-range entries."),
        "breakout": ("Breakout Trading (Compression Box)", brk_bias, brk_score, brk_note, None),
        "swing": (
            "Swing Trading (Macro 50/200 Align)",
            swg_bias,
            swg_score,
            swg_note,
            "Multi-day swings carry overnight swap financing and weekend/news gap exposure.",
        ),
        "scalp": (
            "Day / Scalp Trading (London-NY Session)",
            scp_bias,
            scp_score,
            scp_note,
            "Short-horizon scalping demands strict spread control and overtrading discipline.",
        ),
    }

    if strategy_mode != "auto" and strategy_mode in mode_map:
        name, bias, score, note, risk = mode_map[strategy_mode]
        return StrategyEvaluation(
            selected_mode=strategy_mode,
            applied_strategy=name,
            market_regime=regime,
            session_window=session_label,
            in_active_fx_session=active_session,
            bias=bias,
            confluence_score=score,
            fib_levels=fibs,
            range_box=box,
            rationale=note,
            risk_note=risk,
        )

    # Auto-Regime Selection
    if brk_bias != "NEUTRAL" and is_compressed:
        chosen = "breakout"
    elif is_uptrend or is_downtrend:
        chosen = "trend_pullback" if pb_bias != "NEUTRAL" else ("scalp" if scp_bias != "NEUTRAL" else "swing")
    else:
        chosen = "range" if rng_bias != "NEUTRAL" else ("breakout" if brk_bias != "NEUTRAL" else "range")

    name, bias, score, note, risk = mode_map[chosen]
    return StrategyEvaluation(
        selected_mode="auto",
        applied_strategy=f"Auto: {name}",
        market_regime=regime,
        session_window=session_label,
        in_active_fx_session=active_session,
        bias=bias,
        confluence_score=score,
        fib_levels=fibs,
        range_box=box,
        rationale=note,
        risk_note=risk,
    )
