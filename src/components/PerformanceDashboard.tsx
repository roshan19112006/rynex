'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  BarChart3,
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
  Server,
  Activity,
  History,
  CheckCircle2,
  XCircle,
  Clock,
  Cpu,
} from 'lucide-react';
import { MARKET_INSTRUMENTS, SUPPORTED_HORIZONS } from '@/lib/markets';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

interface BucketStats {
  total: number;
  resolved: number;
  wins: number;
  losses: number;
  holds?: number;
  symbol?: string;
  horizon?: string;
  win_rate_pct: number | null;
  sufficient_sample: boolean;
}

interface PerformancePayload {
  total_generated_signals: number;
  resolved_signals: number;
  active_signals: number;
  hold_signals: number;
  hold_frequency_pct: number;
  sufficient_sample: boolean;
  minimum_required_sample: number;
  win_rate_pct: number | null;
  buy_stats: BucketStats;
  sell_stats: BucketStats;
  by_instrument: BucketStats[];
  by_horizon: BucketStats[];
  avg_favorable_pips: number | null;
  avg_adverse_pips: number | null;
  profit_factor: number | null;
  max_drawdown_pct: number | null;
  methodology_note: string;
  backend_connected?: boolean;
  backend_notice?: string;
}

interface SignalOutcomeRow {
  signal_id: string;
  symbol: string;
  horizon: string;
  signal: 'BUY' | 'SELL' | 'HOLD';
  status: 'ACTIVE' | 'EXPIRED' | 'TARGET HIT' | 'STOP-LOSS HIT' | 'INVALIDATED';
  entry_price: number | null;
  stop_loss: number | null;
  take_profit: number | null;
  exit_price: number | null;
  mfe_pips: number | null;
  mae_pips: number | null;
  net_return_pct: number | null;
  net_r_multiple: number | null;
  model_version: string;
  published_at: string;
  resolved_at: string | null;
  outcome_methodology: string;
}

interface SystemHealthPayload {
  timestamp: string;
  storage_mode: string;
  supabase_configured: boolean;
  provider: string;
  has_live_credentials: boolean;
  dev_mode: boolean;
  backend_connected?: boolean;
  backend_notice?: string;
  connected_instruments: number;
  total_instruments: number;
  active_model_count: number;
  active_models: Array<{
    symbol: string;
    horizon: string;
    version_tag: string;
    validation_accuracy: number | null;
  }>;
  components: Array<{
    component: string;
    status: string;
    provider_name: string | null;
    last_heartbeat_at: string;
    last_market_update_at: string | null;
    active_model_version: string | null;
    details: Record<string, unknown>;
  }>;
}

