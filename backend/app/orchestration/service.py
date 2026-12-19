"""Orchestration service managing LangGraph workflow runs, checkpointing, and resumption."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
import uuid

from langgraph.types import Command
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.models import Ticket, WorkflowExecution
from app.orchestration.checkpointer import SQLAlchemyCheckpointSaver
from app.orchestration.graph import build_ticket_workflow_graph
from app.orchestration.schemas import (
    ApprovalItem,
    ConsolidatedWorkflowOutput,
    ResumeWorkflowRequest,
    RunWorkflowRequest,
    WorkflowStatus,
    WorkflowStatusResponse,
)
from app.services.agent_service import TicketNotFoundError


class WorkflowNotFoundError(LookupError):
    """Raised when a workflow thread_id does not exist."""


class WorkflowConflictError(ValueError):
    """Raised on active workflow collisions, invalid resume states, or idempotency conflicts."""


def _row_to_response(
    row: WorkflowExecution,
    *,
    duplicate_reused: bool = False,
) -> WorkflowStatusResponse:
    pending = [ApprovalItem.model_validate(item) for item in (row.pending_approvals or [])]
    consolidated = (
        ConsolidatedWorkflowOutput.model_validate(row.consolidated_output)
        if row.consolidated_output
        else None
    )
    return WorkflowStatusResponse(
        thread_id=row.thread_id,
        ticket_id=row.ticket_id,
        status=WorkflowStatus(row.status),
        duplicate_reused=duplicate_reused,
        completed_nodes=list(row.completed_nodes or []),
        failed_nodes=list(row.failed_nodes or []),
        pending_approvals=pending,
        approval_decisions=list(row.approval_decisions or []),
        consolidated_output=consolidated,
        error_summary=row.error_summary,
        created_at=row.created_at,
        updated_at=row.updated_at,
        completed_at=row.completed_at,
    )


def _summarize_errors(errors: list[dict[str, Any]]) -> str | None:
    if not errors:
        return None
    parts = [f"{e.get('node', 'unknown')}: {e.get('error_type', 'Error')} - {e.get('message', '')}" for e in errors]
    return "; ".join(parts)


def _build_runtime_config(
    db: Session,
    *,
    thread_id: str,
    context_llm: Any | None = None,
    intent_llm: Any | None = None,
    investigation_llm: Any | None = None,
    api_key_override: str | None = None,
    max_retries: int = 2,
    retry_backoff_seconds: float = 0.2,
    fixed_now: datetime | None = None,
) -> tuple[Any, dict[str, Any]]:
    engine = db.get_bind()
    node_session_factory = sessionmaker(
        bind=engine,
        autocommit=False,
        autoflush=False,
        expire_on_commit=False,
    )
    checkpointer = SQLAlchemyCheckpointSaver(engine)
    graph = build_ticket_workflow_graph(checkpointer=checkpointer)

    # Note: Secrets (api_key_override) and runtime handles live ONLY in configurable,
    # never inside graph state or serialized checkpoint metadata.
    run_config: dict[str, Any] = {
        "configurable": {
            "thread_id": thread_id,
            "session_factory": node_session_factory,
            "context_llm": context_llm,
            "intent_llm": intent_llm,
            "investigation_llm": investigation_llm,
            "api_key_override": api_key_override,
            "max_retries": max_retries,
            "retry_backoff_seconds": retry_backoff_seconds,
            "fixed_now": fixed_now,
        }
    }
    return graph, run_config


def start_ticket_workflow(
    db: Session,
    ticket_id: str,
    *,
    request: RunWorkflowRequest | None = None,
    context_llm: Any | None = None,
    intent_llm: Any | None = None,
    investigation_llm: Any | None = None,
    api_key_override: str | None = None,
    max_retries: int = 2,
    retry_backoff_seconds: float = 0.2,
    fixed_now: datetime | None = None,
) -> WorkflowStatusResponse:
    """Start a persistent LangGraph multi-agent workflow for a ticket."""
    req = request or RunWorkflowRequest()

    ticket = db.get(Ticket, ticket_id)
    if ticket is None:
        raise TicketNotFoundError(f"Ticket '{ticket_id}' not found.")

    # 1. Safe duplicate handling via idempotency_key
    if req.idempotency_key:
        existing_idem = db.scalars(
            select(WorkflowExecution).where(
                WorkflowExecution.idempotency_key == req.idempotency_key
            )
        ).first()
        if existing_idem is not None:
            if existing_idem.ticket_id != ticket_id:
                raise WorkflowConflictError(
                    f"Idempotency key '{req.idempotency_key}' is already bound to ticket "
                    f"'{existing_idem.ticket_id}'."
                )
            return _row_to_response(existing_idem, duplicate_reused=True)

    # 2. Prevent accidental execution collisions on active workflows unless force_new=True
    if not req.force_new:
        active_exec = db.scalars(
            select(WorkflowExecution)
            .where(
                WorkflowExecution.ticket_id == ticket_id,
                WorkflowExecution.status.in_(["running", "awaiting_approval"]),
            )
            .order_by(WorkflowExecution.created_at.desc())
            .limit(1)
        ).first()
        if active_exec is not None:
            raise WorkflowConflictError(
                f"An active workflow ('{active_exec.thread_id}', status='{active_exec.status}') "
                f"already exists for ticket '{ticket_id}'. Resume it, inspect it via "
                f"GET /api/workflows/{active_exec.thread_id}, or pass force_new=true."
            )

    thread_id = f"wf-{ticket_id}-{uuid.uuid4().hex[:8]}"
    execution = WorkflowExecution(
        thread_id=thread_id,
        ticket_id=ticket_id,
        idempotency_key=req.idempotency_key,
        status=WorkflowStatus.RUNNING.value,
    )
    db.add(execution)
    db.commit()

    graph, run_config = _build_runtime_config(
        db,
        thread_id=thread_id,
        context_llm=context_llm,
        intent_llm=intent_llm,
        investigation_llm=investigation_llm,
        api_key_override=api_key_override,
        max_retries=max_retries,
        retry_backoff_seconds=retry_backoff_seconds,
        fixed_now=fixed_now,
    )

    initial_state: dict[str, Any] = {
        "ticket_id": ticket_id,
        "include_internal_context": req.include_internal_context,
        "include_supplier_messages": req.include_supplier_messages,
        "reuse_existing_results": req.reuse_existing_results,
        "manual_override": (
            req.manual_override.model_dump(mode="json", exclude_none=True)
            if req.manual_override is not None
            else None
        ),
        "completed_nodes": [],
        "failed_nodes": [],
        "execution_order": [],
        "errors": [],
        "retry_counts": {},
        "pending_approvals": [],
        "applied_actions": [],
    }

    result = graph.invoke(initial_state, config=run_config)

    is_interrupted = bool(result.get("__interrupt__"))
    wf_status = (
        WorkflowStatus.AWAITING_APPROVAL.value
        if is_interrupted
        else str(result.get("workflow_status") or WorkflowStatus.FAILED.value)
    )

    execution.status = wf_status
    execution.completed_nodes = list(result.get("completed_nodes") or [])
    execution.failed_nodes = list(result.get("failed_nodes") or [])
    execution.pending_approvals = list(result.get("pending_approvals") or [])
    execution.consolidated_output = result.get("consolidated_output")
    execution.error_summary = _summarize_errors(list(result.get("errors") or []))
    if not is_interrupted:
        execution.completed_at = fixed_now or datetime.now(timezone.utc)

    db.commit()
    db.refresh(execution)
    return _row_to_response(execution, duplicate_reused=False)


def get_workflow_execution(db: Session, thread_id: str) -> WorkflowStatusResponse:
    """Retrieve persisted workflow execution status and consolidated outputs (read-only)."""
    execution = db.get(WorkflowExecution, thread_id)
    if execution is None:
        raise WorkflowNotFoundError(f"Workflow execution '{thread_id}' not found.")
    return _row_to_response(execution, duplicate_reused=False)


def get_latest_workflow_for_ticket(
    db: Session,
    ticket_id: str,
) -> WorkflowStatusResponse | None:
    """Return the latest persisted workflow execution for a ticket (read-only)."""
    ticket = db.get(Ticket, ticket_id)
    if ticket is None:
        raise TicketNotFoundError(f"Ticket '{ticket_id}' not found.")

    row = db.scalars(
        select(WorkflowExecution)
        .where(WorkflowExecution.ticket_id == ticket_id)
        .order_by(WorkflowExecution.created_at.desc())
        .limit(1)
    ).first()
    if row is None:
        return None
    return _row_to_response(row, duplicate_reused=False)


def resume_ticket_workflow(
    db: Session,
    thread_id: str,
    *,
    request: ResumeWorkflowRequest,
    fixed_now: datetime | None = None,
) -> WorkflowStatusResponse:
    """Resume an interrupted LangGraph workflow from its persisted PostgreSQL checkpoint."""
    execution = db.get(WorkflowExecution, thread_id)
    if execution is None:
        raise WorkflowNotFoundError(f"Workflow execution '{thread_id}' not found.")

    if execution.status != WorkflowStatus.AWAITING_APPROVAL.value:
        raise WorkflowConflictError(
            f"Workflow '{thread_id}' is in status '{execution.status}' and cannot be resumed."
        )

    graph, run_config = _build_runtime_config(
        db,
        thread_id=thread_id,
        fixed_now=fixed_now,
    )

    resume_payload = request.model_dump(mode="json")
    result = graph.invoke(Command(resume=resume_payload), config=run_config)

    recorded_decision = {
        **resume_payload,
        "recorded_at": (fixed_now or datetime.now(timezone.utc)).isoformat(),
    }
    prior_decisions = list(execution.approval_decisions or [])
    prior_decisions.append(recorded_decision)

    execution.status = str(result.get("workflow_status") or WorkflowStatus.COMPLETED.value)
    execution.completed_nodes = list(result.get("completed_nodes") or [])
    execution.failed_nodes = list(result.get("failed_nodes") or [])
    execution.pending_approvals = list(result.get("pending_approvals") or [])
    execution.approval_decisions = prior_decisions
    execution.consolidated_output = result.get("consolidated_output")
    execution.error_summary = _summarize_errors(list(result.get("errors") or []))
    execution.completed_at = fixed_now or datetime.now(timezone.utc)

    db.commit()
    db.refresh(execution)
    return _row_to_response(execution, duplicate_reused=False)
