"""Comprehensive Phase 3 tests for Investigation Agent tools, grounding, API, and persistence."""

from __future__ import annotations

from collections.abc import Generator
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.agents.context_keeper.schemas import ContextKeeperLLMOutput, ContextKeeperOutput
from app.agents.intent_classifier.schemas import (
    ExtractedEntities,
    IntentCategory,
    IntentClassificationLLMOutput,
    IntentClassificationOutput,
)
from app.agents.investigation.agent import InvestigationAgent
from app.agents.investigation.schemas import (
    FindingArea,
    FindingStatus,
    InvestigationEvidence,
    InvestigationFinding,
    InvestigationLLMOutput,
    InvestigationStatus,
)
from app.agents.investigation.tools import (
    build_investigation_tools,
    compare_refund_and_payment_amounts,
    detect_duplicate_payments,
    get_booking_details,
    get_cancellation_details,
    get_payment_history,
    get_refund_details,
    get_supplier_conversations,
    get_supplier_information,
    run_targeted_investigation_tools,
)
from app.database import get_db
from app.main import create_app
from app.models import Booking, Cancellation, Payment, Ticket
from app.models.enums import TicketPriority
from app.routers.agents import (
    get_context_keeper_llm,
    get_intent_classifier_llm,
    get_investigation_llm,
)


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
    investigation_llm: Any = None,
) -> TestClient:
    app = create_app()

    def _override_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_db
    if context_llm is not None:
        app.dependency_overrides[get_context_keeper_llm] = lambda: context_llm
    if intent_llm is not None:
        app.dependency_overrides[get_intent_classifier_llm] = lambda: intent_llm
    if investigation_llm is not None:
        app.dependency_overrides[get_investigation_llm] = lambda: investigation_llm
    return TestClient(app)


def _sample_context(ticket_id: str, missing: list[str] | None = None) -> ContextKeeperOutput:
    return ContextKeeperOutput(
        ticket_id=ticket_id,
        customer_summary="Verified customer summary.",
        booking_summary="Verified booking summary.",
        related_ticket_ids=[],
        previous_issue_summary="Summary of previous tickets.",
        repeat_contact=False,
        important_context=[],
        missing_information=missing or [],
    )


def _sample_intent(
    ticket_id: str,
    intent: IntentCategory,
    priority: TicketPriority,
    booking_id: str | None = None,
) -> IntentClassificationOutput:
    return IntentClassificationOutput(
        ticket_id=ticket_id,
        intent=intent,
        confidence=0.94,
        priority=priority,
        extracted_entities=ExtractedEntities(booking_id=booking_id),
        reasoning_summary=f"Classified as {intent.value}.",
        requires_human_review=False,
    )


