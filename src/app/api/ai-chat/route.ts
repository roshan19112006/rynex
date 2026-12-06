import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';
import {
  MARKET_INSTRUMENTS,
  MarketInstrumentSpec,
  findInstrumentSpec,
  formatMarketPrice,
  LiveMarketQuote,
} from '@/lib/markets';
import { fetchAllLiveMarkets, fetchSingleLiveQuote } from '@/lib/live-feed';
import {
  analyzeMultiTimeframeSignal,
  MultiTimeframeAnalysisResponse,
} from '@/lib/technical-engine';

interface ChatMessageInput {
  role: 'user' | 'assistant';
  content: string;
}

interface ActiveChartContext {
  instrument?: string;
  timeframe?: string;
  recommendation?: string;
  entryZone?: string;
  stopLoss?: string;
  takeProfit1?: string;
  takeProfit2?: string;
  riskToReward?: string;
  confidenceScore?: number;
  whyRecommendation?: string;
}

function detectInstrumentInText(text: string, fallbackSymbol?: string): MarketInstrumentSpec {
  const lower = text.toLowerCase();

  // Direct alias matching
  const aliases: Array<[RegExp, string]> = [
    [/\b(btc|bitcoin)\b/i, 'BTC/USD'],
    [/\b(eth|ethereum)\b/i, 'ETH/USD'],
    [/\b(sol|solana)\b/i, 'SOL/USD'],
    [/\b(bnb|binance)\b/i, 'BNB/USD'],
    [/\b(xrp|ripple)\b/i, 'XRP/USD'],
    [/\b(eur\/?usd|euro)\b/i, 'EUR/USD'],
    [/\b(gbp\/?usd|pound|cable)\b/i, 'GBP/USD'],
    [/\b(usd\/?jpy|yen)\b/i, 'USD/JPY'],
    [/\b(aud\/?usd|aussie)\b/i, 'AUD/USD'],
    [/\b(usd\/?chf|swiss|franc)\b/i, 'USD/CHF'],
    [/\b(usd\/?cad|loonie)\b/i, 'USD/CAD'],
    [/\b(xau\/?usd|xau|gold)\b/i, 'XAU/USD'],
    [/\b(xag\/?usd|xag|silver)\b/i, 'XAG/USD'],
    [/\b(nvda|nvidia)\b/i, 'NVDA'],
    [/\b(aapl|apple)\b/i, 'AAPL'],
    [/\b(tsla|tesla)\b/i, 'TSLA'],
    [/\b(msft|microsoft)\b/i, 'MSFT'],
    [/\b(spx|s&p|sp500|spx500)\b/i, 'SPX500'],
    [/\b(nas100|nasdaq|ixic|ndx)\b/i, 'NAS100'],
  ];

  for (const [pattern, symbol] of aliases) {
    if (pattern.test(lower)) {
      const found = findInstrumentSpec(symbol);
      if (found) return found;
    }
  }

  if (fallbackSymbol) {
    const found = findInstrumentSpec(fallbackSymbol);
    if (found) return found;
  }

  return MARKET_INSTRUMENTS[0];
}

function detectTimeframeInText(text: string, fallbackTf = '15m'): string {
  const lower = text.toLowerCase();
  if (/\b(1\s?m|1\s?min|1\s?minute)\b/.test(lower)) return '1m';
  if (/\b(5\s?m|5\s?min|5\s?minutes)\b/.test(lower)) return '5m';
  if (/\b(15\s?m|15\s?min|15\s?minutes)\b/.test(lower)) return '15m';
  if (/\b(30\s?m|30\s?min|30\s?minutes)\b/.test(lower)) return '30m';
  if (/\b(1\s?h|1\s?hr|1\s?hour)\b/.test(lower)) return '1h';
  if (/\b(4\s?h|4\s?hr|4\s?hours)\b/.test(lower)) return '4h';
  if (/\b(1\s?d|daily)\b/.test(lower)) return '1D';
  return fallbackTf || '15m';
}

