from datetime import UTC, datetime, timedelta
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, Response
from sqlalchemy import func, select

from bizdb.models.finance import Budget, FinancialReport, RecurringTransaction

from ..dependencies import Admin, Paging, Read, Throttle
from ..financial import (
    Analysis,
    Ask,
    Balance,
    BudgetIn,
    BudgetOut,
    Filters,
    Insight,
    LedgerQuery,
    Period,
    Preview,
    Report,
    RuleIn,
    RuleOut,
    Upload,
)
from ..repository import change, collection, create, get, page
from ..schemas import (
    CURRENCIES,
    AccountIn,
    AccountOut,
    Counts,
    EntryIn,
    EntryOut,
    EntryPatch,
    Overview,
    Page,
    SpaceIn,
    Total,
    Trend,
)
from ..services import ledger, performance
from ..services.analytics import Account, Tx, active, counts, monthly, totals

router = APIRouter(prefix="/finance", tags=["finance"])
analytics = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("/accounts")
def accounts(c: Admin, p: Paging) -> Page[AccountOut]:
    return collection(c, Account, p, Account.archived_at.is_(None))


@router.post("/accounts", status_code=201)
def account(c: Admin, data: AccountIn) -> AccountOut:
    if data.currency not in CURRENCIES:
        raise HTTPException(422, "Unsupported account currency")
    return create(c, Account, **data.model_dump())


@router.get("/transactions")
def transactions(c: Admin, filters: Annotated[LedgerQuery, Query()]) -> Page[EntryOut]:
    return page(c.s, ledger.filtered(c, filters), filters)


@router.post("/transactions", status_code=201)
def post_transaction(c: Admin, data: EntryIn) -> EntryOut:
    return ledger.post(c, data)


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
    values = EntryIn.model_validate(old).model_dump()
    values.update(data.model_dump(exclude_unset=True))
    return ledger.post(c, EntryIn(**values), old.origin)


@router.delete("/transactions/{id}", status_code=204)
def cancel(id: UUID, c: Admin):
    void(c, id)
    return Response(status_code=204)


@router.get("/currencies")
def currencies(c: Admin) -> list[str]:
    return CURRENCIES


@router.patch("/accounts/{id}")
def rename(id: UUID, data: SpaceIn, c: Admin) -> AccountOut:
    return change(c, ledger.account(c, id, True), data)


@router.get("/balances")
def balances(c: Admin) -> list[Balance]:
    q = (
        select(Account.id, Account.currency, func.coalesce(func.sum(Tx.amount), 0), func.count(Tx.id))
        .outerjoin(Tx, (Account.id == Tx.account_id) & (Tx.workspace_id == c.wid) & active)
        .where(Account.workspace_id == c.wid, Account.archived_at.is_(None))
        .group_by(Account.id, Account.currency)
    )
    return [
        Balance(account_id=id, currency=unit, balance=value, entries=n)
        for id, unit, value, n in c.s.execute(q)
    ]


@router.get("/categories")
def categories(c: Admin) -> list[str]:
    return sorted(
        set(c.s.scalars(select(Tx.category).where(Tx.workspace_id == c.wid, active).distinct()))
        | set(
            c.s.scalars(
                select(Budget.category)
                .where(Budget.workspace_id == c.wid, Budget.archived_at.is_(None))
                .distinct()
            )
        )
    )


@router.post("/import/preview")
def preview(c: Admin, data: Upload) -> Preview:
    return ledger.parse(c, data)


@router.post("/import")
def upload(c: Admin, data: Upload) -> Preview:
    return ledger.parse(c, data, True)


@router.get("/export", response_class=Response)
def csv_export(c: Admin, filters: Annotated[Filters, Query()]):
    return Response(
        ledger.export_csv(c, filters),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="transactions.csv"'},
    )


@router.get("/budgets")
def budgets(c: Admin) -> list[BudgetOut]:
    return performance.budgets(c)


