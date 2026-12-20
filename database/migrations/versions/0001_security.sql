-- Private schema. The application role has no login and is never the table owner.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='bizpilot_app') THEN
    CREATE ROLE bizpilot_app NOLOGIN;
  ELSIF EXISTS (SELECT FROM pg_roles WHERE rolname='bizpilot_app'
      AND (rolsuper OR rolbypassrls OR rolcanlogin OR rolcreaterole OR rolcreatedb OR rolreplication))
      OR EXISTS (SELECT FROM pg_auth_members WHERE member='bizpilot_app'::regrole) THEN
    RAISE EXCEPTION 'Unsafe existing bizpilot_app role';
  END IF;
  IF current_user='bizpilot_app' THEN RAISE EXCEPTION 'Use a separate migration role'; END IF;
  IF to_regclass('auth.users') IS NOT NULL THEN
    ALTER TABLE bizpilot.profiles ADD CONSTRAINT fk_profiles_supabase_user
      FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE RESTRICT;
  END IF;
END $$;

REVOKE ALL ON SCHEMA bizpilot FROM PUBLIC, bizpilot_app;
REVOKE ALL ON ALL TABLES IN SCHEMA bizpilot FROM PUBLIC, bizpilot_app;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname=r) THEN
      EXECUTE 'REVOKE ALL ON SCHEMA bizpilot FROM '||quote_ident(r);
      EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA bizpilot FROM '||quote_ident(r);
    END IF;
  END LOOP;
END $$;
GRANT USAGE ON SCHEMA bizpilot TO bizpilot_app;
ALTER TABLE bizpilot.alembic_version ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION bizpilot.actor() RETURNS uuid
LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid
$$;

