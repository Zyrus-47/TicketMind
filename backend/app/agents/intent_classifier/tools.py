"""Deterministic entity extraction, PostgreSQL verification, and priority rules."""

from __future__ import annotations

import re

from langchain_core.tools import StructuredTool
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.agents.intent_classifier.schemas import ExtractedEntities, VerifiedEntityBundle
from app.agents.shared.utils import dedupe_preserve_order, format_iso_utc, hours_until
from app.models import Booking, Customer, Supplier, Ticket
from app.models.enums import TicketPriority

_BOOKING_ID_RE = re.compile(r"\bTBOH-\d{4,8}\b", re.IGNORECASE)
_CUSTOMER_ID_RE = re.compile(r"\bCUST-\d{3,8}\b", re.IGNORECASE)
_PAYMENT_REF_RE = re.compile(
    r"\b(?:PAY-\d{3,8}|CN-\d{3,8}|STRIPE-[A-Z0-9-]+|WAL-[A-Z0-9-]+|HLT-[A-Z0-9-]+|CC-[A-Z0-9-]+|SEPA-[A-Z0-9-]+|GBX-[A-Z0-9-]+|REF-[A-Z0-9-]+)\b",
    re.IGNORECASE,
)
_DATE_RE = re.compile(
    r"\b(?:\d{4}-\d{2}-\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}(?:,\s*\d{4})?|tomorrow|today|within\s+\d+\s+hours?|in\s+\d+\s+hours?)\b",
    re.IGNORECASE,
)

PRIORITY_RANK: dict[TicketPriority, int] = {
    TicketPriority.LOW: 1,
    TicketPriority.MEDIUM: 2,
    TicketPriority.HIGH: 3,
    TicketPriority.CRITICAL: 4,
}


def extract_text_candidates(title: str, description: str) -> dict[str, list[str]]:
    """Deterministically extract explicit identifiers and travel dates from ticket text."""
    combined = f"{title}\n{description}"
    return {
        "booking_ids": dedupe_preserve_order([m.upper() for m in _BOOKING_ID_RE.findall(combined)]),
        "customer_ids": dedupe_preserve_order([m.upper() for m in _CUSTOMER_ID_RE.findall(combined)]),
        "payment_references": dedupe_preserve_order(
            [m.upper() for m in _PAYMENT_REF_RE.findall(combined)]
        ),
        "travel_dates": dedupe_preserve_order(_DATE_RE.findall(combined)),
    }


def compute_business_priority_floor(
    ticket: Ticket,
    booking: Booking | None,
) -> tuple[TicketPriority, list[str]]:
    """Apply deterministic travel-operations business rules to compute a minimum priority."""
    floor = TicketPriority.LOW
    reasons: list[str] = []

    def _raise_to(level: TicketPriority, reason: str) -> None:
        nonlocal floor
        reasons.append(reason)
        if PRIORITY_RANK[level] > PRIORITY_RANK[floor]:
            floor = level

    if ticket.status == "Escalated":
        _raise_to(TicketPriority.HIGH, "Ticket is currently in Escalated status.")

    if booking is not None:
        check_in_hrs = hours_until(booking.check_in_date)
        lcd_hrs = hours_until(booking.last_cancellation_date)

        if check_in_hrs is not None and check_in_hrs <= 24:
            _raise_to(
                TicketPriority.CRITICAL,
                f"Check-in is imminent ({check_in_hrs}h remaining).",
            )
        elif check_in_hrs is not None and check_in_hrs <= 48:
            _raise_to(
                TicketPriority.HIGH,
                f"Check-in is approaching within 48h ({check_in_hrs}h remaining).",
            )

        if lcd_hrs is not None and 0 <= lcd_hrs <= 6:
            _raise_to(
                TicketPriority.CRITICAL,
                f"Last Cancellation Date (LCD) penalty cutoff is in {lcd_hrs}h.",
            )
        elif lcd_hrs is not None and 0 <= lcd_hrs <= 24:
            _raise_to(
                TicketPriority.HIGH,
                f"Last Cancellation Date (LCD) cutoff is within 24h ({lcd_hrs}h).",
            )

        if booking.status == "Checked In":
            _raise_to(TicketPriority.CRITICAL, "Guest is already checked in at the property.")
        elif booking.status == "Sync Failed" and not booking.pnr_synced:
            _raise_to(TicketPriority.HIGH, "Booking PNR sync failed and confirmation is missing.")

        if any(p.is_duplicate or p.status == "Duplicate" for p in booking.payments):
            _raise_to(TicketPriority.HIGH, "Duplicate payment record detected on booking.")

        if any(p.payment_type == "Refund" and p.status == "Pending" for p in booking.payments):
            _raise_to(TicketPriority.MEDIUM, "Pending refund settlement exists on booking.")

    if not reasons:
        reasons.append("No urgent check-in, LCD, or duplicate-payment risk signals detected.")

    return floor, reasons


