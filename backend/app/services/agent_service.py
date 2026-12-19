"""Service layer orchestrating agent execution and structured result persistence."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from app.agents.context_keeper import ContextKeeperAgent, ContextKeeperOutput
from app.agents.intent_classifier import (
    IntentClassificationOutput,
    IntentClassifierAgent,
    ManualOverrideInput,
)
from app.agents.investigation import InvestigationAgent, InvestigationOutput
from app.agents.llm.client import AgentLLMError
from app.agents.routing import (
    ApplyRoutingRequest,
    ApplyRoutingResponse,
    RoutingAgent,
    RoutingConfig,
    RoutingOutput,
)
from app.agents.shared.schemas import (
    AgentResultsResponse,
    AgentRunMetadata,
    StoredAgentResultEnvelope,
)
from app.agents.shared.utils import ensure_utc
from app.agents.sla_sentinel import (
    ActiveSlaListResponse,
    ActiveSlaTicketItem,
    ApplyEscalationRequest,
    ApplyEscalationResponse,
    EscalationLevel,
    SlaConfig,
    SlaOutput,
    SlaSentinelAgent,
    SlaStatus,
)
from app.config import get_settings
from app.models import (
    AgentResult,
    RoutingDecision,
    SideThread,
    SideThreadRecipient,
    Ticket,
    TimelineEvent,
    User,
)


class TicketNotFoundError(LookupError):
    """Raised when an agent is invoked for a non-existent ticket ID."""


class MissingPrerequisitesError(ValueError):
    """Raised when an agent or apply operation is called without required prior results."""


class AgentActionValidationError(ValueError):
    """Raised when an explicit apply/escalation request fails business validation."""


def _get_ticket_or_raise(db: Session, ticket_id: str) -> Ticket:
    ticket = db.get(Ticket, ticket_id)
    if ticket is None:
        raise TicketNotFoundError(f"Ticket '{ticket_id}' not found.")
    return ticket


def _persist_failed_run(
    db: Session,
    *,
    ticket_id: str,
    agent_name: str,
    error_message: str,
) -> None:
    record = AgentResult(
        ticket_id=ticket_id,
        agent_name=agent_name,
        model_name=get_settings().gemini_model,
        status="failed",
        output_payload=None,
        error_message=error_message,
    )
    db.add(record)
    db.commit()


def execute_context_keeper(
    db: Session,
    ticket_id: str,
    *,
    include_internal: bool = True,
    llm: Any | None = None,
    api_key_override: str | None = None,
) -> ContextKeeperOutput:
    """Fetch ticket, execute Context Keeper agent, validate output, and persist result.

    Read-only with respect to tickets, bookings, payments, and ownership.
    """
    ticket = _get_ticket_or_raise(db, ticket_id)
    agent = ContextKeeperAgent(llm=llm, api_key_override=api_key_override)

    try:
        output, model_name, _bundle = agent.run(
            db,
            ticket,
            include_internal=include_internal,
        )
    except AgentLLMError as exc:
        _persist_failed_run(
            db,
            ticket_id=ticket.id,
            agent_name=agent.agent_name,
            error_message=str(exc),
        )
        raise

    record = AgentResult(
        ticket_id=ticket.id,
        agent_name=agent.agent_name,
        model_name=model_name,
        status="completed",
        output_payload=output.model_dump(mode="json"),
    )
    db.add(record)
    db.commit()
    return output


def execute_intent_classifier(
    db: Session,
    ticket_id: str,
    *,
    manual_override: ManualOverrideInput | None = None,
    llm: Any | None = None,
    api_key_override: str | None = None,
) -> IntentClassificationOutput:
    """Fetch ticket, execute Intent Classification agent, validate output, and persist result.

    Read-only with respect to tickets, bookings, payments, and ownership.
    """
    ticket = _get_ticket_or_raise(db, ticket_id)
    agent = IntentClassifierAgent(llm=llm, api_key_override=api_key_override)

    try:
        output, model_name, _bundle = agent.run(
            db,
            ticket,
            manual_override=manual_override,
        )
    except AgentLLMError as exc:
        _persist_failed_run(
            db,
            ticket_id=ticket.id,
            agent_name=agent.agent_name,
            error_message=str(exc),
        )
        raise

    override_payload = (
        manual_override.model_dump(mode="json", exclude_none=True)
        if manual_override is not None
        else None
    )
    record = AgentResult(
        ticket_id=ticket.id,
        agent_name=agent.agent_name,
        model_name=model_name,
        status="completed",
        output_payload=output.model_dump(mode="json"),
        manual_override=override_payload or None,
    )
    db.add(record)
    db.commit()
    return output


def _latest_result_envelope(
    db: Session,
    *,
    ticket_id: str,
    agent_name: str,
) -> StoredAgentResultEnvelope | None:
    stmt = (
        select(AgentResult)
        .where(
            AgentResult.ticket_id == ticket_id,
            AgentResult.agent_name == agent_name,
        )
        .order_by(AgentResult.created_at.desc(), AgentResult.id.desc())
        .limit(1)
    )
    row = db.scalars(stmt).first()
    if row is None:
        return None

    return StoredAgentResultEnvelope(
        metadata=AgentRunMetadata(
            result_id=row.id,
            ticket_id=row.ticket_id,
            agent_name=row.agent_name,
            model_name=row.model_name,
            status=row.status,
            manual_override=row.manual_override,
            error_message=row.error_message,
            created_at=row.created_at,
        ),
        output=row.output_payload,
    )


def _latest_completed_output(
    db: Session,
    *,
    ticket_id: str,
    agent_name: str,
) -> dict[str, Any] | None:
    stmt = (
        select(AgentResult)
        .where(
            AgentResult.ticket_id == ticket_id,
            AgentResult.agent_name == agent_name,
            AgentResult.status == "completed",
        )
        .order_by(AgentResult.created_at.desc(), AgentResult.id.desc())
        .limit(1)
    )
    row = db.scalars(stmt).first()
    return row.output_payload if (row is not None and row.output_payload) else None


def execute_investigation(
    db: Session,
    ticket_id: str,
    *,
    run_missing_prerequisites: bool = False,
    include_supplier_messages: bool = True,
    llm: Any | None = None,
    context_llm: Any | None = None,
    intent_llm: Any | None = None,
    api_key_override: str | None = None,
) -> InvestigationOutput:
    """Execute Investigation Agent reusing stored Phase 2 outputs whenever available.

    Never mutates bookings, payments, cancellations, or ticket ownership.
    """
    ticket = _get_ticket_or_raise(db, ticket_id)

    stored_context = _latest_completed_output(
        db, ticket_id=ticket.id, agent_name="context_keeper"
    )
    stored_intent = _latest_completed_output(
        db, ticket_id=ticket.id, agent_name="intent_classifier"
    )

    missing_prereqs: list[str] = []
    if stored_context is None:
        missing_prereqs.append("context_keeper")
    if stored_intent is None:
        missing_prereqs.append("intent_classifier")

    if missing_prereqs and not run_missing_prerequisites:
        missing_str = ", ".join(missing_prereqs)
        raise MissingPrerequisitesError(
            f"Missing required prerequisite agent result(s) for ticket '{ticket.id}': {missing_str}. "
            "Run POST /api/agents/context/{ticket_id} and POST /api/agents/classify/{ticket_id} first, "
            "or pass run_missing_prerequisites=true."
        )

    if stored_context is not None:
        context_output = ContextKeeperOutput.model_validate(stored_context)
    else:
        context_output = execute_context_keeper(
            db,
            ticket.id,
            llm=context_llm,
            api_key_override=api_key_override,
        )

    if stored_intent is not None:
        intent_output = IntentClassificationOutput.model_validate(stored_intent)
    else:
        intent_output = execute_intent_classifier(
            db,
            ticket.id,
            llm=intent_llm,
            api_key_override=api_key_override,
        )

    agent = InvestigationAgent(llm=llm, api_key_override=api_key_override)

    try:
        output, model_name, _bundle, _rejected_count = agent.run(
            db,
            ticket,
            context_output=context_output,
            intent_output=intent_output,
            include_supplier_messages=include_supplier_messages,
        )
    except AgentLLMError as exc:
        _persist_failed_run(
            db,
            ticket_id=ticket.id,
            agent_name=agent.agent_name,
            error_message=str(exc),
        )
        raise
    except SQLAlchemyError:
        db.rollback()
        raise

    record = AgentResult(
        ticket_id=ticket.id,
        agent_name=agent.agent_name,
        model_name=model_name,
        status="completed",
        output_payload=output.model_dump(mode="json"),
    )
    db.add(record)
    db.commit()
    return output


def _preserve_supplier_side_threads(
    db: Session,
    ticket_id: str,
    new_owner: User,
) -> int:
    """Keep all locked supplier recipients intact and append the new owner's email if missing."""
    threads = db.scalars(
        select(SideThread)
        .where(
            SideThread.ticket_id == ticket_id,
            SideThread.preserve_recipients_on_transfer.is_(True),
        )
        .options(selectinload(SideThread.recipients))
    ).unique().all()

    preserved_supplier_count = 0
    for thread in threads:
        existing_emails = {r.email.lower() for r in thread.recipients}
        preserved_supplier_count += sum(
            1 for r in thread.recipients if r.recipient_role.lower() == "supplier"
        )
        if new_owner.email.lower() not in existing_emails:
            db.add(
                SideThreadRecipient(
                    side_thread_id=thread.id,
                    user_id=new_owner.id,
                    email=new_owner.email,
                    name=new_owner.name,
                    recipient_role=(
                        "Escalation Manager"
                        if new_owner.role == "escalation_manager"
                        else "Owner"
                    ),
                    is_locked=True,
                )
            )
    return preserved_supplier_count


