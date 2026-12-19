"""Genuine LangGraph Server-Sent Events (SSE) streaming engine."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import datetime, timezone
import json
import queue
import threading
from typing import Any
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.models import Ticket, WorkflowExecution
from app.orchestration.schemas import RunWorkflowRequest, WorkflowStatus
from app.orchestration.service import (
    WorkflowConflictError,
    _build_runtime_config,
    _row_to_response,
    _summarize_errors,
)
from app.services.agent_service import TicketNotFoundError

_AGENT_OUTPUT_KEY_MAP: dict[str, str] = {
    "context_keeper": "context_output",
    "intent_classifier": "intent_output",
    "investigation": "investigation_output",
    "routing_agent": "routing_output",
    "sla_sentinel": "sla_output",
}

_SENTINEL = object()


def format_sse_frame(event_type: str, payload: dict[str, Any]) -> str:
    """Format a structured dict as a valid SSE frame."""
    return f"event: {event_type}\ndata: {json.dumps(payload, default=str)}\n\n"


def _make_event(
    event_type: str,
    *,
    thread_id: str,
    ticket_id: str,
    node: str | None = None,
    status: str | None = None,
    data: dict[str, Any] | None = None,
) -> dict[str, Any]:
    return {
        "event": event_type,
        "thread_id": thread_id,
        "ticket_id": ticket_id,
        "node": node,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "status": status,
        "data": data or {},
    }


def prepare_streaming_workflow(
    db: Session,
    ticket_id: str,
    *,
    request: RunWorkflowRequest | None = None,
) -> tuple[WorkflowExecution, bool]:
    """Validate ticket, enforce idempotency/collision rules, and return (execution, is_reused)."""
    req = request or RunWorkflowRequest()

    ticket = db.get(Ticket, ticket_id)
    if ticket is None:
        raise TicketNotFoundError(f"Ticket '{ticket_id}' not found.")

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
            return existing_idem, True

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
    db.refresh(execution)
    return execution, False


def stream_ticket_workflow_events(
    db: Session,
    execution: WorkflowExecution,
    *,
    is_reused: bool,
    request: RunWorkflowRequest | None = None,
    context_llm: Any | None = None,
    intent_llm: Any | None = None,
    investigation_llm: Any | None = None,
    api_key_override: str | None = None,
    max_retries: int = 2,
    retry_backoff_seconds: float = 0.2,
    heartbeat_seconds: float = 15.0,
    fixed_now: datetime | None = None,
) -> Iterator[str]:
    """Stream real-time LangGraph workflow progress as SSE frames.

    Runs the LangGraph stream in a dedicated worker thread so client disconnects never
    corrupt database commits or LangGraph checkpoints.
    """
    req = request or RunWorkflowRequest()
    thread_id = execution.thread_id
    ticket_id = execution.ticket_id

    # Fast path for idempotent duplicate requests: replay persisted snapshot without LLM calls.
    if is_reused:
        snapshot = _row_to_response(execution, duplicate_reused=True)
        yield format_sse_frame(
            "workflow_started",
            _make_event(
                "workflow_started",
                thread_id=thread_id,
                ticket_id=ticket_id,
                status=snapshot.status.value,
                data={"duplicate_reused": True, "workflow": snapshot.model_dump(mode="json")},
            ),
        )
        if snapshot.status == WorkflowStatus.AWAITING_APPROVAL:
            yield format_sse_frame(
                "approval_required",
                _make_event(
                    "approval_required",
                    thread_id=thread_id,
                    ticket_id=ticket_id,
                    node="human_approval_gate",
                    status="awaiting_approval",
                    data={
                        "pending_approvals": [
                            a.model_dump(mode="json") for a in snapshot.pending_approvals
                        ],
                        "consolidated_output": (
                            snapshot.consolidated_output.model_dump(mode="json")
                            if snapshot.consolidated_output
                            else None
                        ),
                    },
                ),
            )
            yield format_sse_frame(
                "workflow_interrupted",
                _make_event(
                    "workflow_interrupted",
                    thread_id=thread_id,
                    ticket_id=ticket_id,
                    status="awaiting_approval",
                    data={"workflow": snapshot.model_dump(mode="json")},
                ),
            )
        elif snapshot.status == WorkflowStatus.FAILED:
            yield format_sse_frame(
                "workflow_failed",
                _make_event(
                    "workflow_failed",
                    thread_id=thread_id,
                    ticket_id=ticket_id,
                    status="failed",
                    data={"error": snapshot.error_summary, "workflow": snapshot.model_dump(mode="json")},
                ),
            )
        else:
            yield format_sse_frame(
                "workflow_completed",
                _make_event(
                    "workflow_completed",
                    thread_id=thread_id,
                    ticket_id=ticket_id,
                    status=snapshot.status.value,
                    data={"workflow": snapshot.model_dump(mode="json")},
                ),
            )
        return

    engine = db.get_bind()
    persist_session_factory = sessionmaker(
        bind=engine,
        autocommit=False,
        autoflush=False,
        expire_on_commit=False,
    )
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

    event_queue: queue.Queue[Any] = queue.Queue()

    def _enqueue(evt: dict[str, Any]) -> None:
        event_queue.put(evt)

    run_config["configurable"]["event_sink"] = _enqueue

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

    def _worker() -> None:
        completed_nodes: list[str] = []
        failed_nodes: list[str] = []
        errors: list[dict[str, Any]] = []
        pending_approvals: list[dict[str, Any]] = []
        consolidated_output: dict[str, Any] | None = None
        workflow_status = WorkflowStatus.RUNNING.value
        is_interrupted = False

        try:
            _enqueue(
                _make_event(
                    "workflow_started",
                    thread_id=thread_id,
                    ticket_id=ticket_id,
                    status="running",
                    data={"duplicate_reused": False},
                )
            )

            for chunk in graph.stream(initial_state, config=run_config, stream_mode="updates"):
                if not isinstance(chunk, dict):
                    continue

                if "__interrupt__" in chunk:
                    is_interrupted = True
                    workflow_status = WorkflowStatus.AWAITING_APPROVAL.value
                    _enqueue(
                        _make_event(
                            "approval_required",
                            thread_id=thread_id,
                            ticket_id=ticket_id,
                            node="human_approval_gate",
                            status="awaiting_approval",
                            data={
                                "pending_approvals": pending_approvals,
                                "consolidated_output": consolidated_output,
                            },
                        )
                    )
                    continue

                for node_name, update in chunk.items():
                    if not isinstance(update, dict):
                        continue

                    for n in update.get("completed_nodes") or []:
                        if n not in completed_nodes:
                            completed_nodes.append(n)
                    for n in update.get("failed_nodes") or []:
                        if n not in failed_nodes:
                            failed_nodes.append(n)
                    if update.get("errors"):
                        errors.extend(update["errors"])
                    if "pending_approvals" in update:
                        pending_approvals = list(update.get("pending_approvals") or [])
                    if update.get("consolidated_output") is not None:
                        consolidated_output = update["consolidated_output"]
                    if update.get("workflow_status"):
                        workflow_status = str(update["workflow_status"])

                    node_failed = node_name in (update.get("failed_nodes") or [])
                    if node_failed:
                        node_errs = [
                            e for e in (update.get("errors") or []) if e.get("node") == node_name
                        ]
                        _enqueue(
                            _make_event(
                                "node_failed",
                                thread_id=thread_id,
                                ticket_id=ticket_id,
                                node=node_name,
                                status="failed",
                                data={"error": node_errs[-1] if node_errs else None},
                            )
                        )
                    else:
                        _enqueue(
                            _make_event(
                                "node_completed",
                                thread_id=thread_id,
                                ticket_id=ticket_id,
                                node=node_name,
                                status="completed",
                                data={},
                            )
                        )
                        output_key = _AGENT_OUTPUT_KEY_MAP.get(node_name)
                        if output_key and update.get(output_key) is not None:
                            _enqueue(
                                _make_event(
                                    "agent_output",
                                    thread_id=thread_id,
                                    ticket_id=ticket_id,
                                    node=node_name,
                                    status="completed",
                                    data={"agent": node_name, "output": update[output_key]},
                                )
                            )

            # Persist final or paused state safely in a dedicated session
            with persist_session_factory() as p_db:
                row = p_db.get(WorkflowExecution, thread_id)
                if row is not None:
                    row.status = (
                        WorkflowStatus.AWAITING_APPROVAL.value
                        if is_interrupted
                        else workflow_status
                    )
                    row.completed_nodes = completed_nodes
                    row.failed_nodes = failed_nodes
                    row.pending_approvals = pending_approvals
                    row.consolidated_output = consolidated_output
                    row.error_summary = _summarize_errors(errors)
                    if not is_interrupted:
                        row.completed_at = fixed_now or datetime.now(timezone.utc)
                    p_db.commit()
                    p_db.refresh(row)
                    final_snapshot = _row_to_response(row).model_dump(mode="json")
                else:
                    final_snapshot = None

            if is_interrupted:
                _enqueue(
                    _make_event(
                        "workflow_interrupted",
                        thread_id=thread_id,
                        ticket_id=ticket_id,
                        status="awaiting_approval",
                        data={"workflow": final_snapshot},
                    )
                )
            elif workflow_status == WorkflowStatus.FAILED.value:
                _enqueue(
                    _make_event(
                        "workflow_failed",
                        thread_id=thread_id,
                        ticket_id=ticket_id,
                        status="failed",
                        data={
                            "error": _summarize_errors(errors) or "Workflow failed.",
                            "workflow": final_snapshot,
                        },
                    )
                )
            else:
                _enqueue(
                    _make_event(
                        "workflow_completed",
                        thread_id=thread_id,
                        ticket_id=ticket_id,
                        status=workflow_status,
                        data={"workflow": final_snapshot},
                    )
                )
        except Exception as exc:
            err_text = f"Unexpected workflow stream error ({type(exc).__name__})."
            with persist_session_factory() as p_db:
                row = p_db.get(WorkflowExecution, thread_id)
                if row is not None:
                    row.status = WorkflowStatus.FAILED.value
                    row.completed_nodes = completed_nodes
                    row.failed_nodes = failed_nodes
                    row.error_summary = err_text
                    row.completed_at = fixed_now or datetime.now(timezone.utc)
                    p_db.commit()
            _enqueue(
                _make_event(
                    "workflow_failed",
                    thread_id=thread_id,
                    ticket_id=ticket_id,
                    status="failed",
                    data={"error": err_text},
                )
            )
        finally:
            event_queue.put(_SENTINEL)

    worker = threading.Thread(target=_worker, name=f"wf-sse-{thread_id}", daemon=True)
    worker.start()

    try:
        while True:
            try:
                item = event_queue.get(timeout=heartbeat_seconds)
            except queue.Empty:
                yield ": keep-alive\n\n"
                continue

            if item is _SENTINEL:
                break

            yield format_sse_frame(item["event"], item)
    except GeneratorExit:
        # Client disconnected mid-stream: worker thread finishes cleanly to its checkpoint/DB commit.
        return
