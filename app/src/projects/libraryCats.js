// Project folders, shared by the dev-server plugin (library.mjs) and the browser folder picker (T-07-04):
// the category of each file and the shelf's { roots, files } shape. Pure, no Node modules.

// Category = origin of the import file. XER exports of PSPLIB instances keep the
// instance name (j301_1.xer) or sit in a PSPLIB / PlanLab dataset folder.
const PSPLIB_XER = /(^|\/)(psplib|planlab|sm_and_xer)[^/]*\/|(^|\/)j\d+_\d+[^/]*$/i;
const EXCEL = new Set(['xlsx', 'xlsm', 'xlsb', 'xls', 'csv']);
export function categorize(rel) {
  const name = rel.split('/').pop();
  const ext = name.includes('.') && !/^\.[^.]*$/.test(name) ? name.split('.').pop().toLowerCase() : '';
  if (ext === 'sm') return 'psplib';
  if (ext === 'xer') return PSPLIB_XER.test(rel) ? 'psplib' : 'p6';
  if (EXCEL.has(ext)) return 'excel';
  if (ext === 'json' || ext === 'sprj') return 'spider';
  return 'other';
}

// The same categories for a saved project, read from the import kind its creator stamped ('XER import', 'SPJ import', ...).
// Templates, blanks, AI-built and MS Project imports are 'other'.
const KIND_CAT = { XER: 'p6', P6XML: 'p6', XLSX: 'excel', CSV: 'excel', SPJ: 'spider', SM: 'psplib' };
export const projectCat = (p) => KIND_CAT[(/^(\w+) import$/.exec((p && p.industry) || '') || [])[1]] || 'other';

// Same folder whatever the slashes or case (Windows paths typed by hand vs resolved by the server).
const pathKey = (p) => String(p).trim().replace(/[\\/]+/g, '/').replace(/\/$/, '').toLowerCase();
export const samePath = (a, b) => !!a && !!b && pathKey(a) === pathKey(b);

export const TOP = '(top folder)';

// { roots: [{ dir }], files: [{ root, rel, size, mtime, cat }] } → files with id, name and the folder label.
export function shapeLibrary(m) {
  const many = m.roots.length > 1;
  const files = m.files.map(f => {
    const i = f.rel.lastIndexOf('/');
    const base = m.roots[f.root].dir.split(/[\\/]/).pop();
    return { ...f, id: f.root + ':' + f.rel, name: f.rel.slice(i + 1), dir: (many ? base + ' / ' : '') + (i < 0 ? TOP : f.rel.slice(0, i)) };
  });
  return { roots: m.roots, files };
}

// A folder picked in the browser: entries = [{ rel, size, mtime, file }] relative to the picked folder.
// Dot files (.DS_Store, macOS ._ forks) are counted as hidden, as the dev server does.
export function pickedLibrary(dir, entries) {
  const hidden = entries.filter(e => e.rel.split('/').some(s => s.startsWith('.'))).length;
  const keep = entries.filter(e => !e.rel.split('/').some(s => s.startsWith('.')))
    .sort((a, b) => a.rel.localeCompare(b.rel, undefined, { numeric: true }));
  return shapeLibrary({
    roots: [{ dir, count: keep.length, hidden, picked: true }],
    files: keep.map(e => ({ root: 0, ...e, cat: categorize(e.rel) })),
  });
}

// <input webkitdirectory> gives "Picked/sub/a.xer" paths: the first segment is the folder name.
export function entriesFromInput(fileList) {
  const files = [...fileList];
  const dir = files.length ? files[0].webkitRelativePath.split('/')[0] : '';
  return { dir, entries: files.map(f => ({ rel: f.webkitRelativePath.split('/').slice(1).join('/'), size: f.size, mtime: f.lastModified, file: f })) };
}

// showDirectoryPicker() handle → entries (Chrome, Edge). Files are read only when opened.
export async function entriesFromHandle(handle, prefix = '', out = []) {
  for await (const h of handle.values()) {
    const rel = prefix + h.name;
    if (h.kind === 'directory') await entriesFromHandle(h, rel + '/', out);
    else { const f = await h.getFile(); out.push({ rel, size: f.size, mtime: f.lastModified, file: f }); }
  }
  return out;
}