def execute_routing_agent(
    db: Session,
    ticket_id: str,
    *,
    preferred_region: str | None = None,
    config: RoutingConfig | None = None,
) -> RoutingOutput:
    """Generate a deterministic routing recommendation without modifying ticket ownership."""
    ticket = _get_ticket_or_raise(db, ticket_id)

    stored_intent = _latest_completed_output(
        db, ticket_id=ticket.id, agent_name="intent_classifier"
    )
    intent_output = (
        IntentClassificationOutput.model_validate(stored_intent)
        if stored_intent is not None
        else None
    )

    agent = RoutingAgent(config=config)
    output = agent.run(
        db,
        ticket,
        intent_output=intent_output,
        preferred_region=preferred_region,
    )

    record = AgentResult(
        ticket_id=ticket.id,
        agent_name=agent.agent_name,
        model_name=agent.model_name,
        status="completed",
        output_payload=output.model_dump(mode="json"),
    )
    db.add(record)
    db.commit()
    return output


def apply_routing_decision(
    db: Session,
    ticket_id: str,
    *,
    request: ApplyRoutingRequest,
    now: datetime | None = None,
) -> ApplyRoutingResponse:
    """Explicitly apply an approved routing recommendation or human override."""
    ticket = _get_ticket_or_raise(db, ticket_id)
    now_utc = ensure_utc(now) or datetime.now(timezone.utc)

    stored_routing_raw = _latest_completed_output(
        db, ticket_id=ticket.id, agent_name="routing_agent"
    )
    stored_routing = (
        RoutingOutput.model_validate(stored_routing_raw)
        if stored_routing_raw is not None
        else None
    )

    target_agent_id = request.assigned_agent_id or (
        stored_routing.recommended_agent_id if stored_routing else None
    )
    if not target_agent_id:
        raise MissingPrerequisitesError(
            f"No target agent specified and no recommended agent exists in routing_agent results "
            f"for ticket '{ticket.id}'. Run POST /api/agents/route/{ticket.id} first or provide assigned_agent_id."
        )

    target_user = db.get(User, target_agent_id)
    if target_user is None:
        raise AgentActionValidationError(f"Target agent '{target_agent_id}' was not found.")
    if not target_user.is_active or target_user.role == "requester":
        raise AgentActionValidationError(
            f"User '{target_agent_id}' is not eligible to own support tickets."
        )

    previous_owner_id = ticket.owner_id
    previous_owner = db.get(User, previous_owner_id) if previous_owner_id else None

    # Determine if this is an override relative to stored recommendation
    is_override = request.is_override or bool(
        stored_routing
        and stored_routing.recommended_agent_id
        and stored_routing.recommended_agent_id != target_user.id
    )

    matched_candidate = (
        next(
            (c for c in stored_routing.candidate_agents if c.agent_id == target_user.id),
            None,
        )
        if stored_routing
        else None
    )
    routing_score = matched_candidate.routing_score if matched_candidate else None
    queue_name = (
        request.queue_name
        or (stored_routing.recommended_queue if stored_routing else f"{target_user.region} Travel Support Desk")
    )

    # Adjust workloads safely when ownership actually changes
    if previous_owner_id != target_user.id:
        if previous_owner is not None and previous_owner.current_load > 0:
            previous_owner.current_load -= 1
        target_user.current_load += 1
        target_user.last_assigned_at = now_utc
        ticket.owner_id = target_user.id
        if ticket.status == "Open":
            ticket.status = "In Progress"

    preserved_supplier_recipients = _preserve_supplier_side_threads(db, ticket.id, target_user)

    factors_list: list[dict[str, str]] = []
    if matched_candidate is not None:
        f = matched_candidate.factors
        factors_list = [
            {"label": "Region match (40%)", "value": f"{f.region_score} -> {f.region_weighted}"},
            {"label": "Priority & skill (25%)", "value": f"{f.priority_score} -> {f.priority_weighted}"},
            {"label": "Availability & load (20%)", "value": f"{f.availability_score} -> {f.availability_weighted}"},
            {"label": "Agent rank (15%)", "value": f"{f.rank_score} -> {f.rank_weighted}"},
        ]
    else:
        factors_list = [
            {"label": "Assignment mode", "value": "Manual override" if is_override else "Direct approval"},
            {"label": "Target region", "value": target_user.region},
        ]

    decision = RoutingDecision(
        ticket_id=ticket.id,
        assigned_user_id=target_user.id,
        previous_user_id=previous_owner_id,
        decided_by="human_override" if is_override else "routing_agent",
        queue_name=queue_name,
        region=target_user.region,
        priority_evaluated=ticket.priority,
        agent_load_snapshot=f"{target_user.current_load}/{target_user.max_load}",
        agent_rank_snapshot=target_user.ranking,
        routing_score=routing_score,
        factors=factors_list,
        reason=request.reason,
        is_override=is_override,
        created_at=now_utc,
    )
    db.add(decision)
    db.flush()

    event_type = "reassigned" if is_override else "routed"
    timeline = TimelineEvent(
        ticket_id=ticket.id,
        actor_name=request.operator_name,
        event_type=event_type,
        summary=(
            f"{'Overrode routing' if is_override else 'Applied routing'} to {target_user.name} "
            f"({queue_name}); preserved {preserved_supplier_recipients} supplier side-thread recipient(s). "
            f"Reason: {request.reason}"
        ),
        details={
            "previous_owner_id": previous_owner_id,
            "assigned_agent_id": target_user.id,
            "routing_decision_id": decision.id,
            "routing_score": routing_score,
            "is_override": is_override,
            "preserved_supplier_recipients": preserved_supplier_recipients,
        },
        created_at=now_utc,
    )
    db.add(timeline)
    db.commit()

    return ApplyRoutingResponse(
        ticket_id=ticket.id,
        previous_owner_id=previous_owner_id,
        assigned_agent_id=target_user.id,
        assigned_agent_name=target_user.name,
        queue_name=queue_name,
        routing_score=routing_score,
        is_override=is_override,
        routing_decision_id=decision.id,
        timeline_event_id=timeline.id,
        preserved_supplier_recipients=preserved_supplier_recipients,
    )


