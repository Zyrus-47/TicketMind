"""Health check router."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import check_db_connection, get_db
from app.schemas.common import DatabaseStatus, HealthResponse

router = APIRouter(tags=["Health"])


@router.get("/health", response_model=HealthResponse, summary="Check API and database health")
def health_check(response: Response, db: Session = Depends(get_db)) -> HealthResponse:
    settings = get_settings()
    db_connected = check_db_connection(db)
    dialect = db.bind.dialect.name if db.bind is not None else settings.database_dialect

    if not db_connected:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE

    return HealthResponse(
        status="ok" if db_connected else "degraded",
        app_name=settings.app_name,
        version=settings.app_version,
        mode=settings.app_mode,
        database=DatabaseStatus(connected=db_connected, dialect=dialect),
    )
