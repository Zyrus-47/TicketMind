"""Deterministic, read-only SQLAlchemy investigation tools for Agent 3."""

from __future__ import annotations

from collections import defaultdict
from decimal import Decimal
from typing import Any

from langchain_core.tools import StructuredTool
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.agents.context_keeper.schemas import ContextKeeperOutput
from app.agents.intent_classifier.schemas import IntentCategory, IntentClassificationOutput
from app.agents.investigation.schemas import (
    FindingArea,
    InvestigationBundle,
    InvestigationEvidence,
)
from app.agents.shared.utils import dedupe_preserve_order, ensure_utc, format_iso_utc, hours_until
from app.models import Booking, Cancellation, Payment, SideThread, Supplier, Ticket

DEFAULT_PAYMENT_LIMIT = 50
DEFAULT_CANCELLATION_LIMIT = 20
DEFAULT_CONVERSATION_LIMIT = 25


def _ev(
    record_type: str,
    record_id: str,
    field: str,
    value: Any,
    source_table: str,
) -> InvestigationEvidence:
    return InvestigationEvidence(
        record_type=record_type,
        record_id=str(record_id),
        field=field,
        observed_value="null" if value is None else str(value),
        source_table=source_table,
    )


def get_booking_details(
    db: Session,
    booking_id: str | None,
) -> tuple[dict[str, Any] | None, list[InvestigationEvidence]]:
    """Retrieve read-only booking details, confirmation state, dates, LCD, and supplier summary."""
    if not booking_id:
        return None, []

    stmt = (
        select(Booking)
        .where(Booking.id == booking_id)
        .options(
            joinedload(Booking.supplier),
            selectinload(Booking.cancellations),
        )
    )
    booking = db.scalars(stmt).unique().one_or_none()
    if booking is None:
        return None, []

    check_in_iso = format_iso_utc(booking.check_in_date)
    check_out_iso = format_iso_utc(booking.check_out_date)
    lcd_iso = format_iso_utc(booking.last_cancellation_date)
    cancellation_statuses = [c.status for c in booking.cancellations]

    details: dict[str, Any] = {
        "booking_id": booking.id,
        "status": booking.status,
        "property_or_service_name": booking.property_or_service_name,
        "booking_type": booking.booking_type,
        "total_amount": str(booking.total_amount),
        "currency": booking.currency,
        "check_in_date": check_in_iso,
        "check_out_date": check_out_iso,
        "last_cancellation_date": lcd_iso,
        "hours_until_check_in": hours_until(booking.check_in_date),
        "hours_until_lcd": hours_until(booking.last_cancellation_date),
        "confirmation_code": booking.confirmation_code,
        "pnr_synced": booking.pnr_synced,
        "special_requests": booking.special_requests,
        "cancellation_statuses": cancellation_statuses,
        "supplier": (
            {
                "supplier_id": booking.supplier.id,
                "name": booking.supplier.name,
                "supplier_type": booking.supplier.supplier_type,
                "region": booking.supplier.region,
            }
            if booking.supplier
            else None
        ),
    }

    evidence = [
        _ev("booking", booking.id, "status", booking.status, "bookings"),
        _ev(
            "booking",
            booking.id,
            "property_or_service_name",
            booking.property_or_service_name,
            "bookings",
        ),
        _ev(
            "booking",
            booking.id,
            "total_amount",
            f"{booking.total_amount} {booking.currency}",
            "bookings",
        ),
        _ev("booking", booking.id, "check_in_date", check_in_iso, "bookings"),
        _ev("booking", booking.id, "last_cancellation_date", lcd_iso, "bookings"),
        _ev("booking", booking.id, "confirmation_code", booking.confirmation_code, "bookings"),
        _ev("booking", booking.id, "pnr_synced", booking.pnr_synced, "bookings"),
    ]
    return details, evidence


