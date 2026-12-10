import { OhlcBar, LockedSignalPrediction } from './technical-engine';

export type StrategyMode =
  | 'auto'
  | 'trend_pullback'
  | 'range'
  | 'breakout'
  | 'swing'
  | 'scalp';

export const STRATEGY_OPTIONS: Array<{
  id: StrategyMode;
  label: string;
  shortDesc: string;
}> = [
  { id: 'auto', label: 'Auto Regime', shortDesc: 'Matches strategy to market structure' },
  { id: 'trend_pullback', label: 'Trend Pullback', shortDesc: '20/50 EMA & Fib retracement resume' },
  { id: 'range', label: 'Range Bounce', shortDesc: 'Support/Resistance + RSI/Pivots' },
  { id: 'breakout', label: 'Breakout', shortDesc: 'Box squeeze & momentum expansion' },
  { id: 'scalp', label: 'Day / Scalp', shortDesc: 'London & NY session entries' },
  { id: 'swing', label: 'Swing Align', shortDesc: 'Macro structure & gap caution' },
];

export interface StrategyEvalSnapshot {
  selected_mode: StrategyMode;
  applied_strategy: string;
  market_regime: string;
  session_window: string;
  in_active_fx_session: boolean;
  bias: 'BUY' | 'SELL' | 'NEUTRAL';
  confluence_score: number;
  fib_levels: {
    swing_high: number;
    fib_382: number;
    fib_500: number;
    fib_618: number;
    swing_low: number;
  };
  range_box: {
    box_high: number;
    box_low: number;
  };
  rationale: string;
  risk_note: string | null;
}

export function getActiveSessionContext(assetCategory: string, now = new Date()): {
  session_window: string;
  in_active_fx_session: boolean;
} {
  if (assetCategory === 'Cryptocurrency') {
    return {
      session_window: '24/7 Crypto Spot (Continuous Liquidity)',
      in_active_fx_session: true,
    };
  }
  const hr = now.getUTCHours();
  if (hr >= 12 && hr < 16) {
    return {
      session_window: 'London / New York Overlap (12:00–16:00 UTC • Peak Liquidity)',
      in_active_fx_session: true,
    };
  }
  if (hr >= 7 && hr < 12) {
    return {
      session_window: 'London Session (07:00–16:00 UTC • Active FX)',
      in_active_fx_session: true,
    };
  }
  if (hr >= 16 && hr < 21) {
    return {
      session_window: 'New York Session (12:00–21:00 UTC • Active FX)',
      in_active_fx_session: true,
    };
  }
  return {
    session_window: 'Asian / Off-Peak Session (Lower Volatility • Overtrading Caution)',
    in_active_fx_session: false,
  };
}

