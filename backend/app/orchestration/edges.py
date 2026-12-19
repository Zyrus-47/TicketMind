"""Conditional edge routing functions for the TicketMind LangGraph workflow."""

from __future__ import annotations

from app.orchestration.state import TicketWorkflowState

_NON_RECOVERABLE_LLM_ERRORS = {"LLMConfigurationError", "LLMQuotaError"}


def route_after_load_ticket(state: TicketWorkflowState) -> str:
    """Stop early and consolidate if the ticket does not exist."""
    if state.get("fatal_error") or not state.get("ticket_data"):
        return "consolidate"
    return "context_keeper"


def route_after_context_keeper(state: TicketWorkflowState) -> str | list[str]:
    """Proceed to Intent Classification unless a non-recoverable LLM error (missing key/quota) occurred."""
    if state.get("context_output"):
        return "intent_classifier"

    # If Gemini config is missing or quota is exhausted, skip remaining LLM nodes and
    # still run deterministic Routing + SLA Sentinel in parallel for partial value.
    errors = state.get("errors") or []
    latest_ctx_errors = [e for e in errors if e.get("node") == "context_keeper"]
    if latest_ctx_errors and latest_ctx_errors[-1].get("error_type") in _NON_RECOVERABLE_LLM_ERRORS:
        return ["routing_agent", "sla_sentinel"]

    # On transient context failure, still attempt intent classification (investigation will be skipped
    # because context_output is missing).
    return "intent_classifier"


def route_after_intent_classifier(state: TicketWorkflowState) -> str | list[str]:
    """Run Investigation ONLY when both Context Keeper and Intent Classification succeeded.

    Otherwise skip Investigation and fan out in parallel to deterministic Routing + SLA Sentinel.
    """
    if state.get("context_output") and state.get("intent_output"):
        return "investigation"
    return ["routing_agent", "sla_sentinel"]


def route_after_investigation(state: TicketWorkflowState) -> list[str]:
    """Fan out in parallel to deterministic Routing Agent and SLA Sentinel."""
    del state
    return ["routing_agent", "sla_sentinel"]


def route_after_consolidation(state: TicketWorkflowState) -> str:
    """Pause at human_approval_gate when operational approval is needed; otherwise finish."""
    if state.get("requires_human_approval") and not state.get("fatal_error"):
        return "human_approval_gate"
    return "__end__"


def route_after_human_approval(state: TicketWorkflowState) -> str:
    """Dispatch approved actions or record operator rejection."""
    decision = (state.get("human_decision") or {}).get("decision", "").lower()
    if decision == "approve":
        return "apply_approved_actions"
    return "record_rejection"
