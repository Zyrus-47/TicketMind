"""Pydantic schemas for Customer endpoints."""

from __future__ import annotations

from datetime import datetime

from app.schemas.booking import BookingSummary, BookingTicketSummary
from app.schemas.common import AgencySummary, ORMBase


class CustomerDetailResponse(ORMBase):
    id: str
    agency_id: str
    full_name: str
    email: str
    phone: str
    vip_tier: str
    country: str
    created_at: datetime
    updated_at: datetime
    agency: AgencySummary
    bookings: list[BookingSummary] = []
    tickets: list[BookingTicketSummary] = []
