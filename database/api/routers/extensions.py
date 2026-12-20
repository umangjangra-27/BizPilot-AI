import os

from fastapi import APIRouter, Request
from sqlalchemy import select

from bizdb.models.business import CompetitorProfile
from bizdb.models.finance import ForecastRun, SubscriptionRecord
from bizdb.models.operations import Project, Task, Workflow

from ..dependencies import Admin, Owner, Paging, Read
from ..repository import collection, page
from ..schemas import Named, Page, PlanStatus, Record, ServiceStatus, TaskOut

router = APIRouter()


@router.get("/integrations", tags=["integrations"])
def integrations(request: Request, c: Read) -> ServiceStatus:
    return ServiceStatus(
        storage=bool(os.getenv("SUPABASE_URL")),
        assistant="local model" if os.getenv("LOCAL_CHAT_MODEL") else "workspace queries",
        research="supplied sources",
        redis=request.app.state.redis is not None,
    )


@router.get("/billing", tags=["billing"])
def billing(c: Owner, p: Paging) -> Page[PlanStatus]:
    return collection(c, SubscriptionRecord, p)


@router.get("/competitors", tags=["competitors"])
def competitors(c: Read, p: Paging) -> Page[Named]:
    return collection(c, CompetitorProfile, p)


@router.get("/automation/workflows", tags=["automation"])
def workflows(c: Admin, p: Paging) -> Page[Named]:
    return collection(c, Workflow, p)


class Forecast(Record):
    horizon_months: int
    model: str
    predictions: dict


@router.get("/forecasting/runs", tags=["forecasting"])
def forecasts(c: Admin, p: Paging) -> Page[Forecast]:
    return collection(c, ForecastRun, p)


@router.get("/decision-advisor/priorities", tags=["decision_advisor"])
def priorities(c: Read, p: Paging) -> Page[TaskOut]:
    q = (
        select(Task)
        .where(
            Task.workspace_id == c.wid,
            Task.status != "done",
            Task.project.has(Project.archived_at.is_(None)),
        )
        .order_by(Task.priority, Task.due_at.nullslast(), Task.id)
    )
    return page(c.s, q, p)
