'use client';

import React, { memo, useState, useEffect } from 'react';
import {
  TrendingUp,
  Eye,
  History,
  Settings,
  Radio,
  Globe,
  MessageSquare,
  BarChart3,
} from 'lucide-react';
import { RynexLogo } from './RynexLogo';
import { LiveMarketQuote, formatMarketPrice } from '@/lib/markets';

export type AppTab = 'analyzer' | 'markets' | 'terminal' | 'performance' | 'history';

interface HeaderProps {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  openSettings: () => void;
  openChat?: () => void;
  chatOpen?: boolean;
  savedCount: number;
  liveQuotes: LiveMarketQuote[];
  isLoadingMarkets?: boolean;
  marketsError?: string | null;
  onSelectTicker?: (symbol: string) => void;
}

const LiveClock = memo(function LiveClock() {
  const [timeStr, setTimeStr] = useState('');

  useEffect(() => {
    const update = () => setTimeStr(new Date().toISOString().substring(11, 19));
    update();
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, []);

  return <span className="text-slate-400 font-mono">UTC {timeStr || '--:--:--'}</span>;
});

export const Header: React.FC<HeaderProps> = memo(function Header({
  activeTab,
  setActiveTab,
  openSettings,
  openChat,
  chatOpen,
  savedCount,
  liveQuotes,
  isLoadingMarkets,
  marketsError,
  onSelectTicker,
}) {
  const connectedQuotes = liveQuotes.filter((q) => q.connectionStatus === 'CONNECTED');
  const hasConnected = connectedQuotes.length > 0;

  return (
    <header className="border-b border-slate-800/80 bg-[#0a0e17]/95 backdrop-blur sticky top-0 z-40">
      {/* Top Live Multi-Market Ticker Tape */}
      <div className="bg-[#06090f] border-b border-slate-900 px-4 py-1.5 flex items-center justify-between text-xs gap-3">
        <div className="flex items-center gap-2 shrink-0 text-slate-400">
          <Radio
            className={`w-3 h-3 ${
              hasConnected ? 'text-emerald-400 animate-pulse' : 'text-amber-400'
            }`}
          />
          <button
            type="button"
            onClick={() => setActiveTab('markets')}
            className="font-semibold text-slate-300 hover:text-cyan-300 transition whitespace-nowrap"
            title="View Supported Markets (8)"
          >
            MARKETS ({connectedQuotes.length}/{liveQuotes.length || 8}):
          </button>
        </div>

        <div className="min-w-0 flex-1 overflow-x-auto scrollbar-none">
          <div className="flex items-center gap-5 whitespace-nowrap">
            {liveQuotes.length === 0 ? (
              <span className="text-slate-400 font-mono text-[11px]">
                {marketsError
                  ? `Feed Disconnected: ${marketsError}`
                  : isLoadingMarkets
                  ? 'Checking live market endpoints...'
                  : 'DATA UNAVAILABLE — configure market-data backend credentials'}
              </span>
            ) : (
              liveQuotes.map((q) => {
                const pct = q.changePercent;
                const isPos = pct === null || pct >= 0;
                const available = q.price !== null && q.connectionStatus !== 'UNAVAILABLE';
                return (
                  <button
                    key={q.symbol}
                    type="button"
                    onClick={() => (onSelectTicker ? onSelectTicker(q.symbol) : setActiveTab('markets'))}
                    className="flex items-center gap-1.5 hover:bg-slate-900/90 px-1.5 py-0.5 rounded transition cursor-pointer"
                    title={`${q.label} (${q.source}) — Click to open 5m terminal`}
                  >
                    <span className="font-bold text-slate-200">{q.symbol}</span>
                    {available ? (
                      <>
                        <span className={`font-mono ${isPos ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {formatMarketPrice(q.price, q.decimals, q.unitPrefix)}
                        </span>
                        {pct !== null && (
                          <span
                            className={`text-[10px] font-mono px-1 rounded ${
                              isPos
                                ? 'text-emerald-400 bg-emerald-950/60'
                                : 'text-rose-400 bg-rose-950/60'
                            }`}
                          >
                            {isPos ? '+' : ''}
                            {pct.toFixed(2)}%
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-[10px] font-mono text-amber-300/90 bg-amber-950/40 px-1.5 py-0.5 rounded">
                        UNAVAILABLE
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="hidden md:flex items-center gap-3 pl-3 border-l border-slate-800/80 text-[11px] text-slate-400 shrink-0">
          <span className="flex items-center gap-1.5">
            <span
              className={`w-2 h-2 rounded-full ${
                hasConnected ? 'bg-emerald-500' : marketsError ? 'bg-rose-500' : 'bg-amber-400'
              }`}
            />
            {hasConnected ? 'Live Feed Active' : 'Data Unavailable'}
          </span>
          <span className="text-slate-600">|</span>
          <LiveClock />
        </div>
      </div>

      {/* Main Navigation Bar */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 lg:py-0 lg:h-16 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2.5">
        <RynexLogo showText size={38} />

        {/* Center Tabs (Full-width row on mobile/tablet, centered on desktop) */}
        <nav className="order-3 lg:order-2 w-full lg:w-auto flex items-center gap-1 bg-slate-900/90 border border-slate-800 p-1 rounded-xl overflow-x-auto scrollbar-none">
          <button
            onClick={() => setActiveTab('terminal')}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
              activeTab === 'terminal'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30 font-semibold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Live Terminal</span>
          </button>

          <button
            onClick={() => setActiveTab('markets')}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
              activeTab === 'markets'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30 font-semibold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Markets</span>
            <span className="bg-slate-800 text-cyan-300 text-[10px] px-1.5 py-0.2 rounded-full font-mono">
              {connectedQuotes.length}/{liveQuotes.length || 8}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('performance')}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
              activeTab === 'performance'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30 font-semibold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Performance</span>
          </button>

          <button
            onClick={() => setActiveTab('analyzer')}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
              activeTab === 'analyzer'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30 font-semibold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>AI Analyzer</span>
          </button>

          <button
            onClick={() => setActiveTab('history')}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all relative ${
              activeTab === 'history'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30 font-semibold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>History</span>
            {savedCount > 0 && (
              <span className="bg-slate-700 text-blue-300 text-[10px] px-1.5 py-0.2 rounded-full font-mono">
                {savedCount}
              </span>
            )}
          </button>
        </nav>

        {/* Right Controls */}
        <div className="order-2 lg:order-3 flex items-center gap-2 shrink-0">
          {openChat && (
            <button
              onClick={openChat}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold border transition ${
                chatOpen
                  ? 'bg-cyan-500/20 border-cyan-500/60 text-cyan-300'
                  : 'bg-blue-600/20 border-blue-500/40 text-blue-300 hover:bg-blue-600/30'
              }`}
              title="Toggle Rynex AI Trading Chat Box"
            >
              <MessageSquare className="w-4 h-4" />
              <span className="hidden md:inline">AI Chat</span>
            </button>
          )}
          <button
            onClick={openSettings}
            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-900/80 border border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white text-xs font-medium transition"
            title="Configure Vision Engine & Database"
          >
            <Settings className="w-4 h-4 text-slate-400" />
            <span className="hidden lg:inline">Settings &amp; Keys</span>
          </button>
        </div>
      </div>
    </header>
  );
});
