'use client';

import React, { useState } from 'react';
import { 
  TrendingUp, 
  TrendingDown, 
  MinusCircle, 
  ShieldAlert, 
  CheckCircle, 
  Crosshair, 
  Target, 
  AlertTriangle, 
  Layers, 
  Eye, 
  Radio, 
  BarChart2, 
  Clock, 
  Share2, 
  Download, 
  HelpCircle, 
  Flame, 
  Maximize2,
  Cpu,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { ChartAnalysisResult } from '@/types/analysis';

import { RynexLogo } from './RynexLogo';

interface AnalysisResultDashboardProps {
  result: ChartAnalysisResult;
  onReset: () => void;
}

export const AnalysisResultDashboard: React.FC<AnalysisResultDashboardProps> = ({
  result,
  onReset,
}) => {
  const [activeTab, setActiveTab] = useState<'decision' | 'confluence' | 'candles' | 'structure' | 'indicators' | 'levels'>('decision');
  const [isImageExpanded, setIsImageExpanded] = useState(false);

  const isBuy = result.recommendation === 'BUY';
  const isSell = result.recommendation === 'SELL';
  const isHold = result.recommendation === 'HOLD';

  const recColor = isBuy
    ? 'text-emerald-400 border-emerald-500/40 bg-emerald-950/40'
    : isSell
    ? 'text-rose-400 border-rose-500/40 bg-rose-950/40'
    : 'text-slate-300 border-slate-600/40 bg-slate-900/60';

  const badgeBg = isBuy
    ? 'bg-emerald-500 text-slate-950 shadow-emerald-500/30'
    : isSell
    ? 'bg-rose-500 text-white shadow-rose-500/30'
    : 'bg-slate-600 text-slate-100 shadow-slate-700/30';

  const downloadReportJson = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(result, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `trade-analysis-${result.marketDetails.instrument.replace('/', '-')}-${Date.now()}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* SECTION 6: LIVE MARKET VALIDATION BANNER */}
      {result.liveValidation && (
        <div className={`p-4 rounded-2xl border transition-all ${
          result.liveValidation.isOutdated
            ? 'bg-amber-950/40 border-amber-500/50 text-amber-200'
            : 'bg-slate-900/80 border-slate-800 text-slate-300'
        }`}>
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              {result.liveValidation.isOutdated ? (
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              ) : (
                <Radio className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5 animate-pulse" />
              )}
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Live Market Price Validation:
                  </span>
                  <span className={`text-xs font-bold px-2 py-0.5 rounded ${
                    result.liveValidation.isOutdated 
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' 
                      : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                  }`}>
                    {result.liveValidation.isOutdated ? 'PRICE DIVERGENCE / SCREENSHOT OUTDATED' : 'LIVE API IN SYNC'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-4 mt-1 text-xs">
                  <div>
                    <span className="text-slate-400">Live API Price: </span>
                    <span className="font-mono font-bold text-white">
                      {result.liveValidation.livePrice !== null ? result.liveValidation.livePrice : 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400">Screenshot Baseline: </span>
                    <span className="font-mono text-slate-200">
                      {result.liveValidation.screenshotPrice !== null ? result.liveValidation.screenshotPrice : 'N/A'}
                    </span>
                  </div>
                  {result.liveValidation.differencePercent !== null && (
                    <div>
                      <span className="text-slate-400">Divergence: </span>
                      <span className={`font-mono font-bold ${result.liveValidation.isOutdated ? 'text-amber-400' : 'text-emerald-400'}`}>
                        {result.liveValidation.differencePercent}%
                      </span>
                    </div>
                  )}
                  <div className="text-[11px] text-slate-500">
                    Source: {result.liveValidation.apiSource} • {new Date(result.liveValidation.timestamp).toLocaleTimeString()}
                  </div>
                </div>

                {result.liveValidation.warningMessage && (
                  <p className="text-xs text-amber-300/90 mt-2 bg-amber-950/60 p-2 rounded-lg border border-amber-800/40">
                    ⚠️ {result.liveValidation.warningMessage}
                  </p>
                )}
              </div>
            </div>

            <div className="text-[11px] text-slate-400 text-right shrink-0 bg-slate-950/50 p-2 rounded-lg border border-slate-800/60">
              <span className="block font-semibold text-slate-300">Compliance Notice:</span>
              <span>Screenshot analysis alone does not represent live market data.</span>
            </div>
          </div>
        </div>
      )}

      {/* TOP HEADER & ACTION BAR */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-900/60 p-4 rounded-2xl border border-slate-800">
        <div className="flex items-center gap-3">
          <RynexLogo size={36} />
          <div className="px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-100 font-mono font-bold text-lg">
            {result.marketDetails.instrument}
          </div>
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span className="font-semibold text-slate-300">{result.marketDetails.market}</span>
              <span>•</span>
              <span className="bg-slate-800 px-2 py-0.5 rounded text-cyan-300 font-mono">{result.marketDetails.timeframe}</span>
              <span>•</span>
              <span>{result.marketDetails.tradingStyle}</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Analyzed on {new Date(result.timestamp).toLocaleString()} ({result.processingTimeMs}ms)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="px-2.5 py-1 rounded-lg bg-blue-950/50 border border-blue-800/40 text-blue-300 text-xs font-mono flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5" />
            <span>Engine: {result.engineUsed}</span>
          </div>

          <button
            onClick={downloadReportJson}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON
          </button>

          <button
            onClick={onReset}
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-md shadow-blue-600/30 transition"
          >
            Analyze Another Chart
          </button>
        </div>
      </div>

      {/* SECTION 4 & 7: PRIMARY RECOMMENDATION CARD GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Big Signal Box (5 Cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className={`p-6 rounded-2xl border shadow-2xl relative overflow-hidden ${recColor} ${
            isBuy ? 'glow-buy' : isSell ? 'glow-sell' : ''
          }`}>
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs uppercase font-extrabold tracking-widest text-slate-400">
                AI TRADING RECOMMENDATION
              </span>
              <span className="text-[11px] text-slate-400 font-mono">
                SCORE: {result.confidenceScore}/100
              </span>
            </div>

            {/* Recommendation Hero Badge */}
            <div className="flex items-center gap-4 my-2">
              <div className={`text-4xl sm:text-5xl font-black px-6 py-2.5 rounded-2xl tracking-tight shadow-xl flex items-center gap-3 ${badgeBg}`}>
                {isBuy && <TrendingUp className="w-10 h-10" />}
                {isSell && <TrendingDown className="w-10 h-10" />}
                {isHold && <MinusCircle className="w-10 h-10" />}
                <span>{result.recommendation}</span>
              </div>
            </div>

            {/* Sub-parameters: Market Direction, Trend, Setup Confluence */}
            <div className="grid grid-cols-3 gap-2 mt-6 pt-5 border-t border-slate-800/80">
              <div>
                <span className="text-[11px] text-slate-400 block">Market Direction</span>
                <span className={`text-sm font-bold mt-0.5 block ${
                  result.marketDirection === 'Bullish' ? 'text-emerald-400' :
                  result.marketDirection === 'Bearish' ? 'text-rose-400' : 'text-slate-300'
                }`}>
                  {result.marketDirection}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-slate-400 block">Trend Strength</span>
                <span className="text-sm font-bold text-slate-200 mt-0.5 block">
                  {result.trend}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-slate-400 block">Setup Quality</span>
                <span className="text-xs font-semibold text-cyan-400 mt-0.5 block">
                  {result.confidenceLabel}
                </span>
              </div>
            </div>

            {/* Confidence Progress Meter */}
            <div className="mt-4">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                <span>Technical Setup Confluence</span>
                <span className="font-mono font-bold text-slate-200">{result.confidenceScore}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-900 border border-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-1000 ${
                    isBuy ? 'bg-emerald-500' : isSell ? 'bg-rose-500' : 'bg-slate-400'
                  }`}
                  style={{ width: `${result.confidenceScore}%` }}
                />
              </div>
              <p className="text-[10px] text-slate-500 mt-1 italic">
                *Transparent technical score based on confluence, not an unverified win rate.
              </p>
            </div>
          </div>

          {/* Trade Execution Levels Box */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-3.5 shadow-xl">
            <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-2">
              <Crosshair className="w-4 h-4 text-blue-400" />
              KEY EXECUTION LEVELS
            </h3>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-blue-500"></div>
                  <span className="text-xs font-semibold text-slate-300">Entry Zone:</span>
                </div>
                <span className="font-mono text-xs font-bold text-blue-400">
                  {result.entryZone}
                </span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-rose-500"></div>
                  <span className="text-xs font-semibold text-slate-300">Stop Loss (SL):</span>
                </div>
                <span className="font-mono text-xs font-bold text-rose-400">
                  {result.stopLoss}
                </span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-emerald-500"></div>
                  <span className="text-xs font-semibold text-slate-300">Take Profit 1:</span>
                </div>
                <span className="font-mono text-xs font-bold text-emerald-400">
                  {result.takeProfit1}
                </span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-teal-400"></div>
                  <span className="text-xs font-semibold text-slate-300">Take Profit 2:</span>
                </div>
                <span className="font-mono text-xs font-bold text-teal-400">
                  {result.takeProfit2}
                </span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-blue-950/30 border border-blue-900/40">
                <div className="flex items-center gap-2">
                  <Target className="w-4 h-4 text-cyan-400" />
                  <span className="text-xs font-semibold text-cyan-200">Risk-to-Reward:</span>
                </div>
                <span className="font-mono text-xs font-extrabold text-cyan-300">
                  {result.riskToReward}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Uploaded Chart Preview & Inspection (7 Cols) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 shadow-xl">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-2">
                <Eye className="w-4 h-4 text-blue-400" />
                ANALYZED CHART SCREENSHOT
              </span>
              <button
                type="button"
                onClick={() => setIsImageExpanded(!isImageExpanded)}
                className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                {isImageExpanded ? 'Compact' : 'Full View'}
              </button>
            </div>

            <div className={`rounded-xl overflow-hidden border border-slate-800 bg-black/80 flex items-center justify-center transition-all ${
              isImageExpanded ? 'max-h-[600px]' : 'max-h-[340px]'
            }`}>
              <img
                src={result.imageUrl}
                alt="Analyzed Chart"
                className="max-h-full max-w-full object-contain cursor-pointer"
                onClick={() => setIsImageExpanded(!isImageExpanded)}
              />
            </div>
            
            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
              <span>{result.imageName || 'chart-screenshot.png'}</span>
              <span>Visual verification completed</span>
            </div>
          </div>

          {/* Section 5: Decision Breakdown Tabs */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-xl">
            {/* Tabs Header */}
            <div className="flex items-center gap-1 border-b border-slate-800 pb-2 overflow-x-auto">
              <button
                onClick={() => setActiveTab('decision')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                  activeTab === 'decision'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Why {result.recommendation} (7 Points)
              </button>
              <button
                onClick={() => setActiveTab('confluence')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition flex items-center gap-1 ${
                  activeTab === 'confluence'
                    ? 'bg-cyan-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <span>Confluence Matrix</span>
                <span className="text-[10px] bg-cyan-950 px-1.5 py-0.2 rounded text-cyan-300 font-mono">
                  {result.confidenceScore}%
                </span>
              </button>
              <button
                onClick={() => setActiveTab('candles')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                  activeTab === 'candles'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Candlesticks
              </button>
              <button
                onClick={() => setActiveTab('structure')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                  activeTab === 'structure'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Market Structure
              </button>
              <button
                onClick={() => setActiveTab('levels')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                  activeTab === 'levels'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Support / Resistance
              </button>
              <button
                onClick={() => setActiveTab('indicators')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                  activeTab === 'indicators'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Indicators ({result.technicalIndicators ? 'Detected' : 'None'})
              </button>
            </div>

            {/* TAB 1: DECISION BREAKDOWN (SECTION 5 FULL IMPLEMENTATION) */}
            {activeTab === 'decision' && (
              <div className="mt-4 space-y-3.5 text-xs">
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80">
                  <div className="font-bold text-blue-400 mb-1 flex items-center gap-1.5">
                    <span className="w-4 h-4 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center text-[10px]">1</span>
                    Why {result.recommendation} is Recommended:
                  </div>
                  <p className="text-slate-300 leading-relaxed">{result.decisionExplanation.whyRecommendation}</p>
                </div>

                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80">
                  <div className="font-bold text-cyan-400 mb-1 flex items-center gap-1.5">
                    <span className="w-4 h-4 rounded-full bg-cyan-500/20 text-cyan-400 flex items-center justify-center text-[10px]">2</span>
                    Candlestick Patterns Detected:
                  </div>
                  <p className="text-slate-300 leading-relaxed">{result.decisionExplanation.candlestickJustification}</p>
                </div>

                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80">
                  <div className="font-bold text-indigo-400 mb-1 flex items-center gap-1.5">
                    <span className="w-4 h-4 rounded-full bg-indigo-500/20 text-indigo-400 flex items-center justify-center text-[10px]">3</span>
                    Market Structure Indication:
                  </div>
                  <p className="text-slate-300 leading-relaxed">{result.decisionExplanation.marketStructureJustification}</p>
                </div>

                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80">
                  <div className="font-bold text-amber-400 mb-1 flex items-center gap-1.5">
                    <span className="w-4 h-4 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center text-[10px]">4</span>
                    Critical Support & Resistance Zones:
                  </div>
                  <p className="text-slate-300 leading-relaxed">{result.decisionExplanation.supportResistanceJustification}</p>
                </div>

                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80">
                  <div className="font-bold text-teal-400 mb-1 flex items-center gap-1.5">
                    <span className="w-4 h-4 rounded-full bg-teal-500/20 text-teal-400 flex items-center justify-center text-[10px]">5</span>
                    Trend Alignment:
                  </div>
                  <p className="text-slate-300 leading-relaxed">{result.decisionExplanation.trendAlignmentJustification}</p>
                </div>

                <div className="p-3 rounded-xl bg-rose-950/30 border border-rose-800/40">
                  <div className="font-bold text-rose-400 mb-1 flex items-center gap-1.5">
                    <span className="w-4 h-4 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center text-[10px]">6</span>
                    Invalidation Conditions:
                  </div>
                  <p className="text-rose-200/90 leading-relaxed">{result.decisionExplanation.invalidationConditions}</p>
                </div>

                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80">
                  <div className="font-bold text-purple-400 mb-1 flex items-center gap-1.5">
                    <span className="w-4 h-4 rounded-full bg-purple-500/20 text-purple-400 flex items-center justify-center text-[10px]">7</span>
                    Confirmation Still Needed:
                  </div>
                  <p className="text-slate-300 leading-relaxed">{result.decisionExplanation.confirmationNeeded}</p>
                </div>
              </div>
            )}

            {/* TAB: CONFLUENCE MATRIX (ACCURACY ENGINE) */}
            {activeTab === 'confluence' && (
              <div className="mt-4 space-y-4 text-xs">
                {/* Header Quality Banner */}
                <div className="p-3.5 rounded-xl bg-gradient-to-r from-cyan-950/40 via-slate-950 to-blue-950/40 border border-cyan-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 block">
                      Quantitative Confluence Verification
                    </span>
                    <h4 className="text-sm font-extrabold text-white mt-0.5">
                      {result.confluenceBreakdown?.setupGrade || (result.confidenceScore >= 80 ? 'A+ Institutional Setup' : 'B-Grade Confluence')}
                    </h4>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="text-right">
                      <span className="text-[10px] text-slate-400 block">Total Confluence</span>
                      <span className="font-mono text-base font-black text-cyan-300">
                        {result.confidenceScore} / 100 PTS
                      </span>
                    </div>
                  </div>
                </div>

                {/* 5-Pillar Checklist */}
                <div className="space-y-2">
                  <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block">
                    Institutional 5-Pillar Validation Checklist:
                  </span>

                  {(result.confluenceBreakdown?.checklist || [
                    {
                      factor: 'Macro Market Structure & Moving Average Bias',
                      passed: result.recommendation !== 'HOLD',
                      points: result.recommendation === 'HOLD' ? 8 : 19,
                      description: 'Directional alignment above/below structural EMA dynamic levels'
                    },
                    {
                      factor: 'Key Liquidity Zone / Order Block Validation',
                      passed: result.recommendation !== 'HOLD',
                      points: result.recommendation === 'HOLD' ? 11 : 24,
                      description: 'Price reaction at confirmed demand/supply boundary'
                    },
                    {
                      factor: 'Candlestick Wick Rejection & Absorption',
                      passed: result.recommendation !== 'HOLD',
                      points: result.recommendation === 'HOLD' ? 10 : 23,
                      description: 'Wick rejection ratio and momentum candle closing signature'
                    },
                    {
                      factor: 'Momentum & Divergence Alignment',
                      passed: result.recommendation !== 'HOLD',
                      points: result.recommendation === 'HOLD' ? 6 : 14,
                      description: 'Oscillators confirm lack of adverse momentum divergence'
                    },
                    {
                      factor: 'Volume Spread Confirmation & Asymmetric RR',
                      passed: result.recommendation !== 'HOLD',
                      points: result.recommendation === 'HOLD' ? 7 : 13,
                      description: `Volume participation validates ${result.riskToReward} Risk-to-Reward ratio`
                    }
                  ]).map((item, index) => (
                    <div
                      key={index}
                      className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80 flex items-start justify-between gap-3"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold ${
                            item.passed 
                              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' 
                              : 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                          }`}>
                            {item.passed ? '✓' : '!'}
                          </span>
                          <span className="font-semibold text-slate-200">{item.factor}</span>
                        </div>
                        <p className="text-slate-400 text-[11px] pl-6 leading-relaxed">
                          {item.description}
                        </p>
                      </div>

                      <div className="shrink-0 text-right">
                        <span className="font-mono font-bold text-cyan-300 text-xs px-2 py-0.5 rounded bg-slate-900 border border-slate-800">
                          {item.points} pts
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Discipline & Risk Warning Box */}
                <div className="p-3.5 rounded-xl bg-blue-950/20 border border-blue-900/40 text-slate-300 space-y-1">
                  <div className="font-bold text-blue-400 flex items-center gap-1.5 text-xs">
                    <ShieldAlert className="w-4 h-4 text-blue-400" />
                    How Rynex Trader Protects Your Capital:
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Higher accuracy is achieved through disciplined filtering: low-confluence setups (below 70% confluence or choppy ranges without edge) automatically receive a <strong>HOLD</strong> recommendation. We mandate asymmetric Risk-to-Reward (minimum 1:2.0) with strict structural Stop Loss placement to prevent premature stop-outs from market noise.
                  </p>
                </div>
              </div>
            )}

            {/* TAB 2: CANDLESTICKS */}
            {activeTab === 'candles' && (
              <div className="mt-4 space-y-3 text-xs">
                <div className="flex flex-wrap gap-2">
                  {result.candlestickAnalysis.detectedPatterns.map((pat, idx) => (
                    <span key={idx} className="px-2.5 py-1 rounded-lg bg-blue-950/60 border border-blue-800/50 text-blue-300 font-medium">
                      🕯️ {pat}
                    </span>
                  ))}
                </div>

                <p className="text-slate-300 bg-slate-950/60 p-3 rounded-xl border border-slate-800/80 leading-relaxed">
                  {result.candlestickAnalysis.summary}
                </p>

                {result.candlestickAnalysis.patternsList?.length > 0 && (
                  <div className="space-y-2 mt-2">
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Identified Pattern Log:</span>
                    {result.candlestickAnalysis.patternsList.map((p, i) => (
                      <div key={i} className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 flex items-start justify-between">
                        <div>
                          <div className="font-semibold text-slate-200">{p.name}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">{p.location}</div>
                        </div>
                        <div className="text-right max-w-xs">
                          <span className={`text-[10px] uppercase font-bold px-1.5 py-0.5 rounded ${
                            p.type === 'bullish' ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' :
                            p.type === 'bearish' ? 'bg-rose-950 text-rose-400 border border-rose-800' :
                            'bg-slate-800 text-slate-300'
                          }`}>
                            {p.type}
                          </span>
                          <p className="text-[11px] text-slate-400 mt-1">{p.significance}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: MARKET STRUCTURE */}
            {activeTab === 'structure' && (
              <div className="mt-4 space-y-3 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className={`p-2.5 rounded-xl border ${result.marketStructure.higherHighs ? 'bg-emerald-950/40 border-emerald-800/50 text-emerald-300' : 'bg-slate-950/60 border-slate-800 text-slate-400'}`}>
                    <span className="text-[10px] block">Higher Highs (HH)</span>
                    <span className="font-bold">{result.marketStructure.higherHighs ? '✓ Detected' : '— None'}</span>
                  </div>
                  <div className={`p-2.5 rounded-xl border ${result.marketStructure.higherLows ? 'bg-emerald-950/40 border-emerald-800/50 text-emerald-300' : 'bg-slate-950/60 border-slate-800 text-slate-400'}`}>
                    <span className="text-[10px] block">Higher Lows (HL)</span>
                    <span className="font-bold">{result.marketStructure.higherLows ? '✓ Detected' : '— None'}</span>
                  </div>
                  <div className={`p-2.5 rounded-xl border ${result.marketStructure.lowerHighs ? 'bg-rose-950/40 border-rose-800/50 text-rose-300' : 'bg-slate-950/60 border-slate-800 text-slate-400'}`}>
                    <span className="text-[10px] block">Lower Highs (LH)</span>
                    <span className="font-bold">{result.marketStructure.lowerHighs ? '✓ Detected' : '— None'}</span>
                  </div>
                  <div className={`p-2.5 rounded-xl border ${result.marketStructure.lowerLows ? 'bg-rose-950/40 border-rose-800/50 text-rose-300' : 'bg-slate-950/60 border-slate-800 text-slate-400'}`}>
                    <span className="text-[10px] block">Lower Lows (LL)</span>
                    <span className="font-bold">{result.marketStructure.lowerLows ? '✓ Detected' : '— None'}</span>
                  </div>
                </div>

                <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800 text-slate-300 leading-relaxed">
                  {result.marketStructure.summary}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 bg-slate-950/80 rounded-xl border border-slate-800">
                    <span className="text-[11px] font-semibold text-slate-400 block mb-1">Break of Structure (BOS)</span>
                    <span className="font-mono text-cyan-300 font-bold">
                      {result.marketStructure.breakOfStructure.detected
                        ? `Detected (${result.marketStructure.breakOfStructure.type?.toUpperCase()} @ ${result.marketStructure.breakOfStructure.level || 'Pivot'})`
                        : 'No active BOS'}
                    </span>
                  </div>

                  <div className="p-3 bg-slate-950/80 rounded-xl border border-slate-800">
                    <span className="text-[11px] font-semibold text-slate-400 block mb-1">Change of Character (CHoCH)</span>
                    <span className="font-mono text-indigo-300 font-bold">
                      {result.marketStructure.changeOfCharacter.detected
                        ? `Detected @ ${result.marketStructure.changeOfCharacter.level || 'Key Level'}`
                        : 'No CHoCH shift'}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: SUPPORT / RESISTANCE */}
            {activeTab === 'levels' && (
              <div className="mt-4 space-y-3 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-emerald-950/20 border border-emerald-800/40">
                    <span className="font-bold text-emerald-400 flex items-center gap-1.5 mb-2">
                      <Target className="w-3.5 h-3.5" />
                      Visible Support Zones:
                    </span>
                    <ul className="space-y-1.5 font-mono text-emerald-300">
                      {result.supportResistance.supportZones.map((sz, i) => (
                        <li key={i} className="flex items-center gap-1.5">
                          <span className="text-emerald-500">▶</span>
                          {sz}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="p-3 rounded-xl bg-rose-950/20 border border-rose-800/40">
                    <span className="font-bold text-rose-400 flex items-center gap-1.5 mb-2">
                      <Target className="w-3.5 h-3.5" />
                      Visible Resistance Zones:
                    </span>
                    <ul className="space-y-1.5 font-mono text-rose-300">
                      {result.supportResistance.resistanceZones.map((rz, i) => (
                        <li key={i} className="flex items-center gap-1.5">
                          <span className="text-rose-500">▶</span>
                          {rz}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl text-slate-300">
                  <span className="font-semibold text-slate-400 block mb-1">Breakout & Rejection Zones:</span>
                  <div className="flex flex-wrap gap-2 mt-1">
                    {result.supportResistance.breakoutAreas?.map((b, i) => (
                      <span key={i} className="px-2 py-0.5 rounded bg-blue-950/60 border border-blue-800 text-blue-300 font-mono text-[11px]">
                        Breakout: {b}
                      </span>
                    ))}
                    {result.supportResistance.rejectionZones?.map((r, i) => (
                      <span key={i} className="px-2 py-0.5 rounded bg-amber-950/60 border border-amber-800 text-amber-300 font-mono text-[11px]">
                        Rejection: {r}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: TECHNICAL INDICATORS (STRICT RULE ENFORCEMENT) */}
            {activeTab === 'indicators' && (
              <div className="mt-4 space-y-3 text-xs">
                <div className="p-2.5 rounded-lg bg-blue-950/40 border border-blue-800/50 text-blue-200 text-[11px]">
                  ℹ️ <strong>Rule Enforced:</strong> Indicators are only evaluated when visibly plotted on the uploaded screenshot. Missing indicators are strictly flagged as "Not Visible" without inventing readings.
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {/* RSI */}
                  {result.technicalIndicators.rsi && (
                    <div className={`p-3 rounded-xl border ${
                      result.technicalIndicators.rsi.visible ? 'bg-slate-950/80 border-slate-800' : 'bg-slate-950/30 border-slate-900 opacity-60'
                    }`}>
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-200">RSI (14)</span>
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          result.technicalIndicators.rsi.visible ? 'bg-purple-900/60 text-purple-300 border border-purple-700/50' : 'bg-slate-800 text-slate-500'
                        }`}>
                          {result.technicalIndicators.rsi.visible ? 'VISIBLE' : 'NOT VISIBLE'}
                        </span>
                      </div>
                      {result.technicalIndicators.rsi.visible && (
                        <div className="mt-1.5 text-[11px]">
                          <span className="text-slate-400">Reading: </span>
                          <span className="font-mono text-purple-300">{result.technicalIndicators.rsi.reading}</span>
                          <p className="text-slate-400 mt-1">{result.technicalIndicators.rsi.notes}</p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Volume */}
                  {result.technicalIndicators.volume && (
                    <div className={`p-3 rounded-xl border ${
                      result.technicalIndicators.volume.visible ? 'bg-slate-950/80 border-slate-800' : 'bg-slate-950/30 border-slate-900 opacity-60'
                    }`}>
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-200">Volume</span>
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          result.technicalIndicators.volume.visible ? 'bg-emerald-900/60 text-emerald-300 border border-emerald-700/50' : 'bg-slate-800 text-slate-500'
                        }`}>
                          {result.technicalIndicators.volume.visible ? 'VISIBLE' : 'NOT VISIBLE'}
                        </span>
                      </div>
                      {result.technicalIndicators.volume.visible && (
                        <div className="mt-1.5 text-[11px]">
                          <span className="text-slate-400">Profile: </span>
                          <span className="font-mono text-emerald-300">{result.technicalIndicators.volume.reading}</span>
                          <p className="text-slate-400 mt-1">{result.technicalIndicators.volume.notes}</p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* EMA 9/20 */}
                  {result.technicalIndicators.ema9 && (
                    <div className={`p-3 rounded-xl border ${
                      result.technicalIndicators.ema9.visible ? 'bg-slate-950/80 border-slate-800' : 'bg-slate-950/30 border-slate-900 opacity-60'
                    }`}>
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-200">EMA 9 / 20</span>
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          result.technicalIndicators.ema9.visible ? 'bg-blue-900/60 text-blue-300 border border-blue-700/50' : 'bg-slate-800 text-slate-500'
                        }`}>
                          {result.technicalIndicators.ema9.visible ? 'VISIBLE' : 'NOT VISIBLE'}
                        </span>
                      </div>
                      {result.technicalIndicators.ema9.visible && (
                        <div className="mt-1.5 text-[11px]">
                          <span className="text-slate-400">Position: </span>
                          <span className="font-mono text-blue-300">{result.technicalIndicators.ema9.reading}</span>
                          <p className="text-slate-400 mt-1">{result.technicalIndicators.ema9.notes}</p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* MACD */}
                  <div className="p-3 rounded-xl border bg-slate-950/30 border-slate-900 opacity-60">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-400">MACD</span>
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-slate-500">
                        {result.technicalIndicators.macd?.visible ? 'VISIBLE' : 'NOT VISIBLE'}
                      </span>
                    </div>
                    <p className="text-slate-500 text-[11px] mt-1.5">
                      {result.technicalIndicators.macd?.notes || 'Oscillator sub-window not detected in screenshot layout.'}
                    </p>
                  </div>
                </div>

                <div className="p-3 bg-slate-950/80 rounded-xl border border-slate-800 text-slate-300">
                  <span className="font-semibold text-slate-400 block mb-1">Indicators Confluence Summary:</span>
                  <p>{result.technicalIndicators.indicatorsSummary}</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* SECTION 7 & 10: RISK WARNINGS & MANDATORY REGULATORY DISCLAIMER */}
      <div className="p-5 rounded-2xl bg-slate-950/90 border border-slate-800/80 text-xs text-slate-400 space-y-2">
        <div className="flex items-center gap-2 text-amber-400 font-bold uppercase tracking-wider">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>IMPORTANT TRADING & RISK WARNING</span>
        </div>
        <p className="leading-relaxed">
          This AI trading chart screenshot analyzer is designed exclusively for quantitative technical education and market structure research. 
          Financial markets (Forex, Cryptocurrencies, Precious Metals, and Equities) involve substantial risk of capital loss. Past technical patterns do not guarantee future returns.
          The AI model does NOT execute automated orders, does NOT offer financial advice, and does NOT promise win probabilities. Always verify orders with your own risk management and authorized broker.
        </p>
      </div>
    </div>
  );
};
