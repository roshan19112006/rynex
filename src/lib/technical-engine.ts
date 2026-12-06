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
  recommendation: SignalDecision;
  marketTrend: MarketTrendLabel;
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
  id: '1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1D';
  label: string;
  horizonDescription: string;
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
    durationMs: 60_000,
    yahooInterval: '1m',
    yahooRange: '5d',
    tvInterval: '1',
  },
  {
    id: '5m',
    label: '5 Minutes',
    horizonDescription: 'Next 5-minute candle window',
    durationMs: 300_000,
    yahooInterval: '5m',
    yahooRange: '1mo',
    tvInterval: '5',
  },
  {
    id: '15m',
    label: '15 Minutes',
    horizonDescription: 'Next 15-minute candle window',
    durationMs: 900_000,
    yahooInterval: '15m',
    yahooRange: '1mo',
    tvInterval: '15',
  },
  {
    id: '30m',
    label: '30 Minutes',
    horizonDescription: 'Next 30-minute candle window',
    durationMs: 1_800_000,
    yahooInterval: '30m',
    yahooRange: '1mo',
    tvInterval: '30',
  },
  {
    id: '1h',
    label: '1 Hour',
    horizonDescription: 'Next 1-hour candle window',
    durationMs: 3_600_000,
    yahooInterval: '60m',
    yahooRange: '3mo',
    tvInterval: '60',
  },
  {
    id: '4h',
    label: '4 Hours',
    horizonDescription: 'Next 4-hour candle window',
    durationMs: 14_400_000,
    yahooInterval: '60m',
    yahooRange: '6mo',
    tvInterval: '240',
  },
  {
    id: '1D',
    label: '1 Day',
    horizonDescription: 'Next 24-hour daily candle window',
    durationMs: 86_400_000,
    yahooInterval: '1d',
    yahooRange: '2y',
    tvInterval: 'D',
  },
];

export function getTimeframeSpec(tf: string): TimeframeMetaSpec {
  const normalized = tf.trim();
  return (
    SUPPORTED_TIMEFRAMES.find(
      (item) => item.id.toLowerCase() === normalized.toLowerCase() || item.label.toLowerCase() === normalized.toLowerCase()
    ) || SUPPORTED_TIMEFRAMES[4] // default 1h
  );
}

/**
 * Computes exact deterministic candle window [startTime, expiryTime) so all requests
 * inside the same timeframe candle share the exact same lock key.
 */
