
"""Deterministic PostgreSQL context-retrieval tools for the Context Keeper agent."""

from __future__ import annotations

from langchain_core.tools import StructuredTool
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.agents.context_keeper.schemas import (
    BookingContext,
    CancellationBrief,
    ContextKeeperBundle,
    CustomerBookingBrief,
    CustomerInfoContext,
    PaymentBrief,
    PreviousConversationItem,
    RelatedTicketContext,
    SupplierContext,
)
from app.agents.shared.utils import dedupe_preserve_order, format_iso_utc, hours_until
from app.models import Booking, Customer, Message, Ticket


def get_customer_info(db: Session, customer_id: str) -> CustomerInfoContext | None:
    """Retrieve customer profile, agency details, and associated bookings from PostgreSQL."""
    stmt = (
        select(Customer)
        .where(Customer.id == customer_id)
        .options(
            joinedload(Customer.agency),
            selectinload(Customer.bookings),
        )
    )
    customer = db.scalars(stmt).unique().one_or_none()
    if customer is None:
        return None

    sorted_bookings = sorted(
        customer.bookings,
        key=lambda b: format_iso_utc(b.check_in_date) or "",
        reverse=True,
    )
    return CustomerInfoContext(
        customer_id=customer.id,
        full_name=customer.full_name,
        email=customer.email,
        phone=customer.phone,
        vip_tier=customer.vip_tier,
        country=customer.country,
        agency_id=customer.agency.id,
        agency_name=customer.agency.name,
        agency_tier=customer.agency.tier,
        agency_region=customer.agency.region,
        total_bookings=len(sorted_bookings),
        bookings=[
            CustomerBookingBrief(
                booking_id=b.id,
                property_or_service_name=b.property_or_service_name,
                status=b.status,
                total_amount=str(b.total_amount),
                currency=b.currency,
                check_in_date=format_iso_utc(b.check_in_date),
                last_cancellation_date=format_iso_utc(b.last_cancellation_date),
            )
            for b in sorted_bookings
        ],
    )


def get_related_tickets(db: Session, ticket: Ticket) -> list[RelatedTicketContext]:
    """Find related historical tickets by customer_id, booking_id, intent, or parent_ticket_id.

    Always excludes the current ticket and sorts results chronologically (oldest to newest).
    """
    conditions = [Ticket.customer_id == ticket.customer_id]
    if ticket.booking_id:
        conditions.append(Ticket.booking_id == ticket.booking_id)
    if ticket.parent_ticket_id:
        conditions.append(Ticket.id == ticket.parent_ticket_id)

    stmt = (
        select(Ticket)
        .where(Ticket.id != ticket.id, or_(*conditions))
        .order_by(Ticket.created_at.asc(), Ticket.id.asc())
    )
    candidates = db.scalars(stmt).all()

    related: list[RelatedTicketContext] = []
    for cand in candidates:
        reasons: list[str] = []
        if ticket.parent_ticket_id and cand.id == ticket.parent_ticket_id:
            reasons.append("Direct parent ticket")
        if ticket.booking_id and cand.booking_id == ticket.booking_id:
            reasons.append(f"Same booking ({ticket.booking_id})")
        if cand.customer_id == ticket.customer_id and cand.intent == ticket.intent:
            reasons.append(f"Same customer & intent ({ticket.intent})")
        elif cand.customer_id == ticket.customer_id:
            reasons.append("Same customer")

        # Prioritize directly relevant history: same booking, direct parent, or same customer + intent.
        # Keep other customer tickets too so full repeat-contact history is visible.
        related.append(
            RelatedTicketContext(
                ticket_id=cand.id,
                booking_id=cand.booking_id,
                title=cand.title,
                status=cand.status,
                priority=cand.priority,
                intent=cand.intent,
                is_historical=cand.is_historical,
                match_reasons=reasons,
                created_at=format_iso_utc(cand.created_at),
                resolved_at=format_iso_utc(cand.resolved_at),
            )
        )

    return related


