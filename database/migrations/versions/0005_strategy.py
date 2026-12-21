"""Versioned plan documents and strategy boards."""

from pathlib import Path

import sqlalchemy as sa
from alembic import op

revision = "0005_strategy"
down_revision = "0004_intelligence"


def upgrade():
    op.execute(
        sa.schema.DDL("""
    ALTER TABLE bizpilot.business_plans
      ADD COLUMN intake JSONB DEFAULT '{}'::jsonb NOT NULL,
      ADD COLUMN revision INTEGER DEFAULT 0 NOT NULL,
      DROP CONSTRAINT ck_business_plans_status_allowed,
      ADD CONSTRAINT ck_business_plans_status_allowed CHECK (status IN ('draft','active','finalized','archived'));
    """)
    )
    op.execute(sa.schema.DDL(Path(__file__).with_suffix(".sql").read_text(encoding="utf8")))
    editor = "bizpilot.my_role(workspace_id) IN ('owner','admin','member')"
    for name in ("swot_entries", "canvas_entries", "plan_goals", "plan_milestones", "plan_versions"):
        table = "bizpilot." + name
        op.execute(
            sa.schema.DDL(f"""
          ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;
          REVOKE ALL ON {table} FROM PUBLIC;
          GRANT SELECT, INSERT ON {table} TO bizpilot_app;
          CREATE POLICY selected_workspace ON {table} AS RESTRICTIVE FOR ALL TO bizpilot_app
          USING (workspace_id=(SELECT (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'workspace')::uuid));
          CREATE POLICY read_access ON {table} FOR SELECT TO bizpilot_app USING (bizpilot.my_role(workspace_id) IS NOT NULL);
          CREATE POLICY add_access ON {table} FOR INSERT TO bizpilot_app WITH CHECK ({editor});
          CREATE TRIGGER protect_row BEFORE INSERT OR UPDATE ON {table}
          FOR EACH ROW EXECUTE FUNCTION bizpilot.guard_row();
          CREATE TRIGGER record_change AFTER INSERT OR UPDATE OR DELETE ON {table}
          FOR EACH ROW EXECUTE FUNCTION bizpilot.audit_change();
        """)
        )
        if name != "plan_versions":
            op.execute(
                sa.schema.DDL(f"""
              GRANT UPDATE, DELETE ON {table} TO bizpilot_app;
              CREATE POLICY edit_access ON {table} FOR UPDATE TO bizpilot_app USING ({editor}) WITH CHECK ({editor});
              CREATE POLICY remove_access ON {table} FOR DELETE TO bizpilot_app USING ({editor});
            """)
            )


def downgrade():
    raise RuntimeError("Forward-only revision")
