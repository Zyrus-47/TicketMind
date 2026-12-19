"""Pydantic schemas for Ticket listing, detail, threads, timeline, and routing."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel

from app.schemas.booking import BookingSummary, CancellationOut, PaymentOut
from app.schemas.common import (
    AgencySummary,
    CustomerSummary,
    ORMBase,
    PaginationMeta,
    SupplierSummary,
    UserSummary,
)


class MessageOut(ORMBase):
    id: str
    ticket_id: str
    side_thread_id: str | None = None
    sender_user_id: str | None = None
    sender_customer_id: str | None = None
    sender_name: str
    sender_role: str
    visibility: str
    content: str
    created_at: datetime


class SideThreadRecipientOut(ORMBase):
    id: int
    user_id: str | None = None
    email: str
    name: str | None = None
    recipient_role: str
    is_locked: bool
    created_at: datetime


class SideThreadOut(ORMBase):
    id: str
    ticket_id: str
    supplier_id: str | None = None
    supplier: SupplierSummary | None = None
    subject: str
    thread_type: str
    status: str
    preserve_recipients_on_transfer: bool
    created_at: datetime
    updated_at: datetime
    recipients: list[SideThreadRecipientOut] = []
    messages: list[MessageOut] = []


class TimelineEventOut(ORMBase):
    id: int
    actor_user_id: str | None = None
    actor_name: str
    event_type: str
    summary: str
    details: dict | None = None
    created_at: datetime


class RoutingDecisionOut(ORMBase):
    id: int
    assigned_user_id: str | None = None
    previous_user_id: str | None = None
    decided_by: str
    queue_name: str
    region: str
    priority_evaluated: str
    agent_load_snapshot: str | None = None
    agent_rank_snapshot: int | None = None
    routing_score: float | None = None
    factors: list[dict[str, str]] = []
    reason: str
    is_override: bool
    created_at: datetime


class LinkedTicketOut(BaseModel):
    id: str
    title: str
    booking_id: str | None = None
    status: str
    priority: str
    intent: str
    is_historical: bool
    match_reason: str
    created_at: datetime


class TicketListItem(ORMBase):
    id: str
    title: str
    description: str
    status: str
    priority: str
    intent: str
    region: str
    is_historical: bool
    themes: list[str] = []
    sla_deadline: datetime | None = None
    created_at: datetime
    updated_at: datetime
    agency: AgencySummary
    customer: CustomerSummary
    owner: UserSummary | None = None
    booking: BookingSummary | None = None


class PaginatedTicketsResponse(BaseModel):
    items: list[TicketListItem]
    pagination: PaginationMeta


class TicketBookingContext(BookingSummary):
    supplier: SupplierSummary
    payments: list[PaymentOut] = []
    cancellations: list[CancellationOut] = []


class TicketDetailResponse(ORMBase):
    id: str
    parent_ticket_id: str | None = None
    title: str
    description: str
    status: str
    priority: str
    intent: str
    region: str
    is_historical: bool
    themes: list[str] = []
    sla_deadline: datetime | None = None
    created_at: datetime
    updated_at: datetime
    resolved_at: datetime | None = None
    agency: AgencySummary
    customer: CustomerSummary
    owner: UserSummary | None = None
    booking: TicketBookingContext | None = None
    related_tickets: list[LinkedTicketOut] = []
    messages: list[MessageOut] = []
    side_threads: list[SideThreadOut] = []
    timeline_events: list[TimelineEventOut] = []
    routing_decisions: list[RoutingDecisionOut] = []
