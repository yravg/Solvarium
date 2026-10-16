// Storages (Spider help: Storage, Storage properties, Projects and documents window). A storage is a named place that holds projects; storages nest (any storage can hold
// others), can be reordered, hidden (and restored) or deleted for good, and one of them is where every new project goes.
//   record          { v: 1, list: [{ id, name, path, parent, hidden, lazy }], defaultProjects, closeAuto }   (kept in this browser: airl.storages.v1)
//   a project       carries `storage` (a storage id; empty = the root "My projects")
//   path            the folder the storage stands for, shown and kept as text; this app does not read it (files come in through Project folders and Import)
// ASSUMED (the help does not say): hiding a storage hides what is inside it; restoring one shows its contents again; deleting a storage moves its projects to the root, never deletes them;
// "Default storage for reference books / reports" is not offered: books and reports are saved inside the project version here, not in storage files.
// Pure; load / save at the bottom touch localStorage, wrapped in try / catch.
export const KEY = 'airl.storages.v1';
export const MAX = 200;
export const emptyRecord = () => ({ v: 1, list: [], defaultProjects: '', closeAuto: true });

const str = (v) => String(v == null ? '' : v).trim();
export function normalize(x) {
  const r = x && typeof x === 'object' ? x : {}, ids = new Set(), list = [];
  for (const s of Array.isArray(r.list) ? r.list.slice(0, MAX) : []) {
    if (!s || typeof s !== 'object' || !str(s.id) || ids.has(str(s.id)) || !str(s.name)) continue;
    ids.add(str(s.id));
    list.push({ id: str(s.id), name: str(s.name), path: str(s.path), parent: str(s.parent), hidden: !!s.hidden, lazy: !!s.lazy });
  }
  for (const s of list) if (s.parent && (!ids.has(s.parent) || s.parent === s.id)) s.parent = '';
  const def = str(r.defaultProjects);
  return { v: 1, list, defaultProjects: list.some(s => s.id === def && !s.hidden) ? def : '', closeAuto: r.closeAuto !== false };
}

const kids = (rec, parent) => rec.list.filter(s => s.parent === (parent || ''));
const byId = (rec, id) => rec.list.find(s => s.id === id);
const subtree = (rec, id) => { const out = [id]; for (const k of kids(rec, id)) out.push(...subtree(rec, k.id)); return out; };
const taken = (rec, parent, name, except) => kids(rec, parent).some(s => s.id !== except && s.name.toLowerCase() === name.toLowerCase());
const nextId = (rec) => { let n = rec.list.reduce((m, s) => Math.max(m, Number(String(s.id).slice(1)) || 0), 0) + 1; return 's' + n; };

/** o = { name, path, lazy, makeDefault, under: id of the current storage or '', lower: true -> inside `under`, false -> next to it } -> { rec, id } | { error: 'name' | 'dup' | 'full' | 'unknown' } */
export function addStorage(rec, o) {
  const r = normalize(rec), name = str(o && o.name);
  if (!name) return { error: 'name' };
  if (r.list.length >= MAX) return { error: 'full' };
  const cur = o.under ? byId(r, o.under) : null;
  if (o.under && !cur) return { error: 'unknown' };
  const parent = cur ? (o.lower ? cur.id : cur.parent) : '';
  if (taken(r, parent, name)) return { error: 'dup' };
  const id = nextId(r), s = { id, name, path: str(o.path), parent, hidden: false, lazy: !!o.lazy };
  // placed after the whole block of the current storage (next to it, or as its last child), so every storage and what it holds stay together in the list
  const at = cur ? r.list.indexOf(cur) + subtree(r, cur.id).length : r.list.length;
  const list = [...r.list.slice(0, at), s, ...r.list.slice(at)];
  return { rec: { ...r, list, defaultProjects: o.makeDefault ? id : r.defaultProjects }, id };
}

/** patch = { name, path, lazy, makeDefault } -> { rec } | { error } ; makeDefault false on the default storage clears nothing (a default must be moved to another storage first) */
export function editStorage(rec, id, patch) {
  const r = normalize(rec), s = byId(r, id);
  if (!s) return { error: 'unknown' };
  const name = patch.name != null ? str(patch.name) : s.name;
  if (!name) return { error: 'name' };
  if (taken(r, s.parent, name, id)) return { error: 'dup' };
  const list = r.list.map(x => (x.id === id ? { ...x, name, path: patch.path != null ? str(patch.path) : x.path, lazy: patch.lazy != null ? !!patch.lazy : x.lazy } : x));
  return { rec: { ...r, list, defaultProjects: patch.makeDefault ? id : r.defaultProjects } };
}

