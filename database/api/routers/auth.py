from uuid import UUID

import sqlalchemy as sa
from fastapi import APIRouter, Request, Response
from sqlalchemy.dialects.postgresql import insert

from bizdb.access import _transaction
from bizdb.models.identity import Profile

from ..dependencies import User, engine
from ..schemas import Me, ProfileIn
from ..services.integrations import supabase

router = APIRouter(prefix="/auth", tags=["auth", "users"])


@router.get("/me")
def me(request: Request, user: User) -> Me:
    with _transaction(engine(request), user, UUID(int=0)) as s:
        return Me(
            id=user.id,
            display_name=s.scalar(sa.select(Profile.display_name).where(Profile.id == user.id)),
        )


@router.post("/profile")
def profile(request: Request, user: User, data: ProfileIn) -> Me:
    with _transaction(engine(request), user, UUID(int=0)) as s:
        s.execute(
            insert(Profile)
            .values(id=user.id, display_name=data.display_name)
            .on_conflict_do_update(index_elements=["id"], set_={"display_name": data.display_name})
        )
        return Me(id=user.id, display_name=data.display_name)


@router.post("/logout", status_code=204)
def logout(request: Request, user: User):
    supabase(request, "POST", "/auth/v1/logout?scope=local")
    return Response(status_code=204)
