'use client';

import React, { useState, useRef, useEffect, memo } from 'react';
import {
  MessageSquare,
  X,
  Send,
  Sparkles,
  Bot,
  Trash2,
  Maximize2,
  Minimize2,
  CandlestickChart,
  TrendingUp,
  TrendingDown,
  MinusCircle,
  Zap,
} from 'lucide-react';
import { ChartAnalysisResult } from '@/types/analysis';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  detectedSymbol?: string;
  detectedTimeframe?: string;
  signal?: 'BUY' | 'SELL' | 'HOLD';
  engineUsed?: string;
  timestamp: string;
}

interface AiTradingChatProps {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  activeSymbol: string;
  activeTimeframe: string;
  activeTab: string;
  currentAnalysis: ChartAnalysisResult | null;
  userApiKey: string;
  onOpenChart?: (symbol: string, timeframe?: string) => void;
}

const QUICK_PROMPTS = [
  'Best setup across all markets?',
  'Long-term 1W outlook for XAU/USD',
  '1D prediction for BTC/USD',
  '1M monthly outlook for NVDA',
];

const CHAT_TIMEFRAMES = ['1m', '5m', '15m', '1h', '4h', '1D', '1W', '1M'] as const;

function renderFormattedLine(line: string, idx: number) {
  if (!line.trim()) return <div key={idx} className="h-1.5" />;

  // Split by **bold**, *italic*, or `code`
  const tokens = line.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return (
    <p key={idx} className="leading-relaxed">
      {tokens.map((tok, i) => {
        if (tok.startsWith('**') && tok.endsWith('**')) {
          const inner = tok.slice(2, -2);
          if (inner === 'BUY') {
            return (
              <span
                key={i}
                className="inline-flex items-center px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 font-black border border-emerald-500/30 text-[11px]"
              >
                BUY
              </span>
            );
          }
          if (inner === 'SELL') {
            return (
              <span
                key={i}
                className="inline-flex items-center px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-300 font-black border border-rose-500/30 text-[11px]"
              >
                SELL
              </span>
            );
          }
          if (inner === 'HOLD') {
            return (
              <span
                key={i}
                className="inline-flex items-center px-1.5 py-0.2 rounded bg-slate-700/70 text-slate-200 font-black border border-slate-600/60 text-[11px]"
              >
                HOLD
              </span>
            );
          }
          return (
            <strong key={i} className="font-bold text-white">
              {inner}
            </strong>
          );
        }
        if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
          return (
            <em key={i} className="italic text-slate-300">
              {tok.slice(1, -1)}
            </em>
          );
        }
        if (tok.startsWith('`') && tok.endsWith('`')) {
          return (
            <code
              key={i}
              className="px-1.5 py-0.5 rounded bg-slate-950/90 border border-slate-700/80 font-mono text-[11px] text-cyan-300"
            >
              {tok.slice(1, -1)}
            </code>
          );
        }
        return <React.Fragment key={i}>{tok}</React.Fragment>;
      })}
    </p>
  );
}