def execute_sla_sentinel(
    db: Session,
    ticket_id: str,
    *,
    config: SlaConfig | None = None,
    now: datetime | None = None,
) -> SlaOutput:
    """Idempotently compute UTC SLA deadlines, persist result, and log only status transitions."""
    ticket = _get_ticket_or_raise(db, ticket_id)
    now_utc = ensure_utc(now) or datetime.now(timezone.utc)

    stored_context = _latest_completed_output(
        db, ticket_id=ticket.id, agent_name="context_keeper"
    )
    stored_investigation = _latest_completed_output(
        db, ticket_id=ticket.id, agent_name="investigation"
    )
    context_output = (
        ContextKeeperOutput.model_validate(stored_context)
        if stored_context is not None
        else None
    )
    investigation_output = (
        InvestigationOutput.model_validate(stored_investigation)
        if stored_investigation is not None
        else None
    )

    agent = SlaSentinelAgent(config=config)
    output = agent.run(
        db,
        ticket,
        context_output=context_output,
        investigation_output=investigation_output,
        now=now_utc,
    )

    # Sync computed deadline onto ticket without mutating ownership or workflow status
    ticket.sla_deadline = output.final_deadline

    record = AgentResult(
        ticket_id=ticket.id,
        agent_name=agent.agent_name,
        model_name=agent.model_name,
        status="completed",
        output_payload=output.model_dump(mode="json"),
        created_at=now_utc,
    )
    db.add(record)

    # Idempotent timeline transition logging: write ONLY when SLA state changes (or first observed)
    last_sla_event = db.scalars(
        select(TimelineEvent)
        .where(
            TimelineEvent.ticket_id == ticket.id,
            TimelineEvent.event_type == "sla_transition",
        )
        .order_by(TimelineEvent.created_at.desc(), TimelineEvent.id.desc())
        .limit(1)
    ).first()
    prev_status = (
        last_sla_event.details.get("sla_status")
        if (last_sla_event and isinstance(last_sla_event.details, dict))
        else None
    )

    if prev_status != output.sla_status.value:
        db.add(
            TimelineEvent(
                ticket_id=ticket.id,
                actor_name="SLA Sentinel",
                event_type="sla_transition",
                summary=f"SLA status transitioned to '{output.sla_status.value}': {output.reason}",
                details={
                    "previous_sla_status": prev_status,
                    "sla_status": output.sla_status.value,
                    "deadline_source": output.deadline_source.value,
                    "final_deadline": output.final_deadline.isoformat(),
                    "hours_remaining": output.hours_remaining,
                    "escalation_recommended": output.escalation_recommended,
                },
                created_at=now_utc,
            )
        )

    db.commit()
    return output


