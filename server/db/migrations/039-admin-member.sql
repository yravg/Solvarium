-- G43: last sign-in, per-organisation deactivation, and the OIDC client secret.
-- The secret is write-only: API responses never select it back. Blank on a later save keeps the stored value.
ALTER TABLE users ADD COLUMN last_login_at TEXT;
ALTER TABLE members ADD COLUMN deactivated_at TEXT;
ALTER TABLE sso_config ADD COLUMN client_secret TEXT;
