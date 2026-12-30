// F48 Fragnet library (SP-13-04, SP-18-10, SP-20-10): a fragnet is a phase taken out of a project as a reusable sub-network and kept in the user's library;
// inserting it into a host schedule remaps the activity codes (CPREF prefix, CPOST suffix, CFROM -> CREPL replace), multiplies the scalable items (CMULT),
// ties the new network into the host with validated links, and drops every link that left the phase when it was taken out. Pure: no state, no storage.
//
//   makeFragnet(project, phase, { name, at })          -> { fragnet, dropped } | { error }     the phase as library content (progress and absolute dates stripped)
//   saveToLibrary(lib, fragnet) / removeFromLibrary(lib, id) / setScale(fragnet, itemId, bool) / bumpVersion: the library is a plain array
//   planInsert(host, fragnet, o)                       -> { errors:[{code,detail}], rows, ties, project?, ids? }   preview and result in one call
//   o = { mult, prefix, suffix, from, repl, phase, scale:{ [itemId]: bool }, after:[{id,type,lag}], before:[{id,type,lag}] }
// A scalable item (item.scalable !== false) multiplies its duration (whole days, half up, at least 1), planned volume, exact hours and fixed cost by mult;
// a non-scalable one stays as it is; resource quantities never scale (more volume, same crew, longer). A milestone stays a milestone.
import { copyPhaseAsProject, insertProjectAsPhase } from './phaseOps.ts';
import { scalePreview } from './activityTypes.ts';
import { parsePredText } from '../../util/preds.ts';

export interface Fragnet {
  id: string;
  name: string;
  version: number;
  phase: string;
  from?: string;
  at?: string;
  count: number;
  dropped?: number;
  sourceKind?: 'benchmark' | 'benchmark_assumption' | 'default' | string;
  durationSourceKind?: 'benchmark' | 'benchmark_assumption' | 'default' | string;
  sourceNote?: string;
  tieIn?: { after?: string; before?: string };
  items: Record<string, any>[];
  resources: Record<string, any>[];
}

export interface FragnetTie {
  id: string;
  type: string;
  lag: number;
}

export interface FragnetInsertOpts {
  mult?: number | string | null;
  prefix?: string;
  suffix?: string;
  from?: string;
  repl?: string;
  phase?: string;
  scale?: Record<string, boolean>;
  after?: Array<{ id?: string; type?: string; lag?: number | string | null }>;
  before?: Array<{ id?: string; type?: string; lag?: number | string | null }>;
}

export interface FragnetInsertRow {
  from: string;
  to: string;
  name: string;
  scalable: boolean;
  dur: [number, number];
  vol: [number | null, number | null];
  unit: string;
  cost: [number, number];
  cons: [number, number];
  item: Record<string, any>;
}

export const MAX_MULT = 1000;
export const LINK_TYPES = ['FS', 'SS', 'FF', 'SF'];
const PROGRESS = ['status', 'actStart', 'actFinish', 'remain', 'pct', 'cstr', 'cstr2']; // progress and absolute-date constraints do not travel with a fragnet
const round6 = (x: number): number => Math.round(x * 1e6) / 1e6;
const slug = (s: unknown): string => String(s).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'fragnet';

/** the phase as a fragnet: { fragnet: { id, name, version, phase, from, at, count, dropped, items, resources }, dropped: [{from,to}] } */
export function makeFragnet(
  project: Record<string, any>,
  phase: string,
  { name, at }: { name?: string; at?: string } = {},
): { fragnet: Fragnet; dropped: Array<{ from: string; to: string }>; error?: undefined } | { error: string; fragnet?: undefined; dropped?: undefined } {
  const c = copyPhaseAsProject(project as any, phase);
  if (c.error) return { error: c.error };
  const items = c.project!.activities.map((a: any) => {
    const x: Record<string, any> = { ...a, preds: (a.preds || []).map((p: any) => ({ ...p })), req: { ...(a.req || {}) } };
    for (const k of PROGRESS) delete x[k];
    if (x.vol) x.vol = { ...x.vol, done: 0 };
    return x;
  });
  const nm = String(name || phase).trim();
  return { fragnet: { id: slug(nm), name: nm, version: 1, phase, from: project.name || '', at: at || '', count: items.length, dropped: c.dropped!.length, items, resources: c.project!.resources || [] }, dropped: c.dropped! };
}

