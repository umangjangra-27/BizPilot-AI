from datetime import datetime
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .base import Entity, Name, Scoped, check, choices, profile


class Profile(Entity):
    __tablename__ = "profiles"
    id: Mapped[UUID] = mapped_column(primary_key=True)
    display_name: Mapped[Name]
    avatar_url: Mapped[str | None]
    memberships: Mapped[list["WorkspaceMember"]] = relationship(back_populates="profile", viewonly=True)


class Workspace(Entity):
    __tablename__ = "workspaces"
    owner_id: Mapped[UUID] = profile()
    name: Mapped[Name]
    archived_at: Mapped[datetime | None]
    owner: Mapped[Profile] = relationship(viewonly=True)
    members: Mapped[list["WorkspaceMember"]] = relationship(back_populates="workspace", viewonly=True)


class WorkspaceMember(Scoped):
    __tablename__ = "workspace_members"
    profile_id: Mapped[UUID] = profile()
    role: Mapped[str]
    workspace: Mapped[Workspace] = relationship(back_populates="members", viewonly=True)
    profile: Mapped[Profile] = relationship(back_populates="memberships", viewonly=True)
    __table_args__ = (
        sa.UniqueConstraint("workspace_id", "profile_id"),
        choices("role", "owner", "admin", "member", "viewer"),
        sa.Index(
            "one_workspace_owner",
            "workspace_id",
            unique=True,
            postgresql_where=sa.text("role = 'owner'"),
        ),
    )


class Invitation(Scoped):
    __tablename__ = "invitations"
    email: Mapped[str] = mapped_column(sa.String(320))
    role: Mapped[str]
    invited_by: Mapped[UUID] = profile()
    expires_at: Mapped[datetime]
    closed_at: Mapped[datetime | None]
    __table_args__ = (
        choices("role", "admin", "member", "viewer"),
        check("email", "email=lower(btrim(email)) AND position('@' in email)>1"),
        check("expiry", "expires_at > created_at"),
        sa.Index(
            "open_invite",
            "workspace_id",
            "email",
            unique=True,
            postgresql_where=sa.text("closed_at IS NULL"),
        ),
    )


class ActivityLog(Scoped):
    __tablename__ = "activity_logs"
    actor_id: Mapped[UUID | None] = profile()
    action: Mapped[str]
    entity_type: Mapped[str]
    entity_id: Mapped[UUID]
    __table_args__ = (sa.Index(None, "workspace_id", "entity_type", "entity_id"),)
