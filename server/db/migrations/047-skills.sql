-- Skills (F206, port of Clausarium F306): each user's own skills and skill-list settings (Auto / Manual mode, switched-off ids,
-- groups, last used dates). One file for SQLite and PostgreSQL. prefs_json holds the JSON text the server wrote after cleaning.
CREATE TABLE user_skills (
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id          TEXT NOT NULL,
  name        TEXT NOT NULL,
  description TEXT NOT NULL,
  body        TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE TABLE user_skill_prefs (
  user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  prefs_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