function buildQuantitativeReply(params: {
  message: string;
  spec: MarketInstrumentSpec;
  tf: string;
  mtf: MultiTimeframeAnalysisResponse;
  allMarkets?: LiveMarketQuote[] | null;
  chartContext?: ActiveChartContext | null;
}): string {
  const { message, spec, tf, mtf, allMarkets, chartContext } = params;
  const lower = message.toLowerCase();
  const sig = mtf.activeSignal;

  // 1. User asking about uploaded chart screenshot explanation
  if (
    chartContext &&
    chartContext.instrument &&
    (/\b(upload|screenshot|my chart|analyzed chart|this setup|why\s+(buy|sell|hold))\b/i.test(lower))
  ) {
    return [
      `**Uploaded Chart Summary — ${chartContext.instrument} (${chartContext.timeframe})**`,
      `• **Signal:** **${chartContext.recommendation}** (Confidence: ${chartContext.confidenceScore ?? 75}%)`,
      `• **Entry Zone:** ${chartContext.entryZone}`,
      `• **Stop Loss:** ${chartContext.stopLoss}`,
      `• **Target 1 / Target 2:** ${chartContext.takeProfit1} | ${chartContext.takeProfit2}`,
      `• **Risk / Reward:** ${chartContext.riskToReward}`,
      '',
      `**Decision Rationale:** ${chartContext.whyRecommendation || 'Evaluated using chart structure, key support/resistance, and EMA/momentum alignment.'}`,
      '',
      `**Live Market Comparison (${spec.symbol}):** Current live spot is **${formatMarketPrice(sig.livePrice, spec.decimals, spec.unitPrefix ?? '')}** with committed **${sig.recommendation}** bias on ${mtf.recommendedTimeframe}.`,
    ].join('\n');
  }

  // 2. User asking for best opportunities across ALL live markets
  if (
    allMarkets &&
    allMarkets.length > 0 &&
    /\b(all market|best\s+(pair|coin|stock|setup|trade|signal|opportunity)|top\s+(setup|pick|mover)|which\s+(pair|market|coin))\b/i.test(lower)
  ) {
    const ranked = [...allMarkets]
      .sort((a, b) => (b.signalConfidence ?? 70) - (a.signalConfidence ?? 70))
      .slice(0, 5);

    const lines = ranked.map((q) => {
      const priceStr = formatMarketPrice(q.price, q.decimals, q.unitPrefix);
      return `• **${q.symbol}** (${priceStr}) — **${q.signal || 'BUY'}** | Stability: **${q.signalConfidence ?? 75}%** | Est. TP1: **+${q.tp1ProfitPercent ?? 1.5}%** (*Best on ${q.bestTimeframe || '15m'}*)`;
    });

    return [
      `**Top Committed Setups Across All 19 Live Markets (Closed 1h Structure):**`,
      ...lines,
      '',
      `**Recommended Execution Timeframe:** **15m** (Precision Intraday) or **1h** (Maximum Profit & Stability) — avoids 1-minute chop while maintaining 1:2.4 to 1:4.0 R:R targets.`,
      `*Risk Note: Always respect the Stop Loss level and use strict position sizing.*`,
    ].join('\n');
  }

  // 3. User asking specifically about best timeframe
  if (/\b(time\s?frame|which\s+tf|1m\s+vs|best\s+for\s+profit)\b/i.test(lower)) {
    const matrixLines = mtf.timeframeComparison.map(
      (row) =>
        `• **${row.timeframe}** (${row.stabilityRating}): **${row.recommendation}** | Target Potential **+${row.tp1ProfitPercent}% / +${row.tp2ProfitPercent}%** (${row.riskReward})`
    );
    return [
      `**Timeframe Performance Breakdown for ${spec.symbol}:**`,
      ...matrixLines,
      '',
      `**Verdict:** Use **${mtf.recommendedTimeframe}** as your primary execution chart. **15m** gives the best intraday balance of speed and clean structure, while **1h** delivers our highest stability & profit factor. Reserve **1m** strictly for timing entries in the same **${sig.recommendation}** direction.`,
    ].join('\n');
  }

  // 4. Default Live Instrument Trade Plan (BUY/SELL, Entry, SL, TP1, TP2, Real Indicators)
  const priceStr = formatMarketPrice(sig.livePrice, spec.decimals, spec.unitPrefix ?? '');
  return [
    `**${spec.symbol} (${tf}) Live Trade Plan — Committed ${sig.recommendation}**`,
    `• **Current Live Price:** \`${priceStr}\``,
    `• **Market Bias:** **${sig.recommendation}** (${sig.trendStrength} ${sig.indicators.marketPhase} • Higher-TF 1h Anchor: **${sig.indicators.higherTimeframeBias}**) — *${sig.confidence}% Stability*`,
    `• **Entry Zone:** \`${sig.entryZone}\``,
    `• **Stop Loss (SL):** \`${sig.stopLoss}\` (-${sig.riskPercent}% risk)`,
    `• **Take Profit 1:** \`${sig.takeProfit1}\` (+${sig.tp1ProfitPercent}%)`,
    `• **Take Profit 2:** \`${sig.takeProfit2}\` (+${sig.tp2ProfitPercent}%)`,
    `• **Risk / Reward:** \`${sig.riskReward}\``,
    '',
    `**Closed-Candle Proof (${sig.candlesAnalyzed} bars):** EMA20 (${sig.indicators.ema20}) ${
      sig.indicators.ema20 > sig.indicators.ema50 ? '>' : '<'
    } EMA50 (${sig.indicators.ema50}) • RSI(14): **${sig.indicators.rsi14}** • ATR(14): ${sig.indicators.atr14}`,
    `**Optimal Timeframe Suggestion:** Calculated best on **${mtf.recommendedTimeframe}** (${mtf.advisorSummary.split('. ')[1] || 'stronger trend stability & larger targets than 1m'}).`,
    `*Disclaimer: Trading carries risk. Never risk more than 1–2% per trade and always honor your Stop Loss.*`,
  ].join('\n');
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const {
      message = '',
      history = [],
      context = {},
      userApiKey = '',
    }: {
      message: string;
      history?: ChatMessageInput[];
      context?: {
        activeSymbol?: string;
        activeTimeframe?: string;
        activeTab?: string;
        lastChartAnalysis?: ActiveChartContext | null;
      };
      userApiKey?: string;
    } = body;

    if (!message.trim()) {
      return NextResponse.json({ error: 'Please enter a message.' }, { status: 400 });
    }

    const spec = detectInstrumentInText(message, context.activeSymbol);
    const tf = detectTimeframeInText(message, context.activeTimeframe || '15m');

    const wantsAllMarkets = /\b(all market|best\s+(pair|coin|stock|setup|trade|signal|opportunity)|top\s+(setup|pick|mover)|which\s+(pair|market|coin))\b/i.test(
      message
    );

    const [singleQuote, allMarkets] = await Promise.all([
      fetchSingleLiveQuote(spec.symbol),
      wantsAllMarkets ? fetchAllLiveMarkets() : Promise.resolve(null),
    ]);

    const mtf = await analyzeMultiTimeframeSignal(spec, tf, singleQuote.livePrice);

    const geminiKey = userApiKey || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    let replyText = '';
    let engineUsed: 'gemini-chat' | 'quantitative-core' = 'quantitative-core';

    if (geminiKey) {
      try {
        const genAI = new GoogleGenerativeAI(geminiKey);
        const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });

        const recentHistory = (history || [])
          .slice(-6)
          .map((m) => `${m.role === 'user' ? 'Trader' : 'Rynex AI'}: ${m.content}`)
          .join('\n');

        const marketSnapshotBlock = allMarkets
          ? `\nTOP LIVE MARKETS SNAPSHOT:\n${allMarkets
              .slice(0, 12)
              .map(
                (q) =>
                  `${q.symbol}: price=${q.price}, 24hChg=${q.changePercent}%, signal=${q.signal}, stability=${q.signalConfidence}%, tp1=+${q.tp1ProfitPercent}%, bestTf=${q.bestTimeframe}`
              )
              .join('\n')}`
          : '';

        const uploadedChartBlock = context.lastChartAnalysis
          ? `\nUSER'S LAST UPLOADED CHART ANALYSIS:\n${JSON.stringify(context.lastChartAnalysis)}`
          : '';

        const prompt = `You are Rynex AI Copilot — an institutional trading desk assistant built inside the Rynex Trader platform.
RULES:
1. Keep responses crisp, structured with bullet points, and directly actionable.
2. When giving a signal for live markets, strictly commit to BUY or SELL matching the LIVE QUANTITATIVE ENGINE below (do NOT contradict BUY with HOLD or SELL, and do NOT invent fake prices — use only the exact verified prices/levels below).
3. Always mention Stop Loss and Take Profit risk management and never guarantee 100% no-loss profits.
4. Explicitly recommend 15m (Best Intraday Precision) or 1h (Best Profit & Lowest Noise) when discussing timeframe efficiency.

VERIFIED LIVE QUANTITATIVE ENGINE DATA FOR ${spec.symbol} (${tf}):
${JSON.stringify(mtf.activeSignal)}
RECOMMENDED TIMEFRAME: ${mtf.recommendedTimeframe}
TIMEFRAME COMPARISON: ${JSON.stringify(mtf.timeframeComparison)}
${marketSnapshotBlock}
${uploadedChartBlock}

RECENT CONVERSATION:
${recentHistory}

TRADER QUESTION: ${message}
Respond concisely in markdown:`;

        const aiResp = await model.generateContent(prompt);
        const text = aiResp.response.text()?.trim();
        if (text) {
          replyText = text;
          engineUsed = 'gemini-chat';
        }
      } catch (err) {
        console.warn('Gemini chat fallback triggered:', err);
      }
    }

    if (!replyText) {
      replyText = buildQuantitativeReply({
        message,
        spec,
        tf,
        mtf,
        allMarkets,
        chartContext: context.lastChartAnalysis,
      });
    }

    const topPick =
      wantsAllMarkets && allMarkets && allMarkets.length > 0
        ? [...allMarkets].sort((a, b) => (b.signalConfidence ?? 70) - (a.signalConfidence ?? 70))[0]
        : null;

    return NextResponse.json({
      reply: replyText,
      detectedSymbol: topPick ? topPick.symbol : spec.symbol,
      detectedTimeframe: topPick ? topPick.bestTimeframe || '1h' : tf,
      signal: topPick ? topPick.signal || 'BUY' : mtf.activeSignal.recommendation,
      recommendedTimeframe: mtf.recommendedTimeframe,
      engineUsed,
      timestamp: new Date().toISOString(),
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to process AI chat message';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
