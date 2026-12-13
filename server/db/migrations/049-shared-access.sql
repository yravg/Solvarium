-- EXT-009 (shared People & Access / Feedback inbox, owner option A 13-Dec-2026). One file for SQLite and PostgreSQL.
-- feedback: the status note, fix commit and who set the state (the shared inbox's Mark buttons). The stored statuses stay
-- open / triaged / done / wontfix; the API maps them to the shared open / in_progress / fixed / wont_fix, so old rows need no change.
ALTER TABLE feedback ADD COLUMN status_note TEXT NOT NULL DEFAULT '';
ALTER TABLE feedback ADD COLUMN fix_commit TEXT NOT NULL DEFAULT '';
ALTER TABLE feedback ADD COLUMN status_by TEXT NOT NULL DEFAULT '';
-- member_hidden: the parts hidden for one member of one organisation ('part' or 'part@project'), JSON list the server wrote.
CREATE TABLE member_hidden (
  account_id  INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  hidden_json TEXT NOT NULL DEFAULT '[]',
  updated_at  TEXT NOT NULL,
  PRIMARY KEY (account_id, user_id)
);
