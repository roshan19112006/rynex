'use client';

import React, { useState } from 'react';
import { 
  History, 
  Trash2, 
  ExternalLink, 
  Search, 
  Filter, 
  Calendar, 
  TrendingUp, 
  TrendingDown, 
  MinusCircle,
  Eye,
  ArrowRight
} from 'lucide-react';
import { ChartAnalysisResult, RecommendationType } from '@/types/analysis';

interface AnalysisHistoryDrawerProps {
  history: ChartAnalysisResult[];
  onSelectAnalysis: (result: ChartAnalysisResult) => void;
  onClearHistory: () => void;
}

export const AnalysisHistoryDrawer: React.FC<AnalysisHistoryDrawerProps> = ({
  history,
  onSelectAnalysis,
  onClearHistory,
}) => {
  const [filterRec, setFilterRec] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const filteredHistory = history.filter((item) => {
    const matchesRec = filterRec === 'ALL' || item.recommendation === filterRec;
    const matchesSearch = 
      item.marketDetails.instrument.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.marketDetails.market.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesRec && matchesSearch;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900/60 p-5 rounded-2xl border border-slate-800">
        <div>
          <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
            <History className="w-5 h-5 text-blue-400" />
            SAVED CHART ANALYSIS HISTORY
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Review previous AI market analyses, technical recommendations, and invalidation targets.
          </p>
        </div>

        {history.length > 0 && (
          <button
            onClick={onClearHistory}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/40 text-xs transition self-start sm:self-auto"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear History
          </button>
        )}
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-950/80 p-3 rounded-xl border border-slate-800">
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search instrument (e.g. EUR/USD, BTC)..."
            className="w-full pl-8 pr-3 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
          />
        </div>

        <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto">
          {['ALL', 'BUY', 'SELL', 'HOLD'].map((rec) => (
            <button
              key={rec}
              onClick={() => setFilterRec(rec)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                filterRec === rec
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
              }`}
            >
              {rec}
            </button>
          ))}
        </div>
      </div>

      {/* History Grid */}
      {filteredHistory.length === 0 ? (
        <div className="text-center py-16 bg-slate-950/40 border border-slate-800/80 rounded-2xl">
          <History className="w-10 h-10 text-slate-600 mx-auto mb-3" />
          <h3 className="text-sm font-semibold text-slate-300">No Analysis History Found</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            {history.length === 0
              ? 'Upload a chart screenshot and click "ANALYSE MY CHART" to generate and save your first analysis.'
              : 'No items match your active search filter.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredHistory.map((item) => {
            const isBuy = item.recommendation === 'BUY';
            const isSell = item.recommendation === 'SELL';
            const badgeClass = isBuy
              ? 'bg-emerald-500 text-slate-950'
              : isSell
              ? 'bg-rose-500 text-white'
              : 'bg-slate-600 text-slate-100';

            return (
              <div
                key={item.id}
                onClick={() => onSelectAnalysis(item)}
                className="group bg-slate-900/70 border border-slate-800 hover:border-blue-500/50 rounded-2xl p-4 shadow-lg cursor-pointer transition-all hover:scale-[1.01] hover:bg-slate-900 space-y-3"
              >
                {/* Header */}
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-slate-100 text-sm">
                        {item.marketDetails.instrument}
                      </span>
                      <span className="text-[10px] bg-slate-800 text-slate-400 px-1.5 py-0.5 rounded font-mono">
                        {item.marketDetails.timeframe}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                      <Calendar className="w-3 h-3" />
                      {new Date(item.timestamp).toLocaleDateString()} • {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>

                  <span className={`text-xs font-black px-2.5 py-0.5 rounded-lg shadow-sm ${badgeClass}`}>
                    {item.recommendation}
                  </span>
                </div>

                {/* Thumbnail Image */}
                <div className="h-32 rounded-xl overflow-hidden bg-black/60 border border-slate-800 flex items-center justify-center relative">
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={item.marketDetails.instrument}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <Eye className="w-8 h-8 text-slate-600" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-2">
                    <span className="text-[11px] font-semibold text-white flex items-center gap-1">
                      Load Analysis <ArrowRight className="w-3 h-3" />
                    </span>
                  </div>
                </div>

                {/* Key Levels Summary */}
                <div className="space-y-1.5 text-xs bg-slate-950/60 p-2.5 rounded-xl border border-slate-800/80">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Entry:</span>
                    <span className="font-mono text-slate-200">{item.entryZone}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Stop Loss:</span>
                    <span className="font-mono text-rose-400">{item.stopLoss.split(' ')[0]}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Targets:</span>
                    <span className="font-mono text-emerald-400">{item.takeProfit1.split(' ')[0]} / {item.takeProfit2.split(' ')[0]}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                  <span>Score: {item.confidenceScore}%</span>
                  <span className="text-blue-400 group-hover:translate-x-0.5 transition-transform flex items-center gap-0.5">
                    View Full Analysis →
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
