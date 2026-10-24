-- COM-010: solver challenge entries. The order is stored so every read replays it through plain airl; makespan is the replayed
-- finish at submit time (an index for the listing, never the ranking itself).
CREATE TABLE challenge_entries (
  id         TEXT PRIMARY KEY,
  challenge  TEXT NOT NULL,
  user_id    TEXT NOT NULL REFERENCES users(id),
  label      TEXT NOT NULL,
  rule_ref   TEXT,
  order_json TEXT NOT NULL,
  order_hash TEXT NOT NULL,
  makespan   INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX challenge_entries_board ON challenge_entries (challenge, makespan, created_at);
CREATE UNIQUE INDEX challenge_entries_once ON challenge_entries (challenge, user_id, order_hash);
