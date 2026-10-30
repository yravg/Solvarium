-- Password reset links (one live link per request; Google-only accounts may set a first password this way).
-- Stored hashed like every other token, 60 minutes, one use.
CREATE TABLE password_resets (
  token_hash TEXT PRIMARY KEY,
  email      TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at    TEXT
);
CREATE INDEX password_resets_email ON password_resets (email);
