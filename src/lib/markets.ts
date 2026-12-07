import { MarketType } from '@/types/analysis';

export type MarketCategoryFilter = 'All' | 'Forex' | 'Metals' | 'Cryptocurrency';

export type PredictionHorizon = '5m' | '10m' | '15m';

export interface MarketInstrumentSpec {
  symbol: string;
  label: string;
  category: Exclude<MarketCategoryFilter, 'All'>;
  market: MarketType;
  tvSymbol: string;
  yahooSymbol: string;
  twelveDataSymbol: string;
  polygonSymbol: string;
  decimals: number;
  pipSize: number;
  maxSpreadPips: number;
  unitPrefix?: string;
  sessionNote: string;
}

export interface LiveMarketQuote {
  symbol: string;
  label: string;
  category: Exclude<MarketCategoryFilter, 'All'>;
  market: MarketType;
  tvSymbol: string;
  price: number | null;
  bid: number | null;
  ask: number | null;
  spread: number | null;
  spreadPips: number | null;
  previousClose: number | null;
  change: number | null;
  changePercent: number | null;
  dayHigh: number | null;
  dayLow: number | null;
  decimals: number;
  unitPrefix: string;
  source: string;
  marketState: '24/7' | 'OPEN' | 'CLOSED' | 'DEGRADED' | 'UNAVAILABLE';
  connectionStatus: 'CONNECTED' | 'STALE' | 'DISCONNECTED' | 'UNAVAILABLE';
  isStale: boolean;
  dataAgeSeconds: number | null;
  sessionNote: string;
  timestamp: string;
  signal?: 'BUY' | 'SELL' | 'HOLD';
  signalConfidence?: number;
  bestTimeframe?: PredictionHorizon;
}

/**
 * Strictly the 8 supported RYNEX AI instruments with verified provider mappings.
 */
