from datetime import date, datetime
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .base import Currency, Money, Name, Scoped, check, choices, ref


class FinancialAccount(Scoped):
    __tablename__ = "financial_accounts"
    name: Mapped[Name]
    currency: Mapped[Currency]
    archived_at: Mapped[datetime | None]
    transactions: Mapped[list["FinancialTransaction"]] = relationship(viewonly=True)


class FinancialTransaction(Scoped):
    __tablename__ = "financial_transactions"
    voided_at: Mapped[datetime | None]
    account_id: Mapped[UUID]
    amount: Mapped[Money]
    occurred_at: Mapped[datetime]
    description: Mapped[str | None]
    external_ref: Mapped[str | None]
    category: Mapped[Name] = mapped_column(server_default="Uncategorized")
    notes: Mapped[str | None]
    project_id: Mapped[UUID | None]
    origin: Mapped[str] = mapped_column(server_default="manual")
    import_key: Mapped[str | None]
    sales: Mapped[list["SalesRecord"]] = relationship(viewonly=True, order_by="SalesRecord.created_at")

    @property
    def product(self):
        return self.sales[0].product if self.sales else None

    __table_args__ = (
        ref("account_id", "financial_accounts"),
        check("amount", "amount<>0 AND amount<>'NaN'::numeric"),
        sa.Index(None, "workspace_id", "account_id", "occurred_at"),
        ref("project_id", "projects"),
        choices("origin", "manual", "import"),
        sa.Index(
            "uq_active_tx_ref",
            "workspace_id",
            "account_id",
            "external_ref",
            unique=True,
            postgresql_where=sa.text("voided_at IS NULL"),
        ),
        sa.UniqueConstraint("workspace_id", "account_id", "import_key"),
        sa.Index("ix_ledger_category", "workspace_id", "category", "occurred_at"),
    )


class Budget(Scoped):
    __tablename__ = "budgets"
    account_id: Mapped[UUID]
    category: Mapped[Name]
    amount: Mapped[Money]
    starts_on: Mapped[date]
    ends_on: Mapped[date]
    archived_at: Mapped[datetime | None]
    __table_args__ = (
        ref("account_id", "financial_accounts"),
        check("valid", "starts_on<=ends_on AND amount>=0 AND amount<>'NaN'::numeric"),
    )


class SalesRecord(Scoped):
    __tablename__ = "sales_records"
    transaction_id: Mapped[UUID | None]
    sold_at: Mapped[datetime]
    amount: Mapped[Money]
    currency: Mapped[Currency]
    product: Mapped[Name]
    __table_args__ = (
        ref("transaction_id", "financial_transactions"),
        check("amount", "amount>0 AND amount<>'NaN'::numeric"),
        sa.Index(None, "workspace_id", "sold_at"),
    )


class FinancialReport(Scoped):
    __tablename__ = "financial_reports"
    starts_on: Mapped[date]
    ends_on: Mapped[date]
    summary: Mapped[dict]
    __table_args__ = (check("period", "starts_on<=ends_on"),)


class ForecastRun(Scoped):
    __tablename__ = "forecast_runs"
    report_id: Mapped[UUID]
    horizon_months: Mapped[int]
    model: Mapped[Name]
    predictions: Mapped[dict]
    __table_args__ = (ref("report_id", "financial_reports"), check("horizon", "horizon_months>0"))


class RecurringTransaction(Scoped):
    __tablename__ = "recurring_transactions"
    account_id: Mapped[UUID]
    project_id: Mapped[UUID | None]
    category: Mapped[Name]
    description: Mapped[Name]
    amount: Mapped[Money]
    frequency: Mapped[str]
    next_on: Mapped[date]
    archived_at: Mapped[datetime | None]
    __table_args__ = (
        ref("account_id", "financial_accounts"),
        ref("project_id", "projects"),
        check("nonzero", "amount<>0 AND amount<>'NaN'::numeric"),
        choices("frequency", "weekly", "monthly", "yearly"),
    )


class ForecastAssumption(Scoped):
    __tablename__ = "forecast_assumptions"
    run_id: Mapped[UUID]
    metric: Mapped[str]
    adjustment_pct: Mapped[Money]
    buffer_pct: Mapped[Money]
    __table_args__ = (
        ref("run_id", "forecast_runs"),
        sa.UniqueConstraint("workspace_id", "run_id"),
        check("valid", "adjustment_pct BETWEEN -100 AND 200 AND buffer_pct BETWEEN 0 AND 100"),
    )


class SubscriptionRecord(Scoped):
    __tablename__ = "subscription_records"
    plan: Mapped[Name]
    provider_ref: Mapped[str]
    status: Mapped[str]
    expires_at: Mapped[datetime | None]
    __table_args__ = (
        sa.UniqueConstraint("provider_ref"),
        choices("status", "trial", "active", "past_due", "canceled", "expired"),
    )


class UsageLimit(Scoped):
    __tablename__ = "usage_limits"
    subscription_id: Mapped[UUID]
    metric: Mapped[Name]
    monthly_limit: Mapped[int]
    __table_args__ = (
        ref("subscription_id", "subscription_records"),
        sa.UniqueConstraint("workspace_id", "subscription_id", "metric"),
        check("monthly", "monthly_limit>=0"),
    )


class BillingEvent(Scoped):
    __tablename__ = "billing_events"
    subscription_id: Mapped[UUID]
    provider_event_id: Mapped[str]
    event_type: Mapped[Name]
    occurred_at: Mapped[datetime]
    __table_args__ = (
        ref("subscription_id", "subscription_records"),
        sa.UniqueConstraint("provider_event_id"),
    )
