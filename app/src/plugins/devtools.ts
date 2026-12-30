// PLG-023: the working copies of Dev Tools (F170, PRD 6.9 / 6.11). A working copy is `{ manifest, files: { path: text } }` of an extension
// being built; it lives on this computer only (localStorage `airl.x.dev.v1`), runs only in the sandbox, and becomes something others can run
// only through Create version (semver bump, notes, manifest check, static scan, a .solx). Every save keeps a snapshot (History, newest 20).
// Pure apart from the storage it is given; node tests drive it with an in-memory storage.
//
//   newExtension({ key, name, author })      -> working copy with one window (board/index.html + app.js + style.css)
//   fromRecord(record)                       -> working copy of an installed record (text files only)
//   listCopies(st) / getCopy(st, key) / saveCopy(st, copy, label) / removeCopy(st, key) / historyOf(st, key)
//   treeOf(copy)                             -> [{ group: 'windows'|'commands'|'engine'|'assets', items: [{ kind, id, label, file }] }]
//   addItem(copy, kind, id)                  -> copy with a new window / js command / spider-script command / engine rule / asset file
//   setPlacements(copy, kind, id, list)      -> copy with that window's or command's placements replaced
//   checkCopy(copy)                          -> { ok, errors, scan }   the manifest validator and the static scan, as Create version sees them
//   bumpVersion(v, part)                     -> '1.2.0' -> '1.3.0' (part major | minor | patch)
//   createVersion(copy, { part, notes })     -> { ok, errors, scan, manifest, files (bytes), bytes (.solx) }
//   diffCopies(before, after)                -> [{ path, status: 'added'|'removed'|'changed', lines: [{ t: ' '|'+'|'-', x }] }]
//   aiContext(copy, which, file)             -> the Copy AI context text: 'guide' | 'file' (guide + one file) | 'all' (guide + whole extension)
//   recordOfCopy(copy)                       -> an installed-record shape { key, version, enabled, manifest, files (bytes) } for the frame / kit
//   SANDBOX_SOURCES / sandboxProject(source, { project, E }) -> the project a sandbox clones: the open version or a demo (PRD 6.9)
//   badgesOf(copy, { installed, company })   -> the tree badges: development, deployed <v>, upstream <v> (an installed / company version newer than the copy's base)
//   bridgeStats(log)                         -> [{ method, n, fails, avgMs, maxMs }] of the console's bridge calls, most called first
import { validateManifest, isSemver, isKey } from './manifest.ts';
import { scanPackage } from './scan.ts';
import { writeSolx } from './solx.ts';
import { aiGuide } from './schema.ts';

export interface WorkingCopy {
  manifest: { key: string; name: string; version: string; scopes?: string[]; [k: string]: any };
  files: Record<string, any>;
  base?: string;
  savedAt?: string;
  [k: string]: any;
}

export interface DiffLine {
  t: ' ' | '+' | '-';
  x: string;
}

export interface CopyFileDiff {
  path: string;
  status: 'added' | 'removed' | 'changed';
  lines: DiffLine[];
}

export const DEV_KEY = 'airl.x.dev.v1';
export const HISTORY_MAX = 20;
const enc = (s: string) => new TextEncoder().encode(s), dec = (b: Uint8Array | string) => (typeof b === 'string' ? b : new TextDecoder().decode(b));
const TEXT = /\.(m?js|html?|css|json|md|txt|svg|spd|csv)$/i;
const load = (st: Pick<Storage, 'getItem'>): { copies: Record<string, WorkingCopy>; history: Record<string, any[]> } => { try { const o = JSON.parse(st.getItem(DEV_KEY) || 'null'); return o && typeof o === 'object' ? { copies: o.copies || {}, history: o.history || {} } : { copies: {}, history: {} }; } catch { return { copies: {}, history: {} }; } };
const store = (st: Pick<Storage, 'setItem'>, o: unknown) => { st.setItem(DEV_KEY, JSON.stringify(o)); };
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

