"""Deterministic fixed-clock tests for Part B — SLA Sentinel, Escalation, and Monitoring."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents.context_keeper.schemas import ContextKeeperOutput
from app.agents.investigation.schemas import (
    FindingArea,
    FindingStatus,
    InvestigationFinding,
    InvestigationOutput,
    InvestigationStatus,
)
from app.agents.sla_sentinel import (
    DeadlineSource,
    EscalationLevel,
    SlaConfig,
    SlaSentinelAgent,
    SlaStatus,
)
from app.models import Booking, SideThread, Ticket, TimelineEvent
from app.services import agent_service
from app.services.sla_monitor import evaluate_active_tickets_sla

FIXED_NOW = datetime(2026, 12, 19, 12, 0, 0, tzinfo=timezone.utc)


def _create_ticket_with_booking(
    db: Session,
    *,
    ticket_id: str,
    priority: str,
    created_at: datetime,
    check_in_date: datetime | None = None,
    lcd_date: datetime | None = None,
    with_booking: bool = True,
) -> Ticket:
    booking_id: str | None = None
    if with_booking:
        booking_id = f"TBOH-SLA-{ticket_id}"
        db.add(
            Booking(
                id=booking_id,
                agency_id="AGN-101",
                customer_id="CUST-1001",
                supplier_id="SUP-101",
                property_or_service_name="SLA Test Hotel",
                booking_type="Hotel",
                status="Confirmed",
                total_amount=Decimal("1000.00"),
                currency="USD",
                check_in_date=check_in_date or (FIXED_NOW + timedelta(days=10)),
                check_out_date=(check_in_date or (FIXED_NOW + timedelta(days=10))) + timedelta(days=2),
                last_cancellation_date=lcd_date or (FIXED_NOW + timedelta(days=8)),
                confirmation_code="SLA-OK",
                pnr_synced=True,
            )
        )
        db.flush()

    ticket = Ticket(
        id=ticket_id,
        agency_id="AGN-101",
        customer_id="CUST-1001",
        booking_id=booking_id,
        owner_id="AGT-SARAH",
        title=f"SLA test case {ticket_id}",
        description="Deterministic SLA calculation fixture.",
        status="Open",
        priority=priority,
        intent="special_request",
        region="MENA",
        created_at=created_at,
    )
    db.add(ticket)
    db.flush()
    return ticket


@pytest.mark.parametrize(
    ("priority", "expected_hours"),
    [
        ("Critical", 1.0),
        ("High", 4.0),
        ("Medium", 12.0),
        ("Low", 24.0),
    ],
)
def test_base_sla_durations_by_priority(
    db_session: Session,
    priority: str,
    expected_hours: float,
) -> None:
    created = FIXED_NOW - timedelta(minutes=15)
    ticket = _create_ticket_with_booking(
        db_session,
        ticket_id=f"TBO-SLA-{priority.upper()}",
        priority=priority,
        created_at=created,
        check_in_date=FIXED_NOW + timedelta(days=15),
        lcd_date=FIXED_NOW + timedelta(days=12),
    )

    out = SlaSentinelAgent(config=SlaConfig()).run(db_session, ticket, now=FIXED_NOW)
    assert out.deadline_source == DeadlineSource.BASE_SLA
    assert out.base_deadline == created + timedelta(hours=expected_hours)
    assert out.final_deadline == out.base_deadline
    assert out.sla_status == SlaStatus.ON_TRACK


def test_check_in_and_lcd_deadlines_and_earliest_selection(db_session: Session) -> None:
    created = FIXED_NOW - timedelta(hours=1)

    # 1. Check-in in 10h -> check_in - 6h = +4h (beats Medium 12h base SLA and LCD +20h)
    t_checkin = _create_ticket_with_booking(
        db_session,
        ticket_id="TBO-SLA-CHECKIN",
        priority="Medium",
        created_at=created,
        check_in_date=FIXED_NOW + timedelta(hours=10),
        lcd_date=FIXED_NOW + timedelta(hours=24),
    )
    out_ci = SlaSentinelAgent(config=SlaConfig()).run(db_session, t_checkin, now=FIXED_NOW)
    assert out_ci.deadline_source == DeadlineSource.CHECK_IN
    assert out_ci.travel_deadline == FIXED_NOW + timedelta(hours=4)
    assert out_ci.final_deadline == FIXED_NOW + timedelta(hours=4)
    assert out_ci.hours_remaining == 4.0

    # 2. LCD in 6h -> LCD - 4h = +2h (beats Check-in +14h and Medium 12h base SLA)
    t_lcd = _create_ticket_with_booking(
        db_session,
        ticket_id="TBO-SLA-LCD",
        priority="Medium",
        created_at=created,
        check_in_date=FIXED_NOW + timedelta(hours=20),
        lcd_date=FIXED_NOW + timedelta(hours=6),
    )
    out_lcd = SlaSentinelAgent(config=SlaConfig()).run(db_session, t_lcd, now=FIXED_NOW)
    assert out_lcd.deadline_source == DeadlineSource.LCD
    assert out_lcd.travel_deadline == FIXED_NOW + timedelta(hours=2)
    assert out_lcd.final_deadline == FIXED_NOW + timedelta(hours=2)
    assert out_lcd.hours_remaining == 2.0


def test_at_risk_breached_and_timezone_handling(db_session: Session) -> None:
    # High priority = 4h base SLA. Created 3h ago -> 75% elapsed (>= 70%) -> At Risk
    t_risk = _create_ticket_with_booking(
        db_session,
        ticket_id="TBO-SLA-RISK",
        priority="High",
        created_at=FIXED_NOW - timedelta(hours=3),
    )
    # Pass a non-UTC timezone (+04:00) representing the exact same instant as FIXED_NOW
    gst_now = FIXED_NOW.astimezone(timezone(timedelta(hours=4)))
    out_risk = SlaSentinelAgent(config=SlaConfig()).run(db_session, t_risk, now=gst_now)
    assert out_risk.sla_status == SlaStatus.AT_RISK
    assert out_risk.elapsed_percentage == 75.0
    assert out_risk.hours_remaining == 1.0
    assert out_risk.final_deadline.tzinfo == timezone.utc

    # Created 5h ago on 4h SLA -> 1h overdue -> Breached
    t_breach = _create_ticket_with_booking(
        db_session,
        ticket_id="TBO-SLA-BREACH",
        priority="High",
        created_at=FIXED_NOW - timedelta(hours=5),
    )
    out_breach = SlaSentinelAgent(config=SlaConfig()).run(db_session, t_breach, now=FIXED_NOW)
    assert out_breach.sla_status == SlaStatus.BREACHED
    assert out_breach.elapsed_percentage == 100.0
    assert out_breach.hours_remaining == -1.0
    assert out_breach.escalation_recommended is True


def test_missing_booking_uses_base_sla_and_records_missing_info(db_session: Session) -> None:
    ticket = _create_ticket_with_booking(
        db_session,
        ticket_id="TBO-SLA-NOBKG",
        priority="Low",
        created_at=FIXED_NOW - timedelta(hours=2),
        with_booking=False,
    )
    out = SlaSentinelAgent(config=SlaConfig()).run(db_session, ticket, now=FIXED_NOW)
    assert out.travel_deadline is None
    assert out.deadline_source == DeadlineSource.BASE_SLA
    assert out.sla_status == SlaStatus.ON_TRACK
    assert any("No booking record" in m for m in out.missing_information)
    assert out.requires_human_review is True


def test_escalation_recommendations_for_critical_repeat_and_discrepancies(
    db_session: Session,
) -> None:
    # Low-priority on-track ticket with repeat contact + investigation discrepancy -> recommends escalation
    ticket = _create_ticket_with_booking(
        db_session,
        ticket_id="TBO-ESC-SIGNALS",
        priority="Low",
        created_at=FIXED_NOW - timedelta(hours=1),
    )
    repeat_ctx = ContextKeeperOutput(
        ticket_id=ticket.id,
        customer_summary="Repeat VIP customer.",
        booking_summary="Confirmed booking.",
        related_ticket_ids=["TBO-77102"],
        previous_issue_summary="Prior unresolved contact.",
        repeat_contact=True,
        important_context=[],
        missing_information=[],
    )
    discrepancy_inv = InvestigationOutput(
        ticket_id=ticket.id,
        investigation_status=InvestigationStatus.NEEDS_REVIEW,
        issue_summary="Duplicate payment discrepancy detected.",
        findings=[
            InvestigationFinding(
                area=FindingArea.PAYMENT,
                status=FindingStatus.DISCREPANCY,
                finding="Unreversed duplicate capture.",
                evidence_ids=["PAY-1009"],
                confidence=0.95,
            )
        ],
        root_cause_hypothesis="Hypothesis: Payment gateway retry caused double charge.",
        evidence=[],
        missing_information=[],
        recommended_next_steps=["Reverse duplicate capture."],
        requires_human_review=True,
    )

    out = SlaSentinelAgent(config=SlaConfig()).run(
        db_session,
        ticket,
        context_output=repeat_ctx,
        investigation_output=discrepancy_inv,
        now=FIXED_NOW,
    )
    assert out.sla_status == SlaStatus.ON_TRACK
    assert out.escalation_recommended is True
    assert out.escalation.escalation_level == EscalationLevel.TIER_1_LEAD
    assert out.escalation.requires_human_approval is True
    assert any("repeat" in r.lower() for r in out.escalation.reasons)
    assert any("discrepanc" in r.lower() for r in out.escalation.reasons)

    # Breached + Critical ticket -> executive_bridge escalation
    t_exec = _create_ticket_with_booking(
        db_session,
        ticket_id="TBO-ESC-EXEC",
        priority="Critical",
        created_at=FIXED_NOW - timedelta(hours=2),
    )
    out_exec = SlaSentinelAgent(config=SlaConfig()).run(db_session, t_exec, now=FIXED_NOW)
    assert out_exec.sla_status == SlaStatus.BREACHED
    assert out_exec.escalation.escalation_level == EscalationLevel.EXECUTIVE_BRIDGE


def test_idempotent_sla_evaluation_avoids_duplicate_timeline_events(db_session: Session) -> None:
    t = _create_ticket_with_booking(
        db_session,
        ticket_id="TBO-SLA-IDEM",
        priority="High",
        created_at=FIXED_NOW - timedelta(hours=1),
    )
    db_session.commit()

    # Run 3 times while still On Track -> only ONE sla_transition timeline event created
    agent_service.execute_sla_sentinel(db_session, t.id, now=FIXED_NOW)
    agent_service.execute_sla_sentinel(db_session, t.id, now=FIXED_NOW + timedelta(minutes=10))
    agent_service.execute_sla_sentinel(db_session, t.id, now=FIXED_NOW + timedelta(minutes=20))

    events_on_track = db_session.scalars(
        select(TimelineEvent).where(
            TimelineEvent.ticket_id == t.id,
            TimelineEvent.event_type == "sla_transition",
        )
    ).all()
    assert len(events_on_track) == 1

    # Advance clock into At Risk (3h elapsed of 4h = 75%) -> writes 2nd transition event
    agent_service.execute_sla_sentinel(db_session, t.id, now=FIXED_NOW + timedelta(hours=2))
    agent_service.execute_sla_sentinel(db_session, t.id, now=FIXED_NOW + timedelta(hours=2, minutes=10))

    events_after_transition = db_session.scalars(
        select(TimelineEvent).where(
            TimelineEvent.ticket_id == t.id,
            TimelineEvent.event_type == "sla_transition",
        )
    ).all()
    assert len(events_after_transition) == 2
    assert events_after_transition[-1].details["sla_status"] == "at_risk"

    # Batch monitor runs cleanly across all active tickets without duplicating transitions
    batch_summary = evaluate_active_tickets_sla(db_session, now=FIXED_NOW + timedelta(hours=2, minutes=15))
    assert batch_summary["evaluated"] >= 13


def test_sla_and_escalation_api_endpoints_require_approval_and_preserve_recipients(
    client: TestClient,
    db_session: Session,
) -> None:
    # 1. GET /api/agents/sla/active is read-only before any SLA run
    before_active = client.get("/api/agents/sla/active")
    assert before_active.status_code == 200
    assert before_active.json()["evaluated_count"] == 0

    # 2. Run SLA Sentinel on TBO-78435 (Critical, LCD in 3h, supplier thread ST-78435)
    sla_resp = client.post("/api/agents/sla/TBO-78435")
    assert sla_resp.status_code == 200
    sla_body = sla_resp.json()
    assert sla_body["ticket_id"] == "TBO-78435"
    assert sla_body["escalation_recommended"] is True

    # Ownership & status must NOT auto-change during SLA evaluation
    ticket = db_session.get(Ticket, "TBO-78435")
    assert ticket is not None
    assert ticket.status == "Open"
    assert ticket.owner_id == "AGT-SARAH"

    # GET /api/agents/sla/active now shows 1 evaluated ticket without rerunning
    after_active = client.get("/api/agents/sla/active").json()
    assert after_active["evaluated_count"] == 1

    # 3. Escalation apply MUST reject unapproved requests (approved=False -> 400)
    unapproved = client.post(
        "/api/agents/escalate/TBO-78435/apply",
        json={
            "operator_name": "Sarah Jenkins",
            "reason": "LCD cutoff in 3h",
            "approved": False,
        },
    )
    assert unapproved.status_code == 400

    # 4. Approved escalation transfers ownership to EM Rajesh Mehta & preserves supplier recipients
    approved = client.post(
        "/api/agents/escalate/TBO-78435/apply",
        json={
            "operator_name": "Sarah Jenkins",
            "reason": "$11,200 LCD cutoff in 3h requires EM authorization.",
            "approved": True,
        },
    )
    assert approved.status_code == 200
    esc_body = approved.json()
    assert esc_body["new_status"] == "Escalated"
    assert esc_body["escalated_to_user_id"] == "EM-RAJESH"
    assert esc_body["preserved_supplier_recipients"] == 1

    db_session.refresh(ticket)
    assert ticket.status == "Escalated"
    assert ticket.owner_id == "EM-RAJESH"

    side_thread = db_session.get(SideThread, "ST-78435")
    assert side_thread is not None
    emails = {r.email for r in side_thread.recipients}
    assert "vip.desk@atlantisthepalm.com" in emails
    assert "rajesh.em@ticketmind.io" in emails

    # 5. GET /api/agents/results/TBO-78435 includes sla_sentinel
    stored = client.get("/api/agents/results/TBO-78435").json()
    assert "sla_sentinel" in stored["available_agents"]
    assert stored["sla_sentinel"]["output"]["ticket_id"] == "TBO-78435"