def list_active_tickets_sla(db: Session) -> ActiveSlaListResponse:
    """List active non-historical tickets with their latest stored SLA outputs (zero LLM/agent runs)."""
    active_tickets = db.scalars(
        select(Ticket)
        .where(Ticket.status != "Resolved", Ticket.is_historical.is_(False))
        .order_by(Ticket.created_at.desc(), Ticket.id.asc())
    ).all()

    items: list[ActiveSlaTicketItem] = []
    evaluated_count = 0
    breached_count = 0
    at_risk_count = 0
    on_track_count = 0

    for ticket in active_tickets:
        stored = _latest_completed_output(db, ticket_id=ticket.id, agent_name="sla_sentinel")
        sla_output = SlaOutput.model_validate(stored) if stored is not None else None
        if sla_output is not None:
            evaluated_count += 1
            if sla_output.sla_status == SlaStatus.BREACHED:
                breached_count += 1
            elif sla_output.sla_status == SlaStatus.AT_RISK:
                at_risk_count += 1
            else:
                on_track_count += 1

        items.append(
            ActiveSlaTicketItem(
                ticket_id=ticket.id,
                title=ticket.title,
                status=ticket.status,
                priority=ticket.priority,
                region=ticket.region,
                booking_id=ticket.booking_id,
                owner_id=ticket.owner_id,
                sla_deadline=ticket.sla_deadline,
                sla_evaluated=sla_output is not None,
                sla_result=sla_output,
            )
        )

    return ActiveSlaListResponse(
        total_active=len(items),
        evaluated_count=evaluated_count,
        breached_count=breached_count,
        at_risk_count=at_risk_count,
        on_track_count=on_track_count,
        items=items,
    )


