export type MarketType = 'Forex' | 'Gold' | 'Silver' | 'Cryptocurrency' | 'Stocks';

export type TimeframeType = '1 minute' | '5 minutes' | '15 minutes' | '30 minutes' | '1 hour' | '4 hours' | 'Daily';

export type TradingStyleType = 'Scalping' | 'Intraday' | 'Swing trading';

export type RecommendationType = 'BUY' | 'SELL' | 'HOLD';

export type MarketDirectionType = 'Bullish' | 'Bearish' | 'Neutral';

export type TrendStrengthType = 'Strong' | 'Moderate' | 'Weak';

export interface MarketSelectionState {
  market: MarketType;
  instrument: string;
  timeframe: TimeframeType;
  tradingStyle: TradingStyleType;
  manualPrice: string;
}

export interface CandlestickAnalysis {
  detectedPatterns: string[];
  bullishCandlesIdentified: boolean;
  bearishCandlesIdentified: boolean;
  patternsList: Array<{
    name: string;
    type: 'bullish' | 'bearish' | 'neutral';
    location: string;
    significance: string;
  }>;
  summary: string;
}

export interface MarketStructure {
  currentPhase: 'Uptrend' | 'Downtrend' | 'Sideways market';
  higherHighs: boolean;
  higherLows: boolean;
  lowerHighs: boolean;
  lowerLows: boolean;
  breakOfStructure: {
    detected: boolean;
    type?: 'bullish' | 'bearish';
    level?: string;
  };
  changeOfCharacter: {
    detected: boolean;
    level?: string;
  };
  summary: string;
}

export interface SupportResistance {
  supportZones: string[];
  resistanceZones: string[];
  breakoutAreas: string[];
  rejectionZones: string[];
  keyLevelsSummary: string;
}

export interface IndicatorReading {
  name: string;
  visible: boolean;
  reading?: string;
  signal?: 'bullish' | 'bearish' | 'neutral' | 'overbought' | 'oversold';
  notes?: string;
}

export interface TechnicalIndicators {
  rsi?: IndicatorReading;
  macd?: IndicatorReading;
  ema9?: IndicatorReading;
  ema20?: IndicatorReading;
  ema50?: IndicatorReading;
  ema200?: IndicatorReading;
  bollingerBands?: IndicatorReading;
  volume?: IndicatorReading;
  otherIndicators?: IndicatorReading[];
  conflictDetected: boolean;
  indicatorsSummary: string;
}

export interface DecisionBreakdown {
  whyRecommendation: string;
  candlestickJustification: string;
  marketStructureJustification: string;
  supportResistanceJustification: string;
  trendAlignmentJustification: string;
  invalidationConditions: string;
  confirmationNeeded: string;
}

export interface ConfluenceBreakdown {
  trendScore: number; // max 20
  keyLevelScore: number; // max 25
  candlestickScore: number; // max 25
  momentumScore: number; // max 15
  volumeScore: number; // max 15
  totalScore: number; // 0-100
  setupGrade: 'A+ Institutional Setup' | 'B-Grade Confluence' | 'Consolidation / Low Confluence';
  checklist: Array<{
    factor: string;
    passed: boolean;
    points: number;
    description: string;
  }>;
}

export interface LiveMarketValidation {
  instrument: string;
  livePrice: number | null;
  screenshotPrice: number | null;
  differencePercent: number | null;
  isOutdated: boolean;
  status: 'synced' | 'divergent' | 'outdated' | 'unavailable';
  warningMessage?: string;
  timestamp: string;
  apiSource: string;
}

export interface ChartAnalysisResult {
  id: string;
  timestamp: string;
  imageUrl: string;
  imageName?: string;
  marketDetails: MarketSelectionState;
  
  // Recommendation Card
  recommendation: RecommendationType;
  marketDirection: MarketDirectionType;
  trend: TrendStrengthType;
  entryZone: string;
  stopLoss: string;
  takeProfit1: string;
  takeProfit2: string;
  riskToReward: string;
  confidenceScore: number; // 0-100 technical setup score
  confidenceLabel: 'High Setup Quality' | 'Moderate Confluence' | 'Low / Conflicted';
  
  // Detailed Sections
  candlestickAnalysis: CandlestickAnalysis;
  marketStructure: MarketStructure;
  supportResistance: SupportResistance;
  technicalIndicators: TechnicalIndicators;
  decisionExplanation: DecisionBreakdown;
  confluenceBreakdown?: ConfluenceBreakdown;
  
  // Quality & Verification
  isChartClear: boolean;
  qualityWarning?: string;
  
  // Live Validation
  liveValidation?: LiveMarketValidation;
  
  // Metadata
  engineUsed: 'gemini-vision' | 'openai-vision' | 'deep-heuristics-vision';
  processingTimeMs: number;
}
