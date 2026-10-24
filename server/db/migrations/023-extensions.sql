-- PLG-040: the organisation's extension store (PRD 6.9 / 6.12). One package per extension key and organisation, its versions (manifest + files,
-- immutable once created), the one live version (deploy / rollback), the fork's upstream link, and the retention mark of a removed package
-- (kept 30 days, then purged). ext_data is the `storage.org` tier of an extension. ext_policy is the F172 policy of an organisation (PLG-041);
-- ext_kill is the instance-wide kill list (version '' = every version). Composite keys only, so the same SQL runs on PostgreSQL.
CREATE TABLE ext_packages (
  account_id       INTEGER NOT NULL REFERENCES accounts(id),
  key              TEXT NOT NULL,
  name             TEXT NOT NULL,
  imported         INTEGER NOT NULL DEFAULT 0,
  upstream_key     TEXT,
  upstream_version TEXT,
  live_version     TEXT,
  live_at          TEXT,
  live_by          TEXT,
  removed_at       TEXT,
  created_by       TEXT NOT NULL,
  created_at       TEXT NOT NULL,
  PRIMARY KEY (account_id, key)
);
CREATE TABLE ext_versions (
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  key        TEXT NOT NULL,
  version    TEXT NOT NULL,
  manifest   TEXT NOT NULL,
  files      TEXT NOT NULL,
  size       INTEGER NOT NULL,
  notes      TEXT,
  scan       TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (account_id, key, version)
);
CREATE TABLE ext_data (
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  key        TEXT NOT NULL,
  name       TEXT NOT NULL,
  value      TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (account_id, key, name)
);
CREATE TABLE ext_policy (
  account_id INTEGER PRIMARY KEY REFERENCES accounts(id),
  data       TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE ext_kill (
  key      TEXT NOT NULL,
  version  TEXT NOT NULL DEFAULT '',
  reason   TEXT,
  added_by TEXT NOT NULL,
  added_at TEXT NOT NULL,
  PRIMARY KEY (key, version)
);
