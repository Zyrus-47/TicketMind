"""Comprehensive Phase 5 tests for LangGraph multi-agent orchestration, checkpointing, and HITL."""

from __future__ import annotations

from collections.abc import Generator
from datetime import datetime, timezone
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker

from app.agents.context_keeper.schemas import ContextKeeperLLMOutput
from app.agents.intent_classifier.schemas import (
    ExtractedEntities,
    IntentCategory,
    IntentClassificationLLMOutput,
)
from app.agents.investigation.schemas import (
    FindingArea,
    FindingStatus,
    InvestigationEvidence,
    InvestigationFinding,
    InvestigationLLMOutput,
)
from app.database import get_db
from app.main import create_app
from app.models import (
    LangGraphCheckpoint,
    SideThread,
    Ticket,
    TimelineEvent,
)
from app.models.enums import TicketPriority
from app.orchestration.checkpointer import SQLAlchemyCheckpointSaver
from app.orchestration.graph import build_ticket_workflow_graph
from app.orchestration.schemas import ResumeWorkflowRequest, RunWorkflowRequest, WorkflowStatus
from app.orchestration.service import (
    get_workflow_execution,
    resume_ticket_workflow,
    start_ticket_workflow,
)
from app.routers.agents import (
    get_context_keeper_llm,
    get_intent_classifier_llm,
    get_investigation_llm,
)


class _SequenceMockRunnable:
    """Mock structured runnable supporting scripted sequences of results and exceptions."""

    def __init__(self, responses: list[Any]) -> None:
        self._responses = list(responses)
        self.call_count = 0

    def invoke(self, _messages: Any) -> Any:
        idx = min(self.call_count, len(self._responses) - 1)
        self.call_count += 1
        val = self._responses[idx]
        if isinstance(val, Exception):
            raise val
        return val


class MockChatLLM:
    def __init__(self, response_or_list: Any, model: str = "mock-gemini-2.5-flash") -> None:
        self.model = model
        items = response_or_list if isinstance(response_or_list, list) else [response_or_list]
        self.runnable = _SequenceMockRunnable(items)

    def with_structured_output(self, _schema: Any) -> _SequenceMockRunnable:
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


def _mock_bundle_for_78432() -> tuple[MockChatLLM, MockChatLLM, MockChatLLM]:
    """TBO-78432: EUR hotel_issue currently owned by AGT-OMAR (MENA) -> recommends AGT-LUCAS (EUR)."""
    ctx = MockChatLLM(
        ContextKeeperLLMOutput(
            customer_summary="Hannah Fischer (VIP) under EuroVista B2B Travel (EUR).",
            booking_summary="Confirmed Four Seasons Milan connecting suites TBOH-65118 (EUR 6,900).",
            previous_issue_summary="Linked prior rooming remark ticket TBO-78112.",
            important_context=["Active supplier side thread ST-78432"],
            missing_information=[],
        )
    )
    intent = MockChatLLM(
        IntentClassificationLLMOutput(
            intent=IntentCategory.HOTEL_RESERVATION,
            confidence=0.94,
            priority=TicketPriority.MEDIUM,
            extracted_entities=ExtractedEntities(
                booking_id="TBOH-65118",
                supplier_name="Four Seasons Hotel Milano",
            ),
            reasoning_summary="VIP connecting suite confirmation at Four Seasons Milan.",
            requires_human_review=False,
        )
    )
    inv = MockChatLLM(
        InvestigationLLMOutput(
            issue_summary="Booking TBOH-65118 is Confirmed and supplier confirmed suites 408 & 410 on ST-78432.",
            findings=[
                InvestigationFinding(
                    area=FindingArea.BOOKING,
                    status=FindingStatus.VERIFIED,
                    finding="Booking TBOH-65118 is Confirmed (FSM-65118-MIL).",
                    evidence_ids=["TBOH-65118"],
                    confidence=0.97,
                ),
                InvestigationFinding(
                    area=FindingArea.SUPPLIER,
                    status=FindingStatus.VERIFIED,
                    finding="Four Seasons Milan confirmed suites 408 and 410 on ST-78432.",
                    evidence_ids=["SUP-103", "ST-78432"],
                    confidence=0.95,
                ),
            ],
            root_cause_hypothesis="Hypothesis: Ticket opened in MENA triage and awaits transfer to EUR desk.",
            evidence=[
                InvestigationEvidence(
                    record_type="booking",
                    record_id="TBOH-65118",
                    field="status",
                    observed_value="Confirmed",
                    source_table="bookings",
                )
            ],
            missing_information=[],
            recommended_next_steps=["Transfer ticket to EUR specialist Lucas Meyer."],
            requires_human_review=False,
        )
    )
    return ctx, intent, inv


