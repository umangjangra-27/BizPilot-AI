from uuid import UUID

from fastapi import APIRouter, Response
from sqlalchemy import delete, select
from sqlalchemy.orm import selectinload

from bizdb.models.business import BusinessPlan as Plan
from bizdb.models.business import BusinessPlanSection as Section
from bizdb.models.business import BusinessProfile

from ..dependencies import Paging, Read, Write
from ..repository import collection, create, get, page
from ..schemas import Named, Page, PlanIn, PlanOut, PlanPatch, SpaceIn

router = APIRouter(tags=["business_planner"])
active = Plan.status != "archived"


@router.post("/business-profiles", status_code=201)
def business(c: Write, data: SpaceIn) -> Named:
    return create(c, BusinessProfile, name=data.name)


@router.get("/business-profiles")
def businesses(c: Read, p: Paging) -> Page[Named]:
    return collection(c, BusinessProfile, p)


def replace_sections(c, plan, sections):
    if sections is not None:
        c.s.execute(delete(Section).where(Section.plan_id == plan.id, Section.workspace_id == c.wid))
        c.s.add_all(
            Section(workspace_id=c.wid, plan_id=plan.id, position=i, **item.model_dump())
            for i, item in enumerate(sections)
        )
    c.s.flush()
    c.s.refresh(plan)
    return plan


@router.post("/business-plans", status_code=201)
def add(c: Write, data: PlanIn) -> PlanOut:
    get(c, BusinessProfile, data.business_id)
    plan = create(c, Plan, **data.model_dump(exclude={"sections"}))
    return replace_sections(c, plan, data.sections)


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


@router.get("/business-plans/{id}")
def detail(id: UUID, c: Read) -> PlanOut:
    return get(c, Plan, id, active)


@router.patch("/business-plans/{id}")
def update(id: UUID, c: Write, data: PlanPatch) -> PlanOut:
    plan = get(c, Plan, id, active, lock=True)
    if data.title:
        plan.title = data.title
    if data.status:
        plan.status = data.status
    return replace_sections(c, plan, data.sections)


@router.delete("/business-plans/{id}", status_code=204)
def archive(id: UUID, c: Write):
    get(c, Plan, id, active, lock=True).status = "archived"
    return Response(status_code=204)
