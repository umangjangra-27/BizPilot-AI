from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, HTTPException, Response

from ..dependencies import Admin, Paging, Read
from ..repository import collection, create, get
from ..schemas import (
    AccountIn,
    AccountOut,
    Counts,
    EntryIn,
    EntryOut,
    EntryPatch,
    Overview,
    Page,
    Total,
    Trend,
)
from ..services.analytics import Account, Tx, active, counts, monthly, totals

router = APIRouter(prefix="/finance", tags=["finance"])
analytics = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("/accounts")
def accounts(c: Admin, p: Paging) -> Page[AccountOut]:
    return collection(c, Account, p, Account.archived_at.is_(None))


@router.post("/accounts", status_code=201)
def account(c: Admin, data: AccountIn) -> AccountOut:
    return create(c, Account, **data.model_dump())


@router.get("/transactions")
def transactions(c: Admin, p: Paging) -> Page[EntryOut]:
    return collection(c, Tx, p, active)


@router.post("/transactions", status_code=201)
def post_transaction(c: Admin, data: EntryIn) -> EntryOut:
    get(c, Account, data.account_id, Account.archived_at.is_(None))
    if data.amount == 0:
        raise HTTPException(422, "Amount cannot be zero")
    return create(c, Tx, **data.model_dump())


def void(c, id):
    row = get(c, Tx, id, active, lock=True)
    row.voided_at = datetime.now(UTC)
    c.s.flush()
    return row


@router.patch("/transactions/{id}")
def correct(id: UUID, c: Admin, data: EntryPatch) -> EntryOut:
    if data.amount == 0:
        raise HTTPException(422, "Amount cannot be zero")
    old = void(c, id)
    values = dict(amount=old.amount, description=old.description, occurred_at=old.occurred_at)
    values.update(data.model_dump(exclude_unset=True))
    return create(c, Tx, account_id=old.account_id, external_ref="correction:" + str(old.id), **values)


@router.delete("/transactions/{id}", status_code=204)
def cancel(id: UUID, c: Admin):
    void(c, id)
    return Response(status_code=204)


@router.get("/summary")
def summary(c: Admin) -> list[Total]:
    return totals(c)


@analytics.get("/overview")
def overview(c: Admin) -> Overview:
    return Overview(**counts(c).model_dump(), balances=totals(c))


@analytics.get("/projects")
def projects(c: Read) -> Counts:
    return counts(c)


@analytics.get("/revenue")
def revenue(c: Admin, p: Paging) -> Page[Trend]:
    return monthly(c, p, True)


@analytics.get("/expenses")
def expenses(c: Admin, p: Paging) -> Page[Trend]:
    return monthly(c, p, False)
