"""Application configuration loaded exclusively from environment variables."""

from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlparse

from dotenv import load_dotenv

BACKEND_ROOT = Path(__file__).resolve().parent.parent
ENV_FILE = BACKEND_ROOT / ".env"

# Load backend/.env if present; existing OS environment variables take precedence.
if ENV_FILE.exists():
    load_dotenv(dotenv_path=ENV_FILE, override=False)


def _parse_bool(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _parse_csv(value: str | None, default: list[str]) -> list[str]:
    if not value:
        return default
    items = [item.strip() for item in value.split(",") if item.strip()]
    return items or default


@dataclass(frozen=True)
class Settings:
    app_name: str
    app_version: str
    app_env: str
    app_mode: str
    debug: bool
    host: str
    port: int
    cors_origins: tuple[str, ...]
    database_url: str
    db_echo: bool
    gemini_api_key: str
    gemini_model: str
    sla_monitor_enabled: bool
    sla_monitor_interval_seconds: int

    @property
    def has_gemini_api_key(self) -> bool:
        """Return True when a non-placeholder Gemini API key is configured."""
        key = self.gemini_api_key.strip()
        return bool(key) and key != "your_gemini_api_key_here"

    @property
    def database_dialect(self) -> str:
        """Return only the database dialect name (never credentials or host)."""
        if not self.database_url:
            return "unconfigured"
        scheme = urlparse(self.database_url).scheme
        return scheme.split("+")[0] if scheme else "unknown"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    database_url = os.getenv("DATABASE_URL", "").strip()
    app_mode = os.getenv("APP_MODE", "live").strip().lower()
    if app_mode not in {"live", "demo"}:
        app_mode = "live"

    return Settings(
        app_name=os.getenv("APP_NAME", "TicketMind API").strip(),
        app_version="0.1.0",
        app_env=os.getenv("APP_ENV", "development").strip(),
        app_mode=app_mode,
        debug=_parse_bool(os.getenv("DEBUG"), default=False),
        host=os.getenv("HOST", "127.0.0.1").strip(),
        port=int(os.getenv("PORT", "8000")),
        cors_origins=tuple(
            _parse_csv(
                os.getenv("CORS_ORIGINS"),
                default=[
                    "http://localhost:5173",
                    "http://127.0.0.1:5173",
                    "http://localhost:4173",
                    "http://127.0.0.1:4173",
                ],
            )
        ),
        database_url=database_url,
        db_echo=_parse_bool(os.getenv("DB_ECHO"), default=False),
        gemini_api_key=os.getenv("GEMINI_API_KEY", "").strip(),
        gemini_model=os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite",
        sla_monitor_enabled=_parse_bool(os.getenv("SLA_MONITOR_ENABLED"), default=False),
        sla_monitor_interval_seconds=int(os.getenv("SLA_MONITOR_INTERVAL_SECONDS", "300")),
    )
