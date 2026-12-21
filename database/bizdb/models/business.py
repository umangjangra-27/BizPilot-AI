from datetime import date, datetime
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .base import Name, Position, Scoped, check, choices, ref


class BusinessProfile(Scoped):
    __tablename__ = "business_profiles"
    name: Mapped[Name]
    industry: Mapped[str | None]
    description: Mapped[str | None]
    plans: Mapped[list["BusinessPlan"]] = relationship(viewonly=True)


class BusinessPlan(Scoped):
    __tablename__ = "business_plans"
    business_id: Mapped[UUID]
    title: Mapped[Name]
    status: Mapped[str]
    intake: Mapped[dict] = mapped_column(server_default=sa.text("'{}'::jsonb"))
    revision: Mapped[int] = mapped_column(server_default="0")
    sections: Mapped[list["BusinessPlanSection"]] = relationship(
        viewonly=True, order_by="BusinessPlanSection.position"
    )
    __table_args__ = (
        ref("business_id", "business_profiles"),
        choices("status", "draft", "active", "finalized", "archived"),
    )


class BusinessPlanSection(Scoped):
    __tablename__ = "business_plan_sections"
    plan_id: Mapped[UUID]
    position: Mapped[Position]
    title: Mapped[Name]
    body: Mapped[str]
    __table_args__ = (
        ref("plan_id", "business_plans"),
        sa.UniqueConstraint("workspace_id", "plan_id", "position"),
    )


class PlanEntry(Scoped):
    __abstract__ = True
    plan_id: Mapped[UUID]
    position: Mapped[Position]
    body: Mapped[str]


class SwotEntry(PlanEntry):
    __tablename__ = "swot_entries"
    quadrant: Mapped[str]
    reasoning: Mapped[str]
    __table_args__ = (
        ref("plan_id", "business_plans"),
        choices("quadrant", "strengths", "weaknesses", "opportunities", "threats"),
    )


class CanvasEntry(PlanEntry):
    __tablename__ = "canvas_entries"
    block: Mapped[str]
    __table_args__ = (
        ref("plan_id", "business_plans"),
        choices(
            "block",
            "segments",
            "value",
            "channels",
            "relationships",
            "revenue",
            "resources",
            "activities",
            "partners",
            "costs",
        ),
    )


class PlanGoal(PlanEntry):
    __tablename__ = "plan_goals"
    horizon: Mapped[str]
    done: Mapped[bool]
    __table_args__ = (
        ref("plan_id", "business_plans"),
        choices("horizon", "objective", "short", "long", "action", "risk"),
    )


class PlanMilestone(PlanEntry):
    __tablename__ = "plan_milestones"
    due: Mapped[date]
    done: Mapped[bool]
    __table_args__ = (ref("plan_id", "business_plans"),)


class PlanVersion(Scoped):
    __tablename__ = "plan_versions"
    plan_id: Mapped[UUID]
    revision: Mapped[int]
    snapshot: Mapped[dict]
    __table_args__ = (
        ref("plan_id", "business_plans"),
        sa.UniqueConstraint("workspace_id", "plan_id", "revision"),
    )


class BusinessModel(Scoped):
    __tablename__ = "business_models"
    business_id: Mapped[UUID]
    title: Mapped[Name]
    canvas: Mapped[dict]
    __table_args__ = (ref("business_id", "business_profiles"),)


class SwotAnalysis(Scoped):
    __tablename__ = "swot_analyses"
    business_id: Mapped[UUID]
    strengths: Mapped[str]
    weaknesses: Mapped[str]
    opportunities: Mapped[str]
    threats: Mapped[str]
    __table_args__ = (ref("business_id", "business_profiles"),)


class ResearchSession(Scoped):
    __tablename__ = "research_sessions"
    title: Mapped[Name]
    archived_at: Mapped[datetime | None]
    business_id: Mapped[UUID | None]
    queries: Mapped[list["ResearchQuery"]] = relationship(viewonly=True)
    __table_args__ = (ref("business_id", "business_profiles"),)