def verify_ticket_entities(db: Session, ticket: Ticket) -> VerifiedEntityBundle:
    """Extract text identifiers and verify bookings, customers, payments, and suppliers in PostgreSQL."""
    candidates = extract_text_candidates(ticket.title, ticket.description)

    booking: Booking | None = None
    verified_booking_id: str | None = None
    unverified_booking_ids: list[str] = []

    # Check explicit booking IDs mentioned in ticket text first, then ticket.booking_id
    candidate_booking_ids = dedupe_preserve_order(
        candidates["booking_ids"] + ([ticket.booking_id] if ticket.booking_id else [])
    )
    for b_id in candidate_booking_ids:
        found = db.scalars(
            select(Booking)
            .where(Booking.id == b_id)
            .options(
                joinedload(Booking.supplier),
                selectinload(Booking.payments),
                selectinload(Booking.cancellations),
            )
        ).unique().one_or_none()
        if found is not None and booking is None:
            booking = found
            verified_booking_id = found.id
        elif found is None and b_id in candidates["booking_ids"]:
            unverified_booking_ids.append(b_id)

    # Verify customer_id if explicitly mentioned in text or present on ticket
    verified_customer_id: str | None = None
    if candidates["customer_ids"]:
        for c_id in candidates["customer_ids"]:
            if db.get(Customer, c_id) is not None:
                verified_customer_id = c_id
                break
    elif ticket.customer_id and db.get(Customer, ticket.customer_id) is not None:
        verified_customer_id = ticket.customer_id

    # Gather DB-verified payment references, supplier name, and travel dates
    verified_payment_refs: list[str] = []
    verified_supplier_name: str | None = None
    verified_dates: list[str] = []

    if booking is not None:
        if booking.supplier is not None:
            verified_supplier_name = booking.supplier.name

        for payment in booking.payments:
            verified_payment_refs.append(payment.id)
            if payment.external_reference:
                verified_payment_refs.append(payment.external_reference)
        for cancellation in booking.cancellations:
            if cancellation.supplier_credit_note:
                verified_payment_refs.append(cancellation.supplier_credit_note)

        if booking.check_in_date:
            verified_dates.append(f"check-in: {format_iso_utc(booking.check_in_date)}")
        if booking.last_cancellation_date:
            verified_dates.append(f"LCD: {format_iso_utc(booking.last_cancellation_date)}")
    else:
        # Check if any known supplier name appears verbatim in ticket text
        combined_lower = f"{ticket.title} {ticket.description}".lower()
        for supplier in db.scalars(select(Supplier)).all():
            if supplier.name.lower() in combined_lower:
                verified_supplier_name = supplier.name
                break

    priority_floor, priority_reasons = compute_business_priority_floor(ticket, booking)

    return VerifiedEntityBundle(
        ticket_id=ticket.id,
        title=ticket.title,
        description=ticket.description,
        text_booking_ids=candidates["booking_ids"],
        text_customer_ids=candidates["customer_ids"],
        text_payment_references=candidates["payment_references"],
        text_travel_dates=candidates["travel_dates"],
        verified_booking_id=verified_booking_id,
        verified_customer_id=verified_customer_id,
        verified_payment_references=dedupe_preserve_order(verified_payment_refs),
        verified_supplier_name=verified_supplier_name,
        verified_travel_dates=dedupe_preserve_order(verified_dates),
        unverified_booking_ids=unverified_booking_ids,
        business_priority_floor=priority_floor,
        priority_rule_reasons=priority_reasons,
    )