-- Only the caller's role is returned. Owner execution breaks the recursive member policy.
CREATE FUNCTION bizpilot.my_role(wid uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT role FROM bizpilot.workspace_members
  WHERE workspace_id=wid AND profile_id=(SELECT bizpilot.actor())
$$;

CREATE FUNCTION bizpilot.seed_owner() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  INSERT INTO bizpilot.workspace_members(workspace_id,profile_id,role)
    VALUES (NEW.id,NEW.owner_id,'owner');
  RETURN NEW;
END $$;
CREATE TRIGGER add_owner AFTER INSERT ON bizpilot.workspaces
  FOR EACH ROW EXECUTE FUNCTION bizpilot.seed_owner();

CREATE FUNCTION bizpilot.guard_row() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    IF OLD.role='owner' THEN RAISE EXCEPTION 'Owner membership is permanent'; END IF;
    RETURN OLD;
  END IF;
  IF TG_OP='INSERT' THEN
    NEW.created_at=transaction_timestamp();
    IF TG_TABLE_NAME='workspace_members' THEN
      IF NEW.role='owner' AND NOT EXISTS (SELECT FROM bizpilot.workspaces WHERE id=NEW.workspace_id AND owner_id=NEW.profile_id)
      THEN RAISE EXCEPTION 'Owner mismatch'; END IF;
    END IF;
  ELSE
    IF NEW.id<>OLD.id OR NEW.created_at<>OLD.created_at THEN RAISE EXCEPTION 'Immutable identity'; END IF;
    IF TG_TABLE_NAME='workspaces' THEN
      IF OLD.owner_id<>NEW.owner_id THEN RAISE EXCEPTION 'Owner change forbidden'; END IF;
    ELSIF TG_TABLE_NAME<>'profiles' THEN
      IF OLD.workspace_id<>NEW.workspace_id THEN RAISE EXCEPTION 'Workspace change forbidden'; END IF;
      IF TG_TABLE_NAME='workspace_members' THEN
        IF OLD.role='owner' OR NEW.role='owner' OR NEW.profile_id<>OLD.profile_id THEN
          RAISE EXCEPTION 'Invalid membership update';
        END IF;
      END IF;
    END IF;
  END IF;
  NEW.updated_at=clock_timestamp();
  RETURN NEW;
END $$;
CREATE TRIGGER protect_owner BEFORE DELETE ON bizpilot.workspace_members
  FOR EACH ROW EXECUTE FUNCTION bizpilot.guard_row();

CREATE FUNCTION bizpilot.audit_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE row_data record; wid uuid;
BEGIN
  IF TG_OP='DELETE' THEN row_data:=OLD; ELSE row_data:=NEW; END IF;
  IF TG_TABLE_NAME='workspaces' THEN wid:=row_data.id; ELSE wid:=row_data.workspace_id; END IF;
  INSERT INTO bizpilot.activity_logs(workspace_id,actor_id,action,entity_type,entity_id)
    VALUES (wid,bizpilot.actor(),TG_OP,TG_TABLE_NAME,row_data.id);
  RETURN NULL;
END $$;

-- Explicit allowlist. New tables need an explicit policy in their own revision.
DO $$
DECLARE
  t text;
  rd text;
  wr text;
  readable text:='bizpilot.my_role(workspace_id) IS NOT NULL';
  editor text:='bizpilot.my_role(workspace_id) IN (''owner'',''admin'',''member'')';
  manager text:='bizpilot.my_role(workspace_id) IN (''owner'',''admin'')';
  proprietor text:='bizpilot.my_role(workspace_id)=''owner''';
  self_id text:='(SELECT bizpilot.actor())';
  mutable boolean;
  removable boolean;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'profiles','workspaces','workspace_members','invitations',
    'business_profiles','business_plans','business_plan_sections','business_models','swot_analyses',
    'conversations','messages','ai_usage_records','ai_feedback',
    'research_sessions','research_queries','research_sources','research_reports','competitor_profiles','competitor_snapshots',
    'financial_accounts','financial_transactions','budgets','sales_records','financial_reports','forecast_runs',
    'projects','tasks','task_comments','task_attachments','activity_logs',
    'documents','document_chunks','document_analysis_jobs',
    'marketing_campaigns','marketing_content','content_calendar','customer_personas',
    'workflows','workflow_steps','workflow_runs','workflow_execution_logs',
    'generated_reports','report_exports','subscription_records','usage_limits','billing_events'
  ] LOOP
    EXECUTE 'ALTER TABLE bizpilot.'||quote_ident(t)||' ENABLE ROW LEVEL SECURITY';
    IF t<>'profiles' THEN
      EXECUTE 'CREATE POLICY selected_workspace ON bizpilot.'||quote_ident(t)||
        ' AS RESTRICTIVE FOR ALL TO bizpilot_app USING ('||
        CASE WHEN t='workspaces' THEN 'id' ELSE 'workspace_id' END||
        '=(SELECT (nullif(current_setting(''request.jwt.claims'',true),'''')::jsonb->>''workspace'')::uuid))';
    END IF;
    EXECUTE 'CREATE TRIGGER protect_row BEFORE INSERT OR UPDATE ON bizpilot.'||quote_ident(t)||
      ' FOR EACH ROW EXECUTE FUNCTION bizpilot.guard_row()';
    IF t NOT IN ('profiles','activity_logs','conversations','messages','ai_feedback','document_chunks') THEN
      EXECUTE 'CREATE TRIGGER record_change AFTER INSERT OR UPDATE OR DELETE ON bizpilot.'||quote_ident(t)||
        ' FOR EACH ROW EXECUTE FUNCTION bizpilot.audit_change()';
    END IF;
    rd:=readable;
    wr:=editor;
    mutable:=true;
    removable:=t IN ('workspace_members','tasks','task_comments','task_attachments','ai_feedback','content_calendar','business_plan_sections');
    CASE
      WHEN t='profiles' THEN rd:='id='||self_id; wr:=rd;
      WHEN t='workspaces' THEN
        rd:='owner_id='||self_id||' OR bizpilot.my_role(id) IS NOT NULL';
        wr:='owner_id='||self_id;
      WHEN t='workspace_members' THEN wr:=proprietor||' AND role<>''owner''';
      WHEN t='invitations' THEN rd:=proprietor; wr:=rd||' AND invited_by='||self_id;
      WHEN t='conversations' THEN
        rd:=rd||' AND profile_id='||self_id; wr:=editor||' AND profile_id='||self_id;
      WHEN t='messages' THEN
        rd:='EXISTS (SELECT FROM bizpilot.conversations c WHERE c.id=conversation_id)';
        wr:=editor||' AND '||rd; mutable:=false;
      WHEN t='ai_feedback' THEN
        rd:='EXISTS (SELECT FROM bizpilot.messages m WHERE m.id=message_id)';
        wr:=editor||' AND '||rd;
      WHEN t='task_comments' THEN wr:=editor||' AND author_id='||self_id;
      WHEN t='documents' THEN wr:=editor||' AND uploaded_by='||self_id; mutable:=false;
      WHEN t IN ('activity_logs','ai_usage_records','workflow_execution_logs') THEN rd:=manager; wr:=NULL;
      WHEN t IN ('subscription_records','usage_limits','billing_events') THEN rd:=proprietor; wr:=NULL;
      WHEN t IN ('financial_accounts','financial_transactions','budgets','sales_records','financial_reports','forecast_runs',
         'workflows','workflow_steps','workflow_runs','generated_reports','report_exports') THEN
        rd:=manager; wr:=manager;
        mutable:=t NOT IN ('financial_transactions','sales_records','financial_reports','forecast_runs','report_exports');
      ELSE NULL;
    END CASE;
    EXECUTE 'GRANT SELECT ON bizpilot.'||quote_ident(t)||' TO bizpilot_app';
    EXECUTE 'CREATE POLICY read_access ON bizpilot.'||quote_ident(t)||' FOR SELECT TO bizpilot_app USING ('||rd||')';
    IF wr IS NOT NULL THEN
      EXECUTE 'GRANT INSERT ON bizpilot.'||quote_ident(t)||' TO bizpilot_app';
      EXECUTE 'CREATE POLICY add_access ON bizpilot.'||quote_ident(t)||' FOR INSERT TO bizpilot_app WITH CHECK ('||wr||')';
      IF mutable THEN
        EXECUTE 'GRANT UPDATE ON bizpilot.'||quote_ident(t)||' TO bizpilot_app';
        EXECUTE 'CREATE POLICY edit_access ON bizpilot.'||quote_ident(t)||' FOR UPDATE TO bizpilot_app USING ('||wr||') WITH CHECK ('||wr||')';
      END IF;
      IF removable THEN
        EXECUTE 'GRANT DELETE ON bizpilot.'||quote_ident(t)||' TO bizpilot_app';
        EXECUTE 'CREATE POLICY remove_access ON bizpilot.'||quote_ident(t)||' FOR DELETE TO bizpilot_app USING ('||wr||')';
      END IF;
    END IF;
  END LOOP;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA bizpilot FROM PUBLIC, bizpilot_app;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname=r) THEN
      EXECUTE 'REVOKE ALL ON ALL FUNCTIONS IN SCHEMA bizpilot FROM '||quote_ident(r);
    END IF;
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION bizpilot.actor(),bizpilot.my_role(uuid) TO bizpilot_app;