export function newExtension({ key, name, author = 'My company' }: { key: string; name?: string; author?: string }): WorkingCopy {
  if (!isKey(key)) throw new Error('key must be reverse-domain lower case, like acme.lookahead');
  return {
    manifest: { key, name: String(name || key), version: '0.1.0', apps: ['solvarium'], author: { name: String(author) }, scopes: ['schedule:read'],
      windows: [{ id: 'board', name: String(name || key), entry: 'board/index.html', placements: [{ at: 'palette' }] }] },
    files: {
      'board/index.html': '<!doctype html>\n<html><head><link rel="stylesheet" href="style.css"></head>\n<body>\n  <h1 id="title">Hello</h1>\n  <ul id="rows"></ul>\n  <script type="module" src="app.js"></script>\n</body></html>\n',
      'board/app.js': "// board/app.js: runs in the sandboxed frame; reach the app only through sol.*\nconst rows = await sol.activities.list();\ndocument.getElementById('title').textContent = rows.length + ' activities';\ndocument.getElementById('rows').innerHTML = '';\nfor (const a of rows.slice(0, 20)) {\n  const li = document.createElement('li');\n  li.textContent = a.id + ' ' + a.name + ' (' + a.dur + ' d)';\n  document.getElementById('rows').append(li);\n}\n",
      'board/style.css': 'body { font: 13px system-ui, sans-serif; margin: 12px; color: var(--text, #171717); }\nh1 { font-size: 16px; }\n',
    },
  };
}

export function fromRecord(record: any): WorkingCopy {
  const files: Record<string, string> = {};
  for (const [p, b] of Object.entries<any>(record.files || {})) if (TEXT.test(p)) files[p] = dec(b);
  return { manifest: clone(record.manifest), files, base: record.version || record.manifest.version };
}

export const listCopies = (st: Pick<Storage, 'getItem'>): WorkingCopy[] => Object.values(load(st).copies).sort((a, b) => String(a.manifest.name).localeCompare(String(b.manifest.name)));
export const getCopy = (st: Pick<Storage, 'getItem'>, key: string): WorkingCopy | null => { const c = load(st).copies[key]; return c ? clone(c) : null; };
export const historyOf = (st: Pick<Storage, 'getItem'>, key: string): any[] => (load(st).history[key] || []).slice().reverse();
export function saveCopy(st: Pick<Storage, 'getItem' | 'setItem'>, copy: WorkingCopy, label = 'save', now = Date.now()): WorkingCopy {
  const o = load(st), key = copy.manifest.key, at = new Date(now).toISOString();
  o.copies[key] = { ...clone(copy), savedAt: at };
  o.history[key] = [...(o.history[key] || []), { at, label: String(label).slice(0, 80), manifest: clone(copy.manifest), files: clone(copy.files) }].slice(-HISTORY_MAX);
  // a full storage: drop this copy's oldest snapshots until it fits (the newest stays), else a clear error and nothing written
  let trimmed = 0;
  for (;;) {
    try { store(st, o); break; } catch (e) {
      if (o.history[key].length <= 1) { const err: any = new Error('This working copy is too large to save on this computer (' + Math.round(JSON.stringify(o.copies[key]).length / 1024) + ' KB). Remove large files, or Create version to keep it.'); err.code = 'TOO_LARGE'; err.cause = e; throw err; }
      o.history[key].shift(); trimmed++;
    }
  }
  return trimmed ? Object.defineProperty(o.copies[key], 'trimmed', { value: trimmed }) : o.copies[key]; // not enumerable: never stored
}
export function removeCopy(st: Pick<Storage, 'getItem' | 'setItem'>, key: string): void { const o = load(st); delete o.copies[key]; delete o.history[key]; store(st, o); }

export function treeOf(copy: WorkingCopy) {
  const m = copy.manifest;
  return [
    { group: 'windows', items: (m.windows || []).map((w: any) => ({ kind: 'window', id: w.id, label: w.name || w.id, file: w.entry })) },
    { group: 'commands', items: (m.commands || []).map((c: any) => ({ kind: 'command', id: c.id, label: c.id + ' · ' + (c.kind === 'js' ? 'JS' : 'Spider script'), file: c.file })) },
    { group: 'engine', items: (m.engine || []).map((r: any) => ({ kind: 'engine', id: r.id, label: r.id + ' · ' + r.point, file: r.file })) },
    { group: 'assets', items: Object.entries<any>(m.assets || {}).flatMap(([k, ps]) => (ps || []).map((p: string) => ({ kind: 'asset', id: k + ':' + p, label: p + ' · ' + k, file: p }))) },
  ];
}

