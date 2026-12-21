"""Shared finance filters and response contracts."""

from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import Field, model_validator

from .schemas import CURRENCIES, EntryIn, Model, Money, Name, Record


class Filters(Model):
    start: date | None = None
    end: date | None = None
    account_id: UUID | None = None
    project_id: UUID | None = None
    category: Name | None = None
    currency: str | None = Field(None, pattern="^[A-Z]{3}$")
    origin: Literal["manual", "import"] | None = None
    q: Name | None = None
    direction: Literal["income", "expense"] | None = None

    @model_validator(mode="after")
    def dates(self):
        if self.currency and self.currency not in CURRENCIES:
            raise ValueError("Unsupported currency")
        if self.start and self.end and self.start > self.end:
            raise ValueError("Invalid reporting period")
        if any(d and not 1900 <= d.year <= 2200 for d in (self.start, self.end)):
            raise ValueError("Invalid date")
        return self


class LedgerQuery(Filters):
    limit: int = Field(default=25, ge=1, le=100)
    offset: int = Field(default=0, ge=0, le=100000)


class Period(Filters):
    currency: str = Field(pattern="^[A-Z]{3}$")
    start: date
    end: date

    @model_validator(mode="after")
    def bounded(self):
        if (self.end - self.start).days > 3660 or self.end > datetime.now(UTC).date():
            raise ValueError("Choose a historical range of up to ten years")
        return self


class BudgetIn(Model):
    account_id: UUID
    category: Name
    amount: Money = Field(gt=0)
    starts_on: date
    ends_on: date

    @model_validator(mode="after")
    def range_valid(self):
        if not 1900 <= self.starts_on.year or self.ends_on.year > 2200 or self.ends_on < self.starts_on:
            raise ValueError("Invalid budget dates")
        return self


class BudgetOut(Record, BudgetIn):
    amount: Money
    spent: Decimal
    remaining: Decimal
    usage: Decimal | None


class RuleIn(Model):
    account_id: UUID
    project_id: UUID | None = None
    description: Name
    category: Name
    amount: Money
    frequency: Literal["weekly", "monthly", "yearly"]
    next_on: date

    @model_validator(mode="after")
    def validate_rule(self):
        if not self.amount or not 1900 <= self.next_on.year <= 2200:
            raise ValueError("Invalid definition")
        return self


class RuleOut(Record, RuleIn):
    pass


class Balance(Model):
    account_id: UUID
    currency: str
    balance: Decimal
    entries: int


class Upload(Model):
    account_id: UUID
    csv_text: str = Field(min_length=1, max_length=500000)


class ImportIssue(Model):
    row: int
    message: str


class ValidRow(EntryIn):
    row: int


class Preview(Model):
    rows: list[ValidRow]
    errors: list[ImportIssue]
    imported: int = 0


class Metrics(Model):
    revenue: Decimal = Decimal(0)
    expenses: Decimal = Decimal(0)
    net: Decimal = Decimal(0)
    margin: Decimal | None = None
    sales: Decimal = Decimal(0)
    sale_count: int = 0
    entries: int = 0
    imported: int = 0


class Bucket(Metrics):
    label: str


class Spending(Model):
    category: str
    expenses: Decimal
    previous: Decimal
    change: Decimal


class Progress(Model):
    project_id: UUID
    title: str
    tasks: int
    completed: int
    percent: Decimal | None


class Analysis(Model):
    period: Period
    generated_at: datetime
    latest_entry: datetime | None
    previous_start: date
    previous_end: date
    current: Metrics
    previous: Metrics
    growth: dict[str, Decimal | None]
    monthly: list[Bucket]
    yearly: list[Bucket]
    spending: list[Spending]
    projects: list[Progress]
    budgets: list[BudgetOut]


class Report(Record):
    starts_on: date
    ends_on: date
    summary: dict


class Ask(Model):
    period: Period
    question: Name


class Insight(Model):
    source: str
    answer: str
    calculation: str
    data: Analysis


Metric = Literal["revenue", "expenses", "cash_flow", "sales", "budget"]


class Scenario(Model):
    period: Period
    metric: Metric
    horizon: int = Field(default=3, ge=1, le=12)
    adjustment: Money = Field(default=Decimal(0), ge=-100, le=200)
    buffer: Money = Field(default=Decimal(0), ge=0, le=100)

    @model_validator(mode="after")
    def buffer_only(self):
        if self.metric == "cash_flow" and self.adjustment > 100:
            raise ValueError("Cash flow adjustments cannot exceed 100%")
        if self.buffer and self.metric != "budget":
            raise ValueError("Buffer applies to budget planning only")
        return self


class Point(Model):
    month: str
    actual: Decimal | None = None
    projected: Decimal | None = None
    low: Decimal | None = None
    high: Decimal | None = None


class Projection(Model):
    scenario: Scenario
    model: str
    explanation: str
    history: list[Point]
    forecast: list[Point]
    run_id: UUID | None = None