/** the default storage, or anything holding it, cannot be hidden: set another one first */
export function hideStorage(rec, id) {
  const r = normalize(rec), s = byId(r, id);
  if (!s) return { error: 'unknown' };
  if (r.defaultProjects && subtree(r, id).includes(r.defaultProjects)) return { error: 'default' };
  const ids = new Set(subtree(r, id));
  return { rec: { ...r, list: r.list.map(x => (ids.has(x.id) ? { ...x, hidden: true } : x)) } };
}
export function restoreStorage(rec, id) {
  const r = normalize(rec), s = byId(r, id);
  if (!s) return { error: 'unknown' };
  const ids = new Set(subtree(r, id));
  // a hidden storage can only come back inside a visible parent: its parents come back with it
  for (let p = s.parent; p; p = (byId(r, p) || {}).parent) ids.add(p);
  return { rec: { ...r, list: r.list.map(x => (ids.has(x.id) ? { ...x, hidden: false } : x)) } };
}
/** only a hidden storage is deleted for good (the second click of the help); -> { rec, removed: [ids] } | { error: 'notHidden' | 'unknown' } */
export function deleteStorage(rec, id) {
  const r = normalize(rec), s = byId(r, id);
  if (!s) return { error: 'unknown' };
  if (!s.hidden) return { error: 'notHidden' };
  const gone = new Set(subtree(r, id));
  return { rec: { ...r, list: r.list.filter(x => !gone.has(x.id)) }, removed: [...gone] };
}

/** dir: 'up' | 'down' among the siblings; 'right' = one level down (into the sibling above); 'left' = one level up (after its parent) -> { rec } | { error: 'edge' | 'dup' | 'unknown' } */
export function moveStorage(rec, id, dir) {
  const r = normalize(rec), s = byId(r, id);
  if (!s) return { error: 'unknown' };
  const sib = kids(r, s.parent), i = sib.findIndex(x => x.id === id);
  const block = (x) => r.list.filter(y => subtree(r, x.id).includes(y.id));
  const without = (ids) => r.list.filter(x => !ids.includes(x.id));
  const insertAfter = (base, ids, items) => { const at = base.findIndex(x => x.id === ids) + 1; return [...base.slice(0, at), ...items, ...base.slice(at)]; };
  if (dir === 'up' || dir === 'down') {
    const j = dir === 'up' ? i - 1 : i + 1;
    if (j < 0 || j >= sib.length) return { error: 'edge' };
    const other = sib[j], mine = block(s), theirs = block(other), base = without(mine.map(x => x.id));
    // up: before the sibling above; down: after the whole block of the sibling below
    const list = dir === 'up' ? [...base.slice(0, base.findIndex(x => x.id === other.id)), ...mine, ...base.slice(base.findIndex(x => x.id === other.id))]
      : insertAfter(base, theirs[theirs.length - 1].id, mine);
    return { rec: { ...r, list } };
  }
  if (dir === 'right') {
    if (i < 1) return { error: 'edge' };
    const up = sib[i - 1];
    if (taken(r, up.id, s.name)) return { error: 'dup' };
    const mine = block(s), base = without(mine.map(x => x.id)), last = block(up).filter(x => !mine.includes(x)).pop();
    const moved = mine.map(x => (x.id === id ? { ...x, parent: up.id } : x));
    return { rec: { ...r, list: insertAfter(base, last.id, moved) } };
  }
  if (dir === 'left') {
    if (!s.parent) return { error: 'edge' };
    const par = byId(r, s.parent);
    if (taken(r, par.parent, s.name)) return { error: 'dup' };
    const mine = block(s), base = without(mine.map(x => x.id)), last = block(par).filter(x => !mine.includes(x)).pop();
    const moved = mine.map(x => (x.id === id ? { ...x, parent: par.parent } : x));
    return { rec: { ...r, list: insertAfter(base, last.id, moved) } };
  }
  return { error: 'unknown' };
}

/** the flat tree for drawing: [{ id, name, path, depth, hidden, lazy, isDefault }]; hidden ones only when showHidden */
export function rows(rec, { showHidden = false } = {}) {
  const r = normalize(rec), out = [];
  const walk = (parent, depth) => { for (const s of kids(r, parent)) { if (s.hidden && !showHidden) continue; out.push({ ...s, depth, isDefault: s.id === r.defaultProjects }); walk(s.id, depth + 1); } };
  walk('', 0);
  return out;
}
/** the storage a project is in: its own id when that storage is shown, else '' (the root) */
export const storageOf = (rec, project) => { const r = normalize(rec), s = project && byId(r, project.storage); return s && !s.hidden ? s.id : ''; };
/** the id new projects are saved in ('' = the root) */
export const defaultId = (rec) => normalize(rec).defaultProjects;

export function load() {
  try { return normalize(JSON.parse(localStorage.getItem(KEY))); } catch { return emptyRecord(); }
}
export function save(rec) {
  try { localStorage.setItem(KEY, JSON.stringify(normalize(rec))); return true; } catch { return false; }
}
