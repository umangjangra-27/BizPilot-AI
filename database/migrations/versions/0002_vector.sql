DO $$
DECLARE ns text;
BEGIN
  IF NOT EXISTS (SELECT FROM pg_available_extensions WHERE name='vector') THEN
    RAISE NOTICE 'pgvector unavailable. Embeddings remain usable as real arrays.';
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_extension WHERE extname='vector') THEN
    CREATE SCHEMA IF NOT EXISTS extensions;
    CREATE EXTENSION vector WITH SCHEMA extensions;
  END IF;
  SELECT n.nspname INTO ns FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace WHERE e.extname='vector';
  IF ns NOT IN ('public','extensions') THEN RAISE EXCEPTION 'Unexpected vector schema'; END IF;
  PERFORM set_config('search_path','pg_catalog,'||quote_ident(ns),true);
  EXECUTE 'GRANT USAGE ON SCHEMA '||quote_ident(ns)||' TO bizpilot_app';
  CREATE INDEX IF NOT EXISTS ix_chunk_vector_cosine ON bizpilot.document_chunks
    USING hnsw ((embedding::vector(768)) vector_cosine_ops) WHERE embedding IS NOT NULL;
END $$;

