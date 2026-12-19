"""LangGraph workflow nodes wrapping existing TicketMind agent services."""

from __future__ import annotations

from contextlib import contextmanager
from datetime import datetime, timezone
import threading
import time
from typing import Any, Callable, TypeVar

from langchain_core.runnables import RunnableConfig
from langgraph.types import interrupt
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, joinedload

from app.agents.context_keeper.schemas import ContextKeeperOutput
from app.agents.intent_classifier.schemas import (
    IntentClassificationOutput,
    ManualOverrideInput,
)
from app.agents.investigation.schemas import FindingStatus, InvestigationOutput
from app.agents.llm.client import (
    AgentLLMError,
    LLMConfigurationError,
    LLMQuotaError,
    LLMUnavailableError,
)
from app.agents.routing.schemas import ApplyRoutingRequest, RoutingOutput
from app.agents.shared.utils import dedupe_preserve_order, format_iso_utc
from app.agents.sla_sentinel.schemas import ApplyEscalationRequest, SlaOutput
from app.models import Ticket, TimelineEvent
from app.orchestration.schemas import (
    AppliedActionRecord,
    ApprovalActionType,
    ApprovalItem,
    ConsolidatedWorkflowOutput,
    NodeErrorRecord,
    VerifiedFactsSection,
    WorkflowStatus,
)
from app.orchestration.state import TicketWorkflowState
from app.services import agent_service

T = TypeVar("T")

DEFAULT_MAX_RETRIES = 2
DEFAULT_BACKOFF_BASE_SECONDS = 0.2


@contextmanager
def _node_db_session(config: RunnableConfig):
    """Obtain a thread-safe SQLAlchemy session for the current LangGraph node."""
    configurable = config.get("configurable", {})
    session_factory = configurable.get("session_factory")
    if session_factory is not None:
        session: Session = session_factory()
        try:
            yield session
        finally:
            session.close()
        return

    shared_db: Session | None = configurable.get("db")
    if shared_db is None:
        raise RuntimeError("No SQLAlchemy session or session_factory provided in graph config.")

    lock: threading.Lock | None = configurable.get("db_lock")
    if lock is not None:
        with lock:
            yield shared_db
    else:
        yield shared_db


def _is_retryable_error(exc: Exception) -> bool:
    """Retry ONLY transient provider availability errors; never retry config, quota, or validation errors."""
    if isinstance(exc, (LLMConfigurationError, LLMQuotaError, ValidationError, ValueError)):
        return False
    return isinstance(exc, LLMUnavailableError)


def _emit_event(
    config: RunnableConfig,
    event_type: str,
    *,
    ticket_id: str,
    node: str | None = None,
    status: str | None = None,
    data: dict[str, Any] | None = None,
) -> None:
    """Push a real-time structured event to an optional SSE event_sink in configurable."""
    sink = config.get("configurable", {}).get("event_sink")
    if sink is None:
        return
    thread_id = str(config.get("configurable", {}).get("thread_id", ""))
    sink(
        {
            "event": event_type,
            "thread_id": thread_id,
            "ticket_id": ticket_id,
            "node": node,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "status": status,
            "data": data or {},
        }
    )


def _run_with_bounded_retry(
    fn: Callable[[], T],
    *,
    config: RunnableConfig,
    node_name: str,
    ticket_id: str,
) -> tuple[T, int]:
    """Execute fn with bounded retries and exponential backoff for transient errors only.

    Returns (result, retries_performed).
    """
    configurable = config.get("configurable", {})
    max_retries = int(configurable.get("max_retries", DEFAULT_MAX_RETRIES))
    backoff_base = float(configurable.get("retry_backoff_seconds", DEFAULT_BACKOFF_BASE_SECONDS))

    attempt = 0
    while True:
        try:
            return fn(), attempt
        except Exception as exc:
            if not _is_retryable_error(exc) or attempt >= max_retries:
                # Attach attempt count for accurate error reporting
                setattr(exc, "_workflow_attempts", attempt + 1)
                raise
            attempt += 1
            sleep_sec = backoff_base * (2 ** (attempt - 1))
            _emit_event(
                config,
                "retry_started",
                ticket_id=ticket_id,
                node=node_name,
                status="retrying",
                data={
                    "attempt": attempt + 1,
                    "max_attempts": max_retries + 1,
                    "backoff_seconds": sleep_sec,
                    "error_type": type(exc).__name__,
                    "message": str(exc),
                },
            )
            if sleep_sec > 0:
                time.sleep(sleep_sec)


