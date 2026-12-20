"""Scoped workspace directory, request guards, retention and private object lifecycle."""

import sqlalchemy as sa
from alembic import op

revision = "0003_api"
down_revision = "0002_vector"


def upgrade():
    op.execute(
        sa.schema.DDL("""
ALTER TABLE bizpilot.conversations ADD COLUMN archived_at timestamptz;
ALTER TABLE bizpilot.documents ADD COLUMN archived_at timestamptz,
  ADD COLUMN upload_status text NOT NULL DEFAULT 'ready',
  ADD CONSTRAINT ck_documents_upload_status_allowed CHECK(upload_status IN ('pending','ready','failed'));
ALTER TABLE bizpilot.financial_transactions ADD COLUMN voided_at timestamptz;
GRANT UPDATE (voided_at) ON bizpilot.financial_transactions TO bizpilot_app;
CREATE POLICY void_entry ON bizpilot.financial_transactions FOR UPDATE TO bizpilot_app
 USING (voided_at IS NULL AND bizpilot.my_role(workspace_id) IN ('owner','admin'))
 WITH CHECK (voided_at IS NOT NULL AND bizpilot.my_role(workspace_id) IN ('owner','admin'));
GRANT UPDATE (archived_at,upload_status) ON bizpilot.documents TO bizpilot_app;
CREATE POLICY document_state ON bizpilot.documents FOR UPDATE TO bizpilot_app
 USING (archived_at IS NULL AND bizpilot.my_role(workspace_id) IN ('owner','admin','member')
    AND (uploaded_by=bizpilot.actor() OR bizpilot.my_role(workspace_id) IN ('owner','admin')))
 WITH CHECK (bizpilot.my_role(workspace_id) IN ('owner','admin','member')
    AND (uploaded_by=bizpilot.actor() OR bizpilot.my_role(workspace_id) IN ('owner','admin')));
CREATE FUNCTION bizpilot.my_spaces() RETURNS TABLE(id uuid,name varchar,role text)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT w.id,w.name,m.role FROM bizpilot.workspaces w JOIN bizpilot.workspace_members m
 ON w.id=m.workspace_id WHERE m.profile_id=(SELECT bizpilot.actor()) AND w.archived_at IS NULL
$$;
REVOKE ALL ON FUNCTION bizpilot.my_spaces() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bizpilot.my_spaces() TO bizpilot_app;

-- Operational counters and nonces are separate from the domain tables.
CREATE SCHEMA bizpilot_internal;
REVOKE ALL ON SCHEMA bizpilot_internal FROM PUBLIC;
CREATE TABLE bizpilot_internal.requests(
 actor uuid NOT NULL, nonce text NOT NULL, expires_at timestamptz NOT NULL,
 hits integer NOT NULL DEFAULT 1, PRIMARY KEY(actor,nonce));
ALTER TABLE bizpilot_internal.requests ENABLE ROW LEVEL SECURITY;
CREATE INDEX ix_nonce_expiry ON bizpilot_internal.requests(expires_at);
CREATE FUNCTION bizpilot.reserve(n text, ttl integer) RETURNS integer
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
 DECLARE result integer;
 BEGIN
 IF length(n)>220 OR ttl NOT BETWEEN 1 AND 86400 THEN RAISE EXCEPTION 'Invalid request'; END IF;
 INSERT INTO bizpilot_internal.requests AS r(actor,nonce,expires_at)
 VALUES (bizpilot.actor(),n,now()+make_interval(secs=>ttl))
 ON CONFLICT(actor,nonce) DO UPDATE SET
 hits=CASE WHEN r.expires_at<=now() THEN 1 ELSE r.hits+1 END,
 expires_at=CASE WHEN r.expires_at<=now() THEN EXCLUDED.expires_at ELSE r.expires_at END
 RETURNING hits INTO result;
 RETURN result;
 END $$;
REVOKE ALL ON FUNCTION bizpilot.reserve(text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bizpilot.reserve(text,integer) TO bizpilot_app;
DO $$
BEGIN
 IF to_regprocedure('bizpilot.can_store(text,boolean)') IS NOT NULL THEN
   CREATE OR REPLACE FUNCTION bizpilot.can_store(object_name text,writing boolean) RETURNS boolean
   LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
     SELECT EXISTS (
       SELECT FROM bizpilot.documents d JOIN bizpilot.workspace_members m ON m.workspace_id=d.workspace_id
       WHERE m.profile_id=(SELECT auth.uid()) AND d.archived_at IS NULL
       AND d.id::text=split_part(object_name,'/',2)
       AND object_name=d.workspace_id::text||'/'||d.id::text
       AND ((NOT writing AND d.upload_status='ready') OR
         (writing AND d.upload_status IN ('pending','ready') AND m.role<>'viewer' AND d.uploaded_by=m.profile_id))
     )
   $fn$;
 END IF;
END $$;
""")
    )


def downgrade():
    raise RuntimeError("Forward-only revision")
