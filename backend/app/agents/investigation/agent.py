"""Agent 3 — Investigation Agent implementation with strict DB evidence grounding."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.agents.context_keeper.schemas import ContextKeeperOutput
from app.agents.intent_classifier.schemas import IntentClassificationOutput
from app.agents.investigation.prompts import INVESTIGATION_PROMPT
from app.agents.investigation.schemas import (
    FindingStatus,
    InvestigationBundle,
    InvestigationEvidence,
    InvestigationFinding,
    InvestigationLLMOutput,
    InvestigationOutput,
    InvestigationStatus,
)
from app.agents.investigation.tools import run_targeted_investigation_tools
from app.agents.llm.client import get_gemini_chat_model, invoke_structured_llm
from app.agents.shared.utils import dedupe_preserve_order, to_json_safe
from app.models import Ticket

UNCERTAIN_CONFIDENCE_THRESHOLD = 0.75


def _evidence_key(ev: InvestigationEvidence) -> tuple[str, str, str, str]:
    return (
        ev.record_id.strip().lower(),
        ev.field.strip().lower(),
        ev.observed_value.strip().lower(),
        ev.source_table.strip().lower(),
    )


def validate_and_ground_investigation(
    ticket_id: str,
    llm_result: InvestigationLLMOutput,
    bundle: InvestigationBundle,
) -> tuple[InvestigationOutput, int]:
    """Validate LLM findings and evidence against deterministic DB records.

    Returns (grounded_output, rejected_hallucination_count).
    """
    grounded_by_key: dict[tuple[str, str, str, str], InvestigationEvidence] = {
        _evidence_key(ev): ev for ev in bundle.grounded_evidence
    }
    valid_record_ids = {ev.record_id for ev in bundle.grounded_evidence}
    planned_area_set = set(bundle.planned_areas)

    rejected_count = 0

    # 1. Validate LLM-returned evidence strictly against DB-observed facts
    validated_evidence: list[InvestigationEvidence] = []
    seen_evidence_keys: set[tuple[str, str, str, str]] = set()
    for ev in llm_result.evidence:
        key = _evidence_key(ev)
        if key in grounded_by_key:
            if key not in seen_evidence_keys:
                seen_evidence_keys.add(key)
                validated_evidence.append(grounded_by_key[key])
        else:
            rejected_count += 1

    # 2. Validate findings: restrict to planned areas & strip invented evidence_ids
    validated_findings: list[InvestigationFinding] = []
    referenced_ids: set[str] = set()
    for f in llm_result.findings:
        if f.area not in planned_area_set:
            continue

        grounded_ids: list[str] = []
        had_invalid_id = False
        for eid in f.evidence_ids:
            if eid in valid_record_ids:
                if eid not in grounded_ids:
                    grounded_ids.append(eid)
                    referenced_ids.add(eid)
            else:
                rejected_count += 1
                had_invalid_id = True

        # Lower confidence if finding cited fabricated record IDs
        confidence = max(0.0, min(1.0, round(float(f.confidence), 4)))
        if had_invalid_id and not grounded_ids:
            confidence = min(confidence, 0.5)

        validated_findings.append(
            InvestigationFinding(
                area=f.area,
                status=f.status,
                finding=f.finding.strip(),
                evidence_ids=grounded_ids,
                confidence=confidence,
            )
        )

    # 3. Ensure returned evidence includes verified DB evidence backing the findings
    if not validated_evidence and bundle.grounded_evidence:
        if referenced_ids:
            validated_evidence = [
                ev for ev in bundle.grounded_evidence if ev.record_id in referenced_ids
            ]
        else:
            validated_evidence = list(bundle.grounded_evidence[:12])

    merged_missing = dedupe_preserve_order(
        list(bundle.detected_missing_information) + list(llm_result.missing_information)
    )
    next_steps = dedupe_preserve_order(list(llm_result.recommended_next_steps))

    has_low_confidence = any(
        f.confidence < UNCERTAIN_CONFIDENCE_THRESHOLD for f in validated_findings
    )
    has_discrepancy = bool(bundle.deterministic_discrepancies) or any(
        f.status == FindingStatus.DISCREPANCY for f in validated_findings
    )
    has_unavailable = any(f.status == FindingStatus.UNAVAILABLE for f in validated_findings)
    missing_booking = bundle.booking_details is None and any(
        a.value == "booking" for a in bundle.planned_areas
    )

    requires_human_review = (
        llm_result.requires_human_review
        or rejected_count > 0
        or has_low_confidence
        or has_discrepancy
        or has_unavailable
        or missing_booking
    )

    if missing_booking or (
        has_unavailable
        and not any(f.status == FindingStatus.VERIFIED for f in validated_findings)
    ):
        inv_status = InvestigationStatus.INCOMPLETE_DATA
    elif requires_human_review:
        inv_status = InvestigationStatus.NEEDS_REVIEW
    else:
        inv_status = InvestigationStatus.COMPLETED

    output = InvestigationOutput(
        ticket_id=ticket_id,
        investigation_status=inv_status,
        issue_summary=llm_result.issue_summary.strip(),
        findings=validated_findings,
        root_cause_hypothesis=llm_result.root_cause_hypothesis.strip(),
        evidence=validated_evidence,
        missing_information=merged_missing,
        recommended_next_steps=next_steps,
        requires_human_review=requires_human_review,
    )
    return output, rejected_count


class InvestigationAgent:
    """Investigates travel bookings, payments, cancellations, and suppliers using read-only SQLAlchemy tools."""

    agent_name = "investigation"

    def __init__(
        self,
        *,
        llm: Any | None = None,
        api_key_override: str | None = None,
        model_override: str | None = None,
    ) -> None:
        self._llm = llm
        self._api_key_override = api_key_override
        self._model_override = model_override

    def _resolve_llm(self) -> tuple[Any, str]:
        if self._llm is not None:
            model_name = getattr(self._llm, "model", None) or getattr(
                self._llm, "model_name", "custom-llm"
            )
            return self._llm, str(model_name)

        llm = get_gemini_chat_model(
            api_key_override=self._api_key_override,
            model_override=self._model_override,
            temperature=0.0,
        )
        return llm, str(getattr(llm, "model", "gemini-2.5-flash"))

    def run(
        self,
        db: Session,
        ticket: Ticket,
        *,
        context_output: ContextKeeperOutput,
        intent_output: IntentClassificationOutput,
        include_supplier_messages: bool = True,
    ) -> tuple[InvestigationOutput, str, InvestigationBundle, int]:
        """Run targeted DB investigation tools, synthesise with Gemini, and validate all evidence."""
        bundle = run_targeted_investigation_tools(
            db,
            ticket,
            context_output,
            intent_output,
            include_supplier_messages=include_supplier_messages,
        )
        llm, model_name = self._resolve_llm()

        phase2_summary = {
            "context_keeper": context_output.model_dump(mode="json"),
            "intent_classifier": intent_output.model_dump(mode="json"),
        }
        prompt_messages = INVESTIGATION_PROMPT.format_messages(
            ticket_id=ticket.id,
            phase2_summary_json=to_json_safe(phase2_summary),
            investigation_bundle_json=to_json_safe(bundle.model_dump(mode="json")),
        )
        llm_result = invoke_structured_llm(llm, prompt_messages, InvestigationLLMOutput)

        output, rejected_count = validate_and_ground_investigation(
            ticket.id,
            llm_result,
            bundle,
        )
        return output, model_name, bundle, rejected_count
