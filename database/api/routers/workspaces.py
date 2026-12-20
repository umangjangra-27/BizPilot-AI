from typing import Annotated
from uuid import UUID, uuid4

import sqlalchemy as sa
from fastapi import APIRouter, HTTPException, Request

from bizdb.access import _transaction
from bizdb.models.identity import Profile, Workspace, WorkspaceMember

from ..dependencies import Context, Key, Paging, User, access, engine, guard
from ..repository import create
from ..schemas import Invite, Member, Page, Space, SpaceIn

router = APIRouter(prefix="/workspaces", tags=["workspaces"])
Scoped = Annotated[Context, access(path=True)]
Manage = Annotated[Context, access("owner", path=True)]


@router.get("")
def list_spaces(request: Request, user: User, p: Paging) -> Page[Space]:
    with _transaction(engine(request), user, UUID(int=0)) as s:
        rows = (
            s.execute(
                sa.text("SELECT * FROM bizpilot.my_spaces() ORDER BY name,id LIMIT :lim OFFSET :off"),
                {"lim": p.limit + 1, "off": p.offset},
            )
            .mappings()
            .all()
        )
        return Page[Space](
            items=rows[: p.limit], limit=p.limit, offset=p.offset, has_more=len(rows) > p.limit
        )


@router.post("", status_code=201)
def add(request: Request, user: User, data: SpaceIn, key: Key = None) -> Space:
    wid = uuid4()
    with _transaction(engine(request), user, wid) as s:
        guard(request, s, key)
        if not s.get(Profile, user.id):
            raise HTTPException(409, "Create your profile first")
        s.add(Workspace(id=wid, name=data.name, owner_id=user.id))
        return Space(id=wid, name=data.name, role="owner")


@router.get("/{workspace_id}")
def detail(c: Scoped) -> Space:
    return Space(id=c.wid, name=c.s.get(Workspace, c.wid).name, role=c.role)


@router.patch("/{workspace_id}")
def rename(c: Manage, data: SpaceIn) -> Space:
    c.s.get(Workspace, c.wid).name = data.name
    return Space(id=c.wid, name=data.name, role="owner")


@router.post("/{workspace_id}/members", status_code=201)
def add_member(c: Manage, data: Invite) -> Member:
    return create(c, WorkspaceMember, **data.model_dump())
