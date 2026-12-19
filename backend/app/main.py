"""TicketMind FastAPI application entrypoint."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError

from app.config import get_settings
from app.database import reset_engine
from app.routers import agents, bookings, customers, health, tickets, workflows
from app.services.sla_monitor import start_sla_scheduler, stop_sla_scheduler


@asynccontextmanager
async def lifespan(_app: FastAPI):
    start_sla_scheduler()
    try:
        yield
    finally:
        stop_sla_scheduler()
        reset_engine()


def create_app() -> FastAPI:
    settings = get_settings()

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description=(
            "TicketMind AI-powered multi-agent travel agency ticket management API "
            "with PostgreSQL + Alembic persistence, five specialized agents, LangGraph "
            "orchestration, Server-Sent Events (SSE) streaming, and human-in-the-loop approvals."
        ),
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["X-Workflow-Thread-Id"],
    )

    @app.exception_handler(SQLAlchemyError)
    async def sqlalchemy_exception_handler(_request: Request, _exc: SQLAlchemyError) -> JSONResponse:
        # Never leak raw database connection strings or internal SQL details to clients.
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"detail": "A database error occurred while processing the request."},
        )

    app.include_router(health.router)
    app.include_router(tickets.router)
    app.include_router(bookings.router)
    app.include_router(customers.router)
    app.include_router(agents.router)
    app.include_router(workflows.router)

    return app


app = create_app()
