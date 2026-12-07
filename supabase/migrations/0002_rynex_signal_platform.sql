-- Migration 0002: RYNEX AI Real-Time Forex & Crypto Signal Platform
-- Preserves existing tables (chart_analyses, locked_signals) non-destructively.

-- 1. Core Supported Assets (Strictly the 8 supported primary instruments)
CREATE TABLE IF NOT EXISTS public.assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  symbol VARCHAR(20) NOT NULL UNIQUE,
  display_name VARCHAR(80) NOT NULL,
  asset_class VARCHAR(20) NOT NULL CHECK (asset_class IN ('Forex', 'Metals', 'Cryptocurrency')),
  base_currency VARCHAR(12) NOT NULL,
  quote_currency VARCHAR(12) NOT NULL,
  price_precision SMALLINT NOT NULL CHECK (price_precision BETWEEN 0 AND 8),
  pip_size NUMERIC(18, 8) NOT NULL CHECK (pip_size > 0),
  max_spread_pips NUMERIC(10, 4) NOT NULL CHECK (max_spread_pips >= 0),
  twelvedata_symbol VARCHAR(32) NOT NULL,
  polygon_symbol VARCHAR(32) NOT NULL,
  tradingview_symbol VARCHAR(40) NOT NULL,
  yahoo_symbol VARCHAR(32) NOT NULL,
  trading_hours VARCHAR(30) NOT NULL DEFAULT '24/5 FX',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed exact 8 supported instruments idempotently
INSERT INTO public.assets (
  symbol, display_name, asset_class, base_currency, quote_currency,
  price_precision, pip_size, max_spread_pips,
  twelvedata_symbol, polygon_symbol, tradingview_symbol, yahoo_symbol, trading_hours
)
VALUES
  ('EUR/USD', 'Euro / US Dollar', 'Forex', 'EUR', 'USD', 5, 0.00010000, 2.5, 'EUR/USD', 'C:EURUSD', 'FX:EURUSD', 'EURUSD=X', '24/5 FX'),
  ('GBP/USD', 'British Pound / US Dollar', 'Forex', 'GBP', 'USD', 5, 0.00010000, 3.0, 'GBP/USD', 'C:GBPUSD', 'FX:GBPUSD', 'GBPUSD=X', '24/5 FX'),
  ('USD/JPY', 'US Dollar / Japanese Yen', 'Forex', 'USD', 'JPY', 3, 0.01000000, 2.8, 'USD/JPY', 'C:USDJPY', 'FX:USDJPY', 'USDJPY=X', '24/5 FX'),
  ('XAU/USD', 'Gold Spot / US Dollar', 'Metals', 'XAU', 'USD', 2, 0.10000000, 8.0, 'XAU/USD', 'C:XAUUSD', 'OANDA:XAUUSD', 'GC=F', '23/5 Metals'),
  ('AUD/USD', 'Australian Dollar / US Dollar', 'Forex', 'AUD', 'USD', 5, 0.00010000, 3.0, 'AUD/USD', 'C:AUDUSD', 'FX:AUDUSD', 'AUDUSD=X', '24/5 FX'),
  ('USD/INR', 'US Dollar / Indian Rupee', 'Forex', 'USD', 'INR', 4, 0.01000000, 6.0, 'USD/INR', 'C:USDINR', 'FX_IDC:USDINR', 'USDINR=X', '24/5 FX / IST'),
  ('BTC/USD', 'Bitcoin / US Dollar', 'Cryptocurrency', 'BTC', 'USD', 2, 1.00000000, 50.0, 'BTC/USD', 'X:BTCUSD', 'COINBASE:BTCUSD', 'BTC-USD', '24/7 Spot'),
  ('ETH/USD', 'Ethereum / US Dollar', 'Cryptocurrency', 'ETH', 'USD', 2, 0.10000000, 25.0, 'ETH/USD', 'X:ETHUSD', 'COINBASE:ETHUSD', 'ETH-USD', '24/7 Spot')
