"""Pydantic schemas for SLA Sentinel, escalation recommendations, and active monitoring."""

from __future__ import annotations

from datetime import datetime
import enum

from pydantic import BaseModel, Field


class SlaStatus(str, enum.Enum):
    ON_TRACK = "on_track"
    AT_RISK = "at_risk"
    BREACHED = "breached"


class DeadlineSource(str, enum.Enum):
    BASE_SLA = "base_sla"
    CHECK_IN = "check_in"
    LCD = "LCD"


class EscalationLevel(str, enum.Enum):
    NONE = "none"
    TIER_1_LEAD = "tier_1_lead"
    TIER_2_EM = "tier_2_em"
    EXECUTIVE_BRIDGE = "executive_bridge"


class EscalationRecommendation(BaseModel):
    recommended: bool
    escalation_level: EscalationLevel
    recommended_queue: str
    reasons: list[str] = Field(default_factory=list)
    suggested_next_action: str
    requires_human_approval: bool = True


class SlaOutput(BaseModel):
    ticket_id: str
    sla_status: SlaStatus
    base_deadline: datetime
    travel_deadline: datetime | None = None
    final_deadline: datetime
    hours_remaining: float
    deadline_source: DeadlineSource
    elapsed_percentage: float = Field(..., ge=0.0, le=100.0)
    escalation_recommended: bool
    reason: str
    escalation: EscalationRecommendation
    missing_information: list[str] = Field(default_factory=list)
    requires_human_review: bool = False


class ApplyEscalationRequest(BaseModel):
    target_user_id: str | None = Field(
        default=None,
        description=(
            "Optional explicit Escalation Manager or Ops Lead user ID. "
            "If omitted, selects the best available Escalation Manager for the region."
        ),
    )
    escalation_level: EscalationLevel | None = None
    operator_name: str = Field(..., min_length=1, max_length=120)
    reason: str = Field(..., min_length=1, max_length=500)
    approved: bool = Field(
        default=True,
        description="Explicit human approval confirmation; must be true to apply escalation.",
    )


class ApplyEscalationResponse(BaseModel):
    ticket_id: str
    previous_status: str
    new_status: str
    previous_owner_id: str | None = None
    escalated_to_user_id: str
    escalated_to_user_name: str
    escalation_level: EscalationLevel
    recommended_queue: str
    routing_decision_id: int
    timeline_event_id: int
    preserved_supplier_recipients: int = 0


class ActiveSlaTicketItem(BaseModel):
    ticket_id: str
    title: str
    status: str
    priority: str
    region: str
    booking_id: str | None = None
    owner_id: str | None = None
    sla_deadline: datetime | None = None
    sla_evaluated: bool
    sla_result: SlaOutput | None = None


class ActiveSlaListResponse(BaseModel):
    total_active: int
    evaluated_count: int
    breached_count: int
    at_risk_count: int
    on_track_count: int
    items: list[ActiveSlaTicketItem] = Field(default_factory=list)
