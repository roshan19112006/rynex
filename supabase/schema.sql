-- SQL Schema for Rynex Trader (AI Chart Analyses & Candle-Locked Predictions)

CREATE TABLE IF NOT EXISTS chart_analyses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  instrument VARCHAR(50) NOT NULL,
  market VARCHAR(50) NOT NULL,
  timeframe VARCHAR(50) NOT NULL,
  trading_style VARCHAR(50) NOT NULL,
  image_url TEXT,
  recommendation VARCHAR(20) NOT NULL, -- 'BUY', 'SELL', 'HOLD'
  market_direction VARCHAR(20) NOT NULL,
  trend_strength VARCHAR(20) NOT NULL,
  entry_zone VARCHAR(100),
  stop_loss VARCHAR(100),
  take_profit_1 VARCHAR(100),
  take_profit_2 VARCHAR(100),
  risk_to_reward VARCHAR(50),
  confidence_score INTEGER,
  candlestick_analysis JSONB,
  market_structure JSONB,
  support_resistance JSONB,
  technical_indicators JSONB,
  decision_explanation JSONB,
  live_validation JSONB,
  engine_used VARCHAR(50)
);

CREATE INDEX IF NOT EXISTS idx_chart_analyses_created_at ON chart_analyses(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_chart_analyses_instrument ON chart_analyses(instrument);

-- Locked Timeframe Signals (persists signals strictly across their candle validity window)
CREATE TABLE IF NOT EXISTS locked_signals (
  id TEXT PRIMARY KEY,
  lock_key TEXT UNIQUE NOT NULL,
  instrument VARCHAR(40) NOT NULL,
  timeframe VARCHAR(20) NOT NULL,
  recommendation VARCHAR(10) NOT NULL CHECK (recommendation IN ('BUY', 'SELL', 'HOLD')),
  market_trend VARCHAR(20) NOT NULL,
  entry_price VARCHAR(60) NOT NULL,
  target_price VARCHAR(60) NOT NULL,
  target_price_2 VARCHAR(60),
  stop_loss VARCHAR(60) NOT NULL,
  risk_to_reward VARCHAR(40) NOT NULL,
  confidence_score INTEGER NOT NULL,
  start_time TIMESTAMPTZ NOT NULL,
  expiry_time TIMESTAMPTZ NOT NULL,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_locked_signals_lookup ON locked_signals(instrument, timeframe, expiry_time DESC);
CREATE INDEX IF NOT EXISTS idx_locked_signals_start ON locked_signals(start_time DESC);

ALTER TABLE chart_analyses ENABLE ROW LEVEL SECURITY;
ALTER TABLE locked_signals ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'chart_analyses' AND policyname = 'Allow public read chart_analyses'
  ) THEN
    CREATE POLICY "Allow public read chart_analyses" ON chart_analyses FOR SELECT TO anon, authenticated USING (true);
    CREATE POLICY "Allow public insert chart_analyses" ON chart_analyses FOR INSERT TO anon, authenticated WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'locked_signals' AND policyname = 'Allow public read locked_signals'
  ) THEN
    CREATE POLICY "Allow public read locked_signals" ON locked_signals FOR SELECT TO anon, authenticated USING (true);
    CREATE POLICY "Allow public insert locked_signals" ON locked_signals FOR INSERT TO anon, authenticated WITH CHECK (true);
  END IF;
END $$;
