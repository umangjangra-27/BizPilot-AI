"""Evidence, portfolio and immutable comparison records. Preserve legacy reports."""

from pathlib import Path

import sqlalchemy as sa
from alembic import op

revision = "0004_intelligence"
down_revision = "0003_api"


def upgrade():
    sql = Path(__file__).with_suffix(".sql").read_text(encoding="utf8")
    op.execute(sa.schema.DDL(sql))
    op.execute(
        sa.schema.DDL("""
    -- Only associate unambiguous legacy sessions. Preserve the original report verbatim.
    UPDATE bizpilot.research_queries q SET report_id = r.id
    FROM bizpilot.research_reports r
    WHERE r.workspace_id=q.workspace_id AND r.session_id=q.session_id
      AND NOT EXISTS (SELECT FROM bizpilot.research_reports b
                      WHERE b.session_id=r.session_id AND b.id<>r.id);
    REVOKE UPDATE ON bizpilot.competitor_snapshots FROM bizpilot_app;
    """)
    )
    editor = "bizpilot.my_role(workspace_id) IN ('owner','admin','member')"
    for name in ("competitor_products", "competitor_comparisons", "comparison_entries"):
        table = "bizpilot." + name
        op.execute(
            sa.schema.DDL(f"""
        ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;
        REVOKE ALL ON {table} FROM PUBLIC;
        GRANT SELECT, INSERT ON {table} TO bizpilot_app;
        CREATE POLICY selected_workspace ON {table} AS RESTRICTIVE FOR ALL TO bizpilot_app
        USING (workspace_id=(SELECT (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'workspace')::uuid));
        CREATE POLICY read_access ON {table} FOR SELECT TO bizpilot_app
        USING (bizpilot.my_role(workspace_id) IS NOT NULL);
        CREATE POLICY add_access ON {table} FOR INSERT TO bizpilot_app WITH CHECK ({editor});
        CREATE TRIGGER protect_row BEFORE INSERT OR UPDATE ON {table}
        FOR EACH ROW EXECUTE FUNCTION bizpilot.guard_row();
        CREATE TRIGGER record_change AFTER INSERT OR UPDATE OR DELETE ON {table}
        FOR EACH ROW EXECUTE FUNCTION bizpilot.audit_change();
        """)
        )
    op.execute(
        sa.schema.DDL(f"""
        GRANT DELETE ON bizpilot.competitor_products TO bizpilot_app;
        CREATE POLICY remove_access ON bizpilot.competitor_products FOR DELETE TO bizpilot_app
        USING ({editor});
    """)
    )


def downgrade():
    raise RuntimeError("Forward-only revision")
