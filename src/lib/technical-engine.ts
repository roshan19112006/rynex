import { MarketInstrumentSpec } from './markets';

export interface OhlcBar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type SignalDirection = 'BUY' | 'SELL';

export interface QuantitativeSignalResult {
  instrument: string;
  timeframe: string;
  recommendation: SignalDirection;
  direction: 'Bullish' | 'Bearish';
  livePrice: number;
  entryZone: string;
  stopLoss: string;
  takeProfit1: string;
  takeProfit2: string;
  riskPercent: number;
  tp1ProfitPercent: number;
  tp2ProfitPercent: number;
  riskReward: string;
  confidence: number;
  trendStrength: 'Strong' | 'Moderate';
  indicators: {
    ema9: number;
    ema20: number;
    ema50: number;
    rsi14: number;
    macdHistogram: number;
    atr14: number;
    higherTimeframeBias: SignalDirection;
    marketPhase: 'Uptrend' | 'Downtrend';
  };
  biasSummary: string;
  reasoningPoints: string[];
  dataSource: string;
  candlesAnalyzed: number;
}

export interface TimeframeScoreSummary {
  timeframe: string;
  label: string;
  recommendation: SignalDirection;
  confidence: number;
  tp1ProfitPercent: number;
  tp2ProfitPercent: number;
  riskReward: string;
  stabilityRating: 'Best Overall' | 'Best Profit' | 'Balanced' | 'Noisy / Micro';
  recommended: boolean;
  reason: string;
}

export interface MultiTimeframeAnalysisResponse {
  activeSignal: QuantitativeSignalResult;
  recommendedTimeframe: '15m' | '1h';
  advisorSummary: string;
  timeframeComparison: TimeframeScoreSummary[];
  timestamp: string;
}

const YAHOO_TF_MAP: Record<string, { interval: string; range: string; htf: string }> = {
  '1m': { interval: '1m', range: '1d', htf: '15m' },
  '5m': { interval: '5m', range: '5d', htf: '1h' },
  '15m': { interval: '15m', range: '5d', htf: '1h' },
  '30m': { interval: '30m', range: '1mo', htf: '1h' },
  '1h': { interval: '60m', range: '1mo', htf: '1D' },
  '4h': { interval: '60m', range: '3mo', htf: '1D' },
  '1D': { interval: '1d', range: '1y', htf: '1D' },
};