/** same name replaces the entry and takes the next version number (a library keeps one entry per name) */
export function saveToLibrary(lib: Fragnet[], fragnet: Fragnet | undefined): Fragnet[] {
  if (!fragnet) return lib;
  const i = lib.findIndex(f => f.id === fragnet.id);
  if (i < 0) return [...lib, fragnet];
  const out = lib.slice(); out[i] = { ...fragnet, version: lib[i].version + 1 };
  return out;
}
export const libraryToJson = (lib: Fragnet[]): string => JSON.stringify({ format: 'schedmate-fragnets', v: 1, fragnets: lib }, null, 1);
/** a library file back to fragnets: every item needs a code, a duration >= 0 and a predecessor list, or the file is refused whole */
export function parseLibrary(text: unknown): { fragnets: Fragnet[]; problems: Array<{ code: string; detail: string }> } {
  let o: any; try { o = typeof text === 'string' ? JSON.parse(text) : text; } catch (e: any) { return { fragnets: [], problems: [{ code: 'json', detail: String(e.message || e) }] }; }
  const list = Array.isArray(o) ? o : o && Array.isArray(o.fragnets) ? o.fragnets : null;
  if (!list) return { fragnets: [], problems: [{ code: 'not_library', detail: '' }] };
  const problems: Array<{ code: string; detail: string }> = [];
  list.forEach((f: any, i: number) => {
    const name = f && String(f.name || '').trim();
    if (!name) problems.push({ code: 'frag_name', detail: String(i + 1) });
    else if (!Array.isArray(f.items) || !f.items.length || f.items.some((a: any) => !a || !String(a.id || '').trim() || !(Number(a.dur) >= 0) || !Array.isArray(a.preds))) problems.push({ code: 'frag_items', detail: name });
  });
  if (problems.length) return { fragnets: [], problems };
  return { fragnets: list.map((f: any) => ({ ...f, id: (f.id && String(f.id).trim()) || slug(f.name), version: Math.max(1, f.version | 0), count: f.items.length, resources: f.resources || [] })), problems };
}
export const removeFromLibrary = (lib: Fragnet[], id: string): Fragnet[] => lib.filter(f => f.id !== id);
export const setScale = (fragnet: Fragnet | undefined, itemId: string, on: boolean): Fragnet => ({ ...fragnet!, items: fragnet!.items.map(a => (a.id === itemId ? { ...a, scalable: !!on } : a)) });

const isScalable = (a: Record<string, any>, o: FragnetInsertOpts): boolean => (o.scale && Object.prototype.hasOwnProperty.call(o.scale, a.id) ? !!o.scale[a.id] : a.scalable !== false);
function scaled(host: Record<string, any>, a: Record<string, any>, k: number): Record<string, any> {
  if (k === 1) return a;
  const sp = scalePreview(host, { ...a, scalable: true }, k);
  const x: Record<string, any> = { ...a, dur: a.dur > 0 ? sp.days[1] : 0 };
  if (a.vol) x.vol = { ...a.vol, plan: round6(a.vol.plan * k) };
  if (a.durH > 0) x.durH = round6(a.durH * k);
  if (a.fixedCost > 0) x.fixedCost = round6(a.fixedCost * k);
  return x;
}

function acyclic(acts: Record<string, any>[]): boolean {
  const ids = new Set<string>(acts.map(a => a.id)), indeg = new Map<string, number>(acts.map(a => [a.id, 0])), out = new Map<string, string[]>(acts.map(a => [a.id, []]));
  for (const a of acts) for (const p of a.preds || []) if (ids.has(p.id)) { indeg.set(a.id, indeg.get(a.id)! + 1); out.get(p.id)!.push(a.id); }
  const q = [...indeg].filter(([, d]) => d === 0).map(([id]) => id); let n = 0;
  while (q.length) { const x = q.pop()!; n++; for (const s of out.get(x)!) { indeg.set(s, indeg.get(s)! - 1); if (indeg.get(s) === 0) q.push(s); } }
  return n === acts.length;
}

/** the new code of every item: prefix + code with from -> repl + suffix */
export const remapId = (id: string, o: Pick<FragnetInsertOpts, 'prefix' | 'from' | 'repl' | 'suffix'>): string => (o.prefix || '') + (o.from ? String(id).split(o.from).join(o.repl || '') : String(id)) + (o.suffix || '');

