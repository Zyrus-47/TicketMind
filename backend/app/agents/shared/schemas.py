"""Shared Pydantic schemas for agent execution endpoints and stored results."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class AgentRunMetadata(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    result_id: int
    ticket_id: str
    agent_name: str
    model_name: str
    status: str
    manual_override: dict[str, Any] | None = None
    error_message: str | None = None
    created_at: datetime


class StoredAgentResultEnvelope(BaseModel):
    metadata: AgentRunMetadata
    output: dict[str, Any] | None = None


class AgentResultsResponse(BaseModel):
    ticket_id: str
    context_keeper: StoredAgentResultEnvelope | None = None
    intent_classifier: StoredAgentResultEnvelope | None = None
    investigation: StoredAgentResultEnvelope | None = None
    routing_agent: StoredAgentResultEnvelope | None = None
    sla_sentinel: StoredAgentResultEnvelope | None = None
    available_agents: list[str] = Field(default_factory=list)
