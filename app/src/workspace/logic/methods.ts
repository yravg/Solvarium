// FEAT-15 construction methods (ALICE "recipes"), owner decision 2026-10-05: a method library on the project and assignments of a method to a SCOPE
// (activities, a WBS node with its children, an activity code value, a resource, a custom field / location value, or a saved filter). When scopes
// overlap the most specific wins: activity > code / filter / resource / field > WBS (a deeper WBS node beats its parent); a tie at the same rank goes to
// the later assignment and is listed as a conflict. Pure, no DOM: read by the F80 Methods tab, generative.js (change_method what-ifs) and generate.js
// (the strategy generator switches methods per scope). Stored with the version at project.ext.OPT.methods:
//
//   methods = { library: [Method], assign: [Assignment] }
//   Method     { id, name, factor?  duration x factor (rounded up, milestones untouched) | days? fixed duration (days wins over factor),
//                crew? { resId: units } demand set per resource (0 removes it), crewFactor? every demand x factor (rounded), cost? delta per activity,
//                simops? free note (a SIMOPS / space remark shown with the what-if) }
//   Assignment { id, scope, method: methodId, alts?: [methodId] (the other methods the strategy generator may try on this scope) }
//   scope      { kind: 'activity', ids } | { kind: 'wbs', path } | { kind: 'code', value } | { kind: 'resource', res } | { kind: 'field', field, value }
//              | { kind: 'filter', name, ids } (a saved F24 filter; `ids` = its result when saved, re-evaluated by the screen through opts.filterIds)
//
//   normalizeMethods(raw, project) -> { library, assign, dropped: [why] }   unknown ids / resources / methods dropped with the reason
//   scopeIds(project, scope, opts) -> [activity id]                        opts.filterIds(name) -> Set | [] re-evaluates a saved filter
//   resolveMethods(project, assign, opts) -> { byAct: { id: { method, assign, rank } }, conflicts: [{ id, winner, others, tie }] }
//   applyMethods(project, picks, opts) -> { project, cost, touched: [id], notes, simops }   picks = resolveMethods(...).byAct
//   methodLabel(m), scopeLabel(project, scope), findMethod(library, word)
import { wbsCodes } from './wbsCodes.ts';

export type MethodScopeKind = 'activity' | 'wbs' | 'code' | 'resource' | 'field' | 'filter';

export interface ConstructionMethod {
  id?: string;
  name?: string;
  factor?: number | string | null;
  days?: number | string | null;
  crew?: Record<string, number>;
  crewFactor?: number | string | null;
  cost?: number | string | null;
  simops?: string;
  [k: string]: any;
}

export interface MethodAssignment {
  id: string;
  scope: any;
  method: string;
  alts?: string[];
}

const SEP = ' / ';
const eqi = (a: unknown, b: unknown): boolean => String(a).toLowerCase() === String(b).toLowerCase();
export const SCOPE_KINDS: readonly MethodScopeKind[] = ['activity', 'wbs', 'code', 'resource', 'field', 'filter'];
const RANK: Record<string, number> = { activity: 3, code: 2, filter: 2, resource: 2, field: 2, wbs: 1 };
const num = (v: unknown): number | null => (v === '' || v == null ? null : Number.isFinite(+v) ? +v : null);

export const methodsOf = (project: any): { library: ConstructionMethod[]; assign: MethodAssignment[] } => { const m = (((project || {}).ext || {}).OPT || {}).methods || {}; return { library: m.library || [], assign: m.assign || [] }; };

/** activity code values of an activity: a.codes (soft codes) and the P6 codes kept on ext.F16.codes[id] */
const codesOf = (project: any, a: any): string[] => { const f16 = (((project.ext || {}).F16 || {}).codes || {})[a.id] || {}; return [...(a.codes || []), ...Object.values(f16)].map(String); };
const fieldOf = (project: any, a: any, field: string): any => { const v = (a.fields || {})[field]; if (v != null) return v; const f49 = (((project.ext || {}).F49 || {}).values || {})[a.id] || {}; return f49[field] ?? null; };