def get_payment_history(
    db: Session,
    booking_id: str | None,
    *,
    limit: int = DEFAULT_PAYMENT_LIMIT,
) -> tuple[list[dict[str, Any]], list[InvestigationEvidence]]:
    """Retrieve bounded chronological payment transactions for a booking."""
    if not booking_id:
        return [], []

    stmt = (
        select(Payment)
        .where(Payment.booking_id == booking_id)
        .order_by(Payment.created_at.asc(), Payment.id.asc())
        .limit(limit)
    )
    payments = db.scalars(stmt).all()

    records: list[dict[str, Any]] = []
    evidence: list[InvestigationEvidence] = []
    for p in payments:
        processed_iso = format_iso_utc(p.processed_at)
        records.append(
            {
                "payment_id": p.id,
                "booking_id": p.booking_id,
                "payment_type": p.payment_type,
                "status": p.status,
                "amount": str(p.amount),
                "currency": p.currency,
                "payment_method": p.payment_method,
                "external_reference": p.external_reference,
                "is_duplicate": p.is_duplicate,
                "processed_at": processed_iso,
                "notes": p.notes,
            }
        )
        evidence.extend(
            [
                _ev("payment", p.id, "payment_type", p.payment_type, "payments"),
                _ev("payment", p.id, "status", p.status, "payments"),
                _ev("payment", p.id, "amount", f"{p.amount} {p.currency}", "payments"),
                _ev("payment", p.id, "external_reference", p.external_reference, "payments"),
                _ev("payment", p.id, "is_duplicate", p.is_duplicate, "payments"),
            ]
        )

    return records, evidence


def get_refund_details(
    db: Session,
    booking_id: str | None,
    *,
    limit: int = DEFAULT_PAYMENT_LIMIT,
) -> tuple[dict[str, Any], list[InvestigationEvidence]]:
    """Retrieve refund/wallet-credit payment records and supplier credit note status."""
    if not booking_id:
        return {
            "booking_id": None,
            "refund_payments": [],
            "supplier_credit_notes": [],
            "wallet_settled": False,
            "has_pending_refund": False,
            "missing_refund_record": True,
        }, []

    refund_stmt = (
        select(Payment)
        .where(
            Payment.booking_id == booking_id,
            Payment.payment_type.in_(["Refund", "Wallet Credit"]),
        )
        .order_by(Payment.created_at.asc(), Payment.id.asc())
        .limit(limit)
    )
    refund_rows = db.scalars(refund_stmt).all()

    cancel_stmt = (
        select(Cancellation)
        .where(Cancellation.booking_id == booking_id)
        .order_by(Cancellation.requested_at.asc(), Cancellation.id.asc())
        .limit(DEFAULT_CANCELLATION_LIMIT)
    )
    cancel_rows = db.scalars(cancel_stmt).all()

    refund_payments: list[dict[str, Any]] = []
    evidence: list[InvestigationEvidence] = []
    for p in refund_rows:
        refund_payments.append(
            {
                "payment_id": p.id,
                "payment_type": p.payment_type,
                "status": p.status,
                "amount": str(p.amount),
                "currency": p.currency,
                "payment_method": p.payment_method,
                "external_reference": p.external_reference,
                "processed_at": format_iso_utc(p.processed_at),
                "notes": p.notes,
            }
        )
        evidence.extend(
            [
                _ev("payment", p.id, "status", p.status, "payments"),
                _ev("payment", p.id, "amount", f"{p.amount} {p.currency}", "payments"),
                _ev("payment", p.id, "external_reference", p.external_reference, "payments"),
            ]
        )

    credit_notes: list[dict[str, Any]] = []
    for c in cancel_rows:
        if c.supplier_credit_note:
            credit_notes.append(
                {
                    "cancellation_id": c.id,
                    "supplier_credit_note": c.supplier_credit_note,
                    "refund_amount": str(c.refund_amount),
                    "refund_settled": c.refund_settled,
                }
            )
            evidence.extend(
                [
                    _ev(
                        "cancellation",
                        c.id,
                        "supplier_credit_note",
                        c.supplier_credit_note,
                        "cancellations",
                    ),
                    _ev("cancellation", c.id, "refund_settled", c.refund_settled, "cancellations"),
                ]
            )

    wallet_settled = any(p.status == "Completed" for p in refund_rows) or any(
        c.refund_settled for c in cancel_rows
    )
    has_pending_refund = any(p.status == "Pending" for p in refund_rows)
    missing_refund_record = len(refund_rows) == 0

    return {
        "booking_id": booking_id,
        "refund_payments": refund_payments,
        "supplier_credit_notes": credit_notes,
        "wallet_settled": wallet_settled,
        "has_pending_refund": has_pending_refund,
        "missing_refund_record": missing_refund_record,
    }, evidence


