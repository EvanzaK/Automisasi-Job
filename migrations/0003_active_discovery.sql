-- Active Internet Job Discovery Sources (Greenhouse, Lever, Ashby, Remotive, Jobicy, Arbeitnow)
CREATE TABLE IF NOT EXISTS discovery_sources (
  id TEXT PRIMARY KEY,
  workspace TEXT NOT NULL,
  provider TEXT NOT NULL,
  label TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  last_run_at TEXT,
  last_found_count INTEGER NOT NULL DEFAULT 0,
  last_imported_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_discovery_sources_workspace ON discovery_sources(workspace);