export function scopeIds(project: any, scope: any, opts: { filterIds?: (name: string) => Iterable<string> | null } = {}): string[] {
  const acts: any[] = project.activities || [];
  if (!scope || !scope.kind) return [];
  switch (scope.kind) {
    case 'activity': { const set = new Set(scope.ids || []); return acts.filter(a => set.has(a.id)).map(a => a.id); }
    case 'wbs': return scope.path ? acts.filter(a => a.wbs && (a.wbs === scope.path || a.wbs.startsWith(scope.path + SEP))).map(a => a.id) : [];
    case 'code': return acts.filter(a => codesOf(project, a).some(c => eqi(c, scope.value))).map(a => a.id);
    case 'resource': return acts.filter(a => (a.req || {})[scope.res] > 0).map(a => a.id);
    case 'field': return acts.filter(a => { const v = fieldOf(project, a, scope.field); return v != null && eqi(v, scope.value); }).map(a => a.id);
    case 'filter': { const live = opts.filterIds ? opts.filterIds(scope.name) : null, set = new Set(live ? [...live] : scope.ids || []); return acts.filter(a => set.has(a.id)).map(a => a.id); }
    default: return [];
  }
}
/** specificity of a scope: activity 3, code / filter / resource / field 2, WBS 1 + depth / 100 (a child node beats its parent) */
export const scopeRank = (scope: any): number => (RANK[scope && scope.kind] || 0) + (scope && scope.kind === 'wbs' && scope.path ? scope.path.split(SEP).length / 100 : 0);

export function scopeLabel(project: any, scope: any): string {
  if (!scope) return '';
  switch (scope.kind) {
    case 'activity': return (scope.ids || []).join(', ');
    case 'wbs': { const code = (wbsCodes(project) as Record<string, any>)[scope.path], name = (project.wbsNames || {})[scope.path] || String(scope.path).split(SEP).pop(); return 'WBS ' + (code ? code + ' ' : '') + name; }
    case 'code': return 'code ' + scope.value;
    case 'resource': { const r = (project.resources || []).find((x: any) => x.id === scope.res); return 'resource ' + (r ? r.name : scope.res); }
    case 'field': return scope.field + ' = ' + scope.value;
    case 'filter': return 'filter ' + scope.name;
    default: return '';
  }
}
export function methodLabel(m: ConstructionMethod | null | undefined): string {
  if (!m) return '';
  const p: string[] = [];
  if (m.days != null) p.push(m.days + ' d'); else if (m.factor != null && m.factor !== 1) p.push('duration x' + m.factor);
  if (m.crew && Object.keys(m.crew).length) p.push(Object.entries(m.crew).map(([r, u]) => r + ' ' + u).join(', '));
  if (m.crewFactor != null && m.crewFactor !== 1) p.push('demand x' + m.crewFactor);
  if (m.cost) p.push('cost ' + (+m.cost > 0 ? '+' : '') + m.cost + '/activity');
  return p.join(', ') || 'as planned';
}
/** a word or phrase -> the library method it names (id, name, name without "method" / "metode", case-insensitive) or null */
export function findMethod(library: ConstructionMethod[], word: unknown): ConstructionMethod | null {
  const w = String(word || '').trim().toLowerCase().replace(/^(?:the\s+)?(?:method|metode)\s+/, '').replace(/\s+(?:method|metode)$/, '');
  if (!w) return null;
  const bare = (s: unknown): string => String(s || '').toLowerCase().replace(/^(?:method|metode)\s+/, '').replace(/\s+(?:method|metode)$/, '');
  return library.find(m => eqi(m.id, w) || eqi(m.name, w)) || library.find(m => bare(m.name) === w) || null;
}

