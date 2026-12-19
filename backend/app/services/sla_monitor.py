"""Lightweight idempotent periodic SLA monitor using optional APScheduler."""

from __future__ import annotations

from datetime import datetime
import logging

from apscheduler.schedulers.background import BackgroundScheduler
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents.sla_sentinel.config import SlaConfig
from app.config import get_settings
from app.database import get_session_factory
from app.models import Ticket
from app.services import agent_service

logger = logging.getLogger(__name__)

_scheduler: BackgroundScheduler | None = None


def evaluate_active_tickets_sla(
    db: Session,
    *,
    config: SlaConfig | None = None,
    now: datetime | None = None,
) -> dict[str, int]:
    """Idempotently evaluate SLA Sentinel for every active non-historical ticket."""
    active_ids = db.scalars(
        select(Ticket.id).where(
            Ticket.status != "Resolved",
            Ticket.is_historical.is_(False),
        )
    ).all()

    counts = {"evaluated": 0, "on_track": 0, "at_risk": 0, "breached": 0}
    for ticket_id in active_ids:
        result = agent_service.execute_sla_sentinel(
            db,
            ticket_id,
            config=config,
            now=now,
        )
        counts["evaluated"] += 1
        counts[result.sla_status.value] += 1
    return counts


def _scheduled_sla_job() -> None:
    try:
        session_factory = get_session_factory()
        with session_factory() as db:
            summary = evaluate_active_tickets_sla(db)
            logger.info("Periodic SLA evaluation completed: %s", summary)
    except Exception:
        logger.exception("Periodic SLA evaluation failed.")


def start_sla_scheduler() -> None:
    """Start background APScheduler interval job only when SLA_MONITOR_ENABLED=true."""
    global _scheduler
    settings = get_settings()
    if not settings.sla_monitor_enabled or _scheduler is not None:
        return

    scheduler = BackgroundScheduler(timezone="UTC")
    scheduler.add_job(
        _scheduled_sla_job,
        trigger="interval",
        seconds=max(30, settings.sla_monitor_interval_seconds),
        id="ticketmind_sla_monitor",
        replace_existing=True,
        max_instances=1,
    )
    scheduler.start()
    _scheduler = scheduler


def stop_sla_scheduler() -> None:
    """Gracefully stop background APScheduler if running."""
    global _scheduler
    if _scheduler is not None:
        _scheduler.shutdown(wait=False)
        _scheduler = None
