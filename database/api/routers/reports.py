from uuid import UUID

from fastapi import APIRouter, Response

from bizdb.models.operations import GeneratedReport

from ..dependencies import Admin, Paging
from ..repository import collection, create, get
from ..schemas import Page, ReportIn, ReportOut

router = APIRouter(prefix="/reports", tags=["reports"])


def export_text(row):
    return Response(
        content=row.title + "\n\n" + row.body,
        media_type="text/plain",
        headers={"Content-Disposition": f'attachment; filename="{row.id}.txt"'},
    )


@router.post("", status_code=201)
def create_report(c: Admin, data: ReportIn) -> ReportOut:
    return create(c, GeneratedReport, **data.model_dump())


@router.get("")
def reports(c: Admin, p: Paging) -> Page[ReportOut]:
    return collection(c, GeneratedReport, p)


@router.get("/{id}")
def report(id: UUID, c: Admin) -> ReportOut:
    return get(c, GeneratedReport, id)


@router.get("/{id}/export", responses={200: {"content": {"text/plain": {}}}}, response_class=Response)
def export(id: UUID, c: Admin):
    return export_text(get(c, GeneratedReport, id))
