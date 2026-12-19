"""Agent 1 — Context Keeper execution implementation."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.agents.context_keeper.prompts import CONTEXT_KEEPER_PROMPT
from app.agents.context_keeper.schemas import (
    ContextKeeperBundle,
    ContextKeeperLLMOutput,
    ContextKeeperOutput,
)
from app.agents.context_keeper.tools import collect_context_bundle
from app.agents.llm.client import get_gemini_chat_model, invoke_structured_llm
from app.agents.shared.utils import dedupe_preserve_order, to_json_safe
from app.models import Ticket


class ContextKeeperAgent:
    """Retrieves real PostgreSQL ticket history & booking context and summarises via Gemini."""

    agent_name = "context_keeper"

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
        include_internal: bool = True,
    ) -> tuple[ContextKeeperOutput, str, ContextKeeperBundle]:
        """Run deterministic DB tools, call Gemini for structured summarisation, and ground output."""
        bundle = collect_context_bundle(db, ticket, include_internal=include_internal)
        llm, model_name = self._resolve_llm()

        prompt_messages = CONTEXT_KEEPER_PROMPT.format_messages(
            ticket_id=ticket.id,
            context_json=to_json_safe(bundle.model_dump()),
        )
        llm_result = invoke_structured_llm(llm, prompt_messages, ContextKeeperLLMOutput)

        # Deterministically enforce DB-grounded IDs and repeat-contact flag so the LLM cannot hallucinate them.
        grounded_related_ids = [rt.ticket_id for rt in bundle.related_tickets]
        merged_missing = dedupe_preserve_order(
            list(bundle.detected_missing_information) + list(llm_result.missing_information)
        )
        important_context = dedupe_preserve_order(list(llm_result.important_context))

        output = ContextKeeperOutput(
            ticket_id=ticket.id,
            customer_summary=llm_result.customer_summary.strip(),
            booking_summary=llm_result.booking_summary.strip(),
            related_ticket_ids=grounded_related_ids,
            previous_issue_summary=llm_result.previous_issue_summary.strip(),
            repeat_contact=len(grounded_related_ids) > 0,
            important_context=important_context,
            missing_information=merged_missing,
        )
        return output, model_name, bundle
