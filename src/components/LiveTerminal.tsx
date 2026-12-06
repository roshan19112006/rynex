'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Clock,
  Sparkles,
  RefreshCw,
  Target,
  Crosshair,
  ShieldAlert,
  ArrowRight,
  Radio,
  Zap,
  Info,
  Award,
  Activity,
} from 'lucide-react';
import {
  MARKET_INSTRUMENTS,
  MarketInstrumentSpec,
  MarketCategoryFilter,
  LiveMarketQuote,
  formatMarketPrice,
  findInstrumentSpec,
} from '@/lib/markets';
import {
  MultiTimeframeAnalysisResponse,
  QuantitativeSignalResult,
} from '@/lib/technical-engine';

interface LiveTerminalProps {
  onCaptureScreenshotForAI?: (instrument: string, timeframe?: string) => void;
  externalSymbol?: string;
  externalTimeframe?: string;
  liveQuotes?: LiveMarketQuote[];
}

const CATEGORY_FILTER_OPTIONS: Array<{ id: MarketCategoryFilter; label: string }> = [
  { id: 'All', label: 'All Markets' },
  { id: 'Forex', label: 'Forex' },
  { id: 'Metals', label: 'Gold & Silver' },
  { id: 'Cryptocurrency', label: 'Crypto' },
  { id: 'Stocks', label: 'Stocks & Indices' },
];

