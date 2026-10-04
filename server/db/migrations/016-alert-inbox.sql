-- Inbound alert e-mail (INT-002, ALR-010): one row per mail received at alert+<org id>@<domain>, kept until a member's app turns it into an alert.
-- The text is stored already cleaned (HTML stripped, control characters removed); it is data, never instructions (SEC-008).
CREATE TABLE alert_inbox (
  id          INTEGER PRIMARY KEY,
  account_id  INTEGER NOT NULL REFERENCES accounts(id),
  from_addr   TEXT NOT NULL,
  subject     TEXT NOT NULL,
  body        TEXT NOT NULL,
  suspected   INTEGER NOT NULL DEFAULT 0,
  received_at TEXT NOT NULL,
  taken_at    TEXT
);
CREATE INDEX alert_inbox_account ON alert_inbox (account_id, taken_at, id);