def test_refund_investigation_tools_and_agent(db_session: Session) -> None:
    ticket = db_session.get(Ticket, "TBO-78421")
    assert ticket is not None

    bundle = run_targeted_investigation_tools(
        db_session,
        ticket,
        _sample_context("TBO-78421"),
        _sample_intent("TBO-78421", IntentCategory.REFUND, TicketPriority.CRITICAL, "TBOH-88421"),
    )
    assert set(bundle.planned_areas) == {
        FindingArea.BOOKING,
        FindingArea.CANCELLATION,
        FindingArea.PAYMENT,
        FindingArea.SUPPLIER,
    }
    assert bundle.booking_details is not None
    assert bundle.booking_details["status"] == "Cancelled"
    assert bundle.refund_details is not None
    assert bundle.refund_details["has_pending_refund"] is True
    assert bundle.refund_payment_comparison is not None
    assert bundle.refund_payment_comparison["discrepancy_detected"] is True
    assert len(bundle.cancellation_details) == 1
    assert bundle.cancellation_details[0]["supplier_credit_note"] == "CN-44912"
    assert len(bundle.supplier_conversations) == 1

    mock_llm = MockChatLLM(
        InvestigationLLMOutput(
            issue_summary="Cancelled booking TBOH-88421 has supplier credit note CN-44912 issued, but $4,850 refund PAY-1002 remains Pending.",
            findings=[
                InvestigationFinding(
                    area=FindingArea.BOOKING,
                    status=FindingStatus.VERIFIED,
                    finding="Booking TBOH-88421 is Cancelled with $4,850.00 USD total.",
                    evidence_ids=["TBOH-88421"],
                    confidence=0.98,
                ),
                InvestigationFinding(
                    area=FindingArea.CANCELLATION,
                    status=FindingStatus.PENDING,
                    finding="Cancellation CAN-1001 is Approved with credit note CN-44912, refund_settled=False.",
                    evidence_ids=["CAN-1001"],
                    confidence=0.95,
                ),
                InvestigationFinding(
                    area=FindingArea.PAYMENT,
                    status=FindingStatus.DISCREPANCY,
                    finding="Refund PAY-1002 ($4,850.00 USD) is still Pending despite approved cancellation.",
                    evidence_ids=["PAY-1002"],
                    confidence=0.96,
                ),
                InvestigationFinding(
                    area=FindingArea.SUPPLIER,
                    status=FindingStatus.VERIFIED,
                    finding="Hilton Finance confirmed CN-44912 on side thread ST-78421.",
                    evidence_ids=["SUP-101", "ST-78421"],
                    confidence=0.94,
                ),
            ],
            root_cause_hypothesis="Hypothesis: Supplier credit note CN-44912 was released, but internal treasury wallet posting for PAY-1002 has not finalized.",
            evidence=[
                InvestigationEvidence(
                    record_type="payment",
                    record_id="PAY-1002",
                    field="status",
                    observed_value="Pending",
                    source_table="payments",
                ),
                InvestigationEvidence(
                    record_type="cancellation",
                    record_id="CAN-1001",
                    field="supplier_credit_note",
                    observed_value="CN-44912",
                    source_table="cancellations",
                ),
            ],
            missing_information=["Treasury wallet posting ETA"],
            recommended_next_steps=["Escalate PAY-1002 to Treasury for immediate wallet settlement before LCD cutoff."],
            requires_human_review=True,
        )
    )
    output, _model, _b, rejected = InvestigationAgent(llm=mock_llm).run(
        db_session,
        ticket,
        context_output=_sample_context("TBO-78421"),
        intent_output=_sample_intent(
            "TBO-78421", IntentCategory.REFUND, TicketPriority.CRITICAL, "TBOH-88421"
        ),
    )
    assert rejected == 0
    assert output.ticket_id == "TBO-78421"
    assert output.investigation_status == InvestigationStatus.NEEDS_REVIEW
    assert output.requires_human_review is True
    assert len(output.findings) == 4
    assert len(output.evidence) == 2


def test_duplicate_payment_investigation_targets_only_relevant_tools(db_session: Session) -> None:
    ticket = db_session.get(Ticket, "TBO-78442")
    assert ticket is not None

    bundle = run_targeted_investigation_tools(
        db_session,
        ticket,
        _sample_context("TBO-78442"),
        _sample_intent(
            "TBO-78442", IntentCategory.DUPLICATE_PAYMENT, TicketPriority.HIGH, "TBOH-91016"
        ),
    )
    # Must query payment + booking tools, and AVOID unnecessary cancellation/supplier queries
    assert "detect_duplicate_payments" in bundle.executed_tools
    assert "get_payment_history" in bundle.executed_tools
    assert "get_cancellation_details" not in bundle.executed_tools
    assert "get_supplier_conversations" not in bundle.executed_tools

    assert bundle.duplicate_payment_check is not None
    assert bundle.duplicate_payment_check["duplicate_detected"] is True
    assert "PAY-1009" in bundle.duplicate_payment_check["flagged_duplicate_ids"]
    assert bundle.refund_payment_comparison is not None
    assert bundle.refund_payment_comparison["discrepancy_detected"] is True


