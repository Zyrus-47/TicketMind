"""Unit and integration tests for Agent 2 — Intent Classification (mocked LLM, real DB verification)."""

from __future__ import annotations

from typing import Any

import pytest
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.agents.intent_classifier.agent import IntentClassifierAgent
from app.agents.intent_classifier.schemas import (
    ExtractedEntities,
    IntentCategory,
    IntentClassificationLLMOutput,
    IntentClassificationOutput,
    ManualOverrideInput,
)
from app.agents.intent_classifier.tools import extract_text_candidates, verify_ticket_entities
from app.models import Ticket
from app.models.enums import TicketPriority


class _MockStructuredRunnable:
    def __init__(self, response: Any) -> None:
        self._response = response

    def invoke(self, _messages: Any) -> Any:
        if isinstance(self._response, Exception):
            raise self._response
        return self._response


class MockChatLLM:
    def __init__(self, response: Any, model: str = "mock-gemini-2.5-flash") -> None:
        self.model = model
        self._runnable = _MockStructuredRunnable(response)

    def with_structured_output(self, _schema: Any) -> _MockStructuredRunnable:
        return self._runnable


def test_booking_id_and_payment_reference_extraction_from_text() -> None:
    extracted = extract_text_candidates(
        "Duplicate payment on TBOH-91016 for CUST-1006",
        "Card charged twice via STRIPE-EU-91016-A and STRIPE-EU-91016-B before 2026-12-25.",
    )
    assert extracted["booking_ids"] == ["TBOH-91016"]
    assert extracted["customer_ids"] == ["CUST-1006"]
    assert "STRIPE-EU-91016-A" in extracted["payment_references"]
    assert "STRIPE-EU-91016-B" in extracted["payment_references"]
    assert "2026-12-25" in extracted["travel_dates"]


@pytest.mark.parametrize(
    ("ticket_id", "expected_intent", "expected_priority", "expected_booking_id"),
    [
        ("TBO-78421", IntentCategory.REFUND, TicketPriority.CRITICAL, "TBOH-88421"),
        ("TBO-78428", IntentCategory.BOOKING_CONFIRMATION, TicketPriority.CRITICAL, "TBOH-77304"),
        ("TBO-78440", IntentCategory.CANCELLATION, TicketPriority.MEDIUM, "TBOH-91015"),
        ("TBO-78442", IntentCategory.DUPLICATE_PAYMENT, TicketPriority.HIGH, "TBOH-91016"),
        ("TBO-78432", IntentCategory.HOTEL_RESERVATION, TicketPriority.MEDIUM, "TBOH-65118"),
    ],
)
def test_intent_classification_across_travel_scenarios(
    db_session: Session,
    ticket_id: str,
    expected_intent: IntentCategory,
    expected_priority: TicketPriority,
    expected_booking_id: str,
) -> None:
    ticket = db_session.get(Ticket, ticket_id)
    assert ticket is not None

    mock_llm = MockChatLLM(
        IntentClassificationLLMOutput(
            intent=expected_intent,
            confidence=0.93,
            priority=expected_priority,
            extracted_entities=ExtractedEntities(
                booking_id=expected_booking_id,
                supplier_name=ticket.booking.supplier.name if ticket.booking else None,
            ),
            reasoning_summary=f"Classified {ticket_id} as {expected_intent.value}.",
            requires_human_review=False,
        )
    )
    agent = IntentClassifierAgent(llm=mock_llm)
    output, _model, _bundle = agent.run(db_session, ticket)

    assert output.ticket_id == ticket_id
    assert output.intent == expected_intent
    assert output.priority == expected_priority
    assert output.extracted_entities.booking_id == expected_booking_id
    assert 0.0 <= output.confidence <= 1.0
    assert output.requires_human_review is False


