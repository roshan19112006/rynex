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
  Activity,
  History,
  Wifi,
  WifiOff,
  Cpu,
} from 'lucide-react';
import {
  MARKET_INSTRUMENTS,
  MarketInstrumentSpec,
  MarketCategoryFilter,
  LiveMarketQuote,
  PredictionHorizon,
  SUPPORTED_HORIZONS,
  formatMarketPrice,
  findInstrumentSpec,
} from '@/lib/markets';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { STRATEGY_OPTIONS, StrategyEvalSnapshot, StrategyMode } from '@/lib/strategies';
import { TradingViewChartWidget } from './TradingViewChartWidget';

export interface BackendSignalRecord {
  id: string;
  symbol: string;
  horizon: PredictionHorizon;
  signal: 'BUY' | 'SELL' | 'HOLD';
  entry_price: number | null;
  stop_loss: number | null;
  take_profit: number | null;
  risk_reward_ratio: number | null;
  atr_value: number | null;
  spread_pips: number | null;
  model_probability: number;
  confidence_pct: number;
  model_version: string;
  reasoning: string;
  hold_reason: string | null;
  indicator_snapshot: {
    candle_time?: string;
    ema_9?: number;
    ema_20?: number;
    ema_50?: number;
    ema_200?: number | null;
    rsi_14?: number;
    macd_line?: number;
    macd_signal?: number;
    macd_hist?: number;
    atr_14?: number;
    atr_pct?: number;
    bb_upper?: number;
    bb_middle?: number;
    bb_lower?: number;
    bb_position?: string;
    stoch_rsi_k?: number;
    stoch_rsi_d?: number;
    vwap?: number | null;
    support_level?: number;
    resistance_level?: number;
    momentum_pct?: number;
    volatility_regime?: string;
    candle_pattern?: string;
    trend?: string;
    strategy?: StrategyEvalSnapshot;
  };
  data_timestamp: string;
  published_at: string;
  expires_at: string;
  outcome_status: 'ACTIVE' | 'EXPIRED' | 'TARGET HIT' | 'STOP-LOSS HIT' | 'INVALIDATED';
}

interface SignalOutcomeSummary {
  signal_id: string;
  symbol: string;
  horizon: string;
  signal: 'BUY' | 'SELL' | 'HOLD';
  status: string;
  entry_price: number | null;
  stop_loss: number | null;
  take_profit: number | null;
  net_r_multiple: number | null;
  model_version: string;
  published_at: string;
}

interface LiveTerminalProps {
  onCaptureScreenshotForAI?: (instrument: string, timeframe?: string) => void;
  externalSymbol?: string;
  externalTimeframe?: string;
  liveQuotes?: LiveMarketQuote[];
  lastMarketsSync?: string | null;
  marketsError?: string | null;
  onRefreshMarkets?: () => void;
}

const CATEGORY_FILTER_OPTIONS: Array<{ id: MarketCategoryFilter; label: string }> = [
  { id: 'All', label: 'All Supported (8)' },
  { id: 'Forex', label: 'Forex (5)' },
  { id: 'Metals', label: 'Gold (1)' },
  { id: 'Cryptocurrency', label: 'Crypto (2)' },
];

const CHART_INDICATORS = [
  { id: 'STD;EMA', label: 'EMA', desc: 'Trend Overlay' },
  { id: 'STD;RSI', label: 'RSI (14)', desc: 'Momentum' },
  { id: 'STD;MACD', label: 'MACD', desc: 'Trend & Momentum' },
  { id: 'STD;Bollinger_Bands', label: 'Bollinger Bands', desc: 'Volatility' },
  { id: 'STD;Supertrend', label: 'Supertrend', desc: 'Trailing Stop' },
  { id: 'STD;Stochastic', label: 'Stochastic', desc: 'Timing' },
  { id: 'STD;VWAP', label: 'VWAP', desc: 'Session Fair Value' },
] as const;

const CORE_STUDIES: string[] = ['STD;EMA', 'STD;RSI', 'STD;MACD'];
const SCALP_STUDIES: string[] = ['STD;EMA', 'STD;Bollinger_Bands', 'STD;Stochastic'];

