-- Personal API tokens (F30, SP-16-07): one member of one organisation, a role that is never above the member's, stored as a hash.
-- A token opens POST /api/orgs/:org/scripts/run and nothing else.
CREATE TABLE api_tokens (
  id         INTEGER PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  user_id    TEXT NOT NULL REFERENCES users(id),
  label      TEXT NOT NULL DEFAULT '',
  role       TEXT NOT NULL CHECK (role IN ('viewer', 'planner', 'admin')),
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE INDEX api_tokens_account ON api_tokens (account_id, id);
