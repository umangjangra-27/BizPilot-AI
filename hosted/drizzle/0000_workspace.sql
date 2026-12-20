CREATE TABLE profiles (owner TEXT PRIMARY KEY, name TEXT NOT NULL, business TEXT NOT NULL, budget REAL NOT NULL CHECK (budget >= 0));
--> statement-breakpoint
CREATE TABLE records (id TEXT PRIMARY KEY, owner TEXT NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)), updated TEXT NOT NULL, object_key TEXT);
--> statement-breakpoint
CREATE INDEX ix_records_owner ON records(owner, updated DESC);
--> statement-breakpoint
CREATE INDEX ix_records_type ON records(owner, kind);
