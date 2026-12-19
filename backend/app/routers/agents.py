"""API endpoints for running and retrieving Phase 2 AI agent results."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Body, Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from app.agents.context_keeper.schemas import ContextKeeperOutput, ContextKeeperRequest
from app.agents.intent_classifier.schemas import (
    IntentClassificationOutput,
    IntentClassificationRequest,
)
from app.agents.llm.client import (
    LLMConfigurationError,
    LLMQuotaError,
    LLMUnavailableError,
)
from app.agents.shared.schemas import AgentResultsResponse
from app.database import get_db
from app.services import agent_service

router = APIRouter(prefix="/api/agents", tags=["Agents"])


def get_context_keeper_llm() -> Any | None:
    """Dependency hook allowing tests to inject a mocked LLM without monkeypatching."""
    return None


def get_intent_classifier_llm() -> Any | None:
    """Dependency hook allowing tests to inject a mocked LLM without monkeypatching."""
    return None


def _handle_agent_errors(exc: Exception) -> HTTPException:
    if isinstance(exc, agent_service.TicketNotFoundError):
        return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    if isinstance(exc, LLMQuotaError):
        return HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=str(exc))
    if isinstance(exc, (LLMConfigurationError, LLMUnavailableError)):
        return HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc))
    return HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Unexpected error while executing agent.",
    )


@router.post(
    "/context/{ticket_id}",
    response_model=ContextKeeperOutput,
    summary="Run Context Keeper agent for a ticket",
)
def run_context_agent(
    ticket_id: str,
    payload: ContextKeeperRequest | None = Body(default=None),
    x_gemini_api_key: str | None = Header(default=None, alias="X-Gemini-API-Key"),
    db: Session = Depends(get_db),
    llm: Any | None = Depends(get_context_keeper_llm),
) -> ContextKeeperOutput:
    include_internal = payload.include_internal if payload is not None else True
    try:
        return agent_service.execute_context_keeper(
            db,
            ticket_id,
            include_internal=include_internal,
            llm=llm,
            api_key_override=x_gemini_api_key,
        )
    except Exception as exc:
        raise _handle_agent_errors(exc) from exc


@router.post(
    "/classify/{ticket_id}",
    response_model=IntentClassificationOutput,
    summary="Run Intent Classification agent for a ticket",
)
def run_classify_agent(
    ticket_id: str,
    payload: IntentClassificationRequest | None = Body(default=None),
    x_gemini_api_key: str | None = Header(default=None, alias="X-Gemini-API-Key"),
    db: Session = Depends(get_db),
    llm: Any | None = Depends(get_intent_classifier_llm),
) -> IntentClassificationOutput:
    manual_override = payload.manual_override if payload is not None else None
    try:
        return agent_service.execute_intent_classifier(
            db,
            ticket_id,
            manual_override=manual_override,
            llm=llm,
            api_key_override=x_gemini_api_key,
        )
    except Exception as exc:
        raise _handle_agent_errors(exc) from exc


@router.get(
    "/results/{ticket_id}",
    response_model=AgentResultsResponse,
    summary="Get latest stored agent results for a ticket without invoking LLMs",
)
def get_agent_results(
    ticket_id: str,
    db: Session = Depends(get_db),
) -> AgentResultsResponse:
    try:
        return agent_service.get_stored_agent_results(db, ticket_id)
    except Exception as exc:
        raise _handle_agent_errors(exc) from exc
