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
import { getOrCreateLockedSignal } from '@/lib/signal-lock-store';
import {
  LockedSignalPrediction,
  LiveDivergenceAlert,
  getTimeframeSpec,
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
    [/\b(eur\/?jpy|eurjpy)\b/i, 'EUR/JPY'],
    [/\b(gbp\/?jpy|gbpjpy)\b/i, 'GBP/JPY'],
    [/\b(xau\/?usd|xauusd|xau|gold)\b/i, 'XAU/USD'],
    [/\b(xag\/?usd|xagusd|xag|silver)\b/i, 'XAG/USD'],
    [/\b(usoil|wti|crude|oil)\b/i, 'USOIL'],
    [/\b(nvda|nvidia)\b/i, 'NVDA'],
    [/\b(aapl|apple)\b/i, 'AAPL'],
    [/\b(tsla|tesla)\b/i, 'TSLA'],
    [/\b(msft|microsoft)\b/i, 'MSFT'],
    [/\b(spx|s&p|sp500|spx500|us500)\b/i, 'SPX500'],
    [/\b(nas100|us100|nasdaq|ixic|ndx)\b/i, 'NAS100'],
    [/\b(us30|dj30|dow)\b/i, 'US30'],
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

function detectTimeframeInText(text: string, fallbackTf = '1D'): string {
  // Check exact case-sensitive 1M before case-insensitive checks so '1M' (month) !== '1m' (minute)
  if (/\b1M\b/.test(text) || /\b(1\s?mo|1\s?month|monthly|long\s?term)\b/i.test(text)) return '1M';
  if (/\b(1\s?w|1\s?wk|1\s?week|weekly)\b/i.test(text)) return '1W';
  const lower = text.toLowerCase();
  if (/\b(1\s?d|daily|1\s?day)\b/.test(lower)) return '1D';
  if (/\b(4\s?h|4\s?hr|4\s?hours)\b/.test(lower)) return '4h';
  if (/\b(1\s?h|1\s?hr|1\s?hour)\b/.test(lower)) return '1h';
  if (/\b(30\s?m|30\s?min|30\s?minutes)\b/.test(lower)) return '30m';
  if (/\b(15\s?m|15\s?min|15\s?minutes)\b/.test(lower)) return '15m';
  if (/\b(5\s?m|5\s?min|5\s?minutes)\b/.test(lower)) return '5m';
  if (/\b(1\s?min|1\s?minute)\b/.test(lower) || /\b1m\b/.test(text)) return '1m';
  return fallbackTf || '1D';
}

function buildQuantitativeReply(params: {
  message: string;
  spec: MarketInstrumentSpec;
  locked: LockedSignalPrediction;
  divergence: LiveDivergenceAlert;
  livePrice: number | null;
  allMarkets?: LiveMarketQuote[] | null;
  chartContext?: ActiveChartContext | null;
}): string {
  const { message, spec, locked, divergence, livePrice, allMarkets, chartContext } = params;
  const lower = message.toLowerCase();

  if (
    chartContext &&
    chartContext.instrument &&
    /\b(upload|screenshot|my chart|analyzed chart|this setup|why\s+(buy|sell|hold))\b/i.test(lower)
  ) {
    return [
      `**Uploaded Chart Summary — ${chartContext.instrument} (${chartContext.timeframe})**`,
      `• **Signal:** **${chartContext.recommendation}** (Alignment Score: ${chartContext.confidenceScore ?? 70}%)`,
      `• **Entry Zone:** ${chartContext.entryZone}`,
      `• **Stop Loss:** ${chartContext.stopLoss}`,
      `• **Targets:** ${chartContext.takeProfit1} | ${chartContext.takeProfit2}`,
      `• **Risk / Reward:** ${chartContext.riskToReward}`,
      '',
      `**Decision Rationale:** ${chartContext.whyRecommendation || 'Evaluated using chart structure, key support/resistance, and EMA/momentum alignment.'}`,
      `*Risk Note: Setup confidence measures technical indicator confluence, not guaranteed probability of profit.*`,
    ].join('\n');
  }

  if (
    allMarkets &&
    allMarkets.length > 0 &&
    /\b(all market|best\s+(pair|coin|stock|setup|trade|signal|opportunity)|top\s+(setup|pick|mover)|which\s+(pair|market|coin))\b/i.test(
      lower
    )
  ) {
    const directional = allMarkets.filter((q) => q.signal === 'BUY' || q.signal === 'SELL');
    const pool = directional.length > 0 ? directional : allMarkets;
    const ranked = [...pool]
      .sort((a, b) => (b.signalConfidence ?? 50) - (a.signalConfidence ?? 50))
      .slice(0, 5);

    const lines = ranked.map((q) => {
      const priceStr = formatMarketPrice(q.price, q.decimals, q.unitPrefix);
      return `• **${q.symbol}** (${priceStr}) — **${q.signal || 'HOLD'}** | Alignment: **${q.signalConfidence ?? 55}%**${
        q.tp1ProfitPercent ? ` | Est. Target: **+${q.tp1ProfitPercent}%**` : ' | Conflicting Indicators'
      }`;
    });

    return [
      `**Top Locked Setups Across All 19 Live Markets (Completed 1h Candles):**`,
      ...lines,
      '',
      `**Risk Discipline:** Setups with conflicting indicators strictly output **HOLD** instead of forcing an entry. Signals stay locked until candle close.`,
      `*Predictions are never guaranteed; always enforce your Stop Loss.*`,
    ].join('\n');
  }

  const priceDisplay =
    livePrice !== null
      ? formatMarketPrice(livePrice, spec.decimals, spec.unitPrefix ?? '')
      : locked.entryPrice;

  const warningBlock = divergence.hasWarning && divergence.message ? [`⚠️ **${divergence.message}**`, ''] : [];
  const isLong = locked.horizonType === 'Long-Term' || locked.timeframe === '1D' || locked.timeframe === '1W' || locked.timeframe === '1M';
  const startUtc = isLong ? locked.startTime.slice(0, 10) : locked.startTime.substring(11, 16) + ' UTC';
  const expiryUtc = isLong ? locked.expiryTime.slice(0, 10) : locked.expiryTime.substring(11, 16) + ' UTC';

  return [
    `**${spec.symbol} (${locked.timeframeLabel}) — Locked Signal:** **${locked.recommendation}**`,
    ...warningBlock,
    `• **Status:** LOCKED (${startUtc} → ${expiryUtc}) • **Trend:** ${locked.marketTrend} *(Macro: ${locked.macroTrend})*`,
    `• **Live Price:** \`${priceDisplay}\` | **Locked Entry:** \`${locked.entryPrice}\``,
    `• **Target Price:** \`${locked.targetPrice}\`${locked.tp2Numeric ? ` | TP2: \`${locked.targetPrice2}\`` : ''}`,
    `• **Stop Loss:** \`${locked.stopLoss}\` | **Risk/Reward:** \`${locked.riskToReward}\``,
    `• **Technical Confidence:** ${locked.confidenceScore}% *(Indicator alignment score — not win probability)*`,
    '',
    `**Completed-Candle Proof (${locked.candlesAnalyzed} bars):**`,
    `• RSI(14): **${locked.indicators.rsi14}** (${locked.indicators.rsiState}) | MACD: **${locked.indicators.macdBias}**`,
    `• EMA 9/21/50: \`${locked.indicators.ema9}\` / \`${locked.indicators.ema21}\` / \`${locked.indicators.ema50}\`${
      locked.indicators.ema200 !== null ? ` / EMA200: \`${locked.indicators.ema200}\`` : ' *(EMA200 <200 bars)*'
    }`,
    `• Candlestick: ${locked.indicators.candlestickPattern} | ATR Volatility: ${locked.indicators.volatilityRegime}`,
    `• **Reasoning:** ${locked.reasoning.summary}`,
    `*${locked.riskWarning}*`,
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
    const tfSpec = getTimeframeSpec(detectTimeframeInText(message, context.activeTimeframe || '1h'));

    const wantsAllMarkets = /\b(all market|best\s+(pair|coin|stock|setup|trade|signal|opportunity)|top\s+(setup|pick|mover)|which\s+(pair|market|coin))\b/i.test(
      message
    );

    const [singleQuote, allMarkets] = await Promise.all([
      fetchSingleLiveQuote(spec.symbol),
      wantsAllMarkets ? fetchAllLiveMarkets() : Promise.resolve(null),
    ]);

    const { signal: locked, divergence } = await getOrCreateLockedSignal(
      spec,
      tfSpec.id,
      singleQuote.livePrice,
      singleQuote.source
    );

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
                  `${q.symbol}: price=${q.price}, 24hChg=${q.changePercent}%, signal=${q.signal}, alignment=${q.signalConfidence}%`
              )
              .join('\n')}`
          : '';

        const uploadedChartBlock = context.lastChartAnalysis
          ? `\nUSER'S LAST UPLOADED CHART ANALYSIS:\n${JSON.stringify(context.lastChartAnalysis)}`
          : '';

        const prompt = `You are Rynex AI Copilot — an institutional risk-first trading assistant inside Rynex Trader.
RULES:
1. Keep responses structured and concise.
2. Respect the LOCKED PREDICTION below — NEVER contradict its locked recommendation (${locked.recommendation}) for the active candle window (${locked.startTime} to ${locked.expiryTime}).
3. If there is a live divergence warning, state it clearly as a separate warning while noting the original locked signal remains until candle close.
4. Distinguish prediction confidence (indicator alignment score) from probability of profit, and explicitly state predictions are not guaranteed.
5. Never invent indicator readings or prices not present in the verified JSON below.

VERIFIED LOCKED SIGNAL FOR ${spec.symbol} (${tfSpec.label}):
${JSON.stringify(locked)}
LIVE PRICE CHECK: ${singleQuote.livePrice}
DIVERGENCE ALERT: ${JSON.stringify(divergence)}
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
        locked,
        divergence,
        livePrice: singleQuote.livePrice,
        allMarkets,
        chartContext: context.lastChartAnalysis,
      });
    }

    const topPick =
      wantsAllMarkets && allMarkets && allMarkets.length > 0
        ? [...allMarkets].sort((a, b) => (b.signalConfidence ?? 50) - (a.signalConfidence ?? 50))[0]
        : null;

    return NextResponse.json({
      reply: replyText,
      detectedSymbol: topPick ? topPick.symbol : spec.symbol,
      detectedTimeframe: topPick ? topPick.bestTimeframe || '1h' : tfSpec.id,
      signal: topPick ? topPick.signal || 'HOLD' : locked.recommendation,
      engineUsed,
      timestamp: new Date().toISOString(),
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to process AI chat message';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
