"""Ticket querying, pagination, and historical ticket linkage service."""

from __future__ import annotations

import math

from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.models import Booking, SideThread, Ticket
from app.schemas.common import PaginationMeta
from app.schemas.ticket import (
    LinkedTicketOut,
    MessageOut,
    PaginatedTicketsResponse,
    RoutingDecisionOut,
    SideThreadOut,
    TicketBookingContext,
    TicketDetailResponse,
    TicketListItem,
    TimelineEventOut,
)


def list_tickets(
    db: Session,
    *,
    page: int = 1,
    page_size: int = 10,
    status: str | None = None,
    priority: str | None = None,
    region: str | None = None,
    intent: str | None = None,
    include_historical: bool = True,
) -> PaginatedTicketsResponse:
    """Return a paginated, optionally filtered list of tickets."""
    filters = []
    if status:
        filters.append(Ticket.status == status)
    if priority:
        filters.append(Ticket.priority == priority)
    if region:
        filters.append(Ticket.region == region)
    if intent:
        filters.append(Ticket.intent == intent)
    if not include_historical:
        filters.append(Ticket.is_historical.is_(False))

    count_stmt = select(func.count(Ticket.id))
    if filters:
        count_stmt = count_stmt.where(*filters)
    total = int(db.scalar(count_stmt) or 0)

    total_pages = math.ceil(total / page_size) if total > 0 else 0
    offset = (page - 1) * page_size

    stmt = (
        select(Ticket)
        .options(
            joinedload(Ticket.agency),
            joinedload(Ticket.customer),
            joinedload(Ticket.owner),
            joinedload(Ticket.booking),
        )
        .order_by(Ticket.is_historical.asc(), Ticket.created_at.desc(), Ticket.id.asc())
        .offset(offset)
        .limit(page_size)
    )
    if filters:
        stmt = stmt.where(*filters)

    rows = db.scalars(stmt).all()
    items = [TicketListItem.model_validate(row) for row in rows]

    return PaginatedTicketsResponse(
        items=items,
        pagination=PaginationMeta(
            page=page,
            page_size=page_size,
            total=total,
            total_pages=total_pages,
            has_next=page < total_pages,
            has_prev=page > 1 and total_pages > 0,
        ),
    )


def find_related_tickets(db: Session, ticket: Ticket) -> list[LinkedTicketOut]:
    """Find related/previous tickets via explicit parent link, booking, or customer + intent."""
    conditions = [
        and_(Ticket.customer_id == ticket.customer_id, Ticket.intent == ticket.intent),
    ]
    if ticket.booking_id:
        conditions.append(Ticket.booking_id == ticket.booking_id)
    if ticket.parent_ticket_id:
        conditions.append(Ticket.id == ticket.parent_ticket_id)

    stmt = (
        select(Ticket)
        .where(Ticket.id != ticket.id, or_(*conditions))
        .order_by(Ticket.created_at.desc())
    )
    candidates = db.scalars(stmt).all()

    results: list[LinkedTicketOut] = []
    for cand in candidates:
        reasons: list[str] = []
        if ticket.parent_ticket_id and cand.id == ticket.parent_ticket_id:
            reasons.append("Direct parent ticket")
        if ticket.booking_id and cand.booking_id == ticket.booking_id:
            reasons.append(f"Same booking ({ticket.booking_id})")
        if cand.customer_id == ticket.customer_id and cand.intent == ticket.intent:
            reasons.append(f"Same customer & intent ({ticket.intent})")

        results.append(
            LinkedTicketOut(
                id=cand.id,
                title=cand.title,
                booking_id=cand.booking_id,
                status=cand.status,
                priority=cand.priority,
                intent=cand.intent,
                is_historical=cand.is_historical,
                match_reason=" · ".join(reasons) or "Related case",
                created_at=cand.created_at,
            )
        )
    return results


def get_ticket_detail(db: Session, ticket_id: str) -> TicketDetailResponse | None:
    """Return full ticket detail with booking context, threads, audit trail, and linked history."""
    stmt = (
        select(Ticket)
        .where(Ticket.id == ticket_id)
        .options(
            joinedload(Ticket.agency),
            joinedload(Ticket.customer),
            joinedload(Ticket.owner),
            joinedload(Ticket.booking).joinedload(Booking.supplier),
            joinedload(Ticket.booking).selectinload(Booking.payments),
            joinedload(Ticket.booking).selectinload(Booking.cancellations),
            selectinload(Ticket.messages),
            selectinload(Ticket.side_threads).joinedload(SideThread.supplier),
            selectinload(Ticket.side_threads).selectinload(SideThread.recipients),
            selectinload(Ticket.side_threads).selectinload(SideThread.messages),
            selectinload(Ticket.timeline_events),
            selectinload(Ticket.routing_decisions),
        )
    )
    ticket = db.scalars(stmt).unique().one_or_none()
    if ticket is None:
        return None

    main_messages = [
        MessageOut.model_validate(msg)
        for msg in ticket.messages
        if msg.side_thread_id is None
    ]
    related = find_related_tickets(db, ticket)

    return TicketDetailResponse(
        id=ticket.id,
        parent_ticket_id=ticket.parent_ticket_id,
        title=ticket.title,
        description=ticket.description,
        status=ticket.status,
        priority=ticket.priority,
        intent=ticket.intent,
        region=ticket.region,
        is_historical=ticket.is_historical,
        themes=list(ticket.themes or []),
        sla_deadline=ticket.sla_deadline,
        created_at=ticket.created_at,
        updated_at=ticket.updated_at,
        resolved_at=ticket.resolved_at,
        agency=ticket.agency,
        customer=ticket.customer,
        owner=ticket.owner,
        booking=TicketBookingContext.model_validate(ticket.booking) if ticket.booking else None,
        related_tickets=related,
        messages=main_messages,
        side_threads=[SideThreadOut.model_validate(st) for st in ticket.side_threads],
        timeline_events=[TimelineEventOut.model_validate(ev) for ev in ticket.timeline_events],
        routing_decisions=[
            RoutingDecisionOut.model_validate(rd) for rd in ticket.routing_decisions
        ],
    )
