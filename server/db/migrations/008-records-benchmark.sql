-- The Benchmark library (Quality) is stored per organisation as one 'benchmark' record. SQLite cannot
-- change a CHECK, so the table is rebuilt with the wider kind list.
CREATE TABLE records_new (
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  kind       TEXT NOT NULL CHECK (kind IN ('project', 'version', 'scenario', 'update', 'session', 'lesson', 'benchmark')),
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
