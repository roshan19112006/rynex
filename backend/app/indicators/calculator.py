from __future__ import annotations

from datetime import datetime
from typing import List, Optional

import numpy as np
import pandas as pd

from app.models.schemas import CandleBar, IndicatorSnapshot


def bars_to_dataframe(bars: List[CandleBar]) -> pd.DataFrame:
    if not bars:
        return pd.DataFrame()
    sorted_bars = sorted((b for b in bars if b.is_closed), key=lambda x: x.open_time)
    if not sorted_bars:
        return pd.DataFrame()
    df = pd.DataFrame(
        [
            {
                "open_time": b.open_time,
                "close_time": b.close_time,
                "open": float(b.open),
                "high": float(b.high),
                "low": float(b.low),
                "close": float(b.close),
                "volume": float(b.volume),
            }
            for b in sorted_bars
        ]
    ).drop_duplicates(subset=["open_time"], keep="last")
    df = df.sort_values("open_time").reset_index(drop=True)
    return df


def _wilder_rsi(series: pd.Series, period: int = 14) -> pd.Series:
    delta = series.diff()
    gain = delta.clip(lower=0.0)
    loss = -delta.clip(upper=0.0)
    avg_gain = gain.ewm(alpha=1.0 / period, min_periods=period, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1.0 / period, min_periods=period, adjust=False).mean()
    rs = avg_gain / avg_loss.replace(0.0, np.nan)
    rsi = 100.0 - (100.0 / (1.0 + rs))
    return rsi.fillna(50.0).clip(0.0, 100.0)


def _detect_candle_pattern(curr: pd.Series, prev: pd.Series) -> str:
    o, h, l, c = float(curr["open"]), float(curr["high"]), float(curr["low"]), float(curr["close"])
    po, pc = float(prev["open"]), float(prev["close"])
    rng = max(h - l, 1e-12)
    body = abs(c - o)
    prev_body = abs(pc - po)
    upper_wick = h - max(o, c)
    lower_wick = min(o, c) - l
    bull = c >= o
    prev_bull = pc >= po

    if body / rng <= 0.14:
        return "Doji Indecision"
    if bull and not prev_bull and c >= po and o <= pc and body > prev_body * 0.95:
        return "Bullish Engulfing"
    if not bull and prev_bull and c <= po and o >= pc and body > prev_body * 0.95:
        return "Bearish Engulfing"
    if lower_wick > body * 2.1 and upper_wick < body * 0.8:
        return "Hammer Rejection"
    if upper_wick > body * 2.1 and lower_wick < body * 0.8:
        return "Shooting Star Rejection"
    if h <= float(prev["high"]) and l >= float(prev["low"]):
        return "Inside Bar"
    if bull and body / rng >= 0.65:
        return "Bullish Impulse"
    if not bull and body / rng >= 0.65:
        return "Bearish Impulse"
    return "Bullish Bar" if bull else "Bearish Bar"


