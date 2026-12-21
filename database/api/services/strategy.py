"""One row lock and one revision per accepted edit, including legacy plan writes."""

from fastapi import HTTPException
from sqlalchemy import select

from bizdb.models.business import (
    BusinessPlan,
    BusinessPlanSection,
    CanvasEntry,
    PlanGoal,
    PlanMilestone,
    PlanVersion,
    SwotEntry,
)

from ..planning import Document, Strategy
from ..repository import create, get

COLLECTIONS = {"swot": SwotEntry, "canvas": CanvasEntry, "goals": PlanGoal, "milestones": PlanMilestone}


def active_plan(c, id, revision=None, lock=False):
    plan = get(c, BusinessPlan, id, BusinessPlan.status != "archived", lock=lock)
    if revision is not None and plan.revision != revision:
        raise HTTPException(409, "This plan changed in another tab. Copy your edits before reloading.")
    return plan


def entries(c, row, model):
    return list(
        c.s.scalars(
            select(model)
            .where(model.workspace_id == c.wid, model.plan_id == row.id)
            .order_by(model.position, model.id)
        )
    )


def read(c, row):
    result = Strategy(
        id=row.id,
        created_at=row.created_at,
        updated_at=row.updated_at,
        revision=row.revision,
        title=row.title,
        status=row.status,
        business_id=row.business_id,
        intake=row.intake,
        sections=row.sections,
        **{key: entries(c, row, model) for key, model in COLLECTIONS.items()},
    )
    # A reader can span multiple SELECTs under READ COMMITTED. Refuse a mixed snapshot.
    actual = c.s.scalar(
        select(BusinessPlan.revision).where(
            BusinessPlan.id == row.id,
            BusinessPlan.workspace_id == c.wid,
            BusinessPlan.status != "archived",
        )
    )
    if actual != row.revision:
        raise HTTPException(
            409, "The plan changed while loading. Reopen it to get the latest revision."
        )
    return result


def snapshot(c, row):
    value = read(c, row)
    create(
        c,
        PlanVersion,
        plan_id=row.id,
        revision=row.revision,
        snapshot=value.model_dump(mode="json", include=set(Document.model_fields)),
    )
    return value


def record(c, row):
    row.revision += 1
    c.s.flush()
    c.s.refresh(row)
    return snapshot(c, row)


def sync_items(c, row, model, items):
    current = {entry.id: entry for entry in entries(c, row, model)}
    for position, item in enumerate(items):
        entry = current.pop(item.id, None)
        if entry is None:
            c.s.add(model(workspace_id=c.wid, plan_id=row.id, position=position, **item.model_dump()))
        else:
            entry.position = position
            for key, value in item.model_dump(exclude={"id"}).items():
                setattr(entry, key, value)
    for item in current.values():
        c.s.delete(item)


def sync_sections(c, row, sections):
    current = {entry.position: entry for entry in row.sections}
    for i, item in enumerate(sections):
        entry = current.pop(i, None)
        if entry:
            entry.title = item.title
            entry.body = item.body
        else:
            c.s.add(
                BusinessPlanSection(workspace_id=c.wid, plan_id=row.id, position=i, **item.model_dump())
            )
    for extra in current.values():
        c.s.delete(extra)


def apply(c, row, data):
    if row.revision == 0:
        snapshot(c, row)
    old = read(c, row)
    values = old.model_dump(include=set(Document.model_fields))
    values.update(data)
    if any(
        len(values[k]) > limit
        for k, limit in (
            ("sections", 45),
            ("swot", 80),
            ("canvas", 150),
            ("goals", 80),
            ("milestones", 80),
        )
    ):
        raise HTTPException(422, "Too many plan entries")
    try:
        doc = Document.model_validate(values)
    except ValueError:
        raise HTTPException(422, "Check the section text and strategy entries") from None
    if doc.model_dump() == old.model_dump(include=set(Document.model_fields)) and row.revision:
        return old
    row.title = doc.title
    row.status = doc.status
    row.intake = doc.intake.model_dump()
    if "sections" in data:
        sync_sections(c, row, doc.sections)
    for key, model in COLLECTIONS.items():
        if key in data:
            sync_items(c, row, model, getattr(doc, key))
    return record(c, row)
