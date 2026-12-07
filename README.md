# RYNEX AI — Real-Time Forex & Crypto Signal Platform

RYNEX AI is a real-time multi-horizon quantitative signal platform (**5m**, **10m**, **15m**) combining:
- **Next.js + TypeScript + Tailwind CSS** dashboard (Vercel)
- **Python FastAPI + XGBoost + Scikit-Learn** ML inference & persistent WebSocket/1m candle worker (`backend/`)
- **Supabase PostgreSQL + Realtime + Row-Level Security** (`supabase/migrations/0002_rynex_signal_platform.sql`)
- Preserved **AI Chart Vision Analyzer**, **AI Trading Chat**, and **Chart History**

> **Notice:** RYNEX AI generates informational market signals and technical analytics only. Automated order execution, brokerage integrations, deposits, and withdrawals are intentionally absent.

---

## Supported Instruments (Strictly 8)
`EUR/USD`, `GBP/USD`, `USD/JPY`, `XAU/USD`, `AUD/USD`, `USD/INR`, `BTC/USD`, `ETH/USD`

## Prediction Horizons (Strictly 3, Built on Completed 1m Candles)
`5m` (5 Minutes — default), `10m` (10 Minutes), `15m` (15 Minutes)

---

## Required Credentials & Environment Variables

Copy [`.env.example`](.env.example) to `.env.local` (for Next.js) and `backend/.env` (for Python API/worker):

| Variable | Scope | Purpose |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Frontend + Server | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Frontend + Server | Public anon/publishable key (read-only RLS + Realtime) |
| `SUPABASE_URL` | Backend only | Supabase project URL for Python service |
| `SUPABASE_SERVICE_ROLE_KEY` | **Backend secret ONLY** | Authoritative writes to `market_candles`, `signals`, `signal_outcomes`, `system_health` |
| `MARKET_DATA_PROVIDER` | Backend | `twelvedata` or `polygon` |
| `TWELVEDATA_API_KEY` | **Backend secret ONLY** | Live streaming + 1m historical OHLC (Twelve Data Venture/Enterprise needed for commercial client display) |
| `POLYGON_API_KEY` | **Backend secret ONLY** | Alternative provider key (`POLYGON_API_KEY`) for Currencies + Crypto |
| `RYNEX_DEV_MODE` | Backend | `false` in production (shows `DATA UNAVAILABLE` cleanly when keys are absent); `true` only for offline local testing |
| `RYNEX_BACKEND_URL` | Next.js Server BFF | Base URL of deployed FastAPI service (e.g., `https://rynex-backend.up.railway.app`) |
| `RYNEX_ADMIN_TOKEN` | **Backend secret ONLY** | Bearer secret required by `POST /api/admin/model/retrain` |
| `GEMINI_API_KEY` | Server / Optional | Optional Chart Vision & AI Chat explanations |

---

## Quick Start (Local Development)

### 1. Supabase Migration
Run these migrations in order in your Rynex Supabase SQL Editor (or `supabase db push`):
1. `supabase/schema.sql` *(preserves `chart_analyses` & `locked_signals`)*
2. `supabase/migrations/0002_rynex_signal_platform.sql` *(creates `assets`, `market_candles`, `market_quotes`, `technical_features`, `model_versions`, `model_predictions`, `signals`, `signal_outcomes`, `system_health` + strict RLS + Realtime)*

### 2. Python FastAPI Backend & Persistent Worker
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate  |  Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt

# Run automated tests (no external keys required)
pytest -v tests/test_engine.py

# Start FastAPI API server
uvicorn app.api.main:app --host 0.0.0.0 --port 8000

# In a separate persistent process, start the 1m candle + ML + outcome worker
python -m app.worker
```

### 3. Next.js Frontend
```bash
npm install
npm run build
npm run dev
```

---

## Deployment Architecture

1. **Vercel (Next.js Frontend + Server BFF)**:
   - Connect GitHub repo `main` to Vercel.
   - Configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `RYNEX_BACKEND_URL`, and optional `GEMINI_API_KEY`.
   - Never put `SUPABASE_SERVICE_ROLE_KEY`, `TWELVEDATA_API_KEY`, or `RYNEX_ADMIN_TOKEN` in `NEXT_PUBLIC_*`.
2. **Railway / Render / Fly.io (Persistent Python API + Worker)**:
   - Build API container from `backend/Dockerfile`:
     - API service command: `uvicorn app.api.main:app --host 0.0.0.0 --port 8000` (health check: `GET /health`)
     - Background worker command: `python -m app.worker`
   - Set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `MARKET_DATA_PROVIDER`, `TWELVEDATA_API_KEY` (or `POLYGON_API_KEY`), `RYNEX_ADMIN_TOKEN`, `ALLOWED_ORIGINS`.

---

## Troubleshooting
- **`DATA UNAVAILABLE` / `0/8 Connected`**: Check `/api/system-health`. Ensure `RYNEX_BACKEND_URL` points to your running FastAPI service and `TWELVEDATA_API_KEY` (or `POLYGON_API_KEY`) is configured without stale timeouts.
- **Win Rate shows `Insufficient Sample`**: Intentional honesty safeguard until at least 10 directional signals (`BUY`/`SELL`) reach terminal outcomes (`TARGET HIT`, `STOP-LOSS HIT`, `EXPIRED`).
- **`401`/`403` on `/api/admin/model/retrain`**: Verify `RYNEX_ADMIN_TOKEN` is set on the backend and passed as `Authorization: Bearer <token>`.