const freeId = (list: Array<{ id: string }> | undefined, base: string): string => { let id = base, n = 2; while ((list || []).some((x) => x.id === id)) id = base + n++; return id; };
const ensureScope = (m: Record<string, any>, s: string) => { if (!(m.scopes || []).includes(s)) m.scopes = [...(m.scopes || []), s]; };
export function addItem(copy: WorkingCopy, kind: string, id?: string): WorkingCopy {
  const c = clone(copy), m = c.manifest;
  if (kind === 'window') {
    const w = freeId(m.windows, id || 'panel'), entry = w + '/index.html';
    m.windows = [...(m.windows || []), { id: w, entry, placements: [{ at: 'palette' }] }];
    c.files[entry] = '<!doctype html>\n<html><body>\n  <p id="out">…</p>\n  <script type="module">\n    const ctx = await sol.context.get();\n    document.getElementById(\'out\').textContent = ctx.view;\n  </script>\n</body></html>\n';
  } else if (kind === 'js' || kind === 'spider-script') {
    const cid = freeId(m.commands, id || 'cmd'), file = kind === 'js' ? 'commands/' + cid + '.js' : 'commands/' + cid + '.spd';
    m.commands = [...(m.commands || []), { id: cid, kind, file, placements: [{ at: 'palette' }] }];
    c.files[file] = kind === 'js' ? "// a JS command: runs in the extension worker; return a value or propose a change\nconst acts = await sol.activities.list();\nreturn { activities: acts.length };\n" : '// a Spider-script command: a dry run on a copy, the result is a proposal\nPROJCALCSCHED()\n';
  } else if (kind === 'engine') {
    const rid = freeId(m.engine, id || 'rule'), file = 'rules/' + rid + '.js';
    m.engine = [...(m.engine || []), { id: rid, point: 'priority.rule', file }];
    // the body of function (input, ctx), as the engine-rule host runs it (plugins/engineRuleCore.js)
    c.files[file] = '// priority.rule: the order the serial scheme places the activities in (latest start first, then id)\nconst acts = input.activities.slice();\nacts.sort((x, y) => x.LS - y.LS || (x.id > y.id ? 1 : -1));\nreturn { order: acts.map(a => a.id) };\n';
  } else if (kind === 'asset') {
    const file = 'assets/' + (id || 'fields') + '.json';
    m.assets = { ...(m.assets || {}), fields: [...new Set([...((m.assets && m.assets.fields) || []), file])] };
    c.files[file] = '[]\n';
  } else throw new Error('unknown item kind ' + kind);
  if (kind === 'js' || kind === 'window') ensureScope(m, 'schedule:read');
  return c;
}

export function setPlacements(copy: WorkingCopy, kind: string, id: string, list: Array<Record<string, any>>): WorkingCopy {
  const c = clone(copy), arr = kind === 'window' ? c.manifest.windows : c.manifest.commands, it = (arr || []).find((x: any) => x.id === id);
  if (!it) throw new Error('no ' + kind + ' ' + id);
  it.placements = (list || []).map((p) => Object.fromEntries(Object.entries(p).filter(([, v]) => v !== '' && v != null)));
  return c;
}

export const bytesOf = (files: Record<string, any>): Record<string, Uint8Array> => Object.fromEntries(Object.entries(files).map(([p, t]) => [p, typeof t === 'string' ? enc(t) : t]));
export function checkCopy(copy: WorkingCopy) {
  const files = bytesOf(copy.files), v = validateManifest(copy.manifest, { files });
  return { ok: v.ok, errors: v.errors as string[], scan: scanPackage(copy.manifest, files) };
}
export const recordOfCopy = (copy: WorkingCopy) => ({ key: copy.manifest.key, version: copy.manifest.version, enabled: true, manifest: copy.manifest, files: bytesOf(copy.files) });

export function bumpVersion(v: unknown, part: string = 'minor'): string {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(String(v)) || ['0.1.0', '0', '1', '0'];
  const [a, b, c] = [+m[1], +m[2], +m[3]];
  return part === 'major' ? (a + 1) + '.0.0' : part === 'patch' ? a + '.' + b + '.' + (c + 1) : a + '.' + (b + 1) + '.0';
}

/** the version others can run: the working copy with its version bumped (or the one given), checked and scanned; a finding refuses it */
export function createVersion(copy: WorkingCopy, { part = 'minor', version = null, notes = '' }: { part?: string; version?: string | null; notes?: string } = {}) {
  const manifest = { ...clone(copy.manifest), version: version || bumpVersion(copy.manifest.version, part), ...(notes ? { notes: String(notes).slice(0, 2000) } : {}) };
  if (!isSemver(manifest.version)) return { ok: false, errors: ['version must be semver, like 1.2.0'], scan: null };
  const chk = checkCopy({ manifest, files: copy.files });
  if (!chk.ok || !chk.scan.ok) return { ok: false, errors: [...chk.errors, ...chk.scan.findings.map((f) => f.file + ' line ' + f.line + ': ' + f.rule)], scan: chk.scan, manifest };
  const files = bytesOf(copy.files);
  return { ok: true, errors: [] as string[], scan: chk.scan, manifest, files, bytes: writeSolx(manifest, files) };
}