def test_cancellation_investigation_and_missing_refund_record(db_session: Session) -> None:
    ticket = db_session.get(Ticket, "TBO-78440")
    assert ticket is not None

    cancellations, _ = get_cancellation_details(db_session, "TBOH-91015")
    assert len(cancellations) == 1
    assert cancellations[0]["cancellation_id"] == "CAN-1002"
    assert cancellations[0]["status"] == "Requested"
    assert cancellations[0]["requested_before_lcd"] is True

    refunds, _ = get_refund_details(db_session, "TBOH-91015")
    assert refunds["missing_refund_record"] is True

    bundle = run_targeted_investigation_tools(
        db_session,
        ticket,
        _sample_context("TBO-78440"),
        _sample_intent(
            "TBO-78440", IntentCategory.CANCELLATION, TicketPriority.MEDIUM, "TBOH-91015"
        ),
    )
    assert any("No refund or wallet credit payment record" in m for m in bundle.detected_missing_information)
    assert bundle.refund_payment_comparison is not None
    assert bundle.refund_payment_comparison["discrepancy_detected"] is True


def test_booking_confirmation_and_supplier_investigation_exclude_internal_notes(
    db_session: Session,
) -> None:
    # 1. Booking confirmation missing (TBO-78428)
    ticket_conf = db_session.get(Ticket, "TBO-78428")
    assert ticket_conf is not None
    bundle_conf = run_targeted_investigation_tools(
        db_session,
        ticket_conf,
        _sample_context("TBO-78428"),
        _sample_intent(
            "TBO-78428",
            IntentCategory.BOOKING_CONFIRMATION,
            TicketPriority.CRITICAL,
            "TBOH-77304",
        ),
    )
    assert bundle_conf.booking_details is not None
    assert bundle_conf.booking_details["confirmation_code"] is None
    assert bundle_conf.booking_details["pnr_synced"] is False
    assert "get_payment_history" not in bundle_conf.executed_tools
    assert len(bundle_conf.supplier_conversations) == 1
    assert bundle_conf.supplier_conversations[0]["awaiting_supplier_response"] is True

    # 2. Supplier conversation visibility check: internal side thread ST-78442 MUST be excluded
    internal_check, _ = get_supplier_conversations(db_session, "TBO-78442")
    assert internal_check == []

    # Supplier conversation ST-78432 (Four Seasons Milan) returns only supplier-visible messages
    supplier_convos, _ = get_supplier_conversations(db_session, "TBO-78432")
    assert len(supplier_convos) == 1
    assert supplier_convos[0]["side_thread_id"] == "ST-78432"
    assert supplier_convos[0]["awaiting_supplier_response"] is False


def test_missing_booking_record_marks_incomplete_data(db_session: Session) -> None:
    ticket = Ticket(
        id="TBO-NOBKG-INV",
        agency_id="AGN-101",
        customer_id="CUST-1001",
        booking_id=None,
        title="Refund query without booking ID",
        description="Agency asks about a refund but gave no booking ID.",
        status="Open",
        priority="Medium",
        intent="refund_delay",
        region="MENA",
    )
    db_session.add(ticket)
    db_session.commit()

    mock_llm = MockChatLLM(
        InvestigationLLMOutput(
            issue_summary="No booking record is linked to TBO-NOBKG-INV; financial records cannot be verified.",
            findings=[
                InvestigationFinding(
                    area=FindingArea.BOOKING,
                    status=FindingStatus.UNAVAILABLE,
                    finding="Booking record is unavailable in PostgreSQL.",
                    evidence_ids=[],
                    confidence=0.95,
                )
            ],
            root_cause_hypothesis="Hypothesis: Missing booking identifier prevents linking payment or cancellation records.",
            evidence=[],
            missing_information=["Valid TBOH booking reference"],
            recommended_next_steps=["Request booking ID from Global Travel Co."],
            requires_human_review=True,
        )
    )
    output, _m, _b, _r = InvestigationAgent(llm=mock_llm).run(
        db_session,
        ticket,
        context_output=_sample_context("TBO-NOBKG-INV", missing=["No booking_id is linked to this ticket."]),
        intent_output=_sample_intent("TBO-NOBKG-INV", IntentCategory.REFUND, TicketPriority.MEDIUM, None),
    )
    assert output.investigation_status == InvestigationStatus.INCOMPLETE_DATA
    assert output.requires_human_review is True
    assert any("booking" in item.lower() for item in output.missing_information)