export const PerformanceDashboard: React.FC = () => {
  const [symbolFilter, setSymbolFilter] = useState<string>('');
  const [horizonFilter, setHorizonFilter] = useState<string>('');
  const [perf, setPerf] = useState<PerformancePayload | null>(null);
  const [history, setHistory] = useState<SignalOutcomeRow[]>([]);
  const [health, setHealth] = useState<SystemHealthPayload | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const qs = new URLSearchParams();
      if (symbolFilter) qs.set('symbol', symbolFilter);
      if (horizonFilter) qs.set('horizon', horizonFilter);
      const qStr = qs.toString() ? `?${qs.toString()}` : '';

      const [perfRes, histRes, healthRes] = await Promise.all([
        fetch(`/api/performance${qStr}`, { cache: 'no-store' }),
        fetch(`/api/signals/history${qStr}`, { cache: 'no-store' }),
        fetch('/api/system-health', { cache: 'no-store' }),
      ]);

      if (!perfRes.ok || !histRes.ok || !healthRes.ok) {
        throw new Error('One or more analytics endpoints returned an error.');
      }

      const [perfJson, histJson, healthJson] = await Promise.all([
        perfRes.json(),
        histRes.json(),
        healthRes.json(),
      ]);

      setPerf(perfJson);
      setHistory(Array.isArray(histJson.history) ? histJson.history : []);
      setHealth(healthJson);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load performance analytics.');
    } finally {
      setIsLoading(false);
    }
  }, [symbolFilter, horizonFilter]);

  useEffect(() => {
    loadAll();
    const timer = setInterval(loadAll, 20_000);
    return () => clearInterval(timer);
  }, [loadAll]);

  // Live Supabase Realtime subscription when configured
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    const channel = supabase
      .channel('rynex_performance_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'signals' }, () => loadAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'signal_outcomes' }, () => loadAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'system_health' }, () => loadAll())
      .subscribe();
    return () => {
      supabase?.removeChannel(channel);
    };
  }, [loadAll]);

  const statusBadge = (status: SignalOutcomeRow['status']) => {
    if (status === 'TARGET HIT') return 'bg-emerald-950/70 text-emerald-300 border-emerald-700/60';
    if (status === 'STOP-LOSS HIT') return 'bg-rose-950/70 text-rose-300 border-rose-700/60';
    if (status === 'ACTIVE') return 'bg-cyan-950/70 text-cyan-300 border-cyan-700/60';
    if (status === 'INVALIDATED') return 'bg-amber-950/70 text-amber-300 border-amber-700/60';
    return 'bg-slate-800 text-slate-300 border-slate-700';
  };

  return (
    <div className="space-y-6">
      {/* Header & Filters */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-cyan-400">
              <BarChart3 className="w-4 h-4" />
              <span>Verified Signal Performance &amp; System Diagnostics</span>
            </div>
            <h1 className="text-xl font-extrabold text-white mt-1">
              Immutable Signal Ledger, Outcomes &amp; Engine Health
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Net metrics include spread &amp; slippage assumptions. Accuracy stays withheld below{' '}
              {perf?.minimum_required_sample ?? 10} resolved directional trades — zero invented win rates.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={symbolFilter}
              onChange={(e) => setSymbolFilter(e.target.value)}
              className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200"
            >
              <option value="">All 8 Instruments</option>
              {MARKET_INSTRUMENTS.map((m) => (
                <option key={m.symbol} value={m.symbol}>
                  {m.symbol}
                </option>
              ))}
            </select>

            <select
              value={horizonFilter}
              onChange={(e) => setHorizonFilter(e.target.value)}
              className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200"
            >
              <option value="">All Horizons (5m/10m/15m)</option>
              {SUPPORTED_HORIZONS.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={loadAll}
              disabled={isLoading}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-bold transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-950/60 border border-rose-800 text-rose-200 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {health && health.backend_connected === false && (
        <div className="p-4 rounded-2xl bg-amber-950/40 border border-amber-700/50 text-amber-200 text-xs flex items-start gap-3">
          <Server className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold text-amber-300">FastAPI Prediction &amp; Worker Backend Disconnected</p>
            <p className="text-amber-200/80 mt-0.5">
              {health.backend_notice || 'Configure RYNEX_BACKEND_URL to stream live worker analytics and immutable outcome resolution.'}
            </p>
          </div>
        </div>
      )}

      {/* Top Performance Summary Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800">
          <span className="text-[11px] text-slate-400 block">Total Signals</span>
          <span className="text-2xl font-black font-mono text-white mt-1 block">
            {perf?.total_generated_signals ?? 0}
          </span>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800">
          <span className="text-[11px] text-slate-400 block">Resolved Trades</span>
          <span className="text-2xl font-black font-mono text-cyan-300 mt-1 block">
            {perf?.resolved_signals ?? 0}
          </span>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800">
          <span className="text-[11px] text-slate-400 block">HOLD Frequency</span>
          <span className="text-2xl font-black font-mono text-amber-300 mt-1 block">
            {perf ? `${perf.hold_frequency_pct}%` : '—'}
          </span>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800">
          <span className="text-[11px] text-slate-400 block">Verified Win Rate</span>
          <span className="text-xl font-black font-mono text-emerald-400 mt-1 block">
            {perf?.sufficient_sample && perf.win_rate_pct !== null
              ? `${perf.win_rate_pct}%`
              : 'Insufficient Sample'}
          </span>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800">
          <span className="text-[11px] text-slate-400 block">Profit Factor</span>
          <span className="text-2xl font-black font-mono text-white mt-1 block">
            {perf?.profit_factor !== null && perf?.profit_factor !== undefined ? perf.profit_factor : '—'}
          </span>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800">
          <span className="text-[11px] text-slate-400 block">Max Drawdown</span>
          <span className="text-2xl font-black font-mono text-rose-400 mt-1 block">
            {perf?.max_drawdown_pct !== null && perf?.max_drawdown_pct !== undefined
              ? `${perf.max_drawdown_pct}%`
              : '—'}
          </span>
        </div>
      </div>

      {/* BUY vs SELL & MFE / MAE */}
      {perf && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              BUY vs SELL Breakdown
            </h2>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-900/50">
                <span className="text-emerald-400 font-bold block">BUY Signals</span>
                <span className="font-mono text-white text-lg font-bold">{perf.buy_stats.resolved}</span>
                <span className="text-[11px] text-slate-400 block">
                  Win Rate:{' '}
                  {perf.buy_stats.sufficient_sample && perf.buy_stats.win_rate_pct !== null
                    ? `${perf.buy_stats.win_rate_pct}%`
                    : 'Insufficient sample'}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-rose-950/30 border border-rose-900/50">
                <span className="text-rose-400 font-bold block">SELL Signals</span>
                <span className="font-mono text-white text-lg font-bold">{perf.sell_stats.resolved}</span>
                <span className="text-[11px] text-slate-400 block">
                  Win Rate:{' '}
                  {perf.sell_stats.sufficient_sample && perf.sell_stats.win_rate_pct !== null
                    ? `${perf.sell_stats.win_rate_pct}%`
                    : 'Insufficient sample'}
                </span>
              </div>
            </div>
            <div className="text-[11px] text-slate-400 pt-1">
              Avg MFE: <span className="font-mono text-emerald-300">{perf.avg_favorable_pips ?? '—'} pips</span> •
              Avg MAE: <span className="font-mono text-rose-300">{perf.avg_adverse_pips ?? '—'} pips</span>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Performance by Horizon
            </h2>
            <div className="space-y-2 text-xs">
              {perf.by_horizon.map((h) => (
                <div
                  key={h.horizon}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950/70 border border-slate-800"
                >
                  <span className="font-mono font-bold text-white">{h.horizon}</span>
                  <span className="text-slate-400 font-mono">
                    {h.resolved} resolved • {h.holds ?? 0} HOLD
                  </span>
                  <span className="font-mono font-bold text-cyan-300">
                    {h.sufficient_sample && h.win_rate_pct !== null ? `${h.win_rate_pct}%` : 'Insufficient (<10)'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-cyan-400" />
              System &amp; ML Engine Status
            </h2>
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between p-2 rounded-lg bg-slate-950/70">
                <span className="text-slate-400">Market Provider</span>
                <span className="font-mono text-white">{health?.provider || 'unconfigured'}</span>
              </div>
              <div className="flex justify-between p-2 rounded-lg bg-slate-950/70">
                <span className="text-slate-400">Storage Backend</span>
                <span className="font-mono text-white">{health?.storage_mode || 'unconfigured'}</span>
              </div>
              <div className="flex justify-between p-2 rounded-lg bg-slate-950/70">
                <span className="text-slate-400">Connected Assets</span>
                <span className="font-mono text-emerald-300">
                  {health?.connected_instruments ?? 0} / {health?.total_instruments ?? 8}
                </span>
              </div>
              <div className="flex justify-between p-2 rounded-lg bg-slate-950/70">
                <span className="text-slate-400">Active XGBoost Models</span>
                <span className="font-mono text-cyan-300">{health?.active_model_count ?? 0} / 24</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Immutable Signal History Table */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-blue-400" />
            <h2 className="text-sm font-bold text-white uppercase tracking-wider">
              Signal Audit History ({history.length})
            </h2>
          </div>
          <span className="text-[11px] text-slate-400">
            Signals remain immutable once published; outcomes settle independently.
          </span>
        </div>

        {history.length === 0 ? (
          <div className="p-8 text-center bg-slate-950/60 rounded-xl border border-slate-800 text-xs text-slate-400">
            No generated signals recorded yet for the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400 uppercase">
                  <th className="py-2 pr-3">Instrument</th>
                  <th className="py-2 pr-3">Horizon</th>
                  <th className="py-2 pr-3">Signal</th>
                  <th className="py-2 pr-3">Entry / SL / TP</th>
                  <th className="py-2 pr-3">Net R</th>
                  <th className="py-2 pr-3">Model</th>
                  <th className="py-2 pr-3">Published (UTC)</th>
                  <th className="py-2">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {history.map((row) => (
                  <tr key={row.signal_id} className="hover:bg-slate-950/40">
                    <td className="py-2.5 pr-3 font-mono font-bold text-white">{row.symbol}</td>
                    <td className="py-2.5 pr-3 font-mono text-cyan-300">{row.horizon}</td>
                    <td className="py-2.5 pr-3 font-bold">
                      <span
                        className={
                          row.signal === 'BUY'
                            ? 'text-emerald-400'
                            : row.signal === 'SELL'
                            ? 'text-rose-400'
                            : 'text-amber-300'
                        }
                      >
                        {row.signal}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-300">
                      {row.entry_price ?? '—'} / {row.stop_loss ?? '—'} / {row.take_profit ?? '—'}
                    </td>
                    <td className="py-2.5 pr-3 font-mono">
                      {row.net_r_multiple !== null ? `${row.net_r_multiple}R` : '—'}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-400 truncate max-w-[140px]">
                      {row.model_version}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-400">
                      {new Date(row.published_at).toISOString().replace('T', ' ').slice(0, 19)}
                    </td>
                    <td className="py-2.5">
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${statusBadge(row.status)}`}>
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
