"""Customers API router."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.customer import CustomerDetailResponse
from app.services import customer_service

router = APIRouter(prefix="/api/customers", tags=["Customers"])


@router.get("/{customer_id}", response_model=CustomerDetailResponse, summary="Get customer details")
def get_customer(customer_id: str, db: Session = Depends(get_db)) -> CustomerDetailResponse:
    customer = customer_service.get_customer_detail(db, customer_id)
    if customer is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Customer '{customer_id}' not found.",
        )
    return customer