def test_anti_hallucination_strips_invented_ids_and_enforces_priority_floor(db_session: Session) -> None:
    # TBO-78435 has check-in in 18h and LCD in 3h -> business priority floor MUST be Critical
    ticket = db_session.get(Ticket, "TBO-78435")
    assert ticket is not None

    mock_llm = MockChatLLM(
        IntentClassificationLLMOutput(
            intent=IntentCategory.CANCELLATION,
            confidence=0.62,  # below 0.75 threshold -> must trigger requires_human_review=True
            priority=TicketPriority.LOW,  # model under-predicted priority -> floor must elevate to Critical
            extracted_entities=ExtractedEntities(
                booking_id="TBOH-999999",  # hallucinated booking ID
                customer_id="CUST-FAKE-999",  # hallucinated customer ID
                payment_reference="PAY-INVENTED-123",  # hallucinated payment ref
                supplier_name="Fake Resort Hotel",  # hallucinated supplier
            ),
            reasoning_summary="Urgent LCD penalty waiver requested.",
            requires_human_review=False,
        )
    )
    agent = IntentClassifierAgent(llm=mock_llm)
    output, _model, _bundle = agent.run(db_session, ticket)

    assert output.extracted_entities.booking_id == "TBOH-99210"
    assert output.extracted_entities.customer_id is None
    assert output.extracted_entities.payment_reference is None
    assert output.extracted_entities.supplier_name == "Atlantis The Palm Dubai"
    assert output.priority == TicketPriority.CRITICAL
    assert output.requires_human_review is True


def test_manual_override_takes_precedence_over_ai_suggestion(db_session: Session) -> None:
    ticket = db_session.get(Ticket, "TBO-78432")
    assert ticket is not None

    mock_llm = MockChatLLM(
        IntentClassificationLLMOutput(
            intent=IntentCategory.GENERAL_TRAVEL_SUPPORT,
            confidence=0.68,
            priority=TicketPriority.LOW,
            extracted_entities=ExtractedEntities(booking_id="TBOH-65118"),
            reasoning_summary="Initial AI estimate.",
            requires_human_review=True,
        )
    )
    override = ManualOverrideInput(
        intent=IntentCategory.HOTEL_RESERVATION,
        priority=TicketPriority.HIGH,
        operator_name="Elena Rostova",
        reason="VIP connecting suite request requires elevated handling.",
    )
    agent = IntentClassifierAgent(llm=mock_llm)
    output, _model, _bundle = agent.run(db_session, ticket, manual_override=override)

    assert output.intent == IntentCategory.HOTEL_RESERVATION
    assert output.priority == TicketPriority.HIGH
    assert output.requires_human_review is False
    assert "Manual override by Elena Rostova" in output.reasoning_summary


def test_confidence_score_bounds_enforced_by_pydantic() -> None:
    with pytest.raises(ValidationError):
        IntentClassificationOutput(
            ticket_id="TBO-78421",
            intent=IntentCategory.REFUND,
            confidence=1.5,
            priority=TicketPriority.HIGH,
            reasoning_summary="Out of bounds confidence",
            requires_human_review=False,
        )

    with pytest.raises(ValidationError):
        IntentClassificationOutput(
            ticket_id="TBO-78421",
            intent=IntentCategory.REFUND,
            confidence=-0.1,
            priority=TicketPriority.HIGH,
            reasoning_summary="Negative confidence",
            requires_human_review=False,
        )


def test_unverified_booking_id_in_text_flags_human_review(db_session: Session) -> None:
    ticket = Ticket(
        id="TBO-UNVERIFIED-1",
        agency_id="AGN-101",
        customer_id="CUST-1001",
        booking_id=None,
        title="Missing confirmation for TBOH-555555",
        description="Customer claims booking TBOH-555555 was never confirmed.",
        status="Open",
        priority="Medium",
        intent="confirmation_missing",
        region="MENA",
    )
    db_session.add(ticket)
    db_session.commit()

    bundle = verify_ticket_entities(db_session, ticket)
    assert "TBOH-555555" in bundle.unverified_booking_ids

    mock_llm = MockChatLLM(
        IntentClassificationLLMOutput(
            intent=IntentCategory.BOOKING_CONFIRMATION,
            confidence=0.91,
            priority=TicketPriority.MEDIUM,
            extracted_entities=ExtractedEntities(booking_id="TBOH-555555"),
            reasoning_summary="Customer reports missing confirmation for unverified booking ID.",
            requires_human_review=False,
        )
    )
    output, _model, _ = IntentClassifierAgent(llm=mock_llm).run(db_session, ticket)
    assert output.requires_human_review is True
