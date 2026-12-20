from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, HTTPException, Response

from bizdb.models.business import ResearchQuery, ResearchReport, ResearchSession, ResearchSource

from ..dependencies import Paging, Read, Throttle, Write
from ..repository import collection, create, get
from ..schemas import Page, ResearchIn, ResearchOut
from .reports import export_text

router = APIRouter(prefix="/research", tags=["research"])


@router.post("", status_code=201, dependencies=[Throttle])
def compile_sources(data: ResearchIn, c: Write) -> ResearchOut:
    """Compile a cited research brief from user-supplied sources. No automatic URL fetching."""
    return save_sources(data, c, "Evidence provided by workspace members")


def save_sources(data: ResearchIn, c: Write, heading: str):
    session = create(c, ResearchSession, title=data.query)
    query = create(c, ResearchQuery, session_id=session.id, query=data.query)
    lines = [heading, ""]
    seen = set()
    for i, item in enumerate(data.sources, 1):
        url = str(item.url)
        if item.url.username or item.url.password or url in seen:
            raise HTTPException(422, "Supply distinct source URLs without credentials")
        seen.add(url)
        create(
            c,
            ResearchSource,
            query_id=query.id,
            title=item.title,
            url=url,
            retrieved_at=datetime.now(UTC),
        )
        lines.extend([f"[{i}] {item.title}", item.excerpt, url, ""])
    return create(c, ResearchReport, session_id=session.id, title=data.query, body="\n".join(lines))


@router.get("")
def list_briefs(c: Read, p: Paging) -> Page[ResearchOut]:
    return collection(c, ResearchReport, p)


@router.get("/{id}")
def brief(id: UUID, c: Read) -> ResearchOut:
    return get(c, ResearchReport, id)


@router.post("/{id}/export", responses={200: {"content": {"text/plain": {}}}}, response_class=Response)
def export(id: UUID, c: Read):
    return export_text(get(c, ResearchReport, id))
