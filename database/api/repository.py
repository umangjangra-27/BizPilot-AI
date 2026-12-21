from fastapi import HTTPException
from sqlalchemy import select


def page(s, query, window):
    rows = s.scalars(query.offset(window.offset).limit(window.limit + 1)).all()
    return {
        "items": rows[: window.limit],
        "offset": window.offset,
        "limit": window.limit,
        "has_more": len(rows) > window.limit,
    }


def collection(c, model, window, *conditions):
    return page(
        c.s,
        select(model)
        .where(model.workspace_id == c.wid, *conditions)
        .order_by(model.created_at.desc(), model.id),
        window,
    )


def get(c, model, id, *conditions, lock=False):
    stmt = select(model).where(model.id == id, model.workspace_id == c.wid, *conditions)
    row = c.s.scalar(stmt.with_for_update() if lock else stmt)
    if row is None:
        raise HTTPException(404, "Record not found")
    return row


def create(c, entity, **values):
    row = entity(workspace_id=c.wid, **values)
    c.s.add(row)
    c.s.flush()
    return row


def change(c, row, patch):
    for k, v in patch.model_dump(exclude_unset=True).items():
        setattr(row, k, v)
    c.s.flush()
    return row
