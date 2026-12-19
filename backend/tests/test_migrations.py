"""Automated tests for Alembic database migrations and seed idempotency (Phase 7)."""

from __future__ import annotations

import io
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect
from sqlalchemy.orm import sessionmaker

from app.database import Base
import app.models  # noqa: F401
from app.utils.seed import get_table_counts, seed_database

BACKEND_DIR = Path(__file__).resolve().parents[1]
ALEMBIC_INI = BACKEND_DIR / "alembic.ini"

EXPECTED_TABLES = {
    "agencies",
    "users",
    "customers",
    "suppliers",
    "bookings",
    "payments",
    "cancellations",
    "tickets",
    "side_threads",
    "side_thread_recipients",
    "messages",
    "timeline_events",
    "routing_decisions",
    "agent_results",
    "workflow_executions",
    "lg_checkpoints",
    "lg_checkpoint_writes",
}


def _make_alembic_config(db_url: str, output_buffer: io.StringIO | None = None) -> Config:
    cfg = Config(str(ALEMBIC_INI), stdout=output_buffer)
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    return cfg


def test_alembic_upgrade_head_creates_all_17_tables_matching_orm(tmp_path: Path) -> None:
    """Fresh database migration must create every ORM table, FK, and index cleanly."""
    db_file = tmp_path / "fresh_alembic.db"
    db_url = f"sqlite:///{db_file.as_posix()}"

    cfg = _make_alembic_config(db_url)
    command.upgrade(cfg, "head")

    engine = create_engine(db_url)
    try:
        inspector = inspect(engine)
        created_tables = set(inspector.get_table_names())

        assert "alembic_version" in created_tables
        domain_tables = created_tables - {"alembic_version"}
        assert domain_tables == EXPECTED_TABLES
        assert domain_tables == set(Base.metadata.tables.keys())

        # Spot-check critical foreign keys & unique constraints on core tables
        ticket_fks = {fk["referred_table"] for fk in inspector.get_foreign_keys("tickets")}
        assert {"agencies", "customers", "bookings", "users", "tickets"}.issubset(ticket_fks)

        agent_result_fks = {fk["referred_table"] for fk in inspector.get_foreign_keys("agent_results")}
        assert "tickets" in agent_result_fks

        workflow_fks = {fk["referred_table"] for fk in inspector.get_foreign_keys("workflow_executions")}
        assert "tickets" in workflow_fks

        cp_pk = inspector.get_pk_constraint("lg_checkpoints")["constrained_columns"]
        assert cp_pk == ["thread_id", "checkpoint_ns", "checkpoint_id"]

        recipient_uniques = [
            u["column_names"] for u in inspector.get_unique_constraints("side_thread_recipients")
        ]
        assert ["side_thread_id", "email"] in recipient_uniques
    finally:
        engine.dispose()


def test_alembic_upgrade_and_idempotent_seeding(tmp_path: Path) -> None:
    """Running seed_database twice after alembic upgrade head must be strictly idempotent."""
    db_file = tmp_path / "seeded_alembic.db"
    db_url = f"sqlite:///{db_file.as_posix()}"

    cfg = _make_alembic_config(db_url)
    command.upgrade(cfg, "head")

    engine = create_engine(db_url)
    SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    try:
        with SessionLocal() as db:
            first_counts = seed_database(db, reset=False)
            assert first_counts["agencies"] >= 5
            assert first_counts["bookings"] >= 20
            assert first_counts["tickets"] >= 15

            # Second call with reset=False must produce zero duplicates
            second_counts = seed_database(db, reset=False)
            assert second_counts == first_counts
            assert get_table_counts(db) == first_counts
    finally:
        engine.dispose()


def test_alembic_downgrade_and_reupgrade_roundtrip(tmp_path: Path) -> None:
    """Downgrading to base and re-upgrading to head must succeed without residual objects."""
    db_file = tmp_path / "roundtrip_alembic.db"
    db_url = f"sqlite:///{db_file.as_posix()}"

    cfg = _make_alembic_config(db_url)
    command.upgrade(cfg, "head")
    command.downgrade(cfg, "base")

    engine = create_engine(db_url)
    try:
        inspector = inspect(engine)
        remaining = set(inspector.get_table_names()) - {"alembic_version"}
        assert remaining == set()
    finally:
        engine.dispose()

    command.upgrade(cfg, "head")
    engine = create_engine(db_url)
    try:
        inspector = inspect(engine)
        restored = set(inspector.get_table_names()) - {"alembic_version"}
        assert restored == EXPECTED_TABLES
    finally:
        engine.dispose()


def test_alembic_offline_postgresql_sql_generation(capsys) -> None:
    """Offline PostgreSQL DDL generation must emit valid CREATE TABLE statements for all 17 tables."""
    pg_url = "postgresql+psycopg2://postgres:placeholder@localhost:5432/ticketmind"
    cfg = _make_alembic_config(pg_url)

    command.upgrade(cfg, "head", sql=True)
    ddl_sql = capsys.readouterr().out

    assert "CREATE TABLE alembic_version" in ddl_sql
    for table_name in EXPECTED_TABLES:
        assert f"CREATE TABLE {table_name}" in ddl_sql, f"Missing PostgreSQL DDL for {table_name}"
    assert "FOREIGN KEY" in ddl_sql
    assert "CHECK (" in ddl_sql
    assert "CREATE INDEX" in ddl_sql
    assert "BYTEA" in ddl_sql
    assert "TIMESTAMP WITH TIME ZONE" in ddl_sql
