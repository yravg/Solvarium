// Agent memory, the store: a capped ring in localStorage (`airl.agent.memory.v1`) behind the retrieval index of recall.ts.
//   createMemory({ storage, cap, now, seed }) -> { recordOutcome, recall, bestFor, exportMemory, importMemory, memoryStats, migrateLessons, forget, forgetAll, prune }
// storage = anything with getItem / setItem (null = in memory only); cap = most learned records kept (default 5,000); now = clock (injectable
// so the tests are deterministic); seed = merge the best-practice pack (seed.ts) into the index (not persisted, not counted, never evicted).
// ONE normaliser (`normalize`) validates every record that enters: from recordOutcome, from storage, from an import, from a lesson.
// Docs: docs/superpowers/specs/2026-10-12-agent-memory-design.md.
import { projectClass, tokenize, guessOp, TYPES, SIZES, CALS, ENGINES, OUTCOMES, KPI_KEYS } from './similarity.ts';
import { createIndex, derive, view, withScore, keepScore } from './recall.ts';
import { SEED } from './seed.ts';

export interface MemoryStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface CreateMemoryOptions {
  storage?: MemoryStorageLike | null;
  cap?: number;
  now?: () => number;
  seed?: boolean;
}

export interface MemoryStats {
  total: number;
  learned: number;
  seed: number;
  cap: number;
  bytes: number;
  byOutcome: Record<string, number>;
  byEngine: Record<string, number>;
  byType: Record<string, number>;
}

export interface MemoryImportResult {
  added: number;
  invalid: number;
  skipped: number;
}

export interface AgentMemory {
  recordOutcome(entry: Record<string, any>): Record<string, any> | null;
  recall(ctx: Record<string, any> | null | undefined, message?: string, k?: number, o?: { exclude?: string[] }): Record<string, any>[];
  bestFor(ctx: Record<string, any> | null | undefined, k?: number, o?: { op?: string }): Record<string, any>[];
  exportMemory(opts?: { seed?: boolean }): string;
  importMemory(text: string | Record<string, any>): MemoryImportResult;
  forget(ids: string | string[] | null | undefined): number;
  forgetAll(): number;
  prune(before: number): number;
  memoryStats(): MemoryStats;
  migrateLessons(list: unknown): number;
}

const KEY = 'airl.agent.memory.v1';
const FORMAT = 'solvarium-agent-memory';
const DEFAULT_CAP = 5000;
const KEEP_FRACTION = 0.95;   // an overflow evicts down to this share of the cap, so eviction is amortised
const MAX_RECORDS = 50000;    // most records one import or one stored ring may hold
const MAX_TEXT = 64e6;        // longest import text
const OP_RE = /^[a-z][a-z0-9_]{0,39}$/i;
const ID_RE = /^m[0-9a-z]{1,8}$/;
const UNITS = ['d', 'wd', 'h', 'idx'];
const ANY = { type: 'any', size: 'any', cal: 'any', eng: 'any' };
const IMPACT = /(-?\d+(?:\.\d+)?)\s*(wd|d|h)?\s*(?:->|→|=>)\s*(-?\d+(?:\.\d+)?)/; // "130d -> 124d (-6d)" in a brain.js lesson

const str = (x: unknown, n: number): string => (typeof x === 'string' ? x.trim().slice(0, n) : '');
const okClass = (c: any): boolean => !!c && typeof c === 'object' && TYPES.includes(c.type) && SIZES.includes(c.size) && CALS.includes(c.cal) && ENGINES.includes(c.eng);
const kpi = (o: any): Record<string, number> | null => {
  if (!o || typeof o !== 'object') return null;
  const k: Record<string, number> = {}; let n = 0;
  for (const key of KPI_KEYS) if (Number.isFinite(o[key])) { k[key] = o[key]; n++; }
  return n ? k : null;
};

