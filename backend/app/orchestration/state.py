"""Typed LangGraph workflow state with parallel fan-in reducers."""

from __future__ import annotations

import operator
from typing import Annotated, Any, TypedDict


def merge_unique_list(left: list[str], right: list[str]) -> list[str]:
    """Append items while preserving order and preventing duplicates across parallel branches."""
    result = list(left or [])
    seen = set(result)
    for item in right or []:
        if item not in seen:
            seen.add(item)
            result.append(item)
    return result


def merge_dicts(left: dict[str, int], right: dict[str, int]) -> dict[str, int]:
    """Merge retry count dictionaries cleanly across parallel nodes."""
    merged = dict(left or {})
    merged.update(right or {})
    return merged


class TicketWorkflowState(TypedDict, total=False):
    """Shared typed LangGraph state propagated across all five TicketMind agents."""

    ticket_id: str
    ticket_data: dict[str, Any] | None

    # Execution options (JSON-serializable, never contains secrets)
    include_internal_context: bool
    include_supplier_messages: bool
    reuse_existing_results: bool
    manual_override: dict[str, Any] | None

    # Outputs serialized from existing Pydantic agent schemas (JSON-safe for checkpoints)
    context_output: dict[str, Any] | None
    intent_output: dict[str, Any] | None
    investigation_output: dict[str, Any] | None
    routing_output: dict[str, Any] | None
    sla_output: dict[str, Any] | None

    # Workflow execution tracking (parallel-safe reducers)
    workflow_status: str
    completed_nodes: Annotated[list[str], merge_unique_list]
    failed_nodes: Annotated[list[str], merge_unique_list]
    execution_order: Annotated[list[str], operator.add]
    errors: Annotated[list[dict[str, Any]], operator.add]
    retry_counts: Annotated[dict[str, int], merge_dicts]

    # Human-in-the-loop approval state
    requires_human_approval: bool
    pending_approvals: list[dict[str, Any]]
    human_decision: dict[str, Any] | None
    applied_actions: Annotated[list[dict[str, Any]], operator.add]

    # Consolidated structured output & fatal error marker
    consolidated_output: dict[str, Any] | None
    fatal_error: str | None