let seq = 0;
const newId = (p: string, taken: Set<string>): string => { let id: string; do { id = p + (++seq).toString(36); } while (taken.has(id)); taken.add(id); return id; };
export function normalizeMethods(raw: any, project: any): { library: ConstructionMethod[]; assign: MethodAssignment[]; dropped: string[] } {
  const dropped: string[] = [], res = new Set((project.resources || []).map((r: any) => r.id)), ids = new Set((project.activities || []).map((a: any) => a.id));
  const taken = new Set<string>(), names = new Set<string>(), library: ConstructionMethod[] = [];
  for (const m of (raw && raw.library) || []) {
    const name = String((m && m.name) || '').trim();
    if (!name) { dropped.push('a method without a name'); continue; }
    if (names.has(name.toLowerCase())) { dropped.push(`method "${name}" twice`); continue; }
    const factor = num(m.factor), days = num(m.days), crewFactor = num(m.crewFactor), cost = num(m.cost);
    if (factor != null && !(factor > 0)) { dropped.push(`method "${name}": duration factor must be above 0`); continue; }
    if (days != null && days < 0) { dropped.push(`method "${name}": days must be 0 or more`); continue; }
    if (crewFactor != null && !(crewFactor >= 0)) { dropped.push(`method "${name}": demand factor must be 0 or more`); continue; }
    const crew: Record<string, number> = {};
    for (const [k, u] of Object.entries(m.crew || {})) { if (!res.has(k)) { dropped.push(`method "${name}": unknown resource ${k}`); continue; } const n = num(u); if (n == null || n < 0) { dropped.push(`method "${name}": ${k} units must be 0 or more`); continue; } crew[k] = n; }
    const id = m.id && !taken.has(String(m.id)) ? (taken.add(String(m.id)), String(m.id)) : newId('m', taken);
    names.add(name.toLowerCase());
    library.push({ id, name, ...(factor != null ? { factor } : {}), ...(days != null ? { days } : {}), ...(Object.keys(crew).length ? { crew } : {}), ...(crewFactor != null ? { crewFactor } : {}), ...(cost ? { cost } : {}), ...(m.simops && String(m.simops).trim() ? { simops: String(m.simops).trim() } : {}) });
  }
  const known = new Set(library.map(m => m.id)), aTaken = new Set<string>(), assign: MethodAssignment[] = [];
  const wbs = new Set(Object.keys(wbsCodes(project)));
  for (const a of (raw && raw.assign) || []) {
    const s = a && a.scope;
    if (!s || !SCOPE_KINDS.includes(s.kind)) { dropped.push('an assignment without a scope'); continue; }
    if (!known.has(a.method)) { dropped.push(`assignment to an unknown method ${a.method}`); continue; }
    let scope: any;
    if (s.kind === 'activity') { const keep = [...new Set<string>((s.ids || []).map(String))].filter(x => ids.has(x)); if (!keep.length) { dropped.push('an activity assignment with no known activity'); continue; } scope = { kind: 'activity', ids: keep }; }
    else if (s.kind === 'wbs') { if (!wbs.has(s.path)) { dropped.push(`unknown WBS ${s.path}`); continue; } scope = { kind: 'wbs', path: s.path }; }
    else if (s.kind === 'code') { if (!String(s.value || '').trim()) { dropped.push('a code assignment without a value'); continue; } scope = { kind: 'code', value: String(s.value).trim() }; }
    else if (s.kind === 'resource') { if (!res.has(s.res)) { dropped.push(`unknown resource ${s.res}`); continue; } scope = { kind: 'resource', res: s.res }; }
    else if (s.kind === 'field') { if (!String(s.field || '').trim() || s.value == null || s.value === '') { dropped.push('a field assignment without field and value'); continue; } scope = { kind: 'field', field: String(s.field).trim(), value: String(s.value).trim() }; }
    else { if (!String(s.name || '').trim()) { dropped.push('a filter assignment without a filter name'); continue; } scope = { kind: 'filter', name: String(s.name).trim(), ids: [...new Set<string>(s.ids || [])].filter(x => ids.has(x)) }; }
    const alts = [...new Set<string>((a.alts || []).map(String))].filter(x => known.has(x) && x !== a.method);
    const id = a.id && !aTaken.has(String(a.id)) ? (aTaken.add(String(a.id)), String(a.id)) : newId('s', aTaken);
    assign.push({ id, scope, method: a.method, ...(alts.length ? { alts } : {}) });
  }
  return { library, assign, dropped };
}

