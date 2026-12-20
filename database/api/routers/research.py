from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, Response
from sqlalchemy import or_, select

from bizdb.models.business import (
    CompetitorProduct,
    CompetitorProfile,
    ResearchQuery,
    ResearchReport,
    ResearchSession,
    ResearchSource,
)

from ..dependencies import Paging, Read, Throttle, Write
from ..intelligence import Brief, Evidence, Filters, Options, Plan, Revision
from ..repository import collection, create, get, page
from ..schemas import Page, ResearchIn, ResearchOut, Title
from ..services import discovery
from ..services.findings import active, detail, evidence, refresh, render_report, synthesise

router = APIRouter(prefix="/research", tags=["research"])


@router.post("", status_code=201, dependencies=[Throttle])
def compile_sources(data: ResearchIn, c: Write) -> ResearchOut:
    """Compile a cited research brief from user-supplied sources. No automatic URL fetching."""
    return save_sources(data, c, "Evidence provided by workspace members")


def save_sources(data: ResearchIn, c: Write, heading: str, hits=None):
    session = create(c, ResearchSession, title=data.query)
    report = create(
        c,
        ResearchReport,
        session_id=session.id,
        title=data.query,
        body=heading,
        filters={"provider": "crossref" if hits else "manual", "depth": "quick"},
    )
    query = create(c, ResearchQuery, session_id=session.id, report_id=report.id, query=data.query)
    lines = [heading, ""]
    seen = set()
    for i, item in enumerate(data.sources, 1):
        try:
            safe = Evidence.model_validate(item.model_dump())
        except ValueError:
            raise HTTPException(422, "Use public source URLs without credentials") from None
        url = str(safe.url)
        if item.url.username or item.url.password or url in seen:
            raise HTTPException(422, "Supply distinct source URLs without credentials")
        seen.add(url)
        title = discovery.clean(item.title, 200)
        excerpt = discovery.clean(item.excerpt)
        if not title or not excerpt:
            raise HTTPException(422, "Supply readable text")
        create(
            c,
            ResearchSource,
            query_id=query.id,
            title=title,
            excerpt=excerpt,
            provider="crossref" if hits else "manual",
            publisher=hits[i - 1].publisher if hits else None,
            published=hits[i - 1].published if hits else None,
            url=url,
            retrieved_at=datetime.now(UTC),
        )
        lines.extend([f"[{i}] {title}", excerpt, url, ""])
    report.body = "\n".join(lines)
    c.s.flush()
    c.s.refresh(report)
    return report


@router.get("")
def list_briefs(
    c: Read, p: Paging, q: str = Query("", max_length=120), session_id: UUID | None = None
) -> Page[ResearchOut]:
    stmt = (
        select(ResearchReport)
        .join(ResearchSession, ResearchReport.session_id == ResearchSession.id)
        .where(
            ResearchReport.workspace_id == c.wid,
            ResearchSession.workspace_id == c.wid,
            ResearchSession.archived_at.is_(None),
        )
    )
    if session_id:
        stmt = stmt.where(ResearchReport.session_id == session_id)
    if q.strip():
        term = q.strip().lower()
        from sqlalchemy import func

        stmt = stmt.where(
            or_(
                *(
                    func.lower(col).contains(term, autoescape=True)
                    for col in [
                        ResearchReport.title,
                        ResearchReport.body,
                        ResearchReport.notes,
                        ResearchSession.title,
                    ]
                )
            )
        )
    return page(c.s, stmt.order_by(ResearchReport.created_at.desc(), ResearchReport.id), p)


class SessionOut(Title):
    id: UUID
    created_at: datetime


@router.get("/options")
def providers(c: Read) -> Options:
    return discovery.options()


@router.get("/sessions")
def sessions(c: Read, p: Paging) -> Page[SessionOut]:
    return collection(c, ResearchSession, p, ResearchSession.archived_at.is_(None))


@router.patch("/sessions/{sid}")
def rename_session(sid: UUID, data: Title, c: Write) -> SessionOut:
    session = get(c, ResearchSession, sid, ResearchSession.archived_at.is_(None), lock=True)
    session.title = data.title
    return session


@router.delete("/sessions/{sid}", status_code=204)
def archive(sid: UUID, c: Write):
    session = get(c, ResearchSession, sid, ResearchSession.archived_at.is_(None), lock=True)
    session.archived_at = datetime.now(UTC)
    return Response(status_code=204)


def planned(c, session, data, follow=False):
    report = create(
        c,
        ResearchReport,
        session_id=session.id,
        title=data.title,
        filters=data.filters.model_dump(),
        body="Search planned. No sources retrieved yet.",
    )
    question = (session.title + " " + data.title) if follow else data.title
    for position, query in enumerate(discovery.plan(question, data.filters)):
        create(
            c,
            ResearchQuery,
            report_id=report.id,
            session_id=session.id,
            query=query,
            status="pending",
            position=position,
        )
    return detail(c, report)