def apply_escalation(
    db: Session,
    ticket_id: str,
    *,
    request: ApplyEscalationRequest,
    now: datetime | None = None,
) -> ApplyEscalationResponse:
    """Explicitly apply a human-approved escalation, preserving supplier side-thread recipients."""
    if not request.approved:
        raise AgentActionValidationError(
            "Explicit human approval (approved=true) is required to apply an escalation."
        )

    ticket = _get_ticket_or_raise(db, ticket_id)
    now_utc = ensure_utc(now) or datetime.now(timezone.utc)

    stored_sla_raw = _latest_completed_output(
        db, ticket_id=ticket.id, agent_name="sla_sentinel"
    )
    stored_sla = SlaOutput.model_validate(stored_sla_raw) if stored_sla_raw else None

    target_user: User | None = None
    if request.target_user_id:
        target_user = db.get(User, request.target_user_id)
        if target_user is None:
            raise AgentActionValidationError(
                f"Escalation target user '{request.target_user_id}' was not found."
            )
        if not target_user.is_active or target_user.role not in {"escalation_manager", "lead"}:
            raise AgentActionValidationError(
                f"User '{request.target_user_id}' must be an active Escalation Manager or Ops Lead."
            )
    else:
        managers = db.scalars(
            select(User)
            .where(User.role == "escalation_manager", User.is_active.is_(True))
            .order_by(User.current_load.asc(), User.id.asc())
        ).all()
        regional = [m for m in managers if m.region.upper() == ticket.region.upper()]
        target_user = (regional or managers)[0] if (regional or managers) else None
        if target_user is None:
            raise AgentActionValidationError(
                "No active Escalation Manager is available to receive the escalation."
            )

    previous_status = ticket.status
    previous_owner_id = ticket.owner_id
    previous_owner = db.get(User, previous_owner_id) if previous_owner_id else None

    escalation_level = (
        request.escalation_level
        or (
            stored_sla.escalation.escalation_level
            if (stored_sla and stored_sla.escalation.escalation_level != EscalationLevel.NONE)
            else EscalationLevel.TIER_2_EM
        )
    )
    recommended_queue = (
        stored_sla.escalation.recommended_queue
        if (stored_sla and stored_sla.escalation.recommended)
        else f"{ticket.region} Escalation Manager Queue"
    )

    if previous_owner_id != target_user.id:
        if previous_owner is not None and previous_owner.current_load > 0:
            previous_owner.current_load -= 1
        target_user.current_load += 1
        target_user.last_assigned_at = now_utc
        ticket.owner_id = target_user.id

    ticket.status = "Escalated"
    preserved_supplier_recipients = _preserve_supplier_side_threads(db, ticket.id, target_user)

    decision = RoutingDecision(
        ticket_id=ticket.id,
        assigned_user_id=target_user.id,
        previous_user_id=previous_owner_id,
        decided_by="escalation",
        queue_name=recommended_queue,
        region=ticket.region,
        priority_evaluated=ticket.priority,
        agent_load_snapshot=f"{target_user.current_load}/{target_user.max_load}",
        agent_rank_snapshot=target_user.ranking,
        factors=[
            {"label": "Escalation level", "value": escalation_level.value},
            {"label": "Approved by", "value": request.operator_name},
        ],
        reason=request.reason,
        is_override=True,
        created_at=now_utc,
    )
    db.add(decision)
    db.flush()

    timeline = TimelineEvent(
        ticket_id=ticket.id,
        actor_name=request.operator_name,
        event_type="escalated",
        summary=(
            f"Escalated to {target_user.name} ({escalation_level.value}, {recommended_queue}); "
            f"preserved {preserved_supplier_recipients} supplier side-thread recipient(s). "
            f"Reason: {request.reason}"
        ),
        details={
            "previous_status": previous_status,
            "new_status": "Escalated",
            "previous_owner_id": previous_owner_id,
            "escalated_to_user_id": target_user.id,
            "escalation_level": escalation_level.value,
            "routing_decision_id": decision.id,
            "preserved_supplier_recipients": preserved_supplier_recipients,
        },
        created_at=now_utc,
    )
    db.add(timeline)
    db.commit()

    return ApplyEscalationResponse(
        ticket_id=ticket.id,
        previous_status=previous_status,
        new_status=ticket.status,
        previous_owner_id=previous_owner_id,
        escalated_to_user_id=target_user.id,
        escalated_to_user_name=target_user.name,
        escalation_level=escalation_level,
        recommended_queue=recommended_queue,
        routing_decision_id=decision.id,
        timeline_event_id=timeline.id,
        preserved_supplier_recipients=preserved_supplier_recipients,
    )