/** A recordOutcome entry -> the stored shape (short keys). Nothing is trusted yet: normalize() validates. */
function fromEntry(e: Record<string, any> | null | undefined): Record<string, any> | null {
  if (!e || typeof e !== 'object') return null;
  const ed = e.edit && typeof e.edit === 'object' ? e.edit : null, k = e.kpi && typeof e.kpi === 'object' ? e.kpi : {};
  return {
    out: e.outcome, src: e.source, t: e.when, c: e.cls || projectClass(e.project, { engine: e.engine }),
    q: e.message, sc: ([] as unknown[]).concat(e.scope == null ? [] : e.scope), ed: ed && { op: ed.op, v: ed.value, s: ed.scope, m: ed.summary },
    kb: k.before, ka: k.after, u: k.unit, lid: e.lessonId, why: e.why,
  };
}

/** Stored shape -> a clean record with its derived fields, or null. Unknown fields are dropped, text is cut, numbers must be finite. */
function normalize(x: Record<string, any> | null | undefined, now: number, seed = false): any {
  if (!x || typeof x !== 'object') return null;
  const ed = x.ed;
  if (!okClass(x.c) || !ed || typeof ed !== 'object' || typeof ed.op !== 'string' || !OP_RE.test(ed.op) || !OUTCOMES.includes(x.out)) return null;
  return derive({
    id: ID_RE.test(x.id) ? x.id : '', out: x.out, src: seed ? 'seed' : x.src === 'template' ? 'template' : 'chat', t: seed ? null : Number.isFinite(x.t) ? x.t : now,
    c: { type: x.c.type, size: x.c.size, cal: x.c.cal, eng: x.c.eng }, q: str(x.q, 140),
    sc: Array.isArray(x.sc) ? x.sc.map((s: unknown) => str(s, 40)).filter(Boolean).slice(0, 6) : [],
    ed: { op: ed.op, v: Number.isFinite(ed.v) ? ed.v : null, s: str(ed.s, 60), m: str(ed.m, 100) },
    kb: kpi(x.kb), ka: kpi(x.ka), u: UNITS.includes(x.u) ? x.u : 'd', lid: str(x.lid, 40), why: str(x.why, 160),
  } as any);
}

/** What goes to storage and to an export: the stored fields only, in a fixed order. */
function pack(r: Record<string, any>): Record<string, any> {
  const o: Record<string, any> = { id: r.id, out: r.out, src: r.src };
  if (r.t != null) o.t = r.t;
  o.c = r.c; o.q = r.q; o.sc = r.sc; o.ed = r.ed;
  if (r.kb) o.kb = r.kb;
  if (r.ka) o.ka = r.ka;
  o.u = r.u;
  if (r.lid) o.lid = r.lid;
  if (r.why) o.why = r.why;
  return o;
}

const kpiSig = (o: Record<string, number> | null | undefined): string => (o ? KPI_KEYS.map(k => o[k] ?? '').join(',') : '');
/** Two records with the same signature are the same event: an import skips the second. */
const sig = (r: Record<string, any>): string => [r.t, r.out, r.src, r.ck, r.ek, r.q, r.u, kpiSig(r.kb), kpiSig(r.ka)].join('|');

