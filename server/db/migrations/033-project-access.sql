-- Per-project access (T-10-02, login-page roadmap step 5): an account opens only the demo projects and the projects it
-- owns or was granted. project_id is the row id in the organisation's project index (records kind 'project', id 'index').
-- One 'owner' row per project (its creator); 'grantee' rows are added and removed by the owner or an instance admin.
-- A project with no owner row (written before this table) is open to the organisation's owners and instance admins.
CREATE TABLE project_access (
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  project_id TEXT NOT NULL,
  user_id    TEXT NOT NULL REFERENCES users(id),
  role       TEXT NOT NULL CHECK (role IN ('owner', 'grantee')),
  granted_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  PRIMARY KEY (account_id, project_id, user_id)
);
