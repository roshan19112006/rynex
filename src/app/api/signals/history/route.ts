import { NextRequest } from 'next/server';
import { jsonNoStore, proxyBackendGet } from '@/lib/backend-proxy';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const symbol = searchParams.get('symbol');
  const horizon = searchParams.get('horizon');
  const limit = searchParams.get('limit') || '100';

  const params = new URLSearchParams({ limit });
  if (symbol) params.set('symbol', symbol);
  if (horizon) params.set('horizon', horizon);

  const proxied = await proxyBackendGet(`/api/signals/history?${params.toString()}`);
  if (proxied.ok) {
    return jsonNoStore(proxied.data);
  }

  if (isSupabaseConfigured && supabase) {
    try {
      let query = supabase
        .from('signals')
        .select('*, signal_outcomes(*)')
        .order('published_at', { ascending: false })
        .limit(Number(limit));
      if (symbol) query = query.eq('symbol', symbol);
      if (horizon) query = query.eq('horizon', horizon);

      const { data, error } = await query;
      if (!error && Array.isArray(data)) {
        const mapped = data.map((row) => {
          const outcome = Array.isArray(row.signal_outcomes)
            ? row.signal_outcomes[0]
            : row.signal_outcomes;
          return {
            signal_id: row.id,
            symbol: row.symbol,
            horizon: row.horizon,
            signal: row.signal,
            status: outcome?.status || 'ACTIVE',
            entry_price: row.entry_price,
            stop_loss: row.stop_loss,
            take_profit: row.take_profit,
            exit_price: outcome?.exit_price ?? null,
            mfe_pips: outcome?.mfe_pips ?? null,
            mae_pips: outcome?.mae_pips ?? null,
            spread_cost_pips: outcome?.spread_cost_pips ?? 0,
            slippage_cost_pips: outcome?.slippage_cost_pips ?? 0,
            net_return_pct: outcome?.net_return_pct ?? null,
            net_r_multiple: outcome?.net_r_multiple ?? null,
            model_version: row.model_version,
            published_at: row.published_at,
            resolved_at: outcome?.resolved_at ?? null,
            outcome_methodology: outcome?.outcome_methodology || 'Supabase signal record',
          };
        });
        return jsonNoStore({ count: mapped.length, history: mapped });
      }
    } catch {
      // Fallback cleanly below
    }
  }

  return jsonNoStore({
    count: 0,
    backend_connected: false,
    backend_notice: proxied.error,
    history: [],
  });
}
