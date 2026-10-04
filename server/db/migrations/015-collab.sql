-- Collaboration (COL-004, COL-006): comments on a schedule, an activity or an agent thread, with the members they mention,
-- and access requests that an owner approves or refuses. Both belong to one organisation (account_id).
CREATE TABLE comments (
  id         INTEGER PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  user_id    TEXT NOT NULL REFERENCES users(id),
  author     TEXT NOT NULL,
  project    TEXT NOT NULL,
  target     TEXT NOT NULL,                  -- 'schedule' | 'activity:<id>' | 'thread:<id>'
  parent_id  INTEGER,
  body       TEXT NOT NULL,
  mentions   TEXT NOT NULL DEFAULT '[]',     -- JSON array of member user ids
  created_at TEXT NOT NULL
);
CREATE INDEX comments_project ON comments (account_id, project, id);
CREATE TABLE access_requests (
  id         INTEGER PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  user_id    TEXT NOT NULL REFERENCES users(id),
  email      TEXT NOT NULL,
  role       TEXT NOT NULL CHECK (role IN ('editor', 'viewer')),
  note       TEXT NOT NULL DEFAULT '',
  status     TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'refused')),
  decided_by TEXT,
  created_at TEXT NOT NULL,
  decided_at TEXT
);
CREATE INDEX access_requests_account ON access_requests (account_id, status, id);
