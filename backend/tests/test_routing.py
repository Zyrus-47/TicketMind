"""Deterministic unit and API tests for Part A — Routing Agent (zero LLM calls)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents.routing import RoutingAgent, RoutingConfig
from app.models import RoutingDecision, SideThread, Ticket, TimelineEvent, User


def test_routing_exact_score_region_skill_and_priority_compatibility(db_session: Session) -> None:
    # TBO-78421: MENA, Critical, refund_delay
    ticket = db_session.get(Ticket, "TBO-78421")
    assert ticket is not None

    output = RoutingAgent(config=RoutingConfig()).run(db_session, ticket)

    # Sarah Jenkins: MENA (1.0*0.40=0.40) + Critical&refund skill (1.0*0.25=0.25)
    # + Available & 2/5 load -> (0.5*1.0 + 0.5*0.6)=0.80 * 0.20=0.16 + rank #1 (1.0*0.15=0.15) = 0.96
    assert output.recommended_agent_id == "AGT-SARAH"
    assert output.recommended_agent_name == "Sarah Jenkins"
    assert output.recommended_queue == "MENA Refund Operations"
    assert output.routing_score == 0.96
    assert output.requires_human_review is False

    sarah = output.candidate_agents[0]
    assert sarah.factors.region_matched is True
    assert sarah.factors.region_weighted == 0.40
    assert sarah.factors.skill_matched is True
    assert sarah.factors.priority_weighted == 0.25
    assert sarah.factors.availability_weighted == 0.16
    assert sarah.factors.rank_weighted == 0.15

    # Omar Al-Farsi and Sofia Mendes lack Critical priority capability -> excluded
    excluded_ids = {ex.agent_id for ex in output.excluded_agents}
    assert "AGT-OMAR" in excluded_ids
    assert "AGT-SOFIA" in excluded_ids


def test_routing_availability_shift_and_workload_capacity_filtering(db_session: Session) -> None:
    ticket = db_session.get(Ticket, "TBO-78421")
    assert ticket is not None

    sarah = db_session.get(User, "AGT-SARAH")
    priya = db_session.get(User, "AGT-PRIYA")
    lucas = db_session.get(User, "AGT-LUCAS")
    assert sarah and priya and lucas

    # Sarah at full capacity (5/5), Priya off-shift, Lucas Offline
    sarah.current_load = sarah.max_load
    priya.on_shift = False
    lucas.availability = "Offline"
    db_session.flush()

    output = RoutingAgent().run(db_session, ticket)

    # All Critical-capable agents are now excluded -> fallback queue triggered
    assert output.recommended_agent_id is None
    assert output.recommended_agent_name is None
    assert output.recommended_queue == "Escalation Manager Bridge"
    assert output.routing_score == 0.0
    assert output.requires_human_review is True

    reasons_by_id = {ex.agent_id: " ".join(ex.reasons).lower() for ex in output.excluded_agents}
    assert "capacity" in reasons_by_id["AGT-SARAH"]
    assert "shift" in reasons_by_id["AGT-PRIYA"]
    assert "offline" in reasons_by_id["AGT-LUCAS"]


def test_routing_region_mismatch_is_soft_penalty_not_exclusion(db_session: Session) -> None:
    ticket = db_session.get(Ticket, "TBO-78421")  # MENA, Critical
    assert ticket is not None

    # Take the only Critical-capable MENA agent offline -> cross-region agent should be chosen
    sarah = db_session.get(User, "AGT-SARAH")
    assert sarah is not None
    sarah.availability = "Offline"
    db_session.flush()

    output = RoutingAgent().run(db_session, ticket)

    assert output.recommended_agent_id in {"AGT-LUCAS", "AGT-PRIYA"}
    top = output.candidate_agents[0]
    assert top.factors.region_matched is False
    assert top.factors.region_score == 0.35
    # Cross-region fallback flags human review
    assert output.requires_human_review is True


def test_routing_skill_matching_beats_non_specialist_peer(db_session: Session) -> None:
    now = datetime(2026, 12, 19, 12, 0, tzinfo=timezone.utc)
    # Create two identical MENA agents except one has 'duplicate_payment' specialty
    for u in db_session.scalars(select(User).where(User.role == "agent")).all():
        u.is_active = False

    db_session.add_all(
        [
            User(
                id="AGT-GEN-1",
                name="Generalist One",
                email="gen1@ticketmind.io",
                role="agent",
                region="MENA",
                ranking=1,
                current_load=1,
                max_load=5,
                availability="Available",
                on_shift=True,
                specialties=["special_request"],
                supported_priorities=["Low", "Medium", "High", "Critical"],
                last_assigned_at=now - timedelta(hours=2),
            ),
            User(
                id="AGT-SPEC-1",
                name="Specialist One",
                email="spec1@ticketmind.io",
                role="agent",
                region="MENA",
                ranking=1,
                current_load=1,
                max_load=5,
                availability="Available",
                on_shift=True,
                specialties=["duplicate_payment"],
                supported_priorities=["Low", "Medium", "High", "Critical"],
                last_assigned_at=now - timedelta(hours=2),
            ),
        ]
    )
    db_session.flush()

    ticket = db_session.get(Ticket, "TBO-78442")  # duplicate_payment
    assert ticket is not None
    ticket.region = "MENA"
    db_session.flush()

    output = RoutingAgent().run(db_session, ticket)
    assert output.recommended_agent_id == "AGT-SPEC-1"
    assert output.candidate_agents[0].routing_score > output.candidate_agents[1].routing_score


def test_routing_tie_breaking_workload_idle_time_and_agent_id(db_session: Session) -> None:
    now = datetime(2026, 12, 19, 12, 0, tzinfo=timezone.utc)
    for u in db_session.scalars(select(User).where(User.role == "agent")).all():
        u.is_active = False

    # 3 identical-score EUR agents:
    # AGT-TIE-B: idle 5h ago (longest idle -> MUST WIN over AGT-TIE-A idle 1h ago!)
    # AGT-TIE-A: idle 1h ago
    # AGT-TIE-C: same idle 5h ago as B -> B wins by stable agent_id ascending ('AGT-TIE-B' < 'AGT-TIE-C')
    db_session.add_all(
        [
            User(
                id="AGT-TIE-C",
                name="Agent C",
                email="tiec@ticketmind.io",
                role="agent",
                region="EUR",
                ranking=1,
                current_load=2,
                max_load=5,
                availability="Available",
                on_shift=True,
                specialties=["hotel_issue"],
                supported_priorities=["Low", "Medium", "High", "Critical"],
                last_assigned_at=now - timedelta(hours=5),
            ),
            User(
                id="AGT-TIE-A",
                name="Agent A",
                email="tiea@ticketmind.io",
                role="agent",
                region="EUR",
                ranking=1,
                current_load=2,
                max_load=5,
                availability="Available",
                on_shift=True,
                specialties=["hotel_issue"],
                supported_priorities=["Low", "Medium", "High", "Critical"],
                last_assigned_at=now - timedelta(hours=1),
            ),
            User(
                id="AGT-TIE-B",
                name="Agent B",
                email="tieb@ticketmind.io",
                role="agent",
                region="EUR",
                ranking=1,
                current_load=2,
                max_load=5,
                availability="Available",
                on_shift=True,
                specialties=["hotel_issue"],
                supported_priorities=["Low", "Medium", "High", "Critical"],
                last_assigned_at=now - timedelta(hours=5),
            ),
        ]
    )
    db_session.flush()

    ticket = db_session.get(Ticket, "TBO-78432")  # EUR, Medium, hotel_issue
    assert ticket is not None
    output = RoutingAgent().run(db_session, ticket)

    ordered_ids = [c.agent_id for c in output.candidate_agents]
    assert ordered_ids == ["AGT-TIE-B", "AGT-TIE-C", "AGT-TIE-A"]
    assert output.recommended_agent_id == "AGT-TIE-B"


def test_route_endpoint_recommendation_does_not_transfer_and_apply_preserves_supplier_recipients(
    client: TestClient,
    db_session: Session,
) -> None:
    # TBO-78432: currently owned by AGT-OMAR (MENA), EUR hotel_issue, supplier side thread ST-78432
    ticket = db_session.get(Ticket, "TBO-78432")
    assert ticket is not None
    assert ticket.owner_id == "AGT-OMAR"

    # 1. Generate recommendation -> MUST recommend Lucas Meyer (EUR) and NOT change owner_id
    rec_resp = client.post("/api/agents/route/TBO-78432")
    assert rec_resp.status_code == 200
    rec_body = rec_resp.json()
    assert rec_body["recommended_agent_id"] == "AGT-LUCAS"

    db_session.refresh(ticket)
    assert ticket.owner_id == "AGT-OMAR"  # Ownership unchanged until explicit apply

    # 2. Explicitly apply approved recommendation
    apply_resp = client.post(
        "/api/agents/route/TBO-78432/apply",
        json={
            "operator_name": "Elena Rostova",
            "reason": "Approved EUR specialist handoff for Four Seasons Milan.",
        },
    )
    assert apply_resp.status_code == 200
    applied = apply_resp.json()
    assert applied["previous_owner_id"] == "AGT-OMAR"
    assert applied["assigned_agent_id"] == "AGT-LUCAS"
    assert applied["is_override"] is False
    assert applied["routing_score"] == rec_body["routing_score"]
    assert applied["preserved_supplier_recipients"] == 1

    # Verify DB state: ownership, workload adjustment, RoutingDecision, TimelineEvent, and supplier recipients
    db_session.refresh(ticket)
    assert ticket.owner_id == "AGT-LUCAS"

    side_thread = db_session.get(SideThread, "ST-78432")
    assert side_thread is not None
    recipient_emails = {r.email for r in side_thread.recipients}
    assert "reservations@fourseasons-milan.it" in recipient_emails
    assert "lucas.meyer@ticketmind.io" in recipient_emails

    decision = db_session.get(RoutingDecision, applied["routing_decision_id"])
    assert decision is not None
    assert decision.routing_score == rec_body["routing_score"]
    assert decision.is_override is False

    event = db_session.get(TimelineEvent, applied["timeline_event_id"])
    assert event is not None
    assert event.event_type == "routed"

    # 3. Manual routing override to Priya Nair
    override_resp = client.post(
        "/api/agents/route/TBO-78432/apply",
        json={
            "assigned_agent_id": "AGT-PRIYA",
            "is_override": True,
            "operator_name": "Elena Rostova",
            "reason": "Temporary VIP shift coverage override.",
        },
    )
    assert override_resp.status_code == 200
    ov = override_resp.json()
    assert ov["assigned_agent_id"] == "AGT-PRIYA"
    assert ov["is_override"] is True
    assert ov["preserved_supplier_recipients"] == 1

    # 4. Stored results endpoint exposes routing_agent cleanly
    stored = client.get("/api/agents/results/TBO-78432").json()
    assert "routing_agent" in stored["available_agents"]
    assert stored["routing_agent"]["output"]["recommended_agent_id"] == "AGT-LUCAS"
