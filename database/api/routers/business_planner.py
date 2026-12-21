import os
from uuid import UUID

from fastapi import APIRouter, HTTPException, Response
from sqlalchemy import select
from sqlalchemy.orm import defer, selectinload

from bizdb.models.business import BusinessPlan as Plan
from bizdb.models.business import BusinessProfile, PlanVersion

from ..dependencies import Paging, Read, Throttle, Write
from ..planning import (
    BLOCKS,
    HORIZONS,
    QUADRANTS,
    TOPICS,
    Action,
    Area,
    Block,
    Catalog,
    Document,
    Edit,
    EntryChange,
    Finding,
    Generation,
    Goal,
    Milestone,
    Revision,
    Start,
    Strategy,
    Suggestions,
    Summary,
    Version,
)
from ..repository import collection, create, get, page
from ..schemas import Named, Page, PlanIn, PlanOut, PlanPatch, SpaceIn, TaskIn, TaskOut, Title
from ..services.plan_ai import generate_preview
from ..services.strategy import active_plan, apply, read, record, sync_sections
from .projects import add_project, add_task

router = APIRouter(tags=["business_planner"])
active = Plan.status != "archived"


@router.post("/business-profiles", status_code=201)
def business(c: Write, data: SpaceIn) -> Named:
    return create(c, BusinessProfile, name=data.name)


@router.get("/business-profiles")
def businesses(c: Read, p: Paging) -> Page[Named]:
    return collection(c, BusinessProfile, p)


@router.post("/business-plans", status_code=201)
def add(c: Write, data: PlanIn) -> PlanOut:
    get(c, BusinessProfile, data.business_id)
    plan = create(c, Plan, **data.model_dump(exclude={"sections"}))
    sync_sections(c, plan, data.sections)
    record(c, plan)
    return plan


@router.get("/business-plans")
def plans(c: Read, p: Paging) -> Page[PlanOut]:
    return page(
        c.s,
        select(Plan)
        .where(Plan.workspace_id == c.wid, active)
        .options(selectinload(Plan.sections))
        .order_by(Plan.created_at.desc(), Plan.id),
        p,
    )


@router.get("/business-plans/catalog")
def catalog(c: Read) -> Catalog:
    return Catalog(
        sections=list(TOPICS),
        blocks=BLOCKS,
        horizons=HORIZONS,
        quadrants=list(QUADRANTS),
        local_ai=bool(os.getenv("LOCAL_CHAT_MODEL")),
    )


@router.get("/business-plans/library")
def library(c: Read, p: Paging) -> Page[Summary]:
    return collection(c, Plan, p, active)


@router.post("/business-plans/start", status_code=201)
def start(c: Write, data: Start) -> Strategy:
    if data.business_id:
        business = get(c, BusinessProfile, data.business_id)
    else:
        business = create(
            c,
            BusinessProfile,
            name=data.intake.name or data.title,
            industry=data.intake.industry or None,
            description=data.intake.idea or None,
        )
    info = data.intake.model_dump()
    info["name"] = info["name"] or (business.name if data.business_id else "")
    row = create(c, Plan, business_id=business.id, title=data.title, status="draft", intake=info)
    return record(c, row)


@router.get("/business-plans/{id}")
def detail(id: UUID, c: Read) -> PlanOut:
    return get(c, Plan, id, active)


@router.patch("/business-plans/{id}")
def update(id: UUID, c: Write, data: PlanPatch) -> PlanOut:
    plan = active_plan(c, id, data.revision, lock=True)
    if data.revision is None and (plan.intake or plan.revision > 1):
        raise HTTPException(409, "Include the current plan revision before editing")
    apply(c, plan, data.model_dump(exclude_unset=True, exclude={"revision"}))
    return plan


@router.delete("/business-plans/{id}", status_code=204)
def archive(id: UUID, c: Write, revision: int | None = None):
    active_plan(c, id, revision, lock=True).status = "archived"
    return Response(status_code=204)


