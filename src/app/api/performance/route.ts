import { NextRequest } from 'next/server';
import { jsonNoStore, proxyBackendGet } from '@/lib/backend-proxy';
import { SUPPORTED_HORIZONS } from '@/lib/markets';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const symbol = searchParams.get('symbol');
  const horizon = searchParams.get('horizon');
  const params = new URLSearchParams();
  if (symbol) params.set('symbol', symbol);
  if (horizon) params.set('horizon', horizon);
  const qs = params.toString() ? `?${params.toString()}` : '';

  const proxied = await proxyBackendGet(`/api/performance${qs}`);
  if (proxied.ok) {
    return jsonNoStore(proxied.data);
  }

  return jsonNoStore({
    total_generated_signals: 0,
    resolved_signals: 0,
    active_signals: 0,
    hold_signals: 0,
    hold_frequency_pct: 0,
    sufficient_sample: false,
    minimum_required_sample: 10,
    win_rate_pct: null,
    buy_stats: { total: 0, resolved: 0, wins: 0, losses: 0, win_rate_pct: null, sufficient_sample: false },
    sell_stats: { total: 0, resolved: 0, wins: 0, losses: 0, win_rate_pct: null, sufficient_sample: false },
    by_instrument: [],
    by_horizon: SUPPORTED_HORIZONS.map((h) => ({
      horizon: h.id,
      total: 0,
      resolved: 0,
      wins: 0,
      losses: 0,
      holds: 0,
      win_rate_pct: null,
      sufficient_sample: false,
    })),
    avg_favorable_pips: null,
    avg_adverse_pips: null,
    profit_factor: null,
    max_drawdown_pct: null,
    backend_connected: false,
    backend_notice: proxied.error,
    methodology_note:
      'Insufficient historical sample. Accuracy and risk metrics remain hidden until at least 10 verified directional signals resolve.',
  });
}
