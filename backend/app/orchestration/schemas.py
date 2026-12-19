"""Pydantic schemas for LangGraph workflow execution, approvals, and consolidated output."""

from __future__ import annotations

from datetime import datetime
import enum
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.agents.context_keeper.schemas import ContextKeeperOutput
from app.agents.intent_classifier.schemas import (
    IntentClassificationOutput,
    ManualOverrideInput,
)
from app.agents.investigation.schemas import InvestigationEvidence, InvestigationOutput
from app.agents.routing.schemas import RoutingOutput
from app.agents.sla_sentinel.schemas import EscalationRecommendation, SlaOutput


class WorkflowStatus(str, enum.Enum):
    RUNNING = "running"
    AWAITING_APPROVAL = "awaiting_approval"
    COMPLETED = "completed"
    PARTIAL_FAILURE = "partial_failure"
    FAILED = "failed"
    REJECTED = "rejected"


class ApprovalActionType(str, enum.Enum):
    APPLY_ROUTING = "apply_routing"
    APPLY_ESCALATION = "apply_escalation"
    EXTERNAL_COMMUNICATION = "external_communication"


class ApprovalItem(BaseModel):
    action_type: ApprovalActionType
    title: str
    reason: str
    target_agent_id: str | None = None
    target_agent_name: str | None = None
    recommended_queue: str | None = None
    escalation_level: str | None = None
    requires_human_approval: bool = True


class NodeErrorRecord(BaseModel):
    node: str
    error_type: str
    message: str
    retryable: bool = False
    attempts: int = 1


class AppliedActionRecord(BaseModel):
    action_type: str
    status: str
    details: dict[str, Any] = Field(default_factory=dict)


class VerifiedFactsSection(BaseModel):
    """Explicitly separates deterministic PostgreSQL facts from AI summaries/hypotheses."""

    ticket_id: str
    booking_id: str | None = None
    ticket_status: str | None = None
    ticket_priority: str | None = None
    current_owner_id: str | None = None
    verified_evidence: list[InvestigationEvidence] = Field(default_factory=list)
    unresolved_discrepancies: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)


class ConsolidatedWorkflowOutput(BaseModel):
    """Unified output combining all five TicketMind agents with verified facts separated."""

    ticket_summary: dict[str, Any] | None = None
    customer_and_booking_context: ContextKeeperOutput | None = None
    intent_classification: IntentClassificationOutput | None = None
    investigation: InvestigationOutput | None = None
    verified_facts: VerifiedFactsSection
    routing: RoutingOutput | None = None
    sla: SlaOutput | None = None
    escalation_recommendation: EscalationRecommendation | None = None
    required_human_approvals: list[ApprovalItem] = Field(default_factory=list)
    applied_actions: list[AppliedActionRecord] = Field(default_factory=list)
    completed_nodes: list[str] = Field(default_factory=list)
    failed_nodes: list[str] = Field(default_factory=list)
    errors: list[NodeErrorRecord] = Field(default_factory=list)
    retry_counts: dict[str, int] = Field(default_factory=dict)
    workflow_status: WorkflowStatus


class RunWorkflowRequest(BaseModel):
    idempotency_key: str | None = Field(
        default=None,
        min_length=1,
        max_length=128,
        description="Optional client-provided key to safely deduplicate repeated run requests.",
    )
    force_new: bool = Field(
        default=False,
        description="If true, starts a new thread even if another active workflow exists for the ticket.",
    )
    include_internal_context: bool = True
    include_supplier_messages: bool = True
    reuse_existing_results: bool = Field(
        default=False,
        description="If true, reuses already persisted agent outputs when available instead of re-invoking LLMs.",
    )
    manual_override: ManualOverrideInput | None = None


class ResumeWorkflowRequest(BaseModel):
    decision: Literal["approve", "reject"]
    operator_name: str = Field(..., min_length=1, max_length=120)
    reason: str = Field(..., min_length=1, max_length=500)
    apply_routing: bool = Field(
        default=True,
        description="When decision='approve', apply routing assignment via existing apply_routing_decision service.",
    )
    apply_escalation: bool = Field(
        default=False,
        description="When decision='approve', apply escalation via existing apply_escalation service.",
    )
    override_agent_id: str | None = Field(
        default=None,
        description="Optional human override agent ID when approving routing.",
    )
    escalation_target_user_id: str | None = Field(
        default=None,
        description="Optional explicit Escalation Manager or Lead user ID when approving escalation.",
    )


class WorkflowStatusResponse(BaseModel):
    thread_id: str
    ticket_id: str
    status: WorkflowStatus
    duplicate_reused: bool = False
    completed_nodes: list[str] = Field(default_factory=list)
    failed_nodes: list[str] = Field(default_factory=list)
    pending_approvals: list[ApprovalItem] = Field(default_factory=list)
    approval_decisions: list[dict[str, Any]] = Field(default_factory=list)
    consolidated_output: ConsolidatedWorkflowOutput | None = None
    error_summary: str | None = None
    created_at: datetime
    updated_at: datetime
    completed_at: datetime | None = None