def _error_record(node: str, exc: Exception) -> dict[str, Any]:
    attempts = int(getattr(exc, "_workflow_attempts", 1))
    return NodeErrorRecord(
        node=node,
        error_type=type(exc).__name__,
        message=str(exc),
        retryable=_is_retryable_error(exc),
        attempts=attempts,
    ).model_dump(mode="json")


def load_ticket_node(
    state: TicketWorkflowState,
    config: RunnableConfig,
) -> dict[str, Any]:
    """Step 1: Load and validate the ticket from PostgreSQL."""
    ticket_id = state["ticket_id"]
    _emit_event(config, "node_started", ticket_id=ticket_id, node="load_ticket", status="running")
    with _node_db_session(config) as db:
        ticket = db.scalars(
            select(Ticket)
            .where(Ticket.id == ticket_id)
            .options(
                joinedload(Ticket.agency),
                joinedload(Ticket.customer),
                joinedload(Ticket.booking),
            )
        ).unique().one_or_none()

        if ticket is None:
            msg = f"Ticket '{ticket_id}' not found."
            return {
                "ticket_data": None,
                "fatal_error": msg,
                "workflow_status": WorkflowStatus.FAILED.value,
                "failed_nodes": ["load_ticket"],
                "execution_order": ["load_ticket"],
                "errors": [
                    NodeErrorRecord(
                        node="load_ticket",
                        error_type="TicketNotFoundError",
                        message=msg,
                        retryable=False,
                        attempts=1,
                    ).model_dump(mode="json")
                ],
            }

        ticket_data = {
            "id": ticket.id,
            "title": ticket.title,
            "description": ticket.description,
            "status": ticket.status,
            "priority": ticket.priority,
            "intent": ticket.intent,
            "region": ticket.region,
            "agency_id": ticket.agency_id,
            "agency_name": ticket.agency.name if ticket.agency else None,
            "customer_id": ticket.customer_id,
            "customer_name": ticket.customer.full_name if ticket.customer else None,
            "booking_id": ticket.booking_id,
            "booking_status": ticket.booking.status if ticket.booking else None,
            "owner_id": ticket.owner_id,
            "created_at": format_iso_utc(ticket.created_at),
        }

    return {
        "ticket_data": ticket_data,
        "fatal_error": None,
        "workflow_status": WorkflowStatus.RUNNING.value,
        "completed_nodes": ["load_ticket"],
        "execution_order": ["load_ticket"],
    }


def context_keeper_node(
    state: TicketWorkflowState,
    config: RunnableConfig,
) -> dict[str, Any]:
    """Step 2: Run Agent 1 (Context Keeper) via existing agent_service."""
    ticket_id = state["ticket_id"]
    include_internal = bool(state.get("include_internal_context", True))
    reuse_existing = bool(state.get("reuse_existing_results", False))
    configurable = config.get("configurable", {})
    _emit_event(config, "node_started", ticket_id=ticket_id, node="context_keeper", status="running")

    try:
        def _exec():
            with _node_db_session(config) as db:
                if reuse_existing:
                    stored = agent_service.get_stored_agent_results(db, ticket_id)
                    if (
                        stored.context_keeper
                        and stored.context_keeper.metadata.status == "completed"
                        and stored.context_keeper.output
                    ):
                        return ContextKeeperOutput.model_validate(stored.context_keeper.output)
                return agent_service.execute_context_keeper(
                    db,
                    ticket_id,
                    include_internal=include_internal,
                    llm=configurable.get("context_llm"),
                    api_key_override=configurable.get("api_key_override"),
                )

        output, retries = _run_with_bounded_retry(
            _exec, config=config, node_name="context_keeper", ticket_id=ticket_id
        )
        return {
            "context_output": output.model_dump(mode="json"),
            "completed_nodes": ["context_keeper"],
            "execution_order": ["context_keeper"],
            "retry_counts": {"context_keeper": retries},
        }
    except (AgentLLMError, SQLAlchemyError, ValidationError, ValueError) as exc:
        attempts = int(getattr(exc, "_workflow_attempts", 1))
        return {
            "context_output": None,
            "failed_nodes": ["context_keeper"],
            "execution_order": ["context_keeper"],
            "errors": [_error_record("context_keeper", exc)],
            "retry_counts": {"context_keeper": max(0, attempts - 1)},
        }


