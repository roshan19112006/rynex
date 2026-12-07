import { MarketType } from '@/types/analysis';

export type MarketCategoryFilter = 'All' | 'Forex' | 'Metals' | 'Cryptocurrency' | 'Stocks';

export interface MarketInstrumentSpec {
  symbol: string;
  label: string;
  category: Exclude<MarketCategoryFilter, 'All'>;
  market: MarketType;
  tvSymbol: string;
  yahooSymbol: string;
  decimals: number;
  unitPrefix?: string;
  fallbackPrice: number;
  sessionNote: string;
}

export interface LiveMarketQuote {
  symbol: string;
  label: string;
  category: Exclude<MarketCategoryFilter, 'All'>;
  market: MarketType;
  tvSymbol: string;
  price: number;
  previousClose: number | null;
  change: number | null;
  changePercent: number | null;
  dayHigh: number | null;
  dayLow: number | null;
  decimals: number;
  unitPrefix: string;
  source: string;
  marketState: '24/7' | 'OPEN' | 'CLOSED';
  sessionNote: string;
  timestamp: string;
  signal?: 'BUY' | 'SELL' | 'HOLD';
  signalConfidence?: number;
  tp1ProfitPercent?: number;
  bestTimeframe?: '15m' | '1h' | '1D' | '1W' | '1M';
}