def test_end_to_end_execution_order_parallel_fanout_and_no_auto_mutation(
    db_session: Session,
) -> None:
    ctx_llm, intent_llm, inv_llm = _mock_bundle_for_78432()
    ticket_before = db_session.get(Ticket, "TBO-78432")
    assert ticket_before is not None
    assert ticket_before.owner_id == "AGT-OMAR"
    assert ticket_before.status == "Open"

    resp = start_ticket_workflow(
        db_session,
        "TBO-78432",
        context_llm=ctx_llm,
        intent_llm=intent_llm,
        investigation_llm=inv_llm,
        retry_backoff_seconds=0.0,
    )

    # Pauses at human_approval_gate because Routing recommends transferring from AGT-OMAR to AGT-LUCAS
    assert resp.status == WorkflowStatus.AWAITING_APPROVAL
    assert resp.consolidated_output is not None
    assert set(resp.completed_nodes) == {
        "load_ticket",
        "context_keeper",
        "intent_classifier",
        "investigation",
        "routing_agent",
        "sla_sentinel",
        "consolidate",
    }
    assert resp.failed_nodes == []
    assert any(a.action_type.value == "apply_routing" for a in resp.pending_approvals)

    # Verify verified facts vs AI outputs are cleanly structured
    consolidated = resp.consolidated_output
    assert consolidated.customer_and_booking_context is not None
    assert consolidated.intent_classification is not None
    assert consolidated.investigation is not None
    assert consolidated.routing is not None
    assert consolidated.routing.recommended_agent_id == "AGT-LUCAS"
    assert consolidated.sla is not None
    assert consolidated.verified_facts.booking_id == "TBOH-65118"
    assert len(consolidated.verified_facts.verified_evidence) >= 1

    # Verify NO automatic ownership transfer or escalation occurred before human approval
    db_session.refresh(ticket_before)
    assert ticket_before.owner_id == "AGT-OMAR"
    assert ticket_before.status == "Open"

    # Verify exact node execution order AND parallel superstep for routing_agent + sla_sentinel via checkpoint history
    checkpointer = SQLAlchemyCheckpointSaver(db_session.get_bind())
    graph = build_ticket_workflow_graph(checkpointer=checkpointer)
    history = list(graph.get_state_history({"configurable": {"thread_id": resp.thread_id}}))
    state_values = history[0].values
    exec_order = state_values["execution_order"]

    assert exec_order[0] == "load_ticket"
    assert exec_order[1] == "context_keeper"
    assert exec_order[2] == "intent_classifier"
    assert exec_order[3] == "investigation"
    assert set(exec_order[4:6]) == {"routing_agent", "sla_sentinel"}
    assert exec_order[6] == "consolidate"

    # Confirm both routing_agent and sla_sentinel appeared together in the same parallel superstep!
    parallel_step_found = any(
        set(snapshot.next) == {"routing_agent", "sla_sentinel"} for snapshot in history
    )
    assert parallel_step_found is True

    # Confirm persistent checkpoints were written in lg_checkpoints
    cp_count = db_session.scalar(
        select(func.count()).select_from(LangGraphCheckpoint).where(
            LangGraphCheckpoint.thread_id == resp.thread_id
        )
    )
    assert cp_count is not None and cp_count >= 5


