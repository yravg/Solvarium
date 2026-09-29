-- F46 plans (T-14-06): plans, accounts on a plan, project identities, archive events, plan audit log.
-- Every row is keyed by account_id (the organisation). SQLite dialect; the Postgres port (D1) swaps
-- INTEGER PRIMARY KEY for identity columns and TEXT timestamps for timestamptz.

CREATE TABLE plans (
  tier              TEXT PRIMARY KEY,           -- 'free' | 'pro' | 'team'
  active_limit      INTEGER,                    -- NULL = unlimited
  archives_per_week INTEGER                     -- NULL = unlimited
);
INSERT INTO plans (tier, active_limit, archives_per_week) VALUES ('free', 2, 2), ('pro', NULL, NULL), ('team', NULL, NULL);

CREATE TABLE accounts (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL,
  plan_tier  TEXT NOT NULL DEFAULT 'free' REFERENCES plans(tier),
  time_zone  TEXT NOT NULL DEFAULT 'UTC',       -- D8: per account, UTC fallback
  created_at TEXT NOT NULL
);

-- One row per schedule identity. A new revision, update or baseline of the same identity never takes a slot.
-- Identity: the SchedMate project ID when known, else short name + source database (spec section 8).
CREATE TABLE projects (
  id           INTEGER PRIMARY KEY,
  account_id   INTEGER NOT NULL REFERENCES accounts(id),
  schedmate_id TEXT,
  short_name   TEXT NOT NULL,
  source_db    TEXT NOT NULL DEFAULT 'local',
  name         TEXT NOT NULL,
  archived_at  TEXT,                            -- NULL = active
  read_only    INTEGER NOT NULL DEFAULT 0,      -- 1 after a downgrade put it beyond the limit; never deleted
  created_at   TEXT NOT NULL,
  revisions    INTEGER NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX projects_identity ON projects (account_id, upper(short_name), lower(source_db));
CREATE UNIQUE INDEX projects_schedmate_id ON projects (account_id, schedmate_id) WHERE schedmate_id IS NOT NULL;

CREATE TABLE archive_events (
  id         INTEGER PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  project_id INTEGER NOT NULL REFERENCES projects(id),
  action     TEXT NOT NULL CHECK (action IN ('archive', 'unarchive')),
  at         TEXT NOT NULL
);
CREATE INDEX archive_events_week ON archive_events (account_id, action, at);

-- Append-only: every allow and refuse decision with the user and the time.
CREATE TABLE plan_audit (
  id         INTEGER PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  user       TEXT NOT NULL,
  action     TEXT NOT NULL,                     -- import | archive | unarchive | plan
  subject    TEXT,
  result     TEXT NOT NULL CHECK (result IN ('allow', 'refuse')),
  message    TEXT,
  at         TEXT NOT NULL
);
CREATE TRIGGER plan_audit_no_update BEFORE UPDATE ON plan_audit BEGIN SELECT RAISE(ABORT, 'plan_audit is append-only'); END;
CREATE TRIGGER plan_audit_no_delete BEFORE DELETE ON plan_audit BEGIN SELECT RAISE(ABORT, 'plan_audit is append-only'); END;
