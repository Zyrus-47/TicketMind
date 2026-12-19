"""Core directory models: Agency, User, Customer, and Supplier."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, JSON, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

if TYPE_CHECKING:
    from app.models.ticket import RoutingDecision, SideThread, Ticket
    from app.models.travel import Booking, Cancellation


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Agency(Base):
    __tablename__ = "agencies"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    region: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    tier: Mapped[str] = mapped_column(String(32), nullable=False, default="Gold")
    country: Mapped[str] = mapped_column(String(80), nullable=False)
    account_manager: Mapped[str] = mapped_column(String(120), nullable=False)
    contact_email: Mapped[str] = mapped_column(String(160), nullable=False, unique=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    users: Mapped[list[User]] = relationship("User", back_populates="agency")
    customers: Mapped[list[Customer]] = relationship("Customer", back_populates="agency")
    bookings: Mapped[list[Booking]] = relationship("Booking", back_populates="agency")
    tickets: Mapped[list[Ticket]] = relationship("Ticket", back_populates="agency")


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    agency_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("agencies.id", ondelete="SET NULL"), nullable=True, index=True
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(160), nullable=False, unique=True, index=True)
    role: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    region: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    ranking: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    current_load: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    max_load: Mapped[int] = mapped_column(Integer, nullable=False, default=5)
    availability: Mapped[str] = mapped_column(String(24), nullable=False, default="Available")
    on_shift: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    shift_window: Mapped[str] = mapped_column(String(64), nullable=False, default="09:00-18:00 UTC")
    specialties: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    supported_priorities: Mapped[list[str]] = mapped_column(
        JSON, nullable=False, default=lambda: ["Low", "Medium", "High", "Critical"]
    )
    last_assigned_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    agency: Mapped[Agency | None] = relationship("Agency", back_populates="users")
    owned_tickets: Mapped[list[Ticket]] = relationship(
        "Ticket", back_populates="owner", foreign_keys="Ticket.owner_id"
    )
    routing_assignments: Mapped[list[RoutingDecision]] = relationship(
        "RoutingDecision",
        back_populates="assigned_user",
        foreign_keys="RoutingDecision.assigned_user_id",
    )


class Customer(Base):
    __tablename__ = "customers"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    agency_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("agencies.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    full_name: Mapped[str] = mapped_column(String(140), nullable=False)
    email: Mapped[str] = mapped_column(String(160), nullable=False, unique=True, index=True)
    phone: Mapped[str] = mapped_column(String(40), nullable=False)
    vip_tier: Mapped[str] = mapped_column(String(32), nullable=False, default="Standard")
    country: Mapped[str] = mapped_column(String(80), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    agency: Mapped[Agency] = relationship("Agency", back_populates="customers")
    bookings: Mapped[list[Booking]] = relationship("Booking", back_populates="customer")
    tickets: Mapped[list[Ticket]] = relationship("Ticket", back_populates="customer")
    cancellations: Mapped[list[Cancellation]] = relationship(
        "Cancellation", back_populates="requested_by_customer"
    )


class Supplier(Base):
    __tablename__ = "suppliers"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    supplier_type: Mapped[str] = mapped_column(String(32), nullable=False, default="Hotel")
    region: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    support_email: Mapped[str] = mapped_column(String(160), nullable=False)
    finance_email: Mapped[str | None] = mapped_column(String(160), nullable=True)
    sla_response_hours: Mapped[int] = mapped_column(Integer, nullable=False, default=4)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    bookings: Mapped[list[Booking]] = relationship("Booking", back_populates="supplier")
    side_threads: Mapped[list[SideThread]] = relationship("SideThread", back_populates="supplier")
