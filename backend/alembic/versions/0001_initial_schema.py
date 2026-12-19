"""Initial TicketMind schema (all 17 travel ops, agent result, workflow, and checkpoint tables).

Revision ID: 0001_initial_schema
Revises: None
Create Date: 2026-12-19 20:00:00+00:00
"""

from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0001_initial_schema"
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. agencies
    op.create_table(
        "agencies",
        sa.Column("id", sa.String(length=32), primary_key=True),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("region", sa.String(length=16), nullable=False),
        sa.Column("tier", sa.String(length=32), nullable=False, server_default="Gold"),
        sa.Column("country", sa.String(length=80), nullable=False),
        sa.Column("account_manager", sa.String(length=120), nullable=False),
        sa.Column("contact_email", sa.String(length=160), nullable=False, unique=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_agencies_region", "agencies", ["region"])

    # 2. users
    op.create_table(
        "users",
        sa.Column("id", sa.String(length=32), primary_key=True),
        sa.Column(
            "agency_id",
            sa.String(length=32),
            sa.ForeignKey("agencies.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("email", sa.String(length=160), nullable=False, unique=True),
        sa.Column("role", sa.String(length=32), nullable=False),
        sa.Column("region", sa.String(length=16), nullable=False),
        sa.Column("ranking", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("current_load", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("max_load", sa.Integer(), nullable=False, server_default="5"),
        sa.Column("availability", sa.String(length=24), nullable=False, server_default="Available"),
        sa.Column("on_shift", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("shift_window", sa.String(length=64), nullable=False, server_default="09:00-18:00 UTC"),
        sa.Column("specialties", sa.JSON(), nullable=False),
        sa.Column("supported_priorities", sa.JSON(), nullable=False),
        sa.Column("last_assigned_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_users_agency_id", "users", ["agency_id"])
    op.create_index("ix_users_email", "users", ["email"], unique=True)
    op.create_index("ix_users_role", "users", ["role"])
    op.create_index("ix_users_region", "users", ["region"])

    # 3. customers
    op.create_table(
        "customers",
        sa.Column("id", sa.String(length=32), primary_key=True),
        sa.Column(
            "agency_id",
            sa.String(length=32),
            sa.ForeignKey("agencies.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("full_name", sa.String(length=140), nullable=False),
        sa.Column("email", sa.String(length=160), nullable=False, unique=True),
        sa.Column("phone", sa.String(length=40), nullable=False),
        sa.Column("vip_tier", sa.String(length=32), nullable=False, server_default="Standard"),
        sa.Column("country", sa.String(length=80), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_customers_agency_id", "customers", ["agency_id"])
    op.create_index("ix_customers_email", "customers", ["email"], unique=True)

    # 4. suppliers
    op.create_table(
        "suppliers",
        sa.Column("id", sa.String(length=32), primary_key=True),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("supplier_type", sa.String(length=32), nullable=False, server_default="Hotel"),
        sa.Column("region", sa.String(length=16), nullable=False),
        sa.Column("support_email", sa.String(length=160), nullable=False),
        sa.Column("finance_email", sa.String(length=160), nullable=True),
        sa.Column("sla_response_hours", sa.Integer(), nullable=False, server_default="4"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_suppliers_region", "suppliers", ["region"])

    # 5. bookings
    op.create_table(
        "bookings",
        sa.Column("id", sa.String(length=32), primary_key=True),
        sa.Column(
            "agency_id",
            sa.String(length=32),
            sa.ForeignKey("agencies.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "customer_id",
            sa.String(length=32),
            sa.ForeignKey("customers.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "supplier_id",
            sa.String(length=32),
            sa.ForeignKey("suppliers.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("property_or_service_name", sa.String(length=200), nullable=False),
        sa.Column("booking_type", sa.String(length=32), nullable=False, server_default="Hotel"),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("total_amount", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("currency", sa.String(length=8), nullable=False, server_default="USD"),
        sa.Column("check_in_date", sa.DateTime(timezone=True), nullable=False),
        sa.Column("check_out_date", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_cancellation_date", sa.DateTime(timezone=True), nullable=False),
        sa.Column("confirmation_code", sa.String(length=64), nullable=True),
        sa.Column("pnr_synced", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("special_requests", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_bookings_agency_id", "bookings", ["agency_id"])
    op.create_index("ix_bookings_customer_id", "bookings", ["customer_id"])
    op.create_index("ix_bookings_supplier_id", "bookings", ["supplier_id"])
    op.create_index("ix_bookings_status", "bookings", ["status"])
    op.create_index("ix_bookings_check_in_date", "bookings", ["check_in_date"])
    op.create_index("ix_bookings_last_cancellation_date", "bookings", ["last_cancellation_date"])

    # 6. payments
    op.create_table(
        "payments",
        sa.Column("id", sa.String(length=32), primary_key=True),
        sa.Column(
            "booking_id",
            sa.String(length=32),
            sa.ForeignKey("bookings.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("payment_type", sa.String(length=32), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("amount", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("currency", sa.String(length=8), nullable=False, server_default="USD"),
        sa.Column("payment_method", sa.String(length=64), nullable=False),
        sa.Column("external_reference", sa.String(length=80), nullable=True),
        sa.Column("is_duplicate", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("processed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_payments_booking_id", "payments", ["booking_id"])
    op.create_index("ix_payments_payment_type", "payments", ["payment_type"])
    op.create_index("ix_payments_status", "payments", ["status"])
    op.create_index("ix_payments_external_reference", "payments", ["external_reference"])

    # 7. cancellations
    op.create_table(
        "cancellations",
        sa.Column("id", sa.String(length=32), primary_key=True),
        sa.Column(
            "booking_id",
            sa.String(length=32),
            sa.ForeignKey("bookings.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "requested_by_customer_id",
            sa.String(length=32),
            sa.ForeignKey("customers.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("cancellation_penalty", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("refund_amount", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("supplier_credit_note", sa.String(length=64), nullable=True),
        sa.Column("refund_settled", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("requested_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_cancellations_booking_id", "cancellations", ["booking_id"])
    op.create_index("ix_cancellations_requested_by_customer_id", "cancellations", ["requested_by_customer_id"])
    op.create_index("ix_cancellations_status", "cancellations", ["status"])

    # 8. tickets
    op.create_table(
        "tickets",
        sa.Column("id", sa.String(length=32), primary_key=True),
        sa.Column(
            "agency_id",
            sa.String(length=32),
            sa.ForeignKey("agencies.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "customer_id",
            sa.String(length=32),
            sa.ForeignKey("customers.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "booking_id",
            sa.String(length=32),
            sa.ForeignKey("bookings.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "owner_id",
            sa.String(length=32),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "parent_ticket_id",
            sa.String(length=32),
            sa.ForeignKey("tickets.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("title", sa.String(length=240), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="Open"),
        sa.Column("priority", sa.String(length=24), nullable=False, server_default="Medium"),
        sa.Column("intent", sa.String(length=64), nullable=False),
        sa.Column("region", sa.String(length=16), nullable=False),
        sa.Column("sla_deadline", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_historical", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("themes", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "status IN ('Open', 'In Progress', 'Pending', 'Resolved', 'Escalated')",
            name="ck_tickets_status",
        ),
        sa.CheckConstraint(
            "priority IN ('Low', 'Medium', 'High', 'Critical')",
            name="ck_tickets_priority",
        ),
    )
    op.create_index("ix_tickets_agency_id", "tickets", ["agency_id"])
    op.create_index("ix_tickets_customer_id", "tickets", ["customer_id"])
    op.create_index("ix_tickets_booking_id", "tickets", ["booking_id"])
    op.create_index("ix_tickets_owner_id", "tickets", ["owner_id"])
    op.create_index("ix_tickets_parent_ticket_id", "tickets", ["parent_ticket_id"])
    op.create_index("ix_tickets_status", "tickets", ["status"])
    op.create_index("ix_tickets_priority", "tickets", ["priority"])
    op.create_index("ix_tickets_intent", "tickets", ["intent"])
    op.create_index("ix_tickets_region", "tickets", ["region"])
    op.create_index("ix_tickets_created_at", "tickets", ["created_at"])
    op.create_index("ix_tickets_customer_intent", "tickets", ["customer_id", "intent"])
    op.create_index("ix_tickets_booking_intent", "tickets", ["booking_id", "intent"])

    # 9. side_threads
    op.create_table(
        "side_threads",
        sa.Column("id", sa.String(length=32), primary_key=True),
        sa.Column(
            "ticket_id",
            sa.String(length=32),
            sa.ForeignKey("tickets.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "supplier_id",
            sa.String(length=32),
            sa.ForeignKey("suppliers.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("subject", sa.String(length=200), nullable=False),
        sa.Column("thread_type", sa.String(length=24), nullable=False, server_default="supplier"),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="Open"),
        sa.Column(
            "preserve_recipients_on_transfer",
            sa.Boolean(),
            nullable=False,
            server_default=sa.true(),
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "thread_type IN ('supplier', 'internal')",
            name="ck_side_threads_type",
        ),
    )
    op.create_index("ix_side_threads_ticket_id", "side_threads", ["ticket_id"])
    op.create_index("ix_side_threads_supplier_id", "side_threads", ["supplier_id"])

    # 10. side_thread_recipients
    op.create_table(
        "side_thread_recipients",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "side_thread_id",
            sa.String(length=32),
            sa.ForeignKey("side_threads.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "user_id",
            sa.String(length=32),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("email", sa.String(length=160), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=True),
        sa.Column("recipient_role", sa.String(length=48), nullable=False, server_default="Supplier"),
        sa.Column("is_locked", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("side_thread_id", "email", name="uq_side_thread_recipient_email"),
    )
    op.create_index("ix_side_thread_recipients_side_thread_id", "side_thread_recipients", ["side_thread_id"])

    # 11. messages
    op.create_table(
        "messages",
        sa.Column("id", sa.String(length=32), primary_key=True),
        sa.Column(
            "ticket_id",
            sa.String(length=32),
            sa.ForeignKey("tickets.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "side_thread_id",
            sa.String(length=32),
            sa.ForeignKey("side_threads.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column(
            "sender_user_id",
            sa.String(length=32),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "sender_customer_id",
            sa.String(length=32),
            sa.ForeignKey("customers.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("sender_name", sa.String(length=140), nullable=False),
        sa.Column("sender_role", sa.String(length=64), nullable=False),
        sa.Column("visibility", sa.String(length=24), nullable=False, server_default="external"),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "visibility IN ('external', 'internal', 'supplier')",
            name="ck_messages_visibility",
        ),
    )
    op.create_index("ix_messages_ticket_id", "messages", ["ticket_id"])
    op.create_index("ix_messages_side_thread_id", "messages", ["side_thread_id"])
    op.create_index("ix_messages_created_at", "messages", ["created_at"])

    # 12. timeline_events
    op.create_table(
        "timeline_events",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "ticket_id",
            sa.String(length=32),
            sa.ForeignKey("tickets.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "actor_user_id",
            sa.String(length=32),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("actor_name", sa.String(length=120), nullable=False),
        sa.Column("event_type", sa.String(length=48), nullable=False),
        sa.Column("summary", sa.Text(), nullable=False),
        sa.Column("details", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_timeline_events_ticket_id", "timeline_events", ["ticket_id"])
    op.create_index("ix_timeline_events_event_type", "timeline_events", ["event_type"])
    op.create_index("ix_timeline_events_created_at", "timeline_events", ["created_at"])

    # 13. routing_decisions
    op.create_table(
        "routing_decisions",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "ticket_id",
            sa.String(length=32),
            sa.ForeignKey("tickets.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "assigned_user_id",
            sa.String(length=32),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "previous_user_id",
            sa.String(length=32),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("decided_by", sa.String(length=48), nullable=False, server_default="system"),
        sa.Column("queue_name", sa.String(length=80), nullable=False),
        sa.Column("region", sa.String(length=16), nullable=False),
        sa.Column("priority_evaluated", sa.String(length=24), nullable=False),
        sa.Column("agent_load_snapshot", sa.String(length=32), nullable=True),
        sa.Column("agent_rank_snapshot", sa.Integer(), nullable=True),
        sa.Column("routing_score", sa.Float(), nullable=True),
        sa.Column("factors", sa.JSON(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("is_override", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_routing_decisions_ticket_id", "routing_decisions", ["ticket_id"])
    op.create_index("ix_routing_decisions_assigned_user_id", "routing_decisions", ["assigned_user_id"])
    op.create_index("ix_routing_decisions_created_at", "routing_decisions", ["created_at"])

    # 14. agent_results
    op.create_table(
        "agent_results",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "ticket_id",
            sa.String(length=32),
            sa.ForeignKey("tickets.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("agent_name", sa.String(length=48), nullable=False),
        sa.Column("model_name", sa.String(length=80), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="completed"),
        sa.Column("output_payload", sa.JSON(), nullable=True),
        sa.Column("manual_override", sa.JSON(), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("status IN ('completed', 'failed')", name="ck_agent_results_status"),
    )
    op.create_index("ix_agent_results_ticket_id", "agent_results", ["ticket_id"])
    op.create_index("ix_agent_results_agent_name", "agent_results", ["agent_name"])
    op.create_index("ix_agent_results_created_at", "agent_results", ["created_at"])
    op.create_index(
        "ix_agent_results_ticket_agent_created",
        "agent_results",
        ["ticket_id", "agent_name", "created_at"],
    )

    # 15. workflow_executions
    op.create_table(
        "workflow_executions",
        sa.Column("thread_id", sa.String(length=64), primary_key=True),
        sa.Column(
            "ticket_id",
            sa.String(length=32),
            sa.ForeignKey("tickets.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("idempotency_key", sa.String(length=128), nullable=True, unique=True),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="running"),
        sa.Column("completed_nodes", sa.JSON(), nullable=False),
        sa.Column("failed_nodes", sa.JSON(), nullable=False),
        sa.Column("pending_approvals", sa.JSON(), nullable=False),
        sa.Column("approval_decisions", sa.JSON(), nullable=False),
        sa.Column("consolidated_output", sa.JSON(), nullable=True),
        sa.Column("error_summary", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "status IN ('running', 'awaiting_approval', 'completed', 'partial_failure', 'failed', 'rejected')",
            name="ck_workflow_executions_status",
        ),
    )
    op.create_index("ix_workflow_executions_ticket_id", "workflow_executions", ["ticket_id"])
    op.create_index("ix_workflow_executions_idempotency_key", "workflow_executions", ["idempotency_key"], unique=True)
    op.create_index("ix_workflow_executions_status", "workflow_executions", ["status"])
    op.create_index("ix_workflow_executions_created_at", "workflow_executions", ["created_at"])
    op.create_index(
        "ix_workflow_executions_ticket_status",
        "workflow_executions",
        ["ticket_id", "status"],
    )

    # 16. lg_checkpoints
    op.create_table(
        "lg_checkpoints",
        sa.Column("thread_id", sa.String(length=64), primary_key=True),
        sa.Column("checkpoint_ns", sa.String(length=128), primary_key=True, server_default=""),
        sa.Column("checkpoint_id", sa.String(length=128), primary_key=True),
        sa.Column("parent_checkpoint_id", sa.String(length=128), nullable=True),
        sa.Column("checkpoint_type", sa.String(length=64), nullable=False),
        sa.Column("checkpoint_blob", sa.LargeBinary(), nullable=False),
        sa.Column("metadata_type", sa.String(length=64), nullable=False),
        sa.Column("metadata_blob", sa.LargeBinary(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(
        "ix_lg_checkpoints_thread_ns_created",
        "lg_checkpoints",
        ["thread_id", "checkpoint_ns", "created_at"],
    )

    # 17. lg_checkpoint_writes
    op.create_table(
        "lg_checkpoint_writes",
        sa.Column("thread_id", sa.String(length=64), primary_key=True),
        sa.Column("checkpoint_ns", sa.String(length=128), primary_key=True, server_default=""),
        sa.Column("checkpoint_id", sa.String(length=128), primary_key=True),
        sa.Column("task_id", sa.String(length=128), primary_key=True),
        sa.Column("idx", sa.Integer(), primary_key=True),
        sa.Column("task_path", sa.String(length=256), nullable=False, server_default=""),
        sa.Column("channel", sa.String(length=128), nullable=False),
        sa.Column("value_type", sa.String(length=64), nullable=False),
        sa.Column("value_blob", sa.LargeBinary(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("lg_checkpoint_writes")
    op.drop_table("lg_checkpoints")
    op.drop_table("workflow_executions")
    op.drop_table("agent_results")
    op.drop_table("routing_decisions")
    op.drop_table("timeline_events")
    op.drop_table("messages")
    op.drop_table("side_thread_recipients")
    op.drop_table("side_threads")
    op.drop_table("tickets")
    op.drop_table("cancellations")
    op.drop_table("payments")
    op.drop_table("bookings")
    op.drop_table("suppliers")
    op.drop_table("customers")
    op.drop_table("users")
    op.drop_table("agencies")