def get_cancellation_details(
    db: Session,
    booking_id: str | None,
    *,
    limit: int = DEFAULT_CANCELLATION_LIMIT,
) -> tuple[list[dict[str, Any]], list[InvestigationEvidence]]:
    """Retrieve cancellation records with LCD deadline comparison and credit-note status."""
    if not booking_id:
        return [], []

    booking = db.get(Booking, booking_id)
    lcd_dt = ensure_utc(booking.last_cancellation_date) if booking else None

    stmt = (
        select(Cancellation)
        .where(Cancellation.booking_id == booking_id)
        .order_by(Cancellation.requested_at.asc(), Cancellation.id.asc())
        .limit(limit)
    )
    rows = db.scalars(stmt).all()

    results: list[dict[str, Any]] = []
    evidence: list[InvestigationEvidence] = []
    for c in rows:
        req_dt = ensure_utc(c.requested_at)
        requested_before_lcd = (
            req_dt <= lcd_dt if (req_dt is not None and lcd_dt is not None) else None
        )
        results.append(
            {
                "cancellation_id": c.id,
                "booking_id": c.booking_id,
                "status": c.status,
                "reason": c.reason,
                "cancellation_penalty": str(c.cancellation_penalty),
                "refund_amount": str(c.refund_amount),
                "supplier_credit_note": c.supplier_credit_note,
                "refund_settled": c.refund_settled,
                "requested_at": format_iso_utc(c.requested_at),
                "approved_at": format_iso_utc(c.approved_at),
                "applicable_lcd": format_iso_utc(lcd_dt),
                "requested_before_lcd": requested_before_lcd,
            }
        )
        evidence.extend(
            [
                _ev("cancellation", c.id, "status", c.status, "cancellations"),
                _ev(
                    "cancellation",
                    c.id,
                    "cancellation_penalty",
                    str(c.cancellation_penalty),
                    "cancellations",
                ),
                _ev("cancellation", c.id, "refund_amount", str(c.refund_amount), "cancellations"),
                _ev(
                    "cancellation",
                    c.id,
                    "supplier_credit_note",
                    c.supplier_credit_note,
                    "cancellations",
                ),
                _ev("cancellation", c.id, "refund_settled", c.refund_settled, "cancellations"),
            ]
        )

    return results, evidence


def get_supplier_information(
    db: Session,
    *,
    booking_id: str | None = None,
    supplier_id: str | None = None,
) -> tuple[dict[str, Any] | None, list[InvestigationEvidence]]:
    """Retrieve supplier contact details, SLA response hours, and booking confirmation status."""
    booking: Booking | None = None
    supplier: Supplier | None = None

    if booking_id:
        booking = db.scalars(
            select(Booking)
            .where(Booking.id == booking_id)
            .options(joinedload(Booking.supplier), selectinload(Booking.cancellations))
        ).unique().one_or_none()
        if booking is not None:
            supplier = booking.supplier
    elif supplier_id:
        supplier = db.get(Supplier, supplier_id)

    if supplier is None:
        return None, []

    credit_notes = (
        [c.supplier_credit_note for c in booking.cancellations if c.supplier_credit_note]
        if booking
        else []
    )
    info: dict[str, Any] = {
        "supplier_id": supplier.id,
        "name": supplier.name,
        "supplier_type": supplier.supplier_type,
        "region": supplier.region,
        "support_email": supplier.support_email,
        "finance_email": supplier.finance_email,
        "sla_response_hours": supplier.sla_response_hours,
        "booking_confirmation_code": booking.confirmation_code if booking else None,
        "booking_pnr_synced": booking.pnr_synced if booking else None,
        "credit_notes": credit_notes,
    }
    evidence = [
        _ev("supplier", supplier.id, "name", supplier.name, "suppliers"),
        _ev("supplier", supplier.id, "supplier_type", supplier.supplier_type, "suppliers"),
        _ev("supplier", supplier.id, "support_email", supplier.support_email, "suppliers"),
        _ev(
            "supplier",
            supplier.id,
            "sla_response_hours",
            supplier.sla_response_hours,
            "suppliers",
        ),
    ]
    return info, evidence