def compute_indicator_dataframe(df: pd.DataFrame) -> pd.DataFrame:
    """
    Computes strictly causal technical indicators and normalized ML features.
    Every row t uses ONLY data at <= t (zero forward shifts or full-sample scaling).
    """
    if df.empty:
        return df.copy()

    out = df.copy()
    close = out["close"]
    high = out["high"]
    low = out["low"]
    open_p = out["open"]
    volume = out["volume"]

    # Exponential Moving Averages
    out["ema_9"] = close.ewm(span=9, adjust=False).mean()
    out["ema_20"] = close.ewm(span=20, adjust=False).mean()
    out["ema_50"] = close.ewm(span=50, adjust=False).mean()
    out["ema_200"] = close.ewm(span=200, adjust=False).mean()

    # RSI 14
    out["rsi_14"] = _wilder_rsi(close, 14)

    # MACD (12, 26, 9)
    ema_12 = close.ewm(span=12, adjust=False).mean()
    ema_26 = close.ewm(span=26, adjust=False).mean()
    out["macd_line"] = ema_12 - ema_26
    out["macd_signal"] = out["macd_line"].ewm(span=9, adjust=False).mean()
    out["macd_hist"] = out["macd_line"] - out["macd_signal"]

    # ATR 14
    prev_close = close.shift(1).fillna(close)
    tr = pd.concat(
        [
            high - low,
            (high - prev_close).abs(),
            (low - prev_close).abs(),
        ],
        axis=1,
    ).max(axis=1)
    out["atr_14"] = tr.ewm(alpha=1.0 / 14.0, adjust=False).mean().clip(lower=1e-9)
    out["atr_pct"] = (out["atr_14"] / close.replace(0.0, np.nan)).fillna(0.0) * 100.0

    # Bollinger Bands (20, 2)
    bb_mid = close.rolling(window=20, min_periods=1).mean()
    bb_std = close.rolling(window=20, min_periods=1).std(ddof=0).fillna(0.0)
    out["bb_middle"] = bb_mid
    out["bb_upper"] = bb_mid + 2.0 * bb_std
    out["bb_lower"] = bb_mid - 2.0 * bb_std
    bb_width = (out["bb_upper"] - out["bb_lower"]).replace(0.0, np.nan)
    out["bb_pct_b"] = ((close - out["bb_lower"]) / bb_width).fillna(0.5).clip(-0.5, 1.5)
    out["bb_bandwidth"] = (bb_width / bb_mid.replace(0.0, np.nan)).fillna(0.0)

    # Stochastic RSI (14, 14, 3, 3)
    rsi = out["rsi_14"]
    rsi_min = rsi.rolling(window=14, min_periods=1).min()
    rsi_max = rsi.rolling(window=14, min_periods=1).max()
    stoch_raw = ((rsi - rsi_min) / (rsi_max - rsi_min).replace(0.0, np.nan)).fillna(0.5) * 100.0
    out["stoch_rsi_k"] = stoch_raw.rolling(window=3, min_periods=1).mean()
    out["stoch_rsi_d"] = out["stoch_rsi_k"].rolling(window=3, min_periods=1).mean()

    # Session VWAP (UTC day cumulative PV / V where volume > 0)
    tp = (high + low + close) / 3.0
    utc_day = pd.to_datetime(out["open_time"], utc=True).dt.strftime("%Y-%m-%d")
    cum_pv = (tp * volume).groupby(utc_day).cumsum()
    cum_vol = volume.groupby(utc_day).cumsum()
    out["vwap"] = np.where(cum_vol > 0, cum_pv / cum_vol.replace(0.0, np.nan), np.nan)

    # Causal Support & Resistance (trailing 20-bar window <= t)
    out["support_level"] = low.rolling(window=20, min_periods=1).min()
    out["resistance_level"] = high.rolling(window=20, min_periods=1).max()

    # Multi-horizon causal returns, momentum & candle structure
    out["ret_1"] = close.pct_change(1).fillna(0.0)
    out["ret_3"] = close.pct_change(3).fillna(0.0)
    out["ret_5"] = close.pct_change(5).fillna(0.0)
    out["ret_10"] = close.pct_change(10).fillna(0.0)
    out["ret_15"] = close.pct_change(15).fillna(0.0)
    out["realized_vol_20"] = out["ret_1"].rolling(window=20, min_periods=2).std(ddof=0).fillna(0.0)

    bar_range = (high - low).replace(0.0, np.nan)
    out["body_ratio"] = ((close - open_p) / bar_range).fillna(0.0).clip(-1.0, 1.0)
    out["upper_wick_ratio"] = ((high - np.maximum(open_p, close)) / bar_range).fillna(0.0).clip(0.0, 1.0)
    out["lower_wick_ratio"] = ((np.minimum(open_p, close) - low) / bar_range).fillna(0.0).clip(0.0, 1.0)

    # Normalized EMA distances
    out["dist_ema9"] = ((close - out["ema_9"]) / out["atr_14"]).fillna(0.0)
    out["dist_ema20"] = ((close - out["ema_20"]) / out["atr_14"]).fillna(0.0)
    out["dist_ema50"] = ((close - out["ema_50"]) / out["atr_14"]).fillna(0.0)
    out["dist_ema200"] = ((close - out["ema_200"]) / out["atr_14"]).fillna(0.0)
    out["ema_spread_9_20"] = ((out["ema_9"] - out["ema_20"]) / out["atr_14"]).fillna(0.0)
    out["ema_spread_20_50"] = ((out["ema_20"] - out["ema_50"]) / out["atr_14"]).fillna(0.0)
    out["macd_hist_norm"] = (out["macd_hist"] / out["atr_14"]).fillna(0.0)
    out["dist_support_atr"] = ((close - out["support_level"]) / out["atr_14"]).fillna(0.0)
    out["dist_resistance_atr"] = ((out["resistance_level"] - close) / out["atr_14"]).fillna(0.0)

    return out


