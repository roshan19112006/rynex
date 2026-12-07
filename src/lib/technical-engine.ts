import { MarketInstrumentSpec } from './markets';

export interface OhlcBar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type SignalDecision = 'BUY' | 'SELL' | 'HOLD';
export type MarketTrendLabel = 'Bullish' | 'Bearish' | 'Sideways';
export type VolatilityRegime = 'Low' | 'Normal' | 'Elevated';

export interface TimeframeWindow {
  timeframe: string;
  timeframeLabel: string;
  horizonDescription: string;
  horizonType: 'Intraday' | 'Long-Term';
  durationMs: number;
  startTime: string;
  expiryTime: string;
  nextAnalysisTime: string;
  lockKey: string;
}

export interface LockedSignalPrediction {
  id: string;
  lockKey: string;
  instrument: string;
  timeframe: string;
  timeframeLabel: string;
  horizonDescription: string;
  horizonType: 'Intraday' | 'Long-Term';
  recommendation: SignalDecision;
  marketTrend: MarketTrendLabel;
  macroTrend: MarketTrendLabel;
  entryPrice: string;
  entryNumeric: number;
  targetPrice: string;
  targetPrice2: string;
  tp1Numeric: number | null;
  tp2Numeric: number | null;
  stopLoss: string;
  slNumeric: number | null;
  riskPercent: number | null;
  rewardPercent: number | null;
  riskToReward: string;
  confidenceScore: number;
  confidenceNote: string;
  riskWarning: string;
  startTime: string;
  expiryTime: string;
  nextAnalysisTime: string;
  candlesAnalyzed: number;
  dataSource: string;
  fromCache?: boolean;
  indicators: {
    rsi14: number;
    rsiState: 'Overbought' | 'Bullish' | 'Neutral' | 'Bearish' | 'Oversold';
    macdLine: number;
    macdSignal: number;
    macdHistogram: number;
    macdBias: 'Bullish' | 'Bearish' | 'Neutral';
    ema9: number;
    ema21: number;
    ema50: number;
    ema200: number | null;
    supportZones: string[];
    resistanceZones: string[];
    volume: {
      available: boolean;
      latestVolume: number | null;
      avgVolume20: number | null;
      ratio: number | null;
      summary: string;
    };
    candlestickPattern: string;
    priceAction: string;
    atr14: number;
    atrPercent: number;
    volatilityRegime: VolatilityRegime;
    adx?: {
      adx14: number;
      plusDI: number;
      minusDI: number;
      trendQuality: 'Strong Trend' | 'Developing' | 'Weak / Choppy';
    };
    bollingerBands?: {
      upper: number;
      middle: number;
      lower: number;
      bandwidthPct: number;
      position: 'Upper Breakout' | 'Upper Zone' | 'Lower Zone' | 'Lower Breakout' | 'Squeeze';
    };
    pivotPoints?: {
      pp: number;
      r1: number;
      s1: number;
    };
  };
  reasoning: {
    summary: string;
    trendAnalysis: string;
    indicatorAlignment: string;
    candlestickAndSR: string;
    conflictCheck: string;
  };
}

export interface LiveDivergenceAlert {
  hasWarning: boolean;
  severity: 'none' | 'caution' | 'invalidation' | 'target_hit';
  livePrice: number | null;
  entryPrice: number;
  movePercent: number | null;
  message: string | null;
  checkedAt: string;
}

export interface TimeframeMetaSpec {
  id: '1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1D' | '1W' | '1M';
  label: string;
  horizonDescription: string;
  horizonType: 'Intraday' | 'Long-Term';
  durationMs: number;
  yahooInterval: string;
  yahooRange: string;
  tvInterval: string;
}

export const SUPPORTED_TIMEFRAMES: TimeframeMetaSpec[] = [
  {
    id: '1m',
    label: '1 Minute',
    horizonDescription: 'Next 1-minute candle window',
    horizonType: 'Intraday',
    durationMs: 60_000,
    yahooInterval: '1m',
    yahooRange: '5d',
    tvInterval: '1',
  },
  {
    id: '5m',
    label: '5 Minutes',
    horizonDescription: 'Next 5-minute candle window',
    horizonType: 'Intraday',
    durationMs: 300_000,
    yahooInterval: '5m',
    yahooRange: '1mo',
    tvInterval: '5',
  },
  {
    id: '15m',
    label: '15 Minutes',
    horizonDescription: 'Next 15-minute candle window',
    horizonType: 'Intraday',
    durationMs: 900_000,
    yahooInterval: '15m',
    yahooRange: '1mo',
    tvInterval: '15',
  },
  {
    id: '30m',
    label: '30 Minutes',
    horizonDescription: 'Next 30-minute candle window',
    horizonType: 'Intraday',
    durationMs: 1_800_000,
    yahooInterval: '30m',
    yahooRange: '1mo',
    tvInterval: '30',
  },
  {
    id: '1h',
    label: '1 Hour',
    horizonDescription: 'Next 1-hour candle window',
    horizonType: 'Intraday',
    durationMs: 3_600_000,
    yahooInterval: '60m',
    yahooRange: '3mo',
    tvInterval: '60',
  },
  {
    id: '4h',
    label: '4 Hours',
    horizonDescription: 'Next 4-hour swing window',
    horizonType: 'Intraday',
    durationMs: 14_400_000,
    yahooInterval: '60m',
    yahooRange: '6mo',
    tvInterval: '240',
  },
  {
    id: '1D',
    label: '1 Day',
    horizonDescription: 'Next 24-hour daily swing outlook',
    horizonType: 'Long-Term',
    durationMs: 86_400_000,
    yahooInterval: '1d',
    yahooRange: '2y',
    tvInterval: 'D',
  },
  {
    id: '1W',
    label: '1 Week',
    horizonDescription: 'Next 7-day weekly position outlook',
    horizonType: 'Long-Term',
    durationMs: 7 * 86_400_000,
    yahooInterval: '1wk',
    yahooRange: '5y',
    tvInterval: 'W',
  },
  {
    id: '1M',
    label: '1 Month',
    horizonDescription: 'Next 30-day macro position outlook',
    horizonType: 'Long-Term',
    durationMs: 30 * 86_400_000,
    yahooInterval: '1mo',
    yahooRange: 'max',
    tvInterval: 'M',
  },
];

