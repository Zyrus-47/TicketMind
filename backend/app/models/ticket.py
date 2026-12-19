"""Support operations models: Ticket, Message, SideThread, Recipients, TimelineEvent, RoutingDecision."""

from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.entities import utcnow

if TYPE_CHECKING:
    from app.models.entities import Agency, Customer, Supplier, User
    from app.models.travel import Booking


class Ticket(Base):
    __tablename__ = "tickets"
    __table_args__ = (
        CheckConstraint(
            "status IN ('Open', 'In Progress', 'Pending', 'Resolved', 'Escalated')",
            name="ck_tickets_status",
        ),
        CheckConstraint(
            "priority IN ('Low', 'Medium', 'High', 'Critical')",
            name="ck_tickets_priority",
        ),
        # Composite index supporting previous-ticket lookup by customer + intent
        Index("ix_tickets_customer_intent", "customer_id", "intent"),
        Index("ix_tickets_booking_intent", "booking_id", "intent"),
    )

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    agency_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("agencies.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    customer_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("customers.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    booking_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("bookings.id", ondelete="SET NULL"), nullable=True, index=True
    )
    owner_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    # Explicit link to an immediately preceding related ticket (supplements booking/customer/intent matching)
    parent_ticket_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("tickets.id", ondelete="SET NULL"), nullable=True, index=True
    )
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="Open", index=True)
    priority: Mapped[str] = mapped_column(String(24), nullable=False, default="Medium", index=True)
    intent: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    region: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    sla_deadline: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    is_historical: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    themes: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False, index=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    agency: Mapped[Agency] = relationship("Agency", back_populates="tickets")
    customer: Mapped[Customer] = relationship("Customer", back_populates="tickets")
    booking: Mapped[Booking | None] = relationship("Booking", back_populates="tickets")
    owner: Mapped[User | None] = relationship(
        "User", back_populates="owned_tickets", foreign_keys=[owner_id]
    )
    parent_ticket: Mapped[Ticket | None] = relationship(
        "Ticket",
        remote_side="Ticket.id",
        back_populates="follow_up_tickets",
        foreign_keys=[parent_ticket_id],
    )
    follow_up_tickets: Mapped[list[Ticket]] = relationship(
        "Ticket",
        back_populates="parent_ticket",
        foreign_keys=[parent_ticket_id],
    )
    messages: Mapped[list[Message]] = relationship(
        "Message",
        back_populates="ticket",
        cascade="all, delete-orphan",
        order_by="Message.created_at",
    )
    side_threads: Mapped[list[SideThread]] = relationship(
        "SideThread",
        back_populates="ticket",
        cascade="all, delete-orphan",
        order_by="SideThread.created_at",
    )
    timeline_events: Mapped[list[TimelineEvent]] = relationship(
        "TimelineEvent",
        back_populates="ticket",
        cascade="all, delete-orphan",
        order_by="TimelineEvent.created_at.desc()",
    )
    routing_decisions: Mapped[list[RoutingDecision]] = relationship(
        "RoutingDecision",
        back_populates="ticket",
        cascade="all, delete-orphan",
        order_by="RoutingDecision.created_at.desc()",
    )


class SideThread(Base):
    __tablename__ = "side_threads"
    __table_args__ = (
        CheckConstraint(
            "thread_type IN ('supplier', 'internal')",
            name="ck_side_threads_type",
        ),
    )

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    ticket_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("tickets.id", ondelete="CASCADE"), nullable=False, index=True
    )
    supplier_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("suppliers.id", ondelete="SET NULL"), nullable=True, index=True
    )
    subject: Mapped[str] = mapped_column(String(200), nullable=False)
    thread_type: Mapped[str] = mapped_column(String(24), nullable=False, default="supplier")
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="Open")
    preserve_recipients_on_transfer: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    ticket: Mapped[Ticket] = relationship("Ticket", back_populates="side_threads")
    supplier: Mapped[Supplier | None] = relationship("Supplier", back_populates="side_threads")
    recipients: Mapped[list[SideThreadRecipient]] = relationship(
        "SideThreadRecipient",
        back_populates="side_thread",
        cascade="all, delete-orphan",
        order_by="SideThreadRecipient.id",
    )
    messages: Mapped[list[Message]] = relationship(
        "Message",
        back_populates="side_thread",
        cascade="all, delete-orphan",
        order_by="Message.created_at",
    )