class ResearchQuery(Scoped):
    __tablename__ = "research_queries"
    session_id: Mapped[UUID]
    query: Mapped[str]
    report_id: Mapped[UUID | None]
    position: Mapped[Position] = mapped_column(server_default="0")
    status: Mapped[str] = mapped_column(server_default="complete")
    error: Mapped[str | None]
    __table_args__ = (
        ref("session_id", "research_sessions"),
        ref("report_id", "research_reports"),
        choices("status", "pending", "complete", "failed"),
        sa.Index(None, "workspace_id", "report_id", "position"),
    )


class ResearchSource(Scoped):
    __tablename__ = "research_sources"
    query_id: Mapped[UUID]
    url: Mapped[str]
    title: Mapped[Name]
    retrieved_at: Mapped[datetime]
    provider: Mapped[str] = mapped_column(server_default="manual")
    excerpt: Mapped[str | None]
    published: Mapped[str | None]
    publisher: Mapped[str | None]
    __table_args__ = (ref("query_id", "research_queries"), check("http", "url ~ '^https?://'"))


class ResearchReport(Scoped):
    __tablename__ = "research_reports"
    session_id: Mapped[UUID]
    title: Mapped[Name]
    body: Mapped[str]
    filters: Mapped[dict | None]
    analysis: Mapped[dict | None]
    notes: Mapped[str | None]
    __table_args__ = (ref("session_id", "research_sessions"),)


class CompetitorProfile(Scoped):
    __tablename__ = "competitor_profiles"
    business_id: Mapped[UUID]
    name: Mapped[Name]
    website: Mapped[str | None]
    industry: Mapped[str | None]
    audience: Mapped[str | None]
    positioning: Mapped[str | None]
    business_model: Mapped[str | None]
    source_id: Mapped[UUID | None]
    archived_at: Mapped[datetime | None]
    products: Mapped[list["CompetitorProduct"]] = relationship(
        viewonly=True, order_by="CompetitorProduct.position"
    )
    snapshots: Mapped[list["CompetitorSnapshot"]] = relationship(viewonly=True)
    __table_args__ = (ref("business_id", "business_profiles"), ref("source_id", "research_sources"))


class CompetitorSnapshot(Scoped):
    __tablename__ = "competitor_snapshots"
    competitor_id: Mapped[UUID]
    captured_at: Mapped[datetime]
    findings: Mapped[dict]
    report_id: Mapped[UUID | None]
    __table_args__ = (
        ref("competitor_id", "competitor_profiles"),
        ref("report_id", "research_reports"),
        sa.Index(None, "workspace_id", "competitor_id", "captured_at"),
    )


class CompetitorProduct(Scoped):
    __tablename__ = "competitor_products"
    competitor_id: Mapped[UUID]
    name: Mapped[Name]
    position: Mapped[Position]
    features: Mapped[list[str]] = mapped_column(ARRAY(sa.Text()))
    pricing: Mapped[str | None]
    source_id: Mapped[UUID | None]
    __table_args__ = (
        ref("competitor_id", "competitor_profiles"),
        ref("source_id", "research_sources"),
        sa.UniqueConstraint("workspace_id", "competitor_id", "position"),
    )


class CompetitorComparison(Scoped):
    __tablename__ = "competitor_comparisons"
    title: Mapped[Name]
    observations: Mapped[dict]
    entries: Mapped[list["ComparisonEntry"]] = relationship(
        viewonly=True, order_by="ComparisonEntry.position"
    )


class ComparisonEntry(Scoped):
    __tablename__ = "comparison_entries"
    comparison_id: Mapped[UUID]
    competitor_id: Mapped[UUID]
    position: Mapped[Position]
    profile: Mapped[dict]
    __table_args__ = (
        ref("comparison_id", "competitor_comparisons"),
        ref("competitor_id", "competitor_profiles"),
        sa.UniqueConstraint("workspace_id", "comparison_id", "competitor_id"),
    )