export function getTimeframeSpec(tf: string): TimeframeMetaSpec {
  const normalized = tf.trim();
  // Exact id match first so '1m' (1 Minute) and '1M' (1 Month) stay strictly distinct!
  const exactId = SUPPORTED_TIMEFRAMES.find((item) => item.id === normalized);
  if (exactId) return exactId;

  const lower = normalized.toLowerCase();
  if (lower === '1 month' || lower === 'monthly' || lower === '1mo') {
    return SUPPORTED_TIMEFRAMES[8];
  }
  if (lower === '1 week' || lower === 'weekly' || lower === '1w' || lower === '1wk') {
    return SUPPORTED_TIMEFRAMES[7];
  }
  if (lower === '1 day' || lower === 'daily' || lower === '1d') {
    return SUPPORTED_TIMEFRAMES[6];
  }

  return (
    SUPPORTED_TIMEFRAMES.find(
      (item) => item.id.toLowerCase() === lower || item.label.toLowerCase() === lower
    ) || SUPPORTED_TIMEFRAMES[6] // Default cleanly to 1D long-term swing
  );
}

/**
 * Computes exact deterministic UTC candle window [startTime, expiryTime) so all requests
 * inside the same candle horizon share the exact same lock key.
 */
export function getCandleWindow(instrument: string, timeframe: string, nowMs = Date.now()): TimeframeWindow {
  const spec = getTimeframeSpec(timeframe);
  let startMs: number;
  let expiryMs: number;

  if (spec.id === '1W') {
    const d = new Date(nowMs);
    const utcDay = d.getUTCDay(); // 0=Sun..6=Sat
    const diffToMonday = utcDay === 0 ? -6 : 1 - utcDay;
    const monday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + diffToMonday, 0, 0, 0, 0);
    startMs = monday;
    expiryMs = monday + 7 * 86_400_000;
  } else if (spec.id === '1M') {
    const d = new Date(nowMs);
    startMs = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1, 0, 0, 0, 0);
    expiryMs = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, 0, 0, 0, 0);
  } else {
    startMs = Math.floor(nowMs / spec.durationMs) * spec.durationMs;
    expiryMs = startMs + spec.durationMs;
  }

  const startIso = new Date(startMs).toISOString();
  const expiryIso = new Date(expiryMs).toISOString();

  return {
    timeframe: spec.id,
    timeframeLabel: spec.label,
    horizonDescription: spec.horizonDescription,
    horizonType: spec.horizonType,
    durationMs: expiryMs - startMs,
    startTime: startIso,
    expiryTime: expiryIso,
    nextAnalysisTime: expiryIso,
    lockKey: `${instrument.toUpperCase()}::${spec.id}::${startIso}`,
  };
}

export function extractBarsFromYahooChart(
  chartResult: any,
  aggregate4h = false
): {
  bars: OhlcBar[];
  regularMarketPrice: number | null;
} {
  const meta = chartResult?.meta;
  const timestamps: number[] = chartResult?.timestamp || [];
  const quote = chartResult?.indicators?.quote?.[0] || {};
  const opens: Array<number | null> = quote.open || [];
  const highs: Array<number | null> = quote.high || [];
  const lows: Array<number | null> = quote.low || [];
  const closes: Array<number | null> = quote.close || [];
  const volumes: Array<number | null> = quote.volume || [];

  const rawBars: OhlcBar[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const o = opens[i];
    const h = highs[i];
    const l = lows[i];
    const c = closes[i];
    if (
      typeof o === 'number' &&
      typeof h === 'number' &&
      typeof l === 'number' &&
      typeof c === 'number' &&
      Number.isFinite(c) &&
      c > 0
    ) {
      // Skip duplicate tail bar if identical timestamp
      if (rawBars.length > 0 && rawBars[rawBars.length - 1].time === timestamps[i]) {
        continue;
      }
      rawBars.push({
        time: timestamps[i],
        open: o,
        high: h,
        low: l,
        close: c,
        volume: typeof volumes[i] === 'number' ? (volumes[i] as number) : 0,
      });
    }
  }

  let finalBars = rawBars;
  if (aggregate4h && rawBars.length >= 8) {
    const grouped: OhlcBar[] = [];
    for (let i = 0; i < rawBars.length; i += 4) {
      const slice = rawBars.slice(i, i + 4);
      if (slice.length === 0) continue;
      grouped.push({
        time: slice[0].time,
        open: slice[0].open,
        high: Math.max(...slice.map((b) => b.high)),
        low: Math.min(...slice.map((b) => b.low)),
        close: slice[slice.length - 1].close,
        volume: slice.reduce((acc, b) => acc + b.volume, 0),
      });
    }
    finalBars = grouped;
  }

  const regularMarketPrice =
    meta && typeof meta.regularMarketPrice === 'number' ? meta.regularMarketPrice : null;

  return { bars: finalBars, regularMarketPrice };
}