class SideThreadRecipient(Base):
    __tablename__ = "side_thread_recipients"
    __table_args__ = (
        UniqueConstraint("side_thread_id", "email", name="uq_side_thread_recipient_email"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    side_thread_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("side_threads.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    email: Mapped[str] = mapped_column(String(160), nullable=False)
    name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    recipient_role: Mapped[str] = mapped_column(String(48), nullable=False, default="Supplier")
    is_locked: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )

    side_thread: Mapped[SideThread] = relationship("SideThread", back_populates="recipients")
    user: Mapped[User | None] = relationship("User")


class Message(Base):
    __tablename__ = "messages"
    __table_args__ = (
        CheckConstraint(
            "visibility IN ('external', 'internal', 'supplier')",
            name="ck_messages_visibility",
        ),
    )

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    ticket_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("tickets.id", ondelete="CASCADE"), nullable=False, index=True
    )
    side_thread_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("side_threads.id", ondelete="CASCADE"), nullable=True, index=True
    )
    sender_user_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    sender_customer_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("customers.id", ondelete="SET NULL"), nullable=True
    )
    sender_name: Mapped[str] = mapped_column(String(140), nullable=False)
    sender_role: Mapped[str] = mapped_column(String(64), nullable=False)
    visibility: Mapped[str] = mapped_column(String(24), nullable=False, default="external")
    content: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False, index=True
    )

    ticket: Mapped[Ticket] = relationship("Ticket", back_populates="messages")
    side_thread: Mapped[SideThread | None] = relationship("SideThread", back_populates="messages")
    sender_user: Mapped[User | None] = relationship("User")
    sender_customer: Mapped[Customer | None] = relationship("Customer")


class TimelineEvent(Base):
    __tablename__ = "timeline_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ticket_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("tickets.id", ondelete="CASCADE"), nullable=False, index=True
    )
    actor_user_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    actor_name: Mapped[str] = mapped_column(String(120), nullable=False)
    event_type: Mapped[str] = mapped_column(String(48), nullable=False, index=True)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    details: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False, index=True
    )

    ticket: Mapped[Ticket] = relationship("Ticket", back_populates="timeline_events")
    actor_user: Mapped[User | None] = relationship("User")


class RoutingDecision(Base):
    __tablename__ = "routing_decisions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ticket_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("tickets.id", ondelete="CASCADE"), nullable=False, index=True
    )
    assigned_user_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    previous_user_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    decided_by: Mapped[str] = mapped_column(String(48), nullable=False, default="system")
    queue_name: Mapped[str] = mapped_column(String(80), nullable=False)
    region: Mapped[str] = mapped_column(String(16), nullable=False)
    priority_evaluated: Mapped[str] = mapped_column(String(24), nullable=False)
    agent_load_snapshot: Mapped[str | None] = mapped_column(String(32), nullable=True)
    agent_rank_snapshot: Mapped[int | None] = mapped_column(Integer, nullable=True)
    routing_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    factors: Mapped[list[dict[str, str]]] = mapped_column(JSON, nullable=False, default=list)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    is_override: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False, index=True
    )

    ticket: Mapped[Ticket] = relationship("Ticket", back_populates="routing_decisions")
    assigned_user: Mapped[User | None] = relationship(
        "User", back_populates="routing_assignments", foreign_keys=[assigned_user_id]
    )
    previous_user: Mapped[User | None] = relationship("User", foreign_keys=[previous_user_id])
