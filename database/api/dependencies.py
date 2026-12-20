from dataclasses import dataclass
from typing import Annotated
from uuid import UUID

import httpx
import sqlalchemy as sa
from fastapi import Depends, Header, HTTPException, Query, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from bizdb.access import Principal, _transaction, verify_user, workspace_session
from bizdb.models.identity import Workspace

bearer = HTTPBearer(auto_error=False)


def current_user(
    request: Request, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]
) -> Principal:
    unauthorized = HTTPException(
        401, "A valid Supabase session is required", headers={"WWW-Authenticate": "Bearer"}
    )
    if not credentials or len(credentials.credentials) > 8192:
        raise unauthorized
    try:
        request.state.token = credentials.credentials
        return verify_user(credentials.credentials, transport=request.app.state.transport)
    except PermissionError:
        raise unauthorized from None
    except (ValueError, KeyError, httpx.HTTPError, TypeError):
        raise HTTPException(503, "Authentication service unavailable") from None


User = Annotated[Principal, Depends(current_user)]


def engine(request: Request):
    if request.app.state.engine is None:
        raise HTTPException(503, "Database unavailable")
    return request.app.state.engine


@dataclass
class Window:
    limit: int = Query(25, ge=1, le=100)
    offset: int = Query(0, ge=0, le=100000)


Paging = Annotated[Window, Depends()]


@dataclass
class Context:
    s: Session
    wid: UUID
    user: Principal
    role: str


def guard(request, s, key):
    if key and request.method in ("POST", "PATCH", "DELETE"):
        hits = s.scalar(sa.text("SELECT bizpilot.reserve(:n,86400)"), {"n": "once:" + str(key)})
        if hits != 1:
            raise HTTPException(409, "Request already processed")


Key = Annotated[UUID | None, Header(alias="Idempotency-Key")]


def access(minimum="viewer", path=False):
    def selected(workspace_id: Annotated[UUID, Header(alias="X-Workspace-ID")]):
        return workspace_id

    def route_workspace(workspace_id: UUID):
        return workspace_id

    def resolve(
        request: Request,
        user: User,
        wid: Annotated[UUID, Depends(route_workspace if path else selected)],
        key: Key = None,
    ):
        with workspace_session(engine(request), user, wid, minimum) as s:
            if s.get(Workspace, wid).archived_at is not None:
                raise HTTPException(404, "Workspace unavailable")
            guard(request, s, key)
            role = s.scalar(sa.text("SELECT bizpilot.my_role(:w)"), {"w": wid})
            yield Context(s, wid, user, role)

    return Depends(resolve, scope="function")


Read = Annotated[Context, access()]
Write = Annotated[Context, access("member")]
Admin = Annotated[Context, access("admin")]
Owner = Annotated[Context, access("owner")]


def limited(request: Request, user: User):
    cache = request.app.state.redis
    if cache is not None:
        key = "bizpilot:rate:" + str(user.id)
        hits = cache.eval(
            "local n=redis.call('incr',KEYS[1]);if n==1 then redis.call('expire',KEYS[1],60) end;return n",
            1,
            key,
        )
    else:
        with _transaction(engine(request), user, UUID(int=0)) as s:
            hits = s.scalar(sa.text("SELECT bizpilot.reserve('rate',60)"))
    if hits > 12:
        raise HTTPException(429, "Try again in a minute", headers={"Retry-After": "60"})


Throttle = Depends(limited)
