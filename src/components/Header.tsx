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
} from 'lucide-react';
import { RynexLogo } from './RynexLogo';
import { LiveMarketQuote, formatMarketPrice } from '@/lib/markets';

export type AppTab = 'analyzer' | 'markets' | 'terminal' | 'history';

interface HeaderProps {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  openSettings: () => void;
  openChat?: () => void;
  chatOpen?: boolean;
  savedCount: number;
  liveQuotes: LiveMarketQuote[];
  onSelectTicker?: (symbol: string) => void;
}

// Isolated self-updating clock to prevent re-rendering the Header every second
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
  onSelectTicker,
}) {
  return (
    <header className="border-b border-slate-800/80 bg-[#0a0e17]/95 backdrop-blur sticky top-0 z-40">
      {/* Top Live Multi-Market Ticker Tape */}
      <div className="bg-[#06090f] border-b border-slate-900 px-4 py-1.5 flex items-center justify-between text-xs gap-3">
        <div className="flex items-center gap-2 shrink-0 text-slate-400">
          <Radio className="w-3 h-3 text-emerald-400 animate-pulse" />
          <button
            type="button"
            onClick={() => setActiveTab('markets')}
            className="font-semibold text-slate-300 hover:text-cyan-300 transition whitespace-nowrap"
            title="View All Live Markets"
          >
            ALL LIVE MARKETS ({liveQuotes.length || '...'}):
          </button>
        </div>

        <div className="min-w-0 flex-1 overflow-x-auto scrollbar-none">
          <div className="flex items-center gap-5 whitespace-nowrap">
            {liveQuotes.length === 0 ? (
              <span className="text-slate-500 font-mono text-[11px]">
                Connecting live feeds (Crypto, Forex, Gold &amp; Silver, Stocks)...
              </span>
            ) : (
              liveQuotes.map((q) => {
                const pct = q.changePercent;
                const isPos = pct === null || pct >= 0;
                return (
                  <button
                    key={q.symbol}
                    type="button"
                    onClick={() => (onSelectTicker ? onSelectTicker(q.symbol) : setActiveTab('markets'))}
                    className="flex items-center gap-1.5 hover:bg-slate-900/90 px-1.5 py-0.5 rounded transition cursor-pointer"
                    title={`${q.label} (${q.source}) — Click to open 1m chart`}
                  >
                    <span className="font-bold text-slate-200">{q.symbol}</span>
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
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="hidden md:flex items-center gap-3 pl-3 border-l border-slate-800/80 text-[11px] text-slate-400 shrink-0">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
            Live Feed Active
          </span>
          <span className="text-slate-600">|</span>
          <LiveClock />
        </div>
      </div>

      {/* Main Navigation Bar */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
        {/* Brand with Unique Rynex Logo */}
        <RynexLogo showText size={40} />

        {/* Center Tabs */}
        <nav className="flex items-center gap-1 bg-slate-900/90 border border-slate-800 p-1 rounded-xl overflow-x-auto scrollbar-none">
          <button
            onClick={() => setActiveTab('analyzer')}
            className={`flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition-all ${
              activeTab === 'analyzer'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30 font-semibold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <Eye className="w-4 h-4" />
            <span>AI Analyzer</span>
          </button>

          <button
            onClick={() => setActiveTab('markets')}
            className={`flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition-all ${
              activeTab === 'markets'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30 font-semibold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <Globe className="w-4 h-4" />
            <span>Live Markets</span>
            {liveQuotes.length > 0 && (
              <span className="bg-emerald-500/20 text-emerald-300 text-[10px] px-1.5 py-0.2 rounded-full font-mono">
                {liveQuotes.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('terminal')}
            className={`flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition-all ${
              activeTab === 'terminal'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30 font-semibold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <TrendingUp className="w-4 h-4" />
            <span>Live Terminal</span>
          </button>

          <button
            onClick={() => setActiveTab('history')}
            className={`flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition-all relative ${
              activeTab === 'history'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30 font-semibold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <History className="w-4 h-4" />
            <span>History</span>
            {savedCount > 0 && (
              <span className="bg-slate-700 text-blue-300 text-[10px] px-1.5 py-0.2 rounded-full font-mono">
                {savedCount}
              </span>
            )}
          </button>
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-2 shrink-0">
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
