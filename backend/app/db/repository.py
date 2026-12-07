from __future__ import annotations

import json
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.config import SUPPORTED_ASSETS, Settings, get_settings
from app.models.schemas import (
    CandleBar,
    LiveQuote,
    ModelPredictionOut,
    SignalOutcomeRecord,
    SignalRecord,
    SystemComponentHealth,
)

try:
    from supabase import Client, create_client
except Exception:  # pragma: no cover
    Client = Any  # type: ignore
    create_client = None  # type: ignore


def _iso(dt: datetime | str | None) -> Optional[str]:
    if dt is None:
        return None
    if isinstance(dt, str):
        return dt
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat()


def _parse_dt(raw: str | datetime) -> datetime:
    if isinstance(raw, datetime):
        return raw if raw.tzinfo else raw.replace(tzinfo=timezone.utc)
    cleaned = raw.replace("Z", "+00:00")
    dt = datetime.fromisoformat(cleaned)
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


class RynexRepository:
    """
    Unified persistence layer.
    Uses Supabase service_role client in production when configured,
    and SQLite WAL locally for offline development & unit tests.
    Never modifies published signal rows retrospectively.
    """

    def __init__(self, settings: Optional[Settings] = None) -> None:
        self.settings = settings or get_settings()
        self._lock = threading.Lock()
        self._supabase: Optional[Client] = None
        self._asset_id_cache: Dict[str, str] = {}

        if self.settings.is_supabase_configured and create_client is not None:
            try:
                self._supabase = create_client(
                    self.settings.supabase_url,
                    self.settings.supabase_service_key,
                )
            except Exception:
                self._supabase = None

        self._sqlite_path: Path = self.settings.local_db_path
        self._init_sqlite()
        if self._supabase is not None:
            self._sync_assets_supabase()

    @property
    def storage_mode(self) -> str:
        return "supabase" if self._supabase is not None else "sqlite_local"

    def _connect_sqlite(self) -> sqlite3.Connection:
        self._sqlite_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(self._sqlite_path), check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA foreign_keys=ON;")
        return conn

    def _init_sqlite(self) -> None:
        with self._lock, self._connect_sqlite() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS assets (
                    symbol TEXT PRIMARY KEY,
                    display_name TEXT NOT NULL,
                    asset_class TEXT NOT NULL,
                    precision INTEGER NOT NULL,
                    pip_size REAL NOT NULL,
                    max_spread_pips REAL NOT NULL,
                    twelvedata_symbol TEXT NOT NULL,
                    polygon_symbol TEXT NOT NULL,
                    tradingview_symbol TEXT NOT NULL,
                    trading_hours TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS market_candles (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    symbol TEXT NOT NULL,
                    timeframe TEXT NOT NULL,
                    open_time TEXT NOT NULL,
                    close_time TEXT NOT NULL,
                    open REAL NOT NULL,
                    high REAL NOT NULL,
                    low REAL NOT NULL,
                    close REAL NOT NULL,
                    volume REAL NOT NULL,
                    is_closed INTEGER NOT NULL,
                    provider TEXT NOT NULL,
                    UNIQUE(symbol, timeframe, open_time)
                );

                CREATE TABLE IF NOT EXISTS market_quotes (
                    symbol TEXT PRIMARY KEY,
                    bid REAL,
                    ask REAL,
                    mid REAL,
                    spread REAL,
                    spread_pips REAL,
                    daily_change REAL,
                    daily_change_pct REAL,
                    market_status TEXT NOT NULL,
                    connection_status TEXT NOT NULL,
                    provider TEXT NOT NULL,
                    quote_timestamp TEXT,
                    received_at TEXT NOT NULL,
                    is_stale INTEGER NOT NULL,
                    data_age_seconds REAL
                );

                CREATE TABLE IF NOT EXISTS model_versions (
                    id TEXT PRIMARY KEY,
                    version_tag TEXT UNIQUE NOT NULL,
                    asset_symbol TEXT NOT NULL,
                    horizon TEXT NOT NULL,
                    algorithm TEXT NOT NULL,
                    feature_schema_hash TEXT NOT NULL,
                    train_start TEXT NOT NULL,
                    train_end TEXT NOT NULL,
                    validation_accuracy REAL,
                    validation_log_loss REAL,
                    brier_score REAL,
                    sample_count INTEGER NOT NULL,
                    walk_forward_folds INTEGER NOT NULL,
                    calibration_method TEXT NOT NULL,
                    artifact_path TEXT NOT NULL,
                    metrics_json TEXT NOT NULL,
                    is_active INTEGER NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS model_predictions (
                    id TEXT PRIMARY KEY,
                    symbol TEXT NOT NULL,
                    horizon TEXT NOT NULL,
                    model_version TEXT NOT NULL,
                    candle_time TEXT NOT NULL,
                    predicted_class TEXT NOT NULL,
                    prob_up REAL NOT NULL,
                    prob_down REAL NOT NULL,
                    prob_sideways REAL NOT NULL,
                    calibrated_confidence REAL NOT NULL,
                    features_json TEXT NOT NULL,
                    predicted_at TEXT NOT NULL,
                    UNIQUE(symbol, horizon, candle_time, model_version)
                );

                CREATE TABLE IF NOT EXISTS signals (
                    id TEXT PRIMARY KEY,
                    symbol TEXT NOT NULL,
                    horizon TEXT NOT NULL,
                    signal TEXT NOT NULL,
                    entry_price REAL,
                    stop_loss REAL,
                    take_profit REAL,
                    risk_reward_ratio REAL,
                    atr_value REAL,
                    spread_pips REAL,
                    model_probability REAL NOT NULL,
                    confidence_pct REAL NOT NULL,
                    model_version TEXT NOT NULL,
                    reasoning TEXT NOT NULL,
                    hold_reason TEXT,
                    indicator_snapshot TEXT NOT NULL,
                    data_timestamp TEXT NOT NULL,
                    published_at TEXT NOT NULL,
                    expires_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS signal_outcomes (
                    signal_id TEXT PRIMARY KEY REFERENCES signals(id) ON DELETE CASCADE,
                    status TEXT NOT NULL,
                    exit_price REAL,
                    mfe_pips REAL,
                    mae_pips REAL,
                    spread_cost_pips REAL NOT NULL DEFAULT 0,
                    slippage_cost_pips REAL NOT NULL DEFAULT 0,
                    net_return_pct REAL,
                    net_r_multiple REAL,
                    outcome_methodology TEXT NOT NULL,
                    evaluated_at TEXT NOT NULL,
                    resolved_at TEXT
                );

                CREATE TABLE IF NOT EXISTS system_health (
                    component TEXT PRIMARY KEY,
                    status TEXT NOT NULL,
                    provider_name TEXT,
                    last_heartbeat_at TEXT NOT NULL,
                    last_market_update_at TEXT,
                    active_model_version TEXT,
                    details TEXT NOT NULL
                );
                """
            )
            for asset in SUPPORTED_ASSETS:
                conn.execute(
                    """
                    INSERT OR REPLACE INTO assets (
                        symbol, display_name, asset_class, precision, pip_size,
                        max_spread_pips, twelvedata_symbol, polygon_symbol,
                        tradingview_symbol, trading_hours
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        asset.symbol,
                        asset.display_name,
                        asset.asset_class,
                        asset.precision,
                        asset.pip_size,
                        asset.max_spread_pips,
                        asset.twelvedata_symbol,
                        asset.polygon_symbol,
                        asset.tradingview_symbol,
                        asset.trading_hours,
                    ),
                )

    def _sync_assets_supabase(self) -> None:
        if self._supabase is None:
            return
        try:
            res = self._supabase.table("assets").select("id,symbol").execute()
            for row in res.data or []:
                self._asset_id_cache[row["symbol"]] = row["id"]
        except Exception:
            pass

    def _get_supabase_asset_id(self, symbol: str) -> Optional[str]:
        if symbol in self._asset_id_cache:
            return self._asset_id_cache[symbol]
        if self._supabase is None:
            return None
        try:
            res = (
                self._supabase.table("assets")
                .select("id")
                .eq("symbol", symbol)
                .maybe_single()
                .execute()
            )
            if res.data and "id" in res.data:
                self._asset_id_cache[symbol] = res.data["id"]
                return res.data["id"]
        except Exception:
            return None
        return None

    def upsert_candles(self, candles: List[CandleBar]) -> int:
        if not candles:
            return 0
        rows_written = 0
        with self._lock, self._connect_sqlite() as conn:
            for c in candles:
                if c.high < max(c.open, c.close) or c.low > min(c.open, c.close):
                    continue
                if c.close_time <= c.open_time:
                    continue
                conn.execute(
                    """
                    INSERT INTO market_candles (
                        symbol, timeframe, open_time, close_time, open, high, low, close, volume, is_closed, provider
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(symbol, timeframe, open_time) DO UPDATE SET
                        close_time = excluded.close_time,
                        high = excluded.high,
                        low = excluded.low,
                        close = excluded.close,
                        volume = excluded.volume,
                        is_closed = excluded.is_closed,
                        provider = excluded.provider
                    """,
                    (
                        c.symbol,
                        c.timeframe,
                        _iso(c.open_time),
                        _iso(c.close_time),
                        float(c.open),
                        float(c.high),
                        float(c.low),
                        float(c.close),
                        float(c.volume),
                        1 if c.is_closed else 0,
                        c.provider,
                    ),
                )
                rows_written += 1

        if self._supabase is not None:
            try:
                payload = []
                for c in candles:
                    asset_id = self._get_supabase_asset_id(c.symbol)
                    if not asset_id:
                        continue
                    payload.append(
                        {
                            "asset_id": asset_id,
                            "timeframe": c.timeframe,
                            "open_time": _iso(c.open_time),
                            "close_time": _iso(c.close_time),
                            "open": float(c.open),
                            "high": float(c.high),
                            "low": float(c.low),
                            "close": float(c.close),
                            "volume": float(c.volume),
                            "is_closed": bool(c.is_closed),
                            "provider": c.provider,
                        }
                    )
                if payload:
                    self._supabase.table("market_candles").upsert(
                        payload, on_conflict="asset_id,timeframe,open_time"
                    ).execute()
            except Exception:
                pass
        return rows_written

    def get_candles(
        self,
        symbol: str,
        timeframe: str = "1m",
        limit: int = 500,
        only_closed: bool = True,
    ) -> List[CandleBar]:
        with self._lock, self._connect_sqlite() as conn:
            query = """
                SELECT symbol, timeframe, open_time, close_time, open, high, low, close, volume, is_closed, provider
                FROM market_candles
                WHERE symbol = ? AND timeframe = ?
            """
            params: List[Any] = [symbol, timeframe]
            if only_closed:
                query += " AND is_closed = 1"
            query += " ORDER BY open_time DESC LIMIT ?"
            params.append(limit)
            rows = conn.execute(query, params).fetchall()

        bars = [
            CandleBar(
                symbol=r["symbol"],
                timeframe=r["timeframe"],
                open_time=_parse_dt(r["open_time"]),
                close_time=_parse_dt(r["close_time"]),
                open=float(r["open"]),
                high=float(r["high"]),
                low=float(r["low"]),
                close=float(r["close"]),
                volume=float(r["volume"]),
                is_closed=bool(r["is_closed"]),
                provider=r["provider"],
            )
            for r in rows
        ]
        bars.reverse()
        return bars

    def upsert_quote(self, quote: LiveQuote) -> None:
        with self._lock, self._connect_sqlite() as conn:
            conn.execute(
                """
                INSERT INTO market_quotes (
                    symbol, bid, ask, mid, spread, spread_pips,
                    daily_change, daily_change_pct, market_status, connection_status,
                    provider, quote_timestamp, received_at, is_stale, data_age_seconds
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(symbol) DO UPDATE SET
                    bid = excluded.bid,
                    ask = excluded.ask,
                    mid = excluded.mid,
                    spread = excluded.spread,
                    spread_pips = excluded.spread_pips,
                    daily_change = excluded.daily_change,
                    daily_change_pct = excluded.daily_change_pct,
                    market_status = excluded.market_status,
                    connection_status = excluded.connection_status,
                    provider = excluded.provider,
                    quote_timestamp = excluded.quote_timestamp,
                    received_at = excluded.received_at,
                    is_stale = excluded.is_stale,
                    data_age_seconds = excluded.data_age_seconds
                """,
                (
                    quote.symbol,
                    quote.bid,
                    quote.ask,
                    quote.mid,
                    quote.spread,
                    quote.spread_pips,
                    quote.daily_change,
                    quote.daily_change_pct,
                    quote.market_status,
                    quote.connection_status,
                    quote.provider,
                    _iso(quote.quote_timestamp),
                    _iso(quote.received_at),
                    1 if quote.is_stale else 0,
                    quote.data_age_seconds,
                ),
            )

        if self._supabase is not None and quote.mid is not None and quote.quote_timestamp is not None:
            try:
                asset_id = self._get_supabase_asset_id(quote.symbol)
                if asset_id:
                    self._supabase.table("market_quotes").insert(
                        {
                            "asset_id": asset_id,
                            "bid": quote.bid,
                            "ask": quote.ask,
                            "mid": quote.mid,
                            "spread": quote.spread,
                            "spread_pips": quote.spread_pips,
                            "daily_change": quote.daily_change,
                            "daily_change_pct": quote.daily_change_pct,
                            "market_status": quote.market_status,
                            "provider": quote.provider,
                            "quote_timestamp": _iso(quote.quote_timestamp),
                            "received_at": _iso(quote.received_at),
                            "is_stale": bool(quote.is_stale),
                        }
                    ).execute()
            except Exception:
                pass

    def get_latest_quotes(self) -> Dict[str, LiveQuote]:
        with self._lock, self._connect_sqlite() as conn:
            rows = conn.execute("SELECT * FROM market_quotes").fetchall()
        out: Dict[str, LiveQuote] = {}
        meta = {a.symbol: a for a in SUPPORTED_ASSETS}
        for r in rows:
            sym = r["symbol"]
            spec = meta.get(sym)
            if not spec:
                continue
            out[sym] = LiveQuote(
                symbol=sym,
                display_name=spec.display_name,
                asset_class=spec.asset_class,
                precision=spec.precision,
                bid=r["bid"],
                ask=r["ask"],
                mid=r["mid"],
                spread=r["spread"],
                spread_pips=r["spread_pips"],
                daily_change=r["daily_change"],
                daily_change_pct=r["daily_change_pct"],
                market_status=r["market_status"],
                connection_status=r["connection_status"],
                provider=r["provider"],
                quote_timestamp=_parse_dt(r["quote_timestamp"]) if r["quote_timestamp"] else None,
                received_at=_parse_dt(r["received_at"]),
                is_stale=bool(r["is_stale"]),
                data_age_seconds=r["data_age_seconds"],
            )
        return out

    def save_model_version(self, record: Dict[str, Any]) -> str:
        model_id = record.get("id") or str(uuid.uuid4())
        with self._lock, self._connect_sqlite() as conn:
            if record.get("is_active"):
                conn.execute(
                    "UPDATE model_versions SET is_active = 0 WHERE asset_symbol = ? AND horizon = ?",
                    (record["asset_symbol"], record["horizon"]),
                )
            conn.execute(
                """
                INSERT OR REPLACE INTO model_versions (
                    id, version_tag, asset_symbol, horizon, algorithm, feature_schema_hash,
                    train_start, train_end, validation_accuracy, validation_log_loss,
                    brier_score, sample_count, walk_forward_folds, calibration_method,
                    artifact_path, metrics_json, is_active, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    model_id,
                    record["version_tag"],
                    record["asset_symbol"],
                    record["horizon"],
                    record.get("algorithm", "xgboost_calibrated"),
                    record["feature_schema_hash"],
                    _iso(record["train_start"]),
                    _iso(record["train_end"]),
                    record.get("validation_accuracy"),
                    record.get("validation_log_loss"),
                    record.get("brier_score"),
                    int(record["sample_count"]),
                    int(record.get("walk_forward_folds", 0)),
                    record.get("calibration_method", "sigmoid"),
                    record["artifact_path"],
                    json.dumps(record.get("metrics", {})),
                    1 if record.get("is_active") else 0,
                    _iso(record.get("created_at") or datetime.now(timezone.utc)),
                ),
            )
        return model_id

    def get_active_model_version(self, symbol: str, horizon: str) -> Optional[Dict[str, Any]]:
        with self._lock, self._connect_sqlite() as conn:
            row = conn.execute(
                """
                SELECT * FROM model_versions
                WHERE asset_symbol = ? AND horizon = ? AND is_active = 1
                ORDER BY created_at DESC LIMIT 1
                """,
                (symbol, horizon),
            ).fetchone()
        if not row:
            return None
        d = dict(row)
        d["metrics"] = json.loads(d.pop("metrics_json", "{}") or "{}")
        return d

    def save_prediction(self, pred: ModelPredictionOut) -> str:
        pred_id = str(uuid.uuid4())
        with self._lock, self._connect_sqlite() as conn:
            conn.execute(
                """
                INSERT OR IGNORE INTO model_predictions (
                    id, symbol, horizon, model_version, candle_time,
                    predicted_class, prob_up, prob_down, prob_sideways,
                    calibrated_confidence, features_json, predicted_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    pred_id,
                    pred.symbol,
                    pred.horizon,
                    pred.model_version,
                    _iso(pred.candle_time),
                    pred.predicted_class,
                    pred.prob_up,
                    pred.prob_down,
                    pred.prob_sideways,
                    pred.calibrated_confidence,
                    "{}",
                    _iso(pred.predicted_at),
                ),
            )
        return pred_id

    def insert_signal(self, sig: SignalRecord, outcome: SignalOutcomeRecord) -> None:
        """
        Inserts an immutable signal and its initial outcome row.
        If the ID already exists, never overwrites the original published signal.
        """
        with self._lock, self._connect_sqlite() as conn:
            conn.execute(
                """
                INSERT OR IGNORE INTO signals (
                    id, symbol, horizon, signal, entry_price, stop_loss, take_profit,
                    risk_reward_ratio, atr_value, spread_pips, model_probability,
                    confidence_pct, model_version, reasoning, hold_reason,
                    indicator_snapshot, data_timestamp, published_at, expires_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    sig.id,
                    sig.symbol,
                    sig.horizon,
                    sig.signal,
                    sig.entry_price,
                    sig.stop_loss,
                    sig.take_profit,
                    sig.risk_reward_ratio,
                    sig.atr_value,
                    sig.spread_pips,
                    sig.model_probability,
                    sig.confidence_pct,
                    sig.model_version,
                    sig.reasoning,
                    sig.hold_reason,
                    json.dumps(sig.indicator_snapshot),
                    _iso(sig.data_timestamp),
                    _iso(sig.published_at),
                    _iso(sig.expires_at),
                ),
            )
            conn.execute(
                """
                INSERT OR IGNORE INTO signal_outcomes (
                    signal_id, status, exit_price, mfe_pips, mae_pips,
                    spread_cost_pips, slippage_cost_pips, net_return_pct,
                    net_r_multiple, outcome_methodology, evaluated_at, resolved_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    outcome.signal_id,
                    outcome.status,
                    outcome.exit_price,
                    outcome.mfe_pips,
                    outcome.mae_pips,
                    outcome.spread_cost_pips,
                    outcome.slippage_cost_pips,
                    outcome.net_return_pct,
                    outcome.net_r_multiple,
                    outcome.outcome_methodology,
                    _iso(datetime.now(timezone.utc)),
                    _iso(outcome.resolved_at),
                ),
            )

        if self._supabase is not None:
            try:
                asset_id = self._get_supabase_asset_id(sig.symbol)
                if asset_id:
                    self._supabase.table("signals").insert(
                        {
                            "id": sig.id,
                            "asset_id": asset_id,
                            "symbol": sig.symbol,
                            "horizon": sig.horizon,
                            "signal": sig.signal,
                            "entry_price": sig.entry_price,
                            "stop_loss": sig.stop_loss,
                            "take_profit": sig.take_profit,
                            "risk_reward_ratio": sig.risk_reward_ratio,
                            "atr_value": sig.atr_value,
                            "spread_pips": sig.spread_pips,
                            "model_probability": sig.model_probability,
                            "confidence_pct": sig.confidence_pct,
                            "model_version": sig.model_version,
                            "indicator_snapshot": sig.indicator_snapshot,
                            "reasoning": sig.reasoning,
                            "hold_reason": sig.hold_reason,
                            "data_timestamp": _iso(sig.data_timestamp),
                            "published_at": _iso(sig.published_at),
                            "expires_at": _iso(sig.expires_at),
                        }
                    ).execute()
                    self._supabase.table("signal_outcomes").insert(
                        {
                            "signal_id": outcome.signal_id,
                            "status": outcome.status,
                            "exit_price": outcome.exit_price,
                            "mfe_pips": outcome.mfe_pips,
                            "mae_pips": outcome.mae_pips,
                            "spread_cost_pips": outcome.spread_cost_pips,
                            "slippage_cost_pips": outcome.slippage_cost_pips,
                            "net_return_pct": outcome.net_return_pct,
                            "net_r_multiple": outcome.net_r_multiple,
                            "outcome_methodology": outcome.outcome_methodology,
                            "resolved_at": _iso(outcome.resolved_at),
                        }
                    ).execute()
            except Exception:
                pass

    def update_signal_outcome(self, outcome: SignalOutcomeRecord) -> None:
        """Updates only the separate outcome row; never mutates the published signal."""
        now_iso = _iso(datetime.now(timezone.utc))
        with self._lock, self._connect_sqlite() as conn:
            conn.execute(
                """
                UPDATE signal_outcomes
                SET status = ?, exit_price = ?, mfe_pips = ?, mae_pips = ?,
                    spread_cost_pips = ?, slippage_cost_pips = ?, net_return_pct = ?,
                    net_r_multiple = ?, outcome_methodology = ?, evaluated_at = ?, resolved_at = ?
                WHERE signal_id = ?
                """,
                (
                    outcome.status,
                    outcome.exit_price,
                    outcome.mfe_pips,
                    outcome.mae_pips,
                    outcome.spread_cost_pips,
                    outcome.slippage_cost_pips,
                    outcome.net_return_pct,
                    outcome.net_r_multiple,
                    outcome.outcome_methodology,
                    now_iso,
                    _iso(outcome.resolved_at),
                    outcome.signal_id,
                ),
            )
        if self._supabase is not None:
            try:
                self._supabase.table("signal_outcomes").update(
                    {
                        "status": outcome.status,
                        "exit_price": outcome.exit_price,
                        "mfe_pips": outcome.mfe_pips,
                        "mae_pips": outcome.mae_pips,
                        "spread_cost_pips": outcome.spread_cost_pips,
                        "slippage_cost_pips": outcome.slippage_cost_pips,
                        "net_return_pct": outcome.net_return_pct,
                        "net_r_multiple": outcome.net_r_multiple,
                        "outcome_methodology": outcome.outcome_methodology,
                        "evaluated_at": now_iso,
                        "resolved_at": _iso(outcome.resolved_at),
                    }
                ).eq("signal_id", outcome.signal_id).execute()
            except Exception:
                pass

    def get_active_signal(self, symbol: str, horizon: str, now: Optional[datetime] = None) -> Optional[SignalRecord]:
        now = now or datetime.now(timezone.utc)
        now_iso = _iso(now)
        with self._lock, self._connect_sqlite() as conn:
            row = conn.execute(
                """
                SELECT s.*, COALESCE(o.status, 'ACTIVE') AS outcome_status
                FROM signals s
                LEFT JOIN signal_outcomes o ON o.signal_id = s.id
                WHERE s.symbol = ? AND s.horizon = ? AND s.expires_at > ?
                ORDER BY s.published_at DESC LIMIT 1
                """,
                (symbol, horizon, now_iso),
            ).fetchone()
        if not row:
            return None
        return self._row_to_signal(row)

    def list_signals_with_outcomes(
        self,
        symbol: Optional[str] = None,
        horizon: Optional[str] = None,
        limit: int = 100,
    ) -> List[SignalOutcomeRecord]:
        with self._lock, self._connect_sqlite() as conn:
            query = """
                SELECT
                    s.id AS signal_id, s.symbol, s.horizon, s.signal, s.entry_price,
                    s.stop_loss, s.take_profit, s.model_version, s.published_at,
                    o.status, o.exit_price, o.mfe_pips, o.mae_pips,
                    o.spread_cost_pips, o.slippage_cost_pips, o.net_return_pct,
                    o.net_r_multiple, o.outcome_methodology, o.resolved_at
                FROM signals s
                JOIN signal_outcomes o ON o.signal_id = s.id
                WHERE 1=1
            """
            params: List[Any] = []
            if symbol:
                query += " AND s.symbol = ?"
                params.append(symbol)
            if horizon:
                query += " AND s.horizon = ?"
                params.append(horizon)
            query += " ORDER BY s.published_at DESC LIMIT ?"
            params.append(limit)
            rows = conn.execute(query, params).fetchall()

        return [
            SignalOutcomeRecord(
                signal_id=r["signal_id"],
                symbol=r["symbol"],
                horizon=r["horizon"],
                signal=r["signal"],
                status=r["status"],
                entry_price=r["entry_price"],
                stop_loss=r["stop_loss"],
                take_profit=r["take_profit"],
                exit_price=r["exit_price"],
                mfe_pips=r["mfe_pips"],
                mae_pips=r["mae_pips"],
                spread_cost_pips=r["spread_cost_pips"] or 0.0,
                slippage_cost_pips=r["slippage_cost_pips"] or 0.0,
                net_return_pct=r["net_return_pct"],
                net_r_multiple=r["net_r_multiple"],
                model_version=r["model_version"],
                published_at=_parse_dt(r["published_at"]),
                resolved_at=_parse_dt(r["resolved_at"]) if r["resolved_at"] else None,
                outcome_methodology=r["outcome_methodology"],
            )
            for r in rows
        ]

    def list_recent_signals(
        self, symbol: Optional[str] = None, horizon: Optional[str] = None, limit: int = 50
    ) -> List[SignalRecord]:
        with self._lock, self._connect_sqlite() as conn:
            query = """
                SELECT s.*, COALESCE(o.status, 'ACTIVE') AS outcome_status
                FROM signals s
                LEFT JOIN signal_outcomes o ON o.signal_id = s.id
                WHERE 1=1
            """
            params: List[Any] = []
            if symbol:
                query += " AND s.symbol = ?"
                params.append(symbol)
            if horizon:
                query += " AND s.horizon = ?"
                params.append(horizon)
            query += " ORDER BY s.published_at DESC LIMIT ?"
            params.append(limit)
            rows = conn.execute(query, params).fetchall()
        return [self._row_to_signal(r) for r in rows]

    def upsert_health(self, health: SystemComponentHealth) -> None:
        with self._lock, self._connect_sqlite() as conn:
            conn.execute(
                """
                INSERT INTO system_health (
                    component, status, provider_name, last_heartbeat_at,
                    last_market_update_at, active_model_version, details
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(component) DO UPDATE SET
                    status = excluded.status,
                    provider_name = excluded.provider_name,
                    last_heartbeat_at = excluded.last_heartbeat_at,
                    last_market_update_at = excluded.last_market_update_at,
                    active_model_version = excluded.active_model_version,
                    details = excluded.details
                """,
                (
                    health.component,
                    health.status,
                    health.provider_name,
                    _iso(health.last_heartbeat_at),
                    _iso(health.last_market_update_at),
                    health.active_model_version,
                    json.dumps(health.details),
                ),
            )
        if self._supabase is not None:
            try:
                self._supabase.table("system_health").upsert(
                    {
                        "component": health.component,
                        "status": health.status,
                        "provider_name": health.provider_name,
                        "last_heartbeat_at": _iso(health.last_heartbeat_at),
                        "last_market_update_at": _iso(health.last_market_update_at),
                        "active_model_version": health.active_model_version,
                        "details": health.details,
                    },
                    on_conflict="component",
                ).execute()
            except Exception:
                pass

    def get_all_health(self) -> List[SystemComponentHealth]:
        with self._lock, self._connect_sqlite() as conn:
            rows = conn.execute("SELECT * FROM system_health ORDER BY component ASC").fetchall()
        return [
            SystemComponentHealth(
                component=r["component"],
                status=r["status"],
                provider_name=r["provider_name"],
                last_heartbeat_at=_parse_dt(r["last_heartbeat_at"]),
                last_market_update_at=_parse_dt(r["last_market_update_at"])
                if r["last_market_update_at"]
                else None,
                active_model_version=r["active_model_version"],
                details=json.loads(r["details"] or "{}"),
            )
            for r in rows
        ]

    @staticmethod
    def _row_to_signal(row: sqlite3.Row) -> SignalRecord:
        return SignalRecord(
            id=row["id"],
            symbol=row["symbol"],
            horizon=row["horizon"],
            signal=row["signal"],
            entry_price=row["entry_price"],
            stop_loss=row["stop_loss"],
            take_profit=row["take_profit"],
            risk_reward_ratio=row["risk_reward_ratio"],
            atr_value=row["atr_value"],
            spread_pips=row["spread_pips"],
            model_probability=float(row["model_probability"]),
            confidence_pct=float(row["confidence_pct"]),
            model_version=row["model_version"],
            reasoning=row["reasoning"],
            hold_reason=row["hold_reason"],
            indicator_snapshot=json.loads(row["indicator_snapshot"] or "{}"),
            data_timestamp=_parse_dt(row["data_timestamp"]),
            published_at=_parse_dt(row["published_at"]),
            expires_at=_parse_dt(row["expires_at"]),
            outcome_status=row["outcome_status"],
        )
