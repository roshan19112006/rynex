import fs from 'fs';
import os from 'os';
import path from 'path';
import { MarketInstrumentSpec } from './markets';
import {
  LockedSignalPrediction,
  LiveDivergenceAlert,
  getCandleWindow,
  fetchYahooCandles,
  inferMacroTrendFromBars,
  buildLockedPredictionFromBars,
  evaluateLiveDivergence,
} from './technical-engine';
import { supabase, isSupabaseConfigured } from './supabase';

const STORE_FILE = path.join(os.tmpdir(), 'rynex_locked_signals_v5.json');

interface PersistedLockStore {
  byKey: Record<string, LockedSignalPrediction>;
  history: LockedSignalPrediction[];
}

const g = globalThis as unknown as {
  __rynexSignalStore?: PersistedLockStore;
  __rynexInFlightLocks?: Map<string, Promise<LockedSignalPrediction>>;
};

function getInFlightMap(): Map<string, Promise<LockedSignalPrediction>> {
  if (!g.__rynexInFlightLocks) {
    g.__rynexInFlightLocks = new Map();
  }
  return g.__rynexInFlightLocks;
}

function loadStore(): PersistedLockStore {
  if (g.__rynexSignalStore) return g.__rynexSignalStore;

  let loaded: PersistedLockStore = { byKey: {}, history: [] };
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        loaded = {
          byKey: parsed.byKey || {},
          history: Array.isArray(parsed.history) ? parsed.history : [],
        };
      }
    }
  } catch {
    // Clean empty store on parse/read issue
  }

  g.__rynexSignalStore = loaded;
  return loaded;
}

function persistStoreToDisk(store: PersistedLockStore) {
  try {
    // Prune expired byKey entries older than 7 days to keep file small
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const prunedByKey: Record<string, LockedSignalPrediction> = {};
    for (const [k, val] of Object.entries(store.byKey)) {
      if (Date.parse(val.expiryTime) > cutoff) {
        prunedByKey[k] = val;
      }
    }
    store.byKey = prunedByKey;
    store.history = store.history.slice(0, 80);
    fs.writeFileSync(STORE_FILE, JSON.stringify(store), 'utf8');
  } catch {
    // Ignore read-only filesystem edge cases cleanly
  }
}

async function fetchLockedFromSupabase(lockKey: string): Promise<LockedSignalPrediction | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  try {
    const { data, error } = await supabase
      .from('locked_signals')
      .select('payload')
      .eq('lock_key', lockKey)
      .maybeSingle();

    if (!error && data?.payload) {
      return data.payload as LockedSignalPrediction;
    }
  } catch {
    // Fallback cleanly to L1/L2
  }
  return null;
}

async function saveLockedToSupabase(record: LockedSignalPrediction): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  try {
    await supabase.from('locked_signals').upsert(
      [
        {
          id: record.id,
          lock_key: record.lockKey,
          instrument: record.instrument,
          timeframe: record.timeframe,
          recommendation: record.recommendation,
          market_trend: record.marketTrend,
          entry_price: record.entryPrice,
          target_price: record.targetPrice,
          target_price_2: record.targetPrice2,
          stop_loss: record.stopLoss,
          risk_to_reward: record.riskToReward,
          confidence_score: record.confidenceScore,
          start_time: record.startTime,
          expiry_time: record.expiryTime,
          payload: record,
        },
      ],
      { onConflict: 'lock_key' }
    );
  } catch {
    // Keep silent if locked_signals table isn't migrated yet
  }
}

export async function getRecentLockedHistory(instrument?: string): Promise<LockedSignalPrediction[]> {
  if (isSupabaseConfigured && supabase) {
    try {
      let query = supabase
        .from('locked_signals')
        .select('payload')
        .order('start_time', { ascending: false })
        .limit(30);

      if (instrument) {
        query = query.eq('instrument', instrument);
      }

      const { data, error } = await query;
      if (!error && data && data.length > 0) {
        return data.map((row) => row.payload as LockedSignalPrediction);
      }
    } catch {
      // Fallback to local server store
    }
  }

  const store = loadStore();
  if (instrument) {
    return store.history.filter((item) => item.instrument === instrument).slice(0, 30);
  }
  return store.history.slice(0, 30);
}

