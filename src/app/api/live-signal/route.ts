import { NextRequest, NextResponse } from 'next/server';
import { MARKET_INSTRUMENTS, findInstrumentSpec } from '@/lib/markets';
import { fetchSingleLiveQuote } from '@/lib/live-feed';
import { analyzeMultiTimeframeSignal } from '@/lib/technical-engine';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const instrumentParam = searchParams.get('instrument') || 'BTC/USD';
  const timeframeParam = searchParams.get('timeframe') || '15m';

  try {
    const spec = findInstrumentSpec(instrumentParam) || MARKET_INSTRUMENTS[0];
    const single = await fetchSingleLiveQuote(spec.symbol);
    const analysis = await analyzeMultiTimeframeSignal(spec, timeframeParam, single.livePrice);

    return NextResponse.json({
      ...analysis,
      priceSource: single.source,
      status: 'active',
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to compute multi-timeframe live signal';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