def test_checkpoint_resume_after_simulated_restart_approve_and_reject_paths(
    db_session: Session,
) -> None:
    # --- PATH A: Approve routing after simulated server restart ---
    ctx_llm, intent_llm, inv_llm = _mock_bundle_for_78432()
    with _build_client(
        db_session,
        context_llm=ctx_llm,
        intent_llm=intent_llm,
        investigation_llm=inv_llm,
    ) as client_before_restart:
        start_resp = client_before_restart.post(
            "/api/workflows/tickets/TBO-78432/run",
            headers={"X-Gemini-API-Key": "secret-should-never-be-persisted"},
        )
        assert start_resp.status_code == 200
        started = start_resp.json()
        thread_id = started["thread_id"]
        assert started["status"] == "awaiting_approval"

    # Verify API key is NOT leaked in checkpoint blobs or workflow_executions
    checkpoints = db_session.scalars(
        select(LangGraphCheckpoint).where(LangGraphCheckpoint.thread_id == thread_id)
    ).all()
    for cp in checkpoints:
        assert b"secret-should-never-be-persisted" not in cp.checkpoint_blob
        assert b"secret-should-never-be-persisted" not in cp.metadata_blob

    # Simulate a brand-new server instance (fresh FastAPI app & compiled graph, NO LLM mocks needed!)
    with _build_client(db_session) as client_after_restart:
        status_resp = client_after_restart.get(f"/api/workflows/{thread_id}")
        assert status_resp.status_code == 200
        assert status_resp.json()["status"] == "awaiting_approval"

        resume_resp = client_after_restart.post(
            f"/api/workflows/{thread_id}/resume",
            json={
                "decision": "approve",
                "operator_name": "Elena Rostova",
                "reason": "Approved EUR desk transfer.",
                "apply_routing": True,
                "apply_escalation": False,
            },
        )
        assert resume_resp.status_code == 200
        resumed = resume_resp.json()
        assert resumed["status"] == "completed"
        assert resumed["pending_approvals"] == []
        assert len(resumed["approval_decisions"]) == 1
        assert any(
            a["action_type"] == "apply_routing" and a["status"] == "applied"
            for a in resumed["consolidated_output"]["applied_actions"]
        )

        # Resuming an already completed workflow returns 409 Conflict
        re_resume = client_after_restart.post(
            f"/api/workflows/{thread_id}/resume",
            json={
                "decision": "approve",
                "operator_name": "Elena Rostova",
                "reason": "Duplicate resume",
            },
        )
        assert re_resume.status_code == 409

    # Confirm existing apply_routing_decision updated owner AND preserved supplier recipients
    db_session.expire_all()
    ticket = db_session.get(Ticket, "TBO-78432")
    assert ticket is not None and ticket.owner_id == "AGT-LUCAS"
    st = db_session.get(SideThread, "ST-78432")
    assert st is not None
    emails = {r.email for r in st.recipients}
    assert "reservations@fourseasons-milan.it" in emails
    assert "lucas.meyer@ticketmind.io" in emails

    # --- PATH B: Reject recommendations on TBO-78435 (must NOT escalate or transfer) ---
    ctx_35 = MockChatLLM(
        ContextKeeperLLMOutput(
            customer_summary="Faisal Al-Harbi at Gulf Horizon Holidays.",
            booking_summary="TBOH-99210 Atlantis The Palm ($11,200) check-in in 18h, LCD in 3h.",
            previous_issue_summary="Linked prior flight delay ticket TBO-78204.",
            important_context=["LCD cutoff in 3h"],
            missing_information=[],
        )
    )
    intent_35 = MockChatLLM(
        IntentClassificationLLMOutput(
            intent=IntentCategory.CANCELLATION,
            confidence=0.92,
            priority=TicketPriority.CRITICAL,
            extracted_entities=ExtractedEntities(booking_id="TBOH-99210"),
            reasoning_summary="Urgent LCD penalty waiver request.",
            requires_human_review=False,
        )
    )
    inv_35 = MockChatLLM(
        InvestigationLLMOutput(
            issue_summary="Cancellation CAN-1003 is in Waiver Requested status with $11,200 penalty risk.",
            findings=[
                InvestigationFinding(
                    area=FindingArea.CANCELLATION,
                    status=FindingStatus.PENDING,
                    finding="CAN-1003 awaits EM waiver sign-off.",
                    evidence_ids=["CAN-1003"],
                    confidence=0.95,
                )
            ],
            root_cause_hypothesis="Hypothesis: Flight delay requires EM authorization before LCD cutoff.",
            evidence=[],
            missing_information=[],
            recommended_next_steps=["Escalate to EM before LCD."],
            requires_human_review=True,
        )
    )
    started_35 = start_ticket_workflow(
        db_session,
        "TBO-78435",
        context_llm=ctx_35,
        intent_llm=intent_35,
        investigation_llm=inv_35,
        retry_backoff_seconds=0.0,
    )
    assert started_35.status == WorkflowStatus.AWAITING_APPROVAL
    assert any(a.action_type.value == "apply_escalation" for a in started_35.pending_approvals)

    rejected = resume_ticket_workflow(
        db_session,
        started_35.thread_id,
        request=ResumeWorkflowRequest(
            decision="reject",
            operator_name="Sarah Jenkins",
            reason="Agency resolved flight schedule directly; no escalation required.",
        ),
    )
    assert rejected.status == WorkflowStatus.REJECTED

    db_session.expire_all()
    t35 = db_session.get(Ticket, "TBO-78435")
    assert t35 is not None
    assert t35.status == "Open"
    assert t35.owner_id == "AGT-SARAH"
    rej_events = db_session.scalars(
        select(TimelineEvent).where(
            TimelineEvent.ticket_id == "TBO-78435",
            TimelineEvent.event_type == "workflow_rejected",
        )
    ).all()
    assert len(rej_events) == 1


