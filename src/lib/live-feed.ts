import { MARKET_INSTRUMENTS, MarketInstrumentSpec, LiveMarketQuote, findInstrumentSpec, inferMarketType } from './markets';

/**
 * Live Feed Adapter for Next.js API fallback when FastAPI backend URL is not yet wired.
 * Uses only configured server-side provider credentials (Twelve Data / Polygon) or Supabase market_quotes.
 * NEVER fabricates prices or returns fallbackPrice when live data is unavailable.
 */

function unavailableQuote(spec: MarketInstrumentSpec, reason: string): LiveMarketQuote {
  return {
    symbol: spec.symbol,
    label: spec.label,
    category: spec.category,
    market: spec.market,
    tvSymbol: spec.tvSymbol,
    price: null,
    bid: null,
    ask: null,
    spread: null,
    spreadPips: null,
    previousClose: null,
    change: null,
    changePercent: null,
    dayHigh: null,
    dayLow: null,
    decimals: spec.decimals,
    unitPrefix: spec.unitPrefix ?? '',
    source: `DATA UNAVAILABLE (${reason})`,
    marketState: 'UNAVAILABLE',
    connectionStatus: 'UNAVAILABLE',
    isStale: true,
    dataAgeSeconds: null,
    sessionNote: spec.sessionNote,
    timestamp: new Date().toISOString(),
  };
}

async function fetchTwelveDataQuote(spec: MarketInstrumentSpec, apiKey: string): Promise<LiveMarketQuote> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), 5000);
  try {
    const url = `https://api.twelvedata.com/quote?symbol=${encodeURIComponent(spec.twelveDataSymbol)}&apikey=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, { cache: 'no-store', signal: controller.signal });
    if (!res.ok) return unavailableQuote(spec, `TwelveData HTTP ${res.status}`);
    const q = await res.json();
    if (q?.status === 'error' || !q?.close) {
      return unavailableQuote(spec, q?.message || 'TwelveData quote unavailable');
    }
    const price = Number(parseFloat(q.close).toFixed(spec.decimals));
    const prev = q.previous_close ? Number(parseFloat(q.previous_close).toFixed(spec.decimals)) : null;
    const change = prev !== null ? Number((price - prev).toFixed(spec.decimals)) : null;
    const changePct = prev !== null && prev > 0 ? Number((((price - prev) / prev) * 100).toFixed(2)) : null;
    const quoteTs = q.timestamp ? new Date(Number(q.timestamp) * 1000) : new Date();
    const ageSec = Math.max(0, Math.round((Date.now() - quoteTs.getTime()) / 1000));
    const isStale = ageSec > 120;

    return {
      symbol: spec.symbol,
      label: spec.label,
      category: spec.category,
      market: spec.market,
      tvSymbol: spec.tvSymbol,
      price,
      bid: price,
      ask: price,
      spread: null,
      spreadPips: null,
      previousClose: prev,
      change,
      changePercent: changePct,
      dayHigh: q.high ? Number(parseFloat(q.high).toFixed(spec.decimals)) : null,
      dayLow: q.low ? Number(parseFloat(q.low).toFixed(spec.decimals)) : null,
      decimals: spec.decimals,
      unitPrefix: spec.unitPrefix ?? '',
      source: 'twelvedata',
      marketState: isStale ? 'DEGRADED' : spec.category === 'Cryptocurrency' ? '24/7' : 'OPEN',
      connectionStatus: isStale ? 'STALE' : 'CONNECTED',
      isStale,
      dataAgeSeconds: ageSec,
      sessionNote: spec.sessionNote,
      timestamp: quoteTs.toISOString(),
    };
  } catch {
    return unavailableQuote(spec, 'TwelveData connection timeout');
  } finally {
    clearTimeout(id);
  }
}

export async function fetchQuoteForSpec(
  spec: MarketInstrumentSpec,
  _frankfurterRates?: Record<string, number> | null,
  _horizon = '5m'
): Promise<LiveMarketQuote> {
  const provider = (process.env.MARKET_DATA_PROVIDER || 'twelvedata').toLowerCase();
  const tdKey = (process.env.TWELVEDATA_API_KEY || '').trim();
  if (provider === 'twelvedata' && tdKey) {
    return fetchTwelveDataQuote(spec, tdKey);
  }
  return unavailableQuote(spec, 'Missing backend service or provider API credentials');
}

export async function fetchAllLiveMarkets(horizon = '5m'): Promise<LiveMarketQuote[]> {
  return Promise.all(MARKET_INSTRUMENTS.map((spec) => fetchQuoteForSpec(spec, null, horizon)));
}

export async function fetchSingleLiveQuote(instrument: string): Promise<{
  livePrice: number | null;
  source: string;
  timestamp: string;
  quote?: LiveMarketQuote;
}> {
  const spec = findInstrumentSpec(instrument);
  if (spec) {
    const quote = await fetchQuoteForSpec(spec);
    return {
      livePrice: quote.price,
      source: quote.source,
      timestamp: quote.timestamp,
      quote,
    };
  }

  return {
    livePrice: null,
    source: `DATA UNAVAILABLE (Unsupported instrument: ${inferMarketType(instrument)} / ${instrument})`,
    timestamp: new Date().toISOString(),
  };
}
