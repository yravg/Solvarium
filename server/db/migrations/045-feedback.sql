-- Feedback inbox (F204, port of Clausarium F307): a note sent from any screen with up to 5 pinned elements.
-- One file for SQLite and PostgreSQL. org_id NULL = sent outside an organisation (server admins read those).
-- context_json / pins_json hold the JSON text the server wrote after validation (never parsed from the client as is).
CREATE TABLE feedback (
  id           TEXT PRIMARY KEY,
  org_id       INTEGER REFERENCES accounts(id) ON DELETE CASCADE,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body         TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  screen       TEXT NOT NULL DEFAULT '',
  url          TEXT NOT NULL DEFAULT '',
  context_json TEXT NOT NULL DEFAULT '{}',
  pins_json    TEXT NOT NULL DEFAULT '[]',
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'triaged', 'done', 'wontfix')),
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE INDEX feedback_org ON feedback (org_id, created_at);
CREATE INDEX feedback_user ON feedback (user_id, created_at);
