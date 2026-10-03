// Project folders: the dev/preview server lists every file under the folders
// named in app/library.local.json ({ "folders": ["C:/…", …] }, gitignored;
// default AIRL_P6_DIR) and streams one on open. Files are read in place and
// never copied into the repo; a static build has no /api, so the Projects
// tab offers "Pick a folder" there instead (src/projects/libraryCats.js).
import { existsSync, readFileSync, createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { P6_DIR } from './scripts/fixtures.mjs';

const LOCAL = new URL('./library.local.json', import.meta.url);

// SCHEDMATE_LIBRARY_DIR (deploy/serve.mjs, a mounted folder): one or more folders separated by the OS path delimiter.
// It wins over library.local.json and the AIRL_P6_DIR default, so a deployed container lists only what was mounted.
export function libraryFolders() {
  const fromEnv = (process.env.SCHEDMATE_LIBRARY_DIR || '').split(path.delimiter).map(f => f.trim()).filter(Boolean);
  if (fromEnv.length) return fromEnv.map(f => path.resolve(f));
  const cfg = existsSync(LOCAL) ? JSON.parse(readFileSync(LOCAL, 'utf8')) : {};
  return (Array.isArray(cfg.folders) && cfg.folders.length ? cfg.folders : [P6_DIR]).map(f => path.resolve(f));
}

// Categories are shared with the browser folder picker (src/projects/libraryCats.js).
import { categorize } from './src/projects/libraryCats.js';
export { categorize };

// Dot files (.DS_Store, macOS ._ resource forks) are OS metadata, not schedules:
// counted in `hidden`, not listed.
async function walk(root, dir, out) {
  const entries = await readdir(dir, { withFileTypes: true });
  await Promise.all(entries.map(async (d) => {
    if (d.name.startsWith('.')) { out.hidden++; return; }
    const full = path.join(dir, d.name);
    if (d.isDirectory()) return walk(root, full, out);
    const s = await stat(full);
    if (s.isFile()) out.push({ rel: path.relative(root, full).split(path.sep).join('/'), size: s.size, mtime: s.mtimeMs });
  }));
}

export async function listLibrary() {
  const files = [];
  const roots = await Promise.all(libraryFolders().map(async (dir, root) => {
    const out = [];
    out.hidden = 0;
    try { await walk(dir, dir, out); } catch (e) { return { dir, error: e.code || e.message }; }
    out.sort((a, b) => a.rel.localeCompare(b.rel, undefined, { numeric: true }));
    for (const f of out) files.push({ root, ...f, cat: categorize(f.rel) });
    return { dir, count: out.length, hidden: out.hidden };
  }));
  return { roots, files };
}

// Only paths inside a configured folder resolve; ../ escapes return null.
export function resolveLibraryFile(root, rel) {
  const base = libraryFolders()[Number(root)];
  if (!base || !rel) return null;
  const full = path.resolve(base, rel);
  return full.startsWith(base + path.sep) && existsSync(full) ? full : null;
}

function serve(req, res, next) {
  const url = new URL(req.url, 'http://local');
  if (!url.pathname.startsWith('/api/library')) return next();
  if (req.headers['sec-fetch-site'] === 'cross-site') { res.statusCode = 403; return res.end(); }
  const fail = (code, msg) => { res.statusCode = code; res.end(msg); };
  if (url.pathname === '/api/library') {
    listLibrary().then(j => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(j)); }, e => fail(500, e.message));
    return;
  }
  if (url.pathname === '/api/library/file') {
    const full = resolveLibraryFile(url.searchParams.get('root'), url.searchParams.get('rel'));
    if (!full) return fail(404, 'not in a library folder');
    res.setHeader('Content-Type', 'application/octet-stream');
    createReadStream(full).on('error', e => fail(500, e.message)).pipe(res);
    return;
  }
  fail(404, '');
}

export const folderLibrary = {
  name: 'folder-library',
  configureServer(s) { s.middlewares.use(serve); },
  configurePreviewServer(s) { s.middlewares.use(serve); },
};
