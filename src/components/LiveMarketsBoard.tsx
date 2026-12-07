'use client';

import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  ArrowDownRight,
  CandlestickChart,
  Eye,
  Globe,
  RefreshCw,
  Search,
  Coins,
  Gem,
  DollarSign,
  Award,
  AlertTriangle,
  WifiOff,
} from 'lucide-react';
import {
  LiveMarketQuote,
  MarketCategoryFilter,
  PredictionHorizon,
  SUPPORTED_HORIZONS,
  formatMarketPrice,
} from '@/lib/markets';

interface LiveMarketsBoardProps {
  quotes: LiveMarketQuote[];
  isLoading: boolean;
  lastUpdated: string | null;
  errorMsg?: string | null;
  horizon: PredictionHorizon;
  onChangeHorizon: (h: PredictionHorizon) => void;
  onRefresh: () => void;
  onOpenTerminal: (symbol: string, timeframe?: string) => void;
  onAnalyzeInstrument: (symbol: string) => void;
}

const CATEGORY_TABS: Array<{
  id: MarketCategoryFilter;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: 'All', label: 'All Supported (8)', icon: <Globe className="w-3.5 h-3.5" /> },
  { id: 'Forex', label: 'Forex (5)', icon: <DollarSign className="w-3.5 h-3.5" /> },
  { id: 'Metals', label: 'Gold (1)', icon: <Gem className="w-3.5 h-3.5" /> },
  { id: 'Cryptocurrency', label: 'Crypto (2)', icon: <Coins className="w-3.5 h-3.5" /> },
];

const CATEGORY_HEADERS: Array<{
  id: Exclude<MarketCategoryFilter, 'All'>;
  title: string;
  subtitle: string;
}> = [
  { id: 'Forex', title: 'Forex Majors & USD/INR (5)', subtitle: 'EUR/USD, GBP/USD, USD/JPY, AUD/USD, USD/INR' },
  { id: 'Metals', title: 'Precious Metals (1)', subtitle: 'XAU/USD Spot Gold' },
  { id: 'Cryptocurrency', title: 'Cryptocurrency Spot (2)', subtitle: 'BTC/USD & ETH/USD 24/7 Spot' },
];

