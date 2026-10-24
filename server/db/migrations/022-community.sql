-- Community (COM-001, COM-005, COM-007; PRD docs/plans/extensions-community.prd.md 7.1): posts, comments, reactions, subscriptions,
-- reports, notifications and the per-user Test It switches. `app` is the tenant key (solvarium; Hub and Milestone later). A post with
-- org_id is a company post (members only); org_id NULL is the public community of the app. community_apps holds the account whose
-- audit trail records the moderation and status rows of public posts.
CREATE TABLE community_apps (
  app        TEXT PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES accounts(id)
);
CREATE TABLE community_posts (
  id           INTEGER PRIMARY KEY,
  app          TEXT NOT NULL,
  org_id       INTEGER REFERENCES accounts(id),
  channel      TEXT NOT NULL,
  type         TEXT NOT NULL,
  title        TEXT NOT NULL,
  body         TEXT NOT NULL,                 -- sanitised HTML
  status       TEXT NOT NULL DEFAULT '',      -- '' | Under review | Planned | In progress | Ready to test | Completed | Closed
  author_id    TEXT NOT NULL REFERENCES users(id),
  author       TEXT NOT NULL,
  company      TEXT,                          -- shown only when the poster turned it on (decision 10.8)
  card         TEXT,                          -- board card code (PLG-031, XLG-123) or a What's new entry id
  repro        TEXT,                          -- JSON repro pack (community/repro.js)
  ref          TEXT,                          -- system key, e.g. release:<id> for a Release notes post
  hidden       INTEGER NOT NULL DEFAULT 0,
  locked       INTEGER NOT NULL DEFAULT 0,
  merged_into  INTEGER,
  accepted_id  INTEGER,
  replies      INTEGER NOT NULL DEFAULT 0,
  staff_replied INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE INDEX community_posts_list ON community_posts (app, channel, id);
CREATE UNIQUE INDEX community_posts_ref ON community_posts (app, ref) WHERE ref IS NOT NULL;
CREATE TABLE community_comments (
  id         INTEGER PRIMARY KEY,
  post_id    INTEGER NOT NULL REFERENCES community_posts(id),
  parent_id  INTEGER,
  user_id    TEXT REFERENCES users(id),       -- NULL for a system comment
  author     TEXT NOT NULL,
  body       TEXT NOT NULL,
  mentions   TEXT NOT NULL DEFAULT '[]',
  system     INTEGER NOT NULL DEFAULT 0,
  staff      INTEGER NOT NULL DEFAULT 0,
  hidden     INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX community_comments_post ON community_comments (post_id, id);
CREATE INDEX community_comments_user ON community_comments (user_id, created_at);
CREATE TABLE community_reactions (
  post_id    INTEGER NOT NULL,
  comment_id INTEGER NOT NULL DEFAULT 0,      -- 0 = the post itself
  user_id    TEXT NOT NULL REFERENCES users(id),
  kind       TEXT NOT NULL CHECK (kind IN ('same', 'helpful')),
  PRIMARY KEY (post_id, comment_id, user_id, kind)
);
CREATE TABLE community_subscriptions (
  user_id    TEXT NOT NULL REFERENCES users(id),
  app        TEXT NOT NULL,
  target     TEXT NOT NULL,                   -- channel:<id> | post:<id>
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, app, target)
);
CREATE INDEX community_subscriptions_target ON community_subscriptions (app, target);
CREATE TABLE community_reports (
  id          INTEGER PRIMARY KEY,
  app         TEXT NOT NULL,
  post_id     INTEGER NOT NULL REFERENCES community_posts(id),
  comment_id  INTEGER,
  user_id     TEXT NOT NULL REFERENCES users(id),
  reason      TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  resolved_by TEXT,
  note        TEXT,
  created_at  TEXT NOT NULL,
  resolved_at TEXT
);
CREATE INDEX community_reports_app ON community_reports (app, status, id);
CREATE TABLE community_notifications (
  id         INTEGER PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id),
  app        TEXT NOT NULL,
  kind       TEXT NOT NULL,                   -- comment | mention | status | report | moderation
  post_id    INTEGER,
  text       TEXT NOT NULL,
  read_at    TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX community_notifications_user ON community_notifications (user_id, app, id);
CREATE TABLE community_switches (
  user_id    TEXT NOT NULL REFERENCES users(id),
  app        TEXT NOT NULL,
  feature    TEXT NOT NULL,
  at         TEXT NOT NULL,
  PRIMARY KEY (user_id, app, feature)
);
