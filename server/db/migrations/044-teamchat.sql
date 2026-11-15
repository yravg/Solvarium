-- Team chat (docs/teams/PRD.md §9, ADR 0010, ADR 0011). One file for SQLite and PostgreSQL: every id is TEXT,
-- so there is no identity column and no dialect twin. The next number after 043-chat-sandbox.sql.
-- One team per project or contract (D1): unique (org_id, app, scope_ref), scope_ref is project:<id> or contract:<id>.
-- client_msg_id is unique per channel and author so a replayed outbox post returns the first row (PRD §15.4).
-- NULL client_msg_id is allowed more than once (a post typed online has none).
-- Role guest is on tc_channel_members now (PRD §14) so the first guest sprint does not alter this table.
-- tc_hosting holds the mode and the non-secret fields only (ADR 0011). Secrets stay outside this table.
-- tc_bridge_map is the later Microsoft Teams mapping (mode C2) and is empty in the first release.
CREATE TABLE tc_teams (
  id          TEXT PRIMARY KEY,
  org_id      INTEGER NOT NULL REFERENCES accounts(id),
  app         TEXT NOT NULL,
  scope_ref   TEXT NOT NULL,
  name        TEXT NOT NULL,
  archived_at TEXT,
  created_at  TEXT NOT NULL
);
CREATE UNIQUE INDEX tc_teams_scope ON tc_teams (org_id, app, scope_ref);
CREATE TABLE tc_channels (
  id          TEXT PRIMARY KEY,
  team_id     TEXT NOT NULL REFERENCES tc_teams(id),
  kind        TEXT NOT NULL CHECK (kind IN ('public', 'private', 'dm', 'gdm')),
  name        TEXT NOT NULL DEFAULT '',
  purpose     TEXT NOT NULL DEFAULT '',
  header      TEXT NOT NULL DEFAULT '',
  archived_at TEXT,
  created_by  TEXT REFERENCES users(id),
  created_at  TEXT NOT NULL
);
CREATE INDEX tc_channels_team ON tc_channels (team_id, id);
CREATE TABLE tc_channel_members (
  channel_id        TEXT NOT NULL REFERENCES tc_channels(id),
  user_id           TEXT NOT NULL REFERENCES users(id),
  role              TEXT NOT NULL CHECK (role IN ('member', 'admin', 'guest')),
  last_read_post_id TEXT,
  mention_count     INTEGER NOT NULL DEFAULT 0,
  notify_level      TEXT NOT NULL DEFAULT 'all' CHECK (notify_level IN ('all', 'mentions', 'none')),
  muted             INTEGER NOT NULL DEFAULT 0 CHECK (muted IN (0, 1)),
  PRIMARY KEY (channel_id, user_id)
);
CREATE INDEX tc_channel_members_user ON tc_channel_members (user_id, channel_id);
CREATE TABLE tc_posts (
  id            TEXT PRIMARY KEY,
  channel_id    TEXT NOT NULL REFERENCES tc_channels(id),
  user_id       TEXT REFERENCES users(id),
  root_id       TEXT REFERENCES tc_posts(id),
  body          TEXT NOT NULL DEFAULT '' CHECK (length(body) <= 4000),
  props         TEXT NOT NULL DEFAULT '{}',
  client_msg_id TEXT,
  edited_at     TEXT,
  deleted_at    TEXT,
  created_at    TEXT NOT NULL
);
CREATE INDEX tc_posts_channel_created ON tc_posts (channel_id, created_at);
CREATE INDEX tc_posts_root ON tc_posts (root_id);
CREATE UNIQUE INDEX tc_posts_client_msg ON tc_posts (channel_id, user_id, client_msg_id);
CREATE TABLE tc_thread_follow (
  root_id      TEXT NOT NULL REFERENCES tc_posts(id),
  user_id      TEXT NOT NULL REFERENCES users(id),
  following    INTEGER NOT NULL DEFAULT 1 CHECK (following IN (0, 1)),
  last_read_at TEXT,
  PRIMARY KEY (root_id, user_id)
);
CREATE TABLE tc_reactions (
  post_id TEXT NOT NULL REFERENCES tc_posts(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  emoji   TEXT NOT NULL,
  PRIMARY KEY (post_id, user_id, emoji)
);
CREATE TABLE tc_files (
  id          TEXT PRIMARY KEY,
  post_id     TEXT NOT NULL REFERENCES tc_posts(id),
  name        TEXT NOT NULL,
  mime        TEXT NOT NULL DEFAULT '',
  size        INTEGER NOT NULL CHECK (size >= 0),
  storage_key TEXT NOT NULL
);
CREATE TABLE tc_pins (
  post_id    TEXT PRIMARY KEY REFERENCES tc_posts(id),
  channel_id TEXT NOT NULL REFERENCES tc_channels(id),
  pinned_by  TEXT NOT NULL REFERENCES users(id)
);
CREATE TABLE tc_saves (
  post_id TEXT NOT NULL REFERENCES tc_posts(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  PRIMARY KEY (post_id, user_id)
);
CREATE TABLE tc_guests (
  id           TEXT PRIMARY KEY,
  org_id       INTEGER NOT NULL REFERENCES accounts(id),
  user_id      TEXT REFERENCES users(id),
  email        TEXT NOT NULL,
  external_org TEXT NOT NULL,
  invited_by   TEXT NOT NULL REFERENCES users(id),
  expires_at   TEXT NOT NULL,
  status       TEXT NOT NULL CHECK (status IN ('invited', 'active', 'expired', 'revoked')),
  created_at   TEXT NOT NULL
);
CREATE INDEX tc_guests_org ON tc_guests (org_id, status);
CREATE TABLE tc_push_subscriptions (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id),
  endpoint     TEXT NOT NULL UNIQUE,
  p256dh       TEXT NOT NULL,
  auth         TEXT NOT NULL,
  device_label TEXT NOT NULL DEFAULT '',
  user_agent   TEXT NOT NULL DEFAULT '',
  created_at   TEXT NOT NULL,
  last_ok_at   TEXT,
  revoked_at   TEXT
);
CREATE INDEX tc_push_subscriptions_user ON tc_push_subscriptions (user_id, created_at);
CREATE TABLE tc_hosting (
  org_id           INTEGER PRIMARY KEY REFERENCES accounts(id),
  mode             TEXT NOT NULL DEFAULT 'A' CHECK (mode IN ('A', 'B', 'C')),
  server_url       TEXT,
  key_fingerprint  TEXT,
  contract_version TEXT,
  entra_tenant     TEXT,
  c_storage        TEXT CHECK (c_storage IS NULL OR c_storage IN ('A', 'B')),
  updated_by       TEXT,
  updated_at       TEXT NOT NULL
);
CREATE TABLE tc_bridge_map (
  id           TEXT PRIMARY KEY,
  org_id       INTEGER NOT NULL REFERENCES accounts(id),
  local_kind   TEXT NOT NULL,
  local_id     TEXT NOT NULL,
  ms_team_id   TEXT,
  ms_target_id TEXT,
  direction    TEXT NOT NULL CHECK (direction IN ('notify', 'two-way')),
  UNIQUE (org_id, local_kind, local_id)
);
