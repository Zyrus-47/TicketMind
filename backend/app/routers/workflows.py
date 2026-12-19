"""FastAPI routes for LangGraph multi-agent workflow orchestration."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Body, Depends, Header, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.database import get_db
from app.orchestration import service as workflow_service
from app.orchestration import streaming as workflow_streaming
from app.orchestration.schemas import (
    ResumeWorkflowRequest,
    RunWorkflowRequest,
    WorkflowStatusResponse,
)
from app.routers.agents import (
    get_context_keeper_llm,
    get_intent_classifier_llm,
    get_investigation_llm,
)
from app.services.agent_service import TicketNotFoundError

router = APIRouter(prefix="/api/workflows", tags=["Workflows"])


def _handle_workflow_errors(exc: Exception) -> HTTPException:
    if isinstance(exc, (TicketNotFoundError, workflow_service.WorkflowNotFoundError)):
        return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    if isinstance(exc, workflow_service.WorkflowConflictError):
        return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc))
    if isinstance(exc, SQLAlchemyError):
        return HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="A database error occurred while managing the workflow.",
        )
    return HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Unexpected error while executing workflow.",
    )


@router.post(
    "/tickets/{ticket_id}/run",
    response_model=WorkflowStatusResponse,
    summary="Start a coordinated 5-agent LangGraph workflow for a ticket",
)
def run_ticket_workflow(
    ticket_id: str,
    payload: RunWorkflowRequest | None = Body(default=None),
    x_gemini_api_key: str | None = Header(default=None, alias="X-Gemini-API-Key"),
    db: Session = Depends(get_db),
    context_llm: Any | None = Depends(get_context_keeper_llm),
    intent_llm: Any | None = Depends(get_intent_classifier_llm),
    investigation_llm: Any | None = Depends(get_investigation_llm),
) -> WorkflowStatusResponse:
    try:
        return workflow_service.start_ticket_workflow(
            db,
            ticket_id,
            request=payload,
            context_llm=context_llm,
            intent_llm=intent_llm,
            investigation_llm=investigation_llm,
            api_key_override=x_gemini_api_key,
        )
    except Exception as exc:
        raise _handle_workflow_errors(exc) from exc


@router.post(
    "/tickets/{ticket_id}/stream",
    summary="Stream a coordinated 5-agent LangGraph workflow via Server-Sent Events (SSE)",
)
def stream_ticket_workflow(
    ticket_id: str,
    payload: RunWorkflowRequest | None = Body(default=None),
    x_gemini_api_key: str | None = Header(default=None, alias="X-Gemini-API-Key"),
    db: Session = Depends(get_db),
    context_llm: Any | None = Depends(get_context_keeper_llm),
    intent_llm: Any | None = Depends(get_intent_classifier_llm),
    investigation_llm: Any | None = Depends(get_investigation_llm),
) -> StreamingResponse:
    try:
        execution, is_reused = workflow_streaming.prepare_streaming_workflow(
            db,
            ticket_id,
            request=payload,
        )
    except Exception as exc:
        raise _handle_workflow_errors(exc) from exc

    generator = workflow_streaming.stream_ticket_workflow_events(
        db,
        execution,
        is_reused=is_reused,
        request=payload,
        context_llm=context_llm,
        intent_llm=intent_llm,
        investigation_llm=investigation_llm,
        api_key_override=x_gemini_api_key,
    )
    return StreamingResponse(
        generator,
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
            "X-Workflow-Thread-Id": execution.thread_id,
        },
    )


@router.get(
    "/tickets/{ticket_id}/latest",
    response_model=WorkflowStatusResponse | None,
    summary="Retrieve the latest persisted workflow execution for a ticket (read-only)",
)
def get_latest_ticket_workflow(
    ticket_id: str,
    db: Session = Depends(get_db),
) -> WorkflowStatusResponse | None:
    try:
        return workflow_service.get_latest_workflow_for_ticket(db, ticket_id)
    except Exception as exc:
        raise _handle_workflow_errors(exc) from exc


@router.get(
    "/{thread_id}",
    response_model=WorkflowStatusResponse,
    summary="Retrieve persisted workflow execution status and consolidated outputs",
)
def get_workflow_status(
    thread_id: str,
    db: Session = Depends(get_db),
) -> WorkflowStatusResponse:
    try:
        return workflow_service.get_workflow_execution(db, thread_id)
    except Exception as exc:
        raise _handle_workflow_errors(exc) from exc


@router.post(
    "/{thread_id}/resume",
    response_model=WorkflowStatusResponse,
    summary="Resume an interrupted workflow with an operator approval or rejection decision",
)
def resume_workflow(
    thread_id: str,
    payload: ResumeWorkflowRequest,
    db: Session = Depends(get_db),
) -> WorkflowStatusResponse:
    try:
        return workflow_service.resume_ticket_workflow(
            db,
            thread_id,
            request=payload,
        )
    except Exception as exc:
        raise _handle_workflow_errors(exc) from exc
