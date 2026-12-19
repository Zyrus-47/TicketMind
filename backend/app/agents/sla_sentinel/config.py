"""Configurable SLA durations, travel deadline buffers, and escalation thresholds."""

from __future__ import annotations

from dataclasses import dataclass
import os


@dataclass(frozen=True)
class SlaConfig:
    """Configurable base SLA hours per priority and travel proximity buffers."""

    critical_hours: float = 1.0
    high_hours: float = 4.0
    medium_hours: float = 12.0
    low_hours: float = 24.0

    check_in_buffer_hours: float = 6.0
    lcd_buffer_hours: float = 4.0

    at_risk_threshold_pct: float = 70.0
    imminent_check_in_hours: float = 24.0
    imminent_lcd_hours: float = 6.0

    def hours_for_priority(self, priority: str) -> float:
        mapping = {
            "critical": self.critical_hours,
            "high": self.high_hours,
            "medium": self.medium_hours,
            "low": self.low_hours,
        }
        return mapping.get(priority.strip().lower(), self.medium_hours)


def get_sla_config() -> SlaConfig:
    return SlaConfig(
        critical_hours=float(os.getenv("SLA_CRITICAL_HOURS", "1")),
        high_hours=float(os.getenv("SLA_HIGH_HOURS", "4")),
        medium_hours=float(os.getenv("SLA_MEDIUM_HOURS", "12")),
        low_hours=float(os.getenv("SLA_LOW_HOURS", "24")),
        check_in_buffer_hours=float(os.getenv("SLA_CHECK_IN_BUFFER_HOURS", "6")),
        lcd_buffer_hours=float(os.getenv("SLA_LCD_BUFFER_HOURS", "4")),
        at_risk_threshold_pct=float(os.getenv("SLA_AT_RISK_THRESHOLD_PCT", "70")),
        imminent_check_in_hours=float(os.getenv("SLA_IMMINENT_CHECK_IN_HOURS", "24")),
        imminent_lcd_hours=float(os.getenv("SLA_IMMINENT_LCD_HOURS", "6")),
    )