def extract_latest_snapshot(
    bars: List[CandleBar],
    precision: int,
    asset_class: str = "Forex",
) -> Optional[IndicatorSnapshot]:
    df = bars_to_dataframe(bars)
    if len(df) < 30:
        return None
    ind = compute_indicator_dataframe(df)
    last = ind.iloc[-1]
    prev = ind.iloc[-2]
    close_val = float(last["close"])
    atr_pct = float(last["atr_pct"])

    low_th = 0.035 if asset_class == "Forex" else 0.12
    high_th = 0.16 if asset_class == "Forex" else 0.55
    vol_regime = "Low" if atr_pct < low_th else ("Elevated" if atr_pct > high_th else "Normal")

    if float(last["ema_9"]) > float(last["ema_20"]) > float(last["ema_50"]) and close_val > float(last["ema_20"]):
        trend = "Bullish"
    elif float(last["ema_9"]) < float(last["ema_20"]) < float(last["ema_50"]) and close_val < float(last["ema_20"]):
        trend = "Bearish"
    else:
        trend = "Sideways"

    bb_pct = float(last["bb_pct_b"])
    if bb_pct > 1.0:
        bb_pos = "Upper Breakout"
    elif bb_pct >= 0.65:
        bb_pos = "Upper Zone"
    elif bb_pct < 0.0:
        bb_pos = "Lower Breakout"
    elif bb_pct <= 0.35:
        bb_pos = "Lower Zone"
    else:
        bb_pos = "Mid Band"

    vwap_val: Optional[float] = None
    if pd.notna(last["vwap"]):
        vwap_val = round(float(last["vwap"]), precision)

    ema200_val: Optional[float] = (
        round(float(last["ema_200"]), precision) if len(ind) >= 200 else None
    )

    candle_time = last["close_time"]
    if hasattr(candle_time, "to_pydatetime"):
        candle_time = candle_time.to_pydatetime()

    return IndicatorSnapshot(
        candle_time=candle_time,
        ema_9=round(float(last["ema_9"]), precision),
        ema_20=round(float(last["ema_20"]), precision),
        ema_50=round(float(last["ema_50"]), precision),
        ema_200=ema200_val,
        rsi_14=round(float(last["rsi_14"]), 2),
        macd_line=round(float(last["macd_line"]), precision + 2),
        macd_signal=round(float(last["macd_signal"]), precision + 2),
        macd_hist=round(float(last["macd_hist"]), precision + 2),
        atr_14=round(float(last["atr_14"]), precision + 1),
        atr_pct=round(atr_pct, 4),
        bb_upper=round(float(last["bb_upper"]), precision),
        bb_middle=round(float(last["bb_middle"]), precision),
        bb_lower=round(float(last["bb_lower"]), precision),
        bb_position=bb_pos,
        stoch_rsi_k=round(float(last["stoch_rsi_k"]), 2),
        stoch_rsi_d=round(float(last["stoch_rsi_d"]), 2),
        vwap=vwap_val,
        support_level=round(float(last["support_level"]), precision),
        resistance_level=round(float(last["resistance_level"]), precision),
        momentum_pct=round(float(last["ret_5"]) * 100.0, 4),
        volatility_regime=vol_regime,  # type: ignore[arg-type]
        candle_pattern=_detect_candle_pattern(last, prev),
        trend=trend,  # type: ignore[arg-type]
    )
