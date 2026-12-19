"""Customer retrieval service."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.models import Customer
from app.schemas.customer import CustomerDetailResponse


def get_customer_detail(db: Session, customer_id: str) -> CustomerDetailResponse | None:
    """Return customer profile with agency, bookings, and support ticket history."""
    stmt = (
        select(Customer)
        .where(Customer.id == customer_id)
        .options(
            joinedload(Customer.agency),
            selectinload(Customer.bookings),
            selectinload(Customer.tickets),
        )
    )
    customer = db.scalars(stmt).unique().one_or_none()
    if customer is None:
        return None
    return CustomerDetailResponse.model_validate(customer)