def test_bounded_retries_recover_transient_failure_and_stop_on_persistent_failure(
    db_session: Session,
) -> None:
    ctx_ok, intent_ok, inv_ok = _mock_bundle_for_78432()

    # 1. Transient failure twice, succeeds on 3rd attempt (2 retries)
    flaky_ctx = MockChatLLM(
        [
            ConnectionError("Temporary network glitch #1"),
            ConnectionError("Temporary network glitch #2"),
            ctx_ok.runnable._responses[0],
        ]
    )
    resp = start_ticket_workflow(
        db_session,
        "TBO-78432",
        request=RunWorkflowRequest(force_new=True),
        context_llm=flaky_ctx,
        intent_llm=intent_ok,
        investigation_llm=inv_ok,
        max_retries=2,
        retry_backoff_seconds=0.0,
    )
    assert flaky_ctx.runnable.call_count == 3
    assert "context_keeper" in resp.completed_nodes
    assert resp.consolidated_output is not None
    assert resp.consolidated_output.retry_counts["context_keeper"] == 2

    # 2. Persistent transient failure on investigation -> stops after 3 attempts (max_retries=2)
    # Preserves successful Context, Intent, Routing, SLA outputs (partial failure / awaiting approval)
    always_fail_inv = MockChatLLM(ConnectionError("Persistent Gemini 503"))
    resp2 = start_ticket_workflow(
        db_session,
        "TBO-78432",
        request=RunWorkflowRequest(force_new=True),
        context_llm=ctx_ok,
        intent_llm=intent_ok,
        investigation_llm=always_fail_inv,
        max_retries=2,
        retry_backoff_seconds=0.0,
    )
    assert always_fail_inv.runnable.call_count == 3
    assert "investigation" in resp2.failed_nodes
    assert "context_keeper" in resp2.completed_nodes
    assert "intent_classifier" in resp2.completed_nodes
    assert "routing_agent" in resp2.completed_nodes
    assert "sla_sentinel" in resp2.completed_nodes
    assert resp2.consolidated_output is not None
    assert resp2.consolidated_output.investigation is None  # NEVER fabricated!
    assert resp2.consolidated_output.routing is not None
    assert resp2.consolidated_output.sla is not None


def test_quota_error_and_missing_prerequisites_skip_investigation_without_retrying(
    db_session: Session,
) -> None:
    # 1. Gemini 429 quota error on context_keeper -> NO retries, skips intent & investigation,
    # still executes deterministic routing_agent + sla_sentinel!
    quota_ctx = MockChatLLM(RuntimeError("429 RESOURCE_EXHAUSTED: Gemini quota exceeded"))
    unused_intent = MockChatLLM(RuntimeError("Should never be called"))
    unused_inv = MockChatLLM(RuntimeError("Should never be called"))

    resp = start_ticket_workflow(
        db_session,
        "TBO-78452",  # Low-priority ticket owned by AGT-PRIYA (already optimal -> no approval pause)
        context_llm=quota_ctx,
        intent_llm=unused_intent,
        investigation_llm=unused_inv,
        max_retries=2,
        retry_backoff_seconds=0.0,
    )
    assert quota_ctx.runnable.call_count == 1  # Quota error MUST NOT be retried
    assert unused_intent.runnable.call_count == 0
    assert unused_inv.runnable.call_count == 0
    assert "context_keeper" in resp.failed_nodes
    assert "routing_agent" in resp.completed_nodes
    assert "sla_sentinel" in resp.completed_nodes
    assert resp.status == WorkflowStatus.PARTIAL_FAILURE
    assert resp.consolidated_output is not None
    assert resp.consolidated_output.customer_and_booking_context is None

    # 2. Intent Classifier fails -> Investigation MUST NOT execute (missing prerequisites)
    ctx_ok = MockChatLLM(
        ContextKeeperLLMOutput(
            customer_summary="Arjun Menon at Apex Pacific Tours.",
            booking_summary="Confirmed Park Hyatt Tokyo booking TBOH-91021.",
            previous_issue_summary="No prior tickets.",
            important_context=[],
            missing_information=[],
        )
    )
    bad_intent = MockChatLLM({"invalid": "schema_failure"})
    inv_sentinel = MockChatLLM(RuntimeError("Investigation must not run without intent"))

    resp_missing_prereq = start_ticket_workflow(
        db_session,
        "TBO-78452",
        request=RunWorkflowRequest(force_new=True),
        context_llm=ctx_ok,
        intent_llm=bad_intent,
        investigation_llm=inv_sentinel,
        max_retries=0,
        retry_backoff_seconds=0.0,
    )
    assert inv_sentinel.runnable.call_count == 0
    assert "context_keeper" in resp_missing_prereq.completed_nodes
    assert "intent_classifier" in resp_missing_prereq.failed_nodes
    assert "investigation" not in resp_missing_prereq.completed_nodes
    assert resp_missing_prereq.status == WorkflowStatus.PARTIAL_FAILURE


