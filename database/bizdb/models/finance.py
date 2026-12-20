from datetime import date, datetime
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, relationship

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
    __table_args__ = (
        ref("account_id", "financial_accounts"),
        check("amount", "amount<>0 AND amount<>'NaN'::numeric"),
        sa.Index(None, "workspace_id", "account_id", "occurred_at"),
        sa.UniqueConstraint("workspace_id", "account_id", "external_ref"),
    )


class Budget(Scoped):
    __tablename__ = "budgets"
    account_id: Mapped[UUID]
    category: Mapped[Name]
    amount: Mapped[Money]
    starts_on: Mapped[date]
    ends_on: Mapped[date]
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
