from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Dict, List, Literal

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BACKEND_DIR / ".env")
load_dotenv(BACKEND_DIR.parent / ".env.local")

HorizonId = Literal["5m", "10m", "15m"]
SUPPORTED_HORIZONS: tuple[HorizonId, ...] = ("5m", "10m", "15m")
HORIZON_MINUTES: Dict[HorizonId, int] = {"5m": 5, "10m": 10, "15m": 15}


@dataclass(frozen=True)
class AssetSpec:
    symbol: str
    display_name: str
    asset_class: Literal["Forex", "Metals", "Cryptocurrency"]
    base_currency: str
    quote_currency: str
    precision: int
    pip_size: float
    max_spread_pips: float
    twelvedata_symbol: str
    polygon_symbol: str
    tradingview_symbol: str
    yahoo_symbol: str
    trading_hours: str
    commission_bps: float
    slippage_pips: float


SUPPORTED_ASSETS: List[AssetSpec] = [
    AssetSpec(
        symbol="EUR/USD",
        display_name="Euro / US Dollar",
        asset_class="Forex",
        base_currency="EUR",
        quote_currency="USD",
        precision=5,
        pip_size=0.0001,
        max_spread_pips=2.5,
        twelvedata_symbol="EUR/USD",
        polygon_symbol="C:EURUSD",
        tradingview_symbol="FX:EURUSD",
        yahoo_symbol="EURUSD=X",
        trading_hours="24/5 FX",
        commission_bps=0.5,
        slippage_pips=0.2,
    ),
    AssetSpec(
        symbol="GBP/USD",
        display_name="British Pound / US Dollar",
        asset_class="Forex",
        base_currency="GBP",
        quote_currency="USD",
        precision=5,
        pip_size=0.0001,
        max_spread_pips=3.0,
        twelvedata_symbol="GBP/USD",
        polygon_symbol="C:GBPUSD",
        tradingview_symbol="FX:GBPUSD",
        yahoo_symbol="GBPUSD=X",
        trading_hours="24/5 FX",
        commission_bps=0.5,
        slippage_pips=0.3,
    ),
    AssetSpec(
        symbol="USD/JPY",
        display_name="US Dollar / Japanese Yen",
        asset_class="Forex",
        base_currency="USD",
        quote_currency="JPY",
        precision=3,
        pip_size=0.01,
        max_spread_pips=2.8,
        twelvedata_symbol="USD/JPY",
        polygon_symbol="C:USDJPY",
        tradingview_symbol="FX:USDJPY",
        yahoo_symbol="USDJPY=X",
        trading_hours="24/5 FX",
        commission_bps=0.5,
        slippage_pips=0.3,
    ),
    AssetSpec(
        symbol="XAU/USD",
        display_name="Gold Spot / US Dollar",
        asset_class="Metals",
        base_currency="XAU",
        quote_currency="USD",
        precision=2,
        pip_size=0.1,
        max_spread_pips=8.0,
        twelvedata_symbol="XAU/USD",
        polygon_symbol="C:XAUUSD",
        tradingview_symbol="OANDA:XAUUSD",
        yahoo_symbol="GC=F",
        trading_hours="23/5 Metals",
        commission_bps=1.0,
        slippage_pips=0.5,
    ),
    AssetSpec(
        symbol="AUD/USD",
        display_name="Australian Dollar / US Dollar",
        asset_class="Forex",
        base_currency="AUD",
        quote_currency="USD",
        precision=5,
        pip_size=0.0001,
        max_spread_pips=3.0,
        twelvedata_symbol="AUD/USD",
        polygon_symbol="C:AUDUSD",
        tradingview_symbol="FX:AUDUSD",
        yahoo_symbol="AUDUSD=X",
        trading_hours="24/5 FX",
        commission_bps=0.5,
        slippage_pips=0.3,
    ),
    AssetSpec(
        symbol="USD/INR",
        display_name="US Dollar / Indian Rupee",
        asset_class="Forex",
        base_currency="USD",
        quote_currency="INR",
        precision=4,
        pip_size=0.01,
        max_spread_pips=6.0,
        twelvedata_symbol="USD/INR",
        polygon_symbol="C:USDINR",
        tradingview_symbol="FX_IDC:USDINR",
        yahoo_symbol="USDINR=X",
        trading_hours="24/5 FX / IST",
        commission_bps=1.0,
        slippage_pips=0.5,
    ),
    AssetSpec(
        symbol="BTC/USD",
        display_name="Bitcoin / US Dollar",
        asset_class="Cryptocurrency",
        base_currency="BTC",
        quote_currency="USD",
        precision=2,
        pip_size=1.0,
        max_spread_pips=50.0,
        twelvedata_symbol="BTC/USD",
        polygon_symbol="X:BTCUSD",
        tradingview_symbol="COINBASE:BTCUSD",
        yahoo_symbol="BTC-USD",
        trading_hours="24/7 Spot",
        commission_bps=4.0,
        slippage_pips=3.0,
    ),
    AssetSpec(
        symbol="ETH/USD",
        display_name="Ethereum / US Dollar",
        asset_class="Cryptocurrency",
        base_currency="ETH",
        quote_currency="USD",
        precision=2,
        pip_size=0.1,
        max_spread_pips=25.0,
        twelvedata_symbol="ETH/USD",
        polygon_symbol="X:ETHUSD",
        tradingview_symbol="COINBASE:ETHUSD",
        yahoo_symbol="ETH-USD",
        trading_hours="24/7 Spot",
        commission_bps=4.0,
        slippage_pips=1.5,
    ),
]