export function planInsert(host: Record<string, any>, fragnet: Fragnet | null | undefined, o: FragnetInsertOpts = {}) {
  const errors: Array<{ code: string; detail: string }> = [], err = (code: string, detail = '') => { errors.push({ code, detail }); };
  const k = o.mult == null || o.mult === '' ? 1 : Number(o.mult);
  if (!(Number.isFinite(k) && k > 0 && k <= MAX_MULT)) err('mult', String(o.mult));
  if (!fragnet || !fragnet.items.length) err('empty');
  if (errors.length) return { errors, rows: [] as FragnetInsertRow[], ties: { after: [] as FragnetTie[], before: [] as FragnetTie[] } };
  const f = fragnet!;
  const map = new Map<string, string>(f.items.map(a => [a.id, remapId(a.id, o)])), taken = new Set<string>(host.activities.map((a: any) => a.id)), seen = new Set<string>();
  for (const id of map.values()) {
    if (!/^\S+$/.test(id)) err('bad_id', id);
    else if (seen.has(id)) err('dup_id', id);
    else if (taken.has(id)) err('clash', id);
    seen.add(id);
  }
  const ties: { after: FragnetTie[]; before: FragnetTie[] } = { after: [], before: [] };
  for (const side of ['after', 'before'] as const) {
    for (const t of o[side] || []) {
      const tie: FragnetTie = { id: String(t.id || '').trim(), type: t.type || 'FS', lag: t.lag == null || t.lag === '' ? 0 : Number(t.lag) };
      if (!taken.has(tie.id)) err('tie_unknown', tie.id);
      else if (!LINK_TYPES.includes(tie.type)) err('tie_type', tie.type);
      else if (!Number.isInteger(tie.lag)) err('tie_lag', String(t.lag));
      else if (!ties[side].some(x => x.id === tie.id)) ties[side].push(tie);
    }
  }
  const rate = new Map<string, number>((f.resources || []).map(r => [r.id, r.rate || 0]));
  const units = (x: any): number => Object.values(x.req || {}).reduce<number>((s, n) => s + (+(n as any) || 0), 0), money = (x: any): number => Object.entries(x.req || {}).reduce<number>((s, [id, n]) => s + (+(n as any) || 0) * (rate.get(id) || 0), 0);
  const rows: FragnetInsertRow[] = f.items.map(a => {
    const on = isScalable(a, o), b = on ? scaled(host, a, k) : a, v = (x: any): number | null => (x.vol ? x.vol.plan : null);
    // cost = fixed cost + resource units x rate x duration; consumption = resource unit-days (the crew stays, the duration scales)
    const cost = (x: any) => round6((x.fixedCost || 0) + x.dur * money(x)), cons = (x: any) => round6(x.dur * units(x));
    return { from: a.id, to: map.get(a.id)!, name: a.name, scalable: on, dur: [a.dur, b.dur], vol: [v(a), v(b)], unit: (a.vol && a.vol.unit) || '', cost: [cost(a), cost(b)], cons: [cons(a), cons(b)], item: b };
  });
  const sum = (i: 0 | 1) => (key: 'cost' | 'cons') => rows.reduce((s, r) => s + r[key][i], 0), totals = { cost: [round6(sum(0)('cost')), round6(sum(1)('cost'))] as [number, number], cons: [round6(sum(0)('cons')), round6(sum(1)('cons'))] as [number, number] };
  if (errors.length) return { errors, rows, ties, totals };
  const inner = new Set<string>(f.items.map(a => a.id)), hasSucc = new Set<string>(f.items.flatMap(a => (a.preds || []).filter((p: any) => inner.has(p.id)).map((p: any) => p.id)));
  const sub = {
    name: o.phase || f.name,
    activities: rows.map(r => ({ ...r.item, id: r.to, wbs: relWbs(r.item.wbs, f.phase), preds: (r.item.preds || []).filter((p: any) => inner.has(p.id)).map((p: any) => ({ ...p, id: map.get(p.id) })) })),
    resources: f.resources,
  };
  for (const a of sub.activities) delete (a as any).scalable;
  const r = insertProjectAsPhase(host as any, sub as any, { phase: o.phase || f.name });
  if (r.error) return { errors: [{ code: 'clash', detail: r.error }], rows, ties };
  const newIds = new Set<string>(sub.activities.map(a => a.id)), starts = sub.activities.filter(a => !a.preds.length).map(a => a.id), ends = f.items.filter(a => !hasSucc.has(a.id)).map(a => map.get(a.id)!);
  const acts = r.project!.activities.map((a: any) => {
    if (newIds.has(a.id) && starts.includes(a.id)) return { ...a, preds: [...a.preds, ...ties.after.map(t => ({ ...t }))] };
    const add = ties.before.filter(t => t.id === a.id);
    return add.length ? { ...a, preds: [...a.preds, ...add.flatMap(t => ends.map(e => ({ id: e, type: t.type, lag: t.lag })))] } : a;
  });
  if (!acyclic(acts)) return { errors: [{ code: 'cycle', detail: '' }], rows, ties };
  return { errors, rows, ties, totals, project: { ...r.project!, activities: acts }, ids: [...newIds], starts, ends };
}
/** the tie-in table: one row per token of the after / before text (host activity, link type, lag, the fragnet item it ties to and whether the token checks out) */
export function tieRows(text: unknown, ids: Iterable<any>, side: 'after' | 'before', fragnet: Fragnet | null | undefined, o: Record<string, any> = {}) {
  const items = fragnet ? fragnet.items : [], inner = new Set<string>(items.map(a => a.id));
  const hasSucc = new Set<string>(items.flatMap(a => (a.preds || []).filter((p: any) => inner.has(p.id)).map((p: any) => p.id)));
  const pick = side === 'after' ? items.filter(a => !(a.preds || []).some((p: any) => inner.has(p.id))) : items.filter(a => !hasSucc.has(a.id)), to = pick.map(a => remapId(a.id, o));
  const idSet = ids instanceof Set ? ids : new Set(ids);
  return String(text == null ? '' : text).split(',').map(x => x.trim()).filter(Boolean).map(tok => {
    const r = parsePredText(tok, '', idSet, ''), l = r.links[0];
    return { side, text: tok, ok: !r.errors.length && !!l, host: l ? l.id : '', type: l ? l.type : '', lag: l ? l.lag : 0, items: to, error: r.errors[0] || '' };
  });
}
const relWbs = (wbs: string | undefined, phase: string): string => (wbs && wbs.startsWith(phase + ' / ') ? wbs.slice(phase.length + 3) : '');
