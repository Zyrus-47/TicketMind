"""Unit and integration tests for Agent 1 — Context Keeper (mocked LLM, real DB tools)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy.orm import Session

from app.agents.context_keeper.agent import ContextKeeperAgent
from app.agents.context_keeper.schemas import ContextKeeperLLMOutput
from app.agents.context_keeper.tools import (
    build_context_keeper_tools,
    collect_context_bundle,
    get_booking_context,
    get_customer_info,
    get_previous_conversations,
    get_related_tickets,
)
from app.models import Message, Ticket


class _MockStructuredRunnable:
    def __init__(self, response: Any) -> None:
        self._response = response
        self.invocations: list[Any] = []

    def invoke(self, messages: Any) -> Any:
        self.invocations.append(messages)
        if isinstance(self._response, Exception):
            raise self._response
        return self._response


class MockChatLLM:
    def __init__(self, response: Any, model: str = "mock-gemini-2.5-flash") -> None:
        self.model = model
        self._runnable = _MockStructuredRunnable(response)

    def with_structured_output(self, _schema: Any) -> _MockStructuredRunnable:
        return self._runnable


def test_context_tools_retrieve_customer_and_booking_context(db_session: Session) -> None:
    customer_info = get_customer_info(db_session, "CUST-1001")
    assert customer_info is not None
    assert customer_info.full_name == "Tariq Al-Mansoor"
    assert customer_info.agency_name == "Global Travel Co."
    assert customer_info.total_bookings >= 3

    booking_ctx = get_booking_context(db_session, "TBOH-88421")
    assert booking_ctx is not None
    assert booking_ctx.status == "Cancelled"
    assert booking_ctx.supplier is not None
    assert booking_ctx.supplier.name == "Hilton Dubai Jumeirah"
    assert booking_ctx.check_in_date is not None
    assert booking_ctx.last_cancellation_date is not None
    assert len(booking_ctx.payments) == 2
    assert len(booking_ctx.cancellations) == 1


def test_related_tickets_excludes_current_and_sorts_chronologically(db_session: Session) -> None:
    ticket = db_session.get(Ticket, "TBO-78421")
    assert ticket is not None

    related = get_related_tickets(db_session, ticket)
    related_ids = [rt.ticket_id for rt in related]

    assert "TBO-78421" not in related_ids
    assert "TBO-77102" in related_ids
    assert "TBO-77890" in related_ids
    # Chronological order: TBO-77102 (9d ago) must appear before TBO-77890 (4d ago)
    assert related_ids.index("TBO-77102") < related_ids.index("TBO-77890")
    timestamps = [rt.created_at for rt in related if rt.created_at]
    assert timestamps == sorted(timestamps)


def test_previous_conversations_respect_visibility_rules(db_session: Session) -> None:
    now = datetime.now(timezone.utc)
    # Seed both an external message and an internal note on historical ticket TBO-77890
    db_session.add_all(
        [
            Message(
                id="MSG-HIST-EXT-1",
                ticket_id="TBO-77890",
                sender_customer_id="CUST-1001",
                sender_name="Tariq Al-Mansoor",
                sender_role="Agency Requester",
                visibility="external",
                content="Following up on missing $4,850 refund for TBOH-88421.",
                created_at=now - timedelta(days=4),
            ),
            Message(
                id="MSG-HIST-INT-1",
                ticket_id="TBO-77890",
                sender_user_id="AGT-OMAR",
                sender_name="Omar Al-Farsi",
                sender_role="Ops Agent",
                visibility="internal",
                content="CONFIDENTIAL INTERNAL NOTE: Treasury batch stalled due to bank code mismatch.",
                created_at=now - timedelta(days=3, hours=22),
            ),
        ]
    )
    db_session.commit()

    internal_view = get_previous_conversations(db_session, ["TBO-77890"], include_internal=True)
    assert len(internal_view) == 2
    assert {m.visibility for m in internal_view} == {"external", "internal"}

    external_view = get_previous_conversations(db_session, ["TBO-77890"], include_internal=False)
    assert len(external_view) == 1
    assert external_view[0].visibility == "external"
    assert "CONFIDENTIAL INTERNAL NOTE" not in external_view[0].content


def test_context_keeper_agent_grounds_ids_and_handles_missing_information(db_session: Session) -> None:
    # 1. Existing repeat-contact ticket with pending refund
    ticket = db_session.get(Ticket, "TBO-78421")
    assert ticket is not None

    mock_llm = MockChatLLM(
        ContextKeeperLLMOutput(
            customer_summary="Tariq Al-Mansoor (VIP) at Platinum agency Global Travel Co. (MENA).",
            booking_summary="Booking TBOH-88421 at Hilton Dubai Jumeirah is Cancelled ($4,850 USD) with credit note CN-44912.",
            previous_issue_summary="Prior tickets TBO-77102 and TBO-77890 were closed before wallet settlement completed.",
            important_context=["3rd repeat contact", "LCD cutoff in 6 hours", "Credit note CN-44912 issued"],
            missing_information=["Treasury settlement batch ETA"],
        )
    )
    agent = ContextKeeperAgent(llm=mock_llm)
    output, model_name, _bundle = agent.run(db_session, ticket)

    assert model_name == "mock-gemini-2.5-flash"
    assert output.ticket_id == "TBO-78421"
    assert output.repeat_contact is True
    assert "TBO-78421" not in output.related_ticket_ids
    assert "TBO-77102" in output.related_ticket_ids
    assert "TBO-77890" in output.related_ticket_ids
    assert len(output.missing_information) >= 1

    # 2. Ticket with no booking linked -> missing_information deterministically captured
    no_booking_ticket = Ticket(
        id="TBO-NO-BKG-1",
        agency_id="AGN-105",
        customer_id="CUST-1010",
        booking_id=None,
        title="General billing question without booking reference",
        description="Please clarify how agency wallet refunds appear on monthly statements.",
        status="Open",
        priority="Low",
        intent="special_request",
        region="LATAM",
    )
    db_session.add(no_booking_ticket)
    db_session.commit()

    bundle = collect_context_bundle(db_session, no_booking_ticket)
    assert bundle.booking_context is None
    assert any("No booking_id is linked" in item for item in bundle.detected_missing_information)


def test_context_keeper_langchain_tools_callable(db_session: Session) -> None:
    tools = {t.name: t for t in build_context_keeper_tools(db_session, include_internal=False)}
    assert set(tools.keys()) == {
        "get_customer_info",
        "get_related_tickets",
        "get_previous_conversations",
        "get_booking_context",
    }
    customer_data = tools["get_customer_info"].invoke({"customer_id": "CUST-1001"})
    assert customer_data["customer_id"] == "CUST-1001"

    related_data = tools["get_related_tickets"].invoke({"ticket_id": "TBO-78421"})
    assert all(item["ticket_id"] != "TBO-78421" for item in related_data)
