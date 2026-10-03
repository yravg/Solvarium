-- Audit trail (PRD "Audit Trail"): one append-only row per user action the app reports: imports, analysis runs
-- (DCMA, parity, Monte Carlo), report exports, accepted proposals. Entitlement decisions live in plan_audit.
-- Keyed by account_id (the organisation); the user is the signed-in member, taken from the session, never the body.
CREATE TABLE audit_log (
  id         INTEGER PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  user_id    INTEGER,                           -- NULL when the user row is gone; the label below stays
  user       TEXT NOT NULL,                     -- email (else name) of the member at the time
  action     TEXT NOT NULL,                     -- import | dcma | parity | montecarlo | export | accept | ...
  project    TEXT,                              -- project code or name
  version    TEXT,                              -- version label
  subject    TEXT,                              -- file, report or proposal the action was about
  result     TEXT,                              -- allow | refuse | ok | error, when the action has one
  message    TEXT,
  detail     TEXT,                              -- JSON object with the rest (counts, before/after values, client time)
  ref        TEXT,                              -- client row key, so a local row migrated twice is stored once
  at         TEXT NOT NULL
);
CREATE INDEX audit_log_account ON audit_log (account_id, id);
CREATE UNIQUE INDEX audit_log_ref ON audit_log (account_id, ref) WHERE ref IS NOT NULL;
CREATE TRIGGER audit_log_no_update BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE TRIGGER audit_log_no_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
