from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import joblib
import numpy as np
import pandas as pd

from app.config import HorizonId, Settings, get_settings
from app.db.repository import RynexRepository
from app.indicators.calculator import bars_to_dataframe, compute_indicator_dataframe
from app.ml.features import CLASS_NAMES, FEATURE_COLUMNS, FEATURE_SCHEMA_HASH
from app.ml.trainer import _align_three_class_probs
from app.models.schemas import CandleBar, ModelPredictionOut


class ModelInferenceService:
    """
    Loads versioned calibrated XGBoost models and produces out-of-sample
    3-class probabilities (UP / DOWN / SIDEWAYS).
    Never fabricates model probabilities when model artifacts or valid features are missing.
    """

    def __init__(self, repo: RynexRepository, settings: Optional[Settings] = None) -> None:
        self.repo = repo
        self.settings = settings or get_settings()
        self._bundle_cache: Dict[str, Dict[str, Any]] = {}

    def _load_bundle(self, symbol: str, horizon: HorizonId) -> Optional[Dict[str, Any]]:
        active_meta = self.repo.get_active_model_version(symbol, horizon)
        if not active_meta:
            return None
        artifact = Path(active_meta["artifact_path"])
        if not artifact.exists():
            return None
        cache_key = active_meta["version_tag"]
        if cache_key in self._bundle_cache:
            return self._bundle_cache[cache_key]
        bundle = joblib.load(artifact)
        if bundle.get("feature_schema_hash") != FEATURE_SCHEMA_HASH:
            return None
        self._bundle_cache[cache_key] = bundle
        return bundle

    def predict(
        self,
        symbol: str,
        horizon: HorizonId,
        bars_1m: List[CandleBar],
    ) -> Optional[ModelPredictionOut]:
        df_raw = bars_to_dataframe(bars_1m)
        if len(df_raw) < 55:
            return None

        ind_df = compute_indicator_dataframe(df_raw)
        latest_row = ind_df.iloc[[-1]][FEATURE_COLUMNS].astype(float)
        if not np.isfinite(latest_row.to_numpy()).all():
            return None

        bundle = self._load_bundle(symbol, horizon)
        if bundle is None:
            return None

        model = bundle["model"]
        raw_classes = np.array(bundle.get("raw_classes", [0, 1, 2]))
        probs = _align_three_class_probs(raw_classes, model.predict_proba(latest_row))[0]

        prob_down = round(float(probs[0]), 4)
        prob_sideways = round(float(probs[1]), 4)
        prob_up = round(float(probs[2]), 4)
        best_idx = int(np.argmax(probs))
        pred_class = CLASS_NAMES[best_idx]
        conf = round(float(probs[best_idx]), 4)

        candle_time = ind_df["close_time"].iloc[-1]
        if hasattr(candle_time, "to_pydatetime"):
            candle_time = candle_time.to_pydatetime()

        out = ModelPredictionOut(
            symbol=symbol,
            horizon=horizon,
            model_version=str(bundle["version_tag"]),
            candle_time=candle_time,
            predicted_class=pred_class,  # type: ignore[arg-type]
            prob_up=prob_up,
            prob_down=prob_down,
            prob_sideways=prob_sideways,
            calibrated_confidence=conf,
            predicted_at=datetime.now(timezone.utc),
        )
        self.repo.save_prediction(out)
        return out