function formatCountdown(msRemaining: number): string {
  if (msRemaining <= 0) return '00:00';
  const totalSecs = Math.floor(msRemaining / 1000);
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function horizonToTvInterval(h: PredictionHorizon): string {
  if (h === '15m') return '15';
  if (h === '10m') return '10';
  return '5';
}

const SignalCountdownTimer = memo(function SignalCountdownTimer({
  publishedAt,
  expiresAt,
  onExpired,
}: {
  publishedAt: string;
  expiresAt: string;
  onExpired: () => void;
}) {
  const [remainingMs, setRemainingMs] = useState<number>(() =>
    Math.max(0, Date.parse(expiresAt) - Date.now())
  );
  const firedRef = useRef<string | null>(null);

  useEffect(() => {
    const expMs = Date.parse(expiresAt);
    const tick = () => {
      const diff = Math.max(0, expMs - Date.now());
      setRemainingMs(diff);
      if (diff === 0 && firedRef.current !== expiresAt) {
        firedRef.current = expiresAt;
        onExpired();
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [expiresAt, onExpired]);

  const isActive = remainingMs > 0;
  return (
    <div className="flex flex-wrap items-center gap-2.5 text-xs">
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
        <span>{isActive ? 'ACTIVE • IMMUTABLE' : 'WINDOW EXPIRED'}</span>
      </div>

      <div className="px-2.5 py-1 rounded-lg bg-slate-950/90 border border-slate-800 font-mono flex items-center gap-1.5">
        <Clock className="w-3.5 h-3.5 text-cyan-400" />
        <span className="text-slate-400">Expires in:</span>
        <span className="text-white font-extrabold">{formatCountdown(remainingMs)}</span>
      </div>

      <div className="text-[11px] font-mono text-slate-400">
        Published: {new Date(publishedAt).toISOString().substring(11, 19)} UTC
      </div>
    </div>
  );
});

export const LiveTerminal: React.FC<LiveTerminalProps> = ({
  onCaptureScreenshotForAI,
  externalSymbol,
  externalTimeframe,
  liveQuotes = [],
  lastMarketsSync,
  marketsError,
  onRefreshMarkets,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<MarketCategoryFilter>('All');
  const [selectedSpec, setSelectedSpec] = useState<MarketInstrumentSpec>(MARKET_INSTRUMENTS[0]);
  const [selectedHorizon, setSelectedHorizon] = useState<PredictionHorizon>('5m');
  const [selectedStrategy, setSelectedStrategy] = useState<StrategyMode>('auto');
  const [signalsByHorizon, setSignalsByHorizon] = useState<
    Partial<Record<PredictionHorizon, BackendSignalRecord>>
  >({});
  const [signalHistory, setSignalHistory] = useState<SignalOutcomeSummary[]>([]);
  const [backendConnected, setBackendConnected] = useState<boolean>(true);
  const [backendNotice, setBackendNotice] = useState<string | null>(null);
  const [isLoadingSignal, setIsLoadingSignal] = useState<boolean>(true);
  const [signalError, setSignalError] = useState<string | null>(null);
  const [activeStudies, setActiveStudies] = useState<string[]>(CORE_STUDIES);

  useEffect(() => {
    if (externalSymbol) {
      const found = findInstrumentSpec(externalSymbol);
      if (found) setSelectedSpec(found);
    }
    if (externalTimeframe && (externalTimeframe === '5m' || externalTimeframe === '10m' || externalTimeframe === '15m')) {
      setSelectedHorizon(externalTimeframe);
    }
  }, [externalSymbol, externalTimeframe]);

  const filteredInstruments = useMemo(() => {
    if (categoryFilter === 'All') return MARKET_INSTRUMENTS;
    return MARKET_INSTRUMENTS.filter((item) => item.category === categoryFilter);
  }, [categoryFilter]);

  const activeQuote = useMemo(
    () => liveQuotes.find((q) => q.symbol === selectedSpec.symbol) || null,
    [liveQuotes, selectedSpec.symbol]
  );

  const connectedCount = useMemo(
    () => liveQuotes.filter((q) => q.connectionStatus === 'CONNECTED').length,
    [liveQuotes]
  );

  const fetchSignalsAndHistory = useCallback(async () => {
    setIsLoadingSignal(true);
    setSignalError(null);
    try {
      const [sigRes, histRes] = await Promise.all([
        fetch(
          `/api/signals?symbol=${encodeURIComponent(selectedSpec.symbol)}&strategy=${encodeURIComponent(selectedStrategy)}`,
          { cache: 'no-store' }
        ),
        fetch(
          `/api/signals/history?symbol=${encodeURIComponent(selectedSpec.symbol)}&limit=12`,
          { cache: 'no-store' }
        ),
      ]);

      if (!sigRes.ok) {
        throw new Error(`Signal endpoint returned HTTP ${sigRes.status}`);
      }
      const sigJson = await sigRes.json();
      setSignalsByHorizon(sigJson.signals || {});
      setBackendConnected(sigJson.backend_connected !== false);
      setBackendNotice(sigJson.backend_notice || null);

      if (histRes.ok) {
        const histJson = await histRes.json();
        setSignalHistory(Array.isArray(histJson.history) ? histJson.history : []);
      }
    } catch (err: unknown) {
      setSignalError(err instanceof Error ? err.message : 'Unable to fetch signal state.');
    } finally {
      setIsLoadingSignal(false);
    }
  }, [selectedSpec.symbol, selectedStrategy]);

  useEffect(() => {
    fetchSignalsAndHistory();
    const timer = setInterval(fetchSignalsAndHistory, 15_000);
    return () => clearInterval(timer);
  }, [fetchSignalsAndHistory]);

  // Live Supabase Realtime listener when configured
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    const channel = supabase
      .channel(`terminal_${selectedSpec.symbol.replace('/', '_')}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'signals' }, () => {
        fetchSignalsAndHistory();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'signal_outcomes' }, () => {
        fetchSignalsAndHistory();
      })
      .subscribe();
    return () => {
      supabase?.removeChannel(channel);
    };
  }, [selectedSpec.symbol, fetchSignalsAndHistory]);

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

  const activeSignal = signalsByHorizon[selectedHorizon] || null;
  const ind = activeSignal?.indicator_snapshot || {};
  const fmtNum = (val: number | null | undefined) =>
    val === null || val === undefined || !Number.isFinite(val)
      ? '—'
      : formatMarketPrice(val, selectedSpec.decimals, selectedSpec.unitPrefix);

  const signalTheme = (sig?: 'BUY' | 'SELL' | 'HOLD') => {
    if (sig === 'BUY') {
      return {
        border: 'border-emerald-500/60',
        bg: 'bg-emerald-950/35',
        badge: 'bg-emerald-500 text-slate-950',
        icon: <TrendingUp className="w-6 h-6" />,
      };
    }
    if (sig === 'SELL') {
      return {
        border: 'border-rose-500/60',
        bg: 'bg-rose-950/35',
        badge: 'bg-rose-500 text-white',
        icon: <TrendingDown className="w-6 h-6" />,
      };
    }
    return {
      border: 'border-amber-500/50',
      bg: 'bg-amber-950/20',
      badge: 'bg-amber-400 text-slate-950',
      icon: <MinusCircle className="w-6 h-6" />,
    };
  };

  const theme = signalTheme(activeSignal?.signal);

  return (
    <div className="space-y-4">
      {/* Top Instrument, Horizon & Connection Controls */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Category Filter */}
          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORY_FILTER_OPTIONS.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setCategoryFilter(cat.id);
                  const first =
                    cat.id === 'All'
                      ? MARKET_INSTRUMENTS[0]
                      : MARKET_INSTRUMENTS.find((m) => m.category === cat.id);
                  if (first) setSelectedSpec(first);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                  categoryFilter === cat.id
                    ? 'bg-blue-600/30 border-blue-500 text-blue-200'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Connection Status, Price & Refresh */}
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <div
              className={`px-2.5 py-1 rounded-lg border font-mono text-[11px] flex items-center gap-1.5 ${
                connectedCount > 0
                  ? 'bg-emerald-950/50 border-emerald-700/50 text-emerald-300'
                  : 'bg-amber-950/50 border-amber-700/50 text-amber-300'
              }`}
            >
              {connectedCount > 0 ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              <span>
                {connectedCount > 0
                  ? `Connected (${connectedCount}/8)`
                  : 'DATA UNAVAILABLE (0/8)'}
              </span>
            </div>

            <div className="px-3 py-1 rounded-lg bg-slate-950 border border-slate-800 font-mono">
              <span className="text-slate-400 mr-2">{selectedSpec.symbol}:</span>
              <span
                className={`font-extrabold ${
                  activeQuote?.price !== null && activeQuote?.price !== undefined
                    ? 'text-white'
                    : 'text-amber-300'
                }`}
              >
                {activeQuote?.price !== null && activeQuote?.price !== undefined
                  ? formatMarketPrice(activeQuote.price, selectedSpec.decimals, selectedSpec.unitPrefix)
                  : 'DATA UNAVAILABLE'}
              </span>
              {activeQuote?.spreadPips !== null && activeQuote?.spreadPips !== undefined && (
                <span className="text-[10px] text-cyan-300 ml-2">
                  Spread: {activeQuote.spreadPips}p
                </span>
              )}
            </div>

            <span className="text-[11px] font-mono text-slate-400">
              Updated: {lastMarketsSync ? new Date(lastMarketsSync).toISOString().substring(11, 19) + ' UTC' : 'Pending'}
            </span>

            <button
              type="button"
              onClick={() => {
                fetchSignalsAndHistory();
                onRefreshMarkets?.();
              }}
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
              title="Refresh quotes & signals"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingSignal ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* 8 Supported Instruments + 5m / 10m / 15m Horizon Selector */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
          <div className="flex flex-wrap items-center gap-1.5">
            {filteredInstruments.map((inst) => {
              const active = inst.symbol === selectedSpec.symbol;
              return (
                <button
                  key={inst.symbol}
                  type="button"
                  onClick={() => setSelectedSpec(inst)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold border transition ${
                    active
                      ? 'bg-blue-600 border-blue-500 text-white shadow-md shadow-blue-600/25'
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  {inst.symbol}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 p-1 rounded-xl shrink-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 px-2">
              Horizon:
            </span>
            {SUPPORTED_HORIZONS.map((tf) => {
              const active = tf.id === selectedHorizon;
              return (
                <button
                  key={tf.id}
                  type="button"
                  onClick={() => setSelectedHorizon(tf.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition ${
                    active
                      ? 'bg-cyan-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tf.id}
                </button>
              );
            })}
          </div>
        </div>

        {/* 5-Strategy Playbook Selector */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-800/80">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
            Strategy Playbook:
          </span>
          {STRATEGY_OPTIONS.map((opt) => {
            const active = opt.id === selectedStrategy;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSelectedStrategy(opt.id)}
                title={opt.shortDesc}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                  active
                    ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 shadow-sm'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Explicit Connection / Mode Banner */}
      {(marketsError || signalError || (!backendConnected && connectedCount === 0)) && (
        <div className="p-3.5 rounded-2xl bg-amber-950/35 border border-amber-700/50 text-amber-200 text-xs flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold text-amber-300">
              {signalError || marketsError || 'Live Market Data Unavailable (0/8 Connected)'}
            </p>
            <p className="text-amber-200/80 mt-0.5">
              {backendNotice ||
                'Without an active market-data feed, Rynex strictly enforces HOLD and never issues simulated BUY/SELL signals.'}
            </p>
          </div>
        </div>
      )}

      {!marketsError && !signalError && !backendConnected && connectedCount > 0 && (
        <div className="px-4 py-2.5 rounded-2xl bg-slate-900/90 border border-cyan-800/40 text-slate-300 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cpu className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>
              <strong className="text-cyan-300">1-Minute Quantitative Mode:</strong> Using completed 1m candles + technical confluence (connect <code className="text-slate-200 font-mono">RYNEX_BACKEND_URL</code> for calibrated XGBoost ML &amp; Supabase outcomes).
            </span>
          </div>
        </div>
      )}

      {/* Independent 5m / 10m / 15m Summary Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {SUPPORTED_HORIZONS.map((h) => {
          const item = signalsByHorizon[h.id];
          const isSelected = h.id === selectedHorizon;
          const badgeColor =
            item?.signal === 'BUY'
              ? 'bg-emerald-500 text-slate-950'
              : item?.signal === 'SELL'
              ? 'bg-rose-500 text-white'
              : 'bg-amber-400 text-slate-950';
          return (
            <button
              key={h.id}
              type="button"
              onClick={() => setSelectedHorizon(h.id)}
              className={`text-left p-3.5 rounded-2xl border transition ${
                isSelected
                  ? 'bg-slate-900 border-cyan-500/70 shadow-lg shadow-cyan-500/10'
                  : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-mono font-bold text-slate-300 whitespace-nowrap">
                  {selectedSpec.symbol} • {h.label}
                </span>
                <span className={`px-2 py-0.5 rounded-md text-[11px] font-black shrink-0 ${badgeColor}`}>
                  {item?.signal || 'LOADING'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 mt-2 text-[11px] font-mono text-slate-400">
                <span className="whitespace-nowrap">
                  Estimate: <strong className="text-white">{item ? `${item.confidence_pct}%` : '—'}</strong>
                </span>
                <span className="truncate max-w-[140px]">{item?.model_version || '—'}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Primary Active Signal Card */}
      <div className={`rounded-2xl border p-5 shadow-xl space-y-4 ${theme.border} ${theme.bg}`}>
        {isLoadingSignal && !activeSignal ? (
          <div className="py-8 text-center text-sm text-slate-300">
            Evaluating {selectedSpec.symbol} ({selectedHorizon}) from completed 1-minute candles...
          </div>
        ) : activeSignal ? (
          <>
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Lock className="w-4 h-4 text-cyan-400" />
                <span className="text-sm font-bold text-white">
                  {activeSignal.symbol} • {selectedHorizon} Signal
                </span>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-950/90 border border-slate-800 text-cyan-300 flex items-center gap-1">
                  <Cpu className="w-3 h-3" /> {activeSignal.model_version}
                </span>
              </div>

              <SignalCountdownTimer
                publishedAt={activeSignal.published_at}
                expiresAt={activeSignal.expires_at}
                onExpired={fetchSignalsAndHistory}
              />
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-center">
              {/* Signal Badge + Calibrated Probability */}
              <div className="xl:col-span-4 flex items-center gap-4">
                <div className={`px-5 py-3.5 rounded-2xl font-black text-2xl flex items-center gap-2 shadow-lg ${theme.badge}`}>
                  {theme.icon}
                  <span>{activeSignal.signal}</span>
                </div>
                <div className="space-y-1">
                  <div className="text-xs text-slate-300">
                    Calibrated Estimate:{' '}
                    <span className="font-mono font-extrabold text-cyan-300 text-sm">
                      {activeSignal.confidence_pct}%
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400 leading-tight">
                    Model probability estimate — informational prediction only, not a profit guarantee.
                  </p>
                </div>
              </div>

              {/* Execution Levels Grid */}
              <div className="xl:col-span-6 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="p-3 rounded-xl bg-slate-950/90 border border-slate-800">
                  <span className="text-[10px] font-semibold text-blue-400 flex items-center gap-1">
                    <Crosshair className="w-3 h-3" /> Entry Ref
                  </span>
                  <span className="font-mono text-sm font-bold text-white mt-1 block">
                    {activeSignal.entry_price !== null ? fmtNum(activeSignal.entry_price) : 'DATA UNAVAILABLE'}
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-slate-950/90 border border-rose-900/40">
                  <span className="text-[10px] font-semibold text-rose-400 flex items-center gap-1">
                    <ShieldAlert className="w-3 h-3" /> Stop Loss
                  </span>
                  <span className="font-mono text-sm font-bold text-rose-400 mt-1 block">
                    {activeSignal.stop_loss !== null ? fmtNum(activeSignal.stop_loss) : 'None (HOLD)'}
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-slate-950/90 border border-emerald-900/40">
                  <span className="text-[10px] font-semibold text-emerald-400 flex items-center gap-1">
                    <Target className="w-3 h-3" /> Take Profit
                  </span>
                  <span className="font-mono text-sm font-bold text-emerald-400 mt-1 block">
                    {activeSignal.take_profit !== null ? fmtNum(activeSignal.take_profit) : 'None (HOLD)'}
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-blue-950/30 border border-blue-900/40">
                  <span className="text-[10px] font-semibold text-cyan-300 flex items-center gap-1">
                    <Zap className="w-3 h-3" /> Risk : Reward
                  </span>
                  <span className="font-mono text-sm font-extrabold text-cyan-200 mt-1 block">
                    {activeSignal.risk_reward_ratio !== null ? `1:${activeSignal.risk_reward_ratio}` : 'N/A'}
                  </span>
                </div>
              </div>

              <div className="xl:col-span-2 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => onCaptureScreenshotForAI?.(selectedSpec.symbol, selectedHorizon)}
                  className="px-3 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-md shadow-blue-600/30 transition flex items-center justify-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5 text-yellow-300" />
                  <span>Chart Vision</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Technical Reasoning & Data Timestamp */}
            <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
                <span>
                  Market Data Timestamp:{' '}
                  <strong className="text-slate-200">
                    {new Date(activeSignal.data_timestamp).toISOString().replace('T', ' ').slice(0, 19)} UTC
                  </strong>
                </span>
                <span>Outcome Status: <strong className="text-cyan-300">{activeSignal.outcome_status}</strong></span>
              </div>
              <p className="text-slate-200 leading-relaxed">{activeSignal.reasoning}</p>
              {activeSignal.hold_reason && (
                <p className="text-[11px] text-amber-300 font-semibold">
                  Safety Gate: {activeSignal.hold_reason}
                </p>
              )}
            </div>

            {/* Completed-Candle Technical Indicator Summary */}
            {ind && Object.keys(ind).length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 text-[11px]">
                <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                  <span className="text-slate-400 block">RSI (14)</span>
                  <span className="font-mono font-bold text-white">{ind.rsi_14 ?? '—'}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                  <span className="text-slate-400 block">MACD Hist</span>
                  <span className="font-mono font-bold text-white">{ind.macd_hist ?? '—'}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                  <span className="text-slate-400 block">EMA 9 / 20 / 50</span>
                  <span className="font-mono font-bold text-slate-200 block truncate">
                    {ind.ema_9 ?? '—'} / {ind.ema_20 ?? '—'}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                  <span className="text-slate-400 block">ATR (14) &amp; Vol</span>
                  <span className="font-mono font-bold text-white">
                    {ind.atr_pct ?? '—'}% • {ind.volatility_regime || '—'}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                  <span className="text-slate-400 block">StochRSI (K/D)</span>
                  <span className="font-mono font-bold text-cyan-300">
                    {ind.stoch_rsi_k ?? '—'} / {ind.stoch_rsi_d ?? '—'}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                  <span className="text-slate-400 block">Trend &amp; Pattern</span>
                  <span className="font-semibold text-white truncate block">
                    {ind.trend || '—'} • {ind.candle_pattern || '—'}
                  </span>
                </div>
              </div>
            )}

            {/* Active Strategy Playbook, Regime, Fib & Session Panel */}
            {ind?.strategy && (
              <div className="p-3.5 rounded-xl bg-slate-950/85 border border-emerald-800/35 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-emerald-300">
                    {ind.strategy.applied_strategy}
                  </span>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                    <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-cyan-300">
                      Regime: {ind.strategy.market_regime}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border ${
                        ind.strategy.in_active_fx_session
                          ? 'bg-emerald-950/50 border-emerald-700/40 text-emerald-300'
                          : 'bg-amber-950/50 border-amber-700/40 text-amber-300'
                      }`}
                    >
                      {ind.strategy.session_window}
                    </span>
                  </div>
                </div>
                <p className="text-slate-300 text-[11px]">{ind.strategy.rationale}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
                  <span>
                    Fib 38.2 / 50 / 61.8:{' '}
                    <strong className="text-slate-200">
                      {ind.strategy.fib_levels.fib_382} / {ind.strategy.fib_levels.fib_500} /{' '}
                      {ind.strategy.fib_levels.fib_618}
                    </strong>
                  </span>
                  <span>
                    Box Range:{' '}
                    <strong className="text-slate-200">
                      {ind.strategy.range_box.box_low} – {ind.strategy.range_box.box_high}
                    </strong>
                  </span>
                </div>
                {ind.strategy.risk_note && (
                  <p className="text-[11px] text-amber-300/90 font-medium">
                    Risk Note: {ind.strategy.risk_note}
                  </p>
                )}
              </div>
            )}
          </>
        ) : null}
      </div>

      {/* Chart Indicators Selector + TradingView Chart */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5 mr-1">
            <Activity className="w-3.5 h-3.5 text-emerald-400" /> Chart Overlays:
          </span>
          {CHART_INDICATORS.map((indItem) => {
            const enabled = activeStudies.includes(indItem.id);
            return (
              <button
                key={indItem.id}
                type="button"
                onClick={() => toggleStudy(indItem.id)}
                title={indItem.desc}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                  enabled
                    ? 'bg-emerald-950/70 border-emerald-500/60 text-emerald-300'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {enabled ? '✓ ' : '+ '}
                {indItem.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => setActiveStudies(CORE_STUDIES)}
            className={`px-2.5 py-1 rounded-lg font-semibold border transition ${
              activePreset === 'core'
                ? 'bg-blue-600/30 border-blue-500 text-blue-200'
                : 'bg-slate-950 border-slate-800 text-slate-300'
            }`}
          >
            Core (EMA + RSI + MACD)
          </button>
          <button
            type="button"
            onClick={() => setActiveStudies(SCALP_STUDIES)}
            className={`px-2.5 py-1 rounded-lg font-semibold border transition ${
              activePreset === 'scalp'
                ? 'bg-blue-600/30 border-blue-500 text-blue-200'
                : 'bg-slate-950 border-slate-800 text-slate-300'
            }`}
          >
            Scalp (EMA + BB + Stoch)
          </button>
          <button
            type="button"
            onClick={() => setActiveStudies([])}
            className={`px-2.5 py-1 rounded-lg font-semibold border transition ${
              activePreset === 'clean'
                ? 'bg-blue-600/30 border-blue-500 text-blue-200'
                : 'bg-slate-950 border-slate-800 text-slate-400'
            }`}
          >
            Clean
          </button>
        </div>
      </div>

      <div className="rounded-2xl overflow-hidden border border-slate-800 bg-[#0a0e17] shadow-2xl h-[560px]">
        <TradingViewChartWidget
          symbol={selectedSpec.tvSymbol}
          interval={horizonToTvInterval(selectedHorizon)}
          studies={activeStudies}
        />
      </div>

      {/* Signal History for Selected Instrument */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-cyan-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Recent {selectedSpec.symbol} Signal History ({signalHistory.length})
            </h3>
          </div>
          <span className="text-[11px] text-slate-400">
            5m / 10m / 15m locked signals &amp; outcome statuses
          </span>
        </div>

        {signalHistory.length === 0 ? (
          <div className="p-6 text-center bg-slate-950/60 border border-slate-800 rounded-xl text-xs text-slate-400">
            No persisted signals logged yet for {selectedSpec.symbol}.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            {signalHistory.map((item) => (
              <div
                key={item.signal_id}
                className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-2"
              >
                <div>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`font-black ${
                        item.signal === 'BUY'
                          ? 'text-emerald-400'
                          : item.signal === 'SELL'
                          ? 'text-rose-400'
                          : 'text-amber-300'
                      }`}
                    >
                      {item.signal}
                    </span>
                    <span className="font-mono text-slate-300">{item.horizon}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 font-mono">
                      {item.status}
                    </span>
                  </div>
                  <div className="text-[10px] font-mono text-slate-400 mt-1">
                    {new Date(item.published_at).toISOString().substring(11, 19)} UTC • Entry:{' '}
                    {item.entry_price ?? '—'}
                  </div>
                </div>
                <div className="text-right font-mono text-[11px]">
                  {item.net_r_multiple !== null ? `${item.net_r_multiple}R` : 'Pending'}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
