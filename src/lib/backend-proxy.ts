import { NextResponse } from 'next/server';

const BACKEND_URL = (process.env.RYNEX_BACKEND_URL || '').replace(/\/+$/, '');

export function isBackendConfigured(): boolean {
  return Boolean(BACKEND_URL);
}

export async function proxyBackendGet<T = unknown>(
  pathWithQuery: string,
  timeoutMs = 7000
): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
  if (!BACKEND_URL) {
    return {
      ok: false,
      status: 503,
      error: 'RYNEX_BACKEND_URL is not configured in environment variables.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${BACKEND_URL}${pathWithQuery}`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => res.statusText);
      return { ok: false, status: res.status, error: txt || `Backend HTTP ${res.status}` };
    }
    const data = (await res.json()) as T;
    return { ok: true, data };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Backend connection failed';
    return { ok: false, status: 503, error: msg };
  } finally {
    clearTimeout(timer);
  }
}

export function jsonNoStore(payload: unknown, status = 200): NextResponse {
  return NextResponse.json(payload, {
    status,
    headers: { 'Cache-Control': 'no-store, max-age=0' },
  });
}