export function createMemory({ storage = null, cap, now = Date.now, seed = true }: CreateMemoryOptions = {}): AgentMemory {
  const limit = Number.isInteger(cap) && (cap as number) >= 1 ? (cap as number) : DEFAULT_CAP;
  const idx = createIndex();
  let learned: any[] = [], seq = 1, bytes = 0;
  const seeds: any[] = [];
  if (seed) SEED.forEach((e, i) => { const r = normalize(fromEntry(e), 0, true); if (r) { r.id = 's' + i.toString(36); seeds.push(r); } });

  const all = () => seeds.concat(learned);
  const assign = (r: any) => { r.n = seq; r.id = 'm' + (seq++).toString(36); return r; };
  const classOf = (ctx: Record<string, any> | null | undefined) => {
    if (!ctx || typeof ctx !== 'object') return null;
    if (ctx.cls) return okClass(ctx.cls) ? ctx.cls : null;
    try { return projectClass(ctx.project, { engine: ctx.engine }); } catch { return null; }
  };

  /** drop the records least worth keeping (outcome weight x gain x recency; ties: older first) until `target` remain */
  function evict(target: number) {
    if (learned.length <= target) return;
    const t = now();
    const ranked = learned.map(r => [keepScore(r, t), r] as [number, any]).sort((a, b) => a[0] - b[0] || a[1].n - b[1].n);
    const gone = new Set(ranked.slice(0, learned.length - target).map(x => x[1]));
    learned = learned.filter(r => !gone.has(r));
  }
  function settle() { // after many records came in at once
    if (learned.length > limit) evict(Math.max(1, Math.floor(limit * KEEP_FRACTION)));
    idx.rebuild(all());
    persist();
  }
  function persist() {
    if (!storage) return;
    for (let i = 0; i < 4; i++) {
      try { const s = JSON.stringify({ v: 1, seq, recs: learned.map(pack) }); storage.setItem(KEY, s); bytes = s.length; return; }
      catch (e: any) { // a full storage drops 10 % of the worst and tries again; any other failure keeps the records in memory only
        if (!/quota/i.test(String(e && (e.name + ' ' + e.message))) || !learned.length) return;
        evict(learned.length - Math.ceil(learned.length * 0.1)); idx.rebuild(all());
      }
    }
  }
  function load() {
    let doc: any, raw: string | null;
    try { raw = storage ? storage.getItem(KEY) : null; doc = raw ? JSON.parse(raw) : null; } catch { return; }
    if (!doc || doc.v !== 1 || !Array.isArray(doc.recs)) return;
    bytes = raw!.length;
    const used = new Set<string>(); let top = 0;
    for (const x of doc.recs.slice(0, MAX_RECORDS)) {
      const r = x && x.src !== 'seed' && normalize(x, now());
      if (!r) continue;
      r.n = r.id && !used.has(r.id) ? parseInt(r.id.slice(1), 36) : 0;
      if (r.n) { used.add(r.id); top = Math.max(top, r.n); }
      learned.push(r);
    }
    seq = Math.max(Number.isInteger(doc.seq) ? doc.seq : 1, top + 1);
    for (const r of learned) if (!r.n) assign(r);
    evict(limit);
  }
  load();
  idx.rebuild(all());

  function update(e: Record<string, any>) { // an Undo (or a later outcome) on a record made earlier
    const r = typeof e.id === 'string' && OUTCOMES.includes(e.outcome) ? learned.find(x => x.id === e.id) : null;
    if (!r) return null;
    r.out = e.outcome; derive(r); idx.touch(r); persist();
    return view(r);
  }

  return {
    /**
     * Learn from one decision. entry = { cls | (project, engine), message, scope: [labels], edit: { op, value, scope, summary },
     * kpi: { before, after, unit }, outcome: accepted | rejected | undone, source: chat | template, when, lessonId, why }.
     * { id, outcome } instead changes the outcome of a record made earlier. Returns the record (with its id), or null when the entry is not valid.
     */
    recordOutcome(entry) {
      if (entry && typeof entry === 'object' && entry.id !== undefined) return update(entry);
      let x: Record<string, any> | null = null;
      try { x = fromEntry(entry); } catch { /* a project object that is not one */ }
      const r = normalize(x, now());
      if (!r) return null;
      learned.push(assign(r));
      if (learned.length > limit) { evict(Math.max(1, Math.floor(limit * KEEP_FRACTION))); idx.rebuild(all()); } else idx.add(r);
      persist();
      return view(r);
    },
    /** ctx = { project, engine } or { cls }, optional scope labels. -> the k best earlier records, best first, each with a `score`. */
    recall(ctx, message, k = 5, o) {
      const cls = classOf(ctx);
      if (!cls || !(k > 0)) return [];
      const msg = typeof message === 'string' ? message : '', toks = tokenize(msg + ' ' + ([] as unknown[]).concat(ctx!.scope == null ? [] : ctx!.scope).join(' ')), op = guessOp(msg);
      if (op) toks.push('op:' + op);
      return idx.recall(cls, toks, Math.min(100, Math.floor(k)), { now: now(), exclude: o && o.exclude }).map(withScore);
    },
    /** the best earlier results on similar projects: accepted edits with the largest KPI gain. o.op narrows to one edit kind. */
    bestFor(ctx, k = 3, o) {
      const cls = classOf(ctx);
      if (!cls || !(k > 0)) return [];
      return idx.best(cls, Math.min(100, Math.floor(k)), { now: now(), op: o && o.op }).map(withScore);
    },
    exportMemory({ seed: withSeed = false } = {}) {
      return JSON.stringify({ format: FORMAT, v: 1, records: (withSeed ? all() : learned).map(pack) });
    },
    /** -> { added, invalid, skipped }; never throws. Seeds in the file and records already here are skipped. */
    importMemory(text) {
      const out: MemoryImportResult = { added: 0, invalid: 0, skipped: 0 };
      let doc: any;
      try { doc = typeof text === 'string' ? (text.length > MAX_TEXT ? null : JSON.parse(text)) : text; } catch { return out; }
      if (!doc || doc.format !== FORMAT || doc.v !== 1 || !Array.isArray(doc.records) || doc.records.length > MAX_RECORDS) return out;
      const have = new Set(learned.map(sig)), t = now();
      for (const x of doc.records) {
        if (x && x.src === 'seed') { out.skipped++; continue; }
        const r = normalize(x, t);
        if (!r) { out.invalid++; continue; }
        const s = sig(r);
        if (have.has(s)) { out.skipped++; continue; }
        have.add(s); learned.push(assign(r)); out.added++;
      }
      if (out.added) settle();
      return out;
    },
    /** Skill Lab memory screen (CHS-324, 325): forget learned records by id, all of them, or those older than `before` (ms). → how many went. Seeds stay. */
    forget(ids) {
      const set = new Set(([] as string[]).concat(ids || [])), n = learned.length;
      learned = learned.filter(r => !set.has(r.id));
      if (learned.length !== n) settle();
      return n - learned.length;
    },
    forgetAll() { const n = learned.length; learned = []; settle(); return n; },
    prune(before) {
      const n = learned.length;
      if (Number.isFinite(before)) learned = learned.filter(r => !(Number.isFinite(r.t) && r.t < before));
      if (learned.length !== n) settle();
      return n - learned.length;
    },
    memoryStats() {
      const byOutcome: Record<string, number> = { accepted: 0, rejected: 0, undone: 0 }, byEngine: Record<string, number> = {}, byType: Record<string, number> = {};
      for (const r of learned) { byOutcome[r.out]++; byEngine[r.c.eng] = (byEngine[r.c.eng] || 0) + 1; byType[r.c.type] = (byType[r.c.type] || 0) + 1; }
      return { total: learned.length + seeds.length, learned: learned.length, seed: seeds.length, cap: limit, bytes, byOutcome, byEngine, byType };
    },
    /**
     * Copy the edit lessons of brain.js (`lessons.list()`) in as accepted memories, once each (by lesson id). Analysis lessons and lessons
     * without a request are skipped. A lesson has no project class, so it is stored for any class; its impact "130d -> 124d" gives the finish.
     * -> how many were added.
     */
    migrateLessons(list) {
      if (!Array.isArray(list)) return 0;
      const have = new Set(learned.map(r => r.lid).filter(Boolean)), t = now();
      let n = 0;
      for (const l of list) {
        if (!l || typeof l !== 'object' || l.kind === 'analysis' || typeof l.id !== 'string' || have.has(l.id) || typeof l.request !== 'string' || !l.request.trim()) continue;
        const m = IMPACT.exec(String(l.impact || ''));
        const r = normalize({
          out: 'accepted', src: 'chat', t: l.when, c: ANY, q: l.request, sc: [], ed: { op: guessOp(l.request) || 'edit', v: null, s: '', m: l.summary },
          kb: m && { finish: +m[1] }, ka: m && { finish: +m[3] }, u: m && m[2], lid: l.id,
        }, t);
        if (!r) continue;
        learned.push(assign(r)); have.add(l.id); n++;
      }
      if (n) settle();
      return n;
    },
  };
}