def get_supplier_conversations(
    db: Session,
    ticket_id: str,
    *,
    limit: int = DEFAULT_CONVERSATION_LIMIT,
) -> tuple[list[dict[str, Any]], list[InvestigationEvidence]]:
    """Retrieve supplier side threads & supplier-visible messages only (excludes internal notes)."""
    stmt = (
        select(SideThread)
        .where(
            SideThread.ticket_id == ticket_id,
            SideThread.thread_type == "supplier",
        )
        .options(
            joinedload(SideThread.supplier),
            selectinload(SideThread.recipients),
            selectinload(SideThread.messages),
        )
        .order_by(SideThread.created_at.asc(), SideThread.id.asc())
        .limit(10)
    )
    threads = db.scalars(stmt).unique().all()

    results: list[dict[str, Any]] = []
    evidence: list[InvestigationEvidence] = []

    for thread in threads:
        # Strictly include supplier-visibility messages only; never expose internal ops notes.
        supplier_msgs = [m for m in thread.messages if m.visibility == "supplier"][:limit]
        last_msg = supplier_msgs[-1] if supplier_msgs else None
        awaiting_supplier_response = (
            last_msg is not None and last_msg.sender_role.lower() != "supplier"
        )

        results.append(
            {
                "side_thread_id": thread.id,
                "supplier_name": thread.supplier.name if thread.supplier else None,
                "subject": thread.subject,
                "status": thread.status,
                "preserve_recipients_on_transfer": thread.preserve_recipients_on_transfer,
                "recipients": [r.email for r in thread.recipients],
                "message_count": len(supplier_msgs),
                "awaiting_supplier_response": awaiting_supplier_response,
                "messages": [
                    {
                        "message_id": m.id,
                        "sender_name": m.sender_name,
                        "sender_role": m.sender_role,
                        "content": m.content,
                        "created_at": format_iso_utc(m.created_at),
                    }
                    for m in supplier_msgs
                ],
            }
        )
        evidence.append(_ev("side_thread", thread.id, "status", thread.status, "side_threads"))
        evidence.append(
            _ev(
                "side_thread",
                thread.id,
                "awaiting_supplier_response",
                awaiting_supplier_response,
                "side_threads",
            )
        )
        for m in supplier_msgs:
            evidence.append(_ev("message", m.id, "sender_role", m.sender_role, "messages"))

    return results, evidence


def detect_duplicate_payments(
    db: Session,
    booking_id: str | None,
    *,
    limit: int = DEFAULT_PAYMENT_LIMIT,
) -> tuple[dict[str, Any], list[InvestigationEvidence]]:
    """Deterministically detect explicit or amount/currency-matched duplicate charges."""
    if not booking_id:
        return {
            "booking_id": None,
            "duplicate_detected": False,
            "flagged_duplicate_ids": [],
            "suspected_duplicate_groups": [],
            "charge_count": 0,
        }, []

    stmt = (
        select(Payment)
        .where(Payment.booking_id == booking_id, Payment.payment_type == "Charge")
        .order_by(Payment.created_at.asc(), Payment.id.asc())
        .limit(limit)
    )
    charges = db.scalars(stmt).all()

    flagged_ids: list[str] = []
    evidence: list[InvestigationEvidence] = []
    active_by_amount: dict[tuple[str, str], list[Payment]] = defaultdict(list)

    for p in charges:
        if p.is_duplicate or p.status == "Duplicate":
            flagged_ids.append(p.id)
            evidence.append(_ev("payment", p.id, "is_duplicate", p.is_duplicate, "payments"))
            evidence.append(_ev("payment", p.id, "status", p.status, "payments"))
        if p.status in {"Completed", "Duplicate", "Pending"}:
            active_by_amount[(str(p.amount), p.currency)].append(p)

    suspected_groups: list[dict[str, Any]] = []
    for (amount_str, currency), group in active_by_amount.items():
        if len(group) > 1:
            ids = [p.id for p in group]
            refs = [p.external_reference for p in group if p.external_reference]
            suspected_groups.append(
                {
                    "amount": amount_str,
                    "currency": currency,
                    "payment_ids": ids,
                    "external_references": refs,
                }
            )
            for p in group:
                if p.id not in flagged_ids and p.status == "Duplicate":
                    flagged_ids.append(p.id)
                evidence.append(
                    _ev("payment", p.id, "amount", f"{p.amount} {p.currency}", "payments")
                )

    duplicate_detected = bool(flagged_ids or suspected_groups)
    return {
        "booking_id": booking_id,
        "duplicate_detected": duplicate_detected,
        "flagged_duplicate_ids": dedupe_preserve_order(flagged_ids),
        "suspected_duplicate_groups": suspected_groups,
        "charge_count": len(charges),
    }, evidence