def test_hallucinated_evidence_and_fake_ids_are_rejected(db_session: Session) -> None:
    ticket = db_session.get(Ticket, "TBO-78432")
    assert ticket is not None

    mock_llm = MockChatLLM(
        InvestigationLLMOutput(
            issue_summary="Four Seasons Milan connecting suites checked.",
            findings=[
                InvestigationFinding(
                    area=FindingArea.BOOKING,
                    status=FindingStatus.VERIFIED,
                    finding="Booking TBOH-65118 is Confirmed.",
                    evidence_ids=["TBOH-65118", "TBOH-FAKE-999"],  # 1 real + 1 hallucinated
                    confidence=0.92,
                ),
                InvestigationFinding(
                    area=FindingArea.SUPPLIER,
                    status=FindingStatus.VERIFIED,
                    finding="Fake supplier record check.",
                    evidence_ids=["SUP-HALLUCINATED"],  # all hallucinated
                    confidence=0.95,
                ),
            ],
            root_cause_hypothesis="Hypothesis: Supplier confirmed suite allocation pending EUR transfer.",
            evidence=[
                # Fabricated evidence item (wrong amount / fake record_id)
                InvestigationEvidence(
                    record_type="payment",
                    record_id="PAY-INVENTED-777",
                    field="amount",
                    observed_value="99999.00 USD",
                    source_table="payments",
                ),
                # Real booking ID but tampered observed_value
                InvestigationEvidence(
                    record_type="booking",
                    record_id="TBOH-65118",
                    field="status",
                    observed_value="Cancelled",  # actual DB value is Confirmed!
                    source_table="bookings",
                ),
            ],
            missing_information=[],
            recommended_next_steps=["Transfer ticket to EUR desk."],
            requires_human_review=False,
        )
    )
    output, _model, _bundle, rejected_count = InvestigationAgent(llm=mock_llm).run(
        db_session,
        ticket,
        context_output=_sample_context("TBO-78432"),
        intent_output=_sample_intent(
            "TBO-78432", IntentCategory.HOTEL_RESERVATION, TicketPriority.MEDIUM, "TBOH-65118"
        ),
    )

    assert rejected_count == 4  # 2 fabricated evidence items + 2 fabricated finding evidence_ids
    assert output.requires_human_review is True
    assert output.investigation_status == InvestigationStatus.NEEDS_REVIEW
    # Every surviving evidence item must be genuine DB evidence
    assert all(ev.record_id != "PAY-INVENTED-777" for ev in output.evidence)
    assert all(
        not (ev.record_id == "TBOH-65118" and ev.field == "status" and ev.observed_value == "Cancelled")
        for ev in output.evidence
    )
    # Fabricated finding IDs stripped and unsupported finding confidence capped
    assert output.findings[0].evidence_ids == ["TBOH-65118"]
    assert output.findings[1].evidence_ids == []
    assert output.findings[1].confidence <= 0.5


def test_langchain_investigation_tools_wrap_all_8_functions(db_session: Session) -> None:
    tools = {t.name: t for t in build_investigation_tools(db_session)}
    assert set(tools.keys()) == {
        "get_booking_details",
        "get_payment_history",
        "get_refund_details",
        "get_cancellation_details",
        "get_supplier_information",
        "get_supplier_conversations",
        "detect_duplicate_payments",
        "compare_refund_and_payment_amounts",
    }
    dup_res = tools["detect_duplicate_payments"].invoke({"booking_id": "TBOH-91016"})
    assert dup_res["duplicate_check"]["duplicate_detected"] is True

    booking_res = tools["get_booking_details"].invoke({"booking_id": "TBOH-88421"})
    assert booking_res["booking"]["status"] == "Cancelled"


