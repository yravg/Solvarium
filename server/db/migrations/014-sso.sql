-- SSO (SEC-002): one OIDC identity provider per organisation, and the one-time login state of a sign-in in progress.
-- The client secret is not stored here (PKCE public client); the provider is trusted only through its issuer's discovery document.
CREATE TABLE sso_config (
  account_id   INTEGER PRIMARY KEY REFERENCES accounts(id),
  issuer       TEXT NOT NULL,
  client_id    TEXT NOT NULL,
  domains      TEXT NOT NULL,                 -- JSON array of allowed e-mail domains
  default_role TEXT NOT NULL CHECK (default_role IN ('editor', 'viewer')),
  enabled      INTEGER NOT NULL DEFAULT 1,
  updated_at   TEXT NOT NULL
);
CREATE TABLE sso_state (
  state      TEXT PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  verifier   TEXT NOT NULL,
  nonce      TEXT NOT NULL,
  redirect   TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
