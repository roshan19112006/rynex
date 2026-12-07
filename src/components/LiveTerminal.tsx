'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef, memo } from 'react';
import {
  TrendingUp,
  TrendingDown,
  MinusCircle,
  Clock,
  Sparkles,
  RefreshCw,
  Target,
  Crosshair,
  ShieldAlert,
  ArrowRight,
  Lock,
  AlertTriangle,
  Zap,
  Info,
  Activity,
  History,
  CheckCircle2,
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
  SUPPORTED_TIMEFRAMES,
  LockedSignalPrediction,
  LiveDivergenceAlert,
  evaluateLiveDivergence,
} from '@/lib/technical-engine';
import {
  getClientActiveLockedSignal,
  saveClientLockedSignal,
  loadClientSignalHistory,
} from '@/lib/storage';
import { TradingViewChartWidget } from './TradingViewChartWidget';

interface LiveTerminalProps {
  onCaptureScreenshotForAI?: (instrument: string, timeframe?: string) => void;
  externalSymbol?: string;
  externalTimeframe?: string;
  liveQuotes?: LiveMarketQuote[];
}

const CATEGORY_FILTER_OPTIONS: Array<{ id: MarketCategoryFilter; label: string }> = [
  { id: 'All', label: 'All Markets' },
  { id: 'Forex', label: 'Forex' },
  { id: 'Metals', label: 'Gold, Silver & Oil' },
  { id: 'Cryptocurrency', label: 'Crypto' },
  { id: 'Stocks', label: 'Stocks & Indices' },
];

const CHART_INDICATORS = [
  { id: 'STD;EMA', label: 'EMA', desc: 'Trend & Dynamic Support' },
  { id: 'STD;RSI', label: 'RSI (14)', desc: 'Momentum / Overbought' },
  { id: 'STD;MACD', label: 'MACD', desc: 'Trend Shift & Divergence' },
  { id: 'STD;Bollinger_Bands', label: 'Bollinger Bands', desc: 'Volatility Squeeze' },
  { id: 'STD;Supertrend', label: 'Supertrend', desc: 'Clear Trailing Trend Flip' },
  { id: 'STD;Stochastic', label: 'Stochastic', desc: 'Entry Timing' },
  { id: 'STD;VWAP', label: 'VWAP', desc: 'Intraday Institutional Fair Value' },
] as const;

const CORE_STUDIES: string[] = ['STD;EMA', 'STD;RSI', 'STD;MACD'];
const SCALP_STUDIES: string[] = ['STD;EMA', 'STD;Bollinger_Bands', 'STD;Stochastic'];

function formatCountdown(msRemaining: number): string {
  if (msRemaining <= 0) return '00:00:00';
  const totalSecs = Math.floor(msRemaining / 1000);
  const days = Math.floor(totalSecs / 86400);
  const hrs = Math.floor((totalSecs % 86400) / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;
  if (days >= 1) {
    return `${days}d ${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m`;
  }
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

function formatWindowDate(iso: string, isLongTerm: boolean): string {
  if (!isLongTerm) return iso.substring(11, 19) + ' UTC';
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: '2-digit', timeZone: 'UTC' }) + ' ' + iso.substring(11, 16) + ' UTC';
}