def test_investigate_endpoint_reuses_phase2_results_persists_and_keeps_db_readonly(
    db_session: Session,
) -> None:
    ticket_before = db_session.get(Ticket, "TBO-78421")
    booking_before = db_session.get(Booking, "TBOH-88421")
    payment_before = db_session.get(Payment, "PAY-1002")
    cancel_before = db_session.get(Cancellation, "CAN-1001")
    assert ticket_before and booking_before and payment_before and cancel_before

    context_mock = MockChatLLM(
        ContextKeeperLLMOutput(
            customer_summary="Tariq Al-Mansoor at Global Travel Co.",
            booking_summary="Cancelled TBOH-88421 ($4,850 USD).",
            previous_issue_summary="Prior tickets TBO-77102 and TBO-77890.",
            important_context=["3rd repeat contact"],
            missing_information=[],
        )
    )
    intent_mock = MockChatLLM(
        IntentClassificationLLMOutput(
            intent=IntentCategory.REFUND,
            confidence=0.95,
            priority=TicketPriority.CRITICAL,
            extracted_entities=ExtractedEntities(booking_id="TBOH-88421"),
            reasoning_summary="Refund delay on cancelled Hilton booking.",
            requires_human_review=False,
        )
    )
    investigation_mock = MockChatLLM(
        InvestigationLLMOutput(
            issue_summary="Pending refund PAY-1002 ($4,850.00 USD) after credit note CN-44912.",
            findings=[
                InvestigationFinding(
                    area=FindingArea.PAYMENT,
                    status=FindingStatus.DISCREPANCY,
                    finding="Refund PAY-1002 is still Pending.",
                    evidence_ids=["PAY-1002"],
                    confidence=0.95,
                )
            ],
            root_cause_hypothesis="Hypothesis: Wallet settlement batch delayed after Hilton credit note.",
            evidence=[
                InvestigationEvidence(
                    record_type="payment",
                    record_id="PAY-1002",
                    field="status",
                    observed_value="Pending",
                    source_table="payments",
                )
            ],
            missing_information=[],
            recommended_next_steps=["Confirm Treasury posting for PAY-1002."],
            requires_human_review=True,
        )
    )

    with _build_client(
        db_session,
        context_llm=context_mock,
        intent_llm=intent_mock,
        investigation_llm=investigation_mock,
    ) as client:
        # 1. Calling investigate BEFORE Phase 2 results exist returns 409 without calling any LLM
        missing_resp = client.post("/api/agents/investigate/TBO-78421")
        assert missing_resp.status_code == 409
        assert context_mock.runnable.call_count == 0
        assert intent_mock.runnable.call_count == 0
        assert investigation_mock.runnable.call_count == 0

        # 2. Run Phase 2 agents once
        assert client.post("/api/agents/context/TBO-78421").status_code == 200
        assert client.post("/api/agents/classify/TBO-78421").status_code == 200
        assert context_mock.runnable.call_count == 1
        assert intent_mock.runnable.call_count == 1

        # 3. Run Investigation -> MUST reuse Phase 2 outputs without rerunning them
        inv_resp = client.post("/api/agents/investigate/TBO-78421")
        assert inv_resp.status_code == 200
        inv_body = inv_resp.json()
        assert inv_body["ticket_id"] == "TBO-78421"
        assert inv_body["investigation_status"] == "needs_review"
        assert context_mock.runnable.call_count == 1
        assert intent_mock.runnable.call_count == 1
        assert investigation_mock.runnable.call_count == 1

        # 4. GET /api/agents/results/{ticket_id} returns all 3 stored results with ZERO new LLM calls
        res_resp = client.get("/api/agents/results/TBO-78421")
        assert res_resp.status_code == 200
        res_body = res_resp.json()
        assert set(res_body["available_agents"]) == {
            "context_keeper",
            "intent_classifier",
            "investigation",
        }
        assert res_body["investigation"]["output"]["ticket_id"] == "TBO-78421"
        assert context_mock.runnable.call_count == 1
        assert intent_mock.runnable.call_count == 1
        assert investigation_mock.runnable.call_count == 1

    # Confirm core tables remained untouched
    db_session.refresh(ticket_before)
    db_session.refresh(booking_before)
    db_session.refresh(payment_before)
    db_session.refresh(cancel_before)
    assert ticket_before.owner_id == "AGT-SARAH"
    assert booking_before.status == "Cancelled"
    assert payment_before.status == "Pending"
    assert cancel_before.refund_settled is False