def intent_classifier_node(
    state: TicketWorkflowState,
    config: RunnableConfig,
) -> dict[str, Any]:
    """Step 3: Run Agent 2 (Intent Classification) via existing agent_service."""
    ticket_id = state["ticket_id"]
    reuse_existing = bool(state.get("reuse_existing_results", False))
    manual_override_raw = state.get("manual_override")
    manual_override = (
        ManualOverrideInput.model_validate(manual_override_raw)
        if manual_override_raw
        else None
    )
    configurable = config.get("configurable", {})
    _emit_event(config, "node_started", ticket_id=ticket_id, node="intent_classifier", status="running")

    try:
        def _exec():
            with _node_db_session(config) as db:
                if reuse_existing and manual_override is None:
                    stored = agent_service.get_stored_agent_results(db, ticket_id)
                    if (
                        stored.intent_classifier
                        and stored.intent_classifier.metadata.status == "completed"
                        and stored.intent_classifier.output
                    ):
                        return IntentClassificationOutput.model_validate(
                            stored.intent_classifier.output
                        )
                return agent_service.execute_intent_classifier(
                    db,
                    ticket_id,
                    manual_override=manual_override,
                    llm=configurable.get("intent_llm"),
                    api_key_override=configurable.get("api_key_override"),
                )

        output, retries = _run_with_bounded_retry(
            _exec, config=config, node_name="intent_classifier", ticket_id=ticket_id
        )
        return {
            "intent_output": output.model_dump(mode="json"),
            "completed_nodes": ["intent_classifier"],
            "execution_order": ["intent_classifier"],
            "retry_counts": {"intent_classifier": retries},
        }
    except (AgentLLMError, SQLAlchemyError, ValidationError, ValueError) as exc:
        attempts = int(getattr(exc, "_workflow_attempts", 1))
        return {
            "intent_output": None,
            "failed_nodes": ["intent_classifier"],
            "execution_order": ["intent_classifier"],
            "errors": [_error_record("intent_classifier", exc)],
            "retry_counts": {"intent_classifier": max(0, attempts - 1)},
        }


def investigation_node(
    state: TicketWorkflowState,
    config: RunnableConfig,
) -> dict[str, Any]:
    """Step 4: Run Agent 3 (Investigation) only when upstream Context and Intent outputs exist."""
    ticket_id = state["ticket_id"]
    if not state.get("context_output") or not state.get("intent_output"):
        missing = [
            name
            for name, key in (
                ("context_keeper", "context_output"),
                ("intent_classifier", "intent_output"),
            )
            if not state.get(key)
        ]
        msg = f"Investigation skipped due to missing prerequisite output(s): {', '.join(missing)}."
        return {
            "investigation_output": None,
            "failed_nodes": ["investigation"],
            "execution_order": ["investigation"],
            "errors": [
                NodeErrorRecord(
                    node="investigation",
                    error_type="MissingPrerequisitesError",
                    message=msg,
                    retryable=False,
                    attempts=0,
                ).model_dump(mode="json")
            ],
        }

    include_supplier = bool(state.get("include_supplier_messages", True))
    reuse_existing = bool(state.get("reuse_existing_results", False))
    configurable = config.get("configurable", {})
    _emit_event(config, "node_started", ticket_id=ticket_id, node="investigation", status="running")

    try:
        def _exec():
            with _node_db_session(config) as db:
                if reuse_existing:
                    stored = agent_service.get_stored_agent_results(db, ticket_id)
                    if (
                        stored.investigation
                        and stored.investigation.metadata.status == "completed"
                        and stored.investigation.output
                    ):
                        return InvestigationOutput.model_validate(stored.investigation.output)
                return agent_service.execute_investigation(
                    db,
                    ticket_id,
                    run_missing_prerequisites=False,
                    include_supplier_messages=include_supplier,
                    llm=configurable.get("investigation_llm"),
                    api_key_override=configurable.get("api_key_override"),
                )

        output, retries = _run_with_bounded_retry(
            _exec, config=config, node_name="investigation", ticket_id=ticket_id
        )
        return {
            "investigation_output": output.model_dump(mode="json"),
            "completed_nodes": ["investigation"],
            "execution_order": ["investigation"],
            "retry_counts": {"investigation": retries},
        }
    except (
        AgentLLMError,
        agent_service.MissingPrerequisitesError,
        SQLAlchemyError,
        ValidationError,
        ValueError,
    ) as exc:
        attempts = int(getattr(exc, "_workflow_attempts", 1))
        return {
            "investigation_output": None,
            "failed_nodes": ["investigation"],
            "execution_order": ["investigation"],
            "errors": [_error_record("investigation", exc)],
            "retry_counts": {"investigation": max(0, attempts - 1)},
        }