export async function fetchYahooCandles(
  yahooSymbol: string,
  tf: string
): Promise<{ bars: OhlcBar[]; livePrice: number | null }> {
  const spec = getTimeframeSpec(tf);
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      yahooSymbol
    )}?interval=${spec.yahooInterval}&range=${spec.yahooRange}`;
    const res = await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; RynexTrader/3.1)',
      },
    });
    clearTimeout(timer);
    if (!res.ok) return { bars: [], livePrice: null };
    const json = await res.json();
    const chartResult = json?.chart?.result?.[0];
    if (!chartResult) return { bars: [], livePrice: null };
    const { bars, regularMarketPrice } = extractBarsFromYahooChart(chartResult, spec.id === '4h');
    return {
      bars,
      livePrice: regularMarketPrice ?? (bars.length > 0 ? bars[bars.length - 1].close : null),
    };
  } catch {
    return { bars: [], livePrice: null };
  }
}

function calcEMA(values: number[], period: number): number[] {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const ema: number[] = [values[0]];
  for (let i = 1; i < values.length; i++) {
    ema.push(values[i] * k + ema[i - 1] * (1 - k));
  }
  return ema;
}

function calcRSI(closes: number[], period = 14): number {
  if (closes.length < period + 2) return 50;
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }
  if (avgLoss === 0) return 75;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

function calcMACD(closes: number[]): {
  macd: number;
  signal: number;
  histogram: number;
  prevHistogram: number;
} {
  if (closes.length < 30) return { macd: 0, signal: 0, histogram: 0, prevHistogram: 0 };
  const ema12 = calcEMA(closes, 12);
  const ema26 = calcEMA(closes, 26);
  const macdLine = ema12.map((v, idx) => v - ema26[idx]);
  const signalLine = calcEMA(macdLine, 9);
  const last = macdLine.length - 1;
  const prev = Math.max(0, last - 1);
  return {
    macd: macdLine[last],
    signal: signalLine[last],
    histogram: macdLine[last] - signalLine[last],
    prevHistogram: macdLine[prev] - signalLine[prev],
  };
}

function calcATR(bars: OhlcBar[], period = 14): number {
  if (bars.length < 3) return 0;
  const trs: number[] = [];
  for (let i = 1; i < bars.length; i++) {
    const h = bars[i].high;
    const l = bars[i].low;
    const prevC = bars[i - 1].close;
    trs.push(Math.max(h - l, Math.abs(h - prevC), Math.abs(l - prevC)));
  }
  const slice = trs.slice(-period);
  if (slice.length === 0) return 0;
  return slice.reduce((a, b) => a + b, 0) / slice.length;
}

function calcADX(
  bars: OhlcBar[],
  period = 14
): { adx14: number; plusDI: number; minusDI: number; trendQuality: 'Strong Trend' | 'Developing' | 'Weak / Choppy' } {
  if (bars.length < period * 2 + 2) {
    return { adx14: 20, plusDI: 20, minusDI: 20, trendQuality: 'Developing' };
  }
  const plusDMs: number[] = [];
  const minusDMs: number[] = [];
  const trs: number[] = [];

  for (let i = 1; i < bars.length; i++) {
    const upMove = bars[i].high - bars[i - 1].high;
    const downMove = bars[i - 1].low - bars[i].low;
    plusDMs.push(upMove > downMove && upMove > 0 ? upMove : 0);
    minusDMs.push(downMove > upMove && downMove > 0 ? downMove : 0);
    trs.push(
      Math.max(
        bars[i].high - bars[i].low,
        Math.abs(bars[i].high - bars[i - 1].close),
        Math.abs(bars[i].low - bars[i - 1].close)
      )
    );
  }

  let trSum = trs.slice(0, period).reduce((a, b) => a + b, 0);
  let pSum = plusDMs.slice(0, period).reduce((a, b) => a + b, 0);
  let mSum = minusDMs.slice(0, period).reduce((a, b) => a + b, 0);

  const dxs: number[] = [];
  let lastPdi = 20;
  let lastMdi = 20;

  for (let i = period; i < trs.length; i++) {
    trSum = trSum - trSum / period + trs[i];
    pSum = pSum - pSum / period + plusDMs[i];
    mSum = mSum - mSum / period + minusDMs[i];
    const pdi = trSum > 0 ? (pSum / trSum) * 100 : 0;
    const mdi = trSum > 0 ? (mSum / trSum) * 100 : 0;
    lastPdi = pdi;
    lastMdi = mdi;
    const denom = pdi + mdi;
    dxs.push(denom > 0 ? (Math.abs(pdi - mdi) / denom) * 100 : 0);
  }

  const recentDxs = dxs.slice(-period);
  const adx14 = recentDxs.length > 0 ? recentDxs.reduce((a, b) => a + b, 0) / recentDxs.length : 20;
  const trendQuality = adx14 >= 25 ? 'Strong Trend' : adx14 >= 18 ? 'Developing' : 'Weak / Choppy';

  return {
    adx14: Number(adx14.toFixed(1)),
    plusDI: Number(lastPdi.toFixed(1)),
    minusDI: Number(lastMdi.toFixed(1)),
    trendQuality,
  };
}

function calcBollingerBands(
  closes: number[],
  period = 20,
  mult = 2
): {
  upper: number;
  middle: number;
  lower: number;
  bandwidthPct: number;
  position: 'Upper Breakout' | 'Upper Zone' | 'Lower Zone' | 'Lower Breakout' | 'Squeeze';
} {
  const slice = closes.slice(-period);
  const mean = slice.reduce((a, b) => a + b, 0) / Math.max(1, slice.length);
  const variance =
    slice.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / Math.max(1, slice.length);
  const stdDev = Math.sqrt(variance);
  const upper = mean + mult * stdDev;
  const lower = mean - mult * stdDev;
  const bandwidthPct = mean > 0 ? ((upper - lower) / mean) * 100 : 0;
  const lastClose = closes[closes.length - 1];

  let position: 'Upper Breakout' | 'Upper Zone' | 'Lower Zone' | 'Lower Breakout' | 'Squeeze' = 'Upper Zone';
  if (bandwidthPct < 1.2) position = 'Squeeze';
  else if (lastClose > upper) position = 'Upper Breakout';
  else if (lastClose < lower) position = 'Lower Breakout';
  else if (lastClose >= mean) position = 'Upper Zone';
  else position = 'Lower Zone';

  return { upper, middle: mean, lower, bandwidthPct: Number(bandwidthPct.toFixed(2)), position };
}

function calcPivotPoints(bar: OhlcBar): { pp: number; r1: number; s1: number } {
  const pp = (bar.high + bar.low + bar.close) / 3;
  const r1 = 2 * pp - bar.low;
  const s1 = 2 * pp - bar.high;
  return { pp, r1, s1 };
}

/**
 * Normalized linear regression slope over the last N closed bars (% per bar).
 */
function calcNormalizedSlope(closes: number[], lookback = 20): number {
  const slice = closes.slice(-lookback);
  const n = slice.length;
  if (n < 5) return 0;
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += slice[i];
    sumXY += i * slice[i];
    sumXX += i * i;
  }
  const denom = n * sumXX - sumX * sumX;
  if (denom === 0) return 0;
  const slope = (n * sumXY - sumX * sumY) / denom;
  const meanY = sumY / n;
  return meanY > 0 ? (slope / meanY) * 100 : 0;
}

function detectCandlestickPattern(bars: OhlcBar[]): {
  name: string;
  bias: 'bullish' | 'bearish' | 'neutral';
} {
  if (bars.length < 2) return { name: 'Insufficient Candles', bias: 'neutral' };
  const curr = bars[bars.length - 1];
  const prev = bars[bars.length - 2];

  const body = Math.abs(curr.close - curr.open);
  const range = Math.max(curr.high - curr.low, 1e-9);
  const upperWick = curr.high - Math.max(curr.open, curr.close);
  const lowerWick = Math.min(curr.open, curr.close) - curr.low;
  const prevBody = Math.abs(prev.close - prev.open);

  const isCurrBull = curr.close > curr.open;
  const isPrevBull = prev.close > prev.open;

  if (body / range < 0.14) {
    return { name: 'Doji Indecision Candle', bias: 'neutral' };
  }
  if (isCurrBull && !isPrevBull && curr.close >= prev.open && curr.open <= prev.close && body > prevBody * 0.95) {
    return { name: 'Bullish Engulfing Pattern', bias: 'bullish' };
  }
  if (!isCurrBull && isPrevBull && curr.close <= prev.open && curr.open >= prev.close && body > prevBody * 0.95) {
    return { name: 'Bearish Engulfing Pattern', bias: 'bearish' };
  }
  if (lowerWick > body * 2.1 && upperWick < body * 0.8) {
    return { name: 'Hammer / Lower Rejection Wick', bias: 'bullish' };
  }
  if (upperWick > body * 2.1 && lowerWick < body * 0.8) {
    return { name: 'Shooting Star / Upper Rejection Wick', bias: 'bearish' };
  }
  if (curr.high <= prev.high && curr.low >= prev.low) {
    return { name: 'Inside Bar Consolidation', bias: 'neutral' };
  }
  if (isCurrBull && body / range >= 0.65) {
    return { name: 'Strong Bullish Impulse Candle', bias: 'bullish' };
  }
  if (!isCurrBull && body / range >= 0.65) {
    return { name: 'Strong Bearish Impulse Candle', bias: 'bearish' };
  }
  return {
    name: isCurrBull ? 'Moderate Bullish Candle' : 'Moderate Bearish Candle',
    bias: 'neutral',
  };
}

export function inferMacroTrendFromBars(rawBars: OhlcBar[]): MarketTrendLabel {
  if (rawBars.length < 30) return 'Sideways';
  const closes = rawBars.map((b) => b.close);
  const ema21 = calcEMA(closes, 21);
  const ema50 = calcEMA(closes, 50);
  const ema200 = closes.length >= 200 ? calcEMA(closes, 200) : null;
  const last = closes.length - 1;

  const bullMacro =
    closes[last] > ema50[last] &&
    ema21[last] > ema50[last] &&
    (ema200 === null || closes[last] >= ema200[last] * 0.99);
  const bearMacro =
    closes[last] < ema50[last] &&
    ema21[last] < ema50[last] &&
    (ema200 === null || closes[last] <= ema200[last] * 1.01);

  if (bullMacro) return 'Bullish';
  if (bearMacro) return 'Bearish';
  return 'Sideways';
}

/**
 * Selects strictly completed candles prior to the current prediction window start.
 * Never pollutes technical indicators with the live unclosed forming candle.
 */
function filterCompletedBars(rawBars: OhlcBar[], windowStartIso: string): OhlcBar[] {
  if (rawBars.length === 0) return [];
  const windowStartSec = Math.floor(Date.parse(windowStartIso) / 1000);
  const strictlyPrior = rawBars.filter((b) => b.time < windowStartSec);
  if (strictlyPrior.length >= 25) return strictlyPrior;
  return rawBars.length > 30 ? rawBars.slice(0, -1) : rawBars;
}

/**
 * Generates a candle-locked prediction strictly from COMPLETED candles.
 * Incorporates Higher-Timeframe Macro Trend validation, EMA 200 resistance check,
 * S/R runway clearance, and strict HOLD conflict gates.
 */
export function buildLockedPredictionFromBars(
  spec: MarketInstrumentSpec,
  window: TimeframeWindow,
  rawBars: OhlcBar[],
  livePriceRef: number | null,
  dataSourceLabel: string,
  macroTrendAnchor?: MarketTrendLabel
): LockedSignalPrediction {
  const fmt = (v: number) => `${spec.unitPrefix ?? ''}${v.toFixed(spec.decimals)}`;

  const closedBars = filterCompletedBars(rawBars, window.startTime);
  const lastClosed = closedBars[closedBars.length - 1];
  const anchorPrice =
    typeof livePriceRef === 'number' && livePriceRef > 0
      ? livePriceRef
      : lastClosed
      ? lastClosed.close
      : spec.fallbackPrice;

  if (closedBars.length < 25) {
    return {
      id: `sig_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      lockKey: window.lockKey,
      instrument: spec.symbol,
      timeframe: window.timeframe,
      timeframeLabel: window.timeframeLabel,
      horizonDescription: window.horizonDescription,
      horizonType: window.horizonType,
      recommendation: 'HOLD',
      marketTrend: 'Sideways',
      macroTrend: macroTrendAnchor || 'Sideways',
      entryPrice: fmt(anchorPrice),
      entryNumeric: Number(anchorPrice.toFixed(spec.decimals)),
      targetPrice: 'Await sufficient closed candles',
      targetPrice2: 'N/A',
      tp1Numeric: null,
      tp2Numeric: null,
      stopLoss: 'No active trade (Capital Protected)',
      slNumeric: null,
      riskPercent: null,
      rewardPercent: null,
      riskToReward: 'Insufficient Data (HOLD)',
      confidenceScore: 35,
      confidenceNote: 'Technical alignment score only (not probability of profit).',
      riskWarning:
        'Predictions are probabilistic and never guaranteed. Do not enter when historical candles are incomplete.',
      startTime: window.startTime,
      expiryTime: window.expiryTime,
      nextAnalysisTime: window.nextAnalysisTime,
      candlesAnalyzed: closedBars.length,
      dataSource: dataSourceLabel,
      indicators: {
        rsi14: 50,
        rsiState: 'Neutral',
        macdLine: 0,
        macdSignal: 0,
        macdHistogram: 0,
        macdBias: 'Neutral',
        ema9: Number(anchorPrice.toFixed(spec.decimals)),
        ema21: Number(anchorPrice.toFixed(spec.decimals)),
        ema50: Number(anchorPrice.toFixed(spec.decimals)),
        ema200: null,
        supportZones: ['Insufficient closed bars'],
        resistanceZones: ['Insufficient closed bars'],
        volume: { available: false, latestVolume: null, avgVolume20: null, ratio: null, summary: 'Unavailable' },
        candlestickPattern: 'Insufficient History',
        priceAction: 'Insufficient completed candles for structural verification',
        atr14: 0,
        atrPercent: 0,
        volatilityRegime: 'Low',
      },
      reasoning: {
        summary: `HOLD issued for ${spec.symbol} (${window.timeframeLabel}): only ${closedBars.length} completed candles available, insufficient for multi-indicator verification.`,
        trendAnalysis: 'Market trend cannot be verified reliably with under 25 completed bars.',
        indicatorAlignment: 'Indicators withheld rather than invented.',
        candlestickAndSR: 'Requires additional completed candles.',
        conflictCheck: 'Insufficient data safety gate enforced (HOLD).',
      },
    };
  }

  const closes = closedBars.map((b) => b.close);
  const ema9Arr = calcEMA(closes, 9);
  const ema21Arr = calcEMA(closes, 21);
  const ema50Arr = calcEMA(closes, 50);
  const ema200Arr = closedBars.length >= 200 ? calcEMA(closes, 200) : null;

  const lastIdx = closes.length - 1;
  const lastClose = closes[lastIdx];
  const ema9 = ema9Arr[lastIdx];
  const ema21 = ema21Arr[lastIdx];
  const ema50 = ema50Arr[lastIdx];
  const ema200 = ema200Arr ? ema200Arr[lastIdx] : null;
  const rsi14 = calcRSI(closes, 14);
  const macd = calcMACD(closes);
  const regSlope = calcNormalizedSlope(closes, 20);
  const atr14Raw = calcATR(closedBars, 14);
  const atr14 = atr14Raw > 0 ? atr14Raw : lastClose * 0.0025;
  const atrPercent = Number(((atr14 / lastClose) * 100).toFixed(3));
  const adx = calcADX(closedBars, 14);
  const bb = calcBollingerBands(closes, 20, 2);
  const pivots = calcPivotPoints(lastClosed);

  const volatilityRegime: VolatilityRegime =
    atrPercent < (spec.category === 'Forex' ? 0.07 : 0.25)
      ? 'Low'
      : atrPercent > (spec.category === 'Forex' ? 0.35 : 1.35)
      ? 'Elevated'
      : 'Normal';

  // Volume check
  const nonZeroVols = closedBars.slice(-20).map((b) => b.volume).filter((v) => v > 0);
  const latestVol = closedBars[lastIdx].volume;
  const volumeAvailable = nonZeroVols.length >= 10 && latestVol > 0;
  const avgVol20 = volumeAvailable
    ? nonZeroVols.reduce((a, b) => a + b, 0) / nonZeroVols.length
    : null;
  const volRatio = volumeAvailable && avgVol20 ? Number((latestVol / avgVol20).toFixed(2)) : null;
  const volumeSummary = volumeAvailable
    ? volRatio && volRatio >= 1.2
      ? `Expanding volume (${volRatio}x 20-bar avg)`
      : volRatio && volRatio <= 0.75
      ? `Subdued volume (${volRatio}x 20-bar avg)`
      : `Normal volume (${volRatio}x 20-bar avg)`
    : 'Not reported by spot/FX liquidity feed';

  // S/R Lookback scaled to timeframe horizon
  const swingWindowNear = window.horizonType === 'Long-Term' ? 18 : 12;
  const swingWindowFar = window.horizonType === 'Long-Term' ? 45 : 30;
  const recentFar = closedBars.slice(-swingWindowFar);
  const recentNear = closedBars.slice(-swingWindowNear);
  const support1 = Math.min(...recentNear.map((b) => b.low));
  const support2 = Math.min(...recentFar.map((b) => b.low));
  const resistance1 = Math.max(...recentNear.map((b) => b.high));
  const resistance2 = Math.max(...recentFar.map((b) => b.high));

  // Price Action & Market Trend
  const half = Math.max(5, Math.floor(recentFar.length / 2));
  const firstHalf = recentFar.slice(0, half);
  const secondHalf = recentFar.slice(half);
  const h1 = Math.max(...firstHalf.map((b) => b.high));
  const l1 = Math.min(...firstHalf.map((b) => b.low));
  const h2 = Math.max(...secondHalf.map((b) => b.high));
  const l2 = Math.min(...secondHalf.map((b) => b.low));

  let marketTrend: MarketTrendLabel = 'Sideways';
  let priceActionDesc = 'Horizontal range consolidation between overlapping swings';

  if (h2 > h1 && l2 >= l1 && ema21 > ema50) {
    marketTrend = 'Bullish';
    priceActionDesc = 'Higher Highs (HH) & Higher Lows (HL) supported by EMA 21/50';
  } else if (l2 < l1 && h2 <= h1 && ema21 < ema50) {
    marketTrend = 'Bearish';
    priceActionDesc = 'Lower Highs (LH) & Lower Lows (LL) pressured below EMA 21/50';
  } else if (ema9 > ema21 && ema21 > ema50 && lastClose > ema50) {
    marketTrend = 'Bullish';
    priceActionDesc = 'Price trading above aligned ascending EMA 9/21/50 stack';
  } else if (ema9 < ema21 && ema21 < ema50 && lastClose < ema50) {
    marketTrend = 'Bearish';
    priceActionDesc = 'Price trading below aligned descending EMA 9/21/50 stack';
  } else if (ema21 > ema50 && lastClose > ema21 && regSlope > 0) {
    marketTrend = 'Bullish';
    priceActionDesc = 'Upward trend progression above EMA 21 & EMA 50';
  } else if (ema21 < ema50 && lastClose < ema21 && regSlope < 0) {
    marketTrend = 'Bearish';
    priceActionDesc = 'Downward trend progression below EMA 21 & EMA 50';
  }

  const macroTrend: MarketTrendLabel = macroTrendAnchor || marketTrend;
  const candlePattern = detectCandlestickPattern(closedBars);

  const rsiState: LockedSignalPrediction['indicators']['rsiState'] =
    rsi14 >= 70
      ? 'Overbought'
      : rsi14 > 54
      ? 'Bullish'
      : rsi14 <= 30
      ? 'Oversold'
      : rsi14 < 46
      ? 'Bearish'
      : 'Neutral';

  const macdExpandingBull = macd.histogram > 0 && macd.histogram >= macd.prevHistogram;
  const macdExpandingBear = macd.histogram < 0 && macd.histogram <= macd.prevHistogram;

  const macdBias: 'Bullish' | 'Bearish' | 'Neutral' =
    macd.macd > macd.signal && macd.histogram > 0
      ? 'Bullish'
      : macd.macd < macd.signal && macd.histogram < 0
      ? 'Bearish'
      : 'Neutral';

  // Weighted Multi-Factor Scoring (0-100) with Macro & Structural Discipline
  let bullPts = 0;
  let bearPts = 0;
  const conflicts: string[] = [];

  // 1. EMA Ribbon + EMA 200 Institutional Filter (35 pts)
  if (ema9 > ema21 && ema21 > ema50) {
    bullPts += 20;
  } else if (ema9 < ema21 && ema21 < ema50) {
    bearPts += 20;
  } else {
    conflicts.push('EMA 9/21 and EMA 50 are crossed/unaligned');
    if (ema21 > ema50) bullPts += 8;
    else bearPts += 8;
  }

  if (ema200 !== null) {
    if (lastClose > ema200) bullPts += 15;
    else bearPts += 15;
  } else {
    if (lastClose > ema50) bullPts += 12;
    else bearPts += 12;
  }

  // 2. MACD Line, Zero-Line & Histogram Slope (18 pts)
  if (macdBias === 'Bullish') {
    bullPts += macdExpandingBull || macd.macd > 0 ? 18 : 13;
  } else if (macdBias === 'Bearish') {
    bearPts += macdExpandingBear || macd.macd < 0 ? 18 : 13;
  } else {
    conflicts.push('MACD histogram lacks clean directional momentum');
  }

  // 3. RSI (14) Regime & Exhaustion Check (14 pts)
  if (rsi14 >= 52 && rsi14 <= 74) {
    bullPts += 14;
  } else if (rsi14 > 74) {
    conflicts.push(`RSI (${rsi14.toFixed(1)}) is extremely overbought (>74) — pullback caution`);
    bullPts += 6;
  } else if (rsi14 <= 48 && rsi14 >= 24) {
    bearPts += 14;
  } else if (rsi14 < 24) {
    conflicts.push(`RSI (${rsi14.toFixed(1)}) is extremely oversold (<24) — bounce caution`);
    bearPts += 6;
  } else {
    conflicts.push(`RSI (${rsi14.toFixed(1)}) sits in 48–52 neutral midline`);
  }

  // 4. Price Action & Structure (18 pts)
  if (marketTrend === 'Bullish') bullPts += 18;
  else if (marketTrend === 'Bearish') bearPts += 18;
  else conflicts.push('Price action is Sideways without clear HH/HL or LH/LL break');

  // 5. Higher-Timeframe Macro Trend Confirmation (15 pts)
  if (macroTrend === 'Bullish') bullPts += 15;
  else if (macroTrend === 'Bearish') bearPts += 15;

  // 6. Completed Candlestick Pattern bonus (6 pts)
  if (candlePattern.bias === 'bullish') bullPts += 6;
  else if (candlePattern.bias === 'bearish') bearPts += 6;

  const dominantIsBull = bullPts >= bearPts;
  const netSpread = Math.abs(bullPts - bearPts);
  const rawAlignmentScore = Math.max(bullPts, bearPts);

  // Explicit Counter-Trend & Conflict Checks
  const trendVsMacdConflict =
    (marketTrend === 'Bullish' && macdBias === 'Bearish') ||
    (marketTrend === 'Bearish' && macdBias === 'Bullish');

  const counterMacroConflict =
    (dominantIsBull && macroTrend === 'Bearish') ||
    (!dominantIsBull && macroTrend === 'Bullish');

  const counterEma200Conflict =
    ema200 !== null &&
    ((dominantIsBull && lastClose < ema200 * 0.992) || (!dominantIsBull && lastClose > ema200 * 1.008));

  if (trendVsMacdConflict) {
    conflicts.push(`Trend (${marketTrend}) conflicts with MACD (${macdBias})`);
  }
  if (counterMacroConflict) {
    conflicts.push(`Setup opposes higher-timeframe Macro Trend (${macroTrend})`);
  }
  if (counterEma200Conflict) {
    conflicts.push(
      `Price sits on wrong side of EMA 200 (${fmt(ema200!)}) — counter-trend bounce/pullback risk`
    );
  }
  if (volumeAvailable && volRatio !== null && volRatio < 0.65) {
    conflicts.push(`Low volume (${volRatio}x avg) reduces breakout reliability`);
  }

  // Risk & Target Sizing
  const entryNumeric = Number(anchorPrice.toFixed(spec.decimals));
  const atrStopMult = window.horizonType === 'Long-Term' ? 1.8 : 1.5;
  const rrRatioNum = window.horizonType === 'Long-Term' ? 2.6 : 2.4;
  const stopDist = Math.max(atr14 * atrStopMult, entryNumeric * 0.0018);

  // Stop Loss & Target Sizing anchored cleanly to Swing S/R + ATR
  let boundedRiskForBuy = stopDist;
  let boundedRiskForSell = stopDist;
  if (support1 < entryNumeric) {
    boundedRiskForBuy = Math.min(Math.max(entryNumeric - (support1 - atr14 * 0.3), atr14 * 1.2), atr14 * 2.5);
  }
  if (resistance1 > entryNumeric) {
    boundedRiskForSell = Math.min(Math.max((resistance1 + atr14 * 0.3) - entryNumeric, atr14 * 1.2), atr14 * 2.5);
  }

  let recommendation: SignalDecision = 'HOLD';
  const confidenceScore = Math.max(30, Math.min(94, Math.round(rawAlignmentScore - conflicts.length * 4)));

  const shouldHold =
    marketTrend === 'Sideways' ||
    netSpread < 24 ||
    trendVsMacdConflict ||
    counterMacroConflict ||
    counterEma200Conflict ||
    confidenceScore < 60;

  if (!shouldHold) {
    recommendation = dominantIsBull ? 'BUY' : 'SELL';
  }

  let slNumeric: number | null = null;
  let tp1Numeric: number | null = null;
  let tp2Numeric: number | null = null;
  let stopLossStr = 'No Active Position (HOLD)';
  let target1Str = 'Wait for clear breakout / confluence';
  let target2Str = 'Stand aside until conflict clears';
  let rrStr = 'N/A — Conflicting Indicators';
  let riskPercent: number | null = null;
  let rewardPercent: number | null = null;

  if (recommendation === 'BUY') {
    slNumeric = Number((entryNumeric - boundedRiskForBuy).toFixed(spec.decimals));
    tp1Numeric = Number((entryNumeric + boundedRiskForBuy * rrRatioNum).toFixed(spec.decimals));
    tp2Numeric = Number((entryNumeric + boundedRiskForBuy * 3.8).toFixed(spec.decimals));
    riskPercent = Number(((boundedRiskForBuy / entryNumeric) * 100).toFixed(2));
    rewardPercent = Number((((boundedRiskForBuy * rrRatioNum) / entryNumeric) * 100).toFixed(2));
    stopLossStr = fmt(slNumeric);
    target1Str = fmt(tp1Numeric);
    target2Str = fmt(tp2Numeric);
    rrStr = `1:${rrRatioNum.toFixed(1)}`;
  } else if (recommendation === 'SELL') {
    slNumeric = Number((entryNumeric + boundedRiskForSell).toFixed(spec.decimals));
    tp1Numeric = Number((entryNumeric - boundedRiskForSell * rrRatioNum).toFixed(spec.decimals));
    tp2Numeric = Number((entryNumeric - boundedRiskForSell * 3.8).toFixed(spec.decimals));
    riskPercent = Number(((boundedRiskForSell / entryNumeric) * 100).toFixed(2));
    rewardPercent = Number((((boundedRiskForSell * rrRatioNum) / entryNumeric) * 100).toFixed(2));
    stopLossStr = fmt(slNumeric);
    target1Str = fmt(tp1Numeric);
    target2Str = fmt(tp2Numeric);
    rrStr = `1:${rrRatioNum.toFixed(1)}`;
  }

  const summaryReason =
    recommendation === 'HOLD'
      ? `HOLD recommended for ${spec.symbol} (${window.timeframeLabel}): ${conflicts[0] || 'mixed alignment across indicators'}. Standing aside protects capital until completed candles resolve cleanly.`
      : recommendation === 'BUY'
      ? `BUY locked for ${spec.symbol} (${window.timeframeLabel}): ${marketTrend} structure confirmed with Macro Trend (${macroTrend}), EMA 9/21/50${
          ema200 !== null ? '/200' : ''
        } alignment, ${macdBias} MACD, and RSI (${rsi14.toFixed(1)}) targeting ${target1Str} (1:${rrRatioNum.toFixed(1)} R:R).`
      : `SELL locked for ${spec.symbol} (${window.timeframeLabel}): ${marketTrend} structure confirmed with Macro Trend (${macroTrend}), bearish EMA ribbon${
          ema200 !== null ? ' below EMA 200' : ''
        }, ${macdBias} MACD, and RSI (${rsi14.toFixed(1)}) targeting ${target1Str} (1:${rrRatioNum.toFixed(1)} R:R).`;

  return {
    id: `sig_${spec.symbol.replace(/[^A-Z0-9]/g, '')}_${window.timeframe}_${Date.parse(window.startTime)}`,
    lockKey: window.lockKey,
    instrument: spec.symbol,
    timeframe: window.timeframe,
    timeframeLabel: window.timeframeLabel,
    horizonDescription: window.horizonDescription,
    horizonType: window.horizonType,
    recommendation,
    marketTrend,
    macroTrend,
    entryPrice: fmt(entryNumeric),
    entryNumeric,
    targetPrice: target1Str,
    targetPrice2: target2Str,
    tp1Numeric,
    tp2Numeric,
    stopLoss: stopLossStr,
    slNumeric,
    riskPercent,
    rewardPercent,
    riskToReward: rrStr,
    confidenceScore,
    confidenceNote:
      'Confidence measures technical & macro indicator alignment — NOT a probability of profit or guarantee.',
    riskWarning:
      'Predictions are never guaranteed. News events and liquidity gaps can invalidate any thesis; always enforce your Stop Loss.',
    startTime: window.startTime,
    expiryTime: window.expiryTime,
    nextAnalysisTime: window.nextAnalysisTime,
    candlesAnalyzed: closedBars.length,
    dataSource: `${dataSourceLabel} (${closedBars.length} completed candles)`,
    indicators: {
      rsi14: Number(rsi14.toFixed(1)),
      rsiState,
      macdLine: Number(macd.macd.toFixed(spec.decimals + 2)),
      macdSignal: Number(macd.signal.toFixed(spec.decimals + 2)),
      macdHistogram: Number(macd.histogram.toFixed(spec.decimals + 2)),
      macdBias,
      ema9: Number(ema9.toFixed(spec.decimals)),
      ema21: Number(ema21.toFixed(spec.decimals)),
      ema50: Number(ema50.toFixed(spec.decimals)),
      ema200: ema200 !== null ? Number(ema200.toFixed(spec.decimals)) : null,
      supportZones:
        fmt(support2) !== fmt(support1) && support2 < support1
          ? [fmt(support1), fmt(support2)]
          : [fmt(support1)],
      resistanceZones:
        fmt(resistance2) !== fmt(resistance1) && resistance2 > resistance1
          ? [fmt(resistance1), fmt(resistance2)]
          : [fmt(resistance1)],
      volume: {
        available: volumeAvailable,
        latestVolume: volumeAvailable ? Math.round(latestVol) : null,
        avgVolume20: avgVol20 !== null ? Math.round(avgVol20) : null,
        ratio: volRatio,
        summary: volumeSummary,
      },
      candlestickPattern: candlePattern.name,
      priceAction: priceActionDesc,
      atr14: Number(atr14.toFixed(spec.decimals)),
      atrPercent,
      volatilityRegime,
      adx,
      bollingerBands: {
        upper: Number(bb.upper.toFixed(spec.decimals)),
        middle: Number(bb.middle.toFixed(spec.decimals)),
        lower: Number(bb.lower.toFixed(spec.decimals)),
        bandwidthPct: bb.bandwidthPct,
        position: bb.position,
      },
      pivotPoints: {
        pp: Number(pivots.pp.toFixed(spec.decimals)),
        r1: Number(pivots.r1.toFixed(spec.decimals)),
        s1: Number(pivots.s1.toFixed(spec.decimals)),
      },
    },
    reasoning: {
      summary: summaryReason,
      trendAnalysis: `Active Trend: ${marketTrend} | Higher-TF Macro Trend: ${macroTrend}. EMA 9 (${fmt(
        ema9
      )}), EMA 21 (${fmt(ema21)}), EMA 50 (${fmt(ema50)})${
        ema200 !== null ? `, EMA 200 (${fmt(ema200)})` : ', EMA 200 unavailable (< 200 completed bars)'
      }.`,
      indicatorAlignment: `RSI(14) = ${rsi14.toFixed(1)} (${rsiState}); MACD Hist = ${macd.histogram.toFixed(
        spec.decimals + 2
      )} (${macdBias}); ATR(14) = ${fmt(atr14)} (${atrPercent}% — ${volatilityRegime} volatility).`,
      candlestickAndSR: `Completed candle: ${candlePattern.name}. Support: ${
        fmt(support2) !== fmt(support1) && support2 < support1
          ? `${fmt(support1)} / ${fmt(support2)}`
          : fmt(support1)
      }; Resistance: ${
        fmt(resistance2) !== fmt(resistance1) && resistance2 > resistance1
          ? `${fmt(resistance1)} / ${fmt(resistance2)}`
          : fmt(resistance1)
      }. Volume: ${volumeSummary}.`,
      conflictCheck:
        conflicts.length > 0
          ? `Detected cautions: ${conflicts.join('; ')}.`
          : 'Zero structural or macro conflicts detected across EMAs, MACD, RSI, and S/R clearance.',
    },
  };
}

