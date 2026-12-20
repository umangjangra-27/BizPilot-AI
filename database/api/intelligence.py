"""Contracts for persisted research and competitive intelligence."""

from datetime import datetime
from ipaddress import ip_address
from typing import Annotated, Literal
from uuid import UUID

from pydantic import Field, HttpUrl, StringConstraints, field_validator

from .schemas import Model, Name, Record, ResearchOut, Source, Title

Short = Annotated[str, StringConstraints(max_length=600)]
Provider = Literal["crossref", "searxng"]


def public_url(value: HttpUrl):
    host = (value.host or "").strip("[]").rstrip(".").lower()
    if (
        value.username
        or value.password
        or "." not in host
        or host.endswith((".local", ".localhost", ".internal"))
    ):
        raise ValueError("Use a public URL without credentials")
    try:
        literal = ip_address(host)
    except ValueError:
        return value
    if not literal.is_global:
        raise ValueError("Private IP addresses are not allowed")
    return value


class Filters(Model):
    depth: Literal["quick", "standard", "deep"] = "standard"
    provider: Provider = "crossref"
    region: str = Field(default="", max_length=70)
    focus: Literal[
        "general", "industry", "customers", "technology", "trends", "competitors", "pricing"
    ] = "general"
    since: int | None = Field(default=None, ge=1900, le=2100)


class Plan(Title):
    filters: Filters = Field(default_factory=Filters)


class Evidence(Source):
    published: str | None = Field(default=None, pattern=r"^\d{4}(-\d\d(-\d\d)?)?$")
    publisher: Name | None = None

    @field_validator("url")
    @classmethod
    def valid_url(cls, value):
        return public_url(value)

    @field_validator("published")
    @classmethod
    def valid_date(cls, value):
        if value:
            datetime.strptime(value, {4: "%Y", 7: "%Y-%m", 10: "%Y-%m-%d"}[len(value)])
        return value


class SourceOut(Record):
    query_id: UUID
    url: str
    title: str
    published: str | None
    publisher: str | None
    excerpt: str | None
    provider: str
    retrieved_at: datetime


class QueryOut(Record):
    query: str
    status: str
    position: int
    error: str | None


class Brief(ResearchOut):
    filters: dict | None
    analysis: dict | None
    notes: str | None
    sources: list[SourceOut]
    queries: list[QueryOut]


class Revision(Title):
    notes: str = Field(max_length=12000)


class Product(Model):
    name: Name
    features: list[Name] = Field(default_factory=list, max_length=30)
    pricing: Short | None = None
    source_id: UUID | None = None


class CompetitorIn(Model):
    business_id: UUID
    name: Name
    website: HttpUrl | None = None
    industry: Short | None = None
    audience: Short | None = None
    positioning: Short | None = None
    business_model: Short | None = None
    source_id: UUID | None = None
    products: list[Product] = Field(default_factory=list, max_length=12)

    @field_validator("website")
    @classmethod
    def website_url(cls, value):
        return public_url(value) if value else None


class CompetitorOut(CompetitorIn, Record):
    pass


class Snapshot(Record):
    competitor_id: UUID
    report_id: UUID | None
    captured_at: datetime
    findings: dict


class CompetitorDetail(CompetitorOut):
    references: list[SourceOut]
    latest: Snapshot | None


class Capture(Model):
    report_id: UUID


class Compare(Title):
    competitor_ids: list[UUID] = Field(min_length=2, max_length=6)


class Comparison(Record):
    title: str
    observations: dict
    profiles: list[dict]


class Options(Model):
    providers: list[Provider]
    default: Provider
    local_ai: bool
