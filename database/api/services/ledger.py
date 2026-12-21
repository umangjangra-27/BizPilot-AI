"""Workspace-scoped ledger writes. Corrections keep the original row voided."""

import calendar
import csv
import json
import re
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from hashlib import sha256
from io import StringIO

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import func, or_, select
from sqlalchemy.orm import selectinload

from bizdb.models.finance import SalesRecord
from bizdb.models.operations import Project

from ..financial import ImportIssue, Preview, ValidRow
from ..repository import get
from ..schemas import EntryIn, EntryOut
from .analytics import Account, Tx, active


def day(d):
    return datetime(d.year, d.month, d.day, tzinfo=UTC)


def shift(d, n):
    index = d.year * 12 + d.month - 1 + n
    y, m = divmod(index, 12)
    return date(y, m + 1, min(d.day, calendar.monthrange(y, m + 1)[1]))


def account(c, id, lock=False):
    return get(c, Account, id, Account.archived_at.is_(None), lock=lock)


def project(c, id):
    if id:
        get(c, Project, id, Project.archived_at.is_(None))


def where(c, f):
    result = [Tx.workspace_id == c.wid, Account.workspace_id == c.wid, active]
    for column, val in (
        (Tx.account_id, f.account_id),
        (Tx.category, f.category),
        (Tx.project_id, f.project_id),
        (Tx.origin, f.origin),
        (Account.currency, f.currency),
    ):
        if val is not None:
            result.append(column == val)
    if f.direction:
        result.append(Tx.amount > 0 if f.direction == "income" else Tx.amount < 0)
    if f.q:
        result.append(
            or_(
                *(
                    func.lower(col).contains(f.q.lower(), autoescape=True)
                    for col in (Tx.description, Tx.notes, Tx.external_ref, Tx.category)
                ),
                Tx.sales.any(func.lower(SalesRecord.product).contains(f.q.lower(), autoescape=True)),
            )
        )
    return result


def filtered(c, f):
    if f.account_id:
        account(c, f.account_id)
    project(c, f.project_id)
    stmt = (
        select(Tx)
        .join(Account, Tx.account_id == Account.id)
        .options(selectinload(Tx.sales))
        .where(*where(c, f))
    )
    if f.start:
        stmt = stmt.where(Tx.occurred_at >= day(f.start))
    if f.end:
        stmt = stmt.where(Tx.occurred_at < day(f.end + timedelta(days=1)))
    return stmt.order_by(Tx.occurred_at.desc(), Tx.id)


def validate(data):
    if not data.amount or data.occurred_at.year < 1900 or data.occurred_at > datetime.now(UTC):
        raise HTTPException(422, "Use a nonzero amount and a past or current date")
    if data.product and data.amount < 0:
        raise HTTPException(422, "Only income can be marked as a sale")
    if any(isinstance(v, str) and "\x00" in v for v in data.model_dump().values()):
        raise HTTPException(422, "Unexpected control character")


def write_entries(c, acc, rows, origin, importing=False):
    # The caller has validated the entire batch and locked the destination account.
    entries = [
        Tx(
            workspace_id=c.wid,
            **data.model_dump(include=set(EntryIn.model_fields) - {"product"}),
            origin=origin,
            import_key=identity(data) if importing else None,
        )
        for data in rows
    ]
    c.s.add_all(entries)
    c.s.flush()
    c.s.add_all(
        [
            SalesRecord(
                workspace_id=c.wid,
                transaction_id=tx.id,
                product=data.product,
                amount=tx.amount,
                sold_at=tx.occurred_at,
                currency=acc.currency,
            )
            for tx, data in zip(entries, rows)
            if data.product
        ]
    )
    c.s.flush()
    return entries


def post(c, data, origin="manual"):
    validate(data)
    acc = account(c, data.account_id, True)
    project(c, data.project_id)
    return EntryOut.model_validate(write_entries(c, acc, [data], origin)[0])


COLUMNS = [
    "date",
    "amount",
    "currency",
    "category",
    "description",
    "reference",
    "notes",
    "product",
    "project_id",
    "account_id",
    "origin",
]


def identity(row):
    values = [
        row.occurred_at.astimezone(UTC).date().isoformat(),
        str(row.amount.normalize()),
        row.category,
        row.description,
        row.external_ref,
        row.notes,
        row.product,
        str(row.project_id or ""),
    ]
    return sha256(json.dumps(values, ensure_ascii=False).encode()).hexdigest()


