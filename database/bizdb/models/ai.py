from datetime import datetime
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .base import Name, Position, Scoped, check, choices, profile, ref


class Conversation(Scoped):
    __tablename__ = "conversations"
    archived_at: Mapped[datetime | None]
    profile_id: Mapped[UUID] = profile()
    title: Mapped[Name]
    messages: Mapped[list["Message"]] = relationship(viewonly=True, order_by="Message.created_at")
    __table_args__ = (sa.Index(None, "workspace_id", "profile_id", "created_at"),)


class Message(Scoped):
    __tablename__ = "messages"
    conversation_id: Mapped[UUID]
    role: Mapped[str]
    body: Mapped[str]
    __table_args__ = (
        ref("conversation_id", "conversations"),
        choices("role", "user", "assistant", "system", "tool"),
        sa.Index(None, "workspace_id", "conversation_id", "created_at"),
    )


class AiUsageRecord(Scoped):
    __tablename__ = "ai_usage_records"
    message_id: Mapped[UUID | None]
    model: Mapped[Name]
    input_tokens: Mapped[int]
    output_tokens: Mapped[int]
    __table_args__ = (
        ref("message_id", "messages"),
        check("tokens", "input_tokens>=0 AND output_tokens>=0"),
    )


class AiFeedback(Scoped):
    __tablename__ = "ai_feedback"
    message_id: Mapped[UUID]
    rating: Mapped[int]
    comment: Mapped[str | None]
    __table_args__ = (
        ref("message_id", "messages"),
        check("rating", "rating BETWEEN 1 AND 5"),
        sa.UniqueConstraint("workspace_id", "message_id"),
    )


class Document(Scoped):
    __tablename__ = "documents"
    archived_at: Mapped[datetime | None]
    upload_status: Mapped[str] = mapped_column(sa.Text, server_default="ready")
    file_name: Mapped[Name]
    media_type: Mapped[str]
    size_bytes: Mapped[int] = mapped_column(sa.BigInteger)
    uploaded_by: Mapped[UUID] = profile()
    chunks: Mapped[list["DocumentChunk"]] = relationship(
        viewonly=True, order_by="DocumentChunk.position"
    )
    __table_args__ = (
        check("file_size", "size_bytes>0"),
        choices("upload_status", "pending", "ready", "failed"),
    )

    @property
    def storage_key(self):
        return f"{self.workspace_id}/{self.id}"


class DocumentChunk(Scoped):
    __tablename__ = "document_chunks"
    document_id: Mapped[UUID]
    position: Mapped[Position]
    body: Mapped[str]
    embedding: Mapped[list[float] | None] = mapped_column(ARRAY(sa.REAL, dimensions=1), deferred=True)
    __table_args__ = (
        ref("document_id", "documents"),
        sa.UniqueConstraint("workspace_id", "document_id", "position"),
        check(
            "embedding_dimensions",
            "array_ndims(embedding)=1 AND cardinality(embedding)=768 AND array_position(embedding,NULL) IS NULL AND NOT ('NaN'::real=ANY(embedding) OR 'Infinity'::real=ANY(embedding) OR '-Infinity'::real=ANY(embedding))",
        ),
    )


class DocumentAnalysisJob(Scoped):
    __tablename__ = "document_analysis_jobs"
    document_id: Mapped[UUID]
    status: Mapped[str]
    result: Mapped[dict | None]
    __table_args__ = (
        ref("document_id", "documents"),
        choices("status", "pending", "running", "completed", "failed"),
        sa.Index(None, "status", "created_at"),
    )
