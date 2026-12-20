from datetime import datetime
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, relationship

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
    sections: Mapped[list["BusinessPlanSection"]] = relationship(
        viewonly=True, order_by="BusinessPlanSection.position"
    )
    __table_args__ = (
        ref("business_id", "business_profiles"),
        choices("status", "draft", "active", "archived"),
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
    business_id: Mapped[UUID | None]
    queries: Mapped[list["ResearchQuery"]] = relationship(viewonly=True)
    __table_args__ = (ref("business_id", "business_profiles"),)


class ResearchQuery(Scoped):
    __tablename__ = "research_queries"
    session_id: Mapped[UUID]
    query: Mapped[str]
    __table_args__ = (ref("session_id", "research_sessions"),)


class ResearchSource(Scoped):
    __tablename__ = "research_sources"
    query_id: Mapped[UUID]
    url: Mapped[str]
    title: Mapped[Name]
    retrieved_at: Mapped[datetime]
    __table_args__ = (ref("query_id", "research_queries"), check("http", "url ~ '^https?://'"))


class ResearchReport(Scoped):
    __tablename__ = "research_reports"
    session_id: Mapped[UUID]
    title: Mapped[Name]
    body: Mapped[str]
    __table_args__ = (ref("session_id", "research_sessions"),)


class CompetitorProfile(Scoped):
    __tablename__ = "competitor_profiles"
    business_id: Mapped[UUID]
    name: Mapped[Name]
    website: Mapped[str | None]
    snapshots: Mapped[list["CompetitorSnapshot"]] = relationship(viewonly=True)
    __table_args__ = (ref("business_id", "business_profiles"),)


class CompetitorSnapshot(Scoped):
    __tablename__ = "competitor_snapshots"
    competitor_id: Mapped[UUID]
    captured_at: Mapped[datetime]
    findings: Mapped[dict]
    __table_args__ = (
        ref("competitor_id", "competitor_profiles"),
        sa.Index(None, "workspace_id", "competitor_id", "captured_at"),
    )
