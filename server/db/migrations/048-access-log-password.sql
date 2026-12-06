-- F205 (C110 parity): the access log also records a password set by an owner or a server admin ('password').
-- SQLite cannot change a CHECK, so the table is rebuilt; the same statements run on PostgreSQL.
CREATE TABLE access_log_v2 (
  id          TEXT PRIMARY KEY,
  account_id  INTEGER,
  event       TEXT NOT NULL CHECK (event IN ('sign-in', 'sign-in-failed', 'invite', 'role', 'deactivate', 'reactivate', 'remove', 'grant', 'revoke', 'ai-access', 'password')),
  actor_email TEXT NOT NULL DEFAULT '',
  user_id     TEXT,
  email       TEXT NOT NULL DEFAULT '',
  detail      TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL
);
INSERT INTO access_log_v2 (id, account_id, event, actor_email, user_id, email, detail, created_at)
  SELECT id, account_id, event, actor_email, user_id, email, detail, created_at FROM access_log;
DROP TABLE access_log;
ALTER TABLE access_log_v2 RENAME TO access_log;
CREATE INDEX access_log_at ON access_log (created_at);
CREATE INDEX access_log_org ON access_log (account_id, created_at);
CREATE INDEX access_log_user ON access_log (user_id, created_at);
