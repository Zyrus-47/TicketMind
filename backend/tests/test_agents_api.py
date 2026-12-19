"""API integration tests for Phase 2 agent endpoints, storage, and Gemini failure handling."""

from __future__ import annotations

from collections.abc import Generator
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.agents.context_keeper.schemas import ContextKeeperLLMOutput
from app.agents.intent_classifier.schemas import (
    ExtractedEntities,
    IntentCategory,
    IntentClassificationLLMOutput,
)
from app.database import get_db
from app.main import create_app
from app.models import Booking, Payment, Ticket
from app.models.enums import TicketPriority
from app.routers.agents import get_context_keeper_llm, get_intent_classifier_llm


class _MockStructuredRunnable:
    def __init__(self, response: Any) -> None:
        self._response = response
        self.call_count = 0

    def invoke(self, _messages: Any) -> Any:
        self.call_count += 1
        if isinstance(self._response, Exception):
            raise self._response
        return self._response


class MockChatLLM:
    def __init__(self, response: Any, model: str = "mock-gemini-2.5-flash") -> None:
        self.model = model
        self.runnable = _MockStructuredRunnable(response)

    def with_structured_output(self, _schema: Any) -> _MockStructuredRunnable:
        return self.runnable


def _build_client(
    db_session: Session,
    *,
    context_llm: Any = None,
    intent_llm: Any = None,
) -> TestClient:
    app = create_app()

    def _override_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_db
    if context_llm is not None:
        app.dependency_overrides[get_context_keeper_llm] = lambda: context_llm
    if intent_llm is not None:
        app.dependency_overrides[get_intent_classifier_llm] = lambda: intent_llm
    return TestClient(app)


def test_context_and_classify_endpoints_persist_results_without_mutating_core_records(
    db_session: Session,
) -> None:
    # Snapshot core records before running agents
    ticket_before = db_session.get(Ticket, "TBO-78421")
    booking_before = db_session.get(Booking, "TBOH-88421")
    payment_before = db_session.get(Payment, "PAY-1002")
    assert ticket_before and booking_before and payment_before
    orig_owner = ticket_before.owner_id
    orig_booking_status = booking_before.status
    orig_payment_status = payment_before.status

    context_mock = MockChatLLM(
        ContextKeeperLLMOutput(
            customer_summary="Tariq Al-Mansoor (VIP) under Platinum agency Global Travel Co.",
            booking_summary="Cancelled Hilton Dubai Jumeirah booking TBOH-88421 ($4,850 USD) with credit note CN-44912.",
            previous_issue_summary="Two prior tickets (TBO-77102, TBO-77890) tracked the same delayed refund.",
            important_context=["3rd contact on TBOH-88421", "Pending wallet refund PAY-1002"],
            missing_information=["Wallet credit confirmation timestamp"],
        )
    )
    intent_mock = MockChatLLM(
        IntentClassificationLLMOutput(
            intent=IntentCategory.REFUND,
            confidence=0.96,
            priority=TicketPriority.CRITICAL,
            extracted_entities=ExtractedEntities(
                booking_id="TBOH-88421",
                payment_reference="CN-44912",
                supplier_name="Hilton Dubai Jumeirah",
            ),
            reasoning_summary="Third follow-up for an unsettled $4,850 refund ahead of LCD cutoff.",
            requires_human_review=False,
        )
    )

    with _build_client(db_session, context_llm=context_mock, intent_llm=intent_mock) as client:
        # 1. Run Context Keeper
        ctx_resp = client.post("/api/agents/context/TBO-78421")
        assert ctx_resp.status_code == 200
        ctx_body = ctx_resp.json()
        assert ctx_body["ticket_id"] == "TBO-78421"
        assert ctx_body["repeat_contact"] is True
        assert "TBO-77102" in ctx_body["related_ticket_ids"]
        assert "TBO-77890" in ctx_body["related_ticket_ids"]

        # 2. Run Intent Classifier
        cls_resp = client.post("/api/agents/classify/TBO-78421")
        assert cls_resp.status_code == 200
        cls_body = cls_resp.json()
        assert cls_body["ticket_id"] == "TBO-78421"
        assert cls_body["intent"] == "Refund"
        assert cls_body["priority"] == "Critical"
        assert cls_body["confidence"] == 0.96
        assert cls_body["extracted_entities"]["booking_id"] == "TBOH-88421"

        assert context_mock.runnable.call_count == 1
        assert intent_mock.runnable.call_count == 1

        # 3. Retrieve stored results WITHOUT invoking LLMs again
        res_resp = client.get("/api/agents/results/TBO-78421")
        assert res_resp.status_code == 200
        res_body = res_resp.json()
        assert res_body["ticket_id"] == "TBO-78421"
        assert set(res_body["available_agents"]) == {"context_keeper", "intent_classifier"}
        assert res_body["context_keeper"]["output"]["ticket_id"] == "TBO-78421"
        assert res_body["intent_classifier"]["output"]["intent"] == "Refund"
        assert context_mock.runnable.call_count == 1
        assert intent_mock.runnable.call_count == 1

    # Verify agents did NOT alter ticket ownership, booking status, or payment records
    db_session.refresh(ticket_before)
    db_session.refresh(booking_before)
    db_session.refresh(payment_before)
    assert ticket_before.owner_id == orig_owner
    assert booking_before.status == orig_booking_status
    assert payment_before.status == orig_payment_status


