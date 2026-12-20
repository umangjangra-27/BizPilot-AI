from sqlalchemy import case, func, select

from bizdb.models.finance import FinancialAccount as Account
from bizdb.models.finance import FinancialTransaction as Tx
from bizdb.models.operations import Project, Task

from ..schemas import Counts, Total

active = Tx.voided_at.is_(None)


def totals(c):
    revenue = func.sum(case((Tx.amount > 0, Tx.amount), else_=0))
    expenses = func.sum(case((Tx.amount < 0, -Tx.amount), else_=0))
    q = (
        select(Account.currency, revenue, expenses)
        .join(Tx, Tx.account_id == Account.id)
        .where(Tx.workspace_id == c.wid, active)
        .group_by(Account.currency)
        .order_by(Account.currency)
    )
    return [Total(currency=k, revenue=r, expenses=e, net=r - e) for k, r, e in c.s.execute(q)]


def counts(c):
    projects = c.s.scalar(
        select(func.count())
        .select_from(Project)
        .where(Project.workspace_id == c.wid, Project.archived_at.is_(None))
    )
    tasks, completed = c.s.execute(
        select(func.count(Task.id), func.count(Task.id).filter(Task.status == "done"))
        .join(Project, Task.project_id == Project.id)
        .where(Task.workspace_id == c.wid, Project.archived_at.is_(None))
    ).one()
    return Counts(projects=projects, tasks=tasks, completed=completed)


def monthly(c, p, positive):
    month = func.to_char(func.timezone("UTC", Tx.occurred_at), "YYYY-MM")
    q = (
        select(month.label("month"), Account.currency, func.sum(func.abs(Tx.amount)).label("amount"))
        .join(Tx, Tx.account_id == Account.id)
        .where(Tx.workspace_id == c.wid, active, Tx.amount > 0 if positive else Tx.amount < 0)
        .group_by(month, Account.currency)
        .order_by(month.desc(), Account.currency)
    )
    rows = c.s.execute(q.limit(p.limit + 1).offset(p.offset)).mappings().all()
    return dict(items=rows[: p.limit], has_more=len(rows) > p.limit, offset=p.offset, limit=p.limit)