export const MARKET_INSTRUMENTS: MarketInstrumentSpec[] = [
  {
    symbol: 'EUR/USD',
    label: 'Euro / US Dollar',
    category: 'Forex',
    market: 'Forex',
    tvSymbol: 'FX:EURUSD',
    yahooSymbol: 'EURUSD=X',
    twelveDataSymbol: 'EUR/USD',
    polygonSymbol: 'C:EURUSD',
    decimals: 5,
    pipSize: 0.0001,
    maxSpreadPips: 2.5,
    unitPrefix: '',
    sessionNote: '24/5 FX',
  },
  {
    symbol: 'GBP/USD',
    label: 'British Pound / US Dollar',
    category: 'Forex',
    market: 'Forex',
    tvSymbol: 'FX:GBPUSD',
    yahooSymbol: 'GBPUSD=X',
    twelveDataSymbol: 'GBP/USD',
    polygonSymbol: 'C:GBPUSD',
    decimals: 5,
    pipSize: 0.0001,
    maxSpreadPips: 3.0,
    unitPrefix: '',
    sessionNote: '24/5 FX',
  },
  {
    symbol: 'USD/JPY',
    label: 'US Dollar / Japanese Yen',
    category: 'Forex',
    market: 'Forex',
    tvSymbol: 'FX:USDJPY',
    yahooSymbol: 'USDJPY=X',
    twelveDataSymbol: 'USD/JPY',
    polygonSymbol: 'C:USDJPY',
    decimals: 3,
    pipSize: 0.01,
    maxSpreadPips: 2.8,
    unitPrefix: '',
    sessionNote: '24/5 FX',
  },
  {
    symbol: 'XAU/USD',
    label: 'Gold Spot / US Dollar',
    category: 'Metals',
    market: 'Gold',
    tvSymbol: 'OANDA:XAUUSD',
    yahooSymbol: 'GC=F',
    twelveDataSymbol: 'XAU/USD',
    polygonSymbol: 'C:XAUUSD',
    decimals: 2,
    pipSize: 0.1,
    maxSpreadPips: 8.0,
    unitPrefix: '$',
    sessionNote: '23/5 Metals',
  },
  {
    symbol: 'AUD/USD',
    label: 'Australian Dollar / US Dollar',
    category: 'Forex',
    market: 'Forex',
    tvSymbol: 'FX:AUDUSD',
    yahooSymbol: 'AUDUSD=X',
    twelveDataSymbol: 'AUD/USD',
    polygonSymbol: 'C:AUDUSD',
    decimals: 5,
    pipSize: 0.0001,
    maxSpreadPips: 3.0,
    unitPrefix: '',
    sessionNote: '24/5 FX',
  },
  {
    symbol: 'USD/INR',
    label: 'US Dollar / Indian Rupee',
    category: 'Forex',
    market: 'Forex',
    tvSymbol: 'FX_IDC:USDINR',
    yahooSymbol: 'USDINR=X',
    twelveDataSymbol: 'USD/INR',
    polygonSymbol: 'C:USDINR',
    decimals: 4,
    pipSize: 0.01,
    maxSpreadPips: 6.0,
    unitPrefix: '₹',
    sessionNote: '24/5 FX / IST',
  },
  {
    symbol: 'BTC/USD',
    label: 'Bitcoin / US Dollar',
    category: 'Cryptocurrency',
    market: 'Cryptocurrency',
    tvSymbol: 'COINBASE:BTCUSD',
    yahooSymbol: 'BTC-USD',
    twelveDataSymbol: 'BTC/USD',
    polygonSymbol: 'X:BTCUSD',
    decimals: 2,
    pipSize: 1.0,
    maxSpreadPips: 50.0,
    unitPrefix: '$',
    sessionNote: '24/7 Spot',
  },
  {
    symbol: 'ETH/USD',
    label: 'Ethereum / US Dollar',
    category: 'Cryptocurrency',
    market: 'Cryptocurrency',
    tvSymbol: 'COINBASE:ETHUSD',
    yahooSymbol: 'ETH-USD',
    twelveDataSymbol: 'ETH/USD',
    polygonSymbol: 'X:ETHUSD',
    decimals: 2,
    pipSize: 0.1,
    maxSpreadPips: 25.0,
    unitPrefix: '$',
    sessionNote: '24/7 Spot',
  },
];

export const SUPPORTED_HORIZONS: Array<{ id: PredictionHorizon; label: string; minutes: number }> = [
  { id: '5m', label: '5 Minutes', minutes: 5 },
  { id: '10m', label: '10 Minutes', minutes: 10 },
  { id: '15m', label: '15 Minutes', minutes: 15 },
];

export function findInstrumentSpec(symbolOrAlias: string): MarketInstrumentSpec | undefined {
  const clean = symbolOrAlias.toUpperCase().replace(/\s+/g, '').replace(/\(.*\)/g, '');
  return MARKET_INSTRUMENTS.find((item) => {
    const itemClean = item.symbol.toUpperCase();
    return (
      itemClean === clean ||
      itemClean.replace('/', '') === clean.replace('/', '') ||
      item.yahooSymbol.toUpperCase() === clean ||
      (clean.includes('GOLD') && item.symbol === 'XAU/USD') ||
      ((clean === 'RUPEE' || clean === 'INR') && item.symbol === 'USD/INR')
    );
  });
}

export function inferMarketType(instrument: string): MarketType {
  const spec = findInstrumentSpec(instrument);
  if (spec) return spec.market;
  const upper = instrument.toUpperCase();
  if (upper.includes('BTC') || upper.includes('ETH')) return 'Cryptocurrency';
  if (upper.includes('XAU') || upper.includes('GOLD')) return 'Gold';
  if (upper.includes('XAG') || upper.includes('SILVER')) return 'Silver';
  if (upper.includes('/')) return 'Forex';
  return 'Stocks';
}

export function formatMarketPrice(price: number | null, decimals = 2, prefix = ''): string {
  if (price === null || !Number.isFinite(price)) return 'DATA UNAVAILABLE';
  const formatted = price.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${prefix}${formatted}`;
}
