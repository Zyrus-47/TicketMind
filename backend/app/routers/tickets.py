"""Tickets API router."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.enums import Region, TicketPriority, TicketStatus
from app.schemas.ticket import PaginatedTicketsResponse, TicketDetailResponse
from app.services import ticket_service

router = APIRouter(prefix="/api/tickets", tags=["Tickets"])


@router.get("", response_model=PaginatedTicketsResponse, summary="List support tickets with pagination")
def get_tickets(
    page: int = Query(default=1, ge=1, description="1-based page number"),
    page_size: int = Query(default=10, ge=1, le=100, description="Items per page"),
    ticket_status: TicketStatus | None = Query(default=None, alias="status"),
    priority: TicketPriority | None = Query(default=None),
    region: Region | None = Query(default=None),
    intent: str | None = Query(default=None, min_length=1, max_length=64),
    include_historical: bool = Query(default=True),
    db: Session = Depends(get_db),
) -> PaginatedTicketsResponse:
    return ticket_service.list_tickets(
        db,
        page=page,
        page_size=page_size,
        status=ticket_status.value if ticket_status else None,
        priority=priority.value if priority else None,
        region=region.value if region else None,
        intent=intent,
        include_historical=include_historical,
    )


@router.get("/{ticket_id}", response_model=TicketDetailResponse, summary="Get ticket details")
def get_ticket(ticket_id: str, db: Session = Depends(get_db)) -> TicketDetailResponse:
    ticket = ticket_service.get_ticket_detail(db, ticket_id)
    if ticket is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Ticket '{ticket_id}' not found.",
        )
    return ticket