export const LiveMarketsBoard: React.FC<LiveMarketsBoardProps> = ({
  quotes,
  isLoading,
  lastUpdated,
  errorMsg,
  horizon,
  onChangeHorizon,
  onRefresh,
  onOpenTerminal,
  onAnalyzeInstrument,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<MarketCategoryFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredQuotes = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return quotes.filter((q) => {
      const catMatch = selectedCategory === 'All' || q.category === selectedCategory;
      if (!catMatch) return false;
      if (!query) return true;
      return (
        q.symbol.toLowerCase().includes(query) ||
        q.label.toLowerCase().includes(query) ||
        q.category.toLowerCase().includes(query)
      );
    });
  }, [quotes, selectedCategory, searchQuery]);

  const connectedCount = useMemo(
    () => quotes.filter((q) => q.connectionStatus === 'CONNECTED').length,
    [quotes]
  );
  const staleCount = useMemo(
    () => quotes.filter((q) => q.connectionStatus === 'STALE').length,
    [quotes]
  );

  const countsByCategory = useMemo(() => {
    const counts: Record<MarketCategoryFilter, number> = {
      All: quotes.length,
      Forex: 0,
      Metals: 0,
      Cryptocurrency: 0,
    };
    for (const q of quotes) {
      counts[q.category] = (counts[q.category] || 0) + 1;
    }
    return counts;
  }, [quotes]);

  const sectionsToRender = useMemo(() => {
    if (selectedCategory !== 'All') {
      const meta = CATEGORY_HEADERS.find((c) => c.id === selectedCategory);
      return meta ? [{ ...meta, items: filteredQuotes }] : [];
    }
    return CATEGORY_HEADERS.map((cat) => ({
      ...cat,
      items: filteredQuotes.filter((q) => q.category === cat.id),
    })).filter((s) => s.items.length > 0);
  }, [selectedCategory, filteredQuotes]);

  const connBadgeClass = (status: LiveMarketQuote['connectionStatus']) => {
    if (status === 'CONNECTED') return 'bg-emerald-950/70 text-emerald-300 border-emerald-700/60';
    if (status === 'STALE') return 'bg-amber-950/70 text-amber-300 border-amber-700/60';
    return 'bg-rose-950/70 text-rose-300 border-rose-800/60';
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900/95 via-[#0d1424] to-slate-900/95 border border-slate-800 rounded-2xl p-5 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-emerald-400">
              <span
                className={`w-2 h-2 rounded-full ${
                  connectedCount > 0 ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                }`}
              />
              <span>Live Market Monitor • Strictly 8 Verified Instruments</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-white mt-1 tracking-tight">
              Market Connection, Spread &amp; Feed Freshness
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Predictions operate exclusively on completed 1-minute candles across{' '}
              <strong>5m</strong>, <strong>10m</strong>, and <strong>15m</strong> horizons. Missing credentials cleanly display DATA UNAVAILABLE rather than simulated prices.
            </p>
          </div>

          <div className="flex flex-wrap lg:flex-nowrap items-center gap-2">
            <div className="flex items-center gap-1 bg-slate-950/90 border border-slate-800 p-1 rounded-xl shrink-0">
              {SUPPORTED_HORIZONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeHorizon(opt.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition whitespace-nowrap ${
                    horizon === opt.id
                      ? 'bg-emerald-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.id}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter symbol..."
                className="bg-slate-950/90 border border-slate-800 focus:border-blue-500 rounded-xl pl-8 pr-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none w-36 xl:w-44"
              />
            </div>

            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-bold shadow-md shadow-blue-600/20 transition shrink-0 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>{isLoading ? 'Checking...' : 'Refresh'}</span>
            </button>
          </div>
        </div>

        {/* Connection Summary Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5 pt-4 border-t border-slate-800/80">
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block">
              Selected Horizon
            </span>
            <div className="flex items-baseline justify-between mt-1">
              <span className="text-lg font-extrabold text-emerald-400 font-mono flex items-center gap-1">
                <Award className="w-4 h-4" /> {horizon} Horizon
              </span>
              <span className="text-[11px] text-slate-400">1m Base Bars</span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block">
              Connected Feeds
            </span>
            <div className="flex items-baseline justify-between mt-1">
              <span className="text-lg font-extrabold text-white font-mono">
                {connectedCount} / {quotes.length || 8}
              </span>
              <span className="text-[10px] text-amber-300 font-mono">
                {staleCount > 0 ? `${staleCount} stale` : connectedCount === 8 ? 'All fresh' : 'Unavailable'}
              </span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block">
              Primary Provider
            </span>
            <span className="text-sm font-bold text-cyan-300 font-mono mt-1 block truncate">
              {quotes[0]?.source || 'Checking...'}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block">
              Last Sync (UTC)
            </span>
            <span className="text-sm font-bold text-white font-mono mt-1 block">
              {lastUpdated ? new Date(lastUpdated).toISOString().substring(11, 19) + ' UTC' : 'Waiting...'}
            </span>
          </div>
        </div>
      </div>

      {/* Explicit Error or Unconfigured Warning */}
      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-950/60 border border-rose-800 text-rose-200 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <WifiOff className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="px-3 py-1 rounded-lg bg-rose-800/50 hover:bg-rose-700/60 text-white font-bold"
          >
            Retry
          </button>
        </div>
      )}

      {!errorMsg && quotes.length > 0 && connectedCount === 0 && (
        <div className="p-4 rounded-2xl bg-amber-950/40 border border-amber-700/50 text-amber-200 text-xs flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold text-amber-300">Live Market Data Provider Not Configured (`DATA UNAVAILABLE`)</p>
            <p className="text-amber-200/80 mt-0.5">
              Set <code className="font-mono text-amber-100">RYNEX_BACKEND_URL</code> and{' '}
              <code className="font-mono text-amber-100">TWELVEDATA_API_KEY</code> (or{' '}
              <code className="font-mono text-amber-100">POLYGON_API_KEY</code>) on the backend to enable live quotes. Signals stay safely locked to HOLD until fresh data arrives.
            </p>
          </div>
        </div>
      )}

      {/* Category Filter Pills */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {CATEGORY_TABS.map((tab) => {
            const active = selectedCategory === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSelectedCategory(tab.id)}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap border transition ${
                  active
                    ? 'bg-blue-600 border-blue-500 text-white shadow-md shadow-blue-600/25'
                    : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full ${
                    active ? 'bg-blue-500/40 text-white' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {countsByCategory[tab.id] || 0}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-[11px] text-slate-400 font-mono">
          <Activity className="w-3.5 h-3.5 text-emerald-400" />
          <span>{lastUpdated ? `Synced ${new Date(lastUpdated).toISOString().substring(11, 19)} UTC` : 'Not synced yet'}</span>
        </div>
      </div>

      {/* Grouped Market Sections */}
      {sectionsToRender.length === 0 ? (
        <div className="p-10 text-center bg-slate-900/50 border border-slate-800 rounded-2xl text-slate-400 text-sm">
          {isLoading
            ? 'Loading 8 supported instruments...'
            : quotes.length === 0
            ? 'DATA UNAVAILABLE — market endpoint returned no instruments.'
            : `No markets matched "${searchQuery}".`}
        </div>
      ) : (
        <div className="space-y-6">
          {sectionsToRender.map((section) => (
            <section key={section.id} className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <div>
                  <h2 className="text-sm font-bold text-slate-100 uppercase tracking-wider">{section.title}</h2>
                  <p className="text-[11px] text-slate-400">{section.subtitle}</p>
                </div>
                <span className="text-[11px] font-mono text-slate-500">{section.items.length} Instruments</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
                {section.items.map((item) => {
                  const pct = item.changePercent;
                  const isPos = pct !== null ? pct >= 0 : true;
                  const available = item.price !== null && item.connectionStatus !== 'UNAVAILABLE';

                  return (
                    <div
                      key={item.symbol}
                      className="bg-slate-900/80 hover:bg-slate-900 border border-slate-800/90 hover:border-blue-500/40 rounded-2xl p-4 transition shadow-lg flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-base font-extrabold text-white font-mono">{item.symbol}</span>
                            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${connBadgeClass(item.connectionStatus)}`}>
                              {item.connectionStatus}
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 mt-0.5">{item.label}</p>
                        </div>

                        {pct !== null ? (
                          <div
                            className={`flex items-center gap-0.5 px-2 py-1 rounded-lg text-xs font-mono font-bold ${
                              isPos
                                ? 'bg-emerald-950/70 text-emerald-400 border border-emerald-800/50'
                                : 'bg-rose-950/70 text-rose-400 border border-rose-800/50'
                            }`}
                          >
                            {isPos ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                            <span>{isPos ? '+' : ''}{pct.toFixed(2)}%</span>
                          </div>
                        ) : (
                          <span className="text-[10px] font-mono text-slate-400 bg-slate-950 px-2 py-1 rounded-lg border border-slate-800">
                            {item.marketState}
                          </span>
                        )}
                      </div>

                      <div>
                        <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
                          Live Market Price
                        </span>
                        <div className={`font-black font-mono tracking-tight mt-0.5 ${available ? 'text-2xl text-white' : 'text-sm text-amber-300'}`}>
                          {available
                            ? formatMarketPrice(item.price, item.decimals, item.unitPrefix)
                            : 'DATA UNAVAILABLE'}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11px] font-mono bg-slate-950/70 p-2 rounded-xl border border-slate-800/80">
                        <div>
                          <span className="text-slate-500 block text-[10px]">Spread</span>
                          <span className="text-slate-200">
                            {item.spreadPips !== null ? `${item.spreadPips} pips` : 'N/A'}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-slate-500 block text-[10px]">Freshness</span>
                          <span className={item.isStale ? 'text-amber-300' : 'text-emerald-300'}>
                            {item.dataAgeSeconds !== null ? `${item.dataAgeSeconds}s` : 'No Feed'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onOpenTerminal(item.symbol, horizon)}
                          className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl bg-blue-600/20 hover:bg-blue-600 text-blue-300 hover:text-white border border-blue-500/30 text-xs font-bold transition"
                        >
                          <CandlestickChart className="w-3.5 h-3.5" />
                          <span>{horizon} Signal</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onAnalyzeInstrument(item.symbol)}
                          className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition flex items-center gap-1"
                          title="Open AI Vision Analyzer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
