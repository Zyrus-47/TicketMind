"""Alembic migration environment loading DATABASE_URL dynamically from environment."""

from __future__ import annotations

from logging.config import fileConfig
import os

from alembic import context
from sqlalchemy import engine_from_config, pool

import app.models  # noqa: F401  Ensure all 17 ORM tables are registered on Base.metadata
from app.config import get_settings
from app.database import Base

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def _resolve_database_url() -> str:
    # Allow explicit sqlalchemy.url override (e.g., in tests or CLI -x url=...)
    x_args = context.get_x_argument(as_dictionary=True)
    if x_args.get("url"):
        return str(x_args["url"]).strip()

    configured = config.get_main_option("sqlalchemy.url")
    if configured:
        return configured.strip()

    env_url = os.getenv("DATABASE_URL", "").strip()
    if env_url:
        return env_url

    get_settings.cache_clear()
    settings_url = get_settings().database_url
    if settings_url:
        return settings_url

    raise RuntimeError(
        "DATABASE_URL is not configured for Alembic. Set DATABASE_URL in backend/.env "
        "or pass -x url=postgresql+psycopg2://... when running offline/online migrations."
    )


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode (emits SQL DDL without requiring a live DB)."""
    url = _resolve_database_url()
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
        compare_server_default=True,
    )

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Run migrations in 'online' mode against a live SQLAlchemy engine."""
    url = _resolve_database_url()
    section = config.get_section(config.config_ini_section, {})
    section["sqlalchemy.url"] = url

    connectable = engine_from_config(
        section,
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    with connectable.connect() as connection:
        is_sqlite = connection.dialect.name == "sqlite"
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            compare_type=True,
            compare_server_default=True,
            render_as_batch=is_sqlite,
        )

        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
