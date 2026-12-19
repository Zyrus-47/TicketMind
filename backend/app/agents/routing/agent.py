"""Deterministic Routing Agent implementation with weighted scoring and tie-breaking."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents.intent_classifier.schemas import IntentClassificationOutput
from app.agents.routing.config import RoutingConfig, get_routing_config
from app.agents.routing.schemas import (
    CandidateAgentScore,
    ExcludedAgent,
    RoutingOutput,
    ScoringFactors,
)
from app.agents.shared.utils import ensure_utc
from app.models import Ticket, User

# Normalize both Phase 1 DB intent slugs and Phase 2 IntentCategory labels to skill keywords.
_INTENT_TO_SKILLS: dict[str, set[str]] = {
    "refund": {"refund_delay", "refund"},
    "refund_delay": {"refund_delay", "refund"},
    "cancellation": {"booking_cancellation", "cancellation_waiver", "cancellation"},
    "booking_cancellation": {"booking_cancellation", "cancellation_waiver", "cancellation"},
    "cancellation_waiver": {"cancellation_waiver", "booking_cancellation", "urgent_checkin"},
    "duplicate payment": {"duplicate_payment"},
    "duplicate_payment": {"duplicate_payment"},
    "booking confirmation": {"confirmation_missing", "inventory_sync"},
    "confirmation_missing": {"confirmation_missing", "inventory_sync"},
    "inventory_sync": {"inventory_sync", "confirmation_missing"},
    "hotel reservation": {"hotel_issue", "special_request"},
    "hotel_issue": {"hotel_issue", "special_request"},
    "special_request": {"special_request", "hotel_issue"},
    "booking modification": {"special_request", "hotel_issue", "booking_cancellation"},
    "supplier issue": {"inventory_sync", "confirmation_missing", "hotel_issue"},
    "urgent_checkin": {"urgent_checkin", "cancellation_waiver", "inventory_sync"},
    "general travel support": {"special_request"},
}

_INTENT_QUEUE_LABELS: dict[str, str] = {
    "refund": "Refund Operations",
    "refund_delay": "Refund Operations",
    "cancellation": "Cancellation Desk",
    "booking_cancellation": "Cancellation Desk",
    "cancellation_waiver": "Urgent Waiver Desk",
    "duplicate payment": "Billing & Payments",
    "duplicate_payment": "Billing & Payments",
    "booking confirmation": "Confirmation & Inventory Desk",
    "confirmation_missing": "Confirmation & Inventory Desk",
    "hotel reservation": "Hotel Operations Desk",
    "hotel_issue": "Hotel Operations Desk",
    "booking modification": "Booking Modifications Desk",
    "supplier issue": "Supplier Coordination Desk",
    "urgent_checkin": "Urgent Check-in Desk",
    "general travel support": "General Travel Desk",
}

_MIN_UTC = datetime(1970, 1, 1, tzinfo=timezone.utc)


def _normalize_skill_targets(intent_value: str) -> set[str]:
    key = intent_value.strip().lower()
    return _INTENT_TO_SKILLS.get(key, {key.replace(" ", "_")})


def _queue_name_for(region: str, intent_value: str, *, is_fallback: bool = False) -> str:
    if is_fallback:
        return f"{region} Overflow Triage Queue"
    label = _INTENT_QUEUE_LABELS.get(intent_value.strip().lower(), "Travel Support Desk")
    return f"{region} {label}"


def _rank_score(ranking: int) -> float:
    if ranking <= 1:
        return 1.0
    return round(max(0.25, 1.0 - (ranking - 1) * 0.25), 4)


class RoutingAgent:
    """Deterministic multi-factor routing agent (zero LLM calls)."""

    agent_name = "routing_agent"
    model_name = "deterministic-routing-v1"

    def __init__(self, *, config: RoutingConfig | None = None) -> None:
        self.config = config or get_routing_config()
        self.config.validate()

    def _evaluate_eligibility(
        self,
        agent: User,
        *,
        ticket_priority: str,
    ) -> list[str]:
        reasons: list[str] = []
        if not agent.is_active:
            reasons.append("Agent account is inactive.")
        if agent.availability.lower() == "offline":
            reasons.append("Agent availability is Offline.")
        if not agent.on_shift:
            reasons.append(f"Agent is outside active shift ({agent.shift_window}).")
        if agent.max_load <= 0 or agent.current_load >= agent.max_load:
            reasons.append(
                f"Agent workload capacity reached ({agent.current_load}/{agent.max_load})."
            )
        supported = set(agent.supported_priorities or [])
        if ticket_priority not in supported:
            reasons.append(
                f"Agent lacks capability for {ticket_priority} priority tickets "
                f"(supported: {', '.join(sorted(supported)) or 'none'})."
            )
        return reasons

    def _score_agent(
        self,
        agent: User,
        *,
        ticket_region: str,
        target_skills: set[str],
    ) -> CandidateAgentScore:
        cfg = self.config

        # 1. Region match (40%): exact match = 1.0; mismatch = soft penalty (0.35)
        region_matched = agent.region.upper() == ticket_region.upper()
        region_score = 1.0 if region_matched else cfg.region_mismatch_score
        region_weighted = round(cfg.weight_region * region_score, 4)

        # 2. Priority compatibility + skill fit (25%)
        agent_skills = {s.strip().lower() for s in (agent.specialties or [])}
        matched_skills = sorted(agent_skills.intersection(target_skills))
        skill_matched = len(matched_skills) > 0
        priority_score = (
            cfg.priority_skill_match_score
            if skill_matched
            else cfg.priority_base_capability_score
        )
        priority_weighted = round(cfg.weight_priority * priority_score, 4)

        # 3. Availability & remaining capacity (20%)
        status_factor = (
            cfg.availability_available_factor
            if agent.availability.lower() == "available"
            else cfg.availability_busy_factor
        )
        capacity_ratio = max(0.0, (agent.max_load - agent.current_load) / agent.max_load)
        availability_score = round(0.5 * status_factor + 0.5 * capacity_ratio, 4)
        availability_weighted = round(cfg.weight_availability * availability_score, 4)

        # 4. Agent rank (15%)
        rank_score = _rank_score(agent.ranking)
        rank_weighted = round(cfg.weight_rank * rank_score, 4)

        total_score = round(
            min(1.0, region_weighted + priority_weighted + availability_weighted + rank_weighted),
            4,
        )

        return CandidateAgentScore(
            agent_id=agent.id,
            agent_name=agent.name,
            region=agent.region,
            availability=agent.availability,
            current_load=agent.current_load,
            max_load=agent.max_load,
            ranking=agent.ranking,
            last_assigned_at=ensure_utc(agent.last_assigned_at),
            routing_score=total_score,
            factors=ScoringFactors(
                region_score=region_score,
                region_weighted=region_weighted,
                priority_score=priority_score,
                priority_weighted=priority_weighted,
                availability_score=availability_score,
                availability_weighted=availability_weighted,
                rank_score=rank_score,
                rank_weighted=rank_weighted,
                region_matched=region_matched,
                skill_matched=skill_matched,
                matched_skills=matched_skills,
            ),
        )

    def run(
        self,
        db: Session,
        ticket: Ticket,
        *,
        intent_output: IntentClassificationOutput | None = None,
        preferred_region: str | None = None,
    ) -> RoutingOutput:
        """Score all support agents deterministically and return a structured routing recommendation."""
        ticket_region = (preferred_region or ticket.region).upper()
        ticket_priority = (
            intent_output.priority.value if intent_output is not None else ticket.priority
        )
        ticket_intent = (
            intent_output.intent.value if intent_output is not None else ticket.intent
        )
        target_skills = _normalize_skill_targets(ticket_intent)

        # Only consider support agents for standard routing (Escalation Managers are targeted by escalation).
        agents = db.scalars(
            select(User).where(User.role == "agent").order_by(User.id.asc())
        ).all()

        candidates: list[CandidateAgentScore] = []
        excluded: list[ExcludedAgent] = []

        for agent in agents:
            exclusion_reasons = self._evaluate_eligibility(
                agent,
                ticket_priority=ticket_priority,
            )
            if exclusion_reasons:
                excluded.append(
                    ExcludedAgent(
                        agent_id=agent.id,
                        agent_name=agent.name,
                        region=agent.region,
                        reasons=exclusion_reasons,
                    )
                )
                continue

            candidates.append(
                self._score_agent(
                    agent,
                    ticket_region=ticket_region,
                    target_skills=target_skills,
                )
            )

        # Deterministic ranking & tie-breaking:
        # 1) Highest routing_score
        # 2) Lower current_load
        # 3) Longest idle time (oldest last_assigned_at; None treated as longest idle)
        # 4) Stable agent_id ascending
        candidates.sort(
            key=lambda c: (
                -c.routing_score,
                c.current_load,
                c.last_assigned_at if c.last_assigned_at is not None else _MIN_UTC,
                c.agent_id,
            )
        )

        if not candidates:
            fallback_queue = (
                "Escalation Manager Bridge"
                if ticket_priority == "Critical"
                else _queue_name_for(ticket_region, ticket_intent, is_fallback=True)
            )
            return RoutingOutput(
                ticket_id=ticket.id,
                recommended_agent_id=None,
                recommended_agent_name=None,
                recommended_queue=fallback_queue,
                routing_score=0.0,
                reasoning=(
                    f"No eligible support agents available for {ticket_region} {ticket_priority} "
                    f"ticket ({len(excluded)} agent(s) excluded). Routed to fallback queue '{fallback_queue}'."
                ),
                candidate_agents=[],
                excluded_agents=excluded,
                requires_human_review=True,
            )

        top = candidates[0]
        queue_name = _queue_name_for(ticket_region, ticket_intent)
        reasons: list[str] = []
        if top.factors.region_matched:
            reasons.append(f"matches the {ticket_region} region")
        else:
            reasons.append(
                f"selected via cross-region fallback from {top.region} (soft region penalty applied)"
            )
        if top.factors.skill_matched:
            reasons.append(f"has matching specialty ({', '.join(top.factors.matched_skills)})")
        else:
            reasons.append(f"supports {ticket_priority} priority handling")
        reasons.append(
            f"has workload {top.current_load}/{top.max_load} ({top.availability}, rank #{top.ranking})"
        )

        requires_review = (
            not top.factors.region_matched
            or top.routing_score < self.config.human_review_score_threshold
        )

        return RoutingOutput(
            ticket_id=ticket.id,
            recommended_agent_id=top.agent_id,
            recommended_agent_name=top.agent_name,
            recommended_queue=queue_name,
            routing_score=top.routing_score,
            reasoning=f"{top.agent_name} {', '.join(reasons)}.",
            candidate_agents=candidates,
            excluded_agents=excluded,
            requires_human_review=requires_review,
        )
