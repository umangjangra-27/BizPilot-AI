CREATE TABLE bizpilot.swot_entries (
	quadrant VARCHAR NOT NULL,
	reasoning VARCHAR NOT NULL,
	plan_id UUID NOT NULL,
	position INTEGER NOT NULL,
	body VARCHAR NOT NULL,
	workspace_id UUID NOT NULL,
	id UUID DEFAULT gen_random_uuid() NOT NULL,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
	CONSTRAINT pk_swot_entries PRIMARY KEY (id),
	CONSTRAINT fk_swot_entries_workspace_id_plan_id FOREIGN KEY(workspace_id, plan_id) REFERENCES bizpilot.business_plans (workspace_id, id) ON DELETE RESTRICT,
	CONSTRAINT ck_swot_entries_quadrant_allowed CHECK (quadrant IN ('strengths', 'weaknesses', 'opportunities', 'threats')),
	CONSTRAINT fk_swot_entries_workspace_id FOREIGN KEY(workspace_id) REFERENCES bizpilot.workspaces (id) ON DELETE RESTRICT,
	CONSTRAINT ck_swot_entries_position_positive CHECK (position >= 0),
	CONSTRAINT ck_swot_entries_body_present CHECK (length(btrim(body)) > 0)
);
CREATE INDEX ix_swot_entries_workspace_id_created_at ON bizpilot.swot_entries (workspace_id, created_at);
CREATE INDEX ix_swot_entries_workspace_id_plan_id ON bizpilot.swot_entries (workspace_id, plan_id);
CREATE TABLE bizpilot.canvas_entries (
	block VARCHAR NOT NULL,
	plan_id UUID NOT NULL,
	position INTEGER NOT NULL,
	body VARCHAR NOT NULL,
	workspace_id UUID NOT NULL,
	id UUID DEFAULT gen_random_uuid() NOT NULL,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
	CONSTRAINT pk_canvas_entries PRIMARY KEY (id),
	CONSTRAINT fk_canvas_entries_workspace_id_plan_id FOREIGN KEY(workspace_id, plan_id) REFERENCES bizpilot.business_plans (workspace_id, id) ON DELETE RESTRICT,
	CONSTRAINT ck_canvas_entries_block_allowed CHECK (block IN ('segments', 'value', 'channels', 'relationships', 'revenue', 'resources', 'activities', 'partners', 'costs')),
	CONSTRAINT fk_canvas_entries_workspace_id FOREIGN KEY(workspace_id) REFERENCES bizpilot.workspaces (id) ON DELETE RESTRICT,
	CONSTRAINT ck_canvas_entries_position_positive CHECK (position >= 0),
	CONSTRAINT ck_canvas_entries_body_present CHECK (length(btrim(body)) > 0)
);
CREATE INDEX ix_canvas_entries_workspace_id_created_at ON bizpilot.canvas_entries (workspace_id, created_at);
CREATE INDEX ix_canvas_entries_workspace_id_plan_id ON bizpilot.canvas_entries (workspace_id, plan_id);
CREATE TABLE bizpilot.plan_goals (
	horizon VARCHAR NOT NULL,
	done BOOLEAN NOT NULL,
	plan_id UUID NOT NULL,
	position INTEGER NOT NULL,
	body VARCHAR NOT NULL,
	workspace_id UUID NOT NULL,
	id UUID DEFAULT gen_random_uuid() NOT NULL,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
	CONSTRAINT pk_plan_goals PRIMARY KEY (id),
	CONSTRAINT fk_plan_goals_workspace_id_plan_id FOREIGN KEY(workspace_id, plan_id) REFERENCES bizpilot.business_plans (workspace_id, id) ON DELETE RESTRICT,
	CONSTRAINT ck_plan_goals_horizon_allowed CHECK (horizon IN ('objective', 'short', 'long', 'action', 'risk')),
	CONSTRAINT fk_plan_goals_workspace_id FOREIGN KEY(workspace_id) REFERENCES bizpilot.workspaces (id) ON DELETE RESTRICT,
	CONSTRAINT ck_plan_goals_position_positive CHECK (position >= 0),
	CONSTRAINT ck_plan_goals_body_present CHECK (length(btrim(body)) > 0)
);
CREATE INDEX ix_plan_goals_workspace_id_created_at ON bizpilot.plan_goals (workspace_id, created_at);
CREATE INDEX ix_plan_goals_workspace_id_plan_id ON bizpilot.plan_goals (workspace_id, plan_id);
CREATE TABLE bizpilot.plan_milestones (
	due DATE NOT NULL,
	done BOOLEAN NOT NULL,
	plan_id UUID NOT NULL,
	position INTEGER NOT NULL,
	body VARCHAR NOT NULL,
	workspace_id UUID NOT NULL,
	id UUID DEFAULT gen_random_uuid() NOT NULL,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
	CONSTRAINT pk_plan_milestones PRIMARY KEY (id),
	CONSTRAINT fk_plan_milestones_workspace_id_plan_id FOREIGN KEY(workspace_id, plan_id) REFERENCES bizpilot.business_plans (workspace_id, id) ON DELETE RESTRICT,
	CONSTRAINT fk_plan_milestones_workspace_id FOREIGN KEY(workspace_id) REFERENCES bizpilot.workspaces (id) ON DELETE RESTRICT,
	CONSTRAINT ck_plan_milestones_position_positive CHECK (position >= 0),
	CONSTRAINT ck_plan_milestones_body_present CHECK (length(btrim(body)) > 0)
);
CREATE INDEX ix_plan_milestones_workspace_id_created_at ON bizpilot.plan_milestones (workspace_id, created_at);
CREATE INDEX ix_plan_milestones_workspace_id_plan_id ON bizpilot.plan_milestones (workspace_id, plan_id);
CREATE TABLE bizpilot.plan_versions (
	plan_id UUID NOT NULL,
	revision INTEGER NOT NULL,
	snapshot JSONB NOT NULL,
	workspace_id UUID NOT NULL,
	id UUID DEFAULT gen_random_uuid() NOT NULL,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
	CONSTRAINT pk_plan_versions PRIMARY KEY (id),
	CONSTRAINT fk_plan_versions_workspace_id_plan_id FOREIGN KEY(workspace_id, plan_id) REFERENCES bizpilot.business_plans (workspace_id, id) ON DELETE RESTRICT,
	CONSTRAINT uq_plan_versions_workspace_id_plan_id_revision UNIQUE (workspace_id, plan_id, revision),
	CONSTRAINT fk_plan_versions_workspace_id FOREIGN KEY(workspace_id) REFERENCES bizpilot.workspaces (id) ON DELETE RESTRICT
);
CREATE INDEX ix_plan_versions_workspace_id_created_at ON bizpilot.plan_versions (workspace_id, created_at);
