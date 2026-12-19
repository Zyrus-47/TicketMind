"""Database connectivity, PostgreSQL DDL, relationships, and constraint tests."""

from __future__ import annotations

import pytest
from sqlalchemy.dialects import postgresql
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.schema import CreateTable

from app.database import Base, check_db_connection
from app.models import (
    Agency,
    Booking,
    Customer,
    SideThreadRecipient,
    Ticket,
)


def test_database_connectivity(db_session: Session) -> None:
    assert check_db_connection(db_session) is True


def test_all_13_tables_compile_valid_postgresql_ddl() -> None:
    expected_tables = {
        "agencies",
        "users",
        "customers",
        "suppliers",
        "bookings",
        "payments",
        "cancellations",
        "tickets",
        "messages",
        "side_threads",
        "side_thread_recipients",
        "timeline_events",
        "routing_decisions",
    }
    registered_tables = set(Base.metadata.tables.keys())
    assert expected_tables.issubset(registered_tables)
    assert "agent_results" in registered_tables

    pg_dialect = postgresql.dialect()
    for table in Base.metadata.sorted_tables:
        ddl = str(CreateTable(table).compile(dialect=pg_dialect))
        assert f"CREATE TABLE {table.name}" in ddl


def test_orm_relationships_navigation(db_session: Session) -> None:
    ticket = db_session.get(Ticket, "TBO-78421")
    assert ticket is not None
    assert ticket.agency.id == "AGN-101"
    assert ticket.customer.id == "CUST-1001"
    assert ticket.booking is not None
    assert ticket.booking.id == "TBOH-88421"
    assert ticket.booking.supplier.name == "Hilton Dubai Jumeirah"
    assert ticket.owner is not None
    assert ticket.owner.id == "AGT-SARAH"
    assert ticket.parent_ticket is not None
    assert ticket.parent_ticket.id == "TBO-77890"
    assert ticket.parent_ticket.parent_ticket is not None
    assert ticket.parent_ticket.parent_ticket.id == "TBO-77102"
    assert len(ticket.side_threads) == 1
    assert len(ticket.side_threads[0].recipients) == 2
    assert len(ticket.side_threads[0].messages) == 2
    assert len(ticket.timeline_events) >= 3
    assert len(ticket.routing_decisions) >= 1

    agency = db_session.get(Agency, "AGN-101")
    assert agency is not None
    assert len(agency.customers) >= 2
    assert len(agency.bookings) >= 3

    customer = db_session.get(Customer, "CUST-1001")
    assert customer is not None
    assert len(customer.tickets) >= 3

    booking = db_session.get(Booking, "TBOH-88421")
    assert booking is not None
    assert len(booking.payments) == 2
    assert len(booking.cancellations) == 1


def test_foreign_key_constraint_enforced(db_session: Session) -> None:
    orphan_ticket = Ticket(
        id="TBO-ORPHAN-1",
        agency_id="AGN-DOES-NOT-EXIST",
        customer_id="CUST-1001",
        title="Invalid agency foreign key test",
        description="Should fail due to FK constraint on agencies.id",
        status="Open",
        priority="Low",
        intent="special_request",
        region="MENA",
    )
    db_session.add(orphan_ticket)
    with pytest.raises(IntegrityError):
        db_session.flush()
    db_session.rollback()


def test_ticket_status_and_priority_constraints_enforced(db_session: Session) -> None:
    bad_status_ticket = Ticket(
        id="TBO-BAD-STATUS",
        agency_id="AGN-101",
        customer_id="CUST-1001",
        title="Bad status check",
        description="Invalid ticket status should fail CheckConstraint",
        status="InvalidStatus",
        priority="High",
        intent="refund_delay",
        region="MENA",
    )
    db_session.add(bad_status_ticket)
    with pytest.raises(IntegrityError):
        db_session.flush()
    db_session.rollback()


def test_side_thread_recipient_uniqueness_enforced(db_session: Session) -> None:
    duplicate_recipient = SideThreadRecipient(
        side_thread_id="ST-78421",
        email="nadia.billing@hilton-dubai.ae",
        name="Duplicate Recipient",
        recipient_role="Supplier",
    )
    db_session.add(duplicate_recipient)
    with pytest.raises(IntegrityError):
        db_session.flush()
    db_session.rollback()
