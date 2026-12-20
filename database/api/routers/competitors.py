"""Workspace-scoped competitor profiles, evidence snapshots and frozen comparisons."""

import re
from datetime import UTC, datetime
from urllib.parse import urlsplit
from uuid import UUID

from fastapi import APIRouter, HTTPException, Response
from sqlalchemy import delete, select
from sqlalchemy.orm import selectinload

from bizdb.models.business import BusinessProfile, ComparisonEntry, ResearchSource
from bizdb.models.business import CompetitorComparison as Saved
from bizdb.models.business import CompetitorProduct as Product
from bizdb.models.business import CompetitorProfile as Profile
from bizdb.models.business import CompetitorSnapshot as History

from ..dependencies import Paging, Read, Throttle, Write
from ..intelligence import (
    Capture,
    Compare,
    Comparison,
    CompetitorDetail,
    CompetitorIn,
    CompetitorOut,
    Snapshot,
    SourceOut,
)
from ..repository import collection, create, get, page
from ..schemas import Name, Page, Record
from ..services.findings import active, evidence, synthesise


class SavedTitle(Record):
    title: Name


router = APIRouter(prefix="/competitors", tags=["competitors"])
current = Profile.archived_at.is_(None)


def latest(c, id):
    return c.s.scalar(
        select(History)
        .where(History.workspace_id == c.wid, History.competitor_id == id)
        .order_by(History.captured_at.desc())
        .limit(1)
    )


def references(c, profile, lock=False):
    ids = {profile.source_id, *(p.source_id for p in profile.products)} - {None}
    if not ids:
        return []
    stmt = (
        select(ResearchSource)
        .where(ResearchSource.workspace_id == c.wid, ResearchSource.id.in_(ids))
        .order_by(ResearchSource.id)
    )
    refs = c.s.scalars(stmt.with_for_update(read=True) if lock else stmt).all()
    if len(refs) != len(ids):
        raise HTTPException(404, "Source not found")
    return [SourceOut.model_validate(s) for s in refs]


def describe(c, row):
    return CompetitorDetail(
        **CompetitorOut.model_validate(row).model_dump(),
        references=references(c, row),
        latest=latest(c, row.id),
    )


def save(c, data, row=None):
    get(c, BusinessProfile, data.business_id)
    refs = {r.id: r for r in references(c, data, lock=True)}
    for item in data.products:
        if item.pricing:
            source = refs.get(item.source_id)
            pattern = r"(?<!\w)(?<!\d[.,])" + re.escape(item.pricing) + r"(?!\w|[.,]\d)"
            if not source or not re.search(pattern, source.excerpt or "", re.I):
                raise HTTPException(
                    422,
                    "Use a price quoted exactly in the linked source excerpt or leave pricing blank",
                )
    values = data.model_dump(exclude={"products"})
    values["website"] = str(data.website) if data.website else None
    if row is None:
        row = create(c, Profile, **values)
    else:
        for key, value in values.items():
            setattr(row, key, value)
        c.s.execute(
            delete(Product).where(Product.workspace_id == c.wid, Product.competitor_id == row.id)
        )
    for position, item in enumerate(data.products):
        create(c, Product, competitor_id=row.id, position=position, **item.model_dump())
    c.s.flush()
    c.s.refresh(row)
    return describe(c, row)


@router.get("")
def competitors(c: Read, p: Paging) -> Page[CompetitorOut]:
    stmt = (
        select(Profile)
        .options(selectinload(Profile.products))
        .where(Profile.workspace_id == c.wid, current)
        .order_by(Profile.name, Profile.id)
    )
    return page(c.s, stmt, p)


@router.post("", status_code=201)
def add(c: Write, data: CompetitorIn) -> CompetitorDetail:
    return save(c, data)


def comparison(row):
    return Comparison(
        id=row.id,
        title=row.title,
        observations=row.observations,
        created_at=row.created_at,
        updated_at=row.updated_at,
        profiles=[e.profile for e in row.entries],
    )


@router.get("/comparisons")
def comparisons(c: Read, p: Paging) -> Page[SavedTitle]:
    return collection(c, Saved, p)


@router.get("/comparisons/{id}")
def read_comparison(id: UUID, c: Read) -> Comparison:
    return comparison(get(c, Saved, id))