@router.post("/sessions", status_code=201)
def start(data: Plan, c: Write) -> Brief:
    return planned(c, create(c, ResearchSession, title=data.title), data)


@router.post("/sessions/{sid}/follow-up", status_code=201)
def follow(sid: UUID, data: Plan, c: Write) -> Brief:
    return planned(c, get(c, ResearchSession, sid, ResearchSession.archived_at.is_(None)), data, True)


def put_source(c, qid, item, provider, row=None):
    values = {
        "title": discovery.clean(item.title, 200),
        "excerpt": discovery.clean(item.excerpt),
        "publisher": discovery.clean(item.publisher, 200) or None,
        "published": item.published,
        "url": str(item.url),
        "provider": provider,
        "retrieved_at": datetime.now(UTC),
    }
    if not values["title"] or not values["excerpt"]:
        raise HTTPException(422, "Supply readable text")
    if row is None:
        create(c, ResearchSource, query_id=qid, **values)
    else:
        for key, value in values.items():
            setattr(row, key, value)
        c.s.flush()


@router.post("/queries/{qid}/execute", dependencies=[Throttle])
def execute(qid: UUID, c: Write) -> Brief:
    # One committed request per query so interrupted research can resume without a job server.
    q = get(c, ResearchQuery, qid, lock=True)
    if not q.report_id or q.status == "complete":
        raise HTTPException(409, "Query already completed")
    report = active(c, q.report_id)
    filters = Filters.model_validate(report.filters)
    try:
        hits = discovery.retrieve(q.query, filters)
        q.error = None
        q.status = "complete"
    except HTTPException as exc:
        hits = []
        q.status = "failed"
        q.error = exc.detail
    report = active(c, report.id, lock=True)
    seen = {row.url.split("#")[0] for row in evidence(c, report)}
    for item in hits:
        key = str(item.url).split("#")[0]
        if key not in seen:
            put_source(c, q.id, item, filters.provider)
            seen.add(key)
    c.s.flush()
    return refresh(c, report)


@router.get("/{id}/detail")
def open_report(id: UUID, c: Read) -> Brief:
    return detail(c, active(c, id))


@router.patch("/{id}")
def edit_report(id: UUID, data: Revision, c: Write) -> Brief:
    report = active(c, id, lock=True)
    if report.title != data.title:
        report.analysis = None
    report.title = data.title
    report.notes = data.notes
    c.s.flush()
    c.s.refresh(report)
    return detail(c, report)


def manual(c, id, item, source_id=None):
    report = active(c, id, lock=True)
    existing = evidence(c, report)
    if any(s.id != source_id and s.url.split("#")[0] == str(item.url).split("#")[0] for s in existing):
        raise HTTPException(409, "This source is already attached")
    if source_id:
        source = next((s for s in existing if s.id == source_id), None)
        if not source:
            raise HTTPException(404, "Source not found in this report")
        get(c, ResearchSource, source_id, lock=True)
        for table in (CompetitorProfile, CompetitorProduct):
            if c.s.scalar(
                select(table.id)
                .where(table.workspace_id == c.wid, table.source_id == source_id)
                .limit(1)
            ):
                raise HTTPException(409, "Source attached to a competitor. Add a new source instead.")
        put_source(c, source.query_id, item, "manual", source)
    else:
        if len(existing) >= 40:
            raise HTTPException(409, "Start a follow-up to add more sources")
        q = c.s.scalar(
            select(ResearchQuery).where(
                ResearchQuery.workspace_id == c.wid,
                ResearchQuery.report_id == id,
                ResearchQuery.position == 100,
            )
        )
        if not q:
            q = create(
                c,
                ResearchQuery,
                report_id=id,
                session_id=report.session_id,
                query="Member sources",
                position=100,
            )
        put_source(c, q.id, item, "manual")
    if report.filters is None:
        report.notes = (report.notes or "") + "\nLegacy report\n" + report.body
        report.filters = {"provider": "manual"}
    return refresh(c, report)


@router.post("/{id}/sources", status_code=201)
def add_source(id: UUID, data: Evidence, c: Write) -> Brief:
    return manual(c, id, data)


@router.patch("/{id}/sources/{source_id}")
def update_source(id: UUID, source_id: UUID, data: Evidence, c: Write) -> Brief:
    return manual(c, id, data, source_id)


@router.post("/{id}/analyse", dependencies=[Throttle])
def analyse(id: UUID, c: Write) -> Brief:
    report = active(c, id, lock=True)
    report.analysis = synthesise(report.title, evidence(c, report))
    c.s.flush()
    c.s.refresh(report)
    return detail(c, report)


@router.get("/{id}")
def brief(id: UUID, c: Read) -> ResearchOut:
    return active(c, id)


@router.post("/{id}/export", responses={200: {"content": {"text/plain": {}}}}, response_class=Response)
def export(id: UUID, c: Read):
    return Response(
        render_report(detail(c, active(c, id))),
        media_type="text/plain",
        headers={"Content-Disposition": f'attachment; filename="research-{id}.txt"'},
    )