export const LiveTerminal: React.FC<LiveTerminalProps> = ({
  onCaptureScreenshotForAI,
  externalSymbol,
  externalTimeframe,
  liveQuotes = [],
}) => {
  const timeframes = useMemo(
    () => [
      { label: '1m', name: '1 Minute', interval: '1', note: 'Fast Scalping (High Noise)', recommended: false },
      { label: '5m', name: '5 Minutes', interval: '5', note: 'Intraday Scalp', recommended: false },
      { label: '15m', name: '15 Minutes', interval: '15', note: 'Best All-Round Intraday', recommended: true },
      { label: '30m', name: '30 Minutes', interval: '30', note: 'Intraday Swing', recommended: false },
      { label: '1h', name: '1 Hour', interval: '60', note: 'Best Profit & Stability', recommended: true },
      { label: '4h', name: '4 Hours', interval: '240', note: 'Macro Swing', recommended: false },
      { label: '1D', name: 'Daily', interval: 'D', note: 'Position Trend', recommended: false },
    ],
    []
  );

  const [categoryFilter, setCategoryFilter] = useState<MarketCategoryFilter>('All');
  const [selectedSpec, setSelectedSpec] = useState<MarketInstrumentSpec>(MARKET_INSTRUMENTS[0]);
  // Default to 15m (Recommended Sweet Spot) while keeping 1m prominently clickable for every chart
  const [selectedTf, setSelectedTf] = useState(timeframes[2]);
  const [livePrice, setLivePrice] = useState<number>(MARKET_INSTRUMENTS[0].fallbackPrice);
  const [priceSource, setPriceSource] = useState<string>('Closed-Candle OHLCV Core');
  const [isLoadingSignal, setIsLoadingSignal] = useState(false);
  const [mtfData, setMtfData] = useState<MultiTimeframeAnalysisResponse | null>(null);

  // Sync external symbol / timeframe clicks
  useEffect(() => {
    if (!externalSymbol) return;
    const found = findInstrumentSpec(externalSymbol);
    if (found) {
      setCategoryFilter(found.category);
      setSelectedSpec(found);
      if (externalTimeframe) {
        const tfFound = timeframes.find((t) => t.label === externalTimeframe);
        if (tfFound) setSelectedTf(tfFound);
      } else {
        setSelectedTf(timeframes[2]); // 15m optimal intraday default
      }
    }
  }, [externalSymbol, externalTimeframe, timeframes]);

  const filteredInstruments = useMemo(() => {
    if (categoryFilter === 'All') return MARKET_INSTRUMENTS;
    return MARKET_INSTRUMENTS.filter((m) => m.category === categoryFilter);
  }, [categoryFilter]);

  const matchedQuote = useMemo(
    () => liveQuotes.find((q) => q.symbol === selectedSpec.symbol),
    [liveQuotes, selectedSpec.symbol]
  );

  useEffect(() => {
    if (matchedQuote) {
      setLivePrice(matchedQuote.price);
    }
  }, [matchedQuote]);

  const fetchLiveSignal = useCallback(async (spec: MarketInstrumentSpec, tfLabel: string) => {
    setIsLoadingSignal(true);
    try {
      const res = await fetch(
        `/api/live-signal?instrument=${encodeURIComponent(spec.symbol)}&timeframe=${encodeURIComponent(tfLabel)}`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const data: MultiTimeframeAnalysisResponse & { priceSource?: string } = await res.json();
        setMtfData(data);
        if (data.activeSignal?.livePrice) {
          setLivePrice(data.activeSignal.livePrice);
        }
        if (data.priceSource || data.activeSignal?.dataSource) {
          setPriceSource(data.activeSignal?.dataSource || data.priceSource || 'Live Feed');
        }
      }
    } catch (e) {
      console.warn('Live signal fetch warning:', e);
    } finally {
      setIsLoadingSignal(false);
    }
  }, []);

  useEffect(() => {
    fetchLiveSignal(selectedSpec, selectedTf.label);
    const interval = setInterval(() => {
      fetchLiveSignal(selectedSpec, selectedTf.label);
    }, 20000);
    return () => clearInterval(interval);
  }, [selectedSpec, selectedTf.label, fetchLiveSignal]);

  const activeSignal: QuantitativeSignalResult | null = mtfData?.activeSignal || null;
  const isBuy = activeSignal ? activeSignal.recommendation === 'BUY' : true;

  const badgeColor = isBuy
    ? 'bg-emerald-500 text-slate-950 font-black shadow-emerald-500/25'
    : 'bg-rose-500 text-white font-black shadow-rose-500/25';

  return (
    <div className="space-y-4">
      {/* Market Category Selector + Timeframe Switcher (keeping 1m + highlighting 15m/1h Optimal) */}
      <div className="bg-slate-900/80 p-3.5 rounded-2xl border border-slate-800 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Category Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1">
              MARKET:
            </span>
            {CATEGORY_FILTER_OPTIONS.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                  categoryFilter === cat.id
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-950/70 text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* TIMEFRAME SELECTOR (1m preserved + 15m/1h Best Accuracy & Profit highlighted) */}
          <div className="flex items-center gap-1 overflow-x-auto bg-slate-950/80 p-1 rounded-xl border border-slate-800 self-start lg:self-auto">
            <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-400 px-2 py-0.5">
              <Clock className="w-3.5 h-3.5 text-cyan-400" />
              <span>TF:</span>
            </div>

            {timeframes.map((tf) => {
              const is1m = tf.label === '1m';
              const isActive = selectedTf.label === tf.label;

              return (
                <button
                  key={tf.label}
                  onClick={() => setSelectedTf(tf)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1 whitespace-nowrap ${
                    isActive
                      ? tf.recommended
                        ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/30'
                        : is1m
                        ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/30'
                        : 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                      : tf.recommended
                      ? 'bg-emerald-950/40 text-emerald-300 hover:bg-emerald-900/50 border border-emerald-800/40'
                      : is1m
                      ? 'bg-cyan-950/40 text-cyan-300 hover:bg-cyan-900/50 border border-cyan-800/40'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                  }`}
                  title={`${tf.name} (${tf.note})`}
                >
                  {is1m && <Zap className="w-3 h-3 text-cyan-400 fill-cyan-400" />}
                  {tf.recommended && <Award className="w-3 h-3" />}
                  <span>{tf.label}</span>
                  {tf.recommended && <span className="text-[9px] uppercase opacity-80">Best</span>}
                </button>
              );
            })}
          </div>
        </div>

        {/* All Instruments Bar with Live Prices & Committed Signal Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-2 border-t border-slate-800/80 pb-1">
          {filteredInstruments.map((spec) => {
            const q = liveQuotes.find((item) => item.symbol === spec.symbol);
            const active = selectedSpec.symbol === spec.symbol;
            return (
              <button
                key={spec.symbol}
                onClick={() => setSelectedSpec(spec)}
                className={`px-3 py-1.5 rounded-xl text-xs whitespace-nowrap transition flex items-center gap-2 border ${
                  active
                    ? 'bg-blue-600/90 border-blue-400 text-white shadow-md shadow-blue-600/25 font-bold'
                    : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
                }`}
              >
                <span className="font-mono font-bold">{spec.symbol}</span>
                {q && (
                  <span className={`font-mono text-[11px] ${active ? 'text-blue-100' : 'text-slate-400'}`}>
                    {formatMarketPrice(q.price, q.decimals, q.unitPrefix)}
                  </span>
                )}
                {q?.signal && (
                  <span
                    className={`text-[9px] font-black px-1 py-0.2 rounded ${
                      active
                        ? 'bg-white/20 text-white'
                        : q.signal === 'BUY'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {q.signal}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* COMMITTED MULTI-CANDLE SIGNAL BAR (BUY MEANS BUY, SELL MEANS SELL — ZERO HOLD FLIP-FLOPPING) */}
      <div className="bg-gradient-to-r from-slate-900/95 via-slate-950/95 to-slate-900/95 border border-slate-800/90 rounded-2xl p-4 shadow-xl space-y-3.5">
        {activeSignal ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4">
              {/* Left: Committed Signal Badge & Price */}
              <div className="flex items-center gap-4">
                <div className="flex flex-col">
                  <span className="text-[10px] uppercase font-bold tracking-widest text-slate-400 flex items-center gap-1.5 whitespace-nowrap">
                    <Radio className="w-3 h-3 text-emerald-400 animate-pulse" />
                    <span>
                      COMMITTED {selectedSpec.symbol} ({selectedTf.label}) SIGNAL • HTF ANCHOR:{' '}
                      {activeSignal.indicators.higherTimeframeBias}
                    </span>
                  </span>
                  <div className="flex items-center gap-3 mt-1">
                    <span className={`text-base sm:text-lg px-3.5 py-1 rounded-xl shadow-lg flex items-center gap-1.5 whitespace-nowrap ${badgeColor}`}>
                      {isBuy ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
                      <span>{activeSignal.recommendation}</span>
                    </span>
                    <div>
                      <div className="font-mono font-bold text-white text-sm sm:text-base whitespace-nowrap">
                        {formatMarketPrice(livePrice, selectedSpec.decimals, selectedSpec.unitPrefix ?? '')}
                      </div>
                      <div className="text-[11px] text-slate-400 flex items-center gap-1.5 whitespace-nowrap">
                        <span>{activeSignal.trendStrength} {activeSignal.indicators.marketPhase}</span>
                        <span>•</span>
                        <span className="text-cyan-400 font-semibold">{activeSignal.confidence}% Stability</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="hidden xl:block h-11 w-[1px] bg-slate-800" />

                <div className="hidden xl:block max-w-sm text-xs text-slate-300">
                  <p className="leading-relaxed">{activeSignal.biasSummary}</p>
                </div>
              </div>

              {/* Middle: Real Swing/ATR Execution Levels (Entry, SL, TP1, TP2, R:R) */}
              <div className="flex flex-wrap items-stretch gap-2 text-xs">
                <div className="px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-800/80 min-w-[135px]">
                  <span className="text-[10px] font-semibold text-blue-400 flex items-center gap-1 whitespace-nowrap">
                    <Crosshair className="w-3 h-3" />
                    Entry Zone:
                  </span>
                  <span className="font-mono text-xs font-bold text-slate-200 mt-0.5 block whitespace-nowrap">
                    {activeSignal.entryZone}
                  </span>
                </div>

                <div className="px-3 py-2 rounded-xl bg-slate-950/80 border border-rose-900/40 min-w-[110px]">
                  <span className="text-[10px] font-semibold text-rose-400 flex items-center gap-1 whitespace-nowrap">
                    <ShieldAlert className="w-3 h-3" />
                    Stop Loss (-{activeSignal.riskPercent}%):
                  </span>
                  <span className="font-mono text-xs font-bold text-rose-400 mt-0.5 block whitespace-nowrap">
                    {activeSignal.stopLoss}
                  </span>
                </div>

                <div className="px-3 py-2 rounded-xl bg-emerald-950/20 border border-emerald-900/40 min-w-[115px]">
                  <span className="text-[10px] font-semibold text-emerald-400 flex items-center gap-1 whitespace-nowrap">
                    <Target className="w-3 h-3" />
                    TP 1 (+{activeSignal.tp1ProfitPercent}%):
                  </span>
                  <span className="font-mono text-xs font-bold text-emerald-400 mt-0.5 block whitespace-nowrap">
                    {activeSignal.takeProfit1}
                  </span>
                </div>

                <div className="px-3 py-2 rounded-xl bg-emerald-950/30 border border-emerald-700/40 min-w-[115px]">
                  <span className="text-[10px] font-semibold text-emerald-300 flex items-center gap-1 whitespace-nowrap">
                    <Target className="w-3 h-3" />
                    TP 2 (+{activeSignal.tp2ProfitPercent}%):
                  </span>
                  <span className="font-mono text-xs font-extrabold text-emerald-300 mt-0.5 block whitespace-nowrap">
                    {activeSignal.takeProfit2}
                  </span>
                </div>

                <div className="px-3 py-2 rounded-xl bg-blue-950/30 border border-blue-900/40">
                  <span className="text-[10px] font-semibold text-cyan-300 flex items-center gap-1 whitespace-nowrap">
                    <Zap className="w-3 h-3" />
                    Risk / Reward:
                  </span>
                  <span className="font-mono text-xs font-extrabold text-cyan-200 mt-0.5 block whitespace-nowrap">
                    {activeSignal.riskReward}
                  </span>
                </div>
              </div>

              {/* Right: Refresh & Deep Vision */}
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => fetchLiveSignal(selectedSpec, selectedTf.label)}
                  disabled={isLoadingSignal}
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
                  title="Refresh Closed-Candle Calculation"
                >
                  <RefreshCw className={`w-4 h-4 ${isLoadingSignal ? 'animate-spin text-cyan-400' : ''}`} />
                </button>

                <button
                  onClick={() => {
                    if (onCaptureScreenshotForAI) {
                      onCaptureScreenshotForAI(selectedSpec.symbol, selectedTf.label);
                    }
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-md shadow-blue-600/30 transition"
                >
                  <Sparkles className="w-3.5 h-3.5 text-yellow-300" />
                  <span>Deep Vision Analysis</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Real Closed-Candle Indicator Telemetry + Multi-Timeframe Advisor */}
            <div className="pt-3 border-t border-slate-800/80 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
              {/* Left 5 cols: Closed-Candle Indicator Proof */}
              <div className="lg:col-span-5 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                  <span className="text-slate-400 flex items-center gap-1 font-sans font-semibold">
                    <Activity className="w-3.5 h-3.5 text-cyan-400" />
                    Real Indicators ({activeSignal.candlesAnalyzed} closed bars):
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-200">
                    EMA20 {activeSignal.indicators.ema20 > activeSignal.indicators.ema50 ? '>' : '<'} EMA50
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-200">
                    RSI(14): {activeSignal.indicators.rsi14}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-200">
                    MACD: {activeSignal.indicators.macdHistogram >= 0 ? '+Bull' : '-Bear'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 leading-snug">
                  {mtfData?.advisorSummary}
                </p>
              </div>

              {/* Right 7 cols: Timeframe Performance & Profit Matrix */}
              {mtfData?.timeframeComparison && (
                <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                  {mtfData.timeframeComparison.map((row) => {
                    const isCurrent = selectedTf.label === row.timeframe;
                    const isRec = row.timeframe === mtfData.recommendedTimeframe;
                    return (
                      <button
                        key={row.timeframe}
                        type="button"
                        onClick={() => {
                          const targetTf = timeframes.find((t) => t.label === row.timeframe);
                          if (targetTf) setSelectedTf(targetTf);
                        }}
                        title={row.reason}
                        className={`text-left p-2 rounded-xl border transition ${
                          isCurrent
                            ? 'bg-blue-950/60 border-blue-500 ring-1 ring-blue-500/40'
                            : isRec
                            ? 'bg-emerald-950/25 border-emerald-700/60 hover:border-emerald-500'
                            : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-extrabold font-mono text-white">
                            {row.timeframe}
                          </span>
                          <span
                            className={`text-[9px] font-black px-1 py-0.2 rounded ${
                              row.recommendation === 'BUY'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {row.recommendation}
                          </span>
                        </div>
                        <div className="text-[10px] font-mono text-emerald-400 mt-1">
                          +{row.tp1ProfitPercent}% / +{row.tp2ProfitPercent}%
                        </div>
                        <div
                          className={`text-[9px] font-semibold mt-0.5 truncate ${
                            isRec
                              ? 'text-emerald-300'
                              : row.recommended
                              ? 'text-cyan-300'
                              : row.stabilityRating === 'Noisy / Micro'
                              ? 'text-amber-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {isRec ? '★ Best Calculation' : row.stabilityRating}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="py-3 flex items-center gap-2 text-xs text-slate-400">
            <RefreshCw className="w-4 h-4 animate-spin text-cyan-400" />
            <span>
              Evaluating multi-timeframe closed candles for {selectedSpec.symbol} ({selectedTf.label})...
            </span>
          </div>
        )}
      </div>

      {/* Main TradingView Terminal Embed dynamically bound to selectedSpec & selectedTf */}
      <div className="h-[640px] rounded-2xl overflow-hidden border border-slate-800 bg-[#0d1117] relative shadow-2xl">
        <iframe
          key={`${selectedSpec.tvSymbol}-${selectedTf.interval}`}
          src={`https://s.tradingview.com/widgetembed/?symbol=${encodeURIComponent(
            selectedSpec.tvSymbol
          )}&interval=${encodeURIComponent(
            selectedTf.interval
          )}&theme=dark&style=1&timezone=exchange&withdateranges=1&hidesidetoolbar=0&symboledit=1&saveimage=1&toolbarbg=0a0e17&locale=en`}
          className="w-full h-full border-0"
          title={`Live TradingView Chart - ${selectedSpec.symbol} (${selectedTf.name})`}
          loading="lazy"
          allowFullScreen
        />
      </div>

      {/* Quick Guidance Footer */}
      <div className="p-3 bg-slate-900/60 border border-slate-800/80 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-400">
        <div className="flex items-center gap-2">
          <Info className="w-4 h-4 text-cyan-400 shrink-0" />
          <span>
            Viewing <strong>{selectedSpec.symbol}</strong> on <strong>{selectedTf.name} ({selectedTf.label})</strong>. Signals are anchored on closed candlesticks + higher-timeframe structure (never single-tick flips). Optimal profit timeframes: <strong>15m</strong> (Intraday) &amp; <strong>1h</strong> (High-Profit Swings).
          </span>
        </div>
        <div className="text-[11px] text-slate-500 shrink-0">Source: {priceSource}</div>
      </div>
    </div>
  );
};
