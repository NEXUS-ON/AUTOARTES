CREATE TABLE IF NOT EXISTS portal_vault (kind TEXT NOT NULL, id TEXT NOT NULL, parent TEXT NOT NULL DEFAULT '', payload TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(kind,id));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS portal_parent ON portal_vault(kind,parent);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS portal_sessions (id TEXT PRIMARY KEY, expires INTEGER NOT NULL, idle INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS portal_limits (id TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires INTEGER NOT NULL);
