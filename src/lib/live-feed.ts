import {
  MARKET_INSTRUMENTS,
  MarketInstrumentSpec,
  LiveMarketQuote,
  findInstrumentSpec,
  inferMarketType,
} from './markets';
import {
  OhlcBar,
  getCandleWindow,
  getTimeframeSpec,
  inferMacroTrendFromBars,
  buildLockedPredictionFromBars,
  extractBarsFromYahooChart,
} from './technical-engine';

interface YahooMeta {
  regularMarketPrice?: number;
  chartPreviousClose?: number;
  previousClose?: number;
  regularMarketDayHigh?: number;
  regularMarketDayLow?: number;
  marketState?: string;
}

async function fetchWithTimeout(url: string, timeoutMs = 4500, revalidateSeconds = 0): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      cache: revalidateSeconds > 0 ? undefined : 'no-store',
      next: revalidateSeconds > 0 ? { revalidate: revalidateSeconds } : undefined,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; RynexTrader/2.5)',
      },
    });
  } finally {
    clearTimeout(id);
  }
}

async function fetchYahooChartWithBars(
  yahooSymbol: string,
  interval = '1d',
  range = '2y'
): Promise<{
  meta: YahooMeta;
  bars: OhlcBar[];
} | null> {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      yahooSymbol
    )}?interval=${interval}&range=${range}`;
    const res = await fetchWithTimeout(url, 5500, 0);
    if (!res.ok) return null;
    const data = await res.json();
    const chartResult = data?.chart?.result?.[0];
    const meta = chartResult?.meta;
    if (!meta || typeof meta.regularMarketPrice !== 'number') return null;
    const { bars } = extractBarsFromYahooChart(chartResult, false);
    return { meta: meta as YahooMeta, bars };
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

function deriveSessionPrevClose(bars: OhlcBar[], isCrypto: boolean, metaPrev?: number): number | null {
  if (bars.length === 0) return typeof metaPrev === 'number' ? metaPrev : null;
  const lastBar = bars[bars.length - 1];
  if (isCrypto) {
    // Compare against 24 hours ago for 24/7 crypto assets
    const targetSec = lastBar.time - 86400;
    let closest = bars[0];
    let bestDiff = Infinity;
    for (const b of bars) {
      const diff = Math.abs(b.time - targetSec);
      if (diff < bestDiff) {
        bestDiff = diff;
        closest = b;
      }
    }
    return closest.close;
  }
  // For FX/Metals/Equities, find last close from an earlier UTC day
  const latestDay = new Date(lastBar.time * 1000).toISOString().slice(0, 10);
  for (let i = bars.length - 1; i >= 0; i--) {
    const dayStr = new Date(bars[i].time * 1000).toISOString().slice(0, 10);
    if (dayStr < latestDay) {
      return bars[i].close;
    }
  }
  return typeof metaPrev === 'number' ? metaPrev : null;
}

export async function fetchQuoteForSpec(
  spec: MarketInstrumentSpec,
  frankfurterRates?: Record<string, number> | null,
  horizon = '1D'
): Promise<LiveMarketQuote> {
  const nowIso = new Date().toISOString();
  const tfSpec = getTimeframeSpec(horizon);

  const yahooPromise = fetchYahooChartWithBars(
    spec.yahooSymbol,
    tfSpec.yahooInterval,
    tfSpec.yahooRange
  );
  const metalSpotPromise =
    spec.symbol === 'XAU/USD'
      ? fetchGoldApiSpot('XAU')
      : spec.symbol === 'XAG/USD'
      ? fetchGoldApiSpot('XAG')
      : Promise.resolve(null);
  const cryptoSpotPromise =
    spec.category === 'Cryptocurrency' ? fetchCoinbaseSpot(spec.symbol) : Promise.resolve(null);

  const [yahooResult, metalSpot, cryptoSpot] = await Promise.all([
    yahooPromise,
    metalSpotPromise,
    cryptoSpotPromise,
  ]);
  const yahooMeta = yahooResult?.meta;
  let bars = yahooResult?.bars || [];

  let price: number | null = null;
  let previousClose: number | null = null;
  let dayHigh: number | null = null;
  let dayLow: number | null = null;
  let source = 'Yahoo Finance Realtime';

  if (yahooMeta && typeof yahooMeta.regularMarketPrice === 'number') {
    price = yahooMeta.regularMarketPrice;
    previousClose = deriveSessionPrevClose(
      bars,
      spec.category === 'Cryptocurrency' && (tfSpec.id === '1h' || tfSpec.id === '1D'),
      yahooMeta.previousClose
    );
    dayHigh = typeof yahooMeta.regularMarketDayHigh === 'number' ? yahooMeta.regularMarketDayHigh : null;
    dayLow = typeof yahooMeta.regularMarketDayLow === 'number' ? yahooMeta.regularMarketDayLow : null;
  }

  // Prefer unified live crypto spot across all horizons so 1D / 1W / 1h never show conflicting spot prices
  if (cryptoSpot !== null) {
    price = cryptoSpot;
    source = 'Coinbase Live Spot + Yahoo OHLC';
  }

  // Prefer live spot gold/silver while keeping range, prevClose & bars aligned on Spot basis
  if (metalSpot !== null) {
    if (price !== null) {
      const basisOffset = metalSpot - price;
      if (previousClose !== null) previousClose += basisOffset;
      if (dayHigh !== null) dayHigh += basisOffset;
      if (dayLow !== null) dayLow += basisOffset;
      if (Math.abs(basisOffset / metalSpot) < 0.05) {
        bars = bars.map((b) => ({
          ...b,
          open: b.open + basisOffset,
          high: b.high + basisOffset,
          low: b.low + basisOffset,
          close: b.close + basisOffset,
        }));
      }
    }
    price = metalSpot;
    source = 'Spot Bullion Feed + COMEX';
  }

  if (price === null && spec.category === 'Cryptocurrency') {
    const cbPrice = await fetchCoinbaseSpot(spec.symbol);
    if (cbPrice !== null) {
      price = cbPrice;
      source = 'Coinbase Spot Feed';
    }
  }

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

  if (price === null) {
    price = spec.fallbackPrice;
    source = 'Reference Market Feed';
  }

  // Ensure dayHigh / dayLow bound current price if populated
  if (dayHigh !== null && price > dayHigh) dayHigh = price;
  if (dayLow !== null && price < dayLow) dayLow = price;

  const change = previousClose !== null ? price - previousClose : null;
  const changePercent =
    previousClose !== null && previousClose !== 0 ? ((price - previousClose) / previousClose) * 100 : null;

  // Compute honest candle-locked prediction (BUY / SELL / HOLD) for selected horizon (default 1D)
  const windowHorizon = getCandleWindow(spec.symbol, tfSpec.id);
  const macroAnchor = inferMacroTrendFromBars(bars);
  const quantSignal = buildLockedPredictionFromBars(
    spec,
    windowHorizon,
    bars,
    price,
    source,
    macroAnchor
  );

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
    signal: quantSignal.recommendation,
    signalConfidence: quantSignal.confidenceScore,
    tp1ProfitPercent: quantSignal.rewardPercent ?? undefined,
    bestTimeframe: (tfSpec.id === '1W' || tfSpec.id === '1M' || tfSpec.id === '1D' || tfSpec.id === '1h') ? tfSpec.id : '1D',
  };
}

export async function fetchAllLiveMarkets(horizon = '1D'): Promise<LiveMarketQuote[]> {
  const frankfurterRates = await fetchFrankfurterRates().catch(() => null);
  return Promise.all(
    MARKET_INSTRUMENTS.map((spec) => fetchQuoteForSpec(spec, frankfurterRates, horizon))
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
    const frankfurterRates = spec.category === 'Forex' ? await fetchFrankfurterRates() : null;
    const quote = await fetchQuoteForSpec(spec, frankfurterRates);
    return {
      livePrice: quote.price,
      source: quote.source,
      timestamp: quote.timestamp,
      quote,
    };
  }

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

  const yahooData = await fetchYahooChartWithBars(yahooTicker);
  if (yahooData?.meta && typeof yahooData.meta.regularMarketPrice === 'number') {
    const inferredMarket = inferMarketType(instrument);
    const decimals = inferredMarket === 'Forex' ? (clean.includes('JPY') ? 3 : 4) : 2;
    const price = Number(yahooData.meta.regularMarketPrice.toFixed(decimals));
    return {
      livePrice: price,
      source: 'Yahoo Finance Realtime',
      timestamp: new Date().toISOString(),
    };
  }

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