ON CONFLICT (symbol) DO UPDATE SET
  display_name = EXCLUDED.display_name,
  asset_class = EXCLUDED.asset_class,
  price_precision = EXCLUDED.price_precision,
  pip_size = EXCLUDED.pip_size,
  max_spread_pips = EXCLUDED.max_spread_pips,
  twelvedata_symbol = EXCLUDED.twelvedata_symbol,
  polygon_symbol = EXCLUDED.polygon_symbol,
  tradingview_symbol = EXCLUDED.tradingview_symbol,
  yahoo_symbol = EXCLUDED.yahoo_symbol,
  trading_hours = EXCLUDED.trading_hours,
  updated_at = NOW();

-- 2. Historical & Live 1-Minute (and aggregated 5m/10m/15m) OHLC Candles
CREATE TABLE IF NOT EXISTS public.market_candles (
  id BIGSERIAL PRIMARY KEY,
  asset_id UUID NOT NULL REFERENCES public.assets(id) ON DELETE CASCADE,
  timeframe VARCHAR(8) NOT NULL CHECK (timeframe IN ('1m', '5m', '10m', '15m')),
  open_time TIMESTAMPTZ NOT NULL,
  close_time TIMESTAMPTZ NOT NULL,
  open NUMERIC(18, 6) NOT NULL,
  high NUMERIC(18, 6) NOT NULL,
  low NUMERIC(18, 6) NOT NULL,
  close NUMERIC(18, 6) NOT NULL,
  volume NUMERIC(22, 6) NOT NULL DEFAULT 0,
  is_closed BOOLEAN NOT NULL DEFAULT true,
  provider VARCHAR(40) NOT NULL,
  ingested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_market_candles_bar UNIQUE (asset_id, timeframe, open_time),
  CONSTRAINT chk_candle_ohlc CHECK (high >= GREATEST(open, close) AND low <= LEAST(open, close) AND close_time > open_time)
);

CREATE INDEX IF NOT EXISTS idx_market_candles_lookup
  ON public.market_candles (asset_id, timeframe, open_time DESC);