def routing_agent_node(
    state: TicketWorkflowState,
    config: RunnableConfig,
) -> dict[str, Any]:
    """Step 5a (Parallel): Run Agent 4 (Deterministic Routing Agent — zero LLM calls)."""
    ticket_id = state["ticket_id"]
    _emit_event(config, "node_started", ticket_id=ticket_id, node="routing_agent", status="running")
    try:
        with _node_db_session(config) as db:
            output = agent_service.execute_routing_agent(db, ticket_id)
        return {
            "routing_output": output.model_dump(mode="json"),
            "completed_nodes": ["routing_agent"],
            "execution_order": ["routing_agent"],
        }
    except (SQLAlchemyError, ValidationError, ValueError) as exc:
        return {
            "routing_output": None,
            "failed_nodes": ["routing_agent"],
            "execution_order": ["routing_agent"],
            "errors": [_error_record("routing_agent", exc)],
        }


def sla_sentinel_node(
    state: TicketWorkflowState,
    config: RunnableConfig,
) -> dict[str, Any]:
    """Step 5b (Parallel): Run Agent 5 (Deterministic SLA Sentinel — zero LLM calls)."""
    ticket_id = state["ticket_id"]
    configurable = config.get("configurable", {})
    fixed_now = configurable.get("fixed_now")
    _emit_event(config, "node_started", ticket_id=ticket_id, node="sla_sentinel", status="running")
    try:
        with _node_db_session(config) as db:
            output = agent_service.execute_sla_sentinel(db, ticket_id, now=fixed_now)
        return {
            "sla_output": output.model_dump(mode="json"),
            "completed_nodes": ["sla_sentinel"],
            "execution_order": ["sla_sentinel"],
        }
    except (SQLAlchemyError, ValidationError, ValueError) as exc:
        return {
            "sla_output": None,
            "failed_nodes": ["sla_sentinel"],
            "execution_order": ["sla_sentinel"],
            "errors": [_error_record("sla_sentinel", exc)],
        }


def _build_consolidated_payload(
    state: TicketWorkflowState,
    *,
    pending_approvals: list[ApprovalItem],
    applied_actions: list[AppliedActionRecord],
    workflow_status: WorkflowStatus,
    completed_nodes: list[str],
    failed_nodes: list[str],
) -> ConsolidatedWorkflowOutput:
    ticket_data = state.get("ticket_data")
    ctx = (
        ContextKeeperOutput.model_validate(state["context_output"])
        if state.get("context_output")
        else None
    )
    intent = (
        IntentClassificationOutput.model_validate(state["intent_output"])
        if state.get("intent_output")
        else None
    )
    inv = (
        InvestigationOutput.model_validate(state["investigation_output"])
        if state.get("investigation_output")
        else None
    )
    routing = (
        RoutingOutput.model_validate(state["routing_output"])
        if state.get("routing_output")
        else None
    )
    sla = SlaOutput.model_validate(state["sla_output"]) if state.get("sla_output") else None

    discrepancies: list[str] = []
    if inv is not None:
        discrepancies = [
            f.finding for f in inv.findings if f.status == FindingStatus.DISCREPANCY
        ]

    missing_info: list[str] = []
    if ctx:
        missing_info.extend(ctx.missing_information)
    if inv:
        missing_info.extend(inv.missing_information)
    if sla:
        missing_info.extend(sla.missing_information)

    verified_facts = VerifiedFactsSection(
        ticket_id=state["ticket_id"],
        booking_id=ticket_data.get("booking_id") if ticket_data else None,
        ticket_status=ticket_data.get("status") if ticket_data else None,
        ticket_priority=ticket_data.get("priority") if ticket_data else None,
        current_owner_id=ticket_data.get("owner_id") if ticket_data else None,
        verified_evidence=list(inv.evidence) if inv else [],
        unresolved_discrepancies=dedupe_preserve_order(discrepancies),
        missing_information=dedupe_preserve_order(missing_info),
    )

    errors = [NodeErrorRecord.model_validate(e) for e in (state.get("errors") or [])]

    return ConsolidatedWorkflowOutput(
        ticket_summary=ticket_data,
        customer_and_booking_context=ctx,
        intent_classification=intent,
        investigation=inv,
        verified_facts=verified_facts,
        routing=routing,
        sla=sla,
        escalation_recommendation=sla.escalation if sla else None,
        required_human_approvals=pending_approvals,
        applied_actions=applied_actions,
        completed_nodes=completed_nodes,
        failed_nodes=failed_nodes,
        errors=errors,
        retry_counts=dict(state.get("retry_counts") or {}),
        workflow_status=workflow_status,
    )