-- Storage is managed by Supabase. Never alter object rows or bucket metadata directly.
DO $$
BEGIN
  IF to_regclass('storage.objects') IS NOT NULL THEN
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='storage.objects'::regclass)
      THEN RAISE EXCEPTION 'Storage RLS must be enabled'; END IF;
    IF EXISTS (SELECT FROM storage.buckets WHERE (id='bizpilot-documents' OR name='bizpilot-documents')
      AND (public IS DISTINCT FROM false OR id<>'bizpilot-documents' OR name<>'bizpilot-documents'))
      THEN RAISE EXCEPTION 'Existing document bucket is not private or mismatched'; END IF;

    CREATE FUNCTION bizpilot.can_store(object_name text,writing boolean) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
      SELECT EXISTS (
        SELECT FROM bizpilot.documents d JOIN bizpilot.workspace_members m ON m.workspace_id=d.workspace_id
        WHERE m.profile_id=(SELECT auth.uid())
          AND d.workspace_id::text=split_part(object_name,'/',1)
          AND d.id::text=split_part(object_name,'/',2)
          AND object_name=d.workspace_id::text||'/'||d.id::text
          AND (NOT writing OR (m.role<>'viewer' AND d.uploaded_by=m.profile_id))
      )
    $fn$;
    REVOKE ALL ON FUNCTION bizpilot.can_store(text,boolean) FROM PUBLIC,anon;
    GRANT USAGE ON SCHEMA bizpilot TO authenticated;
    GRANT EXECUTE ON FUNCTION bizpilot.can_store(text,boolean) TO authenticated;
    CREATE POLICY bizpilot_read ON storage.objects FOR SELECT TO authenticated
      USING (bucket_id='bizpilot-documents' AND bizpilot.can_store(name,false));
    CREATE POLICY bizpilot_upload ON storage.objects FOR INSERT TO authenticated
      WITH CHECK (bucket_id='bizpilot-documents' AND bizpilot.can_store(name,true));
    -- Restrictive policies also apply if another bucket has overly broad permissive rules.
    CREATE POLICY bizpilot_signed_in ON storage.objects AS RESTRICTIVE FOR ALL
      USING (bucket_id<>'bizpilot-documents' OR current_user='authenticated')
      WITH CHECK (bucket_id<>'bizpilot-documents' OR current_user='authenticated');
    CREATE POLICY bizpilot_read_guard ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated
      USING (bucket_id<>'bizpilot-documents' OR bizpilot.can_store(name,false));
    CREATE POLICY bizpilot_upload_guard ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated
      WITH CHECK (bucket_id<>'bizpilot-documents' OR bizpilot.can_store(name,true));
    CREATE POLICY bizpilot_no_overwrite ON storage.objects AS RESTRICTIVE FOR UPDATE
      USING (bucket_id<>'bizpilot-documents') WITH CHECK (bucket_id<>'bizpilot-documents');
    CREATE POLICY bizpilot_no_delete ON storage.objects AS RESTRICTIVE FOR DELETE
      USING (bucket_id<>'bizpilot-documents');
  END IF;
END $$;

