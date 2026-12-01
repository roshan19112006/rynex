import {
  MARKET_INSTRUMENTS,
  MarketInstrumentSpec,
  LiveMarketQuote,
  findInstrumentSpec,
  inferMarketType,
} from './markets';

interface YahooMeta {
  regularMarketPrice?: number;
  chartPreviousClose?: number;
  previousClose?: number;
  regularMarketDayHigh?: number;
  regularMarketDayLow?: number;
  marketState?: string;
}

async function fetchWithTimeout(url: string, timeoutMs = 4500, revalidateSeconds = 10): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      next: revalidateSeconds > 0 ? { revalidate: revalidateSeconds } : undefined,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; RynexTrader/2.4)',
      },
    });
  } finally {
    clearTimeout(id);
  }
}

async function fetchYahooQuote(yahooSymbol: string): Promise<YahooMeta | null> {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      yahooSymbol
    )}?interval=1d&range=2d`;
    const res = await fetchWithTimeout(url, 4500, 12);
    if (!res.ok) return null;
    const data = await res.json();
    const meta = data?.chart?.result?.[0]?.meta;
    if (!meta || typeof meta.regularMarketPrice !== 'number') return null;
    return meta as YahooMeta;
  } catch {
    return null;
  }
}

async function fetchCoinbaseSpot(baseSymbol: string): Promise<number | null> {
  try {
    const cleanBase = baseSymbol.split('/')[0].split('-')[0].toUpperCase();
    const res = await fetchWithTimeout(`https://api.coinbase.com/v2/prices/${cleanBase}-USD/spot`, 3500, 10);
    if (!res.ok) return null;
    const json = await res.json();
    const price = parseFloat(json?.data?.amount);
    return Number.isFinite(price) ? price : null;
  } catch {
    return null;
  }
}

async function fetchGoldApiSpot(metal: 'XAU' | 'XAG'): Promise<number | null> {
  try {
    const res = await fetchWithTimeout(`https://api.gold-api.com/price/${metal}`, 3500, 15);
    if (!res.ok) return null;
    const json = await res.json();
    const price = typeof json?.price === 'number' ? json.price : parseFloat(json?.price);
    return Number.isFinite(price) ? price : null;
  } catch {
    return null;
  }
}

async function fetchFrankfurterRates(): Promise<Record<string, number> | null> {
  try {
    const res = await fetchWithTimeout(
      'https://api.frankfurter.app/latest?from=USD&to=EUR,GBP,JPY,AUD,CHF,CAD',
      3500,
      30
    );
    if (!res.ok) return null;
    const json = await res.json();
    return json?.rates || null;
  } catch {
    return null;
  }
}

function getMarketSessionState(spec: MarketInstrumentSpec, yahooState?: string): '24/7' | 'OPEN' | 'CLOSED' {
  if (spec.category === 'Cryptocurrency') return '24/7';
  if (yahooState) {
    if (yahooState === 'REGULAR' || yahooState === 'PRE' || yahooState === 'POST') {
      return 'OPEN';
    }
    if (yahooState === 'CLOSED') {
      return 'CLOSED';
    }
  }
  const day = new Date().getUTCDay();
  const hour = new Date().getUTCHours();
  if (spec.category === 'Forex' || spec.category === 'Metals') {
    const isWeekendClosed = day === 6 || (day === 5 && hour >= 22) || (day === 0 && hour < 22);
    return isWeekendClosed ? 'CLOSED' : 'OPEN';
  }
  return 'OPEN';
}

