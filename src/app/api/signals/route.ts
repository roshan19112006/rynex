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
  const spec = findInstrumentSpec(symbolParam) || MARKET_INSTRUMENTS[0];

  const query = new URLSearchParams({ symbol: spec.symbol });
  if (horizonParam && ['5m', '10m', '15m'].includes(horizonParam)) {
    query.set('horizon', horizonParam);
  }

  const proxied = await proxyBackendGet(`/api/signals?${query.toString()}`);
  if (proxied.ok) {
    return jsonNoStore(proxied.data);
  }

  // Deterministic Completed-1m-Candle Quantitative Fallback when FastAPI XGBoost backend is not yet connected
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

    const rrNumeric =
      locked.tp1Numeric !== null && locked.slNumeric !== null && locked.entryNumeric > 0
        ? Number(
            (
              Math.abs(locked.tp1Numeric - locked.entryNumeric) /
              Math.max(1e-9, Math.abs(locked.entryNumeric - locked.slNumeric))
            ).toFixed(2)
          )
        : null;

    signals[h] = {
      id: locked.lockKey,
      symbol: spec.symbol,
      horizon: h,
      signal: locked.recommendation,
      entry_price: locked.entryNumeric || effectiveLivePrice,
      stop_loss: locked.slNumeric,
      take_profit: locked.tp1Numeric,
      risk_reward_ratio: rrNumeric,
      atr_value: locked.indicators.atr14,
      spread_pips: null,
      model_probability: Number((locked.confidenceScore / 100).toFixed(4)),
      confidence_pct: locked.confidenceScore,
      model_version: 'quant_1m_completed_v1',
      reasoning: locked.reasoning.summary,
      hold_reason: locked.recommendation === 'HOLD' ? locked.reasoning.conflictCheck : null,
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
        volatility_regime: locked.indicators.volatilityRegime,
        candle_pattern: locked.indicators.candlestickPattern,
        trend: locked.marketTrend,
      },
      data_timestamp: quoteInfo.timestamp,
      published_at: locked.startTime,
      expires_at: locked.expiryTime,
      outcome_status: 'ACTIVE',
    };
  }

  return jsonNoStore({
    symbol: spec.symbol,
    provider: quoteInfo.source,
    dev_mode: false,
    backend_connected: false,
    backend_notice:
      'Running deterministic 1-minute completed-candle quantitative mode (deploy Python backend & set RYNEX_BACKEND_URL for XGBoost ML probabilities and Supabase persistence).',
    signals,
  });
}