def parse(c, data, commit=False):
    acc = account(c, data.account_id, commit)
    result = Preview(rows=[], errors=[])

    def error(i, message):
        result.errors.append(ImportIssue(row=i, message=message))

    projects = set(
        c.s.scalars(
            select(Project.id).where(Project.workspace_id == c.wid, Project.archived_at.is_(None))
        )
    )
    rows = []
    try:
        reader = csv.DictReader(StringIO(data.csv_text.lstrip("\ufeff"), newline=""), strict=True)
        fields = reader.fieldnames or []
        if (
            not {"date", "amount", "currency", "category"} <= set(fields)
            or len(set(fields)) != len(fields)
            or set(fields) - set(COLUMNS)
        ):
            error(
                1,
                "Use the CSV template headers. Required fields are date, amount, currency and category.",
            )
            return result
        for row in reader:
            i = reader.line_num
            if len(rows) + len(result.errors) >= 500:
                error(i, "Maximum 500 rows per import")
                break
            if None in row or any(v is None for v in row.values()):
                error(i, "Wrong number of columns")
                continue
            values = {k: v.strip() or None for k, v in row.items()}
            if values.get("account_id") and values["account_id"] != str(acc.id):
                error(i, "Choose the matching account or remove the account_id column")
                continue
            if values["currency"] != acc.currency:
                error(i, "Currency does not match the account")
                continue
            if not re.fullmatch(r"[+-]?\d{1,16}(?:\.\d{1,4})?", values["amount"] or ""):
                error(i, "Use a decimal amount with up to four decimal places")
                continue
            try:
                if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", values["date"] or ""):
                    raise ValueError()
                row = ValidRow(
                    row=i,
                    account_id=acc.id,
                    amount=Decimal(values["amount"]),
                    category=values["category"],
                    occurred_at=day(date.fromisoformat(values["date"])),
                    description=values.get("description"),
                    notes=values.get("notes"),
                    product=values.get("product"),
                    project_id=values.get("project_id"),
                    external_ref=values.get("reference"),
                )
                validate(row)
                if row.project_id and row.project_id not in projects:
                    error(i, "Project unavailable")
                    continue
                rows.append(row)
            except HTTPException as e:
                error(i, e.detail)
            except (ValueError, ValidationError):
                error(i, "Invalid date, category, project or field length")
    except csv.Error:
        error(reader.line_num, "Malformed CSV")
    if not rows and not result.errors:
        error(1, "No transactions to import")
    if not rows:
        return result
    keys = {identity(r) for r in rows}
    refs = {r.external_ref for r in rows if r.external_ref}
    old = c.s.scalars(
        select(Tx)
        .options(selectinload(Tx.sales))
        .where(
            Tx.workspace_id == c.wid,
            Tx.account_id == acc.id,
            or_(
                Tx.import_key.in_(keys),
                Tx.external_ref.in_(refs),
                (
                    Tx.amount.in_({r.amount for r in rows})
                    & func.date(func.timezone("UTC", Tx.occurred_at)).in_(
                        {r.occurred_at.date() for r in rows}
                    )
                ),
            ),
        )
    )
    seen = set()
    used = set()
    for r in old:
        if r.import_key:
            seen.add(r.import_key)
        if r.voided_at is None:
            seen.add(identity(r))
            if r.external_ref:
                used.add(r.external_ref)
    for row in rows:
        key = identity(row)
        if key in seen or row.external_ref in used:
            error(row.row, "Duplicate transaction or reference")
            continue
        seen.add(key)
        if row.external_ref:
            used.add(row.external_ref)
        result.rows.append(row)
    if commit and not result.errors:
        write_entries(c, acc, result.rows, "import", importing=True)
        result.imported = len(result.rows)
    return result


def export_csv(c, f):
    rows = c.s.scalars(filtered(c, f).limit(10001)).all()
    if len(rows) > 10000:
        raise HTTPException(422, "Narrow your export to 10,000 records or fewer")
    currencies = dict(
        c.s.execute(select(Account.id, Account.currency).where(Account.workspace_id == c.wid)).all()
    )
    out = StringIO(newline="")
    writer = csv.writer(out)
    writer.writerow(COLUMNS)

    def safe(v):
        if not v:
            return ""
        return "'" + v if v.lstrip().startswith(("=", "+", "-", "@")) else v

    for r in rows:
        writer.writerow(
            [
                r.occurred_at.astimezone(UTC).date().isoformat(),
                str(r.amount),
                currencies[r.account_id],
                safe(r.category),
                safe(r.description),
                safe(r.external_ref),
                safe(r.notes),
                safe(r.product),
                r.project_id,
                r.account_id,
                r.origin,
            ]
        )
    return out.getvalue()