def test_investigate_endpoint_opt_in_prerequisites_and_error_handling(
    db_session: Session,
    monkeypatch,
) -> None:
    context_mock = MockChatLLM(
        ContextKeeperLLMOutput(
            customer_summary="Matteo Conti at EuroVista B2B Travel.",
            booking_summary="Confirmed Milan package TBOH-91016 (EUR 1,890).",
            previous_issue_summary="No prior tickets.",
            important_context=["Duplicate capture PAY-1009"],
            missing_information=[],
        )
    )
    intent_mock = MockChatLLM(
        IntentClassificationLLMOutput(
            intent=IntentCategory.DUPLICATE_PAYMENT,
            confidence=0.95,
            priority=TicketPriority.HIGH,
            extracted_entities=ExtractedEntities(booking_id="TBOH-91016"),
            reasoning_summary="Duplicate EUR 1,890 card capture.",
            requires_human_review=False,
        )
    )

    # 1. Invalid ticket ID -> 404
    with _build_client(db_session) as client:
        assert client.post("/api/agents/investigate/TBO-UNKNOWN").status_code == 404

    # 2. Quota error on investigation -> 429 + persisted failed status
    quota_mock = MockChatLLM(RuntimeError("429 RESOURCE_EXHAUSTED: Gemini quota exceeded"))
    with _build_client(
        db_session,
        context_llm=context_mock,
        intent_llm=intent_mock,
        investigation_llm=quota_mock,
    ) as client:
        resp = client.post(
            "/api/agents/investigate/TBO-78442",
            json={"run_missing_prerequisites": True},
        )
        assert resp.status_code == 429
        assert "quota" in resp.json()["detail"].lower()

        stored = client.get("/api/agents/results/TBO-78442").json()
        assert stored["investigation"]["metadata"]["status"] == "failed"
        assert stored["investigation"]["output"] is None

    # 3. Invalid structured LLM response -> 503 (never fabricated)
    bad_llm = MockChatLLM({"unexpected": "invalid_payload"})
    with _build_client(db_session, investigation_llm=bad_llm) as client:
        resp = client.post("/api/agents/investigate/TBO-78442")
        assert resp.status_code == 503
        assert "validation" in resp.json()["detail"].lower()

    # 4. Missing GEMINI_API_KEY -> 503
    monkeypatch.setenv("GEMINI_API_KEY", "")
    from app.config import get_settings

    get_settings.cache_clear()
    try:
        with _build_client(db_session) as client:
            resp = client.post("/api/agents/investigate/TBO-78442")
            assert resp.status_code == 503
            assert "gemini_api_key" in resp.json()["detail"].lower()
    finally:
        get_settings.cache_clear()

    # 5. Database failure during investigation -> sanitized 500 (no SQL/credential leak)
    def _raise_db_error(*_args, **_kwargs):
        raise OperationalError("SELECT * FROM payments", {}, Exception("db connection lost"))

    monkeypatch.setattr(
        "app.agents.investigation.agent.run_targeted_investigation_tools",
        _raise_db_error,
    )
    with _build_client(db_session, investigation_llm=bad_llm) as client:
        resp = client.post("/api/agents/investigate/TBO-78442")
        assert resp.status_code == 500
        assert "database error" in resp.json()["detail"].lower()
        assert "select * from" not in resp.text.lower()
