'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Header, AppTab } from '@/components/Header';
import { ChartUploader } from '@/components/ChartUploader';
import { AnalysisResultDashboard } from '@/components/AnalysisResultDashboard';
import { AnalysisHistoryDrawer } from '@/components/AnalysisHistoryDrawer';
import { LiveTerminal } from '@/components/LiveTerminal';
import { LiveMarketsBoard } from '@/components/LiveMarketsBoard';
import { PerformanceDashboard } from '@/components/PerformanceDashboard';
import { SettingsModal } from '@/components/SettingsModal';
import { AiTradingChat } from '@/components/AiTradingChat';
import { ChartAnalysisResult, MarketSelectionState } from '@/types/analysis';
import { saveAnalysisResult, loadAnalysisHistory } from '@/lib/storage';
import { LiveMarketQuote, PredictionHorizon } from '@/lib/markets';
import { RynexLogo } from '@/components/RynexLogo';
import { AlertTriangle } from 'lucide-react';

export default function Home() {
  const [activeTab, setActiveTab] = useState<AppTab>('terminal');
  const [currentAnalysis, setCurrentAnalysis] = useState<ChartAnalysisResult | null>(null);
  const [history, setHistory] = useState<ChartAnalysisResult[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [userApiKey, setUserApiKey] = useState('');
  const [errorToast, setErrorToast] = useState<string | null>(null);
  const [prefilledInstrument, setPrefilledInstrument] = useState<string>('EUR/USD');
  const [prefilledTimeframe, setPrefilledTimeframe] = useState<
    '1 minute' | '5 minutes' | '15 minutes' | '30 minutes' | '1 hour' | '4 hours' | 'Daily'
  >('5 minutes');

  // Shared 8-Asset Live Market Feed State (Strictly 5m/10m/15m on 1m base bars)
  const [liveQuotes, setLiveQuotes] = useState<LiveMarketQuote[]>([]);
  const [isLoadingMarkets, setIsLoadingMarkets] = useState<boolean>(true);
  const [marketsError, setMarketsError] = useState<string | null>(null);
  const [lastMarketsSync, setLastMarketsSync] = useState<string | null>(null);
  const [terminalSymbol, setTerminalSymbol] = useState<string>('EUR/USD');
  const [terminalTimeframe, setTerminalTimeframe] = useState<PredictionHorizon>('5m');
  const [marketsHorizon, setMarketsHorizon] = useState<PredictionHorizon>('5m');

  const fetchAllMarkets = useCallback(async () => {
    setIsLoadingMarkets(true);
    setMarketsError(null);
    try {
      const res = await fetch('/api/quotes', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`Quotes API returned HTTP ${res.status}`);
      }
      const data = await res.json();
      if (Array.isArray(data.quotes)) {
        setLiveQuotes(data.quotes);
        setLastMarketsSync(data.timestamp || new Date().toISOString());
      } else {
        throw new Error('Malformed market quotes payload');
      }
    } catch (e: unknown) {
      setMarketsError(e instanceof Error ? e.message : 'Unable to reach market data endpoint');
    } finally {
      setIsLoadingMarkets(false);
    }
  }, []);

  useEffect(() => {
    loadAnalysisHistory().then((data) => {
      setHistory(data);
    });

    if (typeof window !== 'undefined') {
      const savedKey = localStorage.getItem('apex_trader_gemini_key');
      if (savedKey) setUserApiKey(savedKey);
    }

    fetchAllMarkets();
    const interval = setInterval(fetchAllMarkets, 15_000);
    return () => clearInterval(interval);
  }, [fetchAllMarkets]);

  const handleAnalyze = async (data: {
    imageBase64: string;
    imageName: string;
    marketDetails: MarketSelectionState;
  }) => {
    setIsAnalyzing(true);
    setErrorToast(null);

    try {
      const response = await fetch('/api/analyze-chart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: data.imageBase64,
          imageName: data.imageName,
          market: data.marketDetails.market,
          instrument: data.marketDetails.instrument,
          timeframe: data.marketDetails.timeframe,
          tradingStyle: data.marketDetails.tradingStyle,
          manualPrice: data.marketDetails.manualPrice,
          userApiKey: userApiKey || undefined,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to analyze chart screenshot');
      }

      const result: ChartAnalysisResult = await response.json();
      setCurrentAnalysis(result);

      await saveAnalysisResult(result);
      setHistory((prev) => [result, ...prev.filter((p) => p.id !== result.id)].slice(0, 30));
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Error occurred while analyzing image. Please try again.';
      setErrorToast(message);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSelectHistoryItem = (item: ChartAnalysisResult) => {
    setCurrentAnalysis(item);
    setActiveTab('analyzer');
  };

  const handleClearHistory = () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('apex_trader_analysis_history');
    }
    setHistory([]);
  };

  const handleOpenTerminalSymbol = useCallback((symbol: string, timeframe?: string) => {
    setTerminalSymbol(symbol);
    if (timeframe === '5m' || timeframe === '10m' || timeframe === '15m') {
      setTerminalTimeframe(timeframe);
    }
    setActiveTab('terminal');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleAnalyzeInstrument = useCallback((symbol: string) => {
    setPrefilledInstrument(symbol);
    setPrefilledTimeframe('15 minutes');
    setCurrentAnalysis(null);
    setActiveTab('analyzer');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-[#07090e] text-slate-100">
      <Header
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        openSettings={() => setSettingsOpen(true)}
        openChat={() => setChatOpen((prev) => !prev)}
        chatOpen={chatOpen}
        savedCount={history.length}
        liveQuotes={liveQuotes}
        isLoadingMarkets={isLoadingMarkets}
        marketsError={marketsError}
        onSelectTicker={handleOpenTerminalSymbol}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-20 space-y-6">
        {errorToast && (
          <div className="p-4 rounded-2xl bg-rose-950/60 border border-rose-800 text-rose-200 text-xs flex items-center justify-between gap-3 shadow-lg">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorToast}</span>
            </div>
            <button
              onClick={() => setErrorToast(null)}
              className="text-rose-400 hover:text-rose-200 font-bold"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* LIVE TERMINAL (DEFAULT MAIN SIGNAL DASHBOARD) */}
        <div className={activeTab === 'terminal' ? 'block' : 'hidden'}>
          <LiveTerminal
            externalSymbol={terminalSymbol}
            externalTimeframe={terminalTimeframe}
            liveQuotes={liveQuotes}
            lastMarketsSync={lastMarketsSync}
            marketsError={marketsError}
            onRefreshMarkets={fetchAllMarkets}
            onCaptureScreenshotForAI={(inst, tf) => {
              if (inst) setPrefilledInstrument(inst.split(' ')[0]);
              if (tf === '5m' || tf === '10m') setPrefilledTimeframe('5 minutes');
              else setPrefilledTimeframe('15 minutes');
              setCurrentAnalysis(null);
              setActiveTab('analyzer');
            }}
          />
        </div>

        {/* ALL SUPPORTED MARKETS (8) */}
        <div className={activeTab === 'markets' ? 'block' : 'hidden'}>
          <LiveMarketsBoard
            quotes={liveQuotes}
            isLoading={isLoadingMarkets}
            lastUpdated={lastMarketsSync}
            errorMsg={marketsError}
            horizon={marketsHorizon}
            onChangeHorizon={setMarketsHorizon}
            onRefresh={fetchAllMarkets}
            onOpenTerminal={handleOpenTerminalSymbol}
            onAnalyzeInstrument={handleAnalyzeInstrument}
          />
        </div>

        {/* VERIFIED PERFORMANCE & SYSTEM HEALTH */}
        <div className={activeTab === 'performance' ? 'block' : 'hidden'}>
          <PerformanceDashboard />
        </div>

        {/* PRESERVED AI CHART VISION ANALYZER */}
        <div className={activeTab === 'analyzer' ? 'space-y-6 block' : 'hidden'}>
          {!currentAnalysis ? (
            <ChartUploader
              onAnalyze={handleAnalyze}
              isAnalyzing={isAnalyzing}
              initialInstrument={prefilledInstrument}
              initialTimeframe={prefilledTimeframe}
            />
          ) : (
            <AnalysisResultDashboard
              result={currentAnalysis}
              onReset={() => setCurrentAnalysis(null)}
            />
          )}
        </div>

        {/* SAVED CHART VISION ANALYSIS HISTORY */}
        <div className={activeTab === 'history' ? 'block' : 'hidden'}>
          <AnalysisHistoryDrawer
            history={history}
            onSelectAnalysis={handleSelectHistoryItem}
            onClearHistory={handleClearHistory}
          />
        </div>
      </main>

      <footer className="border-t border-slate-900 bg-[#06090f] pt-4 pb-16 sm:pb-4 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 sm:pr-56 flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <RynexLogo size={20} />
            <span className="font-semibold text-slate-300">Rynex Trader AI</span>
            <span>— Quantitative Signal &amp; Vision Platform (Signals Only)</span>
          </div>
          <div>Next.js • FastAPI + XGBoost • Supabase Realtime</div>
        </div>
      </footer>

      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        userApiKey={userApiKey}
        setUserApiKey={setUserApiKey}
      />

      <AiTradingChat
        isOpen={chatOpen}
        setIsOpen={setChatOpen}
        activeSymbol={terminalSymbol}
        activeTimeframe={terminalTimeframe}
        activeTab={activeTab}
        currentAnalysis={currentAnalysis}
        userApiKey={userApiKey}
        onOpenChart={handleOpenTerminalSymbol}
      />
    </div>
  );
}
