// IMP-007: the CPM of a schedule above the lazy threshold, off the page (state/workspace.js wsCommitBig loads this module on the first such edit).
//   cpmBigAsync(project, alive, spawn, scheme) -> { cpm, order, findings } what cpmWithCalc(project) (E.solveCPM with the calculation options) and E.makeOrder(project, 'LST') return, or null once
//   alive() is false. findings = runHealth(project, cpm, scheme) of the worker (the rail's problem count, shell/problemsFeed.js); absent on the page.
// Neither direction blocks the page: the activities go to the worker in chunks with a breath between them, the result comes back as one typed
// array per id-keyed field (transferred, not copied) and the id-keyed objects the app reads are rebuilt in slices of a few milliseconds.
// Without a worker (or with a project that cannot be posted) the solve runs on the page, as wsCommit always did.
import { runHealth } from '../../agent/dcma.js';
import { cpmWithCalc } from './calcEngine.ts';

export interface PackedCpm {
  maps: Record<string, Float64Array>;
  rest: Record<string, any>;
  crit: Uint8Array | null;
  ord: Int32Array | null;
  lst: Int32Array | null;
  findings?: any;
}

export interface CpmBigResult {
  cpm: any;
  order: string[] | null;
  findings?: any;
}

export interface CpmWorkerLike {
  onmessage: ((e: { data: any }) => void) | null;
  onerror: ((e: unknown) => void) | null;
  postMessage: (msg: unknown, transfer?: Transferable[]) => void;
  terminate: () => void;
}

const CHUNK = 20000, SLICE_MS = 8;
const MAPS = ['S', 'F', 'ES', 'EF', 'LS', 'LF', 'TF', 'RS', 'REM', 'loeDur']; // id -> number, of solveCPM
const tick = (): Promise<void> => new Promise(r => setTimeout(r));
const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Worker side: the result with one typed array per id-keyed field (activity order, NaN = no entry); every other field as it is. */
export function packCpm(project: any, cpm: any, order?: string[] | null): PackedCpm {
  const acts: any[] = project.activities, n = acts.length, at = new Map<string, number>(acts.map((a, i) => [a.id, i]));
  const idx = (ids: Iterable<string>): Int32Array => Int32Array.from(ids, id => at.get(id)!);
  const out: PackedCpm = { maps: {}, rest: {}, crit: null, ord: null, lst: order ? idx(order) : null };
  for (const [k, v] of Object.entries<any>(cpm)) {
    if (k === 'critical') { out.crit = new Uint8Array(n); for (const id of v) out.crit[at.get(id)!] = 1; }
    else if (k === 'order') out.ord = idx(v);
    else if (MAPS.includes(k)) { const f = new Float64Array(n).fill(NaN); for (const id in v) f[at.get(id)!] = v[id]; out.maps[k] = f; }
    else out.rest[k] = v;
  }
  return out;
}

/** Page side: the id-keyed objects again, a few milliseconds at a time. null once alive() is false. */
export async function unpackCpm(project: any, pk: PackedCpm, alive: () => boolean = () => true): Promise<{ cpm: any; order: string[] | null } | null> {
  const acts: any[] = project.activities, n = acts.length, cpm: Record<string, any> = { ...pk.rest };
  let t = now();
  const breath = async (): Promise<boolean> => { if (now() - t < SLICE_MS) return true; await tick(); t = now(); return alive(); };
  const each = async (fn: (i: number) => void): Promise<boolean> => { for (let i = 0; i < n; i++) { fn(i); if (!(i & 2047) && !(await breath())) return false; } return true; };
  for (const k in pk.maps) { const f = pk.maps[k], o: Record<string, number> = cpm[k] = {}; if (!(await each(i => { if (f[i] === f[i]) o[acts[i].id] = f[i]; }))) return null; }
  const ids = async (ix: Int32Array): Promise<string[] | null> => { const out = new Array<string>(ix.length); for (let i = 0; i < ix.length; i++) { out[i] = acts[ix[i]].id; if (!(i & 2047) && !(await breath())) return null; } return out; };
  if (pk.crit) { cpm.critical = new Set<string>(); if (!(await each(i => { if (pk.crit![i]) cpm.critical.add(acts[i].id); }))) return null; }
  if (pk.ord && !(cpm.order = await ids(pk.ord))) return null;
  const order = pk.lst ? await ids(pk.lst) : null;
  return pk.lst && !order ? null : { cpm, order };
}

// E.makeOrder(project, 'LST') from the CPM already solved: makeOrder solves it a second time (as long and as large again, in a worker that shares the tab's 4 GB)
const lst = (project: any, cpm: any): string[] => project.activities.slice().sort((a: any, b: any) => cpm.LS[a.id] - cpm.LS[b.id] || cpm.ES[a.id] - cpm.ES[b.id] || (a.id > b.id ? 1 : -1)).map((a: any) => a.id);
const local = (project: any): CpmBigResult => { const cpm = cpmWithCalc(project); return { cpm, order: cpm.ok ? lst(project, cpm) : null }; }; // with the calculation options (audit v2 D1)

/** The message handler of cpmBig.worker.js: { head } then { acts } chunks then { go }. */
export const serveBig = (post: (msg: any, transfer?: Transferable[]) => void): ((m: any) => void) => {
  let p: any = null;
  return (m: any) => {
    if (m.head) p = { ...m.head, activities: [] };
    else if (m.acts) { for (const a of m.acts) p.activities.push(a); }
    else if (m.go) {
      try {
        const r = local(p);
        if (!r.cpm.ok) return post({ error: r.cpm.error || 'schedule cannot be solved' });
        const pk = packCpm(p, r.cpm, r.order);
        try { pk.findings = runHealth(p, r.cpm, m.scheme); } catch { /* the page runs the checks */ }
        const bufs = [...Object.values(pk.maps), pk.crit, pk.ord, pk.lst].filter((a): a is Float64Array | Uint8Array | Int32Array => Boolean(a)).map(a => a.buffer);
        post(pk, bufs);
      } catch (err: unknown) { post({ error: String((err && typeof err === 'object' && 'message' in err && (err as { message?: unknown }).message) || err), crash: true }); }
    }
  };
};

const browserWorker = (): CpmWorkerLike | null => { try { return typeof Worker === 'undefined' ? null : (new Worker(new URL('./cpmBig.worker.ts', import.meta.url), { type: 'module' }) as unknown as CpmWorkerLike); } catch { return null; } };

export async function cpmBigAsync(
  project: any,
  alive: () => boolean = () => true,
  spawn: () => CpmWorkerLike | null = browserWorker,
  scheme?: any,
): Promise<CpmBigResult | null> {
  const w = spawn();
  if (!w) return local(project);
  try {
    const answer = new Promise<any>((res, rej) => { w.onmessage = (e) => res(e.data); w.onerror = () => rej(new Error('worker')); });
    const { activities, spiderSource: _ss, ext, ...head } = project; // the engine reads neither the Spider source nor the feature data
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
