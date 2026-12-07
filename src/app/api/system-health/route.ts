import { jsonNoStore, proxyBackendGet } from '@/lib/backend-proxy';
import { MARKET_INSTRUMENTS } from '@/lib/markets';
import { isSupabaseConfigured } from '@/lib/supabase';

export async function GET() {
  const proxied = await proxyBackendGet('/api/system-health');
  if (proxied.ok) {
    return jsonNoStore(proxied.data);
  }

  const tdConfigured = Boolean((process.env.TWELVEDATA_API_KEY || '').trim());
  return jsonNoStore({
    timestamp: new Date().toISOString(),
    storage_mode: isSupabaseConfigured ? 'supabase_frontend_only' : 'unconfigured',
    supabase_configured: isSupabaseConfigured,
    provider: tdConfigured ? 'twelvedata_direct_quotes' : 'unconfigured',
    has_live_credentials: tdConfigured,
    dev_mode: false,
    backend_connected: false,
    backend_notice: proxied.error,
    connected_instruments: 0,
    total_instruments: MARKET_INSTRUMENTS.length,
    active_model_count: 0,
    active_models: [],
    components: [
      {
        component: 'fastapi_backend',
        status: 'UNAVAILABLE',
        provider_name: 'rynex-backend',
        last_heartbeat_at: new Date().toISOString(),
        last_market_update_at: null,
        active_model_version: null,
        details: { message: proxied.error },
      },
    ],
  });
}
