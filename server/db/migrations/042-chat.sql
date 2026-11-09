-- Chat shell credits (docs/architecture/chat-contract.md, CHS-050..059, 080..084). SQLite dialect; 042-chat.pg.sql is the twin.
-- chat_wallets: the current buckets of a wallet ('u:<user id>' personal, 'o:<account id>' organisation), kept in step with the ledger.
-- chat_ledger: append-only, one row per change (credits = signed change of the balance, starter / monthly / purchased = per bucket).
-- chat_holds: credits reserved for one compare column of a turn until it settles or is released (status moves once from 'held').
-- chat_starter_claims: the starter grant is decided once per verified email and once per device id.
-- chat_turns / chat_runs: one row per message and per column: limits, idempotent turnId, usage and the runs list.
-- chat_orders: credit-pack top-ups; credits are granted only by the verified Xendit callback, once per order.
CREATE TABLE chat_wallets (
  id                 TEXT PRIMARY KEY,
  starter            INTEGER NOT NULL DEFAULT 0 CHECK (starter >= 0),
  monthly            INTEGER NOT NULL DEFAULT 0 CHECK (monthly >= 0),
  purchased          INTEGER NOT NULL DEFAULT 0 CHECK (purchased >= 0),
  starter_expires_at TEXT,
  monthly_period     TEXT,
  created_at         TEXT NOT NULL
);
CREATE TABLE chat_ledger (
  id        INTEGER PRIMARY KEY,
  wallet    TEXT NOT NULL,
  at        TEXT NOT NULL,
  kind      TEXT NOT NULL CHECK (kind IN ('starter', 'monthly', 'purchase', 'hold', 'settle', 'release', 'expire')),
  credits   INTEGER NOT NULL,
  starter   INTEGER NOT NULL DEFAULT 0,
  monthly   INTEGER NOT NULL DEFAULT 0,
  purchased INTEGER NOT NULL DEFAULT 0,
  balance   INTEGER NOT NULL CHECK (balance >= 0),
  model     TEXT,
  note      TEXT,
  ref       TEXT
);
CREATE INDEX chat_ledger_wallet ON chat_ledger (wallet, id);
CREATE TRIGGER chat_ledger_no_update BEFORE UPDATE ON chat_ledger BEGIN SELECT RAISE(ABORT, 'chat_ledger is append-only'); END;
CREATE TRIGGER chat_ledger_no_delete BEFORE DELETE ON chat_ledger BEGIN SELECT RAISE(ABORT, 'chat_ledger is append-only'); END;
CREATE TABLE chat_holds (
  id        TEXT PRIMARY KEY,
  wallet    TEXT NOT NULL,
  starter   INTEGER NOT NULL,
  monthly   INTEGER NOT NULL,
  purchased INTEGER NOT NULL,
  status    TEXT NOT NULL CHECK (status IN ('held', 'settled', 'released')),
  at        TEXT NOT NULL
);
CREATE TABLE chat_starter_claims (
  kind    TEXT NOT NULL CHECK (kind IN ('email', 'device')),
  key     TEXT NOT NULL,
  user_id TEXT NOT NULL,
  at      TEXT NOT NULL,
  PRIMARY KEY (kind, key)
);
CREATE INDEX chat_starter_claims_user ON chat_starter_claims (user_id);
CREATE TABLE chat_prefs (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  mode    TEXT NOT NULL DEFAULT 'credits' CHECK (mode IN ('credits', 'byok')),
  wallet  TEXT CHECK (wallet IN ('personal', 'org'))
);
CREATE TABLE chat_turns (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL,
  account_id  INTEGER NOT NULL,
  session_id  TEXT,
  mode        TEXT NOT NULL CHECK (mode IN ('credits', 'byok')),
  wallet      TEXT,
  cols        INTEGER NOT NULL,
  source      TEXT NOT NULL DEFAULT 'home',
  status      TEXT NOT NULL CHECK (status IN ('running', 'done')),
  created_at  TEXT NOT NULL,
  finished_at TEXT
);
CREATE INDEX chat_turns_user ON chat_turns (user_id, created_at);
CREATE INDEX chat_turns_wallet ON chat_turns (wallet, created_at);
CREATE TABLE chat_runs (
  turn_id TEXT NOT NULL REFERENCES chat_turns(id),
  col     INTEGER NOT NULL,
  model   TEXT NOT NULL,
  name    TEXT NOT NULL,
  in_tok  INTEGER NOT NULL DEFAULT 0,
  out_tok INTEGER NOT NULL DEFAULT 0,
  credits INTEGER NOT NULL DEFAULT 0,
  status  TEXT NOT NULL CHECK (status IN ('running', 'done', 'error', 'aborted')),
  text    TEXT,
  error   TEXT,
  PRIMARY KEY (turn_id, col)
);
CREATE TABLE chat_orders (
  id          TEXT PRIMARY KEY,
  wallet      TEXT NOT NULL,
  user_id     TEXT NOT NULL,
  pack        TEXT NOT NULL,
  credits     INTEGER NOT NULL,
  amount      INTEGER NOT NULL,
  method      TEXT NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'failed', 'expired')),
  invoice_id  TEXT,
  invoice_url TEXT,
  created_at  TEXT NOT NULL,
  paid_at     TEXT
);
