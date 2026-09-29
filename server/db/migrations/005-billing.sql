-- Billing (T-13-03): webhook events seen (idempotency), one subscription per account, invoice history.

CREATE TABLE webhook_events (
  id          TEXT PRIMARY KEY,                 -- the provider's event ID: a repeat delivery is ignored
  type        TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  received_at TEXT NOT NULL
);

CREATE TABLE subscriptions (
  account_id           INTEGER PRIMARY KEY REFERENCES accounts(id),
  provider             TEXT NOT NULL,
  provider_sub_id      TEXT NOT NULL,
  tier                 TEXT NOT NULL REFERENCES plans(tier),
  status               TEXT NOT NULL,           -- active | past_due | canceled
  renews_at            TEXT,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  last_event_at        TEXT NOT NULL            -- an event older than this one no longer changes the status
);

CREATE TABLE invoices (
  id           TEXT PRIMARY KEY,                -- the provider's invoice ID
  account_id   INTEGER NOT NULL REFERENCES accounts(id),
  amount_cents INTEGER NOT NULL,
  currency     TEXT NOT NULL,
  status       TEXT NOT NULL,                   -- paid | refunded | failed
  issued_at    TEXT NOT NULL,
  pdf_url      TEXT
);
CREATE INDEX invoices_account ON invoices (account_id, issued_at);
