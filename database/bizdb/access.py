"""Trusted Python backend boundary. Never accept an actor ID from a web request."""

import json
import os
from contextlib import contextmanager
from dataclasses import dataclass
from uuid import UUID, uuid4

import httpx
import sqlalchemy as sa
from pgvector.sqlalchemy import Vector
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from .config import postgres_url
from .models.ai import DocumentChunk
from .models.identity import Profile, Workspace
from .models.operations import Project, Task


@dataclass(frozen=True)
class Principal:
    id: UUID


def verify_user(token: str, *, transport=None) -> Principal:
    if not token or any(ch.isspace() for ch in token):
        raise PermissionError("Invalid token")
    base = httpx.URL(os.environ["SUPABASE_URL"])
    if base.scheme != "https" or not base.host or base.userinfo or base.query or base.fragment:
        raise ValueError("An HTTPS Supabase project URL is required")
    with httpx.Client(transport=transport, timeout=8, follow_redirects=False) as client:
        response = client.get(
            base.join("/auth/v1/user"),
            headers={
                "apikey": os.environ["SUPABASE_PUBLISHABLE_KEY"],
                "Authorization": "Bearer " + token,
            },
        )
    if response.status_code == 429 or response.status_code >= 500:
        raise httpx.RequestError("Auth unavailable")
    if response.status_code != 200:
        raise PermissionError("Supabase user verification failed")
    user = response.json()
    if user.get("is_anonymous") or not user.get("id"):
        raise PermissionError("A signed-in user is required")
    return Principal(UUID(user["id"]))


def runtime_engine():
    engine = sa.create_engine(
        postgres_url("DATABASE_URL"),
        pool_pre_ping=True,
        hide_parameters=True,
        pool_size=5,
        max_overflow=5,
        connect_args={"prepare_threshold": None, "connect_timeout": 8},
    )
    with engine.connect() as c:
        safe = c.scalar(
            sa.text("""SELECT NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)
          AND pg_has_role(current_user,'bizpilot_app','MEMBER')
          AND NOT EXISTS(SELECT FROM pg_class WHERE relnamespace='bizpilot'::regnamespace AND pg_has_role(current_user,relowner,'MEMBER'))
          FROM pg_roles WHERE rolname=current_user""")
        )
        if not safe:
            engine.dispose()
            raise PermissionError("Use a dedicated, non-owner runtime login")
    return engine


@contextmanager
def _transaction(engine, user: Principal, workspace_id: UUID):
    if not isinstance(user, Principal) or not isinstance(user.id, UUID):
        raise PermissionError("Verified identity required")
    with Session(engine, expire_on_commit=False) as session, session.begin():
        session.execute(sa.text("SET LOCAL ROLE bizpilot_app"))
        session.execute(sa.text("SET LOCAL search_path=pg_catalog,extensions,public"))
        session.execute(sa.text("SET LOCAL statement_timeout='15s'"))
        session.execute(
            sa.text("SELECT set_config('request.jwt.claims',:claims,true)"),
            {"claims": json.dumps({"sub": str(user.id), "workspace": str(UUID(str(workspace_id)))})},
        )
        yield session


def create_workspace(engine, user: Principal, display_name: str, name: str) -> UUID:
    workspace_id = uuid4()
    with _transaction(engine, user, workspace_id) as s:
        s.execute(
            insert(Profile)
            .values(id=user.id, display_name=display_name)
            .on_conflict_do_nothing(index_elements=["id"])
        )
        space = Workspace(id=workspace_id, owner_id=user.id, name=name)
        s.add(space)
        s.flush()
        return space.id


RANK = {"viewer": 0, "member": 1, "admin": 2, "owner": 3}


@contextmanager
def workspace_session(engine, user: Principal, workspace_id: UUID, minimum="viewer"):
    with _transaction(engine, user, workspace_id) as s:
        role = s.scalar(sa.text("SELECT bizpilot.my_role(:wid)"), {"wid": workspace_id})
        if role not in RANK or RANK[role] < RANK[minimum]:
            raise PermissionError("Insufficient workspace access")
        yield s


def create_project(engine, user, workspace_id, title, task_titles):
    with workspace_session(engine, user, workspace_id, "member") as s:
        project = Project(workspace_id=workspace_id, title=title)
        s.add(project)
        s.flush()
        s.add_all(
            Task(workspace_id=workspace_id, project_id=project.id, title=item) for item in task_titles
        )
        return project.id


def similar_chunks(session, workspace_id, embedding, limit=10):
    if len(embedding) != 768 or not 1 <= limit <= 100:
        raise ValueError("Expected 768 dimensions and a limit between 1 and 100")
    if not session.scalar(sa.text("SELECT to_regclass('bizpilot.ix_chunk_vector_cosine') IS NOT NULL")):
        raise RuntimeError("Enable pgvector with the vector migration before similarity search")
    distance = sa.cast(DocumentChunk.embedding, Vector(768)).cosine_distance(embedding)
    return session.scalars(
        sa.select(DocumentChunk)
        .where(DocumentChunk.workspace_id == workspace_id, DocumentChunk.embedding.is_not(None))
        .order_by(distance)
        .limit(limit)
    ).all()