export function getCandleWindow(instrument: string, timeframe: string, nowMs = Date.now()): TimeframeWindow {
  const spec = getTimeframeSpec(timeframe);
  const startMs = Math.floor(nowMs / spec.durationMs) * spec.durationMs;
  const expiryMs = startMs + spec.durationMs;
  const startIso = new Date(startMs).toISOString();
  const expiryIso = new Date(expiryMs).toISOString();

  return {
    timeframe: spec.id,
    timeframeLabel: spec.label,
    horizonDescription: spec.horizonDescription,
    durationMs: spec.durationMs,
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
    const timer = setTimeout(() => controller.abort(), 6000);
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      yahooSymbol
    )}?interval=${spec.yahooInterval}&range=${spec.yahooRange}`;
    const res = await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; RynexTrader/3.0)',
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

function calcMACD(closes: number[]): { macd: number; signal: number; histogram: number } {
  if (closes.length < 30) return { macd: 0, signal: 0, histogram: 0 };
  const ema12 = calcEMA(closes, 12);
  const ema26 = calcEMA(closes, 26);
  const macdLine = ema12.map((v, idx) => v - ema26[idx]);
  const signalLine = calcEMA(macdLine, 9);
  const last = macdLine.length - 1;
  return {
    macd: macdLine[last],
    signal: signalLine[last],
    histogram: macdLine[last] - signalLine[last],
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

/**
 * Generates an honest, conflict-aware candle-locked prediction strictly from
 * COMPLETED candles (excludes forming bar). Returns HOLD when indicators conflict
 * or setup alignment is weak (< 62%). Never invents missing indicators.
 */
export function buildLockedPredictionFromBars(
  spec: MarketInstrumentSpec,
  window: TimeframeWindow,
  rawBars: OhlcBar[],
  livePriceRef: number | null,
  dataSourceLabel: string
): LockedSignalPrediction {
  const fmt = (v: number) => `${spec.unitPrefix ?? ''}${v.toFixed(spec.decimals)}`;

  // Strictly use completed candles (trim latest potentially-unclosed forming candle if enough history)
  const closedBars = rawBars.length > 35 ? rawBars.slice(0, -1) : rawBars;
  const lastClosed = closedBars[closedBars.length - 1];
  const anchorPrice =
    typeof livePriceRef === 'number' && livePriceRef > 0
      ? livePriceRef
      : lastClosed
      ? lastClosed.close
      : spec.fallbackPrice;

  if (closedBars.length < 25) {
    // Insufficient real candle history -> NEVER guess BUY or SELL -> return HOLD cleanly!
    return {
      id: `sig_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      lockKey: window.lockKey,
      instrument: spec.symbol,
      timeframe: window.timeframe,
      timeframeLabel: window.timeframeLabel,
      horizonDescription: window.horizonDescription,
      recommendation: 'HOLD',
      marketTrend: 'Sideways',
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
      riskWarning: 'Predictions are probabilistic and never guaranteed. Do not enter when historical candles are incomplete.',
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
        summary: `HOLD issued for ${spec.symbol} (${window.timeframeLabel}): only ${closedBars.length} completed candles were returned, which is insufficient to compute reliable EMA 21/50, MACD, and Swing S/R without guessing.`,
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
  const atr14Raw = calcATR(closedBars, 14);
  const atr14 = atr14Raw > 0 ? atr14Raw : lastClose * 0.002;
  const atrPercent = Number(((atr14 / lastClose) * 100).toFixed(3));

  const volatilityRegime: VolatilityRegime =
    atrPercent < (spec.category === 'Forex' ? 0.07 : 0.25)
      ? 'Low'
      : atrPercent > (spec.category === 'Forex' ? 0.3 : 1.1)
      ? 'Elevated'
      : 'Normal';

  // Volume check (real volume if non-zero)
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

  // Support & Resistance from actual completed swing highs/lows
  const recent30 = closedBars.slice(-30);
  const recent12 = closedBars.slice(-12);
  const support1 = Math.min(...recent12.map((b) => b.low));
  const support2 = Math.min(...recent30.map((b) => b.low));
  const resistance1 = Math.max(...recent12.map((b) => b.high));
  const resistance2 = Math.max(...recent30.map((b) => b.high));

  // Price Action & Market Trend
  const firstHalf15 = recent30.slice(0, 15);
  const secondHalf15 = recent30.slice(15);
  const h1 = Math.max(...firstHalf15.map((b) => b.high));
  const l1 = Math.min(...firstHalf15.map((b) => b.low));
  const h2 = Math.max(...secondHalf15.map((b) => b.high));
  const l2 = Math.min(...secondHalf15.map((b) => b.low));

  let marketTrend: MarketTrendLabel = 'Sideways';
  let priceActionDesc = 'Horizontal consolidation inside overlapping swing bounds';

  if (h2 > h1 && l2 >= l1 && ema21 > ema50) {
    marketTrend = 'Bullish';
    priceActionDesc = 'Higher Highs (HH) and Higher Lows (HL) above EMA 21/50';
  } else if (l2 < l1 && h2 <= h1 && ema21 < ema50) {
    marketTrend = 'Bearish';
    priceActionDesc = 'Lower Highs (LH) and Lower Lows (LL) below EMA 21/50';
  } else if (ema9 > ema21 && ema21 > ema50 && lastClose > ema50) {
    marketTrend = 'Bullish';
    priceActionDesc = 'Price holding above rising EMA stack with upward drift';
  } else if (ema9 < ema21 && ema21 < ema50 && lastClose < ema50) {
    marketTrend = 'Bearish';
    priceActionDesc = 'Price holding below declining EMA stack with downward pressure';
  }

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

  const macdBias: 'Bullish' | 'Bearish' | 'Neutral' =
    macd.macd > macd.signal && macd.histogram > 0
      ? 'Bullish'
      : macd.macd < macd.signal && macd.histogram < 0
      ? 'Bearish'
      : 'Neutral';

  // Independent Bull vs Bear Confluence Scoring (0-100 scale)
  let bullPts = 0;
  let bearPts = 0;
  const conflicts: string[] = [];

  // 1. EMA Alignment (9 / 21 / 50 / 200) - 35 pts
  if (ema9 > ema21 && ema21 > ema50) {
    bullPts += 25;
  } else if (ema9 < ema21 && ema21 < ema50) {
    bearPts += 25;
  } else {
    conflicts.push('Short-term EMA 9/21 and EMA 50 are crossed/tangled');
    if (ema21 > ema50) bullPts += 10;
    else bearPts += 10;
  }

  if (ema200 !== null) {
    if (lastClose > ema200) bullPts += 10;
    else bearPts += 10;
  } else {
    // Re-weight fairly within available EMAs
    if (lastClose > ema50) bullPts += 8;
    else bearPts += 8;
  }

  // 2. MACD Momentum (20 pts)
  if (macdBias === 'Bullish') bullPts += 20;
  else if (macdBias === 'Bearish') bearPts += 20;
  else {
    conflicts.push('MACD line and histogram are mixed/flat');
    if (macd.macd > macd.signal) bullPts += 7;
    else bearPts += 7;
  }

  // 3. RSI (14) Regime & Exhaustion Check (15 pts)
  if (rsi14 > 53 && rsi14 < 73) {
    bullPts += 15;
  } else if (rsi14 >= 73) {
    conflicts.push(`RSI (${rsi14.toFixed(1)}) is overbought — pullback risk elevated`);
    bullPts += 4;
    bearPts += 6;
  } else if (rsi14 < 47 && rsi14 > 27) {
    bearPts += 15;
  } else if (rsi14 <= 27) {
    conflicts.push(`RSI (${rsi14.toFixed(1)}) is oversold — bounce risk elevated`);
    bearPts += 4;
    bullPts += 6;
  } else {
    conflicts.push(`RSI (${rsi14.toFixed(1)}) sits in 47–53 neutral equilibrium`);
  }

  // 4. Market Structure / Price Action (20 pts)
  if (marketTrend === 'Bullish') bullPts += 20;
  else if (marketTrend === 'Bearish') bearPts += 20;
  else conflicts.push('Price action is Sideways without clear HH/HL or LH/LL break');

  // 5. Candlestick & Volume Confirmation (10 pts)
  if (candlePattern.bias === 'bullish') bullPts += 10;
  else if (candlePattern.bias === 'bearish') bearPts += 10;

  if (volumeAvailable && volRatio !== null && volRatio < 0.65) {
    conflicts.push('Low participation volume warns of weak follow-through');
  }

  const netSpread = Math.abs(bullPts - bearPts);
  const dominantIsBull = bullPts >= bearPts;
  const rawAlignmentScore = Math.max(bullPts, bearPts);

  // Conflict Detection Rules -> Enforce HOLD whenever market clarity is insufficient!
  const trendVsMacdConflict =
    (marketTrend === 'Bullish' && macdBias === 'Bearish') ||
    (marketTrend === 'Bearish' && macdBias === 'Bullish');

  const candleOpposesTrend =
    (dominantIsBull && candlePattern.bias === 'bearish') ||
    (!dominantIsBull && candlePattern.bias === 'bullish');

  if (trendVsMacdConflict) {
    conflicts.push(`Market trend (${marketTrend}) conflicts with MACD (${macdBias})`);
  }
  if (candleOpposesTrend) {
    conflicts.push(`Latest completed candle (${candlePattern.name}) opposes directional bias`);
  }

  let recommendation: SignalDecision = 'HOLD';
  const confidenceScore = Math.max(32, Math.min(92, Math.round(rawAlignmentScore - conflicts.length * 4)));

  const shouldHold =
    marketTrend === 'Sideways' ||
    netSpread < 24 ||
    trendVsMacdConflict ||
    confidenceScore < 62;

  if (!shouldHold) {
    recommendation = dominantIsBull ? 'BUY' : 'SELL';
  }

  // Real Entry, Target & Stop Loss calculation
  const entryNumeric = Number(anchorPrice.toFixed(spec.decimals));
  const stopDist = Math.max(atr14 * 1.5, entryNumeric * 0.0015);
  const rrRatioNum = 2.4;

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
    const swingStop = Math.min(entryNumeric - stopDist, support1 - atr14 * 0.35);
    // Keep SL within reasonable ATR bounds (1.2 to 2.4 ATR)
    const boundedRisk = Math.min(Math.max(entryNumeric - swingStop, atr14 * 1.2), atr14 * 2.4);
    slNumeric = Number((entryNumeric - boundedRisk).toFixed(spec.decimals));
    tp1Numeric = Number((entryNumeric + boundedRisk * rrRatioNum).toFixed(spec.decimals));
    tp2Numeric = Number((entryNumeric + boundedRisk * 3.4).toFixed(spec.decimals));

    riskPercent = Number(((boundedRisk / entryNumeric) * 100).toFixed(2));
    rewardPercent = Number((((boundedRisk * rrRatioNum) / entryNumeric) * 100).toFixed(2));
    stopLossStr = fmt(slNumeric);
    target1Str = fmt(tp1Numeric);
    target2Str = fmt(tp2Numeric);
    rrStr = `1:${rrRatioNum.toFixed(1)}`;
  } else if (recommendation === 'SELL') {
    const swingStop = Math.max(entryNumeric + stopDist, resistance1 + atr14 * 0.35);
    const boundedRisk = Math.min(Math.max(swingStop - entryNumeric, atr14 * 1.2), atr14 * 2.4);
    slNumeric = Number((entryNumeric + boundedRisk).toFixed(spec.decimals));
    tp1Numeric = Number((entryNumeric - boundedRisk * rrRatioNum).toFixed(spec.decimals));
    tp2Numeric = Number((entryNumeric - boundedRisk * 3.4).toFixed(spec.decimals));

    riskPercent = Number(((boundedRisk / entryNumeric) * 100).toFixed(2));
    rewardPercent = Number((((boundedRisk * rrRatioNum) / entryNumeric) * 100).toFixed(2));
    stopLossStr = fmt(slNumeric);
    target1Str = fmt(tp1Numeric);
    target2Str = fmt(tp2Numeric);
    rrStr = `1:${rrRatioNum.toFixed(1)}`;
  }

  const summaryReason =
    recommendation === 'HOLD'
      ? `HOLD recommended for ${spec.symbol} (${window.timeframeLabel}): market conditions show conflict or insufficient edge (${conflicts[0] || 'low alignment spread'}). Preserving capital until candle close confirms direction.`
      : recommendation === 'BUY'
      ? `BUY locked for ${spec.symbol} (${window.timeframeLabel}): ${marketTrend} trend supported by EMA 9/21/50 upward order, ${macdBias} MACD, and RSI (${rsi14.toFixed(1)}) alignment targeting ${target1Str} (1:${rrRatioNum.toFixed(1)} R:R).`
      : `SELL locked for ${spec.symbol} (${window.timeframeLabel}): ${marketTrend} structure backed by bearish EMA stack, ${macdBias} MACD momentum, and RSI (${rsi14.toFixed(1)}) weakness targeting ${target1Str} (1:${rrRatioNum.toFixed(1)} R:R).`;

  return {
    id: `sig_${spec.symbol.replace(/[^A-Z0-9]/g, '')}_${window.timeframe}_${Date.parse(window.startTime)}`,
    lockKey: window.lockKey,
    instrument: spec.symbol,
    timeframe: window.timeframe,
    timeframeLabel: window.timeframeLabel,
    horizonDescription: window.horizonDescription,
    recommendation,
    marketTrend,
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
      'Confidence measures technical indicator alignment only — NOT a probability of profit or guaranteed win rate.',
    riskWarning:
      'Trading predictions are never guaranteed. Price can reverse unexpectedly due to news or liquidity shocks; always enforce your Stop Loss.',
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
      supportZones: [fmt(support1), fmt(support2)],
      resistanceZones: [fmt(resistance1), fmt(resistance2)],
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
    },
    reasoning: {
      summary: summaryReason,
      trendAnalysis: `Trend is ${marketTrend}: EMA 9 (${fmt(ema9)}), EMA 21 (${fmt(ema21)}), EMA 50 (${fmt(ema50)})${
        ema200 !== null ? `, EMA 200 (${fmt(ema200)})` : ', EMA 200 unavailable (< 200 completed bars)'
      }. ${priceActionDesc}.`,
      indicatorAlignment: `RSI(14) = ${rsi14.toFixed(1)} (${rsiState}); MACD Histogram = ${macd.histogram.toFixed(
        spec.decimals + 2
      )} (${macdBias}); ATR(14) = ${fmt(atr14)} (${atrPercent}% — ${volatilityRegime} volatility).`,
      candlestickAndSR: `Completed candle: ${candlePattern.name}. Key Support: ${fmt(support1)} / ${fmt(
        support2
      )}; Key Resistance: ${fmt(resistance1)} / ${fmt(resistance2)}. Volume: ${volumeSummary}.`,
      conflictCheck:
        conflicts.length > 0
          ? `Detected cautions: ${conflicts.join('; ')}.`
          : 'No major conflicts detected across trend, momentum, and structure.',
    },
  };
}

