import { NextRequest } from 'next/server';
import { jsonNoStore, proxyBackendGet } from '@/lib/backend-proxy';
import { findInstrumentSpec, MARKET_INSTRUMENTS } from '@/lib/markets';
import { fetchSingleLiveQuote } from '@/lib/live-feed';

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

  // Safe HOLD fallback when FastAPI ML engine or market credentials are unavailable
  const quoteInfo = await fetchSingleLiveQuote(spec.symbol);
  const now = new Date();
  const buildHold = (horizon: '5m' | '10m' | '15m') => {
    const mins = horizon === '5m' ? 5 : horizon === '10m' ? 10 : 15;
    const expires = new Date(now.getTime() + mins * 60_000).toISOString();
    const unavailableReason = quoteInfo.livePrice === null
      ? 'DATA UNAVAILABLE — Python ML backend & market-data credentials required'
      : 'Python XGBoost prediction backend offline (RYNEX_BACKEND_URL not connected)';
    return {
      id: `hold-${spec.symbol.replace('/', '')}-${horizon}-${Math.floor(now.getTime() / (mins * 60_000))}`,
      symbol: spec.symbol,
      horizon,
      signal: 'HOLD',
      entry_price: quoteInfo.livePrice,
      stop_loss: null,
      take_profit: null,
      risk_reward_ratio: null,
      atr_value: null,
      spread_pips: null,
      model_probability: 0.0,
      confidence_pct: 0.0,
      model_version: 'backend_offline_safety_gate',
      reasoning: `HOLD issued for ${spec.symbol} (${horizon}): ${unavailableReason}.`,
      hold_reason: unavailableReason,
      indicator_snapshot: {},
      data_timestamp: quoteInfo.timestamp,
      published_at: now.toISOString(),
      expires_at: expires,
      outcome_status: 'ACTIVE',
    };
  };

  const horizons: Array<'5m' | '10m' | '15m'> =
    horizonParam && ['5m', '10m', '15m'].includes(horizonParam)
      ? [horizonParam as '5m' | '10m' | '15m']
      : ['5m', '10m', '15m'];

  const signals: Record<string, ReturnType<typeof buildHold>> = {};
  for (const h of horizons) signals[h] = buildHold(h);

  return jsonNoStore({
    symbol: spec.symbol,
    provider: quoteInfo.source,
    dev_mode: false,
    backend_connected: false,
    backend_notice: proxied.error,
    signals,
  });
}
