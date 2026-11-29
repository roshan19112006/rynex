'use client';

import React, { memo, useState, useEffect } from 'react';
import { 
  TrendingUp, 
  Eye, 
  Activity, 
  History, 
  Settings, 
  Radio
} from 'lucide-react';
import { RynexLogo } from './RynexLogo';

interface HeaderProps {
  activeTab: 'analyzer' | 'terminal' | 'history';
  setActiveTab: (tab: 'analyzer' | 'terminal' | 'history') => void;
  openSettings: () => void;
  savedCount: number;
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
  savedCount,
}) {
  return (
    <header className="border-b border-slate-800/80 bg-[#0a0e17]/95 backdrop-blur sticky top-0 z-40">
      {/* Top Ticker Tape */}
      <div className="bg-[#06090f] border-b border-slate-900 px-4 py-1.5 flex items-center justify-between text-xs overflow-x-auto scrollbar-none">
        <div className="flex items-center gap-6 whitespace-nowrap">
          <div className="flex items-center gap-1.5 text-slate-400">
            <Radio className="w-3 h-3 text-emerald-400 animate-pulse" />
            <span className="font-semibold text-slate-300">LIVE TICKERS:</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-200">BTC/USD</span>
            <span className="text-emerald-400 font-mono">$96,240.50</span>
            <span className="text-emerald-500 text-[10px] bg-emerald-950/60 px-1 rounded">+2.84%</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-200">ETH/USD</span>
            <span className="text-emerald-400 font-mono">$3,485.20</span>
            <span className="text-emerald-500 text-[10px] bg-emerald-950/60 px-1 rounded">+1.95%</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-200">EUR/USD</span>
            <span className="text-rose-400 font-mono">1.0842</span>
            <span className="text-rose-500 text-[10px] bg-rose-950/60 px-1 rounded">-0.18%</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-200">XAU/USD</span>
            <span className="text-emerald-400 font-mono">$2,718.50</span>
            <span className="text-emerald-500 text-[10px] bg-emerald-950/60 px-1 rounded">+0.62%</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-200">USD/JPY</span>
            <span className="text-emerald-400 font-mono">154.32</span>
            <span className="text-emerald-500 text-[10px] bg-emerald-950/60 px-1 rounded">+0.41%</span>
          </div>
        </div>

        <div className="flex items-center gap-3 pl-4 text-[11px] text-slate-400 shrink-0">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
            Vision Core Active
          </span>
          <span className="text-slate-600">|</span>
          <LiveClock />
        </div>
      </div>

      {/* Main Navigation Bar */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        {/* Brand with Unique Rynex Logo */}
        <RynexLogo showText size={42} />

        {/* Center Tabs */}
        <nav className="flex items-center gap-1 bg-slate-900/90 border border-slate-800 p-1 rounded-xl">
          <button
            onClick={() => setActiveTab('analyzer')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              activeTab === 'analyzer'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30 font-semibold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <Eye className="w-4 h-4" />
            AI Chart Analyzer
          </button>

          <button
            onClick={() => setActiveTab('terminal')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              activeTab === 'terminal'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30 font-semibold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <TrendingUp className="w-4 h-4" />
            Live Terminal
          </button>

          <button
            onClick={() => setActiveTab('history')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all relative ${
              activeTab === 'history'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30 font-semibold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <History className="w-4 h-4" />
            Analysis History
            {savedCount > 0 && (
              <span className="bg-slate-700 text-blue-300 text-xs px-1.5 py-0.2 rounded-full font-mono">
                {savedCount}
              </span>
            )}
          </button>
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-3">
          <button
            onClick={openSettings}
            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-900/80 border border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white text-xs font-medium transition"
            title="Configure Vision Engine & Database"
          >
            <Settings className="w-4 h-4 text-slate-400" />
            <span className="hidden sm:inline">Settings & Keys</span>
          </button>

          <div className="hidden lg:flex items-center gap-2 pl-2 border-l border-slate-800 text-xs">
            <div className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></div>
            <span className="text-slate-400">Institutional Feed</span>
          </div>
        </div>
      </div>
    </header>
  );
});