def set_budget(c, data, id=None):
    ledger.account(c, data.account_id, True)
    dup = select(Budget.id).where(
        Budget.workspace_id == c.wid,
        Budget.account_id == data.account_id,
        Budget.category == data.category,
        Budget.archived_at.is_(None),
        Budget.starts_on <= data.ends_on,
        Budget.ends_on >= data.starts_on,
    )
    if id:
        dup = dup.where(Budget.id != id)
    if c.s.scalar(dup.limit(1)):
        raise HTTPException(409, "Overlapping budget for this account and category")
    if id:
        row = change(c, get(c, Budget, id, Budget.archived_at.is_(None), lock=True), data)
    else:
        row = create(c, Budget, **data.model_dump())
    return next(b for b in performance.budgets(c) if b.id == row.id)


@router.post("/budgets", status_code=201)
def add_budget(c: Admin, data: BudgetIn) -> BudgetOut:
    return set_budget(c, data)


@router.patch("/budgets/{id}")
def edit_budget(id: UUID, c: Admin, data: BudgetIn) -> BudgetOut:
    return set_budget(c, data, id)


@router.delete("/budgets/{id}", status_code=204)
def archive_budget(id: UUID, c: Admin):
    get(c, Budget, id, Budget.archived_at.is_(None), lock=True).archived_at = datetime.now(UTC)
    return Response(status_code=204)


def check_rule(c, data):
    ledger.account(c, data.account_id)
    ledger.project(c, data.project_id)


def rule(c, id):
    return get(c, RecurringTransaction, id, RecurringTransaction.archived_at.is_(None), lock=True)


@router.get("/recurring")
def rules(c: Admin, p: Paging) -> Page[RuleOut]:
    return collection(c, RecurringTransaction, p, RecurringTransaction.archived_at.is_(None))


@router.post("/recurring", status_code=201)
def add_rule(c: Admin, data: RuleIn) -> RuleOut:
    check_rule(c, data)
    return create(c, RecurringTransaction, **data.model_dump())


@router.patch("/recurring/{id}")
def edit_rule(id: UUID, c: Admin, data: RuleIn) -> RuleOut:
    check_rule(c, data)
    return change(c, rule(c, id), data)


@router.delete("/recurring/{id}", status_code=204)
def remove_rule(id: UUID, c: Admin):
    rule(c, id).archived_at = datetime.now(UTC)
    return Response(status_code=204)


@router.post("/recurring/{id}/post", status_code=201)
def post_due(id: UUID, c: Admin, data: RuleIn) -> EntryOut:
    item = rule(c, id)
    if RuleIn.model_validate(item) != data:
        raise HTTPException(409, "Definition changed. Refresh before posting.")
    if item.next_on > datetime.now(UTC).date():
        raise HTTPException(422, "This entry is not due yet")
    entry = EntryIn(
        **data.model_dump(exclude={"frequency", "next_on"}),
        occurred_at=ledger.day(item.next_on),
        external_ref=f"recurring:{id}:{item.next_on}",
    )
    item.next_on = (
        item.next_on + timedelta(days=7)
        if item.frequency == "weekly"
        else ledger.shift(item.next_on, 1 if item.frequency == "monthly" else 12)
    )
    return ledger.post(c, entry)


@analytics.post("/dashboard")
def dashboard(c: Admin, data: Period) -> Analysis:
    return performance.analyse(c, data)


@router.post("/insights", dependencies=[Throttle])
def insight(c: Admin, data: Ask) -> Insight:
    return performance.explain(c, data)


@router.post("/reports", status_code=201)
def save_report(c: Admin, data: Period) -> Report:
    result = performance.analyse(c, data)
    return create(
        c,
        FinancialReport,
        starts_on=data.start,
        ends_on=data.end,
        summary=result.model_dump(mode="json"),
    )


@router.get("/reports")
def reports(c: Admin, p: Paging) -> Page[Report]:
    return collection(c, FinancialReport, p)


@router.get("/reports/{id}")
def report(id: UUID, c: Admin) -> Report:
    return get(c, FinancialReport, id)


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