export const MARKET_INSTRUMENTS: MarketInstrumentSpec[] = [
  // Cryptocurrency
  {
    symbol: 'BTC/USD',
    label: 'Bitcoin / US Dollar',
    category: 'Cryptocurrency',
    market: 'Cryptocurrency',
    tvSymbol: 'COINBASE:BTCUSD',
    yahooSymbol: 'BTC-USD',
    decimals: 2,
    unitPrefix: '$',
    fallbackPrice: 60440.0,
    sessionNote: '24/7 Spot',
  },
  {
    symbol: 'ETH/USD',
    label: 'Ethereum / US Dollar',
    category: 'Cryptocurrency',
    market: 'Cryptocurrency',
    tvSymbol: 'COINBASE:ETHUSD',
    yahooSymbol: 'ETH-USD',
    decimals: 2,
    unitPrefix: '$',
    fallbackPrice: 1680.0,
    sessionNote: '24/7 Spot',
  },
  {
    symbol: 'SOL/USD',
    label: 'Solana / US Dollar',
    category: 'Cryptocurrency',
    market: 'Cryptocurrency',
    tvSymbol: 'COINBASE:SOLUSD',
    yahooSymbol: 'SOL-USD',
    decimals: 2,
    unitPrefix: '$',
    fallbackPrice: 73.0,
    sessionNote: '24/7 Spot',
  },
  {
    symbol: 'BNB/USD',
    label: 'BNB / US Dollar',
    category: 'Cryptocurrency',
    market: 'Cryptocurrency',
    tvSymbol: 'BINANCE:BNBUSDT',
    yahooSymbol: 'BNB-USD',
    decimals: 2,
    unitPrefix: '$',
    fallbackPrice: 540.0,
    sessionNote: '24/7 Spot',
  },
  {
    symbol: 'XRP/USD',
    label: 'Ripple / US Dollar',
    category: 'Cryptocurrency',
    market: 'Cryptocurrency',
    tvSymbol: 'COINBASE:XRPUSD',
    yahooSymbol: 'XRP-USD',
    decimals: 4,
    unitPrefix: '$',
    fallbackPrice: 0.95,
    sessionNote: '24/7 Spot',
  },

  // Forex Majors
  {
    symbol: 'EUR/USD',
    label: 'Euro / US Dollar',
    category: 'Forex',
    market: 'Forex',
    tvSymbol: 'FX:EURUSD',
    yahooSymbol: 'EURUSD=X',
    decimals: 4,
    unitPrefix: '',
    fallbackPrice: 1.0867,
    sessionNote: '24/5 FX',
  },
  {
    symbol: 'GBP/USD',
    label: 'British Pound / US Dollar',
    category: 'Forex',
    market: 'Forex',
    tvSymbol: 'FX:GBPUSD',
    yahooSymbol: 'GBPUSD=X',
    decimals: 4,
    unitPrefix: '',
    fallbackPrice: 1.302,
    sessionNote: '24/5 FX',
  },
  {
    symbol: 'USD/JPY',
    label: 'US Dollar / Japanese Yen',
    category: 'Forex',
    market: 'Forex',
    tvSymbol: 'FX:USDJPY',
    yahooSymbol: 'USDJPY=X',
    decimals: 3,
    unitPrefix: '',
    fallbackPrice: 160.68,
    sessionNote: '24/5 FX',
  },
  {
    symbol: 'AUD/USD',
    label: 'Australian Dollar / US Dollar',
    category: 'Forex',
    market: 'Forex',
    tvSymbol: 'FX:AUDUSD',
    yahooSymbol: 'AUDUSD=X',
    decimals: 4,
    unitPrefix: '',
    fallbackPrice: 0.6634,
    sessionNote: '24/5 FX',
  },
  {
    symbol: 'USD/CHF',
    label: 'US Dollar / Swiss Franc',
    category: 'Forex',
    market: 'Forex',
    tvSymbol: 'FX:USDCHF',
    yahooSymbol: 'USDCHF=X',
    decimals: 4,
    unitPrefix: '',
    fallbackPrice: 0.8428,
    sessionNote: '24/5 FX',
  },
  {
    symbol: 'USD/CAD',
    label: 'US Dollar / Canadian Dollar',
    category: 'Forex',
    market: 'Forex',
    tvSymbol: 'FX:USDCAD',
    yahooSymbol: 'USDCAD=X',
    decimals: 4,
    unitPrefix: '',
    fallbackPrice: 1.4257,
    sessionNote: '24/5 FX',
  },
  {
    symbol: 'EUR/JPY',
    label: 'Euro / Japanese Yen',
    category: 'Forex',
    market: 'Forex',
    tvSymbol: 'FX:EURJPY',
    yahooSymbol: 'EURJPY=X',
    decimals: 3,
    unitPrefix: '',
    fallbackPrice: 174.25,
    sessionNote: '24/5 FX',
  },
  {
    symbol: 'GBP/JPY',
    label: 'British Pound / Japanese Yen',
    category: 'Forex',
    market: 'Forex',
    tvSymbol: 'FX:GBPJPY',
    yahooSymbol: 'GBPJPY=X',
    decimals: 3,
    unitPrefix: '',
    fallbackPrice: 208.88,
    sessionNote: '24/5 FX',
  },

  // Gold, Silver & Oil (Commodities / Metals)
  {
    symbol: 'XAU/USD',
    label: 'Gold Spot / US Dollar',
    category: 'Metals',
    market: 'Gold',
    tvSymbol: 'OANDA:XAUUSD',
    yahooSymbol: 'GC=F',
    decimals: 2,
    unitPrefix: '$',
    fallbackPrice: 3600.0,
    sessionNote: 'Spot Bullion',
  },
  {
    symbol: 'XAG/USD',
    label: 'Silver Spot / US Dollar',
    category: 'Metals',
    market: 'Silver',
    tvSymbol: 'OANDA:XAGUSD',
    yahooSymbol: 'SI=F',
    decimals: 2,
    unitPrefix: '$',
    fallbackPrice: 43.32,
    sessionNote: 'Spot Bullion',
  },
  {
    symbol: 'USOIL',
    label: 'WTI Crude Oil (USOIL)',
    category: 'Metals',
    market: 'Gold',
    tvSymbol: 'TVC:USOIL',
    yahooSymbol: 'CL=F',
    decimals: 2,
    unitPrefix: '$',
    fallbackPrice: 84.69,
    sessionNote: 'WTI Energy',
  },

  // Stocks & Indices
  {
    symbol: 'NVDA',
    label: 'NVIDIA Corporation',
    category: 'Stocks',
    market: 'Stocks',
    tvSymbol: 'NASDAQ:NVDA',
    yahooSymbol: 'NVDA',
    decimals: 2,
    unitPrefix: '$',
    fallbackPrice: 156.53,
    sessionNote: 'NASDAQ',
  },
  {
    symbol: 'AAPL',
    label: 'Apple Inc.',
    category: 'Stocks',
    market: 'Stocks',
    tvSymbol: 'NASDAQ:AAPL',
    yahooSymbol: 'AAPL',
    decimals: 2,
    unitPrefix: '$',
    fallbackPrice: 349.92,
    sessionNote: 'NASDAQ',
  },
  {
    symbol: 'TSLA',
    label: 'Tesla Inc.',
    category: 'Stocks',
    market: 'Stocks',
    tvSymbol: 'NASDAQ:TSLA',
    yahooSymbol: 'TSLA',
    decimals: 2,
    unitPrefix: '$',
    fallbackPrice: 422.95,
    sessionNote: 'NASDAQ',
  },
  {
    symbol: 'MSFT',
    label: 'Microsoft Corp.',
    category: 'Stocks',
    market: 'Stocks',
    tvSymbol: 'NASDAQ:MSFT',
    yahooSymbol: 'MSFT',
    decimals: 2,
    unitPrefix: '$',
    fallbackPrice: 428.0,
    sessionNote: 'NASDAQ',
  },
  {
    symbol: 'SPX500',
    label: 'S&P 500 Index (US500)',
    category: 'Stocks',
    market: 'Stocks',
    tvSymbol: 'SP:SPX',
    yahooSymbol: '^GSPC',
    decimals: 2,
    unitPrefix: '',
    fallbackPrice: 7396.71,
    sessionNote: 'US Index',
  },
  {
    symbol: 'NAS100',
    label: 'NASDAQ 100 Index (US100)',
    category: 'Stocks',
    market: 'Stocks',
    tvSymbol: 'NASDAQ:NDX',
    yahooSymbol: '^NDX',
    decimals: 2,
    unitPrefix: '',
    fallbackPrice: 26895.0,
    sessionNote: 'US100 Index',
  },
  {
    symbol: 'US30',
    label: 'Dow Jones 30 Index (DJ30)',
    category: 'Stocks',
    market: 'Stocks',
    tvSymbol: 'DJ:DJI',
    yahooSymbol: '^DJI',
    decimals: 2,
    unitPrefix: '',
    fallbackPrice: 50760.0,
    sessionNote: 'US30 Index',
  },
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
      (clean.includes('SILVER') && item.symbol === 'XAG/USD') ||
      ((clean === 'WTI' || clean === 'OIL' || clean === 'USOIL') && item.symbol === 'USOIL') ||
      ((clean === 'DJ30' || clean === 'US30' || clean === 'DOW') && item.symbol === 'US30') ||
      ((clean === 'US100' || clean === 'NDX' || clean === 'NAS100') && item.symbol === 'NAS100') ||
      ((clean === 'US500' || clean === 'SP500' || clean === 'SPX500') && item.symbol === 'SPX500')
    );
  });
}

export function inferMarketType(instrument: string): MarketType {
  const spec = findInstrumentSpec(instrument);
  if (spec) return spec.market;
  const upper = instrument.toUpperCase();
  if (upper.includes('BTC') || upper.includes('ETH') || upper.includes('SOL') || upper.includes('XRP') || upper.includes('BNB')) {
    return 'Cryptocurrency';
  }
  if (upper.includes('XAU') || upper.includes('GOLD')) return 'Gold';
  if (upper.includes('XAG') || upper.includes('SILVER')) return 'Silver';
  if (upper.includes('/')) return 'Forex';
  return 'Stocks';
}

export function formatMarketPrice(price: number, decimals = 2, prefix = ''): string {
  const formatted = price.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${prefix}${formatted}`;
}