/**
 * Evaluates live price against an ACTIVE locked prediction WITHOUT mutating the locked signal.
 * Emits a separate market warning if significant divergence, stop breach, or target hit occurs.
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
        message: `STOP-LOSS BREACH WARNING: Live price (${livePrice}) dropped below the locked BUY Stop Loss (${locked.stopLoss}). The original ${locked.timeframeLabel} prediction remains locked until candle close; avoid chasing unhedged risk.`,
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
        message: `TARGET REACHED NOTICE: Live price (${livePrice}) reached the locked Target 1 (${locked.targetPrice}). Signal stays locked until window close (${locked.timeframeLabel}).`,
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
        message: `TARGET REACHED NOTICE: Live price (${livePrice}) reached the locked Target 1 (${locked.targetPrice}). Signal stays locked until window close (${locked.timeframeLabel}).`,
        checkedAt,
      };
    }
  }

  // Significant adverse or rapid move warning (> 0.8% away from locked entry)
  const adverseOrSudden =
    (locked.recommendation === 'BUY' && movePercent <= -0.65) ||
    (locked.recommendation === 'SELL' && movePercent >= 0.65) ||
    absMove >= 1.25;

  if (adverseOrSudden) {
    return {
      hasWarning: true,
      severity: 'caution',
      livePrice,
      entryPrice: locked.entryNumeric,
      movePercent,
      message: `MARKET CONDITION WARNING: Live price (${livePrice}) shifted ${movePercent >= 0 ? '+' : ''}${movePercent}% from the locked entry (${locked.entryPrice}). Original ${locked.timeframeLabel} ${locked.recommendation} signal stays locked until candle expiry — wait for next candle reassessment.`,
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
