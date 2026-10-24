-- PLG-063: connectors an organisation owner sets up for its extensions (base URL, one secret header; the secret sealed with
-- SCHEDMATE_CONNECTOR_SECRET, never returned) and the state of the scheduled server runs of extension commands (last run, result).
CREATE TABLE ext_connectors (
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  name       TEXT NOT NULL,
  base_url   TEXT NOT NULL,
  header     TEXT NOT NULL,
  secret_enc TEXT,
  hint       TEXT,
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (account_id, name)
);
CREATE TABLE ext_runs (
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  key        TEXT NOT NULL,
  command    TEXT NOT NULL,
  version    TEXT,
  last_at    TEXT,
  status     TEXT,
  result     TEXT,
  error      TEXT,
  calls      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (account_id, key, command)
);