def consolidate_node(
    state: TicketWorkflowState,
    config: RunnableConfig,
) -> dict[str, Any]:
    """Step 6: Consolidate all five agent outputs and determine required human approvals."""
    _emit_event(
        config, "node_started", ticket_id=state["ticket_id"], node="consolidate", status="running"
    )
    completed = list(state.get("completed_nodes") or [])
    if "consolidate" not in completed:
        completed.append("consolidate")
    failed = list(state.get("failed_nodes") or [])
    ticket_data = state.get("ticket_data")

    # Fatal ticket-load failure
    if state.get("fatal_error") or ticket_data is None:
        consolidated = _build_consolidated_payload(
            state,
            pending_approvals=[],
            applied_actions=[],
            workflow_status=WorkflowStatus.FAILED,
            completed_nodes=completed,
            failed_nodes=failed,
        )
        return {
            "workflow_status": WorkflowStatus.FAILED.value,
            "requires_human_approval": False,
            "pending_approvals": [],
            "consolidated_output": consolidated.model_dump(mode="json"),
            "completed_nodes": ["consolidate"],
            "execution_order": ["consolidate"],
        }

    # Determine operational actions requiring explicit human approval
    approvals: list[ApprovalItem] = []

    routing_raw = state.get("routing_output")
    if routing_raw:
        routing = RoutingOutput.model_validate(routing_raw)
        current_owner = ticket_data.get("owner_id")
        if routing.recommended_agent_id and routing.recommended_agent_id != current_owner:
            approvals.append(
                ApprovalItem(
                    action_type=ApprovalActionType.APPLY_ROUTING,
                    title=f"Transfer ticket ownership to {routing.recommended_agent_name}",
                    reason=routing.reasoning,
                    target_agent_id=routing.recommended_agent_id,
                    target_agent_name=routing.recommended_agent_name,
                    recommended_queue=routing.recommended_queue,
                )
            )
        elif routing.recommended_agent_id is None and routing.requires_human_review:
            approvals.append(
                ApprovalItem(
                    action_type=ApprovalActionType.APPLY_ROUTING,
                    title=f"Manual triage needed ({routing.recommended_queue})",
                    reason=routing.reasoning,
                    recommended_queue=routing.recommended_queue,
                )
            )

    sla_raw = state.get("sla_output")
    if sla_raw:
        sla = SlaOutput.model_validate(sla_raw)
        if sla.escalation_recommended and ticket_data.get("status") != "Escalated":
            approvals.append(
                ApprovalItem(
                    action_type=ApprovalActionType.APPLY_ESCALATION,
                    title=f"Escalate ticket ({sla.escalation.escalation_level.value})",
                    reason="; ".join(sla.escalation.reasons) or sla.reason,
                    recommended_queue=sla.escalation.recommended_queue,
                    escalation_level=sla.escalation.escalation_level.value,
                )
            )

    inv_raw = state.get("investigation_output")
    if inv_raw:
        inv = InvestigationOutput.model_validate(inv_raw)
        outreach_steps = [
            step
            for step in inv.recommended_next_steps
            if any(
                kw in step.lower()
                for kw in ("supplier", "contact", "follow up", "email", "request", "notify", "treasury")
            )
        ]
        if outreach_steps:
            approvals.append(
                ApprovalItem(
                    action_type=ApprovalActionType.EXTERNAL_COMMUNICATION,
                    title="Approve external/supplier follow-up communication",
                    reason=outreach_steps[0],
                )
            )

    agent_nodes_completed = [
        n
        for n in completed
        if n in {"context_keeper", "intent_classifier", "investigation", "routing_agent", "sla_sentinel"}
    ]
    requires_approval = len(approvals) > 0 and len(agent_nodes_completed) > 0

    if not agent_nodes_completed:
        wf_status = WorkflowStatus.FAILED
    elif requires_approval:
        wf_status = WorkflowStatus.AWAITING_APPROVAL
    elif failed:
        wf_status = WorkflowStatus.PARTIAL_FAILURE
    else:
        wf_status = WorkflowStatus.COMPLETED

    consolidated = _build_consolidated_payload(
        state,
        pending_approvals=approvals,
        applied_actions=[],
        workflow_status=wf_status,
        completed_nodes=completed,
        failed_nodes=failed,
    )
    return {
        "workflow_status": wf_status.value,
        "requires_human_approval": requires_approval,
        "pending_approvals": [a.model_dump(mode="json") for a in approvals],
        "consolidated_output": consolidated.model_dump(mode="json"),
        "completed_nodes": ["consolidate"],
        "execution_order": ["consolidate"],
    }


