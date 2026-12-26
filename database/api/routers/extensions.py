import os

from fastapi import APIRouter, Request
from sqlalchemy import select

from bizdb.models.finance import ForecastRun, SubscriptionRecord
from bizdb.models.operations import Project, Task, Workflow

from ..dependencies import Admin, Owner, Paging, Read
from ..financial import Projection, Scenario
from ..repository import collection, page
from ..schemas import Named, Page, PlanStatus, Record, ServiceStatus, TaskOut
from ..services import embedded
from ..services.projections import forecast

router = APIRouter()


@router.get("/integrations", tags=["integrations"])
def integrations(request: Request, c: Read) -> ServiceStatus:
    return ServiceStatus(
        storage=bool(os.getenv("SUPABASE_URL")),
        assistant="Qwen3 0.6B"
        if os.getenv("LOCAL_CHAT_MODEL") == embedded.NAME
        else "local model"
        if os.getenv("LOCAL_CHAT_MODEL")
        else "workspace queries",
        research="Crossref and web" if os.getenv("SEARXNG_URL") else "Crossref",
        redis=request.app.state.redis is not None,
    )


@router.get("/billing", tags=["billing"])
def billing(c: Owner, p: Paging) -> Page[PlanStatus]:
    return collection(c, SubscriptionRecord, p)


@router.get("/automation/workflows", tags=["automation"])
def workflows(c: Admin, p: Paging) -> Page[Named]:
    return collection(c, Workflow, p)


@router.post("/forecasting/runs", tags=["forecasting"])
def run_scenario(c: Admin, data: Scenario) -> Projection:
    return forecast(c, data)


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
        .order_by(Task.priority.desc(), Task.due_at.nullslast(), Task.id)
    )
    return page(c.s, q, p)