@router.get("/business-plans/{id}/strategy")
def workspace(id: UUID, c: Read) -> Strategy:
    return read(c, active_plan(c, id))


@router.patch("/business-plans/{id}/strategy")
def save(id: UUID, data: Edit, c: Write) -> Strategy:
    """Atomically replace supplied boards in display order. Omitted fields stay unchanged."""
    row = active_plan(c, id, data.revision, lock=True)
    fields = data.model_dump(exclude={"revision"}, exclude_none=True)
    if data.intake is not None:
        fields["intake"] = {**row.intake, **data.intake.model_dump(exclude_unset=True)}
    return apply(c, row, fields)


@router.post("/business-plans/{id}/generate", dependencies=[Throttle])
def draft_preview(id: UUID, data: Generation, c: Write) -> Suggestions:
    """Preview a full plan, one section, or SWOT. Writing requires a separate revision-checked save."""
    return generate_preview(read(c, active_plan(c, id, data.revision)), data)


def change_entry(c, id, area, revision, item_id=None, change=None):
    row = active_plan(c, id, revision, lock=True)
    items = list(getattr(read(c, row), area))
    index = len(items)
    if item_id is not None:
        index = next((i for i, item in enumerate(items) if item.id == item_id), None)
        if index is None:
            raise HTTPException(404, "Entry not found on this plan")
        items.pop(index)
    if change:
        expected = {"swot": Finding, "canvas": Block, "goals": Goal, "milestones": Milestone}
        if not isinstance(change.item, expected[area]):
            raise HTTPException(422, "The entry does not match the selected board")
        item = change.item.model_copy(update={"id": item_id}) if item_id else change.item
        items.insert(index if change.position is None else change.position, item)
    return apply(c, row, {area: items})


@router.post("/business-plans/{id}/entries/{area}", status_code=201)
def add_entry(id: UUID, area: Area, data: EntryChange, c: Write) -> Strategy:
    return change_entry(c, id, area, data.revision, change=data)


@router.patch("/business-plans/{id}/entries/{area}/{entry_id}")
def edit_entry(id: UUID, area: Area, entry_id: UUID, data: EntryChange, c: Write) -> Strategy:
    return change_entry(c, id, area, data.revision, entry_id, data)


@router.delete("/business-plans/{id}/entries/{area}/{entry_id}")
def remove_entry(id: UUID, area: Area, entry_id: UUID, revision: int, c: Write) -> Strategy:
    return change_entry(c, id, area, revision, entry_id)


@router.post("/business-plans/{id}/tasks", status_code=201)
def task(id: UUID, data: Action, c: Write) -> TaskOut:
    plan = active_plan(c, id, data.revision, lock=True)
    project_id = data.project_id or add_project(c, Title(title=plan.title)).id
    return add_task(c, TaskIn(title=data.title, project_id=project_id))


@router.get("/business-plans/{id}/versions")
def history(id: UUID, c: Read, p: Paging) -> Page[Version]:
    active_plan(c, id)
    return page(
        c.s,
        select(PlanVersion)
        .options(defer(PlanVersion.snapshot))
        .where(PlanVersion.workspace_id == c.wid, PlanVersion.plan_id == id)
        .order_by(PlanVersion.revision.desc()),
        p,
    )


def past(c, id, revision):
    version = c.s.scalar(
        select(PlanVersion).where(
            PlanVersion.workspace_id == c.wid,
            PlanVersion.plan_id == id,
            PlanVersion.revision == revision,
        )
    )
    if not version:
        raise HTTPException(404, "Plan version not found")
    return Document.model_validate(version.snapshot)


@router.get("/business-plans/{id}/versions/{number}")
def version(id: UUID, number: int, c: Read) -> Document:
    active_plan(c, id)
    return past(c, id, number)


@router.post("/business-plans/{id}/versions/{number}/restore")
def restore(id: UUID, number: int, data: Revision, c: Write) -> Strategy:
    row = active_plan(c, id, data.revision, lock=True)
    return apply(c, row, past(c, id, number).model_dump())
