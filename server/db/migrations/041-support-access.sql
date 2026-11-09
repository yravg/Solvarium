-- G46 P-07: per-project support access. No row means support staff may open the project (the same as before this table).
-- allow_support 0: the operator read of that project answers 403 and is still audited.
CREATE TABLE project_support (
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  project_id TEXT NOT NULL,
  allow_support INTEGER NOT NULL CHECK (allow_support IN (0, 1)),
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (account_id, project_id)
);
