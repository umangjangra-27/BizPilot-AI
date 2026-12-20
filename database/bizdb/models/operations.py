from datetime import datetime
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .base import Name, Position, Scoped, check, choices, profile, ref


class Project(Scoped):
    __tablename__ = "projects"
    title: Mapped[Name]
    archived_at: Mapped[datetime | None]
    tasks: Mapped[list["Task"]] = relationship(viewonly=True, back_populates="project")


class Task(Scoped):
    __tablename__ = "tasks"
    project_id: Mapped[UUID]
    title: Mapped[Name]
    assignee_id: Mapped[UUID | None]
    due_at: Mapped[datetime | None]
    status: Mapped[str] = mapped_column(server_default="todo")
    priority: Mapped[int] = mapped_column(server_default="3")
    project: Mapped[Project] = relationship(viewonly=True, back_populates="tasks")
    comments: Mapped[list["TaskComment"]] = relationship(viewonly=True)
    __table_args__ = (
        ref("project_id", "projects"),
        ref("assignee_id", "workspace_members", "profile_id"),
        choices("status", "todo", "in_progress", "done", "blocked"),
        check("priority", "priority BETWEEN 1 AND 5"),
        sa.Index(None, "workspace_id", "status", "due_at"),
    )


class TaskComment(Scoped):
    __tablename__ = "task_comments"
    task_id: Mapped[UUID]
    author_id: Mapped[UUID] = profile()
    body: Mapped[str]
    __table_args__ = (ref("task_id", "tasks"),)


class TaskAttachment(Scoped):
    __tablename__ = "task_attachments"
    task_id: Mapped[UUID]
    document_id: Mapped[UUID]
    __table_args__ = (
        ref("task_id", "tasks"),
        ref("document_id", "documents"),
        sa.UniqueConstraint("workspace_id", "task_id", "document_id"),
    )


class MarketingCampaign(Scoped):
    __tablename__ = "marketing_campaigns"
    name: Mapped[Name]
    objective: Mapped[str]
    starts_at: Mapped[datetime | None]
    ends_at: Mapped[datetime | None]
    __table_args__ = (check("dates", "ends_at>=starts_at"),)


class CustomerPersona(Scoped):
    __tablename__ = "customer_personas"
    business_id: Mapped[UUID]
    name: Mapped[Name]
    traits: Mapped[dict]
    __table_args__ = (ref("business_id", "business_profiles"),)


class MarketingContent(Scoped):
    __tablename__ = "marketing_content"
    campaign_id: Mapped[UUID]
    persona_id: Mapped[UUID | None]
    title: Mapped[Name]
    body: Mapped[str]
    __table_args__ = (ref("campaign_id", "marketing_campaigns"), ref("persona_id", "customer_personas"))


class ContentCalendar(Scoped):
    __tablename__ = "content_calendar"
    content_id: Mapped[UUID]
    channel: Mapped[Name]
    scheduled_at: Mapped[datetime]
    __table_args__ = (
        ref("content_id", "marketing_content"),
        sa.Index(None, "workspace_id", "scheduled_at"),
    )


class Workflow(Scoped):
    __tablename__ = "workflows"
    name: Mapped[Name]
    enabled: Mapped[bool] = mapped_column(server_default=sa.false())
    steps: Mapped[list["WorkflowStep"]] = relationship(viewonly=True, order_by="WorkflowStep.position")


class WorkflowStep(Scoped):
    __tablename__ = "workflow_steps"
    workflow_id: Mapped[UUID]
    position: Mapped[Position]
    action: Mapped[Name]
    parameters: Mapped[dict]
    __table_args__ = (
        ref("workflow_id", "workflows"),
        sa.UniqueConstraint("workspace_id", "workflow_id", "position"),
        sa.UniqueConstraint("workspace_id", "workflow_id", "id"),
    )


class WorkflowRun(Scoped):
    __tablename__ = "workflow_runs"
    workflow_id: Mapped[UUID]
    status: Mapped[str]
    finished_at: Mapped[datetime | None]
    __table_args__ = (
        ref("workflow_id", "workflows"),
        choices("status", "pending", "running", "completed", "failed", "canceled"),
        sa.UniqueConstraint("workspace_id", "workflow_id", "id"),
    )


class WorkflowExecutionLog(Scoped):
    __tablename__ = "workflow_execution_logs"
    workflow_id: Mapped[UUID]
    run_id: Mapped[UUID]
    step_id: Mapped[UUID | None]
    outcome: Mapped[str]
    __table_args__ = tuple(
        sa.ForeignKeyConstraint(
            ["workspace_id", "workflow_id", col],
            [f"bizpilot.{tab}.{k}" for k in ("workspace_id", "workflow_id", "id")],
            ondelete="RESTRICT",
        )
        for col, tab in [("run_id", "workflow_runs"), ("step_id", "workflow_steps")]
    )


class GeneratedReport(Scoped):
    __tablename__ = "generated_reports"
    title: Mapped[Name]
    body: Mapped[str]
    exports: Mapped[list["ReportExport"]] = relationship(viewonly=True)


class ReportExport(Scoped):
    __tablename__ = "report_exports"
    report_id: Mapped[UUID]
    format: Mapped[str]
    size_bytes: Mapped[int]
    __table_args__ = (
        ref("report_id", "generated_reports"),
        choices("format", "pdf", "csv", "xlsx", "docx"),
        check("size", "size_bytes>0"),
    )