def human_approval_gate_node(
    state: TicketWorkflowState,
    config: RunnableConfig,
) -> dict[str, Any]:
    """Pause workflow via LangGraph interrupt() until a human operator approves or rejects."""
    del config
    approval_payload = {
        "ticket_id": state["ticket_id"],
        "message": "Human approval is required before changing ownership, escalating, or sending external outreach.",
        "pending_approvals": state.get("pending_approvals") or [],
    }
    decision = interrupt(approval_payload)
    return {
        "human_decision": dict(decision) if isinstance(decision, dict) else {"decision": str(decision)},
        "completed_nodes": ["human_approval_gate"],
        "execution_order": ["human_approval_gate"],
    }


def apply_approved_actions_node(
    state: TicketWorkflowState,
    config: RunnableConfig,
) -> dict[str, Any]:
    """Invoke existing /apply service methods after explicit human approval (no duplicated logic)."""
    ticket_id = state["ticket_id"]
    decision = state.get("human_decision") or {}
    operator_name = str(decision.get("operator_name") or "Operator")
    reason = str(decision.get("reason") or "Approved via LangGraph workflow.")
    should_route = bool(decision.get("apply_routing", True))
    should_escalate = bool(decision.get("apply_escalation", False))
    override_agent_id = decision.get("override_agent_id")
    escalation_target_user_id = decision.get("escalation_target_user_id")
    fixed_now = config.get("configurable", {}).get("fixed_now")

    applied_records: list[AppliedActionRecord] = []
    node_errors: list[dict[str, Any]] = []
    failed_nodes_update: list[str] = []

    routing_raw = state.get("routing_output")
    sla_raw = state.get("sla_output")

    with _node_db_session(config) as db:
        # 1. Apply routing via existing agent_service.apply_routing_decision
        has_routing_target = bool(
            override_agent_id
            or (routing_raw and routing_raw.get("recommended_agent_id"))
        )
        if should_route and has_routing_target:
            try:
                res = agent_service.apply_routing_decision(
                    db,
                    ticket_id,
                    request=ApplyRoutingRequest(
                        assigned_agent_id=override_agent_id,
                        is_override=bool(override_agent_id),
                        operator_name=operator_name,
                        reason=reason,
                    ),
                    now=fixed_now,
                )
                applied_records.append(
                    AppliedActionRecord(
                        action_type="apply_routing",
                        status="applied",
                        details=res.model_dump(mode="json"),
                    )
                )
            except (
                agent_service.AgentActionValidationError,
                agent_service.MissingPrerequisitesError,
                SQLAlchemyError,
            ) as exc:
                node_errors.append(_error_record("apply_approved_actions", exc))
                failed_nodes_update.append("apply_approved_actions")

        # 2. Apply escalation via existing agent_service.apply_escalation
        if should_escalate and (sla_raw or escalation_target_user_id):
            try:
                esc = agent_service.apply_escalation(
                    db,
                    ticket_id,
                    request=ApplyEscalationRequest(
                        target_user_id=escalation_target_user_id,
                        operator_name=operator_name,
                        reason=reason,
                        approved=True,
                    ),
                    now=fixed_now,
                )
                applied_records.append(
                    AppliedActionRecord(
                        action_type="apply_escalation",
                        status="applied",
                        details=esc.model_dump(mode="json"),
                    )
                )
            except (
                agent_service.AgentActionValidationError,
                SQLAlchemyError,
            ) as exc:
                node_errors.append(_error_record("apply_approved_actions", exc))
                failed_nodes_update.append("apply_approved_actions")

        # Refresh ticket snapshot for updated consolidated facts
        refreshed_ticket = db.get(Ticket, ticket_id)
        updated_ticket_data = dict(state.get("ticket_data") or {})
        if refreshed_ticket is not None:
            updated_ticket_data["status"] = refreshed_ticket.status
            updated_ticket_data["owner_id"] = refreshed_ticket.owner_id

    all_failed = list(state.get("failed_nodes") or []) + failed_nodes_update
    all_completed = list(state.get("completed_nodes") or [])
    if not failed_nodes_update and "apply_approved_actions" not in all_completed:
        all_completed.append("apply_approved_actions")

    final_status = (
        WorkflowStatus.PARTIAL_FAILURE if all_failed else WorkflowStatus.COMPLETED
    )

    updated_state = dict(state)
    updated_state["ticket_data"] = updated_ticket_data
    updated_state["errors"] = list(state.get("errors") or []) + node_errors

    consolidated = _build_consolidated_payload(
        updated_state,  # type: ignore[arg-type]
        pending_approvals=[],
        applied_actions=applied_records,
        workflow_status=final_status,
        completed_nodes=all_completed,
        failed_nodes=all_failed,
    )
    return {
        "ticket_data": updated_ticket_data,
        "workflow_status": final_status.value,
        "requires_human_approval": False,
        "pending_approvals": [],
        "applied_actions": [r.model_dump(mode="json") for r in applied_records],
        "consolidated_output": consolidated.model_dump(mode="json"),
        "completed_nodes": [] if failed_nodes_update else ["apply_approved_actions"],
        "failed_nodes": failed_nodes_update,
        "execution_order": ["apply_approved_actions"],
        "errors": node_errors,
    }