-- 3. Latest & Streaming Top-of-Book Quotes (Bid / Ask / Spread / Freshness)
CREATE TABLE IF NOT EXISTS public.market_quotes (
  id BIGSERIAL PRIMARY KEY,
  asset_id UUID NOT NULL REFERENCES public.assets(id) ON DELETE CASCADE,
  bid NUMERIC(18, 6),
  ask NUMERIC(18, 6),
  mid NUMERIC(18, 6) NOT NULL,
  spread NUMERIC(18, 6),
  spread_pips NUMERIC(12, 4),
  daily_change NUMERIC(18, 6),
  daily_change_pct NUMERIC(8, 4),
  market_status VARCHAR(20) NOT NULL CHECK (market_status IN ('OPEN', '24/7', 'CLOSED', 'DEGRADED', 'UNAVAILABLE')),
  provider VARCHAR(40) NOT NULL,
  quote_timestamp TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_stale BOOLEAN NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS idx_market_quotes_latest
  ON public.market_quotes (asset_id, received_at DESC);

-- 4. Completed-Candle Technical Features (Strict <= candle_time snapshot, zero future leakage)
CREATE TABLE IF NOT EXISTS public.technical_features (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL REFERENCES public.assets(id) ON DELETE CASCADE,
  timeframe VARCHAR(8) NOT NULL CHECK (timeframe IN ('1m', '5m', '10m', '15m')),
  candle_time TIMESTAMPTZ NOT NULL,
  ema_9 NUMERIC(18, 6),
  ema_20 NUMERIC(18, 6),
  ema_50 NUMERIC(18, 6),
  ema_200 NUMERIC(18, 6),
  rsi_14 NUMERIC(8, 4),
  macd_line NUMERIC(18, 6),
  macd_signal NUMERIC(18, 6),
  macd_hist NUMERIC(18, 6),
  atr_14 NUMERIC(18, 6),
  bb_upper NUMERIC(18, 6),
  bb_middle NUMERIC(18, 6),
  bb_lower NUMERIC(18, 6),
  stoch_rsi_k NUMERIC(8, 4),
  stoch_rsi_d NUMERIC(8, 4),
  vwap NUMERIC(18, 6),
  feature_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_technical_features_bar UNIQUE (asset_id, timeframe, candle_time)
);

CREATE INDEX IF NOT EXISTS idx_technical_features_lookup
  ON public.technical_features (asset_id, timeframe, candle_time DESC);

-- 5. Versioned ML Models (Asset + Horizon specific XGBoost + Calibrator registry)
CREATE TABLE IF NOT EXISTS public.model_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_tag VARCHAR(64) NOT NULL UNIQUE,
  asset_symbol VARCHAR(20) NOT NULL,
  horizon VARCHAR(8) NOT NULL CHECK (horizon IN ('5m', '10m', '15m')),
  algorithm VARCHAR(40) NOT NULL DEFAULT 'xgboost_calibrated',
  feature_schema_hash VARCHAR(64) NOT NULL,
  train_start TIMESTAMPTZ NOT NULL,
  train_end TIMESTAMPTZ NOT NULL,
  validation_accuracy NUMERIC(6, 4),
  validation_log_loss NUMERIC(8, 6),
  brier_score NUMERIC(8, 6),
  sample_count INTEGER NOT NULL CHECK (sample_count >= 0),
  walk_forward_folds INTEGER NOT NULL DEFAULT 0,
  calibration_method VARCHAR(24) NOT NULL DEFAULT 'sigmoid',
  artifact_path TEXT NOT NULL,
  metrics_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_model_versions_active
  ON public.model_versions (asset_symbol, horizon, is_active);

-- 6. Raw & Calibrated Model Predictions (3-class UP / DOWN / SIDEWAYS)
CREATE TABLE IF NOT EXISTS public.model_predictions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL REFERENCES public.assets(id) ON DELETE CASCADE,
  horizon VARCHAR(8) NOT NULL CHECK (horizon IN ('5m', '10m', '15m')),
  model_version_id UUID NOT NULL REFERENCES public.model_versions(id) ON DELETE RESTRICT,
  candle_time TIMESTAMPTZ NOT NULL,
  predicted_class VARCHAR(12) NOT NULL CHECK (predicted_class IN ('UP', 'DOWN', 'SIDEWAYS')),
  prob_up NUMERIC(6, 4) NOT NULL CHECK (prob_up >= 0 AND prob_up <= 1),
  prob_down NUMERIC(6, 4) NOT NULL CHECK (prob_down >= 0 AND prob_down <= 1),
  prob_sideways NUMERIC(6, 4) NOT NULL CHECK (prob_sideways >= 0 AND prob_sideways <= 1),
  calibrated_confidence NUMERIC(6, 4) NOT NULL CHECK (calibrated_confidence >= 0 AND calibrated_confidence <= 1),
  features_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  predicted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_model_prediction_bar UNIQUE (asset_id, horizon, candle_time, model_version_id)
);

CREATE INDEX IF NOT EXISTS idx_model_predictions_lookup
  ON public.model_predictions (asset_id, horizon, predicted_at DESC);

