"""Agent 2 — Intent Classification execution implementation."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.agents.intent_classifier.prompts import INTENT_CLASSIFIER_PROMPT
from app.agents.intent_classifier.schemas import (
    IntentClassificationLLMOutput,
    IntentClassificationOutput,
    ManualOverrideInput,
    VerifiedEntityBundle,
)
from app.agents.intent_classifier.tools import (
    PRIORITY_RANK,
    sanitize_extracted_entities,
    verify_ticket_entities,
)
from app.agents.llm.client import get_gemini_chat_model, invoke_structured_llm
from app.agents.shared.utils import to_json_safe
from app.models import Ticket

HUMAN_REVIEW_CONFIDENCE_THRESHOLD = 0.75


class IntentClassifierAgent:
    """Classifies ticket intent, extracts verified entities, scores priority, and respects manual overrides."""

    agent_name = "intent_classifier"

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
        manual_override: ManualOverrideInput | None = None,
    ) -> tuple[IntentClassificationOutput, str, VerifiedEntityBundle]:
        """Run DB verification, Gemini classification, anti-hallucination guard, and override rules."""
        bundle = verify_ticket_entities(db, ticket)
        llm, model_name = self._resolve_llm()

        prompt_messages = INTENT_CLASSIFIER_PROMPT.format_messages(
            ticket_id=ticket.id,
            classification_context_json=to_json_safe(bundle.model_dump()),
        )
        llm_result = invoke_structured_llm(llm, prompt_messages, IntentClassificationLLMOutput)

        # 1. Strip any ungrounded/hallucinated identifiers
        grounded_entities = sanitize_extracted_entities(llm_result.extracted_entities, bundle)

        # 2. Enforce deterministic travel-ops priority floor unless overridden by a human operator
        ai_priority = llm_result.priority
        if PRIORITY_RANK[bundle.business_priority_floor] > PRIORITY_RANK[ai_priority]:
            ai_priority = bundle.business_priority_floor

        final_intent = llm_result.intent
        final_priority = ai_priority
        reasoning_parts = [llm_result.reasoning_summary.strip()]

        # 3. Apply human operator manual override precedence when provided
        override_applied = False
        if manual_override is not None:
            override_notes: list[str] = []
            if manual_override.intent is not None:
                if manual_override.intent != final_intent:
                    override_notes.append(
                        f"intent overridden from '{final_intent.value}' to '{manual_override.intent.value}'"
                    )
                final_intent = manual_override.intent
                override_applied = True
            if manual_override.priority is not None:
                if manual_override.priority != final_priority:
                    override_notes.append(
                        f"priority overridden from '{final_priority.value}' to '{manual_override.priority.value}'"
                    )
                final_priority = manual_override.priority
                override_applied = True

            if override_applied:
                actor = manual_override.operator_name or "human operator"
                reason_suffix = f" ({manual_override.reason})" if manual_override.reason else ""
                note_detail = "; ".join(override_notes) if override_notes else "confirmed AI selection"
                reasoning_parts.append(f"Manual override by {actor}: {note_detail}{reason_suffix}.")

        confidence = max(0.0, min(1.0, round(float(llm_result.confidence), 4)))
        requires_human_review = (
            False
            if (
                manual_override is not None
                and manual_override.intent is not None
                and manual_override.priority is not None
            )
            else (
                llm_result.requires_human_review
                or confidence < HUMAN_REVIEW_CONFIDENCE_THRESHOLD
                or len(bundle.unverified_booking_ids) > 0
            )
        )

        output = IntentClassificationOutput(
            ticket_id=ticket.id,
            intent=final_intent,
            confidence=confidence,
            priority=final_priority,
            extracted_entities=grounded_entities,
            reasoning_summary=" ".join(reasoning_parts),
            requires_human_review=requires_human_review,
        )
        return output, model_name, bundle