/** which method each activity gets: the most specific scope wins; activities covered by two scopes with different methods are conflicts */
export function resolveMethods(project: any, assign: MethodAssignment[], opts: { library?: ConstructionMethod[]; filterIds?: (name: string) => Iterable<string> | null } = {}): { byAct: Record<string, { method: ConstructionMethod; assign: MethodAssignment; rank: number }>; conflicts: any[] } {
  const lib = opts.library || methodsOf(project).library, byId = new Map(lib.map(m => [m.id, m]));
  const cover = new Map<string, Array<{ assign: MethodAssignment; method: ConstructionMethod; rank: number; order: number }>>();
  assign.forEach((a, order) => {
    const m = byId.get(a.method); if (!m) return;
    const rank = scopeRank(a.scope);
    for (const id of scopeIds(project, a.scope, opts)) { if (!cover.has(id)) cover.set(id, []); cover.get(id)!.push({ assign: a, method: m, rank, order }); }
  });
  const byAct: Record<string, { method: ConstructionMethod; assign: MethodAssignment; rank: number }> = {}, conflicts: any[] = [];
  for (const [id, list] of cover) {
    const sorted = list.slice().sort((x, y) => y.rank - x.rank || y.order - x.order), win = sorted[0];
    byAct[id] = { method: win.method, assign: win.assign, rank: win.rank };
    const seen = new Set([win.method.id]), others = sorted.slice(1).filter(x => !seen.has(x.method.id) && (seen.add(x.method.id), true)); // one row per overruled method
    if (others.length) conflicts.push({ id, winner: { assign: win.assign.id, method: win.method.name, scope: win.assign.scope.kind }, others: others.map(x => ({ assign: x.assign.id, method: x.method.name, scope: x.assign.scope.kind })), tie: others.some(x => x.rank === win.rank) });
  }
  return { byAct, conflicts };
}

/** one method on one activity, from its as-planned numbers: the first method kept them on a.methodBase { dur, req }, so switching A -> B -> as planned
 *  never compounds; m = null restores the as-planned duration and demand */
export function methodOn(a: any, m: ConstructionMethod | null | undefined): any {
  const base = a.methodBase || { dur: a.dur, req: { ...(a.req || {}) } };
  if (!m) { const out = { ...a, dur: base.dur, req: { ...base.req } }; delete out.methodBase; delete out.method; return out; }
  const out = { ...a, dur: base.dur, req: { ...base.req }, methodBase: { dur: base.dur, req: { ...base.req } }, method: m.id };
  if (m.days != null) out.dur = base.dur > 0 ? +m.days : base.dur;
  else if (m.factor != null && base.dur > 0) out.dur = Math.max(1, Math.ceil(base.dur * +m.factor));
  if (m.crewFactor != null) for (const k of Object.keys(out.req)) out.req[k] = Math.max(0, Math.round(out.req[k] * +m.crewFactor));
  for (const [k, u] of Object.entries(m.crew || {})) { if (u > 0) out.req[k] = u; else delete out.req[k]; }
  return out;
}
export function applyMethods(project: any, byAct: Record<string, { method: ConstructionMethod }>): { project: any; cost: number; touched: string[]; notes: string[]; simops: string[] } {
  let cost = 0; const touched: string[] = [], simops = new Set<string>(), count = new Map<ConstructionMethod, number>();
  const activities = project.activities.map((a: any) => {
    const pick = byAct[a.id]; if (!pick) return a;
    if (a.method === pick.method.id) return a; // already on this method
    touched.push(a.id); cost += +(pick.method.cost || 0); if (pick.method.simops) simops.add(pick.method.name + ': ' + pick.method.simops);
    count.set(pick.method, (count.get(pick.method) || 0) + 1);
    return methodOn(a, pick.method);
  });
  const notes = [...count].map(([m, n]) => `Method ${m.name} on ${n} activit${n > 1 ? 'ies' : 'y'} (${methodLabel(m)}).`);
  return { project: { ...project, activities }, cost, touched, notes, simops: [...simops] };
}
