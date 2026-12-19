"""PostgreSQL-compatible SQLAlchemy checkpointer for LangGraph interrupt/resume persistence."""

from __future__ import annotations

from collections.abc import Iterator, Sequence
from typing import Any

from langchain_core.runnables import RunnableConfig
from langgraph.checkpoint.base import (
    BaseCheckpointSaver,
    ChannelVersions,
    Checkpoint,
    CheckpointMetadata,
    CheckpointTuple,
    WRITES_IDX_MAP,
    get_checkpoint_id,
)
from sqlalchemy import Engine, delete, select
from sqlalchemy.orm import sessionmaker

from app.models.workflow import LangGraphCheckpoint, LangGraphCheckpointWrite

_SENSITIVE_METADATA_KEYS = {"api_key", "api_key_override", "gemini_api_key", "password", "secret"}


def _sanitize_metadata(metadata: CheckpointMetadata) -> dict[str, Any]:
    """Strip any sensitive keys before persisting checkpoint metadata."""
    return {
        k: v
        for k, v in dict(metadata).items()
        if k.lower() not in _SENSITIVE_METADATA_KEYS
    }


class SQLAlchemyCheckpointSaver(BaseCheckpointSaver):
    """Persistent LangGraph checkpointer backed by SQLAlchemy (PostgreSQL & SQLite compatible).

    Persists checkpoints and pending writes in `lg_checkpoints` and `lg_checkpoint_writes`
    so interrupted workflows survive server restarts without external services like Redis.
    """

    def __init__(self, engine: Engine) -> None:
        super().__init__()
        self._engine = engine
        self._session_factory = sessionmaker(
            bind=engine,
            autocommit=False,
            autoflush=False,
            expire_on_commit=False,
        )

    def _load_pending_writes(
        self,
        session,
        *,
        thread_id: str,
        checkpoint_ns: str,
        checkpoint_id: str,
    ) -> list[tuple[str, str, Any]]:
        rows = session.scalars(
            select(LangGraphCheckpointWrite)
            .where(
                LangGraphCheckpointWrite.thread_id == thread_id,
                LangGraphCheckpointWrite.checkpoint_ns == checkpoint_ns,
                LangGraphCheckpointWrite.checkpoint_id == checkpoint_id,
            )
            .order_by(LangGraphCheckpointWrite.task_id.asc(), LangGraphCheckpointWrite.idx.asc())
        ).all()
        return [
            (row.task_id, row.channel, self.serde.loads_typed((row.value_type, row.value_blob)))
            for row in rows
        ]

    def _row_to_tuple(self, session, row: LangGraphCheckpoint) -> CheckpointTuple:
        checkpoint = self.serde.loads_typed((row.checkpoint_type, row.checkpoint_blob))
        metadata = self.serde.loads_typed((row.metadata_type, row.metadata_blob))
        pending_writes = self._load_pending_writes(
            session,
            thread_id=row.thread_id,
            checkpoint_ns=row.checkpoint_ns,
            checkpoint_id=row.checkpoint_id,
        )
        config: RunnableConfig = {
            "configurable": {
                "thread_id": row.thread_id,
                "checkpoint_ns": row.checkpoint_ns,
                "checkpoint_id": row.checkpoint_id,
            }
        }
        parent_config: RunnableConfig | None = (
            {
                "configurable": {
                    "thread_id": row.thread_id,
                    "checkpoint_ns": row.checkpoint_ns,
                    "checkpoint_id": row.parent_checkpoint_id,
                }
            }
            if row.parent_checkpoint_id
            else None
        )
        return CheckpointTuple(
            config=config,
            checkpoint=checkpoint,
            metadata=metadata,
            parent_config=parent_config,
            pending_writes=pending_writes,
        )

    def get_tuple(self, config: RunnableConfig) -> CheckpointTuple | None:
        configurable = config.get("configurable", {})
        thread_id = str(configurable["thread_id"])
        checkpoint_ns = str(configurable.get("checkpoint_ns", ""))
        checkpoint_id = get_checkpoint_id(config)

        with self._session_factory() as session:
            stmt = select(LangGraphCheckpoint).where(
                LangGraphCheckpoint.thread_id == thread_id,
                LangGraphCheckpoint.checkpoint_ns == checkpoint_ns,
            )
            if checkpoint_id:
                stmt = stmt.where(LangGraphCheckpoint.checkpoint_id == checkpoint_id)
            else:
                stmt = stmt.order_by(
                    LangGraphCheckpoint.created_at.desc(),
                    LangGraphCheckpoint.checkpoint_id.desc(),
                ).limit(1)

            row = session.scalars(stmt).first()
            if row is None:
                return None
            return self._row_to_tuple(session, row)

    def list(
        self,
        config: RunnableConfig | None,
        *,
        filter: dict[str, Any] | None = None,
        before: RunnableConfig | None = None,
        limit: int | None = None,
    ) -> Iterator[CheckpointTuple]:
        with self._session_factory() as session:
            stmt = select(LangGraphCheckpoint).order_by(
                LangGraphCheckpoint.created_at.desc(),
                LangGraphCheckpoint.checkpoint_id.desc(),
            )
            if config:
                configurable = config.get("configurable", {})
                if "thread_id" in configurable:
                    stmt = stmt.where(
                        LangGraphCheckpoint.thread_id == str(configurable["thread_id"])
                    )
                if "checkpoint_ns" in configurable:
                    stmt = stmt.where(
                        LangGraphCheckpoint.checkpoint_ns == str(configurable["checkpoint_ns"])
                    )
                if "checkpoint_id" in configurable and configurable["checkpoint_id"]:
                    stmt = stmt.where(
                        LangGraphCheckpoint.checkpoint_id == str(configurable["checkpoint_id"])
                    )

            if before:
                before_id = get_checkpoint_id(before)
                if before_id:
                    stmt = stmt.where(LangGraphCheckpoint.checkpoint_id < before_id)

            rows = session.scalars(stmt).all()
            emitted = 0
            for row in rows:
                tup = self._row_to_tuple(session, row)
                if filter:
                    meta = tup.metadata or {}
                    if not all(meta.get(k) == v for k, v in filter.items()):
                        continue
                yield tup
                emitted += 1
                if limit is not None and emitted >= limit:
                    break

    def put(
        self,
        config: RunnableConfig,
        checkpoint: Checkpoint,
        metadata: CheckpointMetadata,
        new_versions: ChannelVersions,
    ) -> RunnableConfig:
        del new_versions
        configurable = config["configurable"]
        thread_id = str(configurable["thread_id"])
        checkpoint_ns = str(configurable.get("checkpoint_ns", ""))
        checkpoint_id = str(checkpoint["id"])
        parent_checkpoint_id = configurable.get("checkpoint_id")

        cp_type, cp_blob = self.serde.dumps_typed(checkpoint)
        meta_type, meta_blob = self.serde.dumps_typed(_sanitize_metadata(metadata))

        with self._session_factory() as session:
            existing = session.get(
                LangGraphCheckpoint,
                (thread_id, checkpoint_ns, checkpoint_id),
            )
            if existing is not None:
                existing.parent_checkpoint_id = (
                    str(parent_checkpoint_id) if parent_checkpoint_id else None
                )
                existing.checkpoint_type = cp_type
                existing.checkpoint_blob = cp_blob
                existing.metadata_type = meta_type
                existing.metadata_blob = meta_blob
            else:
                session.add(
                    LangGraphCheckpoint(
                        thread_id=thread_id,
                        checkpoint_ns=checkpoint_ns,
                        checkpoint_id=checkpoint_id,
                        parent_checkpoint_id=(
                            str(parent_checkpoint_id) if parent_checkpoint_id else None
                        ),
                        checkpoint_type=cp_type,
                        checkpoint_blob=cp_blob,
                        metadata_type=meta_type,
                        metadata_blob=meta_blob,
                    )
                )
            session.commit()

        return {
            "configurable": {
                "thread_id": thread_id,
                "checkpoint_ns": checkpoint_ns,
                "checkpoint_id": checkpoint_id,
            }
        }

    def put_writes(
        self,
        config: RunnableConfig,
        writes: Sequence[tuple[str, Any]],
        task_id: str,
        task_path: str = "",
    ) -> None:
        configurable = config["configurable"]
        thread_id = str(configurable["thread_id"])
        checkpoint_ns = str(configurable.get("checkpoint_ns", ""))
        checkpoint_id = str(configurable["checkpoint_id"])

        with self._session_factory() as session:
            for seq_idx, (channel, value) in enumerate(writes):
                idx = WRITES_IDX_MAP.get(channel, seq_idx)
                val_type, val_blob = self.serde.dumps_typed(value)

                existing = session.get(
                    LangGraphCheckpointWrite,
                    (thread_id, checkpoint_ns, checkpoint_id, task_id, idx),
                )
                if existing is not None:
                    # LangGraph semantics: special negative-index writes overwrite; standard writes ignore if present
                    if idx < 0:
                        existing.channel = channel
                        existing.value_type = val_type
                        existing.value_blob = val_blob
                        existing.task_path = task_path
                else:
                    session.add(
                        LangGraphCheckpointWrite(
                            thread_id=thread_id,
                            checkpoint_ns=checkpoint_ns,
                            checkpoint_id=checkpoint_id,
                            task_id=task_id,
                            idx=idx,
                            task_path=task_path,
                            channel=channel,
                            value_type=val_type,
                            value_blob=val_blob,
                        )
                    )
            session.commit()

    def delete_thread(self, thread_id: str) -> None:
        with self._session_factory() as session:
            session.execute(
                delete(LangGraphCheckpointWrite).where(
                    LangGraphCheckpointWrite.thread_id == thread_id
                )
            )
            session.execute(
                delete(LangGraphCheckpoint).where(LangGraphCheckpoint.thread_id == thread_id)
            )
            session.commit()