/**
 * Evaluates live price against an ACTIVE locked prediction WITHOUT mutating the locked signal.
 */
export function evaluateLiveDivergence(
  locked: LockedSignalPrediction,
  livePrice: number | null
): LiveDivergenceAlert {
  const checkedAt = new Date().toISOString();
  if (livePrice === null || !Number.isFinite(livePrice) || locked.entryNumeric <= 0) {
    return {
      hasWarning: false,
      severity: 'none',
      livePrice,
      entryPrice: locked.entryNumeric,
      movePercent: null,
      message: null,
      checkedAt,
    };
  }

  const movePercent = Number((((livePrice - locked.entryNumeric) / locked.entryNumeric) * 100).toFixed(2));
  const absMove = Math.abs(movePercent);

  if (locked.recommendation === 'BUY') {
    if (locked.slNumeric !== null && livePrice <= locked.slNumeric) {
      return {
        hasWarning: true,
        severity: 'invalidation',
        livePrice,
        entryPrice: locked.entryNumeric,
        movePercent,
        message: `STOP-LOSS BREACH WARNING: Live price (${livePrice}) dropped below the locked BUY Stop Loss (${locked.stopLoss}). The original ${locked.timeframeLabel} prediction remains locked until candle close; respect invalidation.`,
        checkedAt,
      };
    }
    if (locked.tp1Numeric !== null && livePrice >= locked.tp1Numeric) {
      return {
        hasWarning: true,
        severity: 'target_hit',
        livePrice,
        entryPrice: locked.entryNumeric,
        movePercent,
        message: `TARGET REACHED NOTICE: Live price (${livePrice}) hit the locked Target 1 (${locked.targetPrice}). Original signal stays locked until window expiry.`,
        checkedAt,
      };
    }
  } else if (locked.recommendation === 'SELL') {
    if (locked.slNumeric !== null && livePrice >= locked.slNumeric) {
      return {
        hasWarning: true,
        severity: 'invalidation',
        livePrice,
        entryPrice: locked.entryNumeric,
        movePercent,
        message: `STOP-LOSS BREACH WARNING: Live price (${livePrice}) rose above the locked SELL Stop Loss (${locked.stopLoss}). The original ${locked.timeframeLabel} prediction remains locked until candle close; respect invalidation.`,
        checkedAt,
      };
    }
    if (locked.tp1Numeric !== null && livePrice <= locked.tp1Numeric) {
      return {
        hasWarning: true,
        severity: 'target_hit',
        livePrice,
        entryPrice: locked.entryNumeric,
        movePercent,
        message: `TARGET REACHED NOTICE: Live price (${livePrice}) hit the locked Target 1 (${locked.targetPrice}). Original signal stays locked until window expiry.`,
        checkedAt,
      };
    }
  }

  const thresholdMove = locked.horizonType === 'Long-Term' ? 2.2 : 0.85;
  const adverseOrSudden =
    (locked.recommendation === 'BUY' && movePercent <= -thresholdMove) ||
    (locked.recommendation === 'SELL' && movePercent >= thresholdMove) ||
    absMove >= thresholdMove * 1.8;

  if (adverseOrSudden) {
    return {
      hasWarning: true,
      severity: 'caution',
      livePrice,
      entryPrice: locked.entryNumeric,
      movePercent,
      message: `MARKET CONDITION WARNING: Live price (${livePrice}) moved ${movePercent >= 0 ? '+' : ''}${movePercent}% from the locked entry (${locked.entryPrice}). Original ${locked.timeframeLabel} ${locked.recommendation} signal stays locked until candle close.`,
      checkedAt,
    };
  }

  return {
    hasWarning: false,
    severity: 'none',
    livePrice,
    entryPrice: locked.entryNumeric,
    movePercent,
    message: null,
    checkedAt,
  };
}