def record_rejection_node(
    state: TicketWorkflowState,
    config: RunnableConfig,
) -> dict[str, Any]:
    """Record operator rejection in timeline_events without changing ownership or escalating."""
    ticket_id = state["ticket_id"]
    decision = state.get("human_decision") or {}
    operator_name = str(decision.get("operator_name") or "Operator")
    reason = str(decision.get("reason") or "Workflow recommendations rejected by operator.")
    fixed_now = config.get("configurable", {}).get("fixed_now") or datetime.now(timezone.utc)

    with _node_db_session(config) as db:
        ev = TimelineEvent(
            ticket_id=ticket_id,
            actor_name=operator_name,
            event_type="workflow_rejected",
            summary=f"Workflow recommendations rejected by {operator_name}: {reason}",
            details={"decision": "reject", "reason": reason},
            created_at=fixed_now,
        )
        db.add(ev)
        db.commit()
        ev_id = ev.id

    rejected_record = AppliedActionRecord(
        action_type="human_rejection",
        status="rejected",
        details={"operator_name": operator_name, "reason": reason, "timeline_event_id": ev_id},
    )
    all_completed = list(state.get("completed_nodes") or [])
    if "record_rejection" not in all_completed:
        all_completed.append("record_rejection")

    consolidated = _build_consolidated_payload(
        state,
        pending_approvals=[],
        applied_actions=[rejected_record],
        workflow_status=WorkflowStatus.REJECTED,
        completed_nodes=all_completed,
        failed_nodes=list(state.get("failed_nodes") or []),
    )
    return {
        "workflow_status": WorkflowStatus.REJECTED.value,
        "requires_human_approval": False,
        "pending_approvals": [],
        "applied_actions": [rejected_record.model_dump(mode="json")],
        "consolidated_output": consolidated.model_dump(mode="json"),
        "completed_nodes": ["record_rejection"],
        "execution_order": ["record_rejection"],
    }
