-- People & Access (F205, port of Clausarium C110): per-member AI access and the access log. One file for SQLite and PostgreSQL.
-- member_ai_access: no row = the default (AI chat as the role allows, every provider the organisation allows).
-- providers_json is the JSON list the server wrote after validation ('[]' = every provider the organisation allows).
CREATE TABLE member_ai_access (
  account_id     INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ai_chat        INTEGER NOT NULL DEFAULT 1 CHECK (ai_chat IN (0, 1)),
  providers_json TEXT NOT NULL DEFAULT '[]',
  updated_by     TEXT NOT NULL DEFAULT '',
  updated_at     TEXT NOT NULL,
  PRIMARY KEY (account_id, user_id)
);
-- access_log: sign-ins, failed sign-ins, invites, role changes, removals, grants, AI access changes. Kept 90 days (owner decision D5).
-- account_id NULL = not tied to one organisation (a sign-in); an owner reads those rows of its own members only.
CREATE TABLE access_log (
  id          TEXT PRIMARY KEY,
  account_id  INTEGER,
  event       TEXT NOT NULL CHECK (event IN ('sign-in', 'sign-in-failed', 'invite', 'role', 'deactivate', 'reactivate', 'remove', 'grant', 'revoke', 'ai-access')),
  actor_email TEXT NOT NULL DEFAULT '',
  user_id     TEXT,
  email       TEXT NOT NULL DEFAULT '',
  detail      TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL
);
CREATE INDEX access_log_at ON access_log (created_at);
CREATE INDEX access_log_org ON access_log (account_id, created_at);
CREATE INDEX access_log_user ON access_log (user_id, created_at);
