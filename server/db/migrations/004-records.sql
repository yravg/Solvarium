-- Organisation-scoped records (T-10-04): projects, versions, scenarios, updates feed, chat sessions and
-- lessons, one JSON document per row. The primary key starts with account_id, so the same record id in two
-- organisations is two rows, and every lookup is by (account_id, kind, id).
CREATE TABLE records (
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  kind       TEXT NOT NULL CHECK (kind IN ('project', 'version', 'scenario', 'update', 'session', 'lesson')),
  id         TEXT NOT NULL,
  project    TEXT,                               -- the owning project id for versions, scenarios, updates, sessions, lessons
  data       TEXT NOT NULL,                      -- JSON
  updated_by TEXT NOT NULL REFERENCES users(id),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (account_id, kind, id)
);
CREATE INDEX records_project ON records (account_id, kind, project);
