CREATE TABLE review_links (
  id TEXT PRIMARY KEY NOT NULL,
  org_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  domain TEXT NOT NULL,
  pages TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  expires TEXT NOT NULL,
  created TEXT NOT NULL
);
CREATE INDEX review_links_owner ON review_links(owner, org_id, created);
CREATE INDEX review_links_expiry ON review_links(expires);
CREATE TABLE review_verified (
  token_hash TEXT PRIMARY KEY NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
  email TEXT NOT NULL,
  expires TEXT NOT NULL
);
CREATE INDEX review_verified_expiry ON review_verified(expires);
