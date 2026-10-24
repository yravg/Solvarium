-- PLG-060: the public extension store of the app (PRD 6.12, decisions 10.1 free only, 10.2 self-hosted, 10.4 the review queue needs an admin).
-- pub_authors: a signed-in user's author profile; verified is set by an instance admin only (never by the uploaded manifest).
-- pub_listings: one row per extension key, owned by the author who first submitted it; latest is NULL until a version is approved.
-- pub_submissions: every submitted version (manifest + files) with its review state. pub_installs / pub_ratings: one per organisation.
-- ext_packages.source = 'public' marks an org package installed from this store (the verified check of the F172 policy reads it).
CREATE TABLE pub_authors (
  user_id     TEXT PRIMARY KEY REFERENCES users(id),
  handle      TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  verified    INTEGER NOT NULL DEFAULT 0,
  verified_by TEXT,
  verified_at TEXT,
  created_at  TEXT NOT NULL
);
CREATE TABLE pub_listings (
  key        TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id),
  name       TEXT NOT NULL,
  category   TEXT,
  summary    TEXT,
  latest     TEXT,
  installs   INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE pub_submissions (
  id          INTEGER PRIMARY KEY,
  key         TEXT NOT NULL,
  version     TEXT NOT NULL,
  user_id     TEXT NOT NULL REFERENCES users(id),
  manifest    TEXT NOT NULL,
  files       TEXT NOT NULL,
  size        INTEGER NOT NULL,
  notes       TEXT,
  checks      TEXT,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reason      TEXT,
  reviewed_by TEXT,
  reviewed_at TEXT,
  created_at  TEXT NOT NULL,
  UNIQUE (key, version)
);
CREATE INDEX pub_submissions_status ON pub_submissions (status, id);
CREATE TABLE pub_installs (
  key        TEXT NOT NULL,
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  version    TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  at         TEXT NOT NULL,
  PRIMARY KEY (key, account_id)
);
CREATE TABLE pub_ratings (
  key        TEXT NOT NULL,
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  user_id    TEXT NOT NULL,
  stars      INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
  body       TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (key, account_id)
);
ALTER TABLE ext_packages ADD COLUMN source TEXT;