@router.post("/comparisons", status_code=201)
def compare(c: Write, data: Compare) -> Comparison:
    if len(set(data.competitor_ids)) != len(data.competitor_ids):
        raise HTTPException(422, "Choose distinct competitors")
    rows = [get(c, Profile, id, current) for id in data.competitor_ids]
    owners = {}
    for row in rows:
        for product in row.products:
            for feature in product.features:
                owners.setdefault(feature.casefold(), set()).add(row.name)
    observations = {
        "distinct": [
            f"{next(iter(names))} · {feature}" for feature, names in owners.items() if len(names) == 1
        ],
        "gaps": [
            f"Could {row.name} serve demand for {feature}?"
            for feature, names in owners.items()
            for row in rows
            if row.name not in names
        ][:16],
        "positioning": [f"{r.name} · {r.positioning}" for r in rows if r.positioning],
    }
    saved = create(c, Saved, title=data.title, observations=observations)
    for i, row in enumerate(rows):
        profile = describe(c, row).model_dump(mode="json", exclude={"latest"})
        create(
            c,
            ComparisonEntry,
            comparison_id=saved.id,
            competitor_id=row.id,
            position=i,
            profile=profile,
        )
    return comparison(saved)


@router.get("/comparisons/{id}/export", response_class=Response)
def export_comparison(id: UUID, c: Read):
    data = read_comparison(id, c)
    return Response(
        data.model_dump_json(indent=2),
        media_type="application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="comparison-{id}.json"'},
    )


@router.get("/{id}")
def read_profile(id: UUID, c: Read) -> CompetitorDetail:
    return describe(c, get(c, Profile, id, current))


@router.patch("/{id}")
def edit(id: UUID, c: Write, data: CompetitorIn) -> CompetitorDetail:
    return save(c, data, get(c, Profile, id, current, lock=True))


@router.delete("/{id}", status_code=204)
def remove(id: UUID, c: Write):
    get(c, Profile, id, current, lock=True).archived_at = datetime.now(UTC)
    return Response(status_code=204)


@router.get("/{id}/snapshots")
def history(id: UUID, c: Read, p: Paging) -> Page[Snapshot]:
    get(c, Profile, id, current)
    return collection(c, History, p, History.competitor_id == id)


def relevant(row, source):
    name = row.name.casefold()
    domain = (urlsplit(row.website or "").hostname or "").removeprefix("www.")
    host = urlsplit(source.url).hostname or ""
    return (bool(domain) and (host == domain or host.endswith("." + domain))) or bool(
        re.search(
            r"(?<!\w)" + re.escape(name) + r"(?!\w)",
            (source.title + " " + (source.excerpt or "")).casefold(),
        )
    )


@router.post("/{id}/analyse", status_code=201, dependencies=[Throttle])
def analyse_competitor(id: UUID, c: Write, data: Capture) -> Snapshot:
    """Freeze the matching public evidence from a manually selected research run."""
    profile = get(c, Profile, id, current, lock=True)
    report = active(c, data.report_id, lock=True)
    hits = [
        s for s in evidence(c, report) if s.provider in ("crossref", "searxng") and relevant(profile, s)
    ]
    if not hits:
        raise HTTPException(
            422, "Run a search returning the company name or website before saving a snapshot"
        )
    previous = latest(c, id)
    when = max(s.retrieved_at for s in hits)
    if previous and previous.findings.get("researched_at", "") >= when.isoformat():
        raise HTTPException(409, "Search again for newer evidence before capturing another snapshot")
    sources = [SourceOut.model_validate(s).model_dump(mode="json") for s in hits]
    before = {s["url"]: s for s in (previous.findings.get("sources", []) if previous else [])}
    now = {s["url"]: s for s in sources}
    changes = (
        None
        if not previous
        else {
            "new": sorted(now.keys() - before.keys()),
            "missing": sorted(before.keys() - now.keys()),
            "changed": sorted(
                k
                for k in now.keys() & before.keys()
                if any(now[k][field] != before[k][field] for field in ["title", "excerpt", "published"])
            ),
        }
    )
    assessment = None
    note = None
    try:
        assessment = synthesise("SWOT analysis of " + profile.name, hits)
    except HTTPException as exc:
        note = exc.detail
    return create(
        c,
        History,
        competitor_id=id,
        report_id=report.id,
        captured_at=datetime.now(UTC),
        findings={
            "researched_at": when.isoformat(),
            "sources": sources,
            "changes": changes,
            "profile": CompetitorOut.model_validate(profile).model_dump(mode="json"),
            "analysis": assessment,
            "analysis_error": note,
        },
    )
