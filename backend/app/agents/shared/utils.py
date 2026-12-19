"""Deterministic formatting and grounding utilities shared by agents."""

from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal
import json
from typing import Any


def ensure_utc(dt: datetime | None) -> datetime | None:
    """Normalize naive datetimes (e.g., from SQLite) to timezone-aware UTC."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def format_iso_utc(dt: datetime | None) -> str | None:
    normalized = ensure_utc(dt)
    return normalized.isoformat() if normalized else None


def hours_until(target: datetime | None, reference: datetime | None = None) -> float | None:
    """Compute signed hours from reference (default now UTC) to target timestamp."""
    normalized = ensure_utc(target)
    if normalized is None:
        return None
    ref = ensure_utc(reference) or datetime.now(timezone.utc)
    return round((normalized - ref).total_seconds() / 3600.0, 1)


def to_json_safe(data: Any) -> Any:
    """Serialize Pydantic/Decimal/datetime structures into clean JSON strings for prompts."""
    def _default(obj: Any) -> Any:
        if isinstance(obj, datetime):
            return format_iso_utc(obj)
        if isinstance(obj, Decimal):
            return str(obj)
        return str(obj)

    return json.dumps(data, indent=2, default=_default)


def dedupe_preserve_order(items: list[str]) -> list[str]:
    """Deduplicate non-empty stripped strings while preserving original order."""
    seen: set[str] = set()
    result: list[str] = []
    for item in items:
        cleaned = item.strip()
        if cleaned and cleaned not in seen:
            seen.add(cleaned)
            result.append(cleaned)
    return result
