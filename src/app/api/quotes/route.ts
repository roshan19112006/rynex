import { NextRequest } from 'next/server';
import { jsonNoStore, proxyBackendGet } from '@/lib/backend-proxy';
import { fetchAllLiveMarkets } from '@/lib/live-feed';
import { MARKET_INSTRUMENTS } from '@/lib/markets';

interface BackendQuotesResponse {
  count: number;
  connected_count: number;
  provider: string;
  dev_mode: boolean;
  timestamp: string;
  quotes: Array<{
    symbol: string;
    display_name: string;
    asset_class: string;
    precision: number;
    bid: number | null;
    ask: number | null;
    mid: number | null;
    spread: number | null;
    spread_pips: number | null;
    daily_change: number | null;
    daily_change_pct: number | null;
    market_status: 'OPEN' | '24/7' | 'CLOSED' | 'DEGRADED' | 'UNAVAILABLE';
    connection_status: 'CONNECTED' | 'STALE' | 'DISCONNECTED' | 'UNAVAILABLE';
    provider: string;
    quote_timestamp: string | null;
    received_at: string;
    is_stale: boolean;
    data_age_seconds: number | null;
  }>;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const refresh = searchParams.get('refresh') === 'true' ? '?refresh=true' : '';
  const proxied = await proxyBackendGet<BackendQuotesResponse>(`/api/quotes${refresh}`);

  if (proxied.ok) {
    const specMap = new Map(MARKET_INSTRUMENTS.map((s) => [s.symbol, s]));
    const normalized = proxied.data.quotes.map((q) => {
      const spec = specMap.get(q.symbol);
      return {
        symbol: q.symbol,
        label: q.display_name,
        category: (spec?.category || q.asset_class) as 'Forex' | 'Metals' | 'Cryptocurrency',
        market: spec?.market || 'Forex',
        tvSymbol: spec?.tvSymbol || 'FX:EURUSD',
        price: q.mid,
        bid: q.bid,
        ask: q.ask,
        spread: q.spread,
        spreadPips: q.spread_pips,
        previousClose: null,
        change: q.daily_change,
        changePercent: q.daily_change_pct,
        dayHigh: null,
        dayLow: null,
        decimals: q.precision,
        unitPrefix: spec?.unitPrefix ?? '',
        source: q.provider,
        marketState: q.market_status,
        connectionStatus: q.connection_status,
        isStale: q.is_stale,
        dataAgeSeconds: q.data_age_seconds,
        sessionNote: spec?.sessionNote || '24/5 FX',
        timestamp: q.quote_timestamp || q.received_at,
      };
    });

    return jsonNoStore({
      count: proxied.data.count,
      connected_count: proxied.data.connected_count,
      provider: proxied.data.provider,
      dev_mode: proxied.data.dev_mode,
      backend_connected: true,
      timestamp: proxied.data.timestamp,
      quotes: normalized,
    });
  }

  const fallbackQuotes = await fetchAllLiveMarkets();
  const connectedCount = fallbackQuotes.filter((q) => q.connectionStatus === 'CONNECTED').length;
  const firstSource =
    fallbackQuotes.find((q) => q.connectionStatus === 'CONNECTED')?.source || 'unconfigured';

  return jsonNoStore({
    count: fallbackQuotes.length,
    connected_count: connectedCount,
    provider: firstSource,
    dev_mode: false,
    backend_connected: false,
    backend_notice: proxied.error,
    timestamp: new Date().toISOString(),
    quotes: fallbackQuotes,
  });
}
