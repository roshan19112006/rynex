import { NextRequest, NextResponse } from 'next/server';
import { fetchAllLiveMarkets, fetchSingleLiveQuote } from '@/lib/live-feed';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const all = searchParams.get('all');
  const horizon = searchParams.get('horizon') || '1D';
  const instrument = searchParams.get('instrument') || 'EUR/USD';

  try {
    if (all === 'true' || all === '1') {
      const markets = await fetchAllLiveMarkets(horizon);
      return NextResponse.json({
        markets,
        horizon,
        count: markets.length,
        timestamp: new Date().toISOString(),
        status: 'active',
      });
    }

    const result = await fetchSingleLiveQuote(instrument);

    return NextResponse.json({
      instrument,
      livePrice: result.livePrice,
      timestamp: result.timestamp,
      source: result.source,
      quote: result.quote,
      status: result.livePrice !== null ? 'active' : 'unavailable',
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch live market price';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
