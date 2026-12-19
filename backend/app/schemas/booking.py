"""Pydantic schemas for Booking, Payment, and Cancellation endpoints."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal

from app.schemas.common import AgencySummary, CustomerSummary, ORMBase, SupplierSummary


class PaymentOut(ORMBase):
    id: str
    booking_id: str
    payment_type: str
    status: str
    amount: Decimal
    currency: str
    payment_method: str
    external_reference: str | None = None
    is_duplicate: bool
    notes: str | None = None
    processed_at: datetime | None = None
    created_at: datetime


class CancellationOut(ORMBase):
    id: str
    booking_id: str
    requested_by_customer_id: str | None = None
    status: str
    reason: str
    cancellation_penalty: Decimal
    refund_amount: Decimal
    supplier_credit_note: str | None = None
    refund_settled: bool
    requested_at: datetime
    approved_at: datetime | None = None


class BookingTicketSummary(ORMBase):
    id: str
    title: str
    status: str
    priority: str
    intent: str
    is_historical: bool
    created_at: datetime


class BookingSummary(ORMBase):
    id: str
    property_or_service_name: str
    booking_type: str
    status: str
    total_amount: Decimal
    currency: str
    check_in_date: datetime
    check_out_date: datetime
    last_cancellation_date: datetime
    confirmation_code: str | None = None
    pnr_synced: bool


class BookingDetailResponse(BookingSummary):
    special_requests: str | None = None
    created_at: datetime
    updated_at: datetime
    agency: AgencySummary
    customer: CustomerSummary
    supplier: SupplierSummary
    payments: list[PaymentOut] = []
    cancellations: list[CancellationOut] = []
    tickets: list[BookingTicketSummary] = []