def get_previous_conversations(
    db: Session,
    related_ticket_ids: list[str],
    *,
    include_internal: bool = True,
    limit: int = 25,
) -> list[PreviousConversationItem]:
    """Retrieve chronological messages from previous tickets while respecting visibility rules.

    When include_internal is False (external/customer context), internal notes and supplier
    side-thread messages are strictly excluded.
    """
    if not related_ticket_ids:
        return []

    stmt = (
        select(Message)
        .where(Message.ticket_id.in_(related_ticket_ids))
        .order_by(Message.created_at.asc(), Message.id.asc())
        .limit(limit)
    )
    if not include_internal:
        stmt = stmt.where(
            and_(
                Message.visibility == "external",
                Message.side_thread_id.is_(None),
            )
        )

    rows = db.scalars(stmt).all()
    return [
        PreviousConversationItem(
            message_id=msg.id,
            ticket_id=msg.ticket_id,
            sender_name=msg.sender_name,
            sender_role=msg.sender_role,
            visibility=msg.visibility,
            content=msg.content,
            created_at=format_iso_utc(msg.created_at),
        )
        for msg in rows
    ]


def get_booking_context(db: Session, booking_id: str | None) -> BookingContext | None:
    """Retrieve booking status, check-in, LCD, supplier details, payments, and cancellations."""
    if not booking_id:
        return None

    stmt = (
        select(Booking)
        .where(Booking.id == booking_id)
        .options(
            joinedload(Booking.supplier),
            selectinload(Booking.payments),
            selectinload(Booking.cancellations),
        )
    )
    booking = db.scalars(stmt).unique().one_or_none()
    if booking is None:
        return None

    supplier_ctx = (
        SupplierContext(
            supplier_id=booking.supplier.id,
            name=booking.supplier.name,
            supplier_type=booking.supplier.supplier_type,
            region=booking.supplier.region,
            support_email=booking.supplier.support_email,
            finance_email=booking.supplier.finance_email,
            sla_response_hours=booking.supplier.sla_response_hours,
        )
        if booking.supplier
        else None
    )

    return BookingContext(
        booking_id=booking.id,
        property_or_service_name=booking.property_or_service_name,
        booking_type=booking.booking_type,
        status=booking.status,
        total_amount=str(booking.total_amount),
        currency=booking.currency,
        check_in_date=format_iso_utc(booking.check_in_date),
        check_out_date=format_iso_utc(booking.check_out_date),
        last_cancellation_date=format_iso_utc(booking.last_cancellation_date),
        hours_until_check_in=hours_until(booking.check_in_date),
        hours_until_lcd=hours_until(booking.last_cancellation_date),
        confirmation_code=booking.confirmation_code,
        pnr_synced=booking.pnr_synced,
        special_requests=booking.special_requests,
        supplier=supplier_ctx,
        payments=[
            PaymentBrief(
                payment_id=p.id,
                payment_type=p.payment_type,
                status=p.status,
                amount=str(p.amount),
                currency=p.currency,
                external_reference=p.external_reference,
                is_duplicate=p.is_duplicate,
            )
            for p in booking.payments
        ],
        cancellations=[
            CancellationBrief(
                cancellation_id=c.id,
                status=c.status,
                cancellation_penalty=str(c.cancellation_penalty),
                refund_amount=str(c.refund_amount),
                supplier_credit_note=c.supplier_credit_note,
                refund_settled=c.refund_settled,
            )
            for c in booking.cancellations
        ],
    )