// Isolated 1-second timer component so TradingView chart never re-renders every second
const SignalCountdownTimer = memo(function SignalCountdownTimer({
  startTime,
  expiryTime,
  nextAnalysisTime,
  horizonType,
  onExpired,
}: {
  startTime: string;
  expiryTime: string;
  nextAnalysisTime: string;
  horizonType?: 'Intraday' | 'Long-Term';
  onExpired: () => void;
}) {
  const [remainingMs, setRemainingMs] = useState<number>(() =>
    Math.max(0, Date.parse(expiryTime) - Date.now())
  );
  const expiredFiredRef = useRef<string | null>(null);

  useEffect(() => {
    const expiryMs = Date.parse(expiryTime);
    const tick = () => {
      const diff = Math.max(0, expiryMs - Date.now());
      setRemainingMs(diff);
      if (diff === 0 && expiredFiredRef.current !== expiryTime) {
        expiredFiredRef.current = expiryTime;
        onExpired();
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [expiryTime, onExpired]);

  const isActive = remainingMs > 0;
  const isLong = horizonType === 'Long-Term';
  const startUtc = formatWindowDate(startTime, isLong);
  const expiryUtc = formatWindowDate(nextAnalysisTime, isLong);

  return (
    <div className="flex flex-wrap items-center gap-3 text-xs">
      <div
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-bold border ${
          isActive
            ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
            : 'bg-amber-950/60 border-amber-500/40 text-amber-300'
        }`}
      >
        <span
          className={`w-2 h-2 rounded-full ${
            isActive ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
          }`}
        />
        <span>{isActive ? 'ACTIVE • LOCKED' : 'EXPIRED'}</span>
      </div>

      <div className="px-2.5 py-1 rounded-lg bg-slate-950/90 border border-slate-800 font-mono flex items-center gap-1.5">
        <Clock className="w-3.5 h-3.5 text-cyan-400" />
        <span className="text-slate-400">Expires in:</span>
        <span className="text-white font-extrabold">{formatCountdown(remainingMs)}</span>
      </div>

      <div className="text-[11px] font-mono text-slate-400 flex items-center gap-2">
        <span>Start: {startUtc}</span>
        <span>•</span>
        <span>Next Analysis: {expiryUtc}</span>
      </div>
    </div>
  );
});

export const LiveTerminal: React.FC<LiveTerminalProps> = ({
  onCaptureScreenshotForAI,
  externalSymbol,
  externalTimeframe,
  liveQuotes = [],
}) => {
  const [categoryFilter, setCategoryFilter] = useState<MarketCategoryFilter>('All');
  const [selectedSpec, setSelectedSpec] = useState<MarketInstrumentSpec>(MARKET_INSTRUMENTS[0]);
  // Default to 1D (1 Day Long-Term Swing) while keeping all 9 intraday & long-term horizons selectable
  const [selectedTf, setSelectedTf] = useState(SUPPORTED_TIMEFRAMES[6]);
  const [livePrice, setLivePrice] = useState<number>(MARKET_INSTRUMENTS[0].fallbackPrice);
  const [isLoadingSignal, setIsLoadingSignal] = useState(false);

  const [lockedSignal, setLockedSignal] = useState<LockedSignalPrediction | null>(null);
  const [divergence, setDivergence] = useState<LiveDivergenceAlert | null>(null);
  const [signalHistory, setSignalHistory] = useState<LockedSignalPrediction[]>([]);
  const [showReasoningDetails, setShowReasoningDetails] = useState(true);
  const [activeStudies, setActiveStudies] = useState<string[]>(CORE_STUDIES);

  const toggleStudy = useCallback((studyId: string) => {
    setActiveStudies((prev) =>
      prev.includes(studyId) ? prev.filter((id) => id !== studyId) : [...prev, studyId]
    );
  }, []);

  const activePreset = useMemo(() => {
    const matchSet = (target: string[]) =>
      activeStudies.length === target.length && target.every((id) => activeStudies.includes(id));
    if (matchSet(CORE_STUDIES)) return 'core';
    if (matchSet(SCALP_STUDIES)) return 'scalp';
    if (activeStudies.length === 0) return 'clean';
    return 'custom';
  }, [activeStudies]);

  const inFlightPairRef = useRef<string | null>(null);

  // Sync external symbol / timeframe clicks
  useEffect(() => {
    if (!externalSymbol) return;
    const found = findInstrumentSpec(externalSymbol);
    if (found) {
      setCategoryFilter(found.category);
      setSelectedSpec(found);
      if (externalTimeframe) {
        const tfFound = SUPPORTED_TIMEFRAMES.find((t) => t.id === externalTimeframe);
        if (tfFound) setSelectedTf(tfFound);
      }
    }
  }, [externalSymbol, externalTimeframe]);

  // Load saved signal history on mount
  useEffect(() => {
    setSignalHistory(loadClientSignalHistory());
  }, []);

  const filteredInstruments = useMemo(() => {
    if (categoryFilter === 'All') return MARKET_INSTRUMENTS;
    return MARKET_INSTRUMENTS.filter((m) => m.category === categoryFilter);
  }, [categoryFilter]);

  const matchedQuote = useMemo(
    () => liveQuotes.find((q) => q.symbol === selectedSpec.symbol),
    [liveQuotes, selectedSpec.symbol]
  );

  // Update live price ticker + check divergence WITHOUT mutating lockedSignal
  useEffect(() => {
    if (!matchedQuote) return;
    setLivePrice(matchedQuote.price);
    if (lockedSignal && lockedSignal.instrument === selectedSpec.symbol) {
      setDivergence(evaluateLiveDivergence(lockedSignal, matchedQuote.price));
    }
  }, [matchedQuote, lockedSignal, selectedSpec.symbol]);

  const loadLockedSignalForWindow = useCallback(
    async (spec: MarketInstrumentSpec, tfId: string, forceServerCheck = false) => {
      const requestTag = `${spec.symbol}::${tfId}`;

      // 1. Check client active lock first: never regenerate if current candle hasn't expired
      if (!forceServerCheck) {
        const clientActive = getClientActiveLockedSignal(spec.symbol, tfId);
        if (clientActive) {
          setLockedSignal(clientActive);
          setLivePrice((prev) => prev || clientActive.entryNumeric);
          setDivergence(evaluateLiveDivergence(clientActive, matchedQuote?.price ?? clientActive.entryNumeric));
          return;
        }
      }

      // 2. Prevent duplicate concurrent calls for the exact same (symbol, tf)
      if (inFlightPairRef.current === requestTag) return;
      inFlightPairRef.current = requestTag;
      setIsLoadingSignal(true);

      try {
        const res = await fetch(
          `/api/live-signal?instrument=${encodeURIComponent(spec.symbol)}&timeframe=${encodeURIComponent(tfId)}`,
          { cache: 'no-store' }
        );
        if (res.ok) {
          const data = await res.json();
          const sig: LockedSignalPrediction = data.activeSignal;
          saveClientLockedSignal(sig);
          setLockedSignal(sig);
          if (typeof data.livePrice === 'number') {
            setLivePrice(data.livePrice);
          }
          setDivergence(data.divergence || null);
          if (Array.isArray(data.history) && data.history.length > 0) {
            setSignalHistory((prev) => {
              const merged = [...data.history, ...prev];
              const uniq = new Map<string, LockedSignalPrediction>();
              for (const item of merged) {
                if (!uniq.has(item.lockKey)) uniq.set(item.lockKey, item);
              }
              return Array.from(uniq.values()).slice(0, 30);
            });
          } else {
            setSignalHistory(loadClientSignalHistory());
          }
        }
      } catch (e) {
        console.warn('Locked signal fetch error:', e);
      } finally {
        if (inFlightPairRef.current === requestTag) {
          inFlightPairRef.current = null;
        }
        setIsLoadingSignal(false);
      }
    },
    [matchedQuote?.price]
  );

  // Load locked prediction when symbol or timeframe changes
  useEffect(() => {
    loadLockedSignalForWindow(selectedSpec, selectedTf.id, false);
  }, [selectedSpec, selectedTf.id, loadLockedSignalForWindow]);

  // Periodically check ONLY /api/live-price while signal is locked to detect divergence warnings
  useEffect(() => {
    const checkLiveDivergence = async () => {
      if (!lockedSignal) return;
      // If locked window expired, automatically trigger next candle analysis once
      if (Date.now() >= Date.parse(lockedSignal.expiryTime)) {
        loadLockedSignalForWindow(selectedSpec, selectedTf.id, true);
        return;
      }
      try {
        const res = await fetch(
          `/api/live-price?instrument=${encodeURIComponent(selectedSpec.symbol)}`,
          { cache: 'no-store' }
        );
        if (res.ok) {
          const d = await res.json();
          if (typeof d.livePrice === 'number') {
            setLivePrice(d.livePrice);
            setDivergence(evaluateLiveDivergence(lockedSignal, d.livePrice));
          }
        }
      } catch {
        // Ignore transient network errors during divergence poll
      }
    };

    const interval = setInterval(checkLiveDivergence, 15000);
    return () => clearInterval(interval);
  }, [lockedSignal, selectedSpec, selectedTf.id, loadLockedSignalForWindow]);

  const handleTimerExpired = useCallback(() => {
    // Only fetch new analysis once candle window has genuinely expired
    loadLockedSignalForWindow(selectedSpec, selectedTf.id, true);
  }, [selectedSpec, selectedTf.id, loadLockedSignalForWindow]);

  const rec = lockedSignal?.recommendation || 'HOLD';
  const isBuy = rec === 'BUY';
  const isSell = rec === 'SELL';

  const heroBadgeStyles = isBuy
    ? 'bg-emerald-500 text-slate-950 shadow-emerald-500/30'
    : isSell
    ? 'bg-rose-500 text-white shadow-rose-500/30'
    : 'bg-slate-600 text-slate-100 shadow-slate-700/30';

  return (
    <div className="space-y-4">
      {/* Market Category Selector + All 7 Timeframes (1m, 5m, 15m, 30m, 1h, 4h, 1D) */}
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

          {/* 9 Supported Timeframes (Intraday + Long-Term 1D / 1W / 1M) */}
          <div className="flex items-center gap-1 overflow-x-auto bg-slate-950/80 p-1 rounded-xl border border-slate-800 self-start lg:self-auto">
            <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-400 px-2 py-0.5 whitespace-nowrap">
              <Clock className="w-3.5 h-3.5 text-cyan-400" />
              <span>PREDICTION TF:</span>
            </div>

            {SUPPORTED_TIMEFRAMES.map((tf) => {
              const isActive = selectedTf.id === tf.id;
              const isLongTerm = tf.horizonType === 'Long-Term';
              return (
                <button
                  key={tf.id}
                  onClick={() => setSelectedTf(tf)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1 whitespace-nowrap ${
                    isActive
                      ? isLongTerm
                        ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/30'
                        : 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                      : isLongTerm
                      ? 'bg-emerald-950/40 text-emerald-300 hover:bg-emerald-900/50 border border-emerald-800/40'
                      : tf.id === '1m'
                      ? 'bg-cyan-950/40 text-cyan-300 hover:bg-cyan-900/50 border border-cyan-800/40'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                  }`}
                  title={`${tf.label} (${tf.horizonType}) — ${tf.horizonDescription}`}
                >
                  {tf.id === '1m' && <Zap className="w-3 h-3 text-cyan-400" />}
                  <span>{tf.id}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* All Instruments Bar */}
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
              </button>
            );
          })}
        </div>
      </div>

      {/* LOCKED PREDICTION SIGNAL DASHBOARD */}
      <div className="bg-gradient-to-br from-slate-900/95 via-slate-950/95 to-slate-900/95 border border-slate-800 rounded-2xl p-5 shadow-2xl space-y-4">
        {lockedSignal ? (
          <>
            {/* Top Status Row: Lock Status, Countdown Timer, Next Analysis Time */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
              <div className="flex items-center gap-2 text-xs text-slate-300 font-semibold">
                <Lock className="w-4 h-4 text-cyan-400" />
                <span>
                  {lockedSignal.instrument} • {lockedSignal.timeframeLabel} Candle-Locked Prediction (
                  {lockedSignal.horizonDescription})
                </span>
              </div>

              <SignalCountdownTimer
                startTime={lockedSignal.startTime}
                expiryTime={lockedSignal.expiryTime}
                nextAnalysisTime={lockedSignal.nextAnalysisTime}
                horizonType={lockedSignal.horizonType}
                onExpired={handleTimerExpired}
              />
            </div>

            {/* Separate Market Condition Warning Banner (never alters original locked signal!) */}
            {divergence?.hasWarning && divergence.message && (
              <div
                className={`p-3.5 rounded-xl border flex items-start gap-2.5 text-xs ${
                  divergence.severity === 'invalidation'
                    ? 'bg-rose-950/50 border-rose-500/60 text-rose-200'
                    : divergence.severity === 'target_hit'
                    ? 'bg-emerald-950/40 border-emerald-500/50 text-emerald-200'
                    : 'bg-amber-950/50 border-amber-500/50 text-amber-200'
                }`}
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-bold uppercase tracking-wider text-[11px]">
                    Separate Live Market Warning (Original Signal Locked Until Close)
                  </div>
                  <p className="leading-relaxed">{divergence.message}</p>
                </div>
              </div>
            )}

            {/* Main Signal Display + Key Trade Parameters */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-center">
              {/* Big Hero Signal Badge & Trend */}
              <div className="xl:col-span-4 flex items-center gap-4">
                <div
                  className={`px-6 py-4 rounded-2xl shadow-xl flex flex-col items-center justify-center min-w-[130px] ${heroBadgeStyles}`}
                >
                  <div className="flex items-center gap-1.5 text-2xl font-black tracking-wide">
                    {isBuy && <TrendingUp className="w-6 h-6" />}
                    {isSell && <TrendingDown className="w-6 h-6" />}
                    {!isBuy && !isSell && <MinusCircle className="w-6 h-6" />}
                    <span>{lockedSignal.recommendation}</span>
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-widest opacity-80 mt-0.5">
                    {lockedSignal.timeframeLabel} Lock
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="text-xs text-slate-400">
                    Live Price:{' '}
                    <span className="font-mono font-bold text-white text-sm">
                      {formatMarketPrice(livePrice, selectedSpec.decimals, selectedSpec.unitPrefix ?? '')}
                    </span>
                  </div>
                  <div className="text-xs text-slate-400">
                    Trend / Macro:{' '}
                    <span
                      className={`font-bold ${
                        lockedSignal.marketTrend === 'Bullish'
                          ? 'text-emerald-400'
                          : lockedSignal.marketTrend === 'Bearish'
                          ? 'text-rose-400'
                          : 'text-amber-300'
                      }`}
                    >
                      {lockedSignal.marketTrend}
                    </span>
                    <span className="text-slate-500"> / </span>
                    <span
                      className={`font-semibold ${
                        lockedSignal.macroTrend === 'Bullish'
                          ? 'text-emerald-300'
                          : lockedSignal.macroTrend === 'Bearish'
                          ? 'text-rose-300'
                          : 'text-slate-300'
                      }`}
                    >
                      {lockedSignal.macroTrend} Macro
                    </span>
                  </div>
                  <div className="text-xs text-slate-400">
                    Alignment Score:{' '}
                    <span className="font-mono font-bold text-cyan-300">
                      {lockedSignal.confidenceScore}%
                    </span>
                    <span className="block text-[10px] text-slate-500">
                      (Indicator alignment — not win probability)
                    </span>
                  </div>
                </div>
              </div>

              {/* Execution Prices Grid */}
              <div className="xl:col-span-6 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="p-3 rounded-xl bg-slate-950/90 border border-slate-800">
                  <span className="text-[10px] font-semibold text-blue-400 flex items-center gap-1">
                    <Crosshair className="w-3 h-3" /> Entry Price
                  </span>
                  <span className="font-mono text-sm font-bold text-white mt-1 block">
                    {lockedSignal.entryPrice}
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-slate-950/90 border border-rose-900/40">
                  <span className="text-[10px] font-semibold text-rose-400 flex items-center gap-1">
                    <ShieldAlert className="w-3 h-3" /> Stop Loss
                  </span>
                  <span
                    className={`font-mono font-bold text-rose-400 mt-1 block leading-snug break-words ${
                      lockedSignal.recommendation === 'HOLD' ? 'text-xs' : 'text-sm'
                    }`}
                    title={lockedSignal.stopLoss}
                  >
                    {lockedSignal.stopLoss}
                  </span>
                  {lockedSignal.riskPercent !== null && (
                    <span className="text-[10px] font-mono text-rose-500/80">-{lockedSignal.riskPercent}% risk</span>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-slate-950/90 border border-emerald-900/40">
                  <span className="text-[10px] font-semibold text-emerald-400 flex items-center gap-1">
                    <Target className="w-3 h-3" /> Target Price
                  </span>
                  <span
                    className={`font-mono font-bold text-emerald-400 mt-1 block leading-snug break-words ${
                      lockedSignal.recommendation === 'HOLD' ? 'text-xs' : 'text-sm'
                    }`}
                    title={lockedSignal.targetPrice}
                  >
                    {lockedSignal.targetPrice}
                  </span>
                  {lockedSignal.rewardPercent !== null && (
                    <span className="text-[10px] font-mono text-emerald-500/80">
                      +{lockedSignal.rewardPercent}% target
                    </span>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-blue-950/30 border border-blue-900/40">
                  <span className="text-[10px] font-semibold text-cyan-300 flex items-center gap-1">
                    <Zap className="w-3 h-3" /> Risk / Reward
                  </span>
                  <span
                    className={`font-mono font-extrabold text-cyan-200 mt-1 block leading-snug break-words ${
                      lockedSignal.recommendation === 'HOLD' ? 'text-xs' : 'text-sm'
                    }`}
                    title={lockedSignal.riskToReward}
                  >
                    {lockedSignal.riskToReward}
                  </span>
                  {lockedSignal.tp2Numeric !== null && (
                    <span className="text-[10px] font-mono text-slate-400 block truncate">
                      TP2: {lockedSignal.targetPrice2}
                    </span>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="xl:col-span-2 flex xl:flex-col items-stretch gap-2">
                <button
                  type="button"
                  onClick={() => setShowReasoningDetails((v) => !v)}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition flex items-center justify-center gap-1.5"
                >
                  <Activity className="w-3.5 h-3.5 text-cyan-400" />
                  <span>{showReasoningDetails ? 'Hide Analysis' : 'Show Analysis'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (onCaptureScreenshotForAI) {
                      onCaptureScreenshotForAI(selectedSpec.symbol, selectedTf.id);
                    }
                  }}
                  className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-md shadow-blue-600/30 transition flex items-center justify-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5 text-yellow-300" />
                  <span>Vision Chart</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Detailed Indicators & AI Reasoning Panel */}
            {showReasoningDetails && (
              <div className="pt-4 border-t border-slate-800/80 space-y-3">
                {/* All Required Real Indicators Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-[11px]">
                  <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                    <span className="text-slate-400 block">RSI (14)</span>
                    <span className="font-mono font-bold text-white">{lockedSignal.indicators.rsi14}</span>
                    <span className="text-[10px] text-cyan-400 block">{lockedSignal.indicators.rsiState}</span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                    <span className="text-slate-400 block">MACD (12,26,9)</span>
                    <span className="font-mono font-bold text-white">{lockedSignal.indicators.macdBias}</span>
                    <span className="text-[10px] font-mono text-slate-400 block">
                      H: {lockedSignal.indicators.macdHistogram}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                    <span className="text-slate-400 block">EMA 9 / 21</span>
                    <span className="font-mono font-bold text-slate-200 block truncate">
                      {lockedSignal.indicators.ema9}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400 block truncate">
                      {lockedSignal.indicators.ema21}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                    <span className="text-slate-400 block">EMA 50 / 200</span>
                    <span className="font-mono font-bold text-slate-200 block truncate">
                      {lockedSignal.indicators.ema50}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400 block truncate">
                      {lockedSignal.indicators.ema200 !== null ? lockedSignal.indicators.ema200 : 'N/A (<200)'}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                    <span className="text-slate-400 block">Support S1 / S2</span>
                    <span className="font-mono font-bold text-emerald-300 block truncate">
                      {lockedSignal.indicators.supportZones[0]}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400 block truncate">
                      {lockedSignal.indicators.supportZones[1] &&
                      lockedSignal.indicators.supportZones[1] !== lockedSignal.indicators.supportZones[0]
                        ? lockedSignal.indicators.supportZones[1]
                        : '—'}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                    <span className="text-slate-400 block">Resistance R1 / R2</span>
                    <span className="font-mono font-bold text-rose-300 block truncate">
                      {lockedSignal.indicators.resistanceZones[0]}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400 block truncate">
                      {lockedSignal.indicators.resistanceZones[1] &&
                      lockedSignal.indicators.resistanceZones[1] !== lockedSignal.indicators.resistanceZones[0]
                        ? lockedSignal.indicators.resistanceZones[1]
                        : '—'}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                    <span className="text-slate-400 block">Candlestick</span>
                    <span className="font-semibold text-white block line-clamp-2" title={lockedSignal.indicators.candlestickPattern}>
                      {lockedSignal.indicators.candlestickPattern}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                    <span className="text-slate-400 block">ATR &amp; Volume</span>
                    <span className="font-mono font-bold text-white block">
                      ATR {lockedSignal.indicators.atrPercent}%
                    </span>
                    <span className="text-[10px] text-slate-400 block truncate" title={lockedSignal.indicators.volume.summary}>
                      {lockedSignal.indicators.volatilityRegime} ATR • {lockedSignal.indicators.volume.available ? `${lockedSignal.indicators.volume.ratio}x Vol` : 'No Vol'}
                    </span>
                  </div>
                </div>

                {/* Extra High-Utility Indicators Row (ADX Trend Strength, Bollinger Bands, Floor Pivots) */}
                {(lockedSignal.indicators.adx ||
                  lockedSignal.indicators.bollingerBands ||
                  lockedSignal.indicators.pivotPoints) && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                    {lockedSignal.indicators.adx && (
                      <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-2">
                        <div>
                          <span className="text-slate-400 block">ADX (14) Trend Power</span>
                          <span className="font-mono font-bold text-white">
                            ADX {lockedSignal.indicators.adx.adx14} •{' '}
                            <span
                              className={
                                lockedSignal.indicators.adx.trendQuality === 'Strong Trend'
                                  ? 'text-emerald-400'
                                  : lockedSignal.indicators.adx.trendQuality === 'Developing'
                                  ? 'text-cyan-400'
                                  : 'text-amber-300'
                              }
                            >
                              {lockedSignal.indicators.adx.trendQuality}
                            </span>
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-slate-400">
                          +DI {lockedSignal.indicators.adx.plusDI} / -DI {lockedSignal.indicators.adx.minusDI}
                        </span>
                      </div>
                    )}

                    {lockedSignal.indicators.bollingerBands && (
                      <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-2">
                        <div>
                          <span className="text-slate-400 block">Bollinger Bands (20, 2)</span>
                          <span className="font-mono font-bold text-cyan-300">
                            {lockedSignal.indicators.bollingerBands.position}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-slate-400 text-right">
                          U: {lockedSignal.indicators.bollingerBands.upper}
                          <br />
                          L: {lockedSignal.indicators.bollingerBands.lower}
                        </span>
                      </div>
                    )}

                    {lockedSignal.indicators.pivotPoints && (
                      <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-2">
                        <div>
                          <span className="text-slate-400 block">Floor Pivot Levels</span>
                          <span className="font-mono font-bold text-white">
                            PP {lockedSignal.indicators.pivotPoints.pp}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-slate-400 text-right">
                          <span className="text-rose-300">R1: {lockedSignal.indicators.pivotPoints.r1}</span>
                          <br />
                          <span className="text-emerald-300">S1: {lockedSignal.indicators.pivotPoints.s1}</span>
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* AI Reasoning & Risk Non-Guarantee Box */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 text-xs">
                  <div className="lg:col-span-2 p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
                    <div className="font-bold text-slate-200 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Detailed AI Technical Reasoning ({lockedSignal.candlesAnalyzed} Completed Candles)</span>
                    </div>
                    <p className="text-slate-300 leading-relaxed">{lockedSignal.reasoning.summary}</p>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      <strong>Structure &amp; Trend:</strong> {lockedSignal.reasoning.trendAnalysis}
                    </p>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      <strong>Candles &amp; Levels:</strong> {lockedSignal.reasoning.candlestickAndSR}
                    </p>
                    <p className="text-[11px] text-amber-300/90 leading-relaxed">
                      <strong>Conflict Check:</strong> {lockedSignal.reasoning.conflictCheck}
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-amber-950/20 border border-amber-800/40 space-y-1.5">
                    <div className="font-bold text-amber-300 flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>Risk Management Disclaimer</span>
                    </div>
                    <p className="text-[11px] text-amber-200/80 leading-relaxed">
                      {lockedSignal.riskWarning}
                    </p>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      {lockedSignal.confidenceNote}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="py-5 flex items-center justify-center gap-2 text-xs text-slate-400">
            <RefreshCw className={`w-4 h-4 text-cyan-400 ${isLoadingSignal ? 'animate-spin' : ''}`} />
            <span>
              Evaluating completed candles for {selectedSpec.symbol} ({selectedTf.label}) &amp; locking timeframe prediction...
            </span>
          </div>
        )}
      </div>

      {/* Interactive Useful Chart Indicators Bar */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1 flex items-center gap-1">
            <Activity className="w-3.5 h-3.5 text-emerald-400" />
            Chart Indicators:
          </span>
          {CHART_INDICATORS.map((ind) => {
            const enabled = activeStudies.includes(ind.id);
            return (
              <button
                key={ind.id}
                type="button"
                onClick={() => toggleStudy(ind.id)}
                title={ind.desc}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
                  enabled
                    ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                    : 'bg-slate-950/70 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                {enabled ? '✓ ' : '+ '}
                {ind.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setActiveStudies(CORE_STUDIES)}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
              activePreset === 'core'
                ? 'bg-blue-600/30 border-blue-500 text-blue-200'
                : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
            }`}
          >
            Core (EMA + RSI + MACD)
          </button>
          <button
            type="button"
            onClick={() => setActiveStudies(SCALP_STUDIES)}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
              activePreset === 'scalp'
                ? 'bg-blue-600/30 border-blue-500 text-blue-200'
                : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
            }`}
          >
            Scalp (EMA + BB + Stoch)
          </button>
          <button
            type="button"
            onClick={() => setActiveStudies([])}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
              activePreset === 'clean'
                ? 'bg-blue-600/30 border-blue-500 text-blue-200'
                : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            Clean
          </button>
        </div>
      </div>

      {/* Main TradingView Terminal Widget with Multi-Indicator Studies */}
      <div className="h-[620px] rounded-2xl overflow-hidden border border-slate-800 bg-[#0d1117] relative shadow-2xl">
        <TradingViewChartWidget
          symbol={selectedSpec.tvSymbol}
          interval={selectedTf.tvInterval}
          studies={activeStudies}
        />
      </div>

      {/* Locked Prediction Signal History Table */}
      <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-cyan-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Timeframe Signal History (Locked Predictions)
            </h3>
          </div>
          <span className="text-[11px] text-slate-400 font-mono">{signalHistory.length} Saved</span>
        </div>

        {signalHistory.length === 0 ? (
          <p className="text-xs text-slate-500">No historical predictions logged yet in this session.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                  <th className="py-2 pr-3">Instrument</th>
                  <th className="py-2 pr-3">TF</th>
                  <th className="py-2 pr-3">Signal</th>
                  <th className="py-2 pr-3">Trend</th>
                  <th className="py-2 pr-3">Entry</th>
                  <th className="py-2 pr-3">Target</th>
                  <th className="py-2 pr-3">Stop Loss</th>
                  <th className="py-2 pr-3">Window (UTC)</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {signalHistory.slice(0, 10).map((item) => {
                  const expired = Date.now() >= Date.parse(item.expiryTime);
                  return (
                    <tr key={item.lockKey} className="hover:bg-slate-950/50">
                      <td className="py-2 pr-3 font-mono font-bold text-white">{item.instrument}</td>
                      <td className="py-2 pr-3 font-mono text-cyan-300">{item.timeframe}</td>
                      <td className="py-2 pr-3">
                        <span
                          className={`px-2 py-0.5 rounded font-black text-[10px] ${
                            item.recommendation === 'BUY'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : item.recommendation === 'SELL'
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-slate-700 text-slate-200'
                          }`}
                        >
                          {item.recommendation}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-slate-300">{item.marketTrend}</td>
                      <td className="py-2 pr-3 font-mono text-slate-200">{item.entryPrice}</td>
                      <td className="py-2 pr-3 font-mono text-emerald-400">{item.targetPrice}</td>
                      <td className="py-2 pr-3 font-mono text-rose-400">{item.stopLoss}</td>
                      <td className="py-2 pr-3 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                        {item.horizonType === 'Long-Term' || item.timeframe === '1D' || item.timeframe === '1W' || item.timeframe === '1M'
                          ? `${item.startTime.slice(5, 10)} → ${item.expiryTime.slice(5, 10)}`
                          : `${item.startTime.substring(11, 16)} → ${item.expiryTime.substring(11, 16)}`}
                      </td>
                      <td className="py-2">
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            expired ? 'bg-slate-800 text-slate-400' : 'bg-emerald-950 text-emerald-300 border border-emerald-700/40'
                          }`}
                        >
                          {expired ? 'EXPIRED' : 'ACTIVE'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Footer Info */}
      <div className="p-3 bg-slate-900/60 border border-slate-800/80 rounded-xl flex items-center gap-2 text-xs text-slate-400">
        <Info className="w-4 h-4 text-cyan-400 shrink-0" />
        <span>
          Signals lock strictly to the selected timeframe&apos;s candle close ({selectedTf.label}) and are only refreshed when the prediction window expires. Live price divergence issues a separate warning without changing your active locked prediction.
        </span>
      </div>
    </div>
  );
};
