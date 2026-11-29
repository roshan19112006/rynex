-- SQL Schema for Supabase AI Chart Analysis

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

-- Index for fast user queries
CREATE INDEX IF NOT EXISTS idx_chart_analyses_created_at ON chart_analyses(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_chart_analyses_instrument ON chart_analyses(instrument);
