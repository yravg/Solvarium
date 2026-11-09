// One level of project folders (G42). The local store and the server both use this name check.
// A folder share writes the same per-project grant the single-project share writes. Deleting a folder never deletes projects.

export function folderName(raw) {
  if (typeof raw !== 'string') throw new Error('Folder name must be 1 to 80 characters.');
  if (/[\u0000-\u001f\u007f]/.test(raw)) throw new Error('Folder name cannot contain control characters.');
  const name = raw.trim();
  if (name.length < 1 || name.length > 80) throw new Error('Folder name must be 1 to 80 characters.');
  return name;
}

const foldersOf = (db) => { if (!Array.isArray(db.folders)) db.folders = []; return db.folders; };
const findFolder = (db, id) => foldersOf(db).find(x => String(x.id) === String(id)) || (() => { throw new Error('Folder not found'); })();
const findProject = (db, id) => (db.projects || []).find(x => String(x.id) === String(id)) || (() => { throw new Error('Project not found'); })();

export function createFolderRow(db, name, now) {
  const row = { id: ++db.seq, name: folderName(name), created_at: now, updated_at: now };
  foldersOf(db).push(row);
  return row;
}

export function renameFolderRow(db, id, name, now) {
  const f = findFolder(db, id);
  f.name = folderName(name);
  f.updated_at = now;
  return f;
}

export function deleteFolderRow(db, id) {
  const f = findFolder(db, id);
  if ((db.projects || []).some(p => String(p.folder_id) === String(f.id))) throw new Error('This folder still has projects. Move them out before deleting it.');
  db.folders = foldersOf(db).filter(x => x !== f);
  return true;
}

export function moveProjectRow(db, projectId, folderId, now) {
  const p = findProject(db, projectId);
  if (folderId == null || folderId === '') p.folder_id = null;
  else {
    const f = findFolder(db, folderId);
    p.folder_id = f.id;
    f.updated_at = now;
  }
  p.updated_at = now;
  return p;
}

// The same grant a single project share stores: project_access uses owner or grantee, not a folder role.
export function grantProject(db, projectId, grant = {}) {
  const p = findProject(db, projectId);
  const userId = String(grant.userId ?? grant.memberId ?? '');
  if (!userId) throw new Error('Name who to share with.');
  const role = grant.role === 'owner' ? 'owner' : 'grantee';
  const access = Array.isArray(p.access) ? p.access.slice() : [];
  if (grant.on === false) p.access = access.filter(a => !(a.userId === userId && a.role === 'grantee'));
  else p.access = access.some(a => a.userId === userId && a.role === role) ? access : [...access, { userId, role }];
  return p;
}

export function shareFolderRows(db, folderId, grant) {
  findFolder(db, folderId);
  const ids = (db.projects || []).filter(p => String(p.folder_id) === String(folderId)).map(p => p.id);
  for (const id of ids) grantProject(db, id, grant);
  return ids;
}

export function folderViews(db) {
  return foldersOf(db).map(f => ({ ...f, projectIds: (db.projects || []).filter(p => String(p.folder_id) === String(f.id)).map(p => p.id) }));
}

const inFolder = (p, f) => String(p.folder_id) === String(f.id) || (f.projectIds || []).map(String).includes(String(p.id));

// Folders first (newest modified), then projects that sit in none of them.
export function homeList(folders, projects) {
  const fs = [...(folders || [])].sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')) || String(b.id).localeCompare(String(a.id)));
  const list = projects || [];
  return {
    folders: fs.map(f => ({ ...f, projects: list.filter(p => inFolder(p, f)) })),
    loose: list.filter(p => !fs.some(f => inFolder(p, f))),
  };
}