// a line diff (longest common subsequence); shortcut: O(n*m) cells, fine for extension files of a few hundred lines; above 4M cells it shows the whole file as replaced
export function diffText(a: unknown, b: unknown): DiffLine[] {
  const A = String(a).split('\n'), B = String(b).split('\n'), n = A.length, m = B.length;
  if (n * m > 4e6) return [...A.map((x) => ({ t: '-' as const, x })), ...B.map((x) => ({ t: '+' as const, x }))];
  const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out: DiffLine[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) { if (A[i] === B[j]) { out.push({ t: ' ', x: A[i] }); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) out.push({ t: '-', x: A[i++] }); else out.push({ t: '+', x: B[j++] }); }
  while (i < n) out.push({ t: '-', x: A[i++] });
  while (j < m) out.push({ t: '+', x: B[j++] });
  return out;
}
export function diffCopies(before: WorkingCopy, after: WorkingCopy): CopyFileDiff[] {
  const fa: Record<string, string> = { 'solvarium-extension.json': JSON.stringify(before.manifest, null, 2), ...before.files }, fb: Record<string, string> = { 'solvarium-extension.json': JSON.stringify(after.manifest, null, 2), ...after.files };
  const out: CopyFileDiff[] = [];
  for (const p of [...new Set([...Object.keys(fa), ...Object.keys(fb)])].sort()) {
    if (!(p in fb)) out.push({ path: p, status: 'removed', lines: diffText(fa[p], '').filter((l) => l.x !== '' || l.t !== '+') });
    else if (!(p in fa)) out.push({ path: p, status: 'added', lines: diffText('', fb[p]).filter((l) => l.x !== '' || l.t !== '-') });
    else if (fa[p] !== fb[p]) out.push({ path: p, status: 'changed', lines: diffText(fa[p], fb[p]) });
  }
  return out;
}

// PRD 6.9: the sandbox clones the open version, or a demo project; 'live' runs the preview on the open version itself (no clone)
export const SANDBOX_SOURCES = ['open', 'construction', 'j30', 'live'];
export function sandboxProject(source: string, { project, E }: { project: any; E: any }) {
  if (source === 'construction' || source === 'j30') return E.datasets[source]();
  return structuredClone(project);
}

const newer = (a: unknown, b: unknown): boolean => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
export function badgesOf(copy: WorkingCopy, { installed = [], company = [] }: { installed?: any[]; company?: any[] } = {}): Array<{ kind: string; version?: string }> {
  const key = copy.manifest.key, out: Array<{ kind: string; version?: string }> = [{ kind: 'development' }];
  const live = company.find((p) => p.key === key && p.live && !p.removedAt);
  if (live) out.push({ kind: 'deployed', version: live.live });
  const up = [live && live.live, ...installed.filter((r) => r.key === key).map((r) => r.version)].filter(Boolean).reduce((a: string | null, v: string) => (!a || newer(v, a) ? v : a), null);
  if (up && copy.base && newer(up, copy.base)) out.push({ kind: 'upstream', version: up });
  return out;
}

export function bridgeStats(log: Array<Record<string, any>> | null | undefined) {
  const by = new Map<string, { method: string; n: number; fails: number; total: number; timed: number; maxMs: number }>();
  for (const e of log || []) {
    if (e.kind !== 'call' || !e.method) continue;
    const r = by.get(e.method) || { method: e.method, n: 0, fails: 0, total: 0, timed: 0, maxMs: 0 };
    r.n++; if (e.ok === false) r.fails++;
    if (typeof e.ms === 'number') { r.total += e.ms; r.timed++; r.maxMs = Math.max(r.maxMs, e.ms); }
    by.set(e.method, r);
  }
  return [...by.values()].map(({ total, timed, ...r }) => ({ ...r, avgMs: timed ? Math.round(total / timed) : null }))
    .sort((a, b) => b.n - a.n || a.method.localeCompare(b.method));
}

export function aiContext(copy: WorkingCopy | null | undefined, which = 'guide', file: string | null = null): string {
  if (which === 'guide' || !copy) return aiGuide();
  if (which === 'file') return aiGuide({ manifest: copy.manifest, files: file && file in copy.files ? { [file]: copy.files[file] } : {} });
  return aiGuide({ manifest: copy.manifest, files: copy.files });
}
