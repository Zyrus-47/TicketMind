"""Shared summary, pagination, and health schemas."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict


class ORMBase(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class DatabaseStatus(BaseModel):
    connected: bool
    dialect: str


class HealthResponse(BaseModel):
    status: str
    app_name: str
    version: str
    mode: str
    database: DatabaseStatus


class PaginationMeta(BaseModel):
    page: int
    page_size: int
    total: int
    total_pages: int
    has_next: bool
    has_prev: bool


class AgencySummary(ORMBase):
    id: str
    name: str
    region: str
    tier: str
    country: str


class UserSummary(ORMBase):
    id: str
    name: str
    email: str
    role: str
    region: str
    ranking: int
    current_load: int
    max_load: int
    availability: str


class CustomerSummary(ORMBase):
    id: str
    agency_id: str
    full_name: str
    email: str
    phone: str
    vip_tier: str
    country: str


class SupplierSummary(ORMBase):
    id: str
    name: str
    supplier_type: str
    region: str
    support_email: str
    finance_email: str | None = None
    sla_response_hours: int