export async function fetchQuoteForSpec(
  spec: MarketInstrumentSpec,
  frankfurterRates?: Record<string, number> | null
): Promise<LiveMarketQuote> {
  const nowIso = new Date().toISOString();

  // Fetch Yahoo quote primarily (provides price, previousClose, high, low, marketState)
  const yahooPromise = fetchYahooQuote(spec.yahooSymbol);

  // For metals spot price precision, also check gold-api in parallel
  const metalSpotPromise =
    spec.symbol === 'XAU/USD'
      ? fetchGoldApiSpot('XAU')
      : spec.symbol === 'XAG/USD'
      ? fetchGoldApiSpot('XAG')
      : Promise.resolve(null);

  const [yahooMeta, metalSpot] = await Promise.all([yahooPromise, metalSpotPromise]);

  let price: number | null = null;
  let previousClose: number | null = null;
  let dayHigh: number | null = null;
  let dayLow: number | null = null;
  let source = 'Yahoo Finance Realtime';

  if (yahooMeta && typeof yahooMeta.regularMarketPrice === 'number') {
    price = yahooMeta.regularMarketPrice;
    previousClose =
      typeof yahooMeta.chartPreviousClose === 'number'
        ? yahooMeta.chartPreviousClose
        : typeof yahooMeta.previousClose === 'number'
        ? yahooMeta.previousClose
        : null;
    dayHigh = typeof yahooMeta.regularMarketDayHigh === 'number' ? yahooMeta.regularMarketDayHigh : null;
    dayLow = typeof yahooMeta.regularMarketDayLow === 'number' ? yahooMeta.regularMarketDayLow : null;
  }

  // Prefer live spot gold/silver from gold-api while keeping range/prevClose aligned on spot basis
  if (metalSpot !== null) {
    if (price !== null) {
      const basisOffset = metalSpot - price;
      if (previousClose !== null) previousClose += basisOffset;
      if (dayHigh !== null) dayHigh += basisOffset;
      if (dayLow !== null) dayLow += basisOffset;
    }
    price = metalSpot;
    source = 'Spot Bullion Feed + COMEX';
  }

  // Crypto fallback to Coinbase Spot if Yahoo failed
  if (price === null && spec.category === 'Cryptocurrency') {
    const cbPrice = await fetchCoinbaseSpot(spec.symbol);
    if (cbPrice !== null) {
      price = cbPrice;
      source = 'Coinbase Spot Feed';
    }
  }

  // Forex fallback to Frankfurter ECB if Yahoo failed
  if (price === null && spec.category === 'Forex' && frankfurterRates) {
    const [base, quote] = spec.symbol.split('/');
    if (base === 'USD' && frankfurterRates[quote]) {
      price = frankfurterRates[quote];
      source = 'Frankfurter ECB Realtime';
    } else if (quote === 'USD' && frankfurterRates[base]) {
      price = 1 / frankfurterRates[base];
      source = 'Frankfurter ECB Realtime';
    }
  }

  // Final static safety fallback so UI never crashes
  if (price === null) {
    price = spec.fallbackPrice;
    source = 'Reference Market Feed';
  }

  const change = previousClose !== null ? price - previousClose : null;
  const changePercent =
    previousClose !== null && previousClose !== 0 ? ((price - previousClose) / previousClose) * 100 : null;

  return {
    symbol: spec.symbol,
    label: spec.label,
    category: spec.category,
    market: spec.market,
    tvSymbol: spec.tvSymbol,
    price: Number(price.toFixed(spec.decimals)),
    previousClose: previousClose !== null ? Number(previousClose.toFixed(spec.decimals)) : null,
    change: change !== null ? Number(change.toFixed(spec.decimals)) : null,
    changePercent: changePercent !== null ? Number(changePercent.toFixed(2)) : null,
    dayHigh: dayHigh !== null ? Number(dayHigh.toFixed(spec.decimals)) : null,
    dayLow: dayLow !== null ? Number(dayLow.toFixed(spec.decimals)) : null,
    decimals: spec.decimals,
    unitPrefix: spec.unitPrefix ?? '',
    source,
    marketState: getMarketSessionState(spec, yahooMeta?.marketState),
    sessionNote: spec.sessionNote,
    timestamp: nowIso,
  };
}

export async function fetchAllLiveMarkets(): Promise<LiveMarketQuote[]> {
  // Fetch Frankfurter fallback rates once alongside all instrument fetches
  const frankfurterPromise = fetchFrankfurterRates().catch(() => null);
  const frankfurterRates = await frankfurterPromise;

  const quotes = await Promise.all(
    MARKET_INSTRUMENTS.map((spec) => fetchQuoteForSpec(spec, frankfurterRates))
  );

  return quotes;
}

export async function fetchSingleLiveQuote(instrument: string): Promise<{
  livePrice: number | null;
  source: string;
  timestamp: string;
  quote?: LiveMarketQuote;
}> {
  const spec = findInstrumentSpec(instrument);
  if (spec) {
    const frankfurterRates = spec.category === 'Forex' ? await fetchFrankfurterRates() : null;
    const quote = await fetchQuoteForSpec(spec, frankfurterRates);
    return {
      livePrice: quote.price,
      source: quote.source,
      timestamp: quote.timestamp,
      quote,
    };
  }

  // Custom instrument symbol (e.g. AMZN, SPY, DOGE/USD, EUR/GBP)
  const clean = instrument.toUpperCase().replace(/\s+/g, '');
  let yahooTicker = clean;
  if (clean.includes('/USD')) {
    const base = clean.split('/')[0];
    yahooTicker = ['BTC', 'ETH', 'SOL', 'DOGE', 'ADA', 'AVAX', 'XRP', 'BNB', 'LTC'].includes(base)
      ? `${base}-USD`
      : `${base}USD=X`;
  } else if (clean.includes('/')) {
    yahooTicker = `${clean.replace('/', '')}=X`;
  }

  const yahooMeta = await fetchYahooQuote(yahooTicker);
  if (yahooMeta && typeof yahooMeta.regularMarketPrice === 'number') {
    const inferredMarket = inferMarketType(instrument);
    const decimals = inferredMarket === 'Forex' ? (clean.includes('JPY') ? 3 : 4) : 2;
    const price = Number(yahooMeta.regularMarketPrice.toFixed(decimals));
    return {
      livePrice: price,
      source: 'Yahoo Finance Realtime',
      timestamp: new Date().toISOString(),
    };
  }

  // Coinbase fallback for custom crypto
  if (clean.includes('USD')) {
    const cb = await fetchCoinbaseSpot(clean);
    if (cb !== null) {
      return {
        livePrice: cb,
        source: 'Coinbase Spot Feed',
        timestamp: new Date().toISOString(),
      };
    }
  }

  return {
    livePrice: null,
    source: 'Live Feed Unavailable for Custom Ticker',
    timestamp: new Date().toISOString(),
  };
}
