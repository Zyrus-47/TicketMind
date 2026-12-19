"""Domain enumerations shared by SQLAlchemy models and Pydantic schemas."""

from __future__ import annotations

import enum


class TicketStatus(str, enum.Enum):
    OPEN = "Open"
    IN_PROGRESS = "In Progress"
    PENDING = "Pending"
    RESOLVED = "Resolved"
    ESCALATED = "Escalated"


class TicketPriority(str, enum.Enum):
    LOW = "Low"
    MEDIUM = "Medium"
    HIGH = "High"
    CRITICAL = "Critical"


class BookingStatus(str, enum.Enum):
    CONFIRMED = "Confirmed"
    PENDING = "Pending"
    CANCELLED = "Cancelled"
    CHECKED_IN = "Checked In"
    COMPLETED = "Completed"
    SYNC_FAILED = "Sync Failed"


class PaymentType(str, enum.Enum):
    CHARGE = "Charge"
    REFUND = "Refund"
    WALLET_CREDIT = "Wallet Credit"


class PaymentStatus(str, enum.Enum):
    COMPLETED = "Completed"
    PENDING = "Pending"
    FAILED = "Failed"
    DUPLICATE = "Duplicate"
    REVERSED = "Reversed"


class CancellationStatus(str, enum.Enum):
    REQUESTED = "Requested"
    APPROVED = "Approved"
    PENALIZED = "Penalized"
    WAIVER_REQUESTED = "Waiver Requested"
    WAIVED = "Waived"
    COMPLETED = "Completed"


class MessageVisibility(str, enum.Enum):
    EXTERNAL = "external"
    INTERNAL = "internal"
    SUPPLIER = "supplier"


class SideThreadType(str, enum.Enum):
    SUPPLIER = "supplier"
    INTERNAL = "internal"


class UserRole(str, enum.Enum):
    AGENT = "agent"
    ESCALATION_MANAGER = "escalation_manager"
    LEAD = "lead"
    REQUESTER = "requester"


class Region(str, enum.Enum):
    MENA = "MENA"
    APAC = "APAC"
    EUR = "EUR"
    LATAM = "LATAM"
