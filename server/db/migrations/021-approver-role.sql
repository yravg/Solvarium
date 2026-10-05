-- FEAT-20 / COL-002: the approver role on the server. An approver reads like a viewer and is the one (with an owner) who may
-- sign off: records.mjs refuses its record writes and lets only owner / approver write an approval record. SQLite cannot change a
-- CHECK, so members and invites are rebuilt with the wider role list (no table references either by foreign key).
CREATE TABLE members_new (
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  user_id    TEXT NOT NULL REFERENCES users(id),
  role       TEXT NOT NULL CHECK (role IN ('owner', 'editor', 'approver', 'viewer')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (account_id, user_id)
);
INSERT INTO members_new SELECT account_id, user_id, role, created_at FROM members;
DROP TABLE members;
ALTER TABLE members_new RENAME TO members;
CREATE TABLE invites_new (
  token_hash  TEXT PRIMARY KEY,
  account_id  INTEGER NOT NULL REFERENCES accounts(id),
  email       TEXT NOT NULL,
  role        TEXT NOT NULL CHECK (role IN ('owner', 'editor', 'approver', 'viewer')),
  invited_by  TEXT NOT NULL REFERENCES users(id),
  expires_at  TEXT NOT NULL,
  accepted_at TEXT
);
INSERT INTO invites_new SELECT token_hash, account_id, email, role, invited_by, expires_at, accepted_at FROM invites;
DROP TABLE invites;
ALTER TABLE invites_new RENAME TO invites;
CREATE INDEX invites_account ON invites (account_id);
