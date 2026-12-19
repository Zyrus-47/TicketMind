"""Shared pytest fixtures for database, seeding, and FastAPI TestClient."""

from __future__ import annotations

import os
from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.database import Base, create_db_engine, get_db
from app.main import create_app
from app.utils.seed import seed_database


@pytest.fixture(scope="session")
def test_engine(tmp_path_factory: pytest.TempPathFactory):
    """Use TEST_DATABASE_URL (e.g. PostgreSQL) if set, otherwise an isolated SQLite file."""
    test_db_url = os.getenv("TEST_DATABASE_URL", "").strip()
    if not test_db_url:
        db_dir: Path = tmp_path_factory.mktemp("ticketmind_test_db")
        test_db_url = f"sqlite:///{(db_dir / 'test_ticketmind.db').as_posix()}"

    engine = create_db_engine(test_db_url)
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield engine
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


@pytest.fixture(scope="function")
def db_session(test_engine) -> Generator[Session, None, None]:
    """Provide a freshly seeded database session for each test module/function."""
    testing_session_local = sessionmaker(
        bind=test_engine,
        autocommit=False,
        autoflush=False,
        expire_on_commit=False,
    )
    session = testing_session_local()
    try:
        seed_database(session, reset=True)
        yield session
    finally:
        session.close()


@pytest.fixture(scope="function")
def client(db_session: Session) -> Generator[TestClient, None, None]:
    """Provide a FastAPI TestClient wired to the seeded test database session."""
    app = create_app()

    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
