// IMP-007: the CPM of a schedule above the lazy threshold, off the page (state/workspace.js wsCommitBig loads this module on the first such edit).
//   cpmBigAsync(project, alive, spawn, scheme) -> { cpm, order, findings } what E.solveCPM(project) and E.makeOrder(project, 'LST') return, or null once
//   alive() is false. findings = runHealth(project, cpm, scheme) of the worker (the rail's problem count, shell/problemsFeed.js); absent on the page.
// Neither direction blocks the page: the activities go to the worker in chunks with a breath between them, the result comes back as one typed
// array per id-keyed field (transferred, not copied) and the id-keyed objects the app reads are rebuilt in slices of a few milliseconds.
// Without a worker (or with a project that cannot be posted) the solve runs on the page, as wsCommit always did.
import * as E from '../../engine/engine.js';
import { runHealth } from '../../agent/dcma.js';

const CHUNK = 20000, SLICE_MS = 8;
const MAPS = ['S', 'F', 'ES', 'EF', 'LS', 'LF', 'TF', 'RS', 'REM', 'loeDur']; // id -> number, of solveCPM
const tick = () => new Promise(r => setTimeout(r));
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const DIAG = (k) => console.log('[diag] ' + k + ' t ' + Math.round(now()) + ' heap ' + (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : '?') + ' MB'); // DIAG

/** Worker side: the result with one typed array per id-keyed field (activity order, NaN = no entry); every other field as it is. */
export function packCpm(project, cpm, order) {
  const acts = project.activities, n = acts.length, at = new Map(acts.map((a, i) => [a.id, i]));
  const idx = (ids) => Int32Array.from(ids, id => at.get(id));
  const out = { maps: {}, rest: {}, crit: null, ord: null, lst: order ? idx(order) : null };
  for (const [k, v] of Object.entries(cpm)) {
    if (k === 'critical') { out.crit = new Uint8Array(n); for (const id of v) out.crit[at.get(id)] = 1; }
    else if (k === 'order') out.ord = idx(v);
    else if (MAPS.includes(k)) { const f = new Float64Array(n).fill(NaN); for (const id in v) f[at.get(id)] = v[id]; out.maps[k] = f; }
    else out.rest[k] = v;
  }
  return out;
}

/** Page side: the id-keyed objects again, a few milliseconds at a time. null once alive() is false. */
export async function unpackCpm(project, pk, alive = () => true) {
  const acts = project.activities, n = acts.length, cpm = { ...pk.rest };
  let t = now();
  const breath = async () => { if (now() - t < SLICE_MS) return true; await tick(); t = now(); return alive(); };
  const each = async (fn) => { for (let i = 0; i < n; i++) { fn(i); if (!(i & 2047) && !(await breath())) return false; } return true; };
  for (const k in pk.maps) { const f = pk.maps[k], o = cpm[k] = {}; if (!(await each(i => { if (f[i] === f[i]) o[acts[i].id] = f[i]; }))) return null; }
  const ids = async (ix) => { const out = new Array(ix.length); for (let i = 0; i < ix.length; i++) { out[i] = acts[ix[i]].id; if (!(i & 2047) && !(await breath())) return null; } return out; };
  if (pk.crit) { cpm.critical = new Set(); if (!(await each(i => { if (pk.crit[i]) cpm.critical.add(acts[i].id); }))) return null; }
  if (pk.ord && !(cpm.order = await ids(pk.ord))) return null;
  const order = pk.lst ? await ids(pk.lst) : null;
  return pk.lst && !order ? null : { cpm, order };
}

const local = (project) => { const cpm = E.solveCPM(project); return { cpm, order: cpm.ok ? E.makeOrder(project, 'LST') : null }; };

/** The message handler of cpmBig.worker.js: { head } then { acts } chunks then { go }. */
export const serveBig = (post) => {
  let p = null;
  return (m) => {
    if (m.head) { p = { ...m.head, activities: [] }; DIAG('w head'); } // DIAG-LINE replaces: if (m.head) p = { ...m.head, activities: [] };
    else if (m.acts) { for (const a of m.acts) p.activities.push(a); }
    else if (m.go) {
      try {
        DIAG('w go ' + p.activities.length); // DIAG
        const r = local(p);
        DIAG('w solved'); // DIAG
        if (!r.cpm.ok) return post({ error: r.cpm.error || 'schedule cannot be solved' });
        const pk = packCpm(p, r.cpm, r.order);
        DIAG('w packed'); // DIAG
        try { pk.findings = runHealth(p, r.cpm, m.scheme); } catch { /* the page runs the checks */ }
        DIAG('w health'); // DIAG
        post(pk, [...Object.values(pk.maps), pk.crit, pk.ord, pk.lst].filter(Boolean).map(a => a.buffer));
      } catch (err) { post({ error: String((err && err.message) || err), crash: true }); }
    }
  };
};

const browserWorker = () => { try { return typeof Worker === 'undefined' ? null : new Worker(new URL('./cpmBig.worker.js', import.meta.url), { type: 'module' }); } catch { return null; } };

export async function cpmBigAsync(project, alive = () => true, spawn = browserWorker, scheme) {
  const w = spawn();
  if (!w) return local(project);
  try {
    const answer = new Promise((res, rej) => { w.onmessage = (e) => res(e.data); w.onerror = () => rej(new Error('worker')); });
    const { activities, spiderSource, ext, ...head } = project; // the engine reads neither the Spider source nor the feature data
    w.postMessage({ head });
    for (let i = 0; i < activities.length; i += CHUNK) { w.postMessage({ acts: activities.slice(i, i + CHUNK) }); await tick(); if (!alive()) return null; }
    DIAG('p posted'); // DIAG
    w.postMessage({ go: true, scheme });
    const m = await answer;
    DIAG('p answer'); // DIAG
    if (!alive()) return null;
    if (m.crash) throw new Error(m.error);
    if (m.error) return { cpm: { ok: false, error: m.error }, order: null };
    const r = await unpackCpm(project, m, alive);
    DIAG('p unpacked'); // DIAG
    return r && { ...r, findings: m.findings };
  } catch { return alive() ? local(project) : null; } // no worker after all, or a project that cannot be posted: on the page
  finally { w.terminate(); }
}
