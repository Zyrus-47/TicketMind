"""Pydantic schemas for Agent 3 — Investigation Agent."""

from __future__ import annotations

import enum
from typing import Any

from pydantic import BaseModel, Field


class FindingArea(str, enum.Enum):
    BOOKING = "booking"
    PAYMENT = "payment"
    CANCELLATION = "cancellation"
    SUPPLIER = "supplier"


class FindingStatus(str, enum.Enum):
    VERIFIED = "verified"
    PENDING = "pending"
    DISCREPANCY = "discrepancy"
    UNAVAILABLE = "unavailable"


class InvestigationStatus(str, enum.Enum):
    COMPLETED = "completed"
    NEEDS_REVIEW = "needs_review"
    INCOMPLETE_DATA = "incomplete_data"


class InvestigationRequest(BaseModel):
    run_missing_prerequisites: bool = Field(
        default=False,
        description=(
            "If true, automatically runs missing Context Keeper or Intent Classification "
            "agents before investigating. Defaults to false to avoid unexpected LLM calls."
        ),
    )
    include_supplier_messages: bool = Field(
        default=True,
        description="Whether to include supplier side-thread messages during supplier investigation.",
    )


class InvestigationEvidence(BaseModel):
    record_type: str = Field(..., min_length=1, max_length=64)
    record_id: str = Field(..., min_length=1, max_length=64)
    field: str = Field(..., min_length=1, max_length=80)
    observed_value: str
    source_table: str = Field(..., min_length=1, max_length=64)


class InvestigationFinding(BaseModel):
    area: FindingArea
    status: FindingStatus
    finding: str = Field(..., min_length=1)
    evidence_ids: list[str] = Field(default_factory=list)
    confidence: float = Field(..., ge=0.0, le=1.0)


class InvestigationBundle(BaseModel):
    """Deterministic read-only PostgreSQL evidence gathered prior to LLM synthesis."""

    ticket_id: str
    intent: str
    priority: str
    booking_id: str | None = None
    planned_areas: list[FindingArea] = Field(default_factory=list)
    executed_tools: list[str] = Field(default_factory=list)
    booking_details: dict[str, Any] | None = None
    payment_history: list[dict[str, Any]] = Field(default_factory=list)
    refund_details: dict[str, Any] | None = None
    duplicate_payment_check: dict[str, Any] | None = None
    refund_payment_comparison: dict[str, Any] | None = None
    cancellation_details: list[dict[str, Any]] = Field(default_factory=list)
    supplier_information: dict[str, Any] | None = None
    supplier_conversations: list[dict[str, Any]] = Field(default_factory=list)
    grounded_evidence: list[InvestigationEvidence] = Field(default_factory=list)
    detected_missing_information: list[str] = Field(default_factory=list)
    deterministic_discrepancies: list[str] = Field(default_factory=list)
    deterministic_pending_items: list[str] = Field(default_factory=list)


class InvestigationLLMOutput(BaseModel):
    """Structured investigation synthesis returned by Gemini before grounding validation."""

    issue_summary: str = Field(..., min_length=1)
    findings: list[InvestigationFinding] = Field(default_factory=list)
    root_cause_hypothesis: str = Field(
        ...,
        min_length=1,
        description="Explicitly framed root-cause hypothesis grounded in verified DB facts.",
    )
    evidence: list[InvestigationEvidence] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    recommended_next_steps: list[str] = Field(default_factory=list)
    requires_human_review: bool = False


class InvestigationOutput(BaseModel):
    """Final validated Investigation Agent output contract."""

    ticket_id: str
    investigation_status: InvestigationStatus
    issue_summary: str
    findings: list[InvestigationFinding] = Field(default_factory=list)
    root_cause_hypothesis: str
    evidence: list[InvestigationEvidence] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    recommended_next_steps: list[str] = Field(default_factory=list)
    requires_human_review: bool
