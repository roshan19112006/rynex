import { NextRequest, NextResponse } from 'next/server';
import { MARKET_INSTRUMENTS, findInstrumentSpec } from '@/lib/markets';
import { fetchSingleLiveQuote } from '@/lib/live-feed';
import { getOrCreateLockedSignal } from '@/lib/signal-lock-store';
import { getTimeframeSpec } from '@/lib/technical-engine';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const instrumentParam = searchParams.get('instrument') || 'BTC/USD';
  const timeframeParam = searchParams.get('timeframe') || '1h';

  try {
    const spec = findInstrumentSpec(instrumentParam) || MARKET_INSTRUMENTS[0];
    const tfSpec = getTimeframeSpec(timeframeParam);
    const single = await fetchSingleLiveQuote(spec.symbol);

    const { signal, divergence, history } = await getOrCreateLockedSignal(
      spec,
      tfSpec.id,
      single.livePrice,
      single.source
    );

    return NextResponse.json({
      activeSignal: signal,
      divergence,
      history,
      livePrice: single.livePrice,
      priceSource: single.source,
      status: Date.now() < Date.parse(signal.expiryTime) ? 'ACTIVE' : 'EXPIRED',
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to evaluate locked signal';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