/**
 * Retrieves an existing ACTIVE locked prediction for the current timeframe candle window,
 * or generates & locks a brand new one exactly once (coalescing concurrent calls).
 */
export async function getOrCreateLockedSignal(
  spec: MarketInstrumentSpec,
  timeframe: string,
  livePriceNow: number | null,
  liveSourceLabel = 'Yahoo Finance Completed OHLCV'
): Promise<{
  signal: LockedSignalPrediction;
  divergence: LiveDivergenceAlert;
  history: LockedSignalPrediction[];
}> {
  const window = getCandleWindow(spec.symbol, timeframe);
  const store = loadStore();

  // 1. Check L1 / L2 store first
  let existing = store.byKey[window.lockKey];

  // 2. Check L3 Supabase if missing in warm cache
  if (!existing) {
    const dbRecord = await fetchLockedFromSupabase(window.lockKey);
    if (dbRecord) {
      existing = dbRecord;
      store.byKey[window.lockKey] = dbRecord;
      if (!store.history.some((h) => h.lockKey === dbRecord.lockKey)) {
        store.history = [dbRecord, ...store.history].slice(0, 80);
      }
      persistStoreToDisk(store);
    }
  }

  if (existing) {
    const lockedCopy: LockedSignalPrediction = { ...existing, fromCache: true };
    const divergence = evaluateLiveDivergence(lockedCopy, livePriceNow);
    const history = await getRecentLockedHistory();
    return { signal: lockedCopy, divergence, history };
  }

  // 3. Coalesce simultaneous requests for the exact same candle window
  const inFlight = getInFlightMap();
  let pending = inFlight.get(window.lockKey);

  if (!pending) {
    pending = (async () => {
      const macroTf =
        window.timeframe === '1M'
          ? '1M'
          : window.timeframe === '1W'
          ? '1M'
          : window.timeframe === '1D'
          ? '1W'
          : '1D';

      const [candleData, macroData] = await Promise.all([
        fetchYahooCandles(spec.yahooSymbol, window.timeframe),
        macroTf === window.timeframe
          ? Promise.resolve(null)
          : fetchYahooCandles(spec.yahooSymbol, macroTf),
      ]);

      // Align Spot Metals (XAU/USD, XAG/USD) COMEX futures bars onto Spot basis (Octa-compatible pricing)
      let alignedBars = candleData.bars;
      if (
        (spec.symbol === 'XAU/USD' || spec.symbol === 'XAG/USD') &&
        livePriceNow !== null &&
        candleData.livePrice !== null &&
        candleData.livePrice > 0
      ) {
        const basis = livePriceNow - candleData.livePrice;
        if (Math.abs(basis / livePriceNow) < 0.05) {
          alignedBars = candleData.bars.map((b) => ({
            ...b,
            open: b.open + basis,
            high: b.high + basis,
            low: b.low + basis,
            close: b.close + basis,
          }));
        }
      }

      const macroTrendAnchor = macroData
        ? inferMacroTrendFromBars(macroData.bars)
        : inferMacroTrendFromBars(alignedBars);

      const refPrice = livePriceNow ?? candleData.livePrice;
      const generated = buildLockedPredictionFromBars(
        spec,
        window,
        alignedBars,
        refPrice,
        liveSourceLabel,
        macroTrendAnchor
      );

      store.byKey[window.lockKey] = generated;
      store.history = [generated, ...store.history.filter((h) => h.lockKey !== generated.lockKey)].slice(0, 80);
      persistStoreToDisk(store);
      await saveLockedToSupabase(generated);
      return generated;
    })().finally(() => {
      inFlight.delete(window.lockKey);
    });

    inFlight.set(window.lockKey, pending);
  }

  const lockedSignal = await pending;
  const divergence = evaluateLiveDivergence(lockedSignal, livePriceNow);
  const history = await getRecentLockedHistory();
  return { signal: lockedSignal, divergence, history };
}
