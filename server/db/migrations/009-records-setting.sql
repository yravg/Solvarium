-- Organisation settings (audit-trail retention) are stored as one 'setting' record per setting id. SQLite cannot
-- change a CHECK, so the table is rebuilt with the wider kind list (written to hold 'benchmark' too, whichever of 008 and 009 ran first).
CREATE TABLE records_new (
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  kind       TEXT NOT NULL CHECK (kind IN ('project', 'version', 'scenario', 'update', 'session', 'lesson', 'benchmark', 'setting')),
  id         TEXT NOT NULL,
  project    TEXT,
  data       TEXT NOT NULL,
  updated_by TEXT NOT NULL REFERENCES users(id),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (account_id, kind, id)
);
INSERT INTO records_new SELECT account_id, kind, id, project, data, updated_by, updated_at FROM records;
DROP TABLE records;
ALTER TABLE records_new RENAME TO records;
CREATE INDEX records_project ON records (account_id, kind, project);
