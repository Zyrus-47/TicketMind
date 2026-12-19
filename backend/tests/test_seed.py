"""Seed data completeness, scenario coverage, and idempotency tests."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Booking, Cancellation, Message, Payment, SideThread, Ticket
from app.utils.seed import get_table_counts, seed_database


def test_seed_data_minimum_counts_and_diversity(db_session: Session) -> None:
    counts = get_table_counts(db_session)
    assert counts["agencies"] >= 5
    assert counts["users"] >= 8
    assert counts["customers"] >= 10
    assert counts["suppliers"] >= 6
    assert counts["bookings"] >= 20
    assert counts["payments"] >= 20
    assert counts["cancellations"] >= 5
    assert counts["tickets"] >= 15
    assert counts["side_threads"] >= 5
    assert counts["side_thread_recipients"] >= 10
    assert counts["messages"] >= 15
    assert counts["timeline_events"] >= 10
    assert counts["routing_decisions"] >= 5

    booking_statuses = set(db_session.scalars(select(Booking.status)).all())
    assert {"Confirmed", "Pending", "Cancelled", "Checked In", "Completed", "Sync Failed"}.issubset(
        booking_statuses
    )

    ticket_statuses = set(db_session.scalars(select(Ticket.status)).all())
    assert {"Open", "In Progress", "Pending", "Resolved", "Escalated"}.issubset(ticket_statuses)

    ticket_priorities = set(db_session.scalars(select(Ticket.priority)).all())
    assert {"Low", "Medium", "High", "Critical"}.issubset(ticket_priorities)


def test_seed_covers_all_six_required_travel_scenarios(db_session: Session) -> None:
    # 1. Customer requesting a booking cancellation
    cancel_req = db_session.get(Ticket, "TBO-78440")
    assert cancel_req is not None and cancel_req.intent == "booking_cancellation"
    assert db_session.get(Cancellation, "CAN-1002") is not None

    # 2. Refund not received after cancellation (with historical linked tickets)
    refund_delay = db_session.get(Ticket, "TBO-78421")
    assert refund_delay is not None and refund_delay.intent == "refund_delay"
    assert refund_delay.parent_ticket_id == "TBO-77890"
    pending_refund = db_session.get(Payment, "PAY-1002")
    assert pending_refund is not None and pending_refund.payment_type == "Refund"
    assert pending_refund.status == "Pending"

    # 3. Duplicate payment
    dup_ticket = db_session.get(Ticket, "TBO-78442")
    assert dup_ticket is not None and dup_ticket.intent == "duplicate_payment"
    dup_payment = db_session.get(Payment, "PAY-1009")
    assert dup_payment is not None and dup_payment.is_duplicate is True

    # 4. Booking confirmation not received
    no_conf_ticket = db_session.get(Ticket, "TBO-78428")
    assert no_conf_ticket is not None and no_conf_ticket.intent == "confirmation_missing"
    assert no_conf_ticket.booking is not None and no_conf_ticket.booking.confirmation_code is None

    # 5. Hotel reservation issue
    hotel_issue = db_session.get(Ticket, "TBO-78432")
    assert hotel_issue is not None and hotel_issue.intent == "hotel_issue"
    hotel_downgrade = db_session.get(Ticket, "TBO-78446")
    assert hotel_downgrade is not None and hotel_downgrade.status == "Escalated"

    # 6. Urgent action because check-in is approaching
    urgent_ticket = db_session.get(Ticket, "TBO-78435")
    assert urgent_ticket is not None and urgent_ticket.intent == "urgent_checkin"
    assert urgent_ticket.priority == "Critical"

    # Verify both internal notes and supplier side conversations exist
    visibilities = set(db_session.scalars(select(Message.visibility)).all())
    assert {"external", "internal", "supplier"}.issubset(visibilities)

    thread_types = set(db_session.scalars(select(SideThread.thread_type)).all())
    assert {"supplier", "internal"}.issubset(thread_types)


def test_seed_is_idempotent(db_session: Session) -> None:
    counts_first = get_table_counts(db_session)
    counts_second = seed_database(db_session, reset=False)
    assert counts_second == counts_first