def compare_refund_and_payment_amounts(
    db: Session,
    booking_id: str | None,
) -> tuple[dict[str, Any], list[InvestigationEvidence]]:
    """Compare total charges, duplicate captures, cancellation expected refunds, and settled refunds."""
    if not booking_id:
        return {
            "booking_id": None,
            "total_charged": "0.00",
            "duplicate_charged": "0.00",
            "expected_refund_from_cancellation": "0.00",
            "total_cancellation_penalty": "0.00",
            "refund_recorded_total": "0.00",
            "refund_settled_total": "0.00",
            "refund_pending_total": "0.00",
            "discrepancy_detected": False,
            "discrepancy_reasons": [],
        }, []

    payments = db.scalars(
        select(Payment).where(Payment.booking_id == booking_id).limit(DEFAULT_PAYMENT_LIMIT)
    ).all()
    cancellations = db.scalars(
        select(Cancellation)
        .where(Cancellation.booking_id == booking_id)
        .limit(DEFAULT_CANCELLATION_LIMIT)
    ).all()

    total_charged = Decimal("0.00")
    duplicate_charged = Decimal("0.00")
    refund_recorded = Decimal("0.00")
    refund_settled = Decimal("0.00")
    refund_pending = Decimal("0.00")
    currency = payments[0].currency if payments else "USD"

    for p in payments:
        if p.payment_type == "Charge":
            if p.status in {"Completed", "Duplicate"}:
                total_charged += p.amount
            if p.is_duplicate or p.status == "Duplicate":
                duplicate_charged += p.amount
        elif p.payment_type in {"Refund", "Wallet Credit"}:
            refund_recorded += p.amount
            if p.status == "Completed":
                refund_settled += p.amount
            elif p.status == "Pending":
                refund_pending += p.amount

    expected_refund = sum((c.refund_amount for c in cancellations), Decimal("0.00"))
    total_penalty = sum((c.cancellation_penalty for c in cancellations), Decimal("0.00"))

    discrepancy_reasons: list[str] = []
    if duplicate_charged > Decimal("0.00") and refund_settled < duplicate_charged:
        discrepancy_reasons.append(
            f"Duplicate charge of {duplicate_charged} {currency} has not been refunded or reversed."
        )
    if expected_refund > Decimal("0.00") and refund_recorded == Decimal("0.00"):
        discrepancy_reasons.append(
            f"Cancellation expects refund of {expected_refund} {currency}, but no refund payment record exists."
        )
    elif expected_refund > Decimal("0.00") and refund_settled < expected_refund:
        discrepancy_reasons.append(
            f"Expected refund ({expected_refund} {currency}) is not yet settled "
            f"(settled: {refund_settled} {currency}, pending: {refund_pending} {currency})."
        )
    if total_penalty > Decimal("0.00") and any(
        c.status in {"Penalized", "Waiver Requested"} for c in cancellations
    ):
        discrepancy_reasons.append(
            f"Cancellation penalty of {total_penalty} {currency} is currently under penalty/waiver review."
        )

    evidence: list[InvestigationEvidence] = []
    for p in payments:
        evidence.append(_ev("payment", p.id, "amount", f"{p.amount} {p.currency}", "payments"))
        evidence.append(_ev("payment", p.id, "status", p.status, "payments"))
    for c in cancellations:
        evidence.append(_ev("cancellation", c.id, "refund_amount", str(c.refund_amount), "cancellations"))
        evidence.append(_ev("cancellation", c.id, "refund_settled", c.refund_settled, "cancellations"))

    return {
        "booking_id": booking_id,
        "currency": currency,
        "total_charged": str(total_charged),
        "duplicate_charged": str(duplicate_charged),
        "expected_refund_from_cancellation": str(expected_refund),
        "total_cancellation_penalty": str(total_penalty),
        "refund_recorded_total": str(refund_recorded),
        "refund_settled_total": str(refund_settled),
        "refund_pending_total": str(refund_pending),
        "discrepancy_detected": len(discrepancy_reasons) > 0,
        "discrepancy_reasons": discrepancy_reasons,
    }, evidence