export const AiTradingChat: React.FC<AiTradingChatProps> = memo(function AiTradingChat({
  isOpen,
  setIsOpen,
  activeSymbol,
  activeTimeframe,
  activeTab,
  currentAnalysis,
  userApiKey,
  onOpenChart,
}) {
  const [chatTf, setChatTf] = useState<string>(activeTimeframe || '15m');
  const [isExpanded, setIsExpanded] = useState(false);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: [
        '**Welcome to Rynex AI Trading Copilot.**',
        'Ask me for live **BUY** / **SELL** plans, Stop Loss & Take Profit targets across Forex, Gold, Silver, Crypto, and Stocks, or ask about your uploaded chart screenshot.',
        '• Use **15m** / **1h** for optimal profit factor, or select **1m** anytime for fast scalp timing.',
      ].join('\n'),
      timestamp: '',
    },
  ]);

  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activeTimeframe) setChatTf(activeTimeframe);
  }, [activeTimeframe]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isOpen, isSending]);

  const sendMessage = async (textOverride?: string) => {
    const content = (textOverride ?? input).trim();
    if (!content || isSending) return;

    const userMsg: ChatMessage = {
      id: 'u_' + Date.now().toString(36),
      role: 'user',
      content,
      timestamp: new Date().toISOString().substring(11, 16),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!textOverride) setInput('');
    setIsSending(true);

    try {
      const res = await fetch('/api/ai-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: content,
          history: nextHistory
            .filter((m) => m.id !== 'welcome')
            .slice(-8)
            .map((m) => ({ role: m.role, content: m.content })),
          context: {
            activeSymbol,
            activeTimeframe: chatTf,
            activeTab,
            lastChartAnalysis: currentAnalysis
              ? {
                  instrument: currentAnalysis.marketDetails.instrument,
                  timeframe: currentAnalysis.marketDetails.timeframe,
                  recommendation: currentAnalysis.recommendation,
                  entryZone: currentAnalysis.entryZone,
                  stopLoss: currentAnalysis.stopLoss,
                  takeProfit1: currentAnalysis.takeProfit1,
                  takeProfit2: currentAnalysis.takeProfit2,
                  riskToReward: currentAnalysis.riskToReward,
                  confidenceScore: currentAnalysis.confidenceScore,
                  whyRecommendation: currentAnalysis.decisionExplanation?.whyRecommendation,
                }
              : null,
          },
          userApiKey: userApiKey || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to reach AI Copilot');
      }

      const botMsg: ChatMessage = {
        id: 'a_' + Date.now().toString(36),
        role: 'assistant',
        content: data.reply,
        detectedSymbol: data.detectedSymbol,
        detectedTimeframe: data.detectedTimeframe,
        signal: data.signal,
        engineUsed: data.engineUsed,
        timestamp: new Date().toISOString().substring(11, 16),
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch (err: unknown) {
      const errText = err instanceof Error ? err.message : 'Unable to get AI response right now.';
      setMessages((prev) => [
        ...prev,
        {
          id: 'err_' + Date.now().toString(36),
          role: 'assistant',
          content: `**Connection Notice:** ${errText}. Please try again.`,
          timestamp: new Date().toISOString().substring(11, 16),
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const handleClear = () => {
    setMessages((prev) => [prev[0]]);
  };

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end">
      {/* Open Chat Panel */}
      {isOpen && (
        <div
          className={`mb-3 flex flex-col bg-[#0b101b]/95 backdrop-blur-xl border border-slate-700/80 rounded-2xl shadow-2xl shadow-black/70 overflow-hidden transition-all ${
            isExpanded
              ? 'w-[calc(100vw-2rem)] sm:w-[540px] h-[660px] max-h-[82vh]'
              : 'w-[calc(100vw-2rem)] sm:w-[410px] h-[540px] max-h-[78vh]'
          }`}
        >
          {/* Chat Header */}
          <div className="p-3.5 bg-gradient-to-r from-slate-900 via-[#10182b] to-slate-900 border-b border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-600 to-cyan-500 flex items-center justify-center shadow-lg shadow-blue-600/30 shrink-0">
                <Bot className="w-4 h-4 text-white" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-extrabold text-white tracking-tight">
                    Rynex AI Chat
                  </span>
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                </div>
                <p className="text-[10px] text-slate-400 truncate">
                  Context: {currentAnalysis ? `${currentAnalysis.marketDetails.instrument} Chart` : `${activeSymbol}`} • Live Data Linked
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleClear}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition"
                title="Clear conversation"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setIsExpanded(!isExpanded)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition hidden sm:inline-flex"
                title={isExpanded ? 'Compact size' : 'Expand chat'}
              >
                {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                title="Close AI Chat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Timeframe Strip inside Chat (includes 1m + 15m/1h best options) */}
          <div className="px-3 py-2 bg-slate-950/70 border-b border-slate-800/80 flex items-center justify-between gap-2 text-[11px]">
            <span className="text-slate-400 font-medium">Chat TF Context:</span>
            <div className="flex items-center gap-1">
              {CHAT_TIMEFRAMES.map((tf) => {
                const active = chatTf === tf;
                return (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => setChatTf(tf)}
                    className={`px-2 py-0.5 rounded-md font-mono font-bold transition flex items-center gap-1 ${
                      active
                        ? 'bg-blue-600 text-white'
                        : tf === '1m'
                        ? 'bg-cyan-950/50 text-cyan-300 border border-cyan-800/40 hover:bg-cyan-900/50'
                        : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
                    }`}
                  >
                    {tf === '1m' && <Zap className="w-2.5 h-2.5" />}
                    {tf}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Messages Feed */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#070b12]">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs space-y-1 shadow-md ${
                      isUser
                        ? 'bg-blue-600 text-white rounded-br-sm'
                        : 'bg-slate-900/95 border border-slate-800 text-slate-200 rounded-bl-sm'
                    }`}
                  >
                    {msg.content.split('\n').map((line, i) => renderFormattedLine(line, i))}

                    {/* Action pill to open discussed chart directly in Live Terminal */}
                    {!isUser && msg.detectedSymbol && onOpenChart && (
                      <div className="pt-2 mt-2 border-t border-slate-800/80 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-[10px] font-mono">
                          {msg.signal === 'BUY' ? (
                            <span className="inline-flex items-center gap-0.5 text-emerald-400 font-bold">
                              <TrendingUp className="w-3 h-3" /> BUY
                            </span>
                          ) : msg.signal === 'SELL' ? (
                            <span className="inline-flex items-center gap-0.5 text-rose-400 font-bold">
                              <TrendingDown className="w-3 h-3" /> SELL
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 text-slate-300 font-bold">
                              <MinusCircle className="w-3 h-3" /> HOLD
                            </span>
                          )}
                          <span className="text-slate-500">•</span>
                          <span className="text-slate-400">
                            {msg.engineUsed === 'gemini-chat' ? 'Gemini + Live Candles' : 'Live Quantitative Core'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenChart(msg.detectedSymbol!, msg.detectedTimeframe)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-blue-300 text-[10px] font-bold transition whitespace-nowrap shrink-0"
                        >
                          <CandlestickChart className="w-3 h-3 shrink-0" />
                          <span>
                            Open {msg.detectedSymbol} ({msg.detectedTimeframe || '15m'})
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                  {msg.timestamp && (
                    <span className="text-[9px] font-mono text-slate-600 mt-1 px-1">
                      {msg.timestamp} UTC
                    </span>
                  )}
                </div>
              );
            })}

            {isSending && (
              <div className="flex items-start">
                <div className="bg-slate-900 border border-slate-800 rounded-2xl rounded-bl-sm px-3.5 py-2.5 text-xs text-slate-400 flex items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-cyan-400 animate-spin" />
                  <span>Analyzing live candles &amp; structure...</span>
                </div>
              </div>
            )}
          </div>

          {/* Quick Prompt Chips */}
          <div className="px-3 py-2 bg-slate-950/90 border-t border-slate-800/80 flex flex-wrap items-center gap-1.5">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={isSending}
                onClick={() => sendMessage(q)}
                className="px-2 py-1 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-blue-500/40 text-[10px] text-slate-300 whitespace-nowrap transition"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Input Box */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="p-3 bg-slate-900/95 border-t border-slate-800 flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about BUY/SELL, SL/TP, XAU, BTC, EUR..."
              className="flex-1 bg-slate-950 border border-slate-800 focus:border-blue-500 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={isSending || !input.trim()}
              className="p-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white shadow-md shadow-blue-600/25 transition"
              title="Send message"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* Floating Toggle Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`flex items-center gap-2 px-4 py-3 rounded-full font-bold text-xs shadow-2xl border transition-all ${
          isOpen
            ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
            : 'bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500 border-blue-400/50 text-white shadow-blue-600/40 hover:scale-105'
        }`}
      >
        {isOpen ? (
          <>
            <X className="w-4 h-4" />
            <span>Close AI Chat</span>
          </>
        ) : (
          <>
            <MessageSquare className="w-4 h-4" />
            <span>AI Trading Chat</span>
            <span className="w-2 h-2 rounded-full bg-emerald-300 animate-ping" />
          </>
        )}
      </button>
    </div>
  );
});
