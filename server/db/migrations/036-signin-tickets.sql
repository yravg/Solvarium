-- One-time sign-in tickets for the Solvarium -> Milestone hand-off (docs/plans/gridcraft-shared-signin.md).
-- Only the ticket id is kept, to refuse a second use; the ticket itself is never stored. Rows are purged a few minutes after expiry.
CREATE TABLE signin_tickets (
  jti        TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL
);
