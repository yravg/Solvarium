// Project folders: the dev/preview server lists every file under the folders
// named in app/library.local.json ({ "folders": ["C:/…", …] }, gitignored;
// default AIRL_P6_DIR) and streams one on open. Files are read in place and
// never copied into the repo; a static build has no /api, so the Projects
// tab offers "Pick a folder" there instead (src/projects/libraryCats.js).
import { existsSync, readFileSync, writeFileSync, statSync, createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { P6_DIR } from './scripts/fixtures.mjs';
import { timingSafeEqual } from 'node:crypto';
import { isLocalRequest } from './localRequest.mjs';

const LOCAL = new URL('./library.local.json', import.meta.url);

// SCHEDMATE_LIBRARY_DIR (deploy/serve.mjs, a mounted folder): one or more folders separated by the OS path delimiter.
// It wins over library.local.json and the AIRL_P6_DIR default, so a deployed container lists only what was mounted.
export function libraryFolders(local = LOCAL) {
  const fromEnv = (process.env.SCHEDMATE_LIBRARY_DIR || '').split(path.delimiter).map(f => f.trim()).filter(Boolean);
  if (fromEnv.length) return fromEnv.map(f => path.resolve(f));
  const cfg = existsSync(local) ? JSON.parse(readFileSync(local, 'utf8')) : {};
  return (Array.isArray(cfg.folders) && cfg.folders.length ? cfg.folders : [P6_DIR]).map(f => path.resolve(f));
}

// Add a folder to library.local.json (Add storage, + Add folder). Refused when SCHEDMATE_LIBRARY_DIR fixes the list (a deployed container).
// -> { dir } | { error: 'fixed' | 'path' | 'missing' }
export function addLibraryFolder(dir, local = LOCAL) {
  if ((process.env.SCHEDMATE_LIBRARY_DIR || '').trim()) return { error: 'fixed' };
  const raw = String(dir || '').trim().replace(/^"(.*)"$/, '$1');
  if (!raw || !path.isAbsolute(raw)) return { error: 'path' };
  const full = path.resolve(raw);
  try { if (!statSync(full).isDirectory()) return { error: 'missing' }; } catch { return { error: 'missing' }; }
  const now = libraryFolders(local), same = (a) => a.toLowerCase() === full.toLowerCase();
  if (!now.some(same)) writeFileSync(local, JSON.stringify({ ...(existsSync(local) ? JSON.parse(readFileSync(local, 'utf8')) : {}), folders: [...now, full] }, null, 2) + '\n');
  return { dir: now.find(same) || full };
}

// The Windows folder / file dialog of this computer (Spider's Select button): the browser cannot give a full path, the server can.
// ponytail: FolderBrowserDialog of Windows PowerShell 5.1 (tree view); the Explorer-style IFileDialog needs a COM shim.
const PICK = {
  folder: "$d=New-Object System.Windows.Forms.FolderBrowserDialog;$d.ShowNewFolderButton=$false;$d.Description='Path to files';if($env:PICK_AT){$d.SelectedPath=$env:PICK_AT};if($d.ShowDialog($o) -eq 'OK'){[Console]::Out.Write($d.SelectedPath)}",
  file: "$d=New-Object System.Windows.Forms.OpenFileDialog;$d.Filter='Schedules|*.slv;*.yrm;*.xer;*.sprj;*.json;*.xlsx;*.xlsm;*.xml;*.p6xml;*.sm;*.csv|All files|*.*';if($env:PICK_AT){$d.InitialDirectory=$env:PICK_AT};if($d.ShowDialog($o) -eq 'OK'){[Console]::Out.Write($d.FileName)}",
};
let picking = false;
export function pickPath(kind, at) {
  if (process.platform !== 'win32' || !PICK[kind]) return Promise.resolve({ error: 'unsupported' });
  if (picking) return Promise.resolve({ error: 'busy' });
  picking = true;
  const ps = '[Console]::OutputEncoding=[Text.Encoding]::UTF8;Add-Type -AssemblyName System.Windows.Forms;$o=New-Object System.Windows.Forms.Form -Property @{TopMost=$true;ShowInTaskbar=$false};' + PICK[kind];
  return new Promise((done) => execFile('powershell.exe', ['-NoProfile', '-STA', '-Command', ps], { env: { ...process.env, PICK_AT: String(at || '') }, windowsHide: true, encoding: 'utf8' }, (err, out) => {
    picking = false;
    done(err ? { error: 'failed' } : { path: String(out || '').trim() }); // '' = cancelled
  }));
}

// Only this computer may open a dialog on its screen or change its folder list: loopback peer, no proxy header, loopback Host.
const isLocal = isLocalRequest;
const privateIp = (ip) => {
  const a = String(ip || '').trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/^::ffff:/, '');
  if (/^\d+\.\d+\.\d+\.\d+$/.test(a)) { const [x, y] = a.split('.').map(Number); return x === 127 || x === 10 || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168); }
  return a === '::1' || /^f[cd]/.test(a);
};
export function libraryReadAllowed(req, env = process.env) {
  if (env.SCHEDMATE_ADMIN_TOKEN) {
    const got = Buffer.from(String((req.headers && req.headers['x-schedmate-admin-token']) || '')), want = Buffer.from(env.SCHEDMATE_ADMIN_TOKEN);
    return got.length === want.length && timingSafeEqual(got, want);
  }
  if (env.SCHEDMATE_FRONT_AUTH === 'accounts') return !!(req.headers && (req.headers['x-solv-admin'] === '1' || req.headers['x-solv-library'] === '1'));
  if (env.SCHEDMATE_FRONT_AUTH === 'on') return true;
  const xff = String((req.headers && req.headers['x-forwarded-for']) || '').split(',').map(s => s.trim()).filter(Boolean);
  const peer = (req.socket && req.socket.remoteAddress) || '';
  if (!xff.length) return env.SCHEDMATE_DIRECT_PRIVATE === '1' ? privateIp(peer) : (!peer || isLocal(req));
  return privateIp(xff[xff.length - 1]) && (!peer || privateIp(peer));
}
const readJson = (req) => new Promise((ok) => { let b = ''; req.on('data', c => { b += c; if (b.length > 8192) req.destroy(); }); req.on('end', () => { try { ok(JSON.parse(b || '{}')); } catch { ok({}); } }); });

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
  const json = (j) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(j)); };
  const json_or_404 = (r) => { r.statusCode = 404; r.setHeader('Content-Type', 'application/json'); r.end(JSON.stringify({ error: 'folder library is off on this server' })); };
  if (url.pathname === '/api/library/pick' || url.pathname === '/api/library/folders') {
    if (req.method !== 'POST') return fail(405, '');
    if (!isLocal(req)) return fail(403, 'only from this computer');
    readJson(req).then(b => (url.pathname === '/api/library/pick' ? pickPath(b.kind, b.at) : addLibraryFolder(b.dir))).then(json, e => fail(500, e.message));
    return;
  }
  if (!libraryReadAllowed(req)) {
    return json_or_404(res);
  }
  if (url.pathname === '/api/library') {
    listLibrary().then(json, e => fail(500, e.message));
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