def test_classify_endpoint_supports_manual_override(db_session: Session) -> None:
    intent_mock = MockChatLLM(
        IntentClassificationLLMOutput(
            intent=IntentCategory.SUPPLIER_ISSUE,
            confidence=0.81,
            priority=TicketPriority.MEDIUM,
            extracted_entities=ExtractedEntities(booking_id="TBOH-65118"),
            reasoning_summary="Supplier communication involved.",
            requires_human_review=False,
        )
    )
    with _build_client(db_session, intent_llm=intent_mock) as client:
        resp = client.post(
            "/api/agents/classify/TBO-78432",
            json={
                "manual_override": {
                    "intent": "Hotel Reservation",
                    "priority": "High",
                    "operator_name": "Sarah Jenkins",
                    "reason": "VIP suite guarantee",
                }
            },
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["intent"] == "Hotel Reservation"
        assert body["priority"] == "High"

        stored = client.get("/api/agents/results/TBO-78432").json()
        assert stored["intent_classifier"]["metadata"]["manual_override"]["intent"] == "Hotel Reservation"


def test_invalid_ticket_id_returns_404_on_all_agent_endpoints(client: TestClient) -> None:
    assert client.post("/api/agents/context/TBO-DOES-NOT-EXIST").status_code == 404
    assert client.post("/api/agents/classify/TBO-DOES-NOT-EXIST").status_code == 404
    assert client.get("/api/agents/results/TBO-DOES-NOT-EXIST").status_code == 404


def test_gemini_quota_exhausted_returns_429_and_does_not_fabricate(db_session: Session) -> None:
    quota_mock = MockChatLLM(RuntimeError("429 RESOURCE_EXHAUSTED: Gemini API quota exceeded"))
    with _build_client(db_session, context_llm=quota_mock) as client:
        resp = client.post("/api/agents/context/TBO-78421")
        assert resp.status_code == 429
        assert "quota" in resp.json()["detail"].lower()

        stored = client.get("/api/agents/results/TBO-78421").json()
        assert stored["context_keeper"]["metadata"]["status"] == "failed"
        assert stored["context_keeper"]["output"] is None


def test_gemini_unavailable_and_missing_api_key_return_503(db_session: Session, monkeypatch) -> None:
    # 1. Missing GEMINI_API_KEY
    monkeypatch.setenv("GEMINI_API_KEY", "")
    from app.config import get_settings

    get_settings.cache_clear()
    try:
        with _build_client(db_session) as client:
            resp = client.post("/api/agents/classify/TBO-78421")
            assert resp.status_code == 503
            assert "gemini_api_key" in resp.json()["detail"].lower()
    finally:
        get_settings.cache_clear()

    # 2. Provider network error
    error_mock = MockChatLLM(ConnectionError("Unable to reach Gemini endpoint"))
    with _build_client(db_session, intent_llm=error_mock) as client:
        resp = client.post("/api/agents/classify/TBO-78421")
        assert resp.status_code == 503
        assert "failed" in resp.json()["detail"].lower()
