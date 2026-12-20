"""Core schema and access policies, frozen at revision 0001."""

from pathlib import Path

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0001_core"
down_revision = None


def upgrade():
    # Do not change grants on an unrelated or previously populated schema.
    op.execute(
        sa.text("""
        DO $$
        BEGIN
          IF EXISTS (SELECT FROM pg_class WHERE relnamespace='bizpilot'::regnamespace
              AND NOT (relname='alembic_version' OR relkind='i' AND oid IN
                 (SELECT indexrelid FROM pg_index WHERE indrelid='bizpilot.alembic_version'::regclass)))
            OR EXISTS (SELECT FROM pg_proc WHERE pronamespace='bizpilot'::regnamespace)
          THEN RAISE EXCEPTION 'Expected a fresh bizpilot schema. Inspect existing objects before migrating.';
          END IF;
        END $$;
    """)
    )
    op.create_table(
        "profiles",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("display_name", sa.String(length=200), nullable=False),
        sa.Column("avatar_url", sa.String(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint(
            "length(btrim(display_name)) > 0", name=op.f("ck_profiles_display_name_present")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_profiles")),
        schema="bizpilot",
    )
    op.create_table(
        "workspaces",
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("length(btrim(name)) > 0", name=op.f("ck_workspaces_name_present")),
        sa.ForeignKeyConstraint(
            ["owner_id"],
            ["bizpilot.profiles.id"],
            name=op.f("fk_workspaces_owner_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_workspaces")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_workspaces_owner_id"), "workspaces", ["owner_id"], unique=False, schema="bizpilot"
    )
    op.create_table(
        "activity_logs",
        sa.Column("actor_id", sa.Uuid(), nullable=True),
        sa.Column("action", sa.String(), nullable=False),
        sa.Column("entity_type", sa.String(), nullable=False),
        sa.Column("entity_id", sa.Uuid(), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["actor_id"],
            ["bizpilot.profiles.id"],
            name=op.f("fk_activity_logs_actor_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_activity_logs_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_activity_logs")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_activity_logs_actor_id"),
        "activity_logs",
        ["actor_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_activity_logs_workspace_id_created_at"),
        "activity_logs",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_activity_logs_workspace_id_entity_type_entity_id"),
        "activity_logs",
        ["workspace_id", "entity_type", "entity_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "business_profiles",
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("industry", sa.String(), nullable=True),
        sa.Column("description", sa.String(), nullable=True),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("length(btrim(name)) > 0", name=op.f("ck_business_profiles_name_present")),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_business_profiles_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_business_profiles")),
        sa.UniqueConstraint("workspace_id", "id", name=op.f("uq_business_profiles_workspace_id_id")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_business_profiles_workspace_id_created_at"),
        "business_profiles",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "conversations",
        sa.Column("profile_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("length(btrim(title)) > 0", name=op.f("ck_conversations_title_present")),
        sa.ForeignKeyConstraint(
            ["profile_id"],
            ["bizpilot.profiles.id"],
            name=op.f("fk_conversations_profile_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_conversations_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_conversations")),
        sa.UniqueConstraint("workspace_id", "id", name=op.f("uq_conversations_workspace_id_id")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_conversations_profile_id"),
        "conversations",
        ["profile_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_conversations_workspace_id_created_at"),
        "conversations",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_conversations_workspace_id_profile_id_created_at"),
        "conversations",
        ["workspace_id", "profile_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "documents",
        sa.Column("file_name", sa.String(length=200), nullable=False),
        sa.Column("media_type", sa.String(), nullable=False),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False),
        sa.Column("uploaded_by", sa.Uuid(), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("length(btrim(file_name)) > 0", name=op.f("ck_documents_file_name_present")),
        sa.CheckConstraint("size_bytes>0", name=op.f("ck_documents_file_size")),
        sa.ForeignKeyConstraint(
            ["uploaded_by"],
            ["bizpilot.profiles.id"],
            name=op.f("fk_documents_uploaded_by"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_documents_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_documents")),
        sa.UniqueConstraint("workspace_id", "id", name=op.f("uq_documents_workspace_id_id")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_documents_uploaded_by"), "documents", ["uploaded_by"], unique=False, schema="bizpilot"
    )
    op.create_index(
        op.f("ix_documents_workspace_id_created_at"),
        "documents",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "financial_accounts",
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False),
        sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint(
            "currency ~ '^[A-Z]{3}$'", name=op.f("ck_financial_accounts_currency_format")
        ),
        sa.CheckConstraint("length(btrim(name)) > 0", name=op.f("ck_financial_accounts_name_present")),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_financial_accounts_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_financial_accounts")),
        sa.UniqueConstraint("workspace_id", "id", name=op.f("uq_financial_accounts_workspace_id_id")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_financial_accounts_workspace_id_created_at"),
        "financial_accounts",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "financial_reports",
        sa.Column("starts_on", sa.Date(), nullable=False),
        sa.Column("ends_on", sa.Date(), nullable=False),
        sa.Column("summary", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("starts_on<=ends_on", name=op.f("ck_financial_reports_period")),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_financial_reports_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_financial_reports")),
        sa.UniqueConstraint("workspace_id", "id", name=op.f("uq_financial_reports_workspace_id_id")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_financial_reports_workspace_id_created_at"),
        "financial_reports",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "generated_reports",
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("body", sa.String(), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("length(btrim(body)) > 0", name=op.f("ck_generated_reports_body_present")),
        sa.CheckConstraint("length(btrim(title)) > 0", name=op.f("ck_generated_reports_title_present")),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_generated_reports_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_generated_reports")),
        sa.UniqueConstraint("workspace_id", "id", name=op.f("uq_generated_reports_workspace_id_id")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_generated_reports_workspace_id_created_at"),
        "generated_reports",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "invitations",
        sa.Column("email", sa.String(length=320), nullable=False),
        sa.Column("role", sa.String(), nullable=False),
        sa.Column("invited_by", sa.Uuid(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint(
            "email=lower(btrim(email)) AND position('@' in email)>1", name=op.f("ck_invitations_email")
        ),
        sa.CheckConstraint(
            "role IN ('admin', 'member', 'viewer')", name=op.f("ck_invitations_role_allowed")
        ),
        sa.CheckConstraint("expires_at > created_at", name=op.f("ck_invitations_expiry")),
        sa.ForeignKeyConstraint(
            ["invited_by"],
            ["bizpilot.profiles.id"],
            name=op.f("fk_invitations_invited_by"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_invitations_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_invitations")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_invitations_invited_by"),
        "invitations",
        ["invited_by"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_invitations_workspace_id_created_at"),
        "invitations",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        "open_invite",
        "invitations",
        ["workspace_id", "email"],
        unique=True,
        schema="bizpilot",
        postgresql_where=sa.text("closed_at IS NULL"),
    )
    op.create_table(
        "marketing_campaigns",
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("objective", sa.String(), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("ends_at>=starts_at", name=op.f("ck_marketing_campaigns_dates")),
        sa.CheckConstraint("length(btrim(name)) > 0", name=op.f("ck_marketing_campaigns_name_present")),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_marketing_campaigns_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_marketing_campaigns")),
        sa.UniqueConstraint("workspace_id", "id", name=op.f("uq_marketing_campaigns_workspace_id_id")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_marketing_campaigns_workspace_id_created_at"),
        "marketing_campaigns",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "projects",
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("length(btrim(title)) > 0", name=op.f("ck_projects_title_present")),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_projects_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_projects")),
        sa.UniqueConstraint("workspace_id", "id", name=op.f("uq_projects_workspace_id_id")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_projects_workspace_id_created_at"),
        "projects",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "subscription_records",
        sa.Column("plan", sa.String(length=200), nullable=False),
        sa.Column("provider_ref", sa.String(), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint(
            "status IN ('trial', 'active', 'past_due', 'canceled', 'expired')",
            name=op.f("ck_subscription_records_status_allowed"),
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_subscription_records_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_subscription_records")),
        sa.UniqueConstraint("provider_ref", name=op.f("uq_subscription_records_provider_ref")),
        sa.UniqueConstraint("workspace_id", "id", name=op.f("uq_subscription_records_workspace_id_id")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_subscription_records_workspace_id_created_at"),
        "subscription_records",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "workflows",
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("enabled", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("length(btrim(name)) > 0", name=op.f("ck_workflows_name_present")),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_workflows_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_workflows")),
        sa.UniqueConstraint("workspace_id", "id", name=op.f("uq_workflows_workspace_id_id")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_workflows_workspace_id_created_at"),
        "workflows",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "workspace_members",
        sa.Column("profile_id", sa.Uuid(), nullable=False),
        sa.Column("role", sa.String(), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint(
            "role IN ('owner', 'admin', 'member', 'viewer')",
            name=op.f("ck_workspace_members_role_allowed"),
        ),
        sa.ForeignKeyConstraint(
            ["profile_id"],
            ["bizpilot.profiles.id"],
            name=op.f("fk_workspace_members_profile_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_workspace_members_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_workspace_members")),
        sa.UniqueConstraint(
            "workspace_id", "profile_id", name=op.f("uq_workspace_members_workspace_id_profile_id")
        ),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_workspace_members_profile_id"),
        "workspace_members",
        ["profile_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_workspace_members_workspace_id_created_at"),
        "workspace_members",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        "one_workspace_owner",
        "workspace_members",
        ["workspace_id"],
        unique=True,
        schema="bizpilot",
        postgresql_where=sa.text("role = 'owner'"),
    )
    op.create_table(
        "billing_events",
        sa.Column("subscription_id", sa.Uuid(), nullable=False),
        sa.Column("provider_event_id", sa.String(), nullable=False),
        sa.Column("event_type", sa.String(length=200), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "subscription_id"],
            ["bizpilot.subscription_records.workspace_id", "bizpilot.subscription_records.id"],
            name=op.f("fk_billing_events_workspace_id_subscription_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_billing_events_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_billing_events")),
        sa.UniqueConstraint("provider_event_id", name=op.f("uq_billing_events_provider_event_id")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_billing_events_workspace_id_created_at"),
        "billing_events",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_billing_events_workspace_id_subscription_id"),
        "billing_events",
        ["workspace_id", "subscription_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "budgets",
        sa.Column("account_id", sa.Uuid(), nullable=False),
        sa.Column("category", sa.String(length=200), nullable=False),
        sa.Column("amount", sa.Numeric(precision=20, scale=4), nullable=False),
        sa.Column("starts_on", sa.Date(), nullable=False),
        sa.Column("ends_on", sa.Date(), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint(
            "starts_on<=ends_on AND amount>=0 AND amount<>'NaN'::numeric", name=op.f("ck_budgets_valid")
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "account_id"],
            ["bizpilot.financial_accounts.workspace_id", "bizpilot.financial_accounts.id"],
            name=op.f("fk_budgets_workspace_id_account_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_budgets_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_budgets")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_budgets_workspace_id_account_id"),
        "budgets",
        ["workspace_id", "account_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_budgets_workspace_id_created_at"),
        "budgets",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "business_models",
        sa.Column("business_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("canvas", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("length(btrim(title)) > 0", name=op.f("ck_business_models_title_present")),
        sa.ForeignKeyConstraint(
            ["workspace_id", "business_id"],
            ["bizpilot.business_profiles.workspace_id", "bizpilot.business_profiles.id"],
            name=op.f("fk_business_models_workspace_id_business_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_business_models_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_business_models")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_business_models_workspace_id_business_id"),
        "business_models",
        ["workspace_id", "business_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_business_models_workspace_id_created_at"),
        "business_models",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "business_plans",
        sa.Column("business_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint(
            "status IN ('draft', 'active', 'archived')", name=op.f("ck_business_plans_status_allowed")
        ),
        sa.CheckConstraint("length(btrim(title)) > 0", name=op.f("ck_business_plans_title_present")),
        sa.ForeignKeyConstraint(
            ["workspace_id", "business_id"],
            ["bizpilot.business_profiles.workspace_id", "bizpilot.business_profiles.id"],
            name=op.f("fk_business_plans_workspace_id_business_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_business_plans_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_business_plans")),
        sa.UniqueConstraint("workspace_id", "id", name=op.f("uq_business_plans_workspace_id_id")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_business_plans_workspace_id_business_id"),
        "business_plans",
        ["workspace_id", "business_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_business_plans_workspace_id_created_at"),
        "business_plans",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "competitor_profiles",
        sa.Column("business_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("website", sa.String(), nullable=True),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("length(btrim(name)) > 0", name=op.f("ck_competitor_profiles_name_present")),
        sa.ForeignKeyConstraint(
            ["workspace_id", "business_id"],
            ["bizpilot.business_profiles.workspace_id", "bizpilot.business_profiles.id"],
            name=op.f("fk_competitor_profiles_workspace_id_business_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_competitor_profiles_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_competitor_profiles")),
        sa.UniqueConstraint("workspace_id", "id", name=op.f("uq_competitor_profiles_workspace_id_id")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_competitor_profiles_workspace_id_business_id"),
        "competitor_profiles",
        ["workspace_id", "business_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_competitor_profiles_workspace_id_created_at"),
        "competitor_profiles",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "customer_personas",
        sa.Column("business_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("traits", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("length(btrim(name)) > 0", name=op.f("ck_customer_personas_name_present")),
        sa.ForeignKeyConstraint(
            ["workspace_id", "business_id"],
            ["bizpilot.business_profiles.workspace_id", "bizpilot.business_profiles.id"],
            name=op.f("fk_customer_personas_workspace_id_business_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_customer_personas_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_customer_personas")),
        sa.UniqueConstraint("workspace_id", "id", name=op.f("uq_customer_personas_workspace_id_id")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_customer_personas_workspace_id_business_id"),
        "customer_personas",
        ["workspace_id", "business_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_customer_personas_workspace_id_created_at"),
        "customer_personas",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "document_analysis_jobs",
        sa.Column("document_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("result", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint(
            "status IN ('pending', 'running', 'completed', 'failed')",
            name=op.f("ck_document_analysis_jobs_status_allowed"),
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "document_id"],
            ["bizpilot.documents.workspace_id", "bizpilot.documents.id"],
            name=op.f("fk_document_analysis_jobs_workspace_id_document_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_document_analysis_jobs_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_document_analysis_jobs")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_document_analysis_jobs_status_created_at"),
        "document_analysis_jobs",
        ["status", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_document_analysis_jobs_workspace_id_created_at"),
        "document_analysis_jobs",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_document_analysis_jobs_workspace_id_document_id"),
        "document_analysis_jobs",
        ["workspace_id", "document_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "document_chunks",
        sa.Column("document_id", sa.Uuid(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("body", sa.String(), nullable=False),
        sa.Column("embedding", postgresql.ARRAY(sa.REAL(), dimensions=1), nullable=True),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint(
            "array_ndims(embedding)=1 AND cardinality(embedding)=768 AND array_position(embedding,NULL) IS NULL AND NOT ('NaN'::real=ANY(embedding) OR 'Infinity'::real=ANY(embedding) OR '-Infinity'::real=ANY(embedding))",
            name=op.f("ck_document_chunks_embedding_dimensions"),
        ),
        sa.CheckConstraint("length(btrim(body)) > 0", name=op.f("ck_document_chunks_body_present")),
        sa.CheckConstraint("position >= 0", name=op.f("ck_document_chunks_position_positive")),
        sa.ForeignKeyConstraint(
            ["workspace_id", "document_id"],
            ["bizpilot.documents.workspace_id", "bizpilot.documents.id"],
            name=op.f("fk_document_chunks_workspace_id_document_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_document_chunks_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_document_chunks")),
        sa.UniqueConstraint(
            "workspace_id",
            "document_id",
            "position",
            name=op.f("uq_document_chunks_workspace_id_document_id_position"),
        ),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_document_chunks_workspace_id_created_at"),
        "document_chunks",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "financial_transactions",
        sa.Column("account_id", sa.Uuid(), nullable=False),
        sa.Column("amount", sa.Numeric(precision=20, scale=4), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("description", sa.String(), nullable=True),
        sa.Column("external_ref", sa.String(), nullable=True),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint(
            "amount<>0 AND amount<>'NaN'::numeric", name=op.f("ck_financial_transactions_amount")
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "account_id"],
            ["bizpilot.financial_accounts.workspace_id", "bizpilot.financial_accounts.id"],
            name=op.f("fk_financial_transactions_workspace_id_account_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_financial_transactions_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_financial_transactions")),
        sa.UniqueConstraint(
            "workspace_id",
            "account_id",
            "external_ref",
            name=op.f("uq_financial_transactions_workspace_id_account_id_external_ref"),
        ),
        sa.UniqueConstraint(
            "workspace_id", "id", name=op.f("uq_financial_transactions_workspace_id_id")
        ),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_financial_transactions_workspace_id_account_id_occurred_at"),
        "financial_transactions",
        ["workspace_id", "account_id", "occurred_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_financial_transactions_workspace_id_created_at"),
        "financial_transactions",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "forecast_runs",
        sa.Column("report_id", sa.Uuid(), nullable=False),
        sa.Column("horizon_months", sa.Integer(), nullable=False),
        sa.Column("model", sa.String(length=200), nullable=False),
        sa.Column("predictions", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("horizon_months>0", name=op.f("ck_forecast_runs_horizon")),
        sa.ForeignKeyConstraint(
            ["workspace_id", "report_id"],
            ["bizpilot.financial_reports.workspace_id", "bizpilot.financial_reports.id"],
            name=op.f("fk_forecast_runs_workspace_id_report_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_forecast_runs_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_forecast_runs")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_forecast_runs_workspace_id_created_at"),
        "forecast_runs",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_forecast_runs_workspace_id_report_id"),
        "forecast_runs",
        ["workspace_id", "report_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "messages",
        sa.Column("conversation_id", sa.Uuid(), nullable=False),
        sa.Column("role", sa.String(), nullable=False),
        sa.Column("body", sa.String(), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint(
            "role IN ('user', 'assistant', 'system', 'tool')", name=op.f("ck_messages_role_allowed")
        ),
        sa.CheckConstraint("length(btrim(body)) > 0", name=op.f("ck_messages_body_present")),
        sa.ForeignKeyConstraint(
            ["workspace_id", "conversation_id"],
            ["bizpilot.conversations.workspace_id", "bizpilot.conversations.id"],
            name=op.f("fk_messages_workspace_id_conversation_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_messages_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_messages")),
        sa.UniqueConstraint("workspace_id", "id", name=op.f("uq_messages_workspace_id_id")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_messages_workspace_id_conversation_id_created_at"),
        "messages",
        ["workspace_id", "conversation_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_messages_workspace_id_created_at"),
        "messages",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "report_exports",
        sa.Column("report_id", sa.Uuid(), nullable=False),
        sa.Column("format", sa.String(), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint(
            "format IN ('pdf', 'csv', 'xlsx', 'docx')", name=op.f("ck_report_exports_format_allowed")
        ),
        sa.CheckConstraint("size_bytes>0", name=op.f("ck_report_exports_size")),
        sa.ForeignKeyConstraint(
            ["workspace_id", "report_id"],
            ["bizpilot.generated_reports.workspace_id", "bizpilot.generated_reports.id"],
            name=op.f("fk_report_exports_workspace_id_report_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_report_exports_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_report_exports")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_report_exports_workspace_id_created_at"),
        "report_exports",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_report_exports_workspace_id_report_id"),
        "report_exports",
        ["workspace_id", "report_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "research_sessions",
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("business_id", sa.Uuid(), nullable=True),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("length(btrim(title)) > 0", name=op.f("ck_research_sessions_title_present")),
        sa.ForeignKeyConstraint(
            ["workspace_id", "business_id"],
            ["bizpilot.business_profiles.workspace_id", "bizpilot.business_profiles.id"],
            name=op.f("fk_research_sessions_workspace_id_business_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_research_sessions_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_research_sessions")),
        sa.UniqueConstraint("workspace_id", "id", name=op.f("uq_research_sessions_workspace_id_id")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_research_sessions_workspace_id_business_id"),
        "research_sessions",
        ["workspace_id", "business_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_research_sessions_workspace_id_created_at"),
        "research_sessions",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "swot_analyses",
        sa.Column("business_id", sa.Uuid(), nullable=False),
        sa.Column("strengths", sa.String(), nullable=False),
        sa.Column("weaknesses", sa.String(), nullable=False),
        sa.Column("opportunities", sa.String(), nullable=False),
        sa.Column("threats", sa.String(), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "business_id"],
            ["bizpilot.business_profiles.workspace_id", "bizpilot.business_profiles.id"],
            name=op.f("fk_swot_analyses_workspace_id_business_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_swot_analyses_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_swot_analyses")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_swot_analyses_workspace_id_business_id"),
        "swot_analyses",
        ["workspace_id", "business_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_swot_analyses_workspace_id_created_at"),
        "swot_analyses",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "tasks",
        sa.Column("project_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("assignee_id", sa.Uuid(), nullable=True),
        sa.Column("due_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("status", sa.String(), server_default="todo", nullable=False),
        sa.Column("priority", sa.Integer(), server_default="3", nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint(
            "status IN ('todo', 'in_progress', 'done', 'blocked')", name=op.f("ck_tasks_status_allowed")
        ),
        sa.CheckConstraint("length(btrim(title)) > 0", name=op.f("ck_tasks_title_present")),
        sa.CheckConstraint("priority BETWEEN 1 AND 5", name=op.f("ck_tasks_priority")),
        sa.ForeignKeyConstraint(
            ["workspace_id", "assignee_id"],
            ["bizpilot.workspace_members.workspace_id", "bizpilot.workspace_members.profile_id"],
            name=op.f("fk_tasks_workspace_id_assignee_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "project_id"],
            ["bizpilot.projects.workspace_id", "bizpilot.projects.id"],
            name=op.f("fk_tasks_workspace_id_project_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_tasks_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_tasks")),
        sa.UniqueConstraint("workspace_id", "id", name=op.f("uq_tasks_workspace_id_id")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_tasks_workspace_id_assignee_id"),
        "tasks",
        ["workspace_id", "assignee_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_tasks_workspace_id_created_at"),
        "tasks",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_tasks_workspace_id_project_id"),
        "tasks",
        ["workspace_id", "project_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_tasks_workspace_id_status_due_at"),
        "tasks",
        ["workspace_id", "status", "due_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "usage_limits",
        sa.Column("subscription_id", sa.Uuid(), nullable=False),
        sa.Column("metric", sa.String(length=200), nullable=False),
        sa.Column("monthly_limit", sa.Integer(), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("monthly_limit>=0", name=op.f("ck_usage_limits_monthly")),
        sa.ForeignKeyConstraint(
            ["workspace_id", "subscription_id"],
            ["bizpilot.subscription_records.workspace_id", "bizpilot.subscription_records.id"],
            name=op.f("fk_usage_limits_workspace_id_subscription_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_usage_limits_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_usage_limits")),
        sa.UniqueConstraint(
            "workspace_id",
            "subscription_id",
            "metric",
            name=op.f("uq_usage_limits_workspace_id_subscription_id_metric"),
        ),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_usage_limits_workspace_id_created_at"),
        "usage_limits",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "workflow_runs",
        sa.Column("workflow_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint(
            "status IN ('pending', 'running', 'completed', 'failed', 'canceled')",
            name=op.f("ck_workflow_runs_status_allowed"),
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "workflow_id"],
            ["bizpilot.workflows.workspace_id", "bizpilot.workflows.id"],
            name=op.f("fk_workflow_runs_workspace_id_workflow_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_workflow_runs_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_workflow_runs")),
        sa.UniqueConstraint(
            "workspace_id",
            "workflow_id",
            "id",
            name=op.f("uq_workflow_runs_workspace_id_workflow_id_id"),
        ),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_workflow_runs_workspace_id_created_at"),
        "workflow_runs",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "workflow_steps",
        sa.Column("workflow_id", sa.Uuid(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("action", sa.String(length=200), nullable=False),
        sa.Column("parameters", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("position >= 0", name=op.f("ck_workflow_steps_position_positive")),
        sa.ForeignKeyConstraint(
            ["workspace_id", "workflow_id"],
            ["bizpilot.workflows.workspace_id", "bizpilot.workflows.id"],
            name=op.f("fk_workflow_steps_workspace_id_workflow_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_workflow_steps_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_workflow_steps")),
        sa.UniqueConstraint(
            "workspace_id",
            "workflow_id",
            "id",
            name=op.f("uq_workflow_steps_workspace_id_workflow_id_id"),
        ),
        sa.UniqueConstraint(
            "workspace_id",
            "workflow_id",
            "position",
            name=op.f("uq_workflow_steps_workspace_id_workflow_id_position"),
        ),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_workflow_steps_workspace_id_created_at"),
        "workflow_steps",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "ai_feedback",
        sa.Column("message_id", sa.Uuid(), nullable=False),
        sa.Column("rating", sa.Integer(), nullable=False),
        sa.Column("comment", sa.String(), nullable=True),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("rating BETWEEN 1 AND 5", name=op.f("ck_ai_feedback_rating")),
        sa.ForeignKeyConstraint(
            ["workspace_id", "message_id"],
            ["bizpilot.messages.workspace_id", "bizpilot.messages.id"],
            name=op.f("fk_ai_feedback_workspace_id_message_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_ai_feedback_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_ai_feedback")),
        sa.UniqueConstraint(
            "workspace_id", "message_id", name=op.f("uq_ai_feedback_workspace_id_message_id")
        ),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_ai_feedback_workspace_id_created_at"),
        "ai_feedback",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "ai_usage_records",
        sa.Column("message_id", sa.Uuid(), nullable=True),
        sa.Column("model", sa.String(length=200), nullable=False),
        sa.Column("input_tokens", sa.Integer(), nullable=False),
        sa.Column("output_tokens", sa.Integer(), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint(
            "input_tokens>=0 AND output_tokens>=0", name=op.f("ck_ai_usage_records_tokens")
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "message_id"],
            ["bizpilot.messages.workspace_id", "bizpilot.messages.id"],
            name=op.f("fk_ai_usage_records_workspace_id_message_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_ai_usage_records_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_ai_usage_records")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_ai_usage_records_workspace_id_created_at"),
        "ai_usage_records",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_ai_usage_records_workspace_id_message_id"),
        "ai_usage_records",
        ["workspace_id", "message_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "business_plan_sections",
        sa.Column("plan_id", sa.Uuid(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("body", sa.String(), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint(
            "length(btrim(body)) > 0", name=op.f("ck_business_plan_sections_body_present")
        ),
        sa.CheckConstraint(
            "length(btrim(title)) > 0", name=op.f("ck_business_plan_sections_title_present")
        ),
        sa.CheckConstraint("position >= 0", name=op.f("ck_business_plan_sections_position_positive")),
        sa.ForeignKeyConstraint(
            ["workspace_id", "plan_id"],
            ["bizpilot.business_plans.workspace_id", "bizpilot.business_plans.id"],
            name=op.f("fk_business_plan_sections_workspace_id_plan_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_business_plan_sections_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_business_plan_sections")),
        sa.UniqueConstraint(
            "workspace_id",
            "plan_id",
            "position",
            name=op.f("uq_business_plan_sections_workspace_id_plan_id_position"),
        ),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_business_plan_sections_workspace_id_created_at"),
        "business_plan_sections",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "competitor_snapshots",
        sa.Column("competitor_id", sa.Uuid(), nullable=False),
        sa.Column("captured_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("findings", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "competitor_id"],
            ["bizpilot.competitor_profiles.workspace_id", "bizpilot.competitor_profiles.id"],
            name=op.f("fk_competitor_snapshots_workspace_id_competitor_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_competitor_snapshots_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_competitor_snapshots")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_competitor_snapshots_workspace_id_competitor_id_captured_at"),
        "competitor_snapshots",
        ["workspace_id", "competitor_id", "captured_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_competitor_snapshots_workspace_id_created_at"),
        "competitor_snapshots",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "marketing_content",
        sa.Column("campaign_id", sa.Uuid(), nullable=False),
        sa.Column("persona_id", sa.Uuid(), nullable=True),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("body", sa.String(), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("length(btrim(body)) > 0", name=op.f("ck_marketing_content_body_present")),
        sa.CheckConstraint("length(btrim(title)) > 0", name=op.f("ck_marketing_content_title_present")),
        sa.ForeignKeyConstraint(
            ["workspace_id", "campaign_id"],
            ["bizpilot.marketing_campaigns.workspace_id", "bizpilot.marketing_campaigns.id"],
            name=op.f("fk_marketing_content_workspace_id_campaign_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "persona_id"],
            ["bizpilot.customer_personas.workspace_id", "bizpilot.customer_personas.id"],
            name=op.f("fk_marketing_content_workspace_id_persona_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_marketing_content_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_marketing_content")),
        sa.UniqueConstraint("workspace_id", "id", name=op.f("uq_marketing_content_workspace_id_id")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_marketing_content_workspace_id_campaign_id"),
        "marketing_content",
        ["workspace_id", "campaign_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_marketing_content_workspace_id_created_at"),
        "marketing_content",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_marketing_content_workspace_id_persona_id"),
        "marketing_content",
        ["workspace_id", "persona_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "research_queries",
        sa.Column("session_id", sa.Uuid(), nullable=False),
        sa.Column("query", sa.String(), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "session_id"],
            ["bizpilot.research_sessions.workspace_id", "bizpilot.research_sessions.id"],
            name=op.f("fk_research_queries_workspace_id_session_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_research_queries_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_research_queries")),
        sa.UniqueConstraint("workspace_id", "id", name=op.f("uq_research_queries_workspace_id_id")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_research_queries_workspace_id_created_at"),
        "research_queries",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_research_queries_workspace_id_session_id"),
        "research_queries",
        ["workspace_id", "session_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "research_reports",
        sa.Column("session_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("body", sa.String(), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("length(btrim(body)) > 0", name=op.f("ck_research_reports_body_present")),
        sa.CheckConstraint("length(btrim(title)) > 0", name=op.f("ck_research_reports_title_present")),
        sa.ForeignKeyConstraint(
            ["workspace_id", "session_id"],
            ["bizpilot.research_sessions.workspace_id", "bizpilot.research_sessions.id"],
            name=op.f("fk_research_reports_workspace_id_session_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_research_reports_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_research_reports")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_research_reports_workspace_id_created_at"),
        "research_reports",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_research_reports_workspace_id_session_id"),
        "research_reports",
        ["workspace_id", "session_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "sales_records",
        sa.Column("transaction_id", sa.Uuid(), nullable=True),
        sa.Column("sold_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("amount", sa.Numeric(precision=20, scale=4), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False),
        sa.Column("product", sa.String(length=200), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("amount>0 AND amount<>'NaN'::numeric", name=op.f("ck_sales_records_amount")),
        sa.CheckConstraint("currency ~ '^[A-Z]{3}$'", name=op.f("ck_sales_records_currency_format")),
        sa.ForeignKeyConstraint(
            ["workspace_id", "transaction_id"],
            ["bizpilot.financial_transactions.workspace_id", "bizpilot.financial_transactions.id"],
            name=op.f("fk_sales_records_workspace_id_transaction_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_sales_records_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_sales_records")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_sales_records_workspace_id_created_at"),
        "sales_records",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_sales_records_workspace_id_sold_at"),
        "sales_records",
        ["workspace_id", "sold_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_sales_records_workspace_id_transaction_id"),
        "sales_records",
        ["workspace_id", "transaction_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "task_attachments",
        sa.Column("task_id", sa.Uuid(), nullable=False),
        sa.Column("document_id", sa.Uuid(), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "document_id"],
            ["bizpilot.documents.workspace_id", "bizpilot.documents.id"],
            name=op.f("fk_task_attachments_workspace_id_document_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "task_id"],
            ["bizpilot.tasks.workspace_id", "bizpilot.tasks.id"],
            name=op.f("fk_task_attachments_workspace_id_task_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_task_attachments_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_task_attachments")),
        sa.UniqueConstraint(
            "workspace_id",
            "task_id",
            "document_id",
            name=op.f("uq_task_attachments_workspace_id_task_id_document_id"),
        ),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_task_attachments_workspace_id_created_at"),
        "task_attachments",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_task_attachments_workspace_id_document_id"),
        "task_attachments",
        ["workspace_id", "document_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "task_comments",
        sa.Column("task_id", sa.Uuid(), nullable=False),
        sa.Column("author_id", sa.Uuid(), nullable=False),
        sa.Column("body", sa.String(), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("length(btrim(body)) > 0", name=op.f("ck_task_comments_body_present")),
        sa.ForeignKeyConstraint(
            ["author_id"],
            ["bizpilot.profiles.id"],
            name=op.f("fk_task_comments_author_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "task_id"],
            ["bizpilot.tasks.workspace_id", "bizpilot.tasks.id"],
            name=op.f("fk_task_comments_workspace_id_task_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_task_comments_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_task_comments")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_task_comments_author_id"),
        "task_comments",
        ["author_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_task_comments_workspace_id_created_at"),
        "task_comments",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_task_comments_workspace_id_task_id"),
        "task_comments",
        ["workspace_id", "task_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "workflow_execution_logs",
        sa.Column("workflow_id", sa.Uuid(), nullable=False),
        sa.Column("run_id", sa.Uuid(), nullable=False),
        sa.Column("step_id", sa.Uuid(), nullable=True),
        sa.Column("outcome", sa.String(), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "workflow_id", "run_id"],
            [
                "bizpilot.workflow_runs.workspace_id",
                "bizpilot.workflow_runs.workflow_id",
                "bizpilot.workflow_runs.id",
            ],
            name=op.f("fk_workflow_execution_logs_workspace_id_workflow_id_run_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "workflow_id", "step_id"],
            [
                "bizpilot.workflow_steps.workspace_id",
                "bizpilot.workflow_steps.workflow_id",
                "bizpilot.workflow_steps.id",
            ],
            name=op.f("fk_workflow_execution_logs_workspace_id_workflow_id_step_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_workflow_execution_logs_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_workflow_execution_logs")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_workflow_execution_logs_workspace_id_created_at"),
        "workflow_execution_logs",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_workflow_execution_logs_workspace_id_workflow_id_run_id"),
        "workflow_execution_logs",
        ["workspace_id", "workflow_id", "run_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_workflow_execution_logs_workspace_id_workflow_id_step_id"),
        "workflow_execution_logs",
        ["workspace_id", "workflow_id", "step_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "content_calendar",
        sa.Column("content_id", sa.Uuid(), nullable=False),
        sa.Column("channel", sa.String(length=200), nullable=False),
        sa.Column("scheduled_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "content_id"],
            ["bizpilot.marketing_content.workspace_id", "bizpilot.marketing_content.id"],
            name=op.f("fk_content_calendar_workspace_id_content_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_content_calendar_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_content_calendar")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_content_calendar_workspace_id_content_id"),
        "content_calendar",
        ["workspace_id", "content_id"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_content_calendar_workspace_id_created_at"),
        "content_calendar",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_content_calendar_workspace_id_scheduled_at"),
        "content_calendar",
        ["workspace_id", "scheduled_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_table(
        "research_sources",
        sa.Column("query_id", sa.Uuid(), nullable=False),
        sa.Column("url", sa.String(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("retrieved_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("url ~ '^https?://'", name=op.f("ck_research_sources_http")),
        sa.CheckConstraint("length(btrim(title)) > 0", name=op.f("ck_research_sources_title_present")),
        sa.ForeignKeyConstraint(
            ["workspace_id", "query_id"],
            ["bizpilot.research_queries.workspace_id", "bizpilot.research_queries.id"],
            name=op.f("fk_research_sources_workspace_id_query_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["bizpilot.workspaces.id"],
            name=op.f("fk_research_sources_workspace_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_research_sources")),
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_research_sources_workspace_id_created_at"),
        "research_sources",
        ["workspace_id", "created_at"],
        unique=False,
        schema="bizpilot",
    )
    op.create_index(
        op.f("ix_research_sources_workspace_id_query_id"),
        "research_sources",
        ["workspace_id", "query_id"],
        unique=False,
        schema="bizpilot",
    )
    # ### end Alembic commands ###
    sql = Path(__file__).with_name("0001_security.sql").read_text(encoding="utf-8")
    op.execute(sa.schema.DDL(sql))


def downgrade():
    raise RuntimeError(
        "Forward only. Restore a verified backup separately or ship a corrective revision."
    )
