"""Backend SSE streaming tests for LangGraph workflow progress, interrupts, retries, and disconnects."""

from __future__ import annotations

from collections.abc import Generator
import json
import time
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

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
from app.models.enums import TicketPriority
from app.orchestration.streaming import (
    prepare_streaming_workflow,
    stream_ticket_workflow_events,
)
from app.routers.agents import (
    get_context_keeper_llm,
    get_intent_classifier_llm,
    get_investigation_llm,
)


class _SequenceMockRunnable:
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


def _parse_sse_events(body: str) -> list[dict[str, Any]]:
    events: list[dict[str, Any]] = []
    for block in body.strip().split("\n\n"):
        if not block.strip() or block.strip().startswith(":"):
            continue
        event_name = None
        data_lines: list[str] = []
        for line in block.splitlines():
            if line.startswith("event:"):
                event_name = line[len("event:") :].strip()
            elif line.startswith("data:"):
                data_lines.append(line[len("data:") :].strip())
        if data_lines:
            parsed = json.loads("\n".join(data_lines))
            if event_name:
                assert parsed["event"] == event_name
            events.append(parsed)
    return events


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


def _mocks_for_78432() -> tuple[MockChatLLM, MockChatLLM, MockChatLLM]:
    ctx = MockChatLLM(
        ContextKeeperLLMOutput(
            customer_summary="Hannah Fischer (VIP) at EuroVista B2B Travel.",
            booking_summary="Confirmed Four Seasons Milan TBOH-65118 (EUR 6,900).",
            previous_issue_summary="Linked prior ticket TBO-78112.",
            important_context=["Active supplier thread ST-78432"],
            missing_information=[],
        )
    )
    intent = MockChatLLM(
        IntentClassificationLLMOutput(
            intent=IntentCategory.HOTEL_RESERVATION,
            confidence=0.95,
            priority=TicketPriority.MEDIUM,
            extracted_entities=ExtractedEntities(booking_id="TBOH-65118"),
            reasoning_summary="Hotel suite reservation guarantee.",
            requires_human_review=False,
        )
    )
    inv = MockChatLLM(
        InvestigationLLMOutput(
            issue_summary="Booking TBOH-65118 Confirmed; suites 408 & 410 blocked.",
            findings=[
                InvestigationFinding(
                    area=FindingArea.BOOKING,
                    status=FindingStatus.VERIFIED,
                    finding="Booking TBOH-65118 is Confirmed.",
                    evidence_ids=["TBOH-65118"],
                    confidence=0.97,
                )
            ],
            root_cause_hypothesis="Hypothesis: Awaiting transfer from MENA triage to EUR desk.",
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
            recommended_next_steps=["Transfer ticket to Lucas Meyer (EUR)."],
            requires_human_review=False,
        )
    )
    return ctx, intent, inv


