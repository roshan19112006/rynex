from __future__ import annotations

import hashlib
from typing import List, Tuple

import numpy as np
import pandas as pd

FEATURE_COLUMNS: List[str] = [
    "rsi_14",
    "macd_hist_norm",
    "atr_pct",
    "bb_pct_b",
    "bb_bandwidth",
    "stoch_rsi_k",
    "stoch_rsi_d",
    "ret_1",
    "ret_3",
    "ret_5",
    "ret_10",
    "ret_15",
    "realized_vol_20",
    "body_ratio",
    "upper_wick_ratio",
    "lower_wick_ratio",
    "dist_ema9",
    "dist_ema20",
    "dist_ema50",
    "dist_ema200",
    "ema_spread_9_20",
    "ema_spread_20_50",
    "dist_support_atr",
    "dist_resistance_atr",
]

FEATURE_SCHEMA_HASH: str = hashlib.sha256(",".join(FEATURE_COLUMNS).encode("utf-8")).hexdigest()[:16]

CLASS_DOWN = 0
CLASS_SIDEWAYS = 1
CLASS_UP = 2
CLASS_NAMES = {CLASS_DOWN: "DOWN", CLASS_SIDEWAYS: "SIDEWAYS", CLASS_UP: "UP"}


def build_training_dataset(
    ind_df: pd.DataFrame,
    horizon_bars: int,
    deadband_atr_mult: float = 0.35,
    warmup_bars: int = 50,
) -> Tuple[pd.DataFrame, pd.Series]:
    """
    Constructs leakage-free supervised features X[t] and horizon targets y[t -> t + horizon_bars].
    Strictly trims initial warmup_bars and trailing horizon_bars so unclosed future outcomes are never included.
    """
    if len(ind_df) <= warmup_bars + horizon_bars + 20:
        return pd.DataFrame(columns=FEATURE_COLUMNS), pd.Series(dtype=int)

    future_close = ind_df["close"].shift(-horizon_bars)
    move = future_close - ind_df["close"]
    threshold = ind_df["atr_14"] * deadband_atr_mult

    y = np.where(
        move > threshold,
        CLASS_UP,
        np.where(move < -threshold, CLASS_DOWN, CLASS_SIDEWAYS),
    )
    valid_mask = (
        (ind_df.index >= warmup_bars)
        & future_close.notna()
        & np.isfinite(ind_df[FEATURE_COLUMNS]).all(axis=1)
    )
    X = ind_df.loc[valid_mask, FEATURE_COLUMNS].astype(float).reset_index(drop=True)
    y_series = pd.Series(y[valid_mask], dtype=int).reset_index(drop=True)
    return X, y_series
