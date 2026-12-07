import { MARKET_INSTRUMENTS, SUPPORTED_HORIZONS } from '@/lib/markets';
import { jsonNoStore, proxyBackendGet } from '@/lib/backend-proxy';

export async function GET() {
  const proxied = await proxyBackendGet('/api/markets');
  if (proxied.ok) {
    return jsonNoStore(proxied.data);
  }

  return jsonNoStore({
    count: MARKET_INSTRUMENTS.length,
    horizons: SUPPORTED_HORIZONS.map((h) => h.id),
    instruments: MARKET_INSTRUMENTS.map((a) => ({
      symbol: a.symbol,
      display_name: a.label,
      asset_class: a.category,
      precision: a.decimals,
      pip_size: a.pipSize,
      max_spread_pips: a.maxSpreadPips,
      tradingview_symbol: a.tvSymbol,
      trading_hours: a.sessionNote,
      unit_prefix: a.unitPrefix ?? '',
    })),
  });
}
