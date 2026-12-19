"""Pydantic schemas for Agent 2 — Intent Classification."""

from __future__ import annotations

import enum

from pydantic import BaseModel, Field

from app.models.enums import TicketPriority


class IntentCategory(str, enum.Enum):
    BOOKING_CONFIRMATION = "Booking Confirmation"
    CANCELLATION = "Cancellation"
    REFUND = "Refund"
    DUPLICATE_PAYMENT = "Duplicate Payment"
    HOTEL_RESERVATION = "Hotel Reservation"
    BOOKING_MODIFICATION = "Booking Modification"
    SUPPLIER_ISSUE = "Supplier Issue"
    GENERAL_TRAVEL_SUPPORT = "General Travel Support"


class ExtractedEntities(BaseModel):
    booking_id: str | None = Field(
        default=None,
        description="Verified or explicitly mentioned booking ID (e.g., TBOH-88421).",
    )
    customer_id: str | None = Field(
        default=None,
        description="Customer ID if explicitly present in ticket or verified against DB.",
    )
    payment_reference: str | None = Field(
        default=None,
        description="Payment, wire, or credit note reference if present or verified.",
    )
    supplier_name: str | None = Field(
        default=None,
        description="Supplier/hotel/bedbank name if present in ticket or verified in DB.",
    )
    travel_dates: list[str] = Field(
        default_factory=list,
        description="Relevant travel dates or cutoff windows mentioned or verified on the booking.",
    )


class ManualOverrideInput(BaseModel):
    intent: IntentCategory | None = Field(
        default=None,
        description="Human-selected intent that takes precedence over AI classification.",
    )
    priority: TicketPriority | None = Field(
        default=None,
        description="Human-selected priority that takes precedence over AI suggestion.",
    )
    operator_name: str | None = Field(default=None, max_length=120)
    reason: str | None = Field(default=None, max_length=500)


class IntentClassificationRequest(BaseModel):
    manual_override: ManualOverrideInput | None = None


class VerifiedEntityBundle(BaseModel):
    """Deterministic text extraction + PostgreSQL verification results."""

    ticket_id: str
    title: str
    description: str
    text_booking_ids: list[str] = Field(default_factory=list)
    text_customer_ids: list[str] = Field(default_factory=list)
    text_payment_references: list[str] = Field(default_factory=list)
    text_travel_dates: list[str] = Field(default_factory=list)
    verified_booking_id: str | None = None
    verified_customer_id: str | None = None
    verified_payment_references: list[str] = Field(default_factory=list)
    verified_supplier_name: str | None = None
    verified_travel_dates: list[str] = Field(default_factory=list)
    unverified_booking_ids: list[str] = Field(default_factory=list)
    business_priority_floor: TicketPriority = TicketPriority.LOW
    priority_rule_reasons: list[str] = Field(default_factory=list)


class IntentClassificationLLMOutput(BaseModel):
    """Structured output returned by Gemini before deterministic grounding & override checks."""

    intent: IntentCategory
    confidence: float = Field(..., ge=0.0, le=1.0)
    priority: TicketPriority
    extracted_entities: ExtractedEntities = Field(default_factory=ExtractedEntities)
    reasoning_summary: str
    requires_human_review: bool = False


class IntentClassificationOutput(BaseModel):
    """Final validated Intent Classification agent output contract."""

    ticket_id: str
    intent: IntentCategory
    confidence: float = Field(..., ge=0.0, le=1.0)
    priority: TicketPriority
    extracted_entities: ExtractedEntities = Field(default_factory=ExtractedEntities)
    reasoning_summary: str
    requires_human_review: bool