-- 7. Immutable Published Signals (Never mutated retrospectively once inserted)
CREATE TABLE IF NOT EXISTS public.signals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL REFERENCES public.assets(id) ON DELETE RESTRICT,
  symbol VARCHAR(20) NOT NULL,
  horizon VARCHAR(8) NOT NULL CHECK (horizon IN ('5m', '10m', '15m')),
  signal VARCHAR(8) NOT NULL CHECK (signal IN ('BUY', 'SELL', 'HOLD')),
  entry_price NUMERIC(18, 6),
  stop_loss NUMERIC(18, 6),
  take_profit NUMERIC(18, 6),
  risk_reward_ratio NUMERIC(8, 3),
  atr_value NUMERIC(18, 6),
  spread_pips NUMERIC(10, 4),
  model_probability NUMERIC(6, 4) NOT NULL CHECK (model_probability >= 0 AND model_probability <= 1),
  confidence_pct NUMERIC(5, 2) NOT NULL CHECK (confidence_pct >= 0 AND confidence_pct <= 100),
  model_version VARCHAR(64) NOT NULL,
  prediction_id UUID REFERENCES public.model_predictions(id) ON DELETE SET NULL,
  indicator_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  reasoning TEXT NOT NULL,
  hold_reason TEXT,
  data_timestamp TIMESTAMPTZ NOT NULL,
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  CONSTRAINT chk_signal_window CHECK (expires_at > published_at),
  CONSTRAINT chk_signal_buy_sl_tp CHECK (
    signal <> 'BUY' OR (entry_price IS NOT NULL AND stop_loss IS NOT NULL AND take_profit IS NOT NULL AND stop_loss < entry_price AND take_profit > entry_price)
  ),
  CONSTRAINT chk_signal_sell_sl_tp CHECK (
    signal <> 'SELL' OR (entry_price IS NOT NULL AND stop_loss IS NOT NULL AND take_profit IS NOT NULL AND stop_loss > entry_price AND take_profit < entry_price)
  )
);

CREATE INDEX IF NOT EXISTS idx_signals_symbol_horizon_pub
  ON public.signals (symbol, horizon, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_signals_expires
  ON public.signals (expires_at DESC);

-- 8. Signal Outcomes (Tracked separately from immutable signals)
CREATE TABLE IF NOT EXISTS public.signal_outcomes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  signal_id UUID NOT NULL UNIQUE REFERENCES public.signals(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL CHECK (status IN ('ACTIVE', 'EXPIRED', 'TARGET HIT', 'STOP-LOSS HIT', 'INVALIDATED')),
  exit_price NUMERIC(18, 6),
  mfe_pips NUMERIC(14, 4),
  mae_pips NUMERIC(14, 4),
  spread_cost_pips NUMERIC(10, 4) NOT NULL DEFAULT 0,
  slippage_cost_pips NUMERIC(10, 4) NOT NULL DEFAULT 0,
  gross_return_pct NUMERIC(10, 4),
  net_return_pct NUMERIC(10, 4),
  net_r_multiple NUMERIC(8, 4),
  outcome_methodology TEXT NOT NULL,
  evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_signal_outcomes_status
  ON public.signal_outcomes (status, resolved_at DESC);

-- 9. System Health & Worker Heartbeats (Non-secret observability)
CREATE TABLE IF NOT EXISTS public.system_health (
  component VARCHAR(40) PRIMARY KEY,
  status VARCHAR(20) NOT NULL CHECK (status IN ('HEALTHY', 'DEGRADED', 'UNAVAILABLE', 'DEV_MODE')),
  provider_name VARCHAR(40),
  last_heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_market_update_at TIMESTAMPTZ,
  active_model_version VARCHAR(64),
  details JSONB NOT NULL DEFAULT '{}'::jsonb
);

-- Enable Row Level Security across all new tables
ALTER TABLE public.assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_candles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.technical_features ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.model_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.model_predictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.signals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.signal_outcomes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_health ENABLE ROW LEVEL SECURITY;

-- Public read-only access for dashboard & Realtime; writes exclusively via service_role backend
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'assets', 'market_candles', 'market_quotes', 'technical_features',
    'model_versions', 'model_predictions', 'signals', 'signal_outcomes', 'system_health'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "public_read_%s" ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE POLICY "public_read_%s" ON public.%I FOR SELECT TO anon, authenticated USING (true);', tbl, tbl);
  END LOOP;
END $$;

-- Add live tables to Supabase Realtime publication safely
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.market_quotes;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.signals;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.signal_outcomes;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.system_health;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
