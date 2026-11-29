import { ChartAnalysisResult } from '@/types/analysis';
import { supabase, isSupabaseConfigured } from './supabase';

const LOCAL_STORAGE_KEY = 'rynex_trader_analysis_history';

export async function saveAnalysisResult(result: ChartAnalysisResult): Promise<void> {
  // Always save to localStorage for instant UI feedback (sanitizing image to prevent QuotaExceeded / browser lag)
  if (typeof window !== 'undefined') {
    try {
      const existingJson = localStorage.getItem(LOCAL_STORAGE_KEY) || localStorage.getItem('apex_trader_analysis_history');
      const existing: ChartAnalysisResult[] = existingJson ? JSON.parse(existingJson) : [];
      
      // Store lightweight copy to keep localStorage under 500KB total
      const sanitizedResult: ChartAnalysisResult = {
        ...result,
        imageUrl: result.imageUrl.startsWith('data:') && result.imageUrl.length > 80000 
          ? '' // keep memory clean
          : result.imageUrl,
      };

      // Filter out duplicate if same ID
      const updated = [sanitizedResult, ...existing.filter((item) => item.id !== result.id)].slice(0, 25);
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updated));
    } catch (err) {
      console.warn('LocalStorage save caught safely:', err);
    }
  }

  // Save to Supabase if configured
  if (isSupabaseConfigured && supabase) {
    try {
      const { error } = await supabase.from('chart_analyses').insert([
        {
          id: result.id,
          created_at: result.timestamp,
          instrument: result.marketDetails.instrument,
          market: result.marketDetails.market,
          timeframe: result.marketDetails.timeframe,
          trading_style: result.marketDetails.tradingStyle,
          image_url: result.imageUrl.length < 50000 ? result.imageUrl : '', // save URL or short base64
          recommendation: result.recommendation,
          market_direction: result.marketDirection,
          trend_strength: result.trend,
          entry_zone: result.entryZone,
          stop_loss: result.stopLoss,
          take_profit_1: result.takeProfit1,
          take_profit_2: result.takeProfit2,
          risk_to_reward: result.riskToReward,
          confidence_score: result.confidenceScore,
          candlestick_analysis: result.candlestickAnalysis,
          market_structure: result.marketStructure,
          support_resistance: result.supportResistance,
          technical_indicators: result.technicalIndicators,
          decision_explanation: result.decisionExplanation,
          live_validation: result.liveValidation,
          engine_used: result.engineUsed,
        },
      ]);
      if (error) console.error('Supabase insert error:', error);
    } catch (err) {
      console.error('Supabase error:', err);
    }
  }
}

export async function loadAnalysisHistory(): Promise<ChartAnalysisResult[]> {
  // If Supabase configured, try fetching from it
  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('chart_analyses')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(20);

      if (!error && data && data.length > 0) {
        return data.map((row) => ({
          id: row.id,
          timestamp: row.created_at,
          imageUrl: row.image_url,
          marketDetails: {
            market: row.market,
            instrument: row.instrument,
            timeframe: row.timeframe,
            tradingStyle: row.trading_style,
            manualPrice: '',
          },
          recommendation: row.recommendation,
          marketDirection: row.market_direction,
          trend: row.trend_strength,
          entryZone: row.entry_zone,
          stopLoss: row.stop_loss,
          takeProfit1: row.take_profit_1,
          takeProfit2: row.take_profit_2,
          riskToReward: row.risk_to_reward,
          confidenceScore: row.confidence_score,
          confidenceLabel:
            row.confidence_score >= 75
              ? 'High Setup Quality'
              : row.confidence_score >= 50
              ? 'Moderate Confluence'
              : 'Low / Conflicted',
          candlestickAnalysis: row.candlestick_analysis,
          marketStructure: row.market_structure,
          supportResistance: row.support_resistance,
          technicalIndicators: row.technical_indicators,
          decisionExplanation: row.decision_explanation,
          isChartClear: true,
          liveValidation: row.live_validation,
          engineUsed: row.engine_used,
          processingTimeMs: 1200,
        }));
      }
    } catch (err) {
      console.warn('Could not load from Supabase, falling back to localStorage:', err);
    }
  }

  // Fallback to localStorage
  if (typeof window !== 'undefined') {
    try {
      const existingJson = localStorage.getItem(LOCAL_STORAGE_KEY) || localStorage.getItem('apex_trader_analysis_history');
      if (existingJson) {
        return JSON.parse(existingJson);
      }
    } catch (err) {
      console.warn('Failed reading localStorage history:', err);
    }
  }

  return [];
}