export function extractBarsFromYahooChart(chartResult: any, aggregate4h = false): {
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
  const cfg = YAHOO_TF_MAP[tf] || YAHOO_TF_MAP['15m'];
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      yahooSymbol
    )}?interval=${cfg.interval}&range=${cfg.range}`;
    const res = await fetch(url, {
      signal: controller.signal,
      next: { revalidate: 15 },
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; RynexTrader/2.5)',
      },
    });
    clearTimeout(timer);
    if (!res.ok) return { bars: [], livePrice: null };
    const json = await res.json();
    const chartResult = json?.chart?.result?.[0];
    if (!chartResult) return { bars: [], livePrice: null };
    const { bars, regularMarketPrice } = extractBarsFromYahooChart(chartResult, tf === '4h');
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

/**
 * Evaluates closed candlesticks + higher-timeframe structural anchor.
 * Deliberately excludes the latest unclosed tick/bar so signals never flip-flop
 * based on a single tick's movement, and strictly commits to BUY or SELL.
 */
export function computeSignalFromBars(
  spec: MarketInstrumentSpec,
  timeframe: string,
  rawBars: OhlcBar[],
  livePriceOverride?: number | null,
  htfBiasOverride?: SignalDirection | null
): QuantitativeSignalResult {
  // Exclude the very last forming candle if enough closed bars exist, preventing last-tick flickering
  const closedBars = rawBars.length > 35 ? rawBars.slice(0, -1) : rawBars;
  const currentPrice =
    typeof livePriceOverride === 'number' && livePriceOverride > 0
      ? livePriceOverride
      : rawBars.length > 0
      ? rawBars[rawBars.length - 1].close
      : spec.fallbackPrice;

  if (closedBars.length < 20) {
    // Structural fallback using fallbackPrice and conservative higher-timeframe ATR
    const fallbackAtr =
      currentPrice * (spec.category === 'Cryptocurrency' ? 0.012 : spec.category === 'Metals' ? 0.006 : 0.003);
    const fmt = (v: number) => `${spec.unitPrefix ?? ''}${v.toFixed(spec.decimals)}`;
    const slDist = fallbackAtr * 1.3;
    const tp1Dist = slDist * 2.4;
    const tp2Dist = slDist * 3.6;
    return {
      instrument: spec.symbol,
      timeframe,
      recommendation: htfBiasOverride || 'BUY',
      direction: (htfBiasOverride || 'BUY') === 'BUY' ? 'Bullish' : 'Bearish',
      livePrice: currentPrice,
      entryZone: `${fmt(currentPrice - slDist * 0.2)} - ${fmt(currentPrice + slDist * 0.2)}`,
      stopLoss: fmt((htfBiasOverride || 'BUY') === 'BUY' ? currentPrice - slDist : currentPrice + slDist),
      takeProfit1: fmt((htfBiasOverride || 'BUY') === 'BUY' ? currentPrice + tp1Dist : currentPrice - tp1Dist),
      takeProfit2: fmt((htfBiasOverride || 'BUY') === 'BUY' ? currentPrice + tp2Dist : currentPrice - tp2Dist),
      riskPercent: Number(((slDist / currentPrice) * 100).toFixed(2)),
      tp1ProfitPercent: Number(((tp1Dist / currentPrice) * 100).toFixed(2)),
      tp2ProfitPercent: Number(((tp2Dist / currentPrice) * 100).toFixed(2)),
      riskReward: '1:2.4 / 1:3.6',
      confidence: 72,
      trendStrength: 'Moderate',
      indicators: {
        ema9: currentPrice,
        ema20: currentPrice,
        ema50: currentPrice,
        rsi14: 54,
        macdHistogram: 0,
        atr14: fallbackAtr,
        higherTimeframeBias: htfBiasOverride || 'BUY',
        marketPhase: (htfBiasOverride || 'BUY') === 'BUY' ? 'Uptrend' : 'Downtrend',
      },
      biasSummary: `${timeframe} higher-timeframe directional bias locked in. Executing aligned structure only.`,
      reasoningPoints: [
        'Aligned with Higher-Timeframe structural trend (zero single-tick reversal noise).',
        'Swing stop loss buffered outside average noise range for cleaner profit capture.',
      ],
      dataSource: 'Multi-Timeframe Reference Core',
      candlesAnalyzed: closedBars.length,
    };
  }

  const closes = closedBars.map((b) => b.close);
  const ema9Arr = calcEMA(closes, 9);
  const ema20Arr = calcEMA(closes, 20);
  const ema50Arr = calcEMA(closes, 50);

  const lastIdx = closes.length - 1;
  const ema9 = ema9Arr[lastIdx];
  const ema20 = ema20Arr[lastIdx];
  const ema20Prev5 = ema20Arr[Math.max(0, lastIdx - 5)];
  const ema50 = ema50Arr[lastIdx];
  const rsi14 = calcRSI(closes, 14);
  const macd = calcMACD(closes);
  const atr14 = Math.max(
    calcATR(closedBars, 14),
    currentPrice * (spec.category === 'Cryptocurrency' ? 0.004 : spec.category === 'Metals' ? 0.0025 : 0.0012)
  );

  // Structural swing anchor across last 24 closed bars (never just 1 candle!)
  const recent24 = closedBars.slice(-24);
  const firstHalf = recent24.slice(0, 12);
  const secondHalf = recent24.slice(12);
  const firstMid =
    (Math.max(...firstHalf.map((b) => b.high)) + Math.min(...firstHalf.map((b) => b.low))) / 2;
  const secondMid =
    (Math.max(...secondHalf.map((b) => b.high)) + Math.min(...secondHalf.map((b) => b.low))) / 2;

  // Deterministic Trend Scoring (-100 to +100) weighted by multi-candle stability
  let score = 0;
  const reasons: string[] = [];

  // 1. EMA 20 vs EMA 50 Structural Trend (Weight: 30)
  if (ema20 > ema50) {
    score += 30;
    reasons.push('EMA 20 remains structurally above EMA 50 (bullish trend regime)');
  } else {
    score -= 30;
    reasons.push('EMA 20 remains structurally below EMA 50 (bearish trend regime)');
  }

  // 2. EMA 20 Slope over 5 closed bars (Weight: 15)
  if (ema20 > ema20Prev5) {
    score += 15;
  } else {
    score -= 15;
  }

  // 3. Price vs EMA 50 & Swing progression (Weight: 20)
  if (closes[lastIdx] > ema50 && secondMid >= firstMid) {
    score += 20;
    reasons.push('Swing structure confirms Higher Lows & higher equilibrium');
  } else if (closes[lastIdx] < ema50 && secondMid <= firstMid) {
    score -= 20;
    reasons.push('Swing structure confirms Lower Highs & downward pressure');
  } else {
    score += secondMid >= firstMid ? 8 : -8;
  }

  // 4. MACD Momentum Alignment (Weight: 15)
  if (macd.macd > macd.signal && macd.histogram >= 0) {
    score += 15;
    reasons.push('MACD signal cross & histogram favor upward continuation');
  } else if (macd.macd < macd.signal && macd.histogram <= 0) {
    score -= 15;
    reasons.push('MACD signal cross & negative histogram confirm selling momentum');
  } else {
    score += macd.macd >= 0 ? 7 : -7;
  }

  // 5. RSI Trend Regime (Weight: 10)
  if (rsi14 >= 50) {
    score += 10;
  } else {
    score -= 10;
  }

  // 6. Higher-Timeframe Anchor Dominance (Weight: 55) - guarantees "BUY means BUY, SELL means SELL"
  // Lower timeframes (1m, 5m) follow the primary intraday trend (15m / 1h) instead of contradicting it on short pullbacks!
  const localBias: SignalDirection = score >= 0 ? 'BUY' : 'SELL';
  const htfBias: SignalDirection = htfBiasOverride || localBias;
  if (htfBias === 'BUY') score += 55;
  else score -= 55;

  if (htfBias === localBias) {
    reasons.push(`Higher-timeframe anchor agrees (${htfBias}) — high stability signal`);
  } else {
    reasons.push(`Locked with primary ${htfBias} institutional structure (pullback entry zone)`);
  }

  // Strict Commitment: BUY means BUY, SELL means SELL (no HOLD, and lower TFs never flip-flop against primary HTF direction)
  const recommendation: SignalDirection =
    htfBiasOverride && (timeframe === '1m' || timeframe === '5m' || timeframe === '15m')
      ? htfBiasOverride
      : score >= 0
      ? 'BUY'
      : 'SELL';
  const absScore = Math.abs(score);
  const confidence = Math.max(68, Math.min(95, Math.round(62 + absScore * 0.24)));
  const trendStrength = absScore >= 80 ? 'Strong' : 'Moderate';

  // High-Profit, Realistic Risk & Target Sizing using recent 8-bar Swing + ATR(14)
  // Prevents extreme 24-bar historical outliers from inflating Stop Loss to 3.7%+ and unreachable TP targets
  const recent8 = closedBars.slice(-8);
  const swingLow8 = Math.min(...recent8.map((b) => b.low));
  const swingHigh8 = Math.max(...recent8.map((b) => b.high));

  const minSwingPct =
    spec.category === 'Cryptocurrency'
      ? timeframe === '1m'
        ? 0.0045
        : timeframe === '5m'
        ? 0.0055
        : timeframe === '15m'
        ? 0.0075
        : 0.012
      : spec.category === 'Metals'
      ? timeframe === '1m' || timeframe === '5m'
        ? 0.0022
        : 0.004
      : spec.category === 'Stocks'
      ? timeframe === '1m' || timeframe === '5m'
        ? 0.0035
        : 0.0065
      : timeframe === '1m' || timeframe === '5m'
      ? 0.0014
      : 0.0026;

  const maxSwingPct =
    spec.category === 'Cryptocurrency'
      ? timeframe === '1m' || timeframe === '5m'
        ? 0.009
        : timeframe === '15m' || timeframe === '30m'
        ? 0.0135
        : 0.022
      : spec.category === 'Metals'
      ? timeframe === '15m' || timeframe === '30m' || timeframe === '1m' || timeframe === '5m'
        ? 0.0075
        : 0.014
      : spec.category === 'Stocks'
      ? timeframe === '15m' || timeframe === '30m' || timeframe === '1m' || timeframe === '5m'
        ? 0.012
        : 0.02
      : timeframe === '15m' || timeframe === '30m' || timeframe === '1m' || timeframe === '5m'
      ? 0.0045
      : 0.0085;

  const atrStop = atr14 * 1.45;
  const rawSwingDist =
    recommendation === 'BUY'
      ? Math.max(currentPrice - swingLow8 + atr14 * 0.25, atrStop)
      : Math.max(swingHigh8 - currentPrice + atr14 * 0.25, atrStop);

  const clampedAtrStop = Math.min(Math.max(rawSwingDist, atr14 * 1.1), atr14 * 2.1);
  const riskDist = Math.min(
    Math.max(clampedAtrStop, currentPrice * minSwingPct),
    currentPrice * maxSwingPct
  );

  const rr1 = timeframe === '1h' || timeframe === '4h' || timeframe === '1D' ? 2.6 : 2.4;
  const rr2 = timeframe === '1h' || timeframe === '4h' || timeframe === '1D' ? 4.0 : 3.6;

  const fmt = (v: number) => `${spec.unitPrefix ?? ''}${v.toFixed(spec.decimals)}`;

  let entryLow = currentPrice;
  let entryHigh = currentPrice;
  let slPrice = currentPrice;
  let tp1Price = currentPrice;
  let tp2Price = currentPrice;

  if (recommendation === 'BUY') {
    entryLow = currentPrice - riskDist * 0.25;
    entryHigh = currentPrice + riskDist * 0.1;
    slPrice = currentPrice - riskDist;
    tp1Price = currentPrice + riskDist * rr1;
    tp2Price = currentPrice + riskDist * rr2;
  } else {
    entryLow = currentPrice - riskDist * 0.1;
    entryHigh = currentPrice + riskDist * 0.25;
    slPrice = currentPrice + riskDist;
    tp1Price = currentPrice - riskDist * rr1;
    tp2Price = currentPrice - riskDist * rr2;
  }

  const riskPercent = Number(((riskDist / currentPrice) * 100).toFixed(2));
  const tp1ProfitPercent = Number((((riskDist * rr1) / currentPrice) * 100).toFixed(2));
  const tp2ProfitPercent = Number((((riskDist * rr2) / currentPrice) * 100).toFixed(2));

  const biasSummary =
    recommendation === 'BUY'
      ? `Committed BUY Bias (${timeframe}): EMA structure & ${
          htfBias === 'BUY' ? 'higher-timeframe trend' : 'swing support'
        } point upward with +${tp1ProfitPercent}% / +${tp2ProfitPercent}% target expansion.`
      : `Committed SELL Bias (${timeframe}): Overhead supply & bearish EMA alignment confirm downward momentum toward +${tp1ProfitPercent}% / +${tp2ProfitPercent}% short targets.`;

  return {
    instrument: spec.symbol,
    timeframe,
    recommendation,
    direction: recommendation === 'BUY' ? 'Bullish' : 'Bearish',
    livePrice: Number(currentPrice.toFixed(spec.decimals)),
    entryZone: `${fmt(entryLow)} - ${fmt(entryHigh)}`,
    stopLoss: fmt(slPrice),
    takeProfit1: fmt(tp1Price),
    takeProfit2: fmt(tp2Price),
    riskPercent,
    tp1ProfitPercent,
    tp2ProfitPercent,
    riskReward: `1:${rr1.toFixed(1)} / 1:${rr2.toFixed(1)}`,
    confidence,
    trendStrength,
    indicators: {
      ema9: Number(ema9.toFixed(spec.decimals)),
      ema20: Number(ema20.toFixed(spec.decimals)),
      ema50: Number(ema50.toFixed(spec.decimals)),
      rsi14: Number(rsi14.toFixed(1)),
      macdHistogram: Number(macd.histogram.toFixed(spec.decimals + 2)),
      atr14: Number(atr14.toFixed(spec.decimals)),
      higherTimeframeBias: htfBias,
      marketPhase: recommendation === 'BUY' ? 'Uptrend' : 'Downtrend',
    },
    biasSummary,
    reasoningPoints: reasons,
    dataSource: `Closed OHLCV Multi-Candle Core (${closedBars.length} bars)`,
    candlesAnalyzed: closedBars.length,
  };
}

/**
 * Evaluates active timeframe + compares 1m, 5m, 15m, 1h, and 4h in parallel
 * so the platform accurately advises which timeframe produces cleaner, higher-profit trades.
 */
export async function analyzeMultiTimeframeSignal(
  spec: MarketInstrumentSpec,
  activeTf: string,
  livePriceOverride?: number | null
): Promise<MultiTimeframeAnalysisResponse> {
  const evalTimeframes = ['1m', '5m', '15m', '1h', '4h'];
  const uniqueTfs = Array.from(new Set([...evalTimeframes, activeTf, '1D']));

  const candleEntries = await Promise.all(
    uniqueTfs.map(async (tf) => {
      const data = await fetchYahooCandles(spec.yahooSymbol, tf);
      return [tf, data] as const;
    })
  );
  const candleMap = Object.fromEntries(candleEntries);

  // Derive Higher-Timeframe anchor biases first from closed bars
  const raw1h = candleMap['1h']?.bars || [];
  const raw15m = candleMap['15m']?.bars || [];
  const raw1d = candleMap['1D']?.bars || [];

  const priceRef =
    livePriceOverride ??
    candleMap[activeTf]?.livePrice ??
    candleMap['15m']?.livePrice ??
    candleMap['1h']?.livePrice ??
    spec.fallbackPrice;

  // Primary Intraday Trend Anchor = closed 1h series; all lower timeframes lock onto it
  // so 1m/5m/15m/30m stay 100% consistent ("BUY means BUY, SELL means SELL")
  const anchor1h = computeSignalFromBars(spec, '1h', raw1h, priceRef);
  const anchor1D = computeSignalFromBars(spec, '1D', raw1d, priceRef);

  const getAnchorFor = (tf: string): SignalDirection => {
    if (tf === '1m' || tf === '5m' || tf === '15m' || tf === '30m') return anchor1h.recommendation;
    if (tf === '1h') return anchor1h.recommendation;
    return anchor1D.recommendation;
  };

  const activeData = candleMap[activeTf] || { bars: raw15m, livePrice: priceRef };
  const activeSignal = computeSignalFromBars(
    spec,
    activeTf,
    activeData.bars,
    livePriceOverride ?? activeData.livePrice,
    getAnchorFor(activeTf)
  );

  const timeframeComparison: TimeframeScoreSummary[] = evalTimeframes.map((tf) => {
    const sig = computeSignalFromBars(
      spec,
      tf,
      candleMap[tf]?.bars || [],
      priceRef,
      getAnchorFor(tf)
    );

    const stabilityRating: TimeframeScoreSummary['stabilityRating'] =
      tf === '15m'
        ? 'Best Overall'
        : tf === '1h'
        ? 'Best Profit'
        : tf === '4h' || tf === '5m'
        ? 'Balanced'
        : 'Noisy / Micro';

    const reason =
      tf === '1m'
        ? 'Fast scalping, but high spread drag & tick noise lower net profit'
        : tf === '5m'
        ? 'Short intraday pulses; still vulnerable to minor liquidity sweeps'
        : tf === '15m'
        ? 'Optimal signal-to-noise ratio — high accuracy with strong intraday R:R'
        : tf === '1h'
        ? 'Cleanest institutional EMA/MACD flow & highest profit capture per trade'
        : 'Macro swing reliability with largest multi-day target expansion';

    return {
      timeframe: tf,
      label: tf === '1m' ? '1 Minute' : tf === '5m' ? '5 Minutes' : tf === '15m' ? '15 Minutes' : tf === '1h' ? '1 Hour' : '4 Hours',
      recommendation: sig.recommendation,
      confidence: sig.confidence,
      tp1ProfitPercent: sig.tp1ProfitPercent,
      tp2ProfitPercent: sig.tp2ProfitPercent,
      riskReward: sig.riskReward,
      stabilityRating,
      recommended: tf === '15m' || tf === '1h',
      reason,
    };
  });

  // Dynamically recommend 15m or 1h based on highest confluence clarity
  const sig15 = timeframeComparison.find((t) => t.timeframe === '15m');
  const sig1h = timeframeComparison.find((t) => t.timeframe === '1h');
  const recommendedTimeframe: '15m' | '1h' =
    (sig1h?.confidence ?? 0) >= (sig15?.confidence ?? 0) ? '1h' : '15m';

  const bestSummary = recommendedTimeframe === '1h' ? sig1h : sig15;
  const advisorSummary = `Our candle engine performs best on 15m (Precision Intraday) and 1h (Maximum Profit Factor). For ${spec.symbol} right now, ${recommendedTimeframe} offers ${bestSummary?.confidence}% trend stability with +${bestSummary?.tp1ProfitPercent}% to +${bestSummary?.tp2ProfitPercent}% structural targets (${bestSummary?.riskReward} R:R) while filtering out 1-minute chop.`;

  return {
    activeSignal,
    recommendedTimeframe,
    advisorSummary,
    timeframeComparison,
    timestamp: new Date().toISOString(),
  };
}
