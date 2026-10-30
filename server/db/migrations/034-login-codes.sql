-- Six-digit sign-in codes, the default way in (the e-mailed link stays as the second way).
-- One live code per e-mail: a new request replaces it. Stored hashed like every other token; the row is
-- deleted after a successful sign-in, and 5 wrong tries burn it (server/auth.mjs CODE_TRIES).
CREATE TABLE login_codes (
  email      TEXT PRIMARY KEY,
  code_hash  TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts   INTEGER NOT NULL DEFAULT 0
);