def plan_investigation_areas(
    intent_output: IntentClassificationOutput,
) -> list[FindingArea]:
    """Select only the investigation areas relevant to the classified intent."""
    intent = intent_output.intent
    mapping: dict[IntentCategory, list[FindingArea]] = {
        IntentCategory.REFUND: [
            FindingArea.BOOKING,
            FindingArea.CANCELLATION,
            FindingArea.PAYMENT,
            FindingArea.SUPPLIER,
        ],
        IntentCategory.DUPLICATE_PAYMENT: [
            FindingArea.PAYMENT,
            FindingArea.BOOKING,
        ],
        IntentCategory.BOOKING_CONFIRMATION: [
            FindingArea.BOOKING,
            FindingArea.SUPPLIER,
        ],
        IntentCategory.CANCELLATION: [
            FindingArea.BOOKING,
            FindingArea.CANCELLATION,
            FindingArea.PAYMENT,
            FindingArea.SUPPLIER,
        ],
        IntentCategory.HOTEL_RESERVATION: [
            FindingArea.BOOKING,
            FindingArea.SUPPLIER,
        ],
        IntentCategory.BOOKING_MODIFICATION: [
            FindingArea.BOOKING,
            FindingArea.SUPPLIER,
        ],
        IntentCategory.SUPPLIER_ISSUE: [
            FindingArea.BOOKING,
            FindingArea.SUPPLIER,
        ],
        IntentCategory.GENERAL_TRAVEL_SUPPORT: [
            FindingArea.BOOKING,
        ],
    }
    areas = list(mapping.get(intent, [FindingArea.BOOKING]))
    if (
        intent == IntentCategory.GENERAL_TRAVEL_SUPPORT
        and intent_output.extracted_entities.payment_reference
        and FindingArea.PAYMENT not in areas
    ):
        areas.append(FindingArea.PAYMENT)
    return areas


def _dedupe_evidence(items: list[InvestigationEvidence]) -> list[InvestigationEvidence]:
    seen: set[tuple[str, str, str, str, str]] = set()
    unique: list[InvestigationEvidence] = []
    for item in items:
        key = (
            item.record_type,
            item.record_id,
            item.field,
            item.observed_value,
            item.source_table,
        )
        if key not in seen:
            seen.add(key)
            unique.append(item)
    return unique