def sanitize_extracted_entities(
    llm_entities: ExtractedEntities,
    bundle: VerifiedEntityBundle,
) -> ExtractedEntities:
    """Reject any LLM-invented identifiers not present in ticket text or verified in PostgreSQL."""
    combined_lower = f"{bundle.title}\n{bundle.description}".lower()

    def _is_grounded_value(value: str | None, allowed_db_values: list[str]) -> bool:
        if not value or not value.strip():
            return False
        cleaned = value.strip()
        if cleaned.lower() in combined_lower:
            return True
        return any(cleaned.lower() == allowed.lower() for allowed in allowed_db_values if allowed)

    # Booking ID: must be DB-verified or explicitly in ticket text
    allowed_bookings = [bundle.verified_booking_id] if bundle.verified_booking_id else []
    booking_id = (
        llm_entities.booking_id.strip()
        if _is_grounded_value(llm_entities.booking_id, allowed_bookings)
        else bundle.verified_booking_id
    )

    # Customer ID: keep only if explicitly in ticket text OR matches verified ticket customer_id
    allowed_customers = [bundle.verified_customer_id] if bundle.verified_customer_id else []
    if llm_entities.customer_id and _is_grounded_value(llm_entities.customer_id, allowed_customers):
        customer_id = llm_entities.customer_id.strip()
    elif bundle.text_customer_ids:
        customer_id = bundle.text_customer_ids[0]
    else:
        customer_id = None

    # Payment reference: must appear in text or verified payment/credit-note refs
    if llm_entities.payment_reference and _is_grounded_value(
        llm_entities.payment_reference, bundle.verified_payment_references
    ):
        payment_reference = llm_entities.payment_reference.strip()
    elif bundle.text_payment_references:
        payment_reference = bundle.text_payment_references[0]
    else:
        payment_reference = None

    # Supplier name: must appear in text or match verified booking supplier
    allowed_suppliers = [bundle.verified_supplier_name] if bundle.verified_supplier_name else []
    if llm_entities.supplier_name and _is_grounded_value(llm_entities.supplier_name, allowed_suppliers):
        supplier_name = llm_entities.supplier_name.strip()
    else:
        supplier_name = bundle.verified_supplier_name

    # Travel dates: keep LLM dates that match text or verified dates, plus verified dates
    grounded_dates: list[str] = []
    for d in llm_entities.travel_dates:
        if _is_grounded_value(d, bundle.verified_travel_dates + bundle.text_travel_dates):
            grounded_dates.append(d)
    if not grounded_dates:
        grounded_dates = bundle.verified_travel_dates or bundle.text_travel_dates

    return ExtractedEntities(
        booking_id=booking_id,
        customer_id=customer_id,
        payment_reference=payment_reference,
        supplier_name=supplier_name,
        travel_dates=dedupe_preserve_order(grounded_dates),
    )


def build_intent_classifier_tools(db: Session) -> list[StructuredTool]:
    """Expose Intent Classifier DB verification helpers as LangChain StructuredTools."""

    def _tool_verify_ticket_entities(ticket_id: str) -> dict:
        ticket = db.get(Ticket, ticket_id)
        if ticket is None:
            return {"error": f"Ticket '{ticket_id}' not found."}
        return verify_ticket_entities(db, ticket).model_dump()

    return [
        StructuredTool.from_function(
            func=_tool_verify_ticket_entities,
            name="verify_ticket_entities",
            description="Extract and verify booking, customer, payment, supplier, and urgency rules from PostgreSQL.",
        ),
    ]
