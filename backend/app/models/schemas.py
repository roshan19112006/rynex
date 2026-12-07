from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field

SignalType = Literal["BUY", "SELL", "HOLD"]
OutcomeStatus = Literal["ACTIVE", "EXPIRED", "TARGET HIT", "STOP-LOSS HIT", "INVALIDATED"]
HorizonType = Literal["5m", "10m", "15m"]
PredictedClass = Literal["UP", "DOWN", "SIDEWAYS"]


class CandleBar(BaseModel):
    symbol: str
    timeframe: Literal["1m", "5m", "10m", "15m"]
    open_time: datetime
    close_time: datetime
    open: float
    high: float
    low: float
    close: float
    volume: float = 0.0
    is_closed: bool = True
    provider: str


class LiveQuote(BaseModel):
    symbol: str
    display_name: str
    asset_class: str
    precision: int
    bid: Optional[float] = None
    ask: Optional[float] = None
    mid: Optional[float] = None
    spread: Optional[float] = None
    spread_pips: Optional[float] = None
    daily_change: Optional[float] = None
    daily_change_pct: Optional[float] = None
    market_status: Literal["OPEN", "24/7", "CLOSED", "DEGRADED", "UNAVAILABLE"]
    connection_status: Literal["CONNECTED", "STALE", "DISCONNECTED", "UNAVAILABLE"]
    provider: str
    quote_timestamp: Optional[datetime] = None
    received_at: datetime
    is_stale: bool = True
    data_age_seconds: Optional[float] = None


class IndicatorSnapshot(BaseModel):
    candle_time: datetime
    ema_9: float
    ema_20: float
    ema_50: float
    ema_200: Optional[float] = None
    rsi_14: float
    macd_line: float
    macd_signal: float
    macd_hist: float
    atr_14: float
    atr_pct: float
    bb_upper: float
    bb_middle: float
    bb_lower: float
    bb_position: str
    stoch_rsi_k: float
    stoch_rsi_d: float
    vwap: Optional[float] = None
    support_level: float
    resistance_level: float
    momentum_pct: float
    volatility_regime: Literal["Low", "Normal", "Elevated"]
    candle_pattern: str
    trend: Literal["Bullish", "Bearish", "Sideways"]


class ModelPredictionOut(BaseModel):
    symbol: str
    horizon: HorizonType
    model_version: str
    candle_time: datetime
    predicted_class: PredictedClass
    prob_up: float = Field(ge=0.0, le=1.0)
    prob_down: float = Field(ge=0.0, le=1.0)
    prob_sideways: float = Field(ge=0.0, le=1.0)
    calibrated_confidence: float = Field(ge=0.0, le=1.0)
    predicted_at: datetime


class SignalRecord(BaseModel):
    id: str
    symbol: str
    horizon: HorizonType
    signal: SignalType
    entry_price: Optional[float] = None
    stop_loss: Optional[float] = None
    take_profit: Optional[float] = None
    risk_reward_ratio: Optional[float] = None
    atr_value: Optional[float] = None
    spread_pips: Optional[float] = None
    model_probability: float
    confidence_pct: float
    model_version: str
    reasoning: str
    hold_reason: Optional[str] = None
    indicator_snapshot: Dict[str, Any]
    data_timestamp: datetime
    published_at: datetime
    expires_at: datetime
    outcome_status: OutcomeStatus = "ACTIVE"


class SignalOutcomeRecord(BaseModel):
    signal_id: str
    symbol: str
    horizon: HorizonType
    signal: SignalType
    status: OutcomeStatus
    entry_price: Optional[float] = None
    stop_loss: Optional[float] = None
    take_profit: Optional[float] = None
    exit_price: Optional[float] = None
    mfe_pips: Optional[float] = None
    mae_pips: Optional[float] = None
    spread_cost_pips: float = 0.0
    slippage_cost_pips: float = 0.0
    net_return_pct: Optional[float] = None
    net_r_multiple: Optional[float] = None
    model_version: str
    published_at: datetime
    resolved_at: Optional[datetime] = None
    outcome_methodology: str


class PerformanceAnalytics(BaseModel):
    total_generated_signals: int
    resolved_signals: int
    active_signals: int
    hold_signals: int
    hold_frequency_pct: float
    sufficient_sample: bool
    minimum_required_sample: int
    win_rate_pct: Optional[float] = None
    buy_stats: Dict[str, Any]
    sell_stats: Dict[str, Any]
    by_instrument: List[Dict[str, Any]]
    by_horizon: List[Dict[str, Any]]
    avg_favorable_pips: Optional[float] = None
    avg_adverse_pips: Optional[float] = None
    profit_factor: Optional[float] = None
    max_drawdown_pct: Optional[float] = None
    methodology_note: str


class SystemComponentHealth(BaseModel):
    component: str
    status: Literal["HEALTHY", "DEGRADED", "UNAVAILABLE", "DEV_MODE"]
    provider_name: Optional[str] = None
    last_heartbeat_at: datetime
    last_market_update_at: Optional[datetime] = None
    active_model_version: Optional[str] = None
    details: Dict[str, Any] = Field(default_factory=dict)
