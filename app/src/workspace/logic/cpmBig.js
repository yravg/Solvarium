// IMP-007: the CPM of a schedule above the lazy threshold, off the page (state/workspace.js wsCommitBig loads this module on the first such edit).
//   cpmBigAsync(project, alive, spawn, scheme) -> { cpm, order, findings } what cpmWithCalc(project) (E.solveCPM with the calculation options) and E.makeOrder(project, 'LST') return, or null once
//   alive() is false. findings = runHealth(project, cpm, scheme) of the worker (the rail's problem count, shell/problemsFeed.js); absent on the page.
// Neither direction blocks the page: the activities go to the worker in chunks with a breath between them, the result comes back as one typed
// array per id-keyed field (transferred, not copied) and the id-keyed objects the app reads are rebuilt in slices of a few milliseconds.
// Without a worker (or with a project that cannot be posted) the solve runs on the page, as wsCommit always did.
import { runHealth } from '../../agent/dcma.js';
import { cpmWithCalc } from './calcEngine.js';

const CHUNK = 20000, SLICE_MS = 8;
const MAPS = ['S', 'F', 'ES', 'EF', 'LS', 'LF', 'TF', 'RS', 'REM', 'loeDur']; // id -> number, of solveCPM
const tick = () => new Promise(r => setTimeout(r));
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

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

// E.makeOrder(project, 'LST') from the CPM already solved: makeOrder solves it a second time (as long and as large again, in a worker that shares the tab's 4 GB)
const lst = (project, cpm) => project.activities.slice().sort((a, b) => cpm.LS[a.id] - cpm.LS[b.id] || cpm.ES[a.id] - cpm.ES[b.id] || (a.id > b.id ? 1 : -1)).map(a => a.id);
const local = (project) => { const cpm = cpmWithCalc(project); return { cpm, order: cpm.ok ? lst(project, cpm) : null }; }; // with the calculation options (audit v2 D1)

/** The message handler of cpmBig.worker.js: { head } then { acts } chunks then { go }. */
export const serveBig = (post) => {
  let p = null;
  return (m) => {
    if (m.head) p = { ...m.head, activities: [] };
    else if (m.acts) { for (const a of m.acts) p.activities.push(a); }
    else if (m.go) {
      try {
        const r = local(p);
        if (!r.cpm.ok) return post({ error: r.cpm.error || 'schedule cannot be solved' });
        const pk = packCpm(p, r.cpm, r.order);
        try { pk.findings = runHealth(p, r.cpm, m.scheme); } catch { /* the page runs the checks */ }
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
    w.postMessage({ head: ext && ext.F19 ? { ...head, ext: { F19: ext.F19 } } : head }); // F19: the calculation options cpmWithCalc reads
    for (let i = 0; i < activities.length; i += CHUNK) { w.postMessage({ acts: activities.slice(i, i + CHUNK) }); await tick(); if (!alive()) return null; }
    w.postMessage({ go: true, scheme });
    const m = await answer;
    if (!alive()) return null;
    if (m.crash) throw new Error(m.error);
    if (m.error) return { cpm: { ok: false, error: m.error }, order: null };
    const r = await unpackCpm(project, m, alive);
    return r && { ...r, findings: m.findings };
  } catch { return alive() ? local(project) : null; } // no worker after all, or a project that cannot be posted: on the page
  finally { w.terminate(); }
}
