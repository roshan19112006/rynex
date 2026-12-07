from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import joblib
import numpy as np
import pandas as pd
from sklearn.calibration import CalibratedClassifierCV
from sklearn.frozen import FrozenEstimator
from sklearn.metrics import accuracy_score, brier_score_loss, log_loss
from xgboost import XGBClassifier

from app.config import HORIZON_MINUTES, HorizonId, Settings, get_settings
from app.db.repository import RynexRepository
from app.indicators.calculator import bars_to_dataframe, compute_indicator_dataframe
from app.ml.features import CLASS_NAMES, FEATURE_COLUMNS, FEATURE_SCHEMA_HASH, build_training_dataset
from app.models.schemas import CandleBar


@dataclass
class TrainingReport:
    symbol: str
    horizon: HorizonId
    version_tag: str
    sample_count: int
    walk_forward_folds: int
    validation_accuracy: float
    validation_log_loss: float
    brier_score: float
    artifact_path: str
    metrics: Dict[str, Any]


def _safe_multiclass_brier(y_true: np.ndarray, probs: np.ndarray) -> float:
    one_hot = np.zeros_like(probs)
    for idx, cls_val in enumerate(y_true):
        if 0 <= int(cls_val) < probs.shape[1]:
            one_hot[idx, int(cls_val)] = 1.0
    return float(np.mean(np.sum((probs - one_hot) ** 2, axis=1)))


def _align_three_class_probs(classes: np.ndarray, probs: np.ndarray) -> np.ndarray:
    aligned = np.zeros((probs.shape[0], 3), dtype=float)
    for col_idx, cls_label in enumerate(classes):
        c_int = int(cls_label)
        if 0 <= c_int <= 2:
            aligned[:, c_int] = probs[:, col_idx]
    row_sums = aligned.sum(axis=1, keepdims=True)
    row_sums[row_sums == 0.0] = 1.0
    return aligned / row_sums