def test_low_confidence_discrepancies_duplicate_requests_and_missing_ticket(
    db_session: Session,
) -> None:
    ctx_dup = MockChatLLM(
        ContextKeeperLLMOutput(
            customer_summary="Matteo Conti at EuroVista B2B Travel.",
            booking_summary="TBOH-91016 has duplicate charge PAY-1009 (EUR 1,890).",
            previous_issue_summary="First ticket on TBOH-91016.",
            important_context=["Duplicate capture PAY-1009"],
            missing_information=[],
        )
    )
    low_conf_intent = MockChatLLM(
        IntentClassificationLLMOutput(
            intent=IntentCategory.DUPLICATE_PAYMENT,
            confidence=0.61,  # low confidence -> requires_human_review=True
            priority=TicketPriority.HIGH,
            extracted_entities=ExtractedEntities(booking_id="TBOH-91016"),
            reasoning_summary="Possible duplicate card capture.",
            requires_human_review=False,
        )
    )
    disc_inv = MockChatLLM(
        InvestigationLLMOutput(
            issue_summary="Duplicate payment PAY-1009 detected on TBOH-91016.",
            findings=[
                InvestigationFinding(
                    area=FindingArea.PAYMENT,
                    status=FindingStatus.DISCREPANCY,
                    finding="PAY-1009 is a duplicate EUR 1,890.00 capture with 0.00 refunded.",
                    evidence_ids=["PAY-1009"],
                    confidence=0.96,
                )
            ],
            root_cause_hypothesis="Hypothesis: Gateway timeout retried capture.",
            evidence=[
                InvestigationEvidence(
                    record_type="payment",
                    record_id="PAY-1009",
                    field="is_duplicate",
                    observed_value="True",
                    source_table="payments",
                )
            ],
            missing_information=[],
            recommended_next_steps=["Contact payments desk to reverse PAY-1009."],
            requires_human_review=True,
        )
    )

    with _build_client(
        db_session,
        context_llm=ctx_dup,
        intent_llm=low_conf_intent,
        investigation_llm=disc_inv,
    ) as client:
        # 1. Missing ticket -> 404
        assert client.post("/api/workflows/tickets/TBO-NO-SUCH/run").status_code == 404
        assert client.get("/api/workflows/wf-unknown").status_code == 404

        # 2. First run with idempotency_key
        r1 = client.post(
            "/api/workflows/tickets/TBO-78442/run",
            json={"idempotency_key": "idem-78442-001"},
        )
        assert r1.status_code == 200
        b1 = r1.json()
        assert b1["duplicate_reused"] is False
        assert b1["consolidated_output"]["intent_classification"]["requires_human_review"] is True
        assert len(b1["consolidated_output"]["verified_facts"]["unresolved_discrepancies"]) == 1

        # 3. Duplicate request with same idempotency_key -> reused with ZERO new LLM calls
        r2 = client.post(
            "/api/workflows/tickets/TBO-78442/run",
            json={"idempotency_key": "idem-78442-001"},
        )
        assert r2.status_code == 200
        assert r2.json()["thread_id"] == b1["thread_id"]
        assert r2.json()["duplicate_reused"] is True
        assert ctx_dup.runnable.call_count == 1

        # 4. Colliding second run on active awaiting_approval ticket without force_new -> 409 Conflict
        r3 = client.post("/api/workflows/tickets/TBO-78442/run")
        assert r3.status_code == 409

    # 5. Direct graph invocation with missing ticket handles failure cleanly without crashing
    engine = db_session.get_bind()
    graph = build_ticket_workflow_graph(checkpointer=SQLAlchemyCheckpointSaver(engine))
    missing_out = graph.invoke(
        {"ticket_id": "TBO-MISSING-DIRECT"},
        config={
            "configurable": {
                "thread_id": "wf-direct-missing",
                "session_factory": sessionmaker(bind=engine, expire_on_commit=False),
            }
        },
    )
    assert missing_out["workflow_status"] == "failed"
    assert "load_ticket" in missing_out["failed_nodes"]
