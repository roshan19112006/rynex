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
  Sparkles,
  TrendingUp,
  TrendingDown,
  Zap,
  Coins,
  Gem,
  BarChart2,
  DollarSign,
  Award,
} from 'lucide-react';
import {
  LiveMarketQuote,
  MarketCategoryFilter,
  formatMarketPrice,
} from '@/lib/markets';

interface LiveMarketsBoardProps {
  quotes: LiveMarketQuote[];
  isLoading: boolean;
  lastUpdated: string | null;
  horizon: '1h' | '1D' | '1W';
  onChangeHorizon: (h: '1h' | '1D' | '1W') => void;
  onRefresh: () => void;
  onOpenTerminal: (symbol: string, timeframe?: string) => void;
  onAnalyzeInstrument: (symbol: string) => void;
}

const CATEGORY_TABS: Array<{
  id: MarketCategoryFilter;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: 'All', label: 'All Markets', icon: <Globe className="w-3.5 h-3.5" /> },
  { id: 'Forex', label: 'Forex Majors & Crosses', icon: <DollarSign className="w-3.5 h-3.5" /> },
  { id: 'Metals', label: 'Gold, Silver & Oil', icon: <Gem className="w-3.5 h-3.5" /> },
  { id: 'Cryptocurrency', label: 'Cryptocurrency', icon: <Coins className="w-3.5 h-3.5" /> },
  { id: 'Stocks', label: 'Stocks & Indices', icon: <BarChart2 className="w-3.5 h-3.5" /> },
];

const CATEGORY_HEADERS: Array<{
  id: Exclude<MarketCategoryFilter, 'All'>;
  title: string;
  subtitle: string;
}> = [
  { id: 'Forex', title: 'Forex Majors & Crosses (FX)', subtitle: 'Global currency pairs (incl. Octa EURJPY, GBPJPY) • ECB & Interbank quotes' },
  { id: 'Metals', title: 'Precious Metals & Crude Oil (Commodities)', subtitle: 'Live Spot Gold/Silver (XAUUSD/XAGUSD) & WTI Crude (USOIL)' },
  { id: 'Cryptocurrency', title: 'Cryptocurrency Spot', subtitle: '24/7 Digital asset liquidity feeds' },
  { id: 'Stocks', title: 'US Equities & Global Indices', subtitle: 'NASDAQ, NYSE & Major Index benchmarks' },
];

function resolveMarketSignal(q: LiveMarketQuote): {
  signal: 'BUY' | 'SELL' | 'HOLD';
  confidence: number;
  tp1Profit: number | null;
  bestTf: '15m' | '1h' | '1D' | '1W' | '1M';
  rangePosition: number | null;
} {
  let rangePosition: number | null = null;
  if (q.dayHigh !== null && q.dayLow !== null && q.dayHigh > q.dayLow) {
    rangePosition = Math.max(
      0,
      Math.min(100, ((q.price - q.dayLow) / (q.dayHigh - q.dayLow)) * 100)
    );
  }

  const signal: 'BUY' | 'SELL' | 'HOLD' = q.signal || 'HOLD';
  const confidence = q.signalConfidence ?? 55;
  const tp1Profit = signal === 'HOLD' ? null : (q.tp1ProfitPercent ?? null);
  const bestTf: '15m' | '1h' | '1D' | '1W' | '1M' = q.bestTimeframe || '1D';

  return { signal, confidence, tp1Profit, bestTf, rangePosition };
}

