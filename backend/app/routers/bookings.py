"""Bookings API router."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.booking import BookingDetailResponse
from app.services import booking_service

router = APIRouter(prefix="/api/bookings", tags=["Bookings"])


@router.get("/{booking_id}", response_model=BookingDetailResponse, summary="Get booking details")
def get_booking(booking_id: str, db: Session = Depends(get_db)) -> BookingDetailResponse:
    booking = booking_service.get_booking_detail(db, booking_id)
    if booking is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Booking '{booking_id}' not found.",
        )
    return booking
