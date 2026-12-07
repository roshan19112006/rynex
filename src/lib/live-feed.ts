import {
  MARKET_INSTRUMENTS,
  MarketInstrumentSpec,
  LiveMarketQuote,
  findInstrumentSpec,
  inferMarketType,
} from './markets';

/**
 * Live Market Data Feed Adapter (Server-side)
 * Priority:
 *  1) Twelve Data API (when TWELVEDATA_API_KEY is configured in environment variables)
 *  2) Real public feeds (Coinbase Spot, Gold-API Spot, Yahoo Finance 1m, Frankfurter ECB)
 * NEVER invents fake prices or returns hardcoded fallbackPrice when upstream feeds fail.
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

async function fetchWithTimeout(url: string, timeoutMs = 4500): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; RynexTrader/3.1)',
      },
    });
  } finally {
    clearTimeout(id);
  }
}

async function fetchTwelveDataQuote(
  spec: MarketInstrumentSpec,
  apiKey: string
): Promise<LiveMarketQuote> {
  try {
    const url = `https://api.twelvedata.com/quote?symbol=${encodeURIComponent(
      spec.twelveDataSymbol
    )}&apikey=${encodeURIComponent(apiKey)}`;
    const res = await fetchWithTimeout(url, 5000);
    if (!res.ok) return unavailableQuote(spec, `TwelveData HTTP ${res.status}`);
    const q = await res.json();
    if (q?.status === 'error' || !q?.close) {
      return unavailableQuote(spec, q?.message || 'TwelveData quote unavailable');
    }
    const price = Number(parseFloat(q.close).toFixed(spec.decimals));
    const prev = q.previous_close
      ? Number(parseFloat(q.previous_close).toFixed(spec.decimals))
      : null;
    const change = prev !== null ? Number((price - prev).toFixed(spec.decimals)) : null;
    const changePct =
      prev !== null && prev > 0 ? Number((((price - prev) / prev) * 100).toFixed(2)) : null;
    const quoteTs = q.timestamp ? new Date(Number(q.timestamp) * 1000) : new Date();
    const ageSec = Math.max(0, Math.round((Date.now() - quoteTs.getTime()) / 1000));
    const isStale = ageSec > 180;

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
    return unavailableQuote(spec, 'TwelveData timeout');
  }
}

async function fetchCoinbaseSpot(symbol: string): Promise<number | null> {
  try {
    const base = symbol.split('/')[0].toUpperCase();
    const res = await fetchWithTimeout(`https://api.coinbase.com/v2/prices/${base}-USD/spot`, 3500);
    if (!res.ok) return null;
    const json = await res.json();
    const val = parseFloat(json?.data?.amount);
    return Number.isFinite(val) ? val : null;
  } catch {
    return null;
  }
}

async function fetchGoldApiSpot(): Promise<number | null> {
  try {
    const res = await fetchWithTimeout('https://api.gold-api.com/price/XAU', 3500);
    if (!res.ok) return null;
    const json = await res.json();
    const val = typeof json?.price === 'number' ? json.price : parseFloat(json?.price);
    return Number.isFinite(val) ? val : null;
  } catch {
    return null;
  }
}

async function fetchFrankfurterRates(): Promise<Record<string, number> | null> {
  try {
    const res = await fetchWithTimeout(
      'https://api.frankfurter.app/latest?from=USD&to=EUR,GBP,JPY,AUD,INR',
      3500
    );
    if (!res.ok) return null;
    const json = await res.json();
    return json?.rates || null;
  } catch {
    return null;
  }
}

interface YahooQuoteMeta {
  regularMarketPrice?: number;
  previousClose?: number;
  chartPreviousClose?: number;
  regularMarketDayHigh?: number;
  regularMarketDayLow?: number;
  regularMarketTime?: number;
  marketState?: string;
}

async function fetchYahooQuoteMeta(yahooSymbol: string): Promise<YahooQuoteMeta | null> {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      yahooSymbol
    )}?interval=1m&range=1d`;
    const res = await fetchWithTimeout(url, 4500);
    if (!res.ok) return null;
    const json = await res.json();
    const meta = json?.chart?.result?.[0]?.meta;
    return meta || null;
  } catch {
    return null;
  }
}

function getSessionState(
  spec: MarketInstrumentSpec,
  yahooState?: string
): '24/7' | 'OPEN' | 'CLOSED' {
  if (spec.category === 'Cryptocurrency') return '24/7';
  if (yahooState === 'REGULAR' || yahooState === 'PRE' || yahooState === 'POST') return 'OPEN';
  if (yahooState === 'CLOSED') return 'CLOSED';
  const day = new Date().getUTCDay();
  const hr = new Date().getUTCHours();
  const isWeekendClosed = day === 6 || (day === 5 && hr >= 22) || (day === 0 && hr < 22);
  return isWeekendClosed ? 'CLOSED' : 'OPEN';
}

export async function fetchQuoteForSpec(
  spec: MarketInstrumentSpec,
  frankfurterRates?: Record<string, number> | null
): Promise<LiveMarketQuote> {
  const provider = (process.env.MARKET_DATA_PROVIDER || 'twelvedata').toLowerCase();
  const tdKey = (process.env.TWELVEDATA_API_KEY || '').trim();
  if (provider === 'twelvedata' && tdKey) {
    return fetchTwelveDataQuote(spec, tdKey);
  }

  // Public real-time market feeds (no fabricated fallback prices)
  const [yahooMeta, cryptoSpot, goldSpot] = await Promise.all([
    fetchYahooQuoteMeta(spec.yahooSymbol),
    spec.category === 'Cryptocurrency' ? fetchCoinbaseSpot(spec.symbol) : Promise.resolve(null),
    spec.symbol === 'XAU/USD' ? fetchGoldApiSpot() : Promise.resolve(null),
  ]);

  let price: number | null = null;
  let source = '';
  const prevCloseRaw =
    typeof yahooMeta?.chartPreviousClose === 'number'
      ? yahooMeta.chartPreviousClose
      : typeof yahooMeta?.previousClose === 'number'
      ? yahooMeta.previousClose
      : null;

  if (cryptoSpot !== null) {
    price = cryptoSpot;
    source = 'Coinbase Spot + 1m Feed';
  } else if (goldSpot !== null) {
    price = goldSpot;
    source = 'Spot Bullion + COMEX 1m';
  } else if (typeof yahooMeta?.regularMarketPrice === 'number') {
    price = yahooMeta.regularMarketPrice;
    source = 'Yahoo Finance 1m Live';
  } else if (spec.category === 'Forex' && frankfurterRates) {
    const [base, quote] = spec.symbol.split('/');
    if (base === 'USD' && frankfurterRates[quote]) {
      price = frankfurterRates[quote];
      source = 'Frankfurter ECB Feed';
    } else if (quote === 'USD' && frankfurterRates[base]) {
      price = 1 / frankfurterRates[base];
      source = 'Frankfurter ECB Feed';
    }
  }

  if (price === null || !Number.isFinite(price)) {
    return unavailableQuote(spec, 'Upstream market feeds temporarily unreachable');
  }

  const roundedPrice = Number(price.toFixed(spec.decimals));
  const roundedPrev =
    prevCloseRaw !== null ? Number(prevCloseRaw.toFixed(spec.decimals)) : null;
  const change =
    roundedPrev !== null ? Number((roundedPrice - roundedPrev).toFixed(spec.decimals)) : null;
  const changePct =
    roundedPrev !== null && roundedPrev > 0
      ? Number((((roundedPrice - roundedPrev) / roundedPrev) * 100).toFixed(2))
      : null;

  // For real-time spot overrides (Coinbase/Gold-API), timestamp is current poll; for Yahoo use regularMarketTime when fresh
  const quoteTs =
    cryptoSpot !== null || goldSpot !== null
      ? new Date()
      : yahooMeta?.regularMarketTime
      ? new Date(yahooMeta.regularMarketTime * 1000)
      : new Date();
  const ageSec = Math.max(0, Math.round((Date.now() - quoteTs.getTime()) / 1000));
  const sessionState = getSessionState(spec, yahooMeta?.marketState);
  // Weekend FX/Metals close cleanly at Friday market close without treating weekend close as broken link,
  // while weekday delays > 5 minutes mark STALE
  const isStale = sessionState !== 'CLOSED' && ageSec > 300;

  return {
    symbol: spec.symbol,
    label: spec.label,
    category: spec.category,
    market: spec.market,
    tvSymbol: spec.tvSymbol,
    price: roundedPrice,
    bid: roundedPrice,
    ask: roundedPrice,
    spread: null,
    spreadPips: null,
    previousClose: roundedPrev,
    change,
    changePercent: changePct,
    dayHigh:
      typeof yahooMeta?.regularMarketDayHigh === 'number'
        ? Number(yahooMeta.regularMarketDayHigh.toFixed(spec.decimals))
        : null,
    dayLow:
      typeof yahooMeta?.regularMarketDayLow === 'number'
        ? Number(yahooMeta.regularMarketDayLow.toFixed(spec.decimals))
        : null,
    decimals: spec.decimals,
    unitPrefix: spec.unitPrefix ?? '',
    source,
    marketState: isStale ? 'DEGRADED' : sessionState,
    connectionStatus: isStale ? 'STALE' : 'CONNECTED',
    isStale,
    dataAgeSeconds: ageSec,
    sessionNote: spec.sessionNote,
    timestamp: quoteTs.toISOString(),
  };
}

export async function fetchAllLiveMarkets(_horizon = '5m'): Promise<LiveMarketQuote[]> {
  const tdKey = (process.env.TWELVEDATA_API_KEY || '').trim();
  const frankfurterRates = tdKey ? null : await fetchFrankfurterRates().catch(() => null);
  return Promise.all(
    MARKET_INSTRUMENTS.map((spec) => fetchQuoteForSpec(spec, frankfurterRates))
  );
}

export async function fetchSingleLiveQuote(instrument: string): Promise<{
  livePrice: number | null;
  source: string;
  timestamp: string;
  quote?: LiveMarketQuote;
}> {
  const spec = findInstrumentSpec(instrument);
  if (spec) {
    const tdKey = (process.env.TWELVEDATA_API_KEY || '').trim();
    const frankfurterRates =
      !tdKey && spec.category === 'Forex' ? await fetchFrankfurterRates().catch(() => null) : null;
    const quote = await fetchQuoteForSpec(spec, frankfurterRates);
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