export const LiveMarketsBoard: React.FC<LiveMarketsBoardProps> = ({
  quotes,
  isLoading,
  lastUpdated,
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

  const stats = useMemo(() => {
    const withPct = quotes.filter((q) => typeof q.changePercent === 'number');
    const sorted = [...withPct].sort((a, b) => (b.changePercent ?? 0) - (a.changePercent ?? 0));
    const topGainer = sorted[0] || null;
    const topLoser = sorted[sorted.length - 1] || null;
    const buySignals = quotes.filter((q) => q.signal === 'BUY').length;
    const sellSignals = quotes.filter((q) => q.signal === 'SELL').length;
    const holdSignals = quotes.length - buySignals - sellSignals;
    return { topGainer, topLoser, buySignals, sellSignals, holdSignals };
  }, [quotes]);

  const countsByCategory = useMemo(() => {
    const counts: Record<MarketCategoryFilter, number> = {
      All: quotes.length,
      Forex: 0,
      Metals: 0,
      Cryptocurrency: 0,
      Stocks: 0,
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

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900/95 via-[#0d1424] to-slate-900/95 border border-slate-800 rounded-2xl p-5 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>Real-Time Multi-Asset Market Stream • Decisive Closed-Candle Signals</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-white mt-1 tracking-tight">
              All Live Markets Overview
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Candle-locked <strong>BUY</strong>, <strong>SELL</strong>, or <strong>HOLD</strong> evaluations computed on completed{' '}
              {horizon === '1W' ? 'weekly' : horizon === '1D' ? 'daily' : '1h'} candles (no tick flip-flopping; returns HOLD when indicators conflict).
            </p>
          </div>

          <div className="flex flex-wrap lg:flex-nowrap items-center gap-2">
            {/* Horizon Toggle (Long-Term 1D / 1W vs Intraday 1h) */}
            <div className="flex items-center gap-1 bg-slate-950/90 border border-slate-800 p-1 rounded-xl shrink-0">
              {([
                { id: '1D', label: '1D Daily' },
                { id: '1W', label: '1W Weekly' },
                { id: '1h', label: '1h Intraday' },
              ] as const).map((opt) => (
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
                  {opt.label}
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
              <span>{isLoading ? 'Syncing...' : 'Refresh All'}</span>
            </button>
          </div>
        </div>

        {/* Summary Metrics Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5 pt-4 border-t border-slate-800/80">
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block">
              Active Horizon
            </span>
            <div className="flex items-baseline justify-between mt-1">
              <span className="text-lg font-extrabold text-emerald-400 font-mono flex items-center gap-1">
                <Award className="w-4 h-4" /> {horizon === '1W' ? '1W Macro' : horizon === '1D' ? '1D Swing' : '1h Intraday'}
              </span>
              <span className="text-[11px] text-slate-400">EMA200 + Macro</span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block">
              Locked {horizon} Signals Summary
            </span>
            <div className="flex items-baseline justify-between mt-1">
              <span className="text-sm font-extrabold text-white font-mono">
                {stats.buySignals} BUY / {stats.sellSignals} SELL / {stats.holdSignals} HOLD
              </span>
              <span className="text-[10px] text-cyan-400">Conflict Gate</span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-emerald-950/20 border border-emerald-900/40">
            <span className="text-[10px] uppercase tracking-wider text-emerald-400 font-semibold flex items-center gap-1">
              <TrendingUp className="w-3 h-3" /> Top Gainer
            </span>
            {stats.topGainer ? (
              <div className="flex items-baseline justify-between mt-1">
                <span className="text-sm font-bold text-white font-mono">{stats.topGainer.symbol}</span>
                <span className="text-sm font-extrabold text-emerald-400 font-mono">
                  {(stats.topGainer.changePercent ?? 0) >= 0 ? '+' : ''}
                  {(stats.topGainer.changePercent ?? 0).toFixed(2)}%
                </span>
              </div>
            ) : (
              <span className="text-xs text-slate-500 mt-1 block">Loading...</span>
            )}
          </div>

          <div className="p-3 rounded-xl bg-rose-950/20 border border-rose-900/40">
            <span className="text-[10px] uppercase tracking-wider text-rose-400 font-semibold flex items-center gap-1">
              <TrendingDown className="w-3 h-3" /> Top Decliner
            </span>
            {stats.topLoser ? (
              <div className="flex items-baseline justify-between mt-1">
                <span className="text-sm font-bold text-white font-mono">{stats.topLoser.symbol}</span>
                <span
                  className={`text-sm font-extrabold font-mono ${
                    (stats.topLoser.changePercent ?? 0) < 0 ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {(stats.topLoser.changePercent ?? 0) >= 0 ? '+' : ''}
                  {(stats.topLoser.changePercent ?? 0).toFixed(2)}%
                </span>
              </div>
            ) : (
              <span className="text-xs text-slate-500 mt-1 block">Loading...</span>
            )}
          </div>
        </div>
      </div>

      {/* Category Filter Pills + Sync Time */}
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
          <span>
            Last Sync:{' '}
            {lastUpdated ? new Date(lastUpdated).toISOString().substring(11, 19) + ' UTC' : 'Connecting...'}
          </span>
        </div>
      </div>

      {/* Grouped Market Sections */}
      {sectionsToRender.length === 0 ? (
        <div className="p-12 text-center bg-slate-900/50 border border-slate-800 rounded-2xl text-slate-400 text-sm">
          {quotes.length === 0
            ? 'Loading live global market feeds...'
            : `No markets matched "${searchQuery}".`}
        </div>
      ) : (
        <div className="space-y-6">
          {sectionsToRender.map((section) => (
            <section key={section.id} className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <div>
                  <h2 className="text-sm font-bold text-slate-100 uppercase tracking-wider">
                    {section.title}
                  </h2>
                  <p className="text-[11px] text-slate-400">{section.subtitle}</p>
                </div>
                <span className="text-[11px] font-mono text-slate-500">
                  {section.items.length} Instruments
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {section.items.map((item) => {
                  const pct = item.changePercent;
                  const isPos = pct !== null ? pct >= 0 : true;
                  const { signal, confidence, tp1Profit, bestTf, rangePosition } = resolveMarketSignal(item);

                  return (
                    <div
                      key={item.symbol}
                      className="bg-slate-900/80 hover:bg-slate-900 border border-slate-800/90 hover:border-blue-500/40 rounded-2xl p-4 transition shadow-lg flex flex-col justify-between gap-3"
                    >
                      {/* Card Top: Symbol + Status + % Pill */}
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-base font-extrabold text-white font-mono">
                              {item.symbol}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                                item.marketState === '24/7'
                                  ? 'bg-cyan-950/60 text-cyan-300 border-cyan-800/60'
                                  : item.marketState === 'OPEN'
                                  ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800/60'
                                  : 'bg-slate-800 text-slate-400 border-slate-700'
                              }`}
                            >
                              {item.marketState}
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
                            {isPos ? (
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            ) : (
                              <ArrowDownRight className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {isPos ? '+' : ''}
                              {pct.toFixed(2)}%
                            </span>
                          </div>
                        ) : (
                          <span className="text-[11px] font-mono text-slate-500 bg-slate-950 px-2 py-1 rounded-lg border border-slate-800">
                            SPOT
                          </span>
                        )}
                      </div>

                      {/* Middle: Live Price & Committed BUY/SELL Call */}
                      <div className="flex items-end justify-between gap-2">
                        <div>
                          <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
                            Live Price
                          </span>
                          <div className="text-2xl font-black font-mono text-white tracking-tight">
                            {formatMarketPrice(item.price, item.decimals, item.unitPrefix)}
                          </div>
                        </div>

                        <div className="text-right space-y-0.5">
                          <span className="text-[10px] text-slate-400 block">
                            {horizon} Setup ({confidence}%)
                          </span>
                          <div className="flex items-center justify-end gap-1.5">
                            {tp1Profit !== null && (
                              <span className="text-[10px] font-mono text-emerald-400">
                                TP +{tp1Profit}%
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-black tracking-wide ${
                                signal === 'BUY'
                                  ? 'bg-emerald-500 text-slate-950'
                                  : signal === 'SELL'
                                  ? 'bg-rose-500 text-white'
                                  : 'bg-slate-600 text-slate-100'
                              }`}
                            >
                              <Zap className="w-3 h-3" />
                              {signal}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Intraday Range Bar */}
                      {item.dayLow !== null && item.dayHigh !== null && rangePosition !== null ? (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                            <span>L: {formatMarketPrice(item.dayLow, item.decimals, item.unitPrefix)}</span>
                            <span className="text-slate-500">Day Range</span>
                            <span>H: {formatMarketPrice(item.dayHigh, item.decimals, item.unitPrefix)}</span>
                          </div>
                          <div className="h-1.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800 relative">
                            <div
                              className={`h-full rounded-full ${
                                isPos ? 'bg-emerald-500/70' : 'bg-rose-500/70'
                              }`}
                              style={{ width: `${rangePosition}%` }}
                            />
                          </div>
                        </div>
                      ) : (
                        <div className="text-[10px] font-mono text-slate-500 flex items-center justify-between py-1">
                          <span>Source: {item.source}</span>
                          <span>{item.sessionNote}</span>
                        </div>
                      )}

                      {/* Quick Actions */}
                      <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-800/70">
                        <button
                          type="button"
                          onClick={() => onOpenTerminal(item.symbol, bestTf)}
                          className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl bg-slate-950 hover:bg-blue-600/20 text-slate-200 hover:text-blue-300 border border-slate-800 hover:border-blue-500/40 text-xs font-semibold transition"
                        >
                          <CandlestickChart className="w-3.5 h-3.5 text-cyan-400" />
                          <span>{bestTf} Chart</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onAnalyzeInstrument(item.symbol)}
                          className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl bg-slate-950 hover:bg-indigo-600/20 text-slate-200 hover:text-indigo-300 border border-slate-800 hover:border-indigo-500/40 text-xs font-semibold transition"
                        >
                          <Eye className="w-3.5 h-3.5 text-indigo-400" />
                          <span>AI Analyze</span>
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

      {/* Transparency Disclaimer */}
      <div className="p-3.5 rounded-xl bg-slate-900/50 border border-slate-800/80 flex items-center gap-2.5 text-[11px] text-slate-400">
        <Sparkles className="w-4 h-4 text-cyan-400 shrink-0" />
        <span>
          Signals evaluate closed 1h EMA(20/50), MACD, and RSI structure rather than reacting to the last single tick. For maximum profit-to-risk and accuracy, trade on <strong>15m</strong> or <strong>1h</strong> timeframes inside Live Terminal.
        </span>
      </div>
    </div>
  );
};
