"""Service layer orchestrating agent execution and structured result persistence."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents.context_keeper import ContextKeeperAgent, ContextKeeperOutput
from app.agents.intent_classifier import (
    IntentClassificationOutput,
    IntentClassifierAgent,
    ManualOverrideInput,
)
from app.agents.llm.client import AgentLLMError
from app.agents.shared.schemas import (
    AgentResultsResponse,
    AgentRunMetadata,
    StoredAgentResultEnvelope,
)
from app.config import get_settings
from app.models import AgentResult, Ticket


class TicketNotFoundError(LookupError):
    """Raised when an agent is invoked for a non-existent ticket ID."""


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


def get_stored_agent_results(db: Session, ticket_id: str) -> AgentResultsResponse:
    """Return latest stored agent outputs for a ticket without triggering any LLM calls."""
    _get_ticket_or_raise(db, ticket_id)

    context_env = _latest_result_envelope(
        db, ticket_id=ticket_id, agent_name="context_keeper"
    )
    intent_env = _latest_result_envelope(
        db, ticket_id=ticket_id, agent_name="intent_classifier"
    )

    available: list[str] = []
    if context_env is not None and context_env.metadata.status == "completed":
        available.append("context_keeper")
    if intent_env is not None and intent_env.metadata.status == "completed":
        available.append("intent_classifier")

    return AgentResultsResponse(
        ticket_id=ticket_id,
        context_keeper=context_env,
        intent_classifier=intent_env,
        available_agents=available,
    )
