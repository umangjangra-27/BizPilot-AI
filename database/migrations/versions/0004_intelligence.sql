ALTER TABLE bizpilot.research_sessions ADD COLUMN archived_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE bizpilot.research_reports ADD COLUMN filters JSONB;
ALTER TABLE bizpilot.research_reports ADD COLUMN analysis JSONB;
ALTER TABLE bizpilot.research_reports ADD COLUMN notes VARCHAR;
ALTER TABLE bizpilot.research_reports ADD CONSTRAINT uq_research_reports_workspace_id_id UNIQUE (workspace_id, id);
ALTER TABLE bizpilot.research_queries ADD COLUMN report_id UUID;
ALTER TABLE bizpilot.research_queries ADD COLUMN position INTEGER DEFAULT '0' NOT NULL;
ALTER TABLE bizpilot.research_queries ADD COLUMN status VARCHAR DEFAULT 'complete' NOT NULL;
ALTER TABLE bizpilot.research_queries ADD COLUMN error VARCHAR;
ALTER TABLE bizpilot.research_queries ADD CONSTRAINT ck_research_queries_position_positive CHECK (position >= 0);
ALTER TABLE bizpilot.research_queries ADD CONSTRAINT ck_research_queries_status_allowed CHECK (status IN ('pending', 'complete', 'failed'));
ALTER TABLE bizpilot.research_queries ADD CONSTRAINT fk_research_queries_workspace_id_report_id FOREIGN KEY(workspace_id, report_id) REFERENCES bizpilot.research_reports (workspace_id, id) ON DELETE RESTRICT;
CREATE INDEX ix_research_queries_workspace_id_report_id_position ON bizpilot.research_queries (workspace_id, report_id, position);
ALTER TABLE bizpilot.research_sources ADD COLUMN provider VARCHAR DEFAULT 'manual' NOT NULL;
ALTER TABLE bizpilot.research_sources ADD COLUMN excerpt VARCHAR;
ALTER TABLE bizpilot.research_sources ADD COLUMN published VARCHAR;
ALTER TABLE bizpilot.research_sources ADD COLUMN publisher VARCHAR;
ALTER TABLE bizpilot.research_sources ADD CONSTRAINT uq_research_sources_workspace_id_id UNIQUE (workspace_id, id);
ALTER TABLE bizpilot.competitor_profiles ADD COLUMN industry VARCHAR;
ALTER TABLE bizpilot.competitor_profiles ADD COLUMN audience VARCHAR;
ALTER TABLE bizpilot.competitor_profiles ADD COLUMN positioning VARCHAR;
ALTER TABLE bizpilot.competitor_profiles ADD COLUMN business_model VARCHAR;
ALTER TABLE bizpilot.competitor_profiles ADD COLUMN source_id UUID;
ALTER TABLE bizpilot.competitor_profiles ADD COLUMN archived_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE bizpilot.competitor_profiles ADD CONSTRAINT fk_competitor_profiles_workspace_id_source_id FOREIGN KEY(workspace_id, source_id) REFERENCES bizpilot.research_sources (workspace_id, id) ON DELETE RESTRICT;
CREATE INDEX ix_competitor_profiles_workspace_id_source_id ON bizpilot.competitor_profiles (workspace_id, source_id);
ALTER TABLE bizpilot.competitor_snapshots ADD COLUMN report_id UUID;
ALTER TABLE bizpilot.competitor_snapshots ADD CONSTRAINT fk_competitor_snapshots_workspace_id_report_id FOREIGN KEY(workspace_id, report_id) REFERENCES bizpilot.research_reports (workspace_id, id) ON DELETE RESTRICT;
CREATE INDEX ix_competitor_snapshots_workspace_id_report_id ON bizpilot.competitor_snapshots (workspace_id, report_id);
CREATE TABLE bizpilot.competitor_products (
	competitor_id UUID NOT NULL,
	name VARCHAR(200) NOT NULL,
	position INTEGER NOT NULL,
	features TEXT[] NOT NULL,
	pricing VARCHAR,
	source_id UUID,
	workspace_id UUID NOT NULL,
	id UUID DEFAULT gen_random_uuid() NOT NULL,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
	CONSTRAINT pk_competitor_products PRIMARY KEY (id),
	CONSTRAINT fk_competitor_products_workspace_id_competitor_id FOREIGN KEY(workspace_id, competitor_id) REFERENCES bizpilot.competitor_profiles (workspace_id, id) ON DELETE RESTRICT,
	CONSTRAINT fk_competitor_products_workspace_id_source_id FOREIGN KEY(workspace_id, source_id) REFERENCES bizpilot.research_sources (workspace_id, id) ON DELETE RESTRICT,
	CONSTRAINT uq_competitor_products_workspace_id_competitor_id_position UNIQUE (workspace_id, competitor_id, position),
	CONSTRAINT fk_competitor_products_workspace_id FOREIGN KEY(workspace_id) REFERENCES bizpilot.workspaces (id) ON DELETE RESTRICT,
	CONSTRAINT ck_competitor_products_name_present CHECK (length(btrim(name)) > 0),
	CONSTRAINT ck_competitor_products_position_positive CHECK (position >= 0)
);
CREATE INDEX ix_competitor_products_workspace_id_created_at ON bizpilot.competitor_products (workspace_id, created_at);
CREATE INDEX ix_competitor_products_workspace_id_source_id ON bizpilot.competitor_products (workspace_id, source_id);
CREATE TABLE bizpilot.competitor_comparisons (
	title VARCHAR(200) NOT NULL,
	observations JSONB NOT NULL,
	workspace_id UUID NOT NULL,
	id UUID DEFAULT gen_random_uuid() NOT NULL,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
	CONSTRAINT pk_competitor_comparisons PRIMARY KEY (id),
	CONSTRAINT fk_competitor_comparisons_workspace_id FOREIGN KEY(workspace_id) REFERENCES bizpilot.workspaces (id) ON DELETE RESTRICT,
	CONSTRAINT uq_competitor_comparisons_workspace_id_id UNIQUE (workspace_id, id),
	CONSTRAINT ck_competitor_comparisons_title_present CHECK (length(btrim(title)) > 0)
);
CREATE INDEX ix_competitor_comparisons_workspace_id_created_at ON bizpilot.competitor_comparisons (workspace_id, created_at);
CREATE TABLE bizpilot.comparison_entries (
	comparison_id UUID NOT NULL,
	competitor_id UUID NOT NULL,
	position INTEGER NOT NULL,
	profile JSONB NOT NULL,
	workspace_id UUID NOT NULL,
	id UUID DEFAULT gen_random_uuid() NOT NULL,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
	CONSTRAINT pk_comparison_entries PRIMARY KEY (id),
	CONSTRAINT fk_comparison_entries_workspace_id_comparison_id FOREIGN KEY(workspace_id, comparison_id) REFERENCES bizpilot.competitor_comparisons (workspace_id, id) ON DELETE RESTRICT,
	CONSTRAINT fk_comparison_entries_workspace_id_competitor_id FOREIGN KEY(workspace_id, competitor_id) REFERENCES bizpilot.competitor_profiles (workspace_id, id) ON DELETE RESTRICT,
	CONSTRAINT uq_comparison_entries_workspace_id_comparison_id_competitor_id UNIQUE (workspace_id, comparison_id, competitor_id),
	CONSTRAINT fk_comparison_entries_workspace_id FOREIGN KEY(workspace_id) REFERENCES bizpilot.workspaces (id) ON DELETE RESTRICT,
	CONSTRAINT ck_comparison_entries_position_positive CHECK (position >= 0)
);
CREATE INDEX ix_comparison_entries_workspace_id_competitor_id ON bizpilot.comparison_entries (workspace_id, competitor_id);
CREATE INDEX ix_comparison_entries_workspace_id_created_at ON bizpilot.comparison_entries (workspace_id, created_at);
