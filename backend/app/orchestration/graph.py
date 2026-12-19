"""LangGraph StateGraph construction for TicketMind multi-agent orchestration."""

from __future__ import annotations

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.graph import END, START, StateGraph

from app.orchestration.edges import (
    route_after_consolidation,
    route_after_context_keeper,
    route_after_human_approval,
    route_after_intent_classifier,
    route_after_investigation,
    route_after_load_ticket,
)
from app.orchestration.nodes import (
    apply_approved_actions_node,
    consolidate_node,
    context_keeper_node,
    human_approval_gate_node,
    intent_classifier_node,
    investigation_node,
    load_ticket_node,
    record_rejection_node,
    routing_agent_node,
    sla_sentinel_node,
)
from app.orchestration.state import TicketWorkflowState


def build_ticket_workflow_graph(checkpointer: BaseCheckpointSaver | None = None):
    """Build and compile the coordinated 5-agent TicketMind LangGraph StateGraph."""
    builder = StateGraph(TicketWorkflowState)

    # Register nodes
    builder.add_node("load_ticket", load_ticket_node)
    builder.add_node("context_keeper", context_keeper_node)
    builder.add_node("intent_classifier", intent_classifier_node)
    builder.add_node("investigation", investigation_node)
    builder.add_node("routing_agent", routing_agent_node)
    builder.add_node("sla_sentinel", sla_sentinel_node)
    builder.add_node("consolidate", consolidate_node)
    builder.add_node("human_approval_gate", human_approval_gate_node)
    builder.add_node("apply_approved_actions", apply_approved_actions_node)
    builder.add_node("record_rejection", record_rejection_node)

    # Entry edge
    builder.add_edge(START, "load_ticket")

    # Conditional transitions
    builder.add_conditional_edges(
        "load_ticket",
        route_after_load_ticket,
        {
            "context_keeper": "context_keeper",
            "consolidate": "consolidate",
        },
    )

    builder.add_conditional_edges(
        "context_keeper",
        route_after_context_keeper,
        ["intent_classifier", "routing_agent", "sla_sentinel"],
    )

    builder.add_conditional_edges(
        "intent_classifier",
        route_after_intent_classifier,
        ["investigation", "routing_agent", "sla_sentinel"],
    )

    # Parallel fan-out from investigation to Routing Agent & SLA Sentinel
    builder.add_conditional_edges(
        "investigation",
        route_after_investigation,
        ["routing_agent", "sla_sentinel"],
    )

    # Parallel fan-in: LangGraph synchronizes both branches into consolidate
    builder.add_edge("routing_agent", "consolidate")
    builder.add_edge("sla_sentinel", "consolidate")

    # Human-in-the-loop approval gate
    builder.add_conditional_edges(
        "consolidate",
        route_after_consolidation,
        {
            "human_approval_gate": "human_approval_gate",
            "__end__": END,
        },
    )

    builder.add_conditional_edges(
        "human_approval_gate",
        route_after_human_approval,
        {
            "apply_approved_actions": "apply_approved_actions",
            "record_rejection": "record_rejection",
        },
    )

    builder.add_edge("apply_approved_actions", END)
    builder.add_edge("record_rejection", END)

    return builder.compile(checkpointer=checkpointer)
