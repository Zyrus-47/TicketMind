"""Pydantic schemas for Context Keeper tools, LLM output, and API responses."""

from __future__ import annotations

from pydantic import BaseModel, Field


class ContextKeeperRequest(BaseModel):
    include_internal: bool = Field(
        default=True,
        description="Set false for external/customer viewers to exclude internal notes and supplier threads.",
    )


class CustomerBookingBrief(BaseModel):
    booking_id: str
    property_or_service_name: str
    status: str
    total_amount: str
    currency: str
    check_in_date: str | None = None
    last_cancellation_date: str | None = None


class CustomerInfoContext(BaseModel):
    customer_id: str
    full_name: str
    email: str
    phone: str
    vip_tier: str
    country: str
    agency_id: str
    agency_name: str
    agency_tier: str
    agency_region: str
    total_bookings: int
    bookings: list[CustomerBookingBrief] = Field(default_factory=list)


class SupplierContext(BaseModel):
    supplier_id: str
    name: str
    supplier_type: str
    region: str
    support_email: str
    finance_email: str | None = None
    sla_response_hours: int


class PaymentBrief(BaseModel):
    payment_id: str
    payment_type: str
    status: str
    amount: str
    currency: str
    external_reference: str | None = None
    is_duplicate: bool = False


class CancellationBrief(BaseModel):
    cancellation_id: str
    status: str
    cancellation_penalty: str
    refund_amount: str
    supplier_credit_note: str | None = None
    refund_settled: bool = False


class BookingContext(BaseModel):
    booking_id: str
    property_or_service_name: str
    booking_type: str
    status: str
    total_amount: str
    currency: str
    check_in_date: str | None = None
    check_out_date: str | None = None
    last_cancellation_date: str | None = None
    hours_until_check_in: float | None = None
    hours_until_lcd: float | None = None
    confirmation_code: str | None = None
    pnr_synced: bool
    special_requests: str | None = None
    supplier: SupplierContext | None = None
    payments: list[PaymentBrief] = Field(default_factory=list)
    cancellations: list[CancellationBrief] = Field(default_factory=list)


class RelatedTicketContext(BaseModel):
    ticket_id: str
    booking_id: str | None = None
    title: str
    status: str
    priority: str
    intent: str
    is_historical: bool
    match_reasons: list[str] = Field(default_factory=list)
    created_at: str | None = None
    resolved_at: str | None = None


class PreviousConversationItem(BaseModel):
    message_id: str
    ticket_id: str
    sender_name: str
    sender_role: str
    visibility: str
    content: str
    created_at: str | None = None


class ContextKeeperBundle(BaseModel):
    """Complete deterministic PostgreSQL evidence passed to the Context Keeper LLM."""

    ticket_id: str
    ticket_title: str
    ticket_description: str
    ticket_status: str
    ticket_priority: str
    ticket_intent: str
    ticket_region: str
    include_internal_messages: bool
    customer_info: CustomerInfoContext | None = None
    booking_context: BookingContext | None = None
    related_tickets: list[RelatedTicketContext] = Field(default_factory=list)
    previous_conversations: list[PreviousConversationItem] = Field(default_factory=list)
    detected_missing_information: list[str] = Field(default_factory=list)


class ContextKeeperLLMOutput(BaseModel):
    """Structured summarisation schema returned by Gemini."""

    customer_summary: str = Field(
        description="Concise factual summary of the customer and agency grounded strictly in DB records."
    )
    booking_summary: str = Field(
        description="Concise factual summary of the booking, dates, supplier, payments, and cancellations."
    )
    previous_issue_summary: str = Field(
        description="Chronological summary of prior related tickets and conversations, or state clearly if none exist."
    )
    important_context: list[str] = Field(
        default_factory=list,
        description="Key operational facts (urgency, credit notes, duplicates, VIP tier, supplier constraints).",
    )
    missing_information: list[str] = Field(
        default_factory=list,
        description="Concrete facts missing from the ticket or database records needed to resolve the issue.",
    )


class ContextKeeperOutput(BaseModel):
    """Final validated Context Keeper agent output contract."""

    ticket_id: str
    customer_summary: str
    booking_summary: str
    related_ticket_ids: list[str] = Field(default_factory=list)
    previous_issue_summary: str
    repeat_contact: bool
    important_context: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