def detect_missing_information(
    ticket: Ticket,
    customer_info: CustomerInfoContext | None,
    booking_ctx: BookingContext | None,
) -> list[str]:
    """Deterministically detect missing operational facts from database records."""
    missing: list[str] = []

    if customer_info is None:
        missing.append("Customer profile record was not found in the database.")

    if not ticket.booking_id:
        missing.append("No booking_id is linked to this ticket.")
    elif booking_ctx is None:
        missing.append(f"Booking record '{ticket.booking_id}' could not be retrieved.")
    else:
        if not booking_ctx.confirmation_code:
            missing.append("Supplier hotel/service confirmation code is missing.")
        if not booking_ctx.pnr_synced:
            missing.append("Booking PNR is not synced with the supplier PMS.")
        if any(c.status in {"Approved", "Penalized"} and not c.supplier_credit_note for c in booking_ctx.cancellations):
            missing.append("Supplier credit note reference is missing for cancellation.")
        if any(c.status == "Waiver Requested" and c.supplier_credit_note is None for c in booking_ctx.cancellations):
            missing.append("Written supplier/Escalation Manager waiver authorization is still pending.")
        if any(p.payment_type == "Refund" and p.status == "Pending" for p in booking_ctx.payments):
            missing.append("Refund wallet/settlement posting timestamp is not yet confirmed.")

    return dedupe_preserve_order(missing)


def collect_context_bundle(
    db: Session,
    ticket: Ticket,
    *,
    include_internal: bool = True,
) -> ContextKeeperBundle:
    """Execute all four deterministic DB tools and assemble a grounded context bundle."""
    customer_info = get_customer_info(db, ticket.customer_id)
    booking_ctx = get_booking_context(db, ticket.booking_id)
    related_tickets = get_related_tickets(db, ticket)
    related_ids = [rt.ticket_id for rt in related_tickets]
    prev_conversations = get_previous_conversations(
        db,
        related_ids,
        include_internal=include_internal,
    )
    missing_info = detect_missing_information(ticket, customer_info, booking_ctx)

    return ContextKeeperBundle(
        ticket_id=ticket.id,
        ticket_title=ticket.title,
        ticket_description=ticket.description,
        ticket_status=ticket.status,
        ticket_priority=ticket.priority,
        ticket_intent=ticket.intent,
        ticket_region=ticket.region,
        include_internal_messages=include_internal,
        customer_info=customer_info,
        booking_context=booking_ctx,
        related_tickets=related_tickets,
        previous_conversations=prev_conversations,
        detected_missing_information=missing_info,
    )


def build_context_keeper_tools(
    db: Session,
    *,
    include_internal: bool = True,
) -> list[StructuredTool]:
    """Expose Context Keeper DB functions as LangChain StructuredTools for future LangGraph graphs."""

    def _tool_customer_info(customer_id: str) -> dict:
        res = get_customer_info(db, customer_id)
        return res.model_dump() if res else {"error": f"Customer '{customer_id}' not found."}

    def _tool_related_tickets(ticket_id: str) -> list[dict]:
        ticket = db.get(Ticket, ticket_id)
        if ticket is None:
            return []
        return [rt.model_dump() for rt in get_related_tickets(db, ticket)]

    def _tool_previous_conversations(related_ticket_ids: list[str]) -> list[dict]:
        return [
            m.model_dump()
            for m in get_previous_conversations(
                db,
                related_ticket_ids,
                include_internal=include_internal,
            )
        ]

    def _tool_booking_context(booking_id: str) -> dict:
        res = get_booking_context(db, booking_id)
        return res.model_dump() if res else {"error": f"Booking '{booking_id}' not found."}

    return [
        StructuredTool.from_function(
            func=_tool_customer_info,
            name="get_customer_info",
            description="Retrieve customer profile, agency details, and bookings by customer_id.",
        ),
        StructuredTool.from_function(
            func=_tool_related_tickets,
            name="get_related_tickets",
            description="Find chronologically sorted historical tickets related to a ticket_id.",
        ),
        StructuredTool.from_function(
            func=_tool_previous_conversations,
            name="get_previous_conversations",
            description="Retrieve messages from previous related tickets respecting visibility rules.",
        ),
        StructuredTool.from_function(
            func=_tool_booking_context,
            name="get_booking_context",
            description="Retrieve booking status, check-in, LCD cutoff, supplier, payments, and cancellations.",
        ),
    ]
