-- Usage (T-11-05): per-organisation daily counters, bumped as each event happens, so the operations page never
-- scans raw events. usage_users keeps who was active on which day, for distinct active users over a week or
-- month. No project content, no email: counts and user ids only.
CREATE TABLE usage_daily (
  day        TEXT NOT NULL,                     -- YYYY-MM-DD, UTC
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  kind       TEXT NOT NULL CHECK (kind IN ('api-call', 'project-save', 'schedule-run', 'agent-request')),
  count      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, account_id, kind)
);
CREATE TABLE usage_users (
  day        TEXT NOT NULL,
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  user_id    TEXT NOT NULL,                     -- no foreign key: a deleted user's past activity still counts
  PRIMARY KEY (day, account_id, user_id)
);
