"""Booking retrieval service."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.models import Booking
from app.schemas.booking import BookingDetailResponse


def get_booking_detail(db: Session, booking_id: str) -> BookingDetailResponse | None:
    """Return full booking details with agency, customer, supplier, payments, cancellations, and tickets."""
    stmt = (
        select(Booking)
        .where(Booking.id == booking_id)
        .options(
            joinedload(Booking.agency),
            joinedload(Booking.customer),
            joinedload(Booking.supplier),
            selectinload(Booking.payments),
            selectinload(Booking.cancellations),
            selectinload(Booking.tickets),
        )
    )
    booking = db.scalars(stmt).unique().one_or_none()
    if booking is None:
        return None
    return BookingDetailResponse.model_validate(booking)