def test_sse_stream_sequence_parallel_nodes_interrupt_and_latest_recovery(
    db_session: Session,
) -> None:
    ctx, intent, inv = _mocks_for_78432()
    with _build_client(db_session, context_llm=ctx, intent_llm=intent, investigation_llm=inv) as client:
        resp = client.post(
            "/api/workflows/tickets/TBO-78432/stream",
            json={"idempotency_key": "sse-idem-78432"},
        )
        assert resp.status_code == 200
        assert "text/event-stream" in resp.headers["content-type"]
        thread_id = resp.headers["x-workflow-thread-id"]
        assert thread_id.startswith("wf-TBO-78432-")

        events = _parse_sse_events(resp.text)
        event_types = [e["event"] for e in events]

        assert event_types[0] == "workflow_started"
        assert "node_started" in event_types
        assert "node_completed" in event_types
        assert "approval_required" in event_types
        assert event_types[-1] == "workflow_interrupted"

        # All 5 agents emitted agent_output events
        agent_outputs = [e["data"]["agent"] for e in events if e["event"] == "agent_output"]
        assert set(agent_outputs) == {
            "context_keeper",
            "intent_classifier",
            "investigation",
            "routing_agent",
            "sla_sentinel",
        }
        # Parallel routing + sla both started and completed after investigation
        inv_complete_idx = next(
            i for i, e in enumerate(events) if e["event"] == "node_completed" and e["node"] == "investigation"
        )
        routing_start_idx = next(
            i for i, e in enumerate(events) if e["event"] == "node_started" and e["node"] == "routing_agent"
        )
        sla_start_idx = next(
            i for i, e in enumerate(events) if e["event"] == "node_started" and e["node"] == "sla_sentinel"
        )
        assert routing_start_idx > inv_complete_idx
        assert sla_start_idx > inv_complete_idx

        # Duplicate stream with same idempotency_key replays stored state without calling LLMs
        dup_resp = client.post(
            "/api/workflows/tickets/TBO-78432/stream",
            json={"idempotency_key": "sse-idem-78432"},
        )
        assert dup_resp.status_code == 200
        dup_events = _parse_sse_events(dup_resp.text)
        assert dup_events[0]["data"]["duplicate_reused"] is True
        assert ctx.runnable.call_count == 1

        # Active collision without idempotency_key or force_new returns 409 before opening SSE
        conflict_resp = client.post("/api/workflows/tickets/TBO-78432/stream")
        assert conflict_resp.status_code == 409

        # Latest workflow lookup recovers the awaiting_approval workflow cleanly
        latest = client.get("/api/workflows/tickets/TBO-78432/latest")
        assert latest.status_code == 200
        assert latest.json()["thread_id"] == thread_id
        assert latest.json()["status"] == "awaiting_approval"

        # Approve & resume via REST endpoint
        resumed = client.post(
            f"/api/workflows/{thread_id}/resume",
            json={
                "decision": "approve",
                "operator_name": "Elena Rostova",
                "reason": "Approved EUR handoff from SSE flow.",
                "apply_routing": True,
                "apply_escalation": False,
            },
        )
        assert resumed.status_code == 200
        assert resumed.json()["status"] == "completed"


def test_sse_stream_partial_failure_and_retry_events(db_session: Session) -> None:
    ctx_ok = ContextKeeperLLMOutput(
        customer_summary="Arjun Menon at Apex Pacific Tours.",
        booking_summary="Confirmed Park Hyatt Tokyo TBOH-91021.",
        previous_issue_summary="No prior tickets.",
        important_context=[],
        missing_information=[],
    )
    flaky_ctx = MockChatLLM([ConnectionError("Transient 503"), ctx_ok])
    quota_intent = MockChatLLM(RuntimeError("429 RESOURCE_EXHAUSTED: quota exceeded"))

    with _build_client(db_session, context_llm=flaky_ctx, intent_llm=quota_intent) as client:
        resp = client.post("/api/workflows/tickets/TBO-78452/stream")
        assert resp.status_code == 200
        events = _parse_sse_events(resp.text)
        types = [e["event"] for e in events]

        assert "retry_started" in types
        assert any(e["event"] == "node_failed" and e["node"] == "intent_classifier" for e in events)
        assert events[-1]["event"] == "workflow_completed"
        assert events[-1]["status"] == "partial_failure"


def test_sse_client_disconnect_does_not_corrupt_workflow_state(db_session: Session) -> None:
    ctx, intent, inv = _mocks_for_78432()
    execution, is_reused = prepare_streaming_workflow(db_session, "TBO-78432")
    gen = stream_ticket_workflow_events(
        db_session,
        execution,
        is_reused=is_reused,
        context_llm=ctx,
        intent_llm=intent,
        investigation_llm=inv,
        retry_backoff_seconds=0.0,
    )

    # Read only the first SSE event (`workflow_started`) and immediately disconnect (close generator)
    first_chunk = next(gen)
    assert "workflow_started" in first_chunk
    gen.close()

    # Wait briefly for background worker thread to finish persisting clean state
    deadline = time.time() + 5.0
    recovered = None
    while time.time() < deadline:
        db_session.expire_all()
        with _build_client(db_session) as client:
            r = client.get(f"/api/workflows/{execution.thread_id}")
            assert r.status_code == 200
            body = r.json()
            if body["status"] == "awaiting_approval":
                recovered = body
                break
        time.sleep(0.1)

    assert recovered is not None
    assert recovered["status"] == "awaiting_approval"
    assert len(recovered["pending_approvals"]) >= 1