def run_targeted_investigation_tools(
    db: Session,
    ticket: Ticket,
    context_output: ContextKeeperOutput,
    intent_output: IntentClassificationOutput,
    *,
    include_supplier_messages: bool = True,
) -> InvestigationBundle:
    """Execute only the SQLAlchemy tools relevant to the ticket's classified intent."""
    planned_areas = plan_investigation_areas(intent_output)

    # Resolve booking_id from DB-linked ticket or verified extracted entity
    booking_id = ticket.booking_id or intent_output.extracted_entities.booking_id

    executed_tools: list[str] = []
    evidence: list[InvestigationEvidence] = []
    missing_info: list[str] = list(context_output.missing_information)
    discrepancies: list[str] = []
    pending_items: list[str] = []

    booking_details: dict[str, Any] | None = None
    payment_history: list[dict[str, Any]] = []
    refund_details: dict[str, Any] | None = None
    dup_check: dict[str, Any] | None = None
    refund_comparison: dict[str, Any] | None = None
    cancellation_details: list[dict[str, Any]] = []
    supplier_info: dict[str, Any] | None = None
    supplier_conversations: list[dict[str, Any]] = []

    if FindingArea.BOOKING in planned_areas:
        executed_tools.append("get_booking_details")
        booking_details, ev = get_booking_details(db, booking_id)
        evidence.extend(ev)
        if booking_details is None:
            missing_info.append(
                "No matching booking record was found in PostgreSQL for this ticket."
            )
        else:
            if not booking_details["confirmation_code"]:
                missing_info.append("Booking confirmation code is missing.")
            if not booking_details["pnr_synced"]:
                discrepancies.append("Booking PNR is not synced with the supplier PMS.")

    if FindingArea.PAYMENT in planned_areas:
        executed_tools.append("get_payment_history")
        payment_history, ev = get_payment_history(db, booking_id)
        evidence.extend(ev)
        if not payment_history:
            missing_info.append("No payment transaction records were found for this booking.")

        if intent_output.intent == IntentCategory.DUPLICATE_PAYMENT:
            executed_tools.append("detect_duplicate_payments")
            dup_check, ev = detect_duplicate_payments(db, booking_id)
            evidence.extend(ev)
            if dup_check["duplicate_detected"]:
                discrepancies.append(
                    f"Duplicate charge(s) detected: {', '.join(dup_check['flagged_duplicate_ids'] or ['amount match'])}."
                )

        if intent_output.intent in {IntentCategory.REFUND, IntentCategory.CANCELLATION}:
            executed_tools.append("get_refund_details")
            refund_details, ev = get_refund_details(db, booking_id)
            evidence.extend(ev)
            if refund_details["missing_refund_record"]:
                missing_info.append("No refund or wallet credit payment record exists for this booking.")
            if refund_details["has_pending_refund"]:
                pending_items.append("Refund payment is recorded as Pending settlement.")

        if intent_output.intent in {
            IntentCategory.REFUND,
            IntentCategory.CANCELLATION,
            IntentCategory.DUPLICATE_PAYMENT,
        }:
            executed_tools.append("compare_refund_and_payment_amounts")
            refund_comparison, ev = compare_refund_and_payment_amounts(db, booking_id)
            evidence.extend(ev)
            if refund_comparison["discrepancy_detected"]:
                discrepancies.extend(refund_comparison["discrepancy_reasons"])

    if FindingArea.CANCELLATION in planned_areas:
        executed_tools.append("get_cancellation_details")
        cancellation_details, ev = get_cancellation_details(db, booking_id)
        evidence.extend(ev)
        if not cancellation_details:
            missing_info.append("No cancellation record exists in PostgreSQL for this booking.")
        else:
            for c in cancellation_details:
                if c["status"] in {"Requested", "Waiver Requested"}:
                    pending_items.append(
                        f"Cancellation {c['cancellation_id']} is currently in '{c['status']}' status."
                    )
                if c["status"] == "Approved" and not c["refund_settled"]:
                    pending_items.append(
                        f"Cancellation {c['cancellation_id']} is approved, but refund settlement is still pending."
                    )

    if FindingArea.SUPPLIER in planned_areas:
        executed_tools.append("get_supplier_information")
        supplier_info, ev = get_supplier_information(db, booking_id=booking_id)
        evidence.extend(ev)
        if supplier_info is None:
            missing_info.append("Supplier record could not be resolved for this ticket.")

        if include_supplier_messages:
            executed_tools.append("get_supplier_conversations")
            supplier_conversations, ev = get_supplier_conversations(db, ticket.id)
            evidence.extend(ev)
            for conv in supplier_conversations:
                if conv["awaiting_supplier_response"]:
                    pending_items.append(
                        f"Supplier side thread {conv['side_thread_id']} is awaiting a supplier reply."
                    )

    return InvestigationBundle(
        ticket_id=ticket.id,
        intent=intent_output.intent.value,
        priority=intent_output.priority.value,
        booking_id=booking_id,
        planned_areas=planned_areas,
        executed_tools=executed_tools,
        booking_details=booking_details,
        payment_history=payment_history,
        refund_details=refund_details,
        duplicate_payment_check=dup_check,
        refund_payment_comparison=refund_comparison,
        cancellation_details=cancellation_details,
        supplier_information=supplier_info,
        supplier_conversations=supplier_conversations,
        grounded_evidence=_dedupe_evidence(evidence),
        detected_missing_information=dedupe_preserve_order(missing_info),
        deterministic_discrepancies=dedupe_preserve_order(discrepancies),
        deterministic_pending_items=dedupe_preserve_order(pending_items),
    )


