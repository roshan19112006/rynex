'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Header, AppTab } from '@/components/Header';
import { ChartUploader } from '@/components/ChartUploader';
import { AnalysisResultDashboard } from '@/components/AnalysisResultDashboard';
import { AnalysisHistoryDrawer } from '@/components/AnalysisHistoryDrawer';
import { LiveTerminal } from '@/components/LiveTerminal';
import { LiveMarketsBoard } from '@/components/LiveMarketsBoard';
import { SettingsModal } from '@/components/SettingsModal';
import { AiTradingChat } from '@/components/AiTradingChat';
import { ChartAnalysisResult, MarketSelectionState } from '@/types/analysis';
import { saveAnalysisResult, loadAnalysisHistory } from '@/lib/storage';
import { LiveMarketQuote } from '@/lib/markets';
import { RynexLogo } from '@/components/RynexLogo';
import { AlertTriangle } from 'lucide-react';

export default function Home() {
  const [activeTab, setActiveTab] = useState<AppTab>('analyzer');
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
  >('1 minute');

  // Shared All-Markets Live Feed State
  const [liveQuotes, setLiveQuotes] = useState<LiveMarketQuote[]>([]);
  const [isLoadingMarkets, setIsLoadingMarkets] = useState<boolean>(true);
  const [lastMarketsSync, setLastMarketsSync] = useState<string | null>(null);
  const [terminalSymbol, setTerminalSymbol] = useState<string>('BTC/USD');
  const [terminalTimeframe, setTerminalTimeframe] = useState<string>('1D');
  const [marketsHorizon, setMarketsHorizon] = useState<'1h' | '1D' | '1W'>('1D');

  const fetchAllMarkets = useCallback(async (horizonOverride?: '1h' | '1D' | '1W') => {
    setIsLoadingMarkets(true);
    const activeHorizon = horizonOverride || marketsHorizon;
    try {
      const res = await fetch(`/api/live-price?all=true&horizon=${encodeURIComponent(activeHorizon)}`, {
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.markets)) {
          setLiveQuotes(data.markets);
          setLastMarketsSync(data.timestamp || new Date().toISOString());
        }
      }
    } catch (e) {
      console.warn('Live markets refresh error:', e);
    } finally {
      setIsLoadingMarkets(false);
    }
  }, [marketsHorizon]);

  // Load history, saved API key, and poll All Live Markets every 15s
  useEffect(() => {
    loadAnalysisHistory().then((data) => {
      setHistory(data);
    });

    if (typeof window !== 'undefined') {
      const savedKey = localStorage.getItem('apex_trader_gemini_key');
      if (savedKey) setUserApiKey(savedKey);
    }

    fetchAllMarkets();
    const interval = setInterval(fetchAllMarkets, 15000);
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
        headers: {
          'Content-Type': 'application/json',
        },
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
      console.error('Analysis failed:', err);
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
    if (timeframe) setTerminalTimeframe(timeframe);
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
      {/* Platform Navigation Header with Live Multi-Market Ticker */}
      <Header
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        openSettings={() => setSettingsOpen(true)}
        openChat={() => setChatOpen((prev) => !prev)}
        chatOpen={chatOpen}
        savedCount={history.length}
        liveQuotes={liveQuotes}
        onSelectTicker={handleOpenTerminalSymbol}
      />

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-20 space-y-6">
        {/* Error Toast if analysis failed */}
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

        {/* TAB 1: AI CHART VISION ANALYZER */}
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

        {/* TAB 2: ALL LIVE MARKETS OVERVIEW */}
        <div className={activeTab === 'markets' ? 'block' : 'hidden'}>
          <LiveMarketsBoard
            quotes={liveQuotes}
            isLoading={isLoadingMarkets}
            lastUpdated={lastMarketsSync}
            horizon={marketsHorizon}
            onChangeHorizon={(h) => {
              setMarketsHorizon(h);
              fetchAllMarkets(h);
            }}
            onRefresh={() => fetchAllMarkets()}
            onOpenTerminal={handleOpenTerminalSymbol}
            onAnalyzeInstrument={handleAnalyzeInstrument}
          />
        </div>

        {/* TAB 3: LIVE TERMINAL */}
        <div className={activeTab === 'terminal' ? 'block' : 'hidden'}>
          <LiveTerminal
            externalSymbol={terminalSymbol}
            externalTimeframe={terminalTimeframe}
            liveQuotes={liveQuotes}
            onCaptureScreenshotForAI={(inst, tf) => {
              if (inst) setPrefilledInstrument(inst.split(' ')[0]);
              if (tf === '1m') setPrefilledTimeframe('1 minute');
              else if (tf === '5m') setPrefilledTimeframe('5 minutes');
              else if (tf === '15m') setPrefilledTimeframe('15 minutes');
              else if (tf === '30m') setPrefilledTimeframe('30 minutes');
              else if (tf === '1h') setPrefilledTimeframe('1 hour');
              else if (tf === '4h') setPrefilledTimeframe('4 hours');
              else if (tf === '1D') setPrefilledTimeframe('Daily');
              setCurrentAnalysis(null);
              setActiveTab('analyzer');
            }}
          />
        </div>

        {/* TAB 4: ANALYSIS HISTORY */}
        <div className={activeTab === 'history' ? 'block' : 'hidden'}>
          <AnalysisHistoryDrawer
            history={history}
            onSelectAnalysis={handleSelectHistoryItem}
            onClearHistory={handleClearHistory}
          />
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-900 bg-[#06090f] pt-4 pb-16 sm:pb-4 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 sm:pr-56 flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <RynexLogo size={20} />
            <span className="font-semibold text-slate-300">Rynex Trader AI v2.4</span>
            <span>— Institutional Multimodal Vision Core</span>
          </div>
          <div>Built with Next.js, TypeScript, Tailwind CSS &amp; Supabase</div>
        </div>
      </footer>

      {/* Settings Modal */}
      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        userApiKey={userApiKey}
        setUserApiKey={setUserApiKey}
      />

      {/* Persistent Floating Rynex AI Trading Chat Box */}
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