export function evaluateFiveStrategies(params: {
  bars: OhlcBar[];
  locked: LockedSignalPrediction;
  decimals: number;
  assetCategory: string;
  strategyMode: StrategyMode;
  now?: Date;
}): StrategyEvalSnapshot {
  const { bars, locked, decimals, assetCategory, strategyMode } = params;
  const now = params.now || new Date();
  const round = (v: number) => Number(v.toFixed(decimals));
  const session = getActiveSessionContext(assetCategory, now);

  const closes = bars.map((b) => b.close);
  const lastBar = bars[bars.length - 1];
  const prevBar = bars.length >= 2 ? bars[bars.length - 2] : lastBar;

  const lookback = bars.slice(-30);
  const swingHigh = Math.max(...lookback.map((b) => b.high));
  const swingLow = Math.min(...lookback.map((b) => b.low));
  const atr = Math.max(locked.indicators.atr14 || 0, (swingHigh - swingLow) * 0.05, 1e-6);
  const span = Math.max(swingHigh - swingLow, atr);

  const fibLevels = {
    swing_high: round(swingHigh),
    fib_382: round(swingHigh - 0.382 * span),
    fib_500: round((swingHigh + swingLow) / 2),
    fib_618: round(swingHigh - 0.618 * span),
    swing_low: round(swingLow),
  };

  // Consolidation box strictly prior to latest closed bar so breakout checks exit cleanly
  const boxBars = bars.length >= 14 ? bars.slice(-13, -1) : bars.slice(0, Math.max(1, bars.length - 1));
  const boxHigh = Math.max(...boxBars.map((b) => b.high));
  const boxLow = Math.min(...boxBars.map((b) => b.low));
  const boxHeight = Math.max(boxHigh - boxLow, 1e-9);
  const isCompressed =
    boxHeight / atr <= 3.2 || locked.indicators.bollingerBands?.position === 'Squeeze';

  const close = lastBar?.close ?? locked.entryNumeric;
  const ema9 = locked.indicators.ema9;
  const ema21 = locked.indicators.ema21;
  const ema50 = locked.indicators.ema50;
  const ema200 = locked.indicators.ema200;
  const rsi = locked.indicators.rsi14;
  const macdHist = locked.indicators.macdHistogram;
  const adxVal = locked.indicators.adx?.adx14 ?? 20;
  const bbPos = locked.indicators.bollingerBands?.position || 'Mid Band';

  const isUptrend = ema21 > ema50 && close > ema50 && locked.marketTrend !== 'Bearish';
  const isDowntrend = ema21 < ema50 && close < ema50 && locked.marketTrend !== 'Bullish';
  const isRanging = !isUptrend && !isDowntrend;

  // 1. Trend Pullback (20/50 EMA + Fib 38.2%-61.8% retracement + resumption)
  let pbBias: 'BUY' | 'SELL' | 'NEUTRAL' = 'NEUTRAL';
  let pbScore = 0;
  let pbNote = 'Waiting for clean 20/50 EMA or Fibonacci retracement pullback & resumption.';
  if (isUptrend) {
    const inPullbackZone =
      Math.abs(close - ema21) <= atr * 1.25 ||
      (close >= fibLevels.fib_618 - atr * 0.4 && close <= fibLevels.fib_382 + atr * 0.4);
    const resuming = close >= prevBar.close && macdHist >= 0 && rsi >= 38 && rsi <= 68;
    if (inPullbackZone && resuming) {
      pbBias = 'BUY';
      pbScore = 4;
      pbNote = `Uptrend (EMA21>EMA50) pullback into ${round(ema21)} / Fib 38.2–61.8% zone with bullish resumption.`;
    }
  } else if (isDowntrend) {
    const down382 = swingLow + 0.382 * span;
    const down618 = swingLow + 0.618 * span;
    const inPullbackZone =
      Math.abs(close - ema21) <= atr * 1.25 ||
      (close >= down382 - atr * 0.4 && close <= down618 + atr * 0.4);
    const resuming = close <= prevBar.close && macdHist <= 0 && rsi >= 32 && rsi <= 62;
    if (inPullbackZone && resuming) {
      pbBias = 'SELL';
      pbScore = 4;
      pbNote = `Downtrend (EMA21<EMA50) rally into ${round(ema21)} / Fib retracement with bearish continuation.`;
    }
  }

  // 2. Range Trading (Support / Resistance + RSI / Pivots / BB boundary)
  let rngBias: 'BUY' | 'SELL' | 'NEUTRAL' = 'NEUTRAL';
  let rngScore = 0;
  let rngNote = 'Price sits inside mid-range; awaiting Support/Resistance boundary turning point.';
  const pivotS1 = locked.indicators.pivotPoints?.s1 ?? swingLow;
  const pivotR1 = locked.indicators.pivotPoints?.r1 ?? swingHigh;
  const supportZone = Math.max(swingLow, Math.min(pivotS1, swingHigh));
  const resistanceZone = Math.min(swingHigh, Math.max(pivotR1, swingLow));

  if (
    close <= supportZone + atr * 0.85 &&
    (rsi <= 39 || bbPos === 'Lower Zone' || bbPos === 'Lower Breakout') &&
    close >= lastBar.open
  ) {
    rngBias = 'BUY';
    rngScore = isRanging || adxVal < 23 ? 4 : 2;
    rngNote = `Support bounce near ${round(supportZone)} confirmed by oversold/lower-band RSI (${rsi}).`;
  } else if (
    close >= resistanceZone - atr * 0.85 &&
    (rsi >= 61 || bbPos === 'Upper Zone' || bbPos === 'Upper Breakout') &&
    close <= lastBar.open
  ) {
    rngBias = 'SELL';
    rngScore = isRanging || adxVal < 23 ? 4 : 2;
    rngNote = `Resistance rejection near ${round(resistanceZone)} confirmed by upper-zone RSI (${rsi}).`;
  }

  // 3. Breakout Trading (Tight box / compression escape)
  let brkBias: 'BUY' | 'SELL' | 'NEUTRAL' = 'NEUTRAL';
  let brkScore = 0;
  let brkNote = `Consolidation box (${round(boxLow)}–${round(boxHigh)}) intact; awaiting decisive candle breakout.`;
  if (close > boxHigh && macdHist > 0 && rsi < 74) {
    brkBias = 'BUY';
    brkScore = isCompressed ? 4 : 3;
    brkNote = `Clean bullish breakout above ${round(boxHigh)} range box with positive MACD momentum.`;
  } else if (close < boxLow && macdHist < 0 && rsi > 26) {
    brkBias = 'SELL';
    brkScore = isCompressed ? 4 : 3;
    brkNote = `Clean bearish breakdown below ${round(boxLow)} range box with negative MACD momentum.`;
  }

  // 4. Swing Trading (Macro EMA 50/200 alignment + swap/gap disclosure)
  let swgBias: 'BUY' | 'SELL' | 'NEUTRAL' = 'NEUTRAL';
  let swgScore = 0;
  let swgNote = 'Higher-timeframe EMA 50/200 swing structure not cleanly aligned.';
  if (
    locked.macroTrend === 'Bullish' &&
    ema21 > ema50 &&
    (ema200 === null || close > ema200) &&
    macdHist > 0
  ) {
    swgBias = 'BUY';
    swgScore = 3;
    swgNote = 'Bullish multi-session swing aligned with higher-timeframe structure.';
  } else if (
    locked.macroTrend === 'Bearish' &&
    ema21 < ema50 &&
    (ema200 === null || close < ema200) &&
    macdHist < 0
  ) {
    swgBias = 'SELL';
    swgScore = 3;
    swgNote = 'Bearish multi-session swing aligned with higher-timeframe structure.';
  }

  // 5. Day Trading & Scalping (Active London/NY session + fast EMA 9/21)
  let scpBias: 'BUY' | 'SELL' | 'NEUTRAL' = 'NEUTRAL';
  let scpScore = 0;
  let scpNote = 'Waiting for active London/NY session + EMA 9/21 fast momentum alignment.';
  if (session.in_active_fx_session) {
    if (ema9 > ema21 && macdHist > 0 && rsi >= 44 && rsi <= 68) {
      scpBias = 'BUY';
      scpScore = 3;
      scpNote = `Active session bullish scalp (EMA9>EMA21, MACD>0, RSI ${rsi}).`;
    } else if (ema9 < ema21 && macdHist < 0 && rsi >= 32 && rsi <= 56) {
      scpBias = 'SELL';
      scpScore = 3;
      scpNote = `Active session bearish scalp (EMA9<EMA21, MACD<0, RSI ${rsi}).`;
    }
  } else {
    scpNote = 'Outside London/NY active FX hours — standing aside to prevent low-liquidity overtrading.';
  }

  const regime = isCompressed
    ? 'Range Squeeze / Compression'
    : isUptrend
    ? 'Trending Bullish'
    : isDowntrend
    ? 'Trending Bearish'
    : 'Range-Bound';

  const modeCatalog: Record<
    Exclude<StrategyMode, 'auto'>,
    { name: string; bias: 'BUY' | 'SELL' | 'NEUTRAL'; score: number; note: string; risk: string | null }
  > = {
    trend_pullback: {
      name: 'Trend Pullback (20/50 EMA + Fib)',
      bias: pbBias,
      score: pbScore,
      note: pbNote,
      risk: null,
    },
    range: {
      name: 'Range Trading (S/R + RSI Bounce)',
      bias: rngBias,
      score: rngScore,
      note: rngNote,
      risk: 'Range trades target pivot/opposite boundary and require tight stops beyond S/R.',
    },
    breakout: {
      name: 'Breakout Trading (Compression Box)',
      bias: brkBias,
      score: brkScore,
      note: brkNote,
      risk: 'Watch for false breakouts if volume ratio drops below average.',
    },
    swing: {
      name: 'Swing Trading (Macro Align)',
      bias: swgBias,
      score: swgScore,
      note: swgNote,
      risk: 'Multi-day swing holds incur overnight swap fees and weekend/news gap exposure.',
    },
    scalp: {
      name: 'Day / Scalp Trading (London-NY Session)',
      bias: scpBias,
      score: scpScore,
      note: scpNote,
      risk: 'Maintain strict spread discipline and avoid overtrading outside London/NY hours.',
    },
  };

  let chosenKey: Exclude<StrategyMode, 'auto'>;
  if (strategyMode !== 'auto') {
    chosenKey = strategyMode;
  } else if (brkBias !== 'NEUTRAL' && isCompressed) {
    chosenKey = 'breakout';
  } else if (isUptrend || isDowntrend) {
    chosenKey = pbBias !== 'NEUTRAL' ? 'trend_pullback' : scpBias !== 'NEUTRAL' ? 'scalp' : 'swing';
  } else {
    chosenKey = rngBias !== 'NEUTRAL' ? 'range' : brkBias !== 'NEUTRAL' ? 'breakout' : 'range';
  }

  const picked = modeCatalog[chosenKey];
  return {
    selected_mode: strategyMode,
    applied_strategy: strategyMode === 'auto' ? `Auto: ${picked.name}` : picked.name,
    market_regime: regime,
    session_window: session.session_window,
    in_active_fx_session: session.in_active_fx_session,
    bias: picked.bias,
    confluence_score: picked.score,
    fib_levels: fibLevels,
    range_box: { box_high: round(boxHigh), box_low: round(boxLow) },
    rationale: picked.note,
    risk_note: picked.risk,
  };
}