ASSET_BY_SYMBOL: Dict[str, AssetSpec] = {a.symbol: a for a in SUPPORTED_ASSETS}


def resolve_asset(symbol: str) -> AssetSpec | None:
    cleaned = symbol.strip().upper().replace(" ", "")
    if cleaned in ASSET_BY_SYMBOL:
        return ASSET_BY_SYMBOL[cleaned]
    for asset in SUPPORTED_ASSETS:
        if asset.symbol.replace("/", "") == cleaned.replace("/", ""):
            return asset
    return None


class Settings:
    def __init__(self) -> None:
        self.app_env: str = os.getenv("APP_ENV", "production")
        self.market_data_provider: str = os.getenv("MARKET_DATA_PROVIDER", "twelvedata").strip().lower()
        self.twelvedata_api_key: str = os.getenv("TWELVEDATA_API_KEY", "").strip()
        self.polygon_api_key: str = os.getenv("POLYGON_API_KEY", "").strip()
        self.dev_mode: bool = os.getenv("RYNEX_DEV_MODE", "false").strip().lower() == "true"
        self.market_stale_seconds: int = int(os.getenv("MARKET_STALE_SECONDS", "120"))

        self.supabase_url: str = os.getenv("SUPABASE_URL") or os.getenv("NEXT_PUBLIC_SUPABASE_URL") or ""
        self.supabase_service_key: str = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()

        self.admin_token: str = os.getenv("RYNEX_ADMIN_TOKEN", "").strip()
        origins_raw = os.getenv(
            "ALLOWED_ORIGINS",
            "https://rynex-trading.vercel.app,http://localhost:3000,http://localhost:3006",
        )
        self.allowed_origins: List[str] = [o.strip() for o in origins_raw.split(",") if o.strip()]
        self.rate_limit_rpm: int = int(os.getenv("RATE_LIMIT_RPM", "120"))

        self.local_db_path: Path = Path(
            os.getenv("RYNEX_LOCAL_DB_PATH", str(BACKEND_DIR / "rynex_local.sqlite"))
        )
        self.artifacts_dir: Path = Path(
            os.getenv("RYNEX_ARTIFACTS_DIR", str(BACKEND_DIR / "artifacts"))
        )

    @property
    def is_supabase_configured(self) -> bool:
        return bool(
            self.supabase_url
            and self.supabase_service_key
            and "YOUR_PROJECT_REF" not in self.supabase_url
        )

    @property
    def has_live_provider_credentials(self) -> bool:
        if self.market_data_provider == "twelvedata":
            return bool(self.twelvedata_api_key)
        if self.market_data_provider == "polygon":
            return bool(self.polygon_api_key)
        return False


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
