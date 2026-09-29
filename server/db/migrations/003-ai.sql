-- AI proxy (T-12-01). One model setup per organisation (D7: the tenant's own key), stored encrypted
-- (AES-256-GCM, the whole setup JSON, so provider keys never sit in plain text), and a request counter
-- per organisation per rate-limit window.
CREATE TABLE ai_setup (
  account_id INTEGER PRIMARY KEY REFERENCES accounts(id),
  cfg_enc    TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE ai_usage (
  account_id   INTEGER NOT NULL REFERENCES accounts(id),
  window_start TEXT NOT NULL,
  count        INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (account_id, window_start)
);
