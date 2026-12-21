ALTER TABLE bizpilot.financial_transactions
    ADD COLUMN category VARCHAR(200) DEFAULT 'Uncategorized' NOT NULL,
    ADD COLUMN notes VARCHAR, ADD COLUMN project_id UUID,
    ADD COLUMN origin VARCHAR DEFAULT 'manual' NOT NULL, ADD COLUMN import_key VARCHAR,
    DROP CONSTRAINT uq_financial_transactions_workspace_id_account_id_external_ref;
ALTER TABLE bizpilot.budgets ADD COLUMN archived_at TIMESTAMPTZ;
ALTER TABLE bizpilot.financial_transactions ADD CONSTRAINT ck_financial_transactions_origin_allowed CHECK (origin IN ('manual', 'import'));
ALTER TABLE bizpilot.financial_transactions ADD CONSTRAINT fk_financial_transactions_workspace_id_project_id FOREIGN KEY(workspace_id, project_id) REFERENCES bizpilot.projects (workspace_id, id) ON DELETE RESTRICT;
ALTER TABLE bizpilot.financial_transactions ADD CONSTRAINT uq_financial_transactions_workspace_id_account_id_import_key UNIQUE (workspace_id, account_id, import_key);
CREATE INDEX ix_financial_transactions_workspace_id_project_id ON bizpilot.financial_transactions (workspace_id, project_id);
CREATE INDEX ix_ledger_category ON bizpilot.financial_transactions (workspace_id, category, occurred_at);
CREATE UNIQUE INDEX uq_active_tx_ref ON bizpilot.financial_transactions (workspace_id, account_id, external_ref) WHERE voided_at IS NULL;
ALTER TABLE bizpilot.forecast_runs ADD CONSTRAINT uq_forecast_runs_workspace_id_id UNIQUE (workspace_id, id);
CREATE TABLE bizpilot.recurring_transactions (
	account_id UUID NOT NULL,
	project_id UUID,
	category VARCHAR(200) NOT NULL,
	description VARCHAR(200) NOT NULL,
	amount NUMERIC(20, 4) NOT NULL,
	frequency VARCHAR NOT NULL,
	next_on DATE NOT NULL,
	archived_at TIMESTAMP WITH TIME ZONE,
	workspace_id UUID NOT NULL,
	id UUID DEFAULT gen_random_uuid() NOT NULL,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
	CONSTRAINT pk_recurring_transactions PRIMARY KEY (id),
	CONSTRAINT fk_recurring_transactions_workspace_id_account_id FOREIGN KEY(workspace_id, account_id) REFERENCES bizpilot.financial_accounts (workspace_id, id) ON DELETE RESTRICT,
	CONSTRAINT fk_recurring_transactions_workspace_id_project_id FOREIGN KEY(workspace_id, project_id) REFERENCES bizpilot.projects (workspace_id, id) ON DELETE RESTRICT,
	CONSTRAINT ck_recurring_transactions_nonzero CHECK (amount<>0 AND amount<>'NaN'::numeric),
	CONSTRAINT ck_recurring_transactions_frequency_allowed CHECK (frequency IN ('weekly', 'monthly', 'yearly')),
	CONSTRAINT fk_recurring_transactions_workspace_id FOREIGN KEY(workspace_id) REFERENCES bizpilot.workspaces (id) ON DELETE RESTRICT
);
CREATE INDEX ix_recurring_transactions_workspace_id_account_id ON bizpilot.recurring_transactions (workspace_id, account_id);
CREATE INDEX ix_recurring_transactions_workspace_id_created_at ON bizpilot.recurring_transactions (workspace_id, created_at);
CREATE INDEX ix_recurring_transactions_workspace_id_project_id ON bizpilot.recurring_transactions (workspace_id, project_id);
CREATE TABLE bizpilot.forecast_assumptions (
	run_id UUID NOT NULL,
	metric VARCHAR NOT NULL,
	adjustment_pct NUMERIC(20, 4) NOT NULL,
	buffer_pct NUMERIC(20, 4) NOT NULL,
	workspace_id UUID NOT NULL,
	id UUID DEFAULT gen_random_uuid() NOT NULL,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
	CONSTRAINT pk_forecast_assumptions PRIMARY KEY (id),
	CONSTRAINT fk_forecast_assumptions_workspace_id_run_id FOREIGN KEY(workspace_id, run_id) REFERENCES bizpilot.forecast_runs (workspace_id, id) ON DELETE RESTRICT,
	CONSTRAINT uq_forecast_assumptions_workspace_id_run_id UNIQUE (workspace_id, run_id),
	CONSTRAINT ck_forecast_assumptions_valid CHECK (adjustment_pct BETWEEN -100 AND 200 AND buffer_pct BETWEEN 0 AND 100),
	CONSTRAINT fk_forecast_assumptions_workspace_id FOREIGN KEY(workspace_id) REFERENCES bizpilot.workspaces (id) ON DELETE RESTRICT
);
CREATE INDEX ix_forecast_assumptions_workspace_id_created_at ON bizpilot.forecast_assumptions (workspace_id, created_at);