def build_investigation_tools(db: Session) -> list[StructuredTool]:
    """Wrap all 8 read-only SQLAlchemy investigation functions as LangChain StructuredTools."""

    def _booking(booking_id: str) -> dict[str, Any]:
        data, ev = get_booking_details(db, booking_id)
        return {"booking": data, "evidence": [e.model_dump() for e in ev]}

    def _payments(booking_id: str) -> dict[str, Any]:
        data, ev = get_payment_history(db, booking_id)
        return {"payments": data, "evidence": [e.model_dump() for e in ev]}

    def _refunds(booking_id: str) -> dict[str, Any]:
        data, ev = get_refund_details(db, booking_id)
        return {"refunds": data, "evidence": [e.model_dump() for e in ev]}

    def _cancellations(booking_id: str) -> dict[str, Any]:
        data, ev = get_cancellation_details(db, booking_id)
        return {"cancellations": data, "evidence": [e.model_dump() for e in ev]}

    def _supplier(booking_id: str) -> dict[str, Any]:
        data, ev = get_supplier_information(db, booking_id=booking_id)
        return {"supplier": data, "evidence": [e.model_dump() for e in ev]}

    def _supplier_convos(ticket_id: str) -> dict[str, Any]:
        data, ev = get_supplier_conversations(db, ticket_id)
        return {"conversations": data, "evidence": [e.model_dump() for e in ev]}

    def _duplicates(booking_id: str) -> dict[str, Any]:
        data, ev = detect_duplicate_payments(db, booking_id)
        return {"duplicate_check": data, "evidence": [e.model_dump() for e in ev]}

    def _compare(booking_id: str) -> dict[str, Any]:
        data, ev = compare_refund_and_payment_amounts(db, booking_id)
        return {"comparison": data, "evidence": [e.model_dump() for e in ev]}

    return [
        StructuredTool.from_function(
            func=_booking,
            name="get_booking_details",
            description="Retrieve read-only booking status, dates, LCD cutoff, confirmation, and supplier summary.",
        ),
        StructuredTool.from_function(
            func=_payments,
            name="get_payment_history",
            description="Retrieve payment transaction history for a booking_id.",
        ),
        StructuredTool.from_function(
            func=_refunds,
            name="get_refund_details",
            description="Retrieve refund/wallet-credit payments and supplier credit notes for a booking_id.",
        ),
        StructuredTool.from_function(
            func=_cancellations,
            name="get_cancellation_details",
            description="Retrieve cancellation records and LCD deadline comparison for a booking_id.",
        ),
        StructuredTool.from_function(
            func=_supplier,
            name="get_supplier_information",
            description="Retrieve supplier contact, SLA hours, confirmation status, and credit notes.",
        ),
        StructuredTool.from_function(
            func=_supplier_convos,
            name="get_supplier_conversations",
            description="Retrieve supplier side-thread conversations for a ticket_id (excluding internal notes).",
        ),
        StructuredTool.from_function(
            func=_duplicates,
            name="detect_duplicate_payments",
            description="Detect explicit or amount-matched duplicate payment charges for a booking_id.",
        ),
        StructuredTool.from_function(
            func=_compare,
            name="compare_refund_and_payment_amounts",
            description="Compare total charged amounts, duplicate captures, cancellation refunds, and settled refunds.",
        ),
    ]
