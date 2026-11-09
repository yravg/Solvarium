-- G42: one level of project folders. Membership is one row per project, so a project sits in one folder.
-- Deleting a folder is refused in the API while any row in project_folder_items points at it. Projects stay in the index.
CREATE TABLE project_folders (
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  id         TEXT NOT NULL,
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (account_id, id)
);
CREATE TABLE project_folder_items (
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  project_id TEXT NOT NULL,
  folder_id  TEXT NOT NULL,
  PRIMARY KEY (account_id, project_id)
);