def get_stored_agent_results(db: Session, ticket_id: str) -> AgentResultsResponse:
    """Return latest stored agent outputs for a ticket without triggering any LLM calls."""
    _get_ticket_or_raise(db, ticket_id)

    context_env = _latest_result_envelope(
        db, ticket_id=ticket_id, agent_name="context_keeper"
    )
    intent_env = _latest_result_envelope(
        db, ticket_id=ticket_id, agent_name="intent_classifier"
    )
    investigation_env = _latest_result_envelope(
        db, ticket_id=ticket_id, agent_name="investigation"
    )
    routing_env = _latest_result_envelope(
        db, ticket_id=ticket_id, agent_name="routing_agent"
    )
    sla_env = _latest_result_envelope(
        db, ticket_id=ticket_id, agent_name="sla_sentinel"
    )

    available: list[str] = []
    for name, env in (
        ("context_keeper", context_env),
        ("intent_classifier", intent_env),
        ("investigation", investigation_env),
        ("routing_agent", routing_env),
        ("sla_sentinel", sla_env),
    ):
        if env is not None and env.metadata.status == "completed":
            available.append(name)

    return AgentResultsResponse(
        ticket_id=ticket_id,
        context_keeper=context_env,
        intent_classifier=intent_env,
        investigation=investigation_env,
        routing_agent=routing_env,
        sla_sentinel=sla_env,
        available_agents=available,
    )
