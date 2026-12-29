CREATE TABLE client_links (
  token TEXT PRIMARY KEY NOT NULL,
  org_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires BIGINT NOT NULL,
  html TEXT,
  comments TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX client_links_expires ON client_links(expires) WHERE html IS NOT NULL;