def train_asset_horizon_model(
    symbol: str,
    horizon: HorizonId,
    bars_1m: List[CandleBar],
    repo: RynexRepository,
    settings: Optional[Settings] = None,
    activate: bool = True,
) -> TrainingReport:
    """
    Chronologically trains an asset-specific & horizon-specific calibrated XGBoost model
    using completed 1-minute candles with an embargo gap between folds to prevent leakage.
    """
    settings = settings or get_settings()
    df_raw = bars_to_dataframe(bars_1m)
    if len(df_raw) < 160:
        raise ValueError(
            f"Insufficient completed 1m bars for {symbol} ({len(df_raw)} < 160 required)"
        )

    horizon_bars = HORIZON_MINUTES[horizon]
    ind_df = compute_indicator_dataframe(df_raw)
    X, y = build_training_dataset(ind_df, horizon_bars=horizon_bars, warmup_bars=30)
    n = len(X)
    if n < 100:
        raise ValueError(f"Insufficient labeled samples ({n}) for {symbol} {horizon}")

    # Strict chronological split: 60% train / 20% calibration / 20% holdout test with embargo
    embargo = horizon_bars
    train_end_idx = int(n * 0.60)
    cal_start_idx = min(train_end_idx + embargo, int(n * 0.65))
    cal_end_idx = int(n * 0.80)
    test_start_idx = min(cal_end_idx + embargo, n - 10)

    X_train, y_train = X.iloc[:train_end_idx], y.iloc[:train_end_idx]
    X_cal, y_cal = X.iloc[cal_start_idx:cal_end_idx], y.iloc[cal_start_idx:cal_end_idx]
    X_test, y_test = X.iloc[test_start_idx:], y.iloc[test_start_idx:]

    # Chronological walk-forward validation across 3 expanding splits inside pre-test history
    wf_accs: List[float] = []
    wf_losses: List[float] = []
    fold_bounds = [0.35, 0.50, 0.65]
    for split_frac in fold_bounds:
        f_train_end = int(n * split_frac)
        f_val_start = f_train_end + embargo
        f_val_end = min(n, f_val_start + max(15, int(n * 0.12)))
        if f_train_end < 40 or f_val_end - f_val_start < 10:
            continue
        xf_tr, yf_tr = X.iloc[:f_train_end], y.iloc[:f_train_end]
        xf_va, yf_va = X.iloc[f_val_start:f_val_end], y.iloc[f_val_start:f_val_end]
        if yf_tr.nunique() < 2:
            continue
        wf_model = XGBClassifier(
            n_estimators=120,
            max_depth=4,
            learning_rate=0.05,
            subsample=0.85,
            colsample_bytree=0.85,
            random_state=42,
            eval_metric="mlogloss",
        )
        wf_model.fit(xf_tr, yf_tr)
        preds = wf_model.predict(xf_va)
        probs = _align_three_class_probs(wf_model.classes_, wf_model.predict_proba(xf_va))
        wf_accs.append(float(accuracy_score(yf_va, preds)))
        wf_losses.append(float(log_loss(yf_va, probs, labels=[0, 1, 2])))

    if y_train.nunique() < 2:
        raise ValueError(f"Training target collapsed to single class for {symbol} {horizon}")

    base_model = XGBClassifier(
        n_estimators=180,
        max_depth=4,
        learning_rate=0.05,
        subsample=0.85,
        colsample_bytree=0.85,
        reg_lambda=1.5,
        random_state=42,
        eval_metric="mlogloss",
    )
    base_model.fit(X_train, y_train)

    calibration_method = "uncalibrated"
    predictor_obj: Any = base_model
    if len(X_cal) >= 20 and y_cal.nunique() == y_train.nunique() and y_cal.value_counts().min() >= 3:
        cal_model = CalibratedClassifierCV(FrozenEstimator(base_model), method="sigmoid")
        cal_model.fit(X_cal, y_cal)
        predictor_obj = cal_model
        calibration_method = "sigmoid"

    test_probs_raw = predictor_obj.predict_proba(X_test)
    classes_arr = getattr(predictor_obj, "classes_", base_model.classes_)
    test_probs = _align_three_class_probs(classes_arr, test_probs_raw)
    test_preds = np.argmax(test_probs, axis=1)

    holdout_acc = round(float(accuracy_score(y_test, test_preds)), 4)
    holdout_logloss = round(float(log_loss(y_test, test_probs, labels=[0, 1, 2])), 6)
    holdout_brier = round(_safe_multiclass_brier(y_test.to_numpy(), test_probs), 6)

    now = datetime.now(timezone.utc)
    safe_sym = symbol.replace("/", "_")
    version_tag = f"xgb_{safe_sym}_{horizon}_{now.strftime('%Y%m%d%H%M%S')}"
    settings.artifacts_dir.mkdir(parents=True, exist_ok=True)
    artifact_path = settings.artifacts_dir / f"{version_tag}.joblib"

    bundle = {
        "version_tag": version_tag,
        "symbol": symbol,
        "horizon": horizon,
        "feature_columns": FEATURE_COLUMNS,
        "feature_schema_hash": FEATURE_SCHEMA_HASH,
        "classes": CLASS_NAMES,
        "model": predictor_obj,
        "raw_classes": classes_arr.tolist(),
        "trained_at": now.isoformat(),
    }
    joblib.dump(bundle, artifact_path)

    metrics = {
        "holdout_samples": int(len(X_test)),
        "walk_forward_folds": len(wf_accs),
        "walk_forward_mean_accuracy": round(float(np.mean(wf_accs)), 4) if wf_accs else holdout_acc,
        "walk_forward_mean_log_loss": round(float(np.mean(wf_losses)), 6) if wf_losses else holdout_logloss,
        "class_distribution": {CLASS_NAMES[int(k)]: int(v) for k, v in y.value_counts().items()},
    }

    train_start = df_raw["open_time"].iloc[0]
    train_end = df_raw["close_time"].iloc[-1]
    repo.save_model_version(
        {
            "version_tag": version_tag,
            "asset_symbol": symbol,
            "horizon": horizon,
            "algorithm": "xgboost_calibrated",
            "feature_schema_hash": FEATURE_SCHEMA_HASH,
            "train_start": train_start.to_pydatetime() if hasattr(train_start, "to_pydatetime") else train_start,
            "train_end": train_end.to_pydatetime() if hasattr(train_end, "to_pydatetime") else train_end,
            "validation_accuracy": holdout_acc,
            "validation_log_loss": holdout_logloss,
            "brier_score": holdout_brier,
            "sample_count": n,
            "walk_forward_folds": len(wf_accs),
            "calibration_method": calibration_method,
            "artifact_path": str(artifact_path),
            "metrics": metrics,
            "is_active": activate,
            "created_at": now,
        }
    )

    return TrainingReport(
        symbol=symbol,
        horizon=horizon,
        version_tag=version_tag,
        sample_count=n,
        walk_forward_folds=len(wf_accs),
        validation_accuracy=holdout_acc,
        validation_log_loss=holdout_logloss,
        brier_score=holdout_brier,
        artifact_path=str(artifact_path),
        metrics=metrics,
    )
