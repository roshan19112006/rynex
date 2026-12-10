import { NextRequest } from 'next/server';
import { jsonNoStore, proxyBackendGet } from '@/lib/backend-proxy';
import { findInstrumentSpec, MARKET_INSTRUMENTS, PredictionHorizon } from '@/lib/markets';
import { fetchSingleLiveQuote } from '@/lib/live-feed';
import {
  OhlcBar,
  buildLockedPredictionFromBars,
  fetchYahooCandles,
  getCandleWindow,
  inferMacroTrendFromBars,
} from '@/lib/technical-engine';
import { evaluateFiveStrategies, StrategyMode } from '@/lib/strategies';

const VALID_STRATEGIES: StrategyMode[] = [
  'auto',
  'trend_pullback',
  'range',
  'breakout',
  'swing',
  'scalp',
];

function resample1mToHorizon(bars1m: OhlcBar[], minutes: number): OhlcBar[] {
  if (bars1m.length === 0 || minutes <= 1) return bars1m;
  const bucketSec = minutes * 60;
  const grouped = new Map<number, OhlcBar[]>();

  for (const bar of bars1m) {
    const bucket = Math.floor(bar.time / bucketSec) * bucketSec;
    const arr = grouped.get(bucket);
    if (arr) arr.push(bar);
    else grouped.set(bucket, [bar]);
  }

  const out: OhlcBar[] = [];
  for (const [bucketTime, slice] of Array.from(grouped.entries()).sort((a, b) => a[0] - b[0])) {
    if (slice.length === 0) continue;
    out.push({
      time: bucketTime,
      open: slice[0].open,
      high: Math.max(...slice.map((b) => b.high)),
      low: Math.min(...slice.map((b) => b.low)),
      close: slice[slice.length - 1].close,
      volume: slice.reduce((acc, b) => acc + b.volume, 0),
    });
  }
  return out;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const symbolParam = searchParams.get('symbol') || 'EUR/USD';
  const horizonParam = searchParams.get('horizon');
  const strategyRaw = (searchParams.get('strategy') || 'auto') as StrategyMode;
  const strategyMode: StrategyMode = VALID_STRATEGIES.includes(strategyRaw) ? strategyRaw : 'auto';
  const spec = findInstrumentSpec(symbolParam) || MARKET_INSTRUMENTS[0];

  const query = new URLSearchParams({ symbol: spec.symbol, strategy: strategyMode });
  if (horizonParam && ['5m', '10m', '15m'].includes(horizonParam)) {
    query.set('horizon', horizonParam);
  }

  const proxied = await proxyBackendGet(`/api/signals?${query.toString()}`);
  if (proxied.ok) {
    return jsonNoStore(proxied.data);
  }

  const [quoteInfo, candleResult] = await Promise.all([
    fetchSingleLiveQuote(spec.symbol),
    fetchYahooCandles(spec.yahooSymbol, '5m'),
  ]);

  const bars1m = candleResult.bars;
  const effectiveLivePrice = quoteInfo.livePrice ?? candleResult.livePrice;
  const isStale = Boolean(quoteInfo.quote?.isStale);

  const horizons: PredictionHorizon[] =
    horizonParam && ['5m', '10m', '15m'].includes(horizonParam)
      ? [horizonParam as PredictionHorizon]
      : ['5m', '10m', '15m'];

  const signals: Record<string, unknown> = {};
  const now = new Date();

  for (const h of horizons) {
    const mins = h === '5m' ? 5 : h === '10m' ? 10 : 15;
    const resampled = resample1mToHorizon(bars1m, mins);
    const window = getCandleWindow(spec.symbol, h, now.getTime());

    if (effectiveLivePrice === null || isStale || quoteInfo.quote?.marketState === 'CLOSED') {
      const reason =
        quoteInfo.quote?.marketState === 'CLOSED'
          ? 'Market session currently closed'
          : isStale
          ? 'Stale market feed detected'
          : 'DATA UNAVAILABLE — upstream 1m quotes/candles unreachable';
      signals[h] = {
        id: window.lockKey,
        symbol: spec.symbol,
        horizon: h,
        signal: 'HOLD',
        entry_price: effectiveLivePrice,
        stop_loss: null,
        take_profit: null,
        risk_reward_ratio: null,
        atr_value: null,
        spread_pips: null,
        model_probability: 0.0,
        confidence_pct: 0.0,
        model_version: 'quant_1m_safety_gate',
        reasoning: `HOLD issued for ${spec.symbol} (${h}): ${reason}.`,
        hold_reason: reason,
        indicator_snapshot: {},
        data_timestamp: quoteInfo.timestamp,
        published_at: window.startTime,
        expires_at: window.expiryTime,
        outcome_status: 'ACTIVE',
      };
      continue;
    }

    const macro = inferMacroTrendFromBars(bars1m);
    const locked = buildLockedPredictionFromBars(
      spec,
      window,
      resampled,
      effectiveLivePrice,
      `${quoteInfo.source} • 1m->${h}`,
      macro
    );

    const strategyEval = evaluateFiveStrategies({
      bars: resampled.length >= 25 ? resampled : bars1m,
      locked,
      decimals: spec.decimals,
      assetCategory: spec.category,
      strategyMode,
      now,
    });

    let finalSignal: 'BUY' | 'SELL' | 'HOLD' = locked.recommendation;
    let entryNum: number = locked.entryNumeric || effectiveLivePrice;
    let slNum: number | null = locked.slNumeric;
    let tpNum: number | null = locked.tp1Numeric;
    let confidencePct = locked.confidenceScore;
    let finalReason = `[${strategyEval.applied_strategy}] ${locked.reasoning.summary} ${strategyEval.rationale}`;
    let holdReason: string | null =
      locked.recommendation === 'HOLD' ? locked.reasoning.conflictCheck : null;

    // Strategy-specific decision rules (Trend Pullback, Range Bounce, Breakout, Swing, Day/Scalp)
    const atr = Math.max(locked.indicators.atr14 || entryNum * 0.0015, spec.pipSize * 4);
    const stopDist = Math.max(atr * (strategyMode === 'swing' ? 1.8 : 1.5), entryNum * 0.0012);
    const rrTarget = strategyMode === 'swing' ? 2.5 : strategyMode === 'range' ? 1.7 : 2.1;

    if (strategyMode !== 'auto') {
      if (strategyEval.bias === 'NEUTRAL') {
        finalSignal = 'HOLD';
        slNum = null;
        tpNum = null;
        holdReason = `${strategyEval.applied_strategy}: ${strategyEval.rationale}`;
        finalReason = `HOLD (${strategyEval.applied_strategy}): ${strategyEval.rationale}`;
      } else {
        finalSignal = strategyEval.bias;
        slNum = Number(
          (finalSignal === 'BUY' ? entryNum - stopDist : entryNum + stopDist).toFixed(spec.decimals)
        );
        tpNum = Number(
          (
            finalSignal === 'BUY' ? entryNum + stopDist * rrTarget : entryNum - stopDist * rrTarget
          ).toFixed(spec.decimals)
        );
        confidencePct = Math.min(92, Math.max(62, 52 + strategyEval.confluence_score * 9));
        holdReason = null;
        finalReason = `${strategyEval.applied_strategy}: ${strategyEval.rationale}`;
      }
    } else if (
      finalSignal === 'HOLD' &&
      strategyEval.confluence_score >= 4 &&
      (strategyEval.bias === 'BUY' || strategyEval.bias === 'SELL')
    ) {
      // Allow high-confluence Range S/R bounces or Breakout escapes even during Sideways regimes
      finalSignal = strategyEval.bias;
      slNum = Number(
        (finalSignal === 'BUY' ? entryNum - stopDist : entryNum + stopDist).toFixed(spec.decimals)
      );
      tpNum = Number(
        (
          finalSignal === 'BUY' ? entryNum + stopDist * rrTarget : entryNum - stopDist * rrTarget
        ).toFixed(spec.decimals)
      );
      confidencePct = Math.min(88, Math.max(64, 52 + strategyEval.confluence_score * 8));
      holdReason = null;
      finalReason = `${strategyEval.applied_strategy}: ${strategyEval.rationale}`;
    }

    const rrNumeric =
      tpNum !== null && slNum !== null && entryNum > 0
        ? Number(
            (Math.abs(tpNum - entryNum) / Math.max(1e-9, Math.abs(entryNum - slNum))).toFixed(2)
          )
        : null;

    signals[h] = {
      id: `${locked.lockKey}_${strategyMode}`,
      symbol: spec.symbol,
      horizon: h,
      signal: finalSignal,
      entry_price: entryNum,
      stop_loss: slNum,
      take_profit: tpNum,
      risk_reward_ratio: rrNumeric,
      atr_value: locked.indicators.atr14,
      spread_pips: null,
      model_probability: Number((confidencePct / 100).toFixed(4)),
      confidence_pct: confidencePct,
      model_version: `quant_1m_${strategyMode}_v1`,
      reasoning: finalReason,
      hold_reason: holdReason,
      indicator_snapshot: {
        candle_time: window.startTime,
        ema_9: locked.indicators.ema9,
        ema_20: locked.indicators.ema21,
        ema_50: locked.indicators.ema50,
        ema_200: locked.indicators.ema200,
        rsi_14: locked.indicators.rsi14,
        macd_line: locked.indicators.macdLine,
        macd_signal: locked.indicators.macdSignal,
        macd_hist: locked.indicators.macdHistogram,
        atr_14: locked.indicators.atr14,
        atr_pct: locked.indicators.atrPercent,
        bb_upper: locked.indicators.bollingerBands?.upper,
        bb_middle: locked.indicators.bollingerBands?.middle,
        bb_lower: locked.indicators.bollingerBands?.lower,
        bb_position: locked.indicators.bollingerBands?.position,
        volatility_regime: locked.indicators.volatilityRegime,
        candle_pattern: locked.indicators.candlestickPattern,
        trend: locked.marketTrend,
        strategy: strategyEval,
      },
      data_timestamp: quoteInfo.timestamp,
      published_at: locked.startTime,
      expires_at: locked.expiryTime,
      outcome_status: 'ACTIVE',
    };
  }

  return jsonNoStore({
    symbol: spec.symbol,
    strategy: strategyMode,
    provider: quoteInfo.source,
    dev_mode: false,
    backend_connected: false,
    backend_notice:
      'Running deterministic 1-minute completed-candle strategy engine (deploy Python backend & set RYNEX_BACKEND_URL for XGBoost ML probabilities and Supabase persistence).',
    signals,
  });
}
