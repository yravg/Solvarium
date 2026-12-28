// One level of project folders (G42). The local store and the server both use this name check.
// A folder share writes the same per-project grant the single-project share writes. Deleting a folder never deletes projects.

export interface FolderRow {
  id: number | string;
  name: string;
  created_at?: string | number;
  updated_at?: string | number;
  projectIds?: Array<number | string>;
  [key: string]: unknown;
}

export interface ProjectAccessGrant {
  userId: string;
  role: 'owner' | 'grantee';
}

export interface FolderProjectRow {
  id: number | string;
  folder_id?: number | string | null;
  updated_at?: string | number;
  access?: ProjectAccessGrant[];
  [key: string]: unknown;
}

export interface FolderDb {
  seq: number;
  folders?: FolderRow[];
  projects?: FolderProjectRow[];
}

export interface GrantInput {
  userId?: string | number;
  memberId?: string | number;
  role?: string;
  on?: boolean;
}

export interface FolderView extends FolderRow {
  projectIds: Array<number | string>;
}

export interface HomeFolderGroup<P extends FolderProjectRow = FolderProjectRow> extends FolderRow {
  projects: P[];
}

export interface HomeListResult<P extends FolderProjectRow = FolderProjectRow> {
  folders: HomeFolderGroup<P>[];
  loose: P[];
}

export function folderName(raw: unknown): string {
  if (typeof raw !== 'string') throw new Error('Folder name must be 1 to 80 characters.');
  if (/[\u0000-\u001f\u007f]/.test(raw)) throw new Error('Folder name cannot contain control characters.');
  const name = raw.trim();
  if (name.length < 1 || name.length > 80) throw new Error('Folder name must be 1 to 80 characters.');
  return name;
}

const foldersOf = (db: FolderDb): FolderRow[] => { if (!Array.isArray(db.folders)) db.folders = []; return db.folders; };
const findFolder = (db: FolderDb, id: number | string): FolderRow => foldersOf(db).find(x => String(x.id) === String(id)) || (() => { throw new Error('Folder not found'); })();
const findProject = (db: FolderDb, id: number | string): FolderProjectRow => (db.projects || []).find(x => String(x.id) === String(id)) || (() => { throw new Error('Project not found'); })();

export function createFolderRow(db: FolderDb, name: unknown, now: string | number): FolderRow {
  const row: FolderRow = { id: ++db.seq, name: folderName(name), created_at: now, updated_at: now };
  foldersOf(db).push(row);
  return row;
}

export function renameFolderRow(db: FolderDb, id: number | string, name: unknown, now: string | number): FolderRow {
  const f = findFolder(db, id);
  f.name = folderName(name);
  f.updated_at = now;
  return f;
}

export function deleteFolderRow(db: FolderDb, id: number | string): boolean {
  const f = findFolder(db, id);
  if ((db.projects || []).some(p => String(p.folder_id) === String(f.id))) throw new Error('This folder still has projects. Move them out before deleting it.');
  db.folders = foldersOf(db).filter(x => x !== f);
  return true;
}

export function moveProjectRow(db: FolderDb, projectId: number | string, folderId: number | string | null | undefined, now: string | number): FolderProjectRow {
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
export function grantProject(db: FolderDb, projectId: number | string, grant: GrantInput = {}): FolderProjectRow {
  const p = findProject(db, projectId);
  const userId = String(grant.userId ?? grant.memberId ?? '');
  if (!userId) throw new Error('Name who to share with.');
  const role: 'owner' | 'grantee' = grant.role === 'owner' ? 'owner' : 'grantee';
  const access = Array.isArray(p.access) ? p.access.slice() : [];
  if (grant.on === false) p.access = access.filter(a => !(a.userId === userId && a.role === 'grantee'));
  else p.access = access.some(a => a.userId === userId && a.role === role) ? access : [...access, { userId, role }];
  return p;
}

export function shareFolderRows(db: FolderDb, folderId: number | string, grant: GrantInput): Array<number | string> {
  findFolder(db, folderId);
  const ids = (db.projects || []).filter(p => String(p.folder_id) === String(folderId)).map(p => p.id);
  for (const id of ids) grantProject(db, id, grant);
  return ids;
}

export function folderViews(db: FolderDb): FolderView[] {
  return foldersOf(db).map(f => ({ ...f, projectIds: (db.projects || []).filter(p => String(p.folder_id) === String(f.id)).map(p => p.id) }));
}

const inFolder = (p: FolderProjectRow, f: FolderRow): boolean => String(p.folder_id) === String(f.id) || (f.projectIds || []).map(String).includes(String(p.id));

// Folders first (newest modified), then projects that sit in none of them.
export function homeList<P extends FolderProjectRow = FolderProjectRow>(folders: FolderRow[] | null | undefined, projects: P[] | null | undefined): HomeListResult<P> {
  const fs = [...(folders || [])].sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')) || String(b.id).localeCompare(String(a.id)));
  const list = projects || [];
  return {
    folders: fs.map(f => ({ ...f, projects: list.filter(p => inFolder(p, f)) })),
    loose: list.filter(p => !fs.some(f => inFolder(p, f))),
  };
}
