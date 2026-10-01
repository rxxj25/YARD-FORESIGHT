"""Tiny ISO-8601 -> hours-since-epoch helper (cached; the hot path calls it a lot)."""

from datetime import datetime, timezone
from functools import lru_cache


@lru_cache(maxsize=None)
def hours(iso: str) -> float:
    """Parse an ISO timestamp (naive == UTC) into fractional hours since epoch."""
    dt = datetime.fromisoformat(iso).replace(tzinfo=timezone.utc)
    return dt.timestamp() / 3600.0
