-- ENG-004: trigger events for the routines of an organisation. A host (cron, mail provider webhook, the save of a schedule version) adds a row;
-- the organisation's app reads the waiting rows, runs the routines whose trigger matches (cadence | schedule-update | email) and marks them taken.
-- (account_id, kind, ref) is unique, so a host that fires twice for the same hour, mail or version adds one event.
CREATE TABLE trigger_events (
  id         INTEGER PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  kind       TEXT NOT NULL,
  ref        TEXT NOT NULL,
  at         TEXT NOT NULL,
  taken_at   TEXT
);
CREATE UNIQUE INDEX trigger_events_ref ON trigger_events (account_id, kind, ref);
CREATE INDEX trigger_events_open ON trigger_events (account_id, taken_at, id);
