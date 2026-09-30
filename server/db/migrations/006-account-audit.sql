-- Account audit (T-12-06): data exports and account deletions. Append-only, and it outlives the deleted user:
-- actor and subject are user ids with no foreign key, and the row holds no email and no project content.
CREATE TABLE account_audit (
  id         INTEGER PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  actor      TEXT NOT NULL,                     -- user id of who did it
  action     TEXT NOT NULL CHECK (action IN ('export', 'delete-user')),
  subject    TEXT,                              -- the deleted user's id
  at         TEXT NOT NULL
);
CREATE INDEX account_audit_account ON account_audit (account_id, at);
CREATE TRIGGER account_audit_no_update BEFORE UPDATE ON account_audit BEGIN SELECT RAISE(ABORT, 'account_audit is append-only'); END;
CREATE TRIGGER account_audit_no_delete BEFORE DELETE ON account_audit BEGIN SELECT RAISE(ABORT, 'account_audit is append-only'); END;
