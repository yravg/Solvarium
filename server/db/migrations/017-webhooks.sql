-- Webhooks (INT-003): an https:// URL of an organisation that gets a signed POST for the events it asked for (comma list in `events`).
-- The secret signs each delivery (HMAC SHA-256), so it is stored as it is; it is shown once, when the webhook is added.
CREATE TABLE webhooks (
  id          INTEGER PRIMARY KEY,
  account_id  INTEGER NOT NULL REFERENCES accounts(id),
  url         TEXT NOT NULL,
  events      TEXT NOT NULL,
  secret      TEXT NOT NULL,
  created_by  TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  last_status TEXT,
  last_at     TEXT
);
CREATE INDEX webhooks_account ON webhooks (account_id, id);
