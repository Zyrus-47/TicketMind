"""Pydantic schemas for Routing Agent recommendations and explicit apply actions."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field


class RoutingRequest(BaseModel):
    preferred_region: str | None = Field(
        default=None,
        description="Optional region override for evaluating routing candidates.",
    )


class ScoringFactors(BaseModel):
    region_score: float = Field(..., ge=0.0, le=1.0)
    region_weighted: float
    priority_score: float = Field(..., ge=0.0, le=1.0)
    priority_weighted: float
    availability_score: float = Field(..., ge=0.0, le=1.0)
    availability_weighted: float
    rank_score: float = Field(..., ge=0.0, le=1.0)
    rank_weighted: float
    region_matched: bool
    skill_matched: bool
    matched_skills: list[str] = Field(default_factory=list)


class CandidateAgentScore(BaseModel):
    agent_id: str
    agent_name: str
    region: str
    availability: str
    current_load: int
    max_load: int
    ranking: int
    last_assigned_at: datetime | None = None
    routing_score: float = Field(..., ge=0.0, le=1.0)
    factors: ScoringFactors


class ExcludedAgent(BaseModel):
    agent_id: str
    agent_name: str
    region: str
    reasons: list[str] = Field(default_factory=list)


class RoutingOutput(BaseModel):
    ticket_id: str
    recommended_agent_id: str | None = None
    recommended_agent_name: str | None = None
    recommended_queue: str
    routing_score: float = Field(..., ge=0.0, le=1.0)
    reasoning: str
    candidate_agents: list[CandidateAgentScore] = Field(default_factory=list)
    excluded_agents: list[ExcludedAgent] = Field(default_factory=list)
    requires_human_review: bool = False


class ApplyRoutingRequest(BaseModel):
    assigned_agent_id: str | None = Field(
        default=None,
        description=(
            "Target agent ID to assign. If omitted, applies the latest stored routing_agent "
            "recommendation."
        ),
    )
    queue_name: str | None = Field(default=None, max_length=80)
    is_override: bool = Field(
        default=False,
        description="Set true when a human operator overrides the recommended agent.",
    )
    operator_name: str = Field(..., min_length=1, max_length=120)
    reason: str = Field(..., min_length=1, max_length=500)


class ApplyRoutingResponse(BaseModel):
    ticket_id: str
    previous_owner_id: str | None = None
    assigned_agent_id: str
    assigned_agent_name: str
    queue_name: str
    routing_score: float | None = None
    is_override: bool
    routing_decision_id: int
    timeline_event_id: int
    preserved_supplier_recipients: int = 0
