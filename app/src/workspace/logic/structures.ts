// F21 WBS / phases and additional structures (OBS, RBS, MBS, structures by fields): the trees, roll-ups and phase operations. Pure.
//
// Main WBS = the day grid's a.wbs path ('Phase / Sub-phase') of every activity, so the Gantt regroups as soon as a path changes; each node
// gets a stable code kept as feature data (project.ext.F21.codes: path -> code; a rename keeps the code). Empty phases live in ext.F21.empty.
// Additional structures (ext.F21.structures) are { code, name, type: OBS | RBS | MBS | PBS | WBS, kind, hidden }:
//   kind 'manual'     nodes [{ code, name, parent }] and one membership per activity: a.struct[structCode] = nodeCode (at most one node per structure)
//   kind 'resources'  RBS derived from the main resource of each activity (largest demand), Unassigned otherwise
//   kind 'fields'     built from field values: byFields { fields: [key, ...], delimiter, filter: { field, value } | null, sort: 'asc' | 'desc', includeNew,
//                     byFormula, useFilter, filterName } regenerated whenever the values change; includeNew = false freezes the members at build time
//                     (byFields.members). byFormula: every entry of fields is an F49 formula and its value names the node at that level (ASSUMED: Spider's wbs
//                     head also has a separate Formula column; its meaning is undocumented, so an import keeps its text as spider.formula and does not run it). useFilter +
//                     filterName: only the activities that pass that saved filter (F24) are members (Spider f_UseFilter + f_FilterCode).
//   kind 'programme'  the PBS of the project's programme (ext.F75.prog) as a read-only tree for the selector bar; its objects are member projects
// Evidence (eng-C, 2026-10-13): in the 1km_road / Project_1 / FinMat JSON exports (13 files) every wbs head has ByFormula = No and an empty Formula, every obs / rbs / mbs head
// RespStruct = Yes, and two additional WBS heads RespStruct = No; ByFormula = Yes occurs only on cost components and user fields. So the structure formula is unproven (ASSUMED).
// main: true on a structure = Spider RespStruct ("main"): one main structure per type (verified: Yes on the main head, No on the extra WBS heads). Spider says a main structure must be complete, but not which objects
// it counts; a real export has an OBS that is main and lists resources only, so no completeness check is made (ASSUMED: none).
// Phase attributes (ext.F21.attrs[structCode][nodeCode]): priority, manager, costs / mats [{ name, plan, fact, total, contr, risk }].
// Roll-ups: start, finish, duration, cost (activity cost + phase-level entries, each counted once), volume (key-volume rule), resource-hours.
// When the project carries a Spider source the main WBS is written to its wbsCont / wbsObjects (export and re-import keep codes and tree).
import { dphOf, volumeOf, hpdFor } from './activityTypes.ts';
import { cloneSrc } from './c02common.ts';
import { wbsPaths, wbsCodes, mainWbsCode } from './wbsCodes.ts';
import { compile, evaluate } from './formula.ts';
import { computeTable, STANDARD, extOf as userFieldsOf } from './userFields.js';
import { evalFilter, savedOf } from './filterBuilder.ts';
import * as E from '../../engine/engine.js';
import { bestEffort } from '../../util/safe.ts';

export const MAIN = 'struct_main';
export const PBS = 'struct_pbs';
const SEP = ' / ';
const n = (v?: any) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const ext = (p?: any) => (p.ext && p.ext.F21) || {};
const withExt = (p?: any, patch?: any) => ({ ...p, ext: { ...(p.ext || {}), F21: { ...ext(p), ...patch } } });
const parentPath = (path?: any) => { const i = path.lastIndexOf(SEP); return i < 0 ? '' : path.slice(0, i); };
const leafName = (path?: any) => { const i = path.lastIndexOf(SEP); return i < 0 ? path : path.slice(i + SEP.length); };
export const mainResourceOf = (a?: any) => Object.keys(a.req || {}).filter((k?: any) => a.req[k] > 0).sort((x?: any, y?: any) => (a.req[y] - a.req[x]) || (x < y ? -1 : 1))[0] || null;

// ---------------------------------------------------------------- main WBS
// the paths and stable outline codes live in wbsCodes.js (light: the agent parser and the method scopes read them without this module)
const allPaths = wbsPaths;
export { wbsCodes };
export function mainTree(project?: any) {
  const codes = wbsCodes(project), paths = allPaths(project);
  const nodes = paths.map((p?: any) => ({ code: (codes as Record<string, any>)[p], path: p, name: leafName(p), parent: parentPath(p) ? (codes as Record<string, any>)[parentPath(p)] : null, level: p.split(SEP).length, acts: [] }));
  const byPath = new Map(nodes.map((x?: any) => [x.path, x]));
  const loose: any[] = [];
  for (const a of project.activities) { const x = a.wbs && byPath.get(a.wbs); if (x) x.acts.push(a.id); else loose.push(a.id); }
  return finishTree(nodes, loose, { code: MAIN, name: 'WBS 1', type: 'WBS', kind: 'main' });
}
const ROOT = Symbol('root'); // the key of the top level: a node whose code is '' must not be its own top level
function finishTree(nodes?: any, loose?: any, struct?: any) {
  const byCode = new Map(nodes.map((x?: any) => [x.code, x]));
  // A parent chain that closes on itself (a node under itself, A under B under A; imported structure rows) would recurse for ever below. Cut it at the node
  // that closes it (that node becomes a top-level node, nothing is dropped); one pass, each node is walked once.
  const seenUp = new Set<any>();
  for (const x of nodes) {
    const walked: any[] = []; let p = x;
    while (p && !seenUp.has(p)) { seenUp.add(p); walked.push(p); p = p.parent ? byCode.get(p.parent) : null; }
    if (p && walked.includes(p)) walked[walked.length - 1].parent = null;
  }
  const kids = new Map<any, any>(); for (const x of nodes) { const k = x.parent || ROOT; (kids.get(k) || kids.set(k, []).get(k)).push(x); }
  const all = (x?: any) => (x._all || (x._all = [...x.acts, ...(kids.get(x.code) || []).flatMap(all)]));
  // depth-first order, parents before children (the table order)
  const order: any[] = []; const walk = (k?: any, lvl?: any) => { for (const x of kids.get(k) || []) { x.level = lvl; order.push(x); walk(x.code, lvl + 1); } }; walk(ROOT, 1);
  for (const x of order) { x.all = all(x); x.children = (kids.get(x.code) || []).map((c?: any) => c.code); }
  return { struct, nodes: order, byCode, loose };
}

// ---------------------------------------------------------------- structures
export function structureList(project?: any) {
  const extra = ext(project).structures;
  const list = extra || [{ code: 'struct_rbs', name: 'RBS 1', type: 'RBS', kind: 'resources' }];
  return [{ code: MAIN, name: 'WBS 1', type: 'WBS', kind: 'main' }, ...list];
}
// the selector bar: the structures and, when the project carries a programme with PBS nodes, its PBS
export function selectorList(project?: any) {
  const prog = ((project.ext || {}).F75 || {}).prog;
  return [...structureList(project), ...(prog && prog.pbs && prog.pbs.length ? [{ code: PBS, name: prog.name, type: 'PBS', kind: 'programme' }] : [])];
}
export const structLabel = (s?: any) => s.name + ' (Code: ' + s.code + ')';
export const FIELDS = {
  discipline: { label: 'Discipline (activity code name)', of: (a?: any) => (a.codes || [])[0] || null },
  code: { label: 'Activity code', of: (a?: any) => (a.codes || [])[1] || null },
  mainRes: { label: 'Main resource', of: (a?: any) => mainResourceOf(a) },
  cal: { label: 'Calendar', of: (a?: any, p?: any) => a.cal || p.defaultCal },
  type: { label: 'Type DPH', of: (a?: any) => dphOf(a) },
  phase: { label: 'WBS phase (top level)', of: (a?: any) => (a.wbs ? a.wbs.split(SEP)[0] : null) },
  status: { label: 'Status', of: (a?: any) => a.status || 'NotStart' },
};
export const fieldValue = (project?: any, a?: any, key?: any) => ((FIELDS as Record<string, any>)[key] ? (FIELDS as Record<string, any>)[key].of(a, project) : ((a.fields || {})[key] ?? null));
const nodeName = (v?: any) => (v == null || v === '' || v instanceof Error ? 'Other' : String(v));
const formulaNames = (project?: any) => [...STANDARD, ...userFieldsOf(project).fields.map((d?: any) => d.code), ...Object.keys(FIELDS)];
// the node names of one activity in a structure by fields, one per entry of byFields.fields
function partsFn(project?: any, bf?: any) {
  const list = bf.fields || [];
  if (!bf.byFormula) return (a?: any) => list.map((k?: any) => nodeName(fieldValue(project, a, k)));
  const tab = computeTable(project), cs = list.map((t?: any) => compile(t, { fields: formulaNames(project) }));
  return (a?: any) => cs.map((c?: any) => {
    if (!c.ok) return 'Other';
    const row = tab.values.get(a.id) || {}, std = tab.std.get(a.id) || {};
    const r = evaluate(c.ast, { get: (k?: any) => (k in row ? row[k] : k in std ? std[k] : fieldValue(project, a, k)) });
    return nodeName(r.ok ? r.value : null);
  });
}
// null, or why a structure by fields cannot be built (a formula that does not compile, a saved filter that is not there)
function checkByFields(project?: any, bf?: any) {
  if (bf.byFormula) for (const t of bf.fields || []) {
    const c = compile(t, { fields: formulaNames(project) });
    if (!c.ok) return 'Formula "' + t + '": error at position ' + c.error.pos + ': ' + c.error.message;
    if (c.aggs && c.aggs.length) return 'Formula "' + t + '": an aggregate is not allowed, a structure formula reads one activity';
  }
  if (bf.useFilter && !savedOf(project).some((x?: any) => x.name === bf.filterName)) return 'no saved filter ' + (bf.filterName || '(none chosen)');
  return null;
}
// the CPM context a saved filter reads (critical, float, dates), solved once per project object; a project that does not solve filters on its plain fields
const cpmCache = new WeakMap();
function filterCtx(project?: any) {
  if (!cpmCache.has(project)) { let cpm: any; try { cpm = E.solveCPM(project); } catch (e: any) { bestEffort('not schedulable: plain fields only')(e); } cpmCache.set(project, { E, cpm: cpm && cpm.ok === false ? undefined : cpm, day0: Date.parse(project.startDate || '2024-07-15') }); }
  return cpmCache.get(project);
}
export function treeOf(project?: any, s?: any, ctx?: any) {
  if (!s || s.kind === 'main') return mainTree(project);
  if (s.kind === 'resources') {
    const res = project.resources || [], nodes = res.map((r?: any) => ({ code: r.id, path: r.id, name: r.name || r.id, parent: null, acts: [] })), loose: any[] = [];
    const byCode = new Map(nodes.map((x?: any) => [x.code, x]));
    let other: any = null;
    for (const a of project.activities) { const r = mainResourceOf(a); if (r && byCode.get(r)) (byCode as any).get(r).acts.push(a.id); else { if (!other) { other = { code: '~none', path: '~none', name: 'Unassigned', parent: null, acts: [] }; nodes.push(other); } other.acts.push(a.id); } }
    return finishTree(nodes, loose, s);
  }
  if (s.kind === 'fields') {
    const bf = s.byFields || { fields: [] }, nodes: any[] = [], byPath = new Map<any, any>(), loose: any[] = [];
    const frozen = bf.includeNew === false && bf.members ? bf.members : null;
    const ensure = (parts?: any) => {
      let parent: any = null, path = '';
      parts.forEach((v?: any) => {
        path = path ? path + (bf.delimiter || SEP) + v : v;
        if (!byPath.has(path)) { const x = { code: path, path, name: v, parent, acts: [] }; byPath.set(path, x); nodes.push(x); }
        parent = path;
      });
      return byPath.get(path);
    };
    let acts = project.activities.filter((a?: any) => !bf.filter || !bf.filter.field || String(fieldValue(project, a, bf.filter.field) ?? '') === String(bf.filter.value));
    // f_UseFilter. ASSUMED: a saved filter deleted afterwards no longer narrows the structure (it shows every activity)
    const sv = bf.useFilter && savedOf(project).find((x?: any) => x.name === bf.filterName);
    if (sv) { const ids = evalFilter(project, sv.def, ctx || filterCtx(project)).ids; acts = acts.filter((a?: any) => ids.has(a.id)); }
    if (frozen) acts = acts.filter((a?: any) => a.id in frozen);
    const partsOf = frozen ? null : partsFn(project, bf);
    for (const a of acts) {
      const parts = frozen ? frozen[a.id] : partsOf!(a);
      if (!parts || !parts.length) { loose.push(a.id); continue; }
      ensure(parts).acts.push(a.id);
    }
    for (const a of project.activities) if (!acts.includes(a)) loose.push(a.id);
    const dir = bf.sort === 'desc' ? -1 : 1;
    nodes.sort((x?: any, y?: any) => (Number(x.name === 'Other') - Number(y.name === 'Other')) || (x.path < y.path ? -dir : x.path > y.path ? dir : 0));
    return finishTree(nodes, loose, s);
  }
  if (s.kind === 'programme') {
    const prog = project.ext.F75.prog;
    return finishTree(prog.pbs.map((x?: any) => ({ code: x.id, path: x.id, name: x.name, parent: x.parent || null, acts: [], projects: prog.members.filter((m?: any) => m.node === x.id).map((m?: any) => ({ code: m.id, name: m.name })) })), [], s);
  }
  // manual
  const nodes = (s.nodes || []).map((x?: any) => ({ ...x, path: x.code, acts: [] })), byCode = new Map(nodes.map((x?: any) => [x.code, x])), loose: any[] = [];
  for (const a of project.activities) { const c = (a.struct || {})[s.code]; if (c && byCode.get(c)) (byCode as any).get(c).acts.push(a.id); else loose.push(a.id); }
  return finishTree(nodes, loose, s);
}
// the members of a manual node that are not activities (resources of an OBS / RBS, materials of an MBS, as a Spider file lists them): [{ code, name, type }]
export function nodeObjects(project?: any, node?: any) {
  const acts = new Set(project.activities.map((a?: any) => String(a.id))), res = new Map((project.resources || []).map((r?: any) => [String(r.id), r])), mats = ((project.ext || {}).F59 || {}).materials || [];
  const projects = (node.projects || []).map((p?: any) => ({ code: p.code, name: p.name, type: 'project' }));
  return [...projects, ...(node.objs || []).filter((c?: any) => !acts.has(String(c))).map((c?: any) => {
    const r = res.get(String(c)), m = !r && mats.find((x?: any) => x.id === c || x.code === c);
    return r ? { code: String(c), name: (r as any).name || String(c), type: 'resource' } : m ? { code: String(c), name: m.name || String(c), type: 'material' } : { code: String(c), name: String(c), type: 'object' };
  })];
}
// one activity, the node it sits in for every structure (the WBS-OBS cross view)
export function membership(project?: any, a?: any) {
  const out: Record<string, any> = {};
  for (const s of structureList(project)) {
    const t = treeOf(project, s), x = t.nodes.find((nd?: any) => nd.acts.includes(a.id));
    out[s.code] = x ? { code: x.code, name: x.name, path: x.path } : null;
  }
  return out;
}

// ---------------------------------------------------------------- roll-ups
// cost of an activity: demand x day rate x days (+ its fixed cost); resource-hours: demand x hours
export function activityCost(project?: any, a?: any) {
  const rate = (r?: any) => ((project.resources || []).find((x?: any) => x.id === r) || {}).rate || 0;
  return (Object.entries(a.req || {}) as [string, any][]).reduce((s: any, [r, q]: any) => s + (q > 0 ? q * rate(r) * a.dur : 0), 0) + n(a.fixedCost);
}
export function rollup(project?: any, ids?: any, { solved, attrsOf = () => null, nodeCodes = [] }: any = {}) {
  const map = new Map(project.activities.map((a?: any) => [a.id, a]));
  const acts = ids.map((id?: any) => map.get(id)).filter(Boolean);
  let start: any = null, finish: any = null;
  for (const a of acts) { const r = solved && solved.rows.get(a.id); if (!r) continue; if (start == null || r.s < start) start = r.s; if (finish == null || r.f > finish) finish = r.f; }
  const hours = (a?: any) => (a.durH > 0 ? a.durH : a.dur * hpdFor(project, a.cal));
  const actCost = acts.reduce((s?: any, a?: any) => s + activityCost(project, a), 0);
  let phaseCost = 0;
  for (const c of nodeCodes) { const at = attrsOf(c); if (at && at.costs) phaseCost += at.costs.reduce((s?: any, e?: any) => s + n(e.total != null && e.total !== '' ? e.total : e.plan), 0); }
  const withVol = acts.filter((a?: any) => volumeOf(a).plan > 0), keys = withVol.filter((a?: any) => a.keyVol);
  const volSet = keys.length ? keys : withVol, units = [...new Set(volSet.map((a?: any) => volumeOf(a).unit))];
  const resHours = acts.reduce((s?: any, a?: any) => s + (Object.values(a.req || {}) as any[]).reduce((t?: any, q?: any) => t + (q > 0 ? q * hours(a) : 0), 0), 0);
  const days = start != null && finish != null ? Math.round((finish - start) / 86400000) + 1 : null;
  return { count: acts.length, start, finish, days, actCost, phaseCost, cost: actCost + phaseCost, volume: volSet.reduce((s?: any, a?: any) => s + volumeOf(a).plan, 0), volUnit: units.length === 1 ? units[0] : units.length ? 'mixed' : '', keyRule: keys.length > 0, resHours };
}
// the working-day duration of a set on the day grid (the Gantt summary row's figure)
export function workingDays(project?: any, solved?: any, ids?: any) {
  if (!solved || solved.kind !== 'day') return null;
  let s: any = null, f: any = null;
  for (const id of ids) { const r = solved.rows.get(id); if (!r) continue; if (s == null || r.S < s) s = r.S; if (f == null || r.F > f) f = r.F; }
  const cal = project.calendars[project.defaultCal];
  return s == null ? null : cal.idxBefore[Math.min(f, cal.horizon + 1)] - cal.idxBefore[Math.min(s, cal.horizon + 1)];
}
export function effectivePriority(project?: any, a?: any) {
  const own = a.prior != null ? a.prior : project.spiderSource ? (project.spiderSource.activities || []).find((r?: any) => String(r.Code) === a.id)?.Prior : null;
  if (own != null && own !== '') return { value: n(own), from: 'own' };
  const t = mainTree(project), attrs = (ext(project).attrs || {})[MAIN] || {};
  let x = t.nodes.find((nd?: any) => nd.acts.includes(a.id));
  while (x) { const at = attrs[x.code]; if (at && at.priority != null && at.priority !== '') return { value: n(at.priority), from: x.code }; x = x.parent ? t.byCode.get(x.parent) : null; }
  return { value: null, from: null };
}

// ---------------------------------------------------------------- operations (project -> { project } | { error }); each is one api.commit
const setWbs = (project?: any, fn?: any) => ({ ...project, activities: project.activities.map((a?: any) => { const w = fn(a); return w === a.wbs ? a : { ...a, wbs: w }; }) });
const renamePrefix = (path?: any, from?: any, to?: any) => (path === from ? to : path && path.startsWith(from + SEP) ? to + path.slice(from.length) : path);
function rekey(codes?: any, from?: any, to?: any) { const out: Record<string, any> = {}; for (const [p, c] of (Object.entries(codes) as [string, any][])) out[renamePrefix(p, from, to)] = c; return out; }
const finalize = (before?: any, p?: any) => ({ project: mirrorWbs(before, p) });
const freeName = (paths?: any, base?: any, name?: any) => { let nm = name, i = 2; while (paths.includes(base ? base + SEP + nm : nm)) nm = name + ' ' + i++; return nm; };

export function newPhase(project: any, { at, below = false, name = 'New phase', code }: any) {
  const codes = { ...wbsCodes(project) }, paths = allPaths(project);
  const base = at ? (below ? at : parentPath(at)) : '';
  const nm = freeName(paths, base, name), path = base ? base + SEP + nm : nm;
  const wantCode = code != null ? String(code).trim() : '';
  if (wantCode && !Object.values(codes).includes(wantCode)) codes[path] = wantCode;
  const p = withExt(project, { codes, empty: [...(ext(project).empty || []), path] });
  return finalize(project, withExt(p, { codes: wbsCodes(p) }));
}
export function renamePhase(project?: any, path?: any, name?: any) {
  const nm = String(name || '').trim();
  if (!nm || nm.includes('/')) return { error: 'a phase name is not empty and has no /' };
  return relocate(project, path, parentPath(path) ? parentPath(path) + SEP + nm : nm);
}
// a phase and everything under it takes a new path (rename or move); its codes stay, they are the node's identity
function relocate(project?: any, path?: any, to?: any) {
  if (to !== path && allPaths(project).includes(to)) return { error: 'a phase ' + to + ' exists' };
  const codes = wbsCodes(project);
  const p = setWbs(project, (a?: any) => renamePrefix(a.wbs, path, to));
  return finalize(project, withExt(p, { codes: rekey(codes, path, to), empty: (ext(project).empty || []).map((e?: any) => renamePrefix(e, path, to)) }));
}
// move a phase under `parent` ('' = the top level)
export function movePhase(project?: any, path?: any, parent?: any) {
  if (parent === path || parent.startsWith(path + SEP)) return { error: 'phase ' + path + ' cannot move inside itself' };
  return relocate(project, path, (parent ? parent + SEP : '') + leafName(path));
}
export function moveActivities(project?: any, ids?: any, path?: any) {
  if (path && !allPaths(project).includes(path)) return { error: 'no phase ' + path };
  const codes = wbsCodes(project);
  const p = setWbs(project, (a?: any) => (ids.includes(a.id) ? path || undefined : a.wbs));
  return finalize(project, withExt(p, { codes, empty: keepEmpty(project, p) }));
}
// a phase that loses its last activity stays as an empty phase (nodes are not deleted by a move)
function keepEmpty(before?: any, after?: any) {
  const now = new Set(allPaths({ ...after, ext: { ...(after.ext || {}), F21: { ...ext(after), empty: [] } } }));
  const empty = new Set(ext(before).empty || []);
  for (const p of allPaths(before)) if (!now.has(p)) empty.add(p);
  return [...empty];
}
// wrap selected phases and / or activities into a new phase at the level of the first item
export function enclose(project: any, { paths = [], ids = [], name = 'New phase' }: any) {
  if (!paths.length && !ids.length) return { error: 'select phases or activities to enclose' };
  const map = new Map(project.activities.map((a?: any) => [a.id, a]));
  const first = paths[0] || ((map.get(ids[0]) || {}) as any).wbs || '';
  const base = paths[0] ? parentPath(paths[0]) : first;
  if (paths.some((p?: any) => parentPath(p) !== base)) return { error: 'enclose phases of one parent' };
  const nm = freeName(allPaths(project), base, name), np = base ? base + SEP + nm : nm;
  const codes = wbsCodes(project);
  let p = setWbs(project, (a?: any) => { for (const x of paths) { const r = renamePrefix(a.wbs, x, np + SEP + leafName(x)); if (r !== a.wbs) return r; } return ids.includes(a.id) ? np : a.wbs; });
  let c2 = codes; for (const x of paths) c2 = rekey(c2, x, np + SEP + leafName(x));
  const empty = (ext(project).empty || []).map((e?: any) => { for (const x of paths) { const r = renamePrefix(e, x, np + SEP + leafName(x)); if (r !== e) return r; } return e; });
  // the enclosed phases keep their codes (a code is the node's identity, not its position); the new phase gets the next free one
  p = withExt(p, { codes: c2, empty: [...empty, np] });
  return finalize(project, withExt(p, { codes: wbsCodes(p) }));
}
export function deletePhase(project?: any, path?: any) {
  const t = mainTree(project), x = t.nodes.find((nd?: any) => nd.path === path);
  if (!x) return { error: 'no phase ' + path };
  if (x.all.length) return { error: 'phase ' + x.code + ' still holds ' + x.all.length + ' activities: move them first' };
  return finalize(project, withExt(project, { empty: (ext(project).empty || []).filter((e?: any) => !(e === path || e.startsWith(path + SEP))) }));
}
// insert a grouping level under `path`: its activities move into one sub-phase per value of `field` ('Other' for a missing value)
export function addLevelByField(project?: any, path?: any, field?: any) {
  if (!(FIELDS as Record<string, any>)[field]) return { error: 'unknown field ' + field };
  const codes = wbsCodes(project);
  const p = setWbs(project, (a?: any) => (a.wbs === path ? path + SEP + String(fieldValue(project, a, field) ?? 'Other').replace(/\//g, '-') : a.wbs));
  return finalize(project, withExt(p, { codes: wbsCodes(withExt(p, { codes })) }));
}
export function setPhaseAttrs(project?: any, structCode?: any, nodeCode?: any, attrs?: any) {
  const all = { ...(ext(project).attrs || {}) };
  all[structCode] = { ...(all[structCode] || {}), [nodeCode]: { ...((all[structCode] || {})[nodeCode] || {}), ...attrs } };
  return { project: withExt(project, { attrs: all }) };
}
// additional structures
export function addStructure(project: any, { name, type = 'OBS', kind = 'manual', byFields = null }: any) {
  const bad = kind === 'fields' && byFields && checkByFields(project, byFields);
  if (bad) return { error: bad };
  const list = structureList(project).slice(1);
  let i = 1; while (list.some((s?: any) => s.code === 'struct_' + type.toLowerCase() + i)) i++;
  const s = { code: 'struct_' + type.toLowerCase() + i, name: name || type + ' ' + i, type, kind, ...(kind === 'manual' ? { nodes: [] } : {}), ...(byFields ? { byFields } : {}) };
  if (kind === 'fields' && byFields && byFields.includeNew === false) s.byFields = { ...byFields, members: freeze(project, byFields) };
  return { project: withExt(project, { structures: [...list, s], active: s.code }), code: s.code };
}
function freeze(project?: any, bf?: any) {
  const parts = partsFn(project, bf), out: Record<string, any> = {}; for (const a of project.activities) out[a.id] = parts(a); return out;
}
export function updateStructure(project?: any, code?: any, patch?: any) {
  if (code === MAIN) return { error: 'the main WBS is the activities\' own phases' };
  if (code === PBS) return { error: 'the PBS belongs to the programme: edit it in the programme window' };
  const list = structureList(project).slice(1);
  if (!list.some((s?: any) => s.code === code)) return { error: 'no structure ' + code };
  return { project: withExt(project, { structures: list.map((s?: any) => (s.code === code ? { ...s, ...patch } : s)) }) };
}
// RespStruct = main, one per type. The main WBS is the activities' own phases, so it is main already and an additional WBS cannot replace it.
// ASSUMED: no completeness check. Spider's "must be complete" does not say which objects it counts, and a real export has a main OBS that lists only
// resources (every activity is outside its nodes), so the per-activity reading was wrong.
export function setMainStructure(project?: any, code?: any) {
  const list = structureList(project).slice(1), s = list.find((x?: any) => x.code === code);
  if (!s) return { error: code === MAIN ? 'the main WBS is main already' : 'no structure ' + code };
  if (s.type === 'WBS') return { error: s.name + ' is an additional WBS: the main WBS is the activities\' own phases and stays main' };
  return { project: withExt(project, { structures: list.map((x?: any) => (x.code === code ? { ...x, main: true } : x.type === s.type && x.main ? { ...x, main: false } : x)) }) };
}
export function addNode(project: any, code: any, { name, parent = null }: any) {
  const s = structureList(project).find((x?: any) => x.code === code);
  if (!s || s.kind !== 'manual') return { error: 'nodes are added to a manual structure' };
  const pre = String(s.type || 'N').toUpperCase();
  let i = 1; while ((s.nodes || []).some((x?: any) => x.code === pre + i)) i++;
  const node = { code: pre + i, name: String(name || 'Node ' + i), parent };
  return { ...updateStructure(project, code, { nodes: [...(s.nodes || []), node] }), node: node.code };
}
export function assignMember(project?: any, code?: any, actId?: any, nodeCode?: any) {
  const s = structureList(project).find((x?: any) => x.code === code);
  if (!s || s.kind !== 'manual') return { error: 'members are set on a manual structure' };
  if (nodeCode && !(s.nodes || []).some((x?: any) => x.code === nodeCode)) return { error: 'no node ' + nodeCode };
  return { project: { ...project, activities: project.activities.map((a?: any) => { if (a.id !== actId) return a; const st = { ...(a.struct || {}) }; if (nodeCode) st[code] = nodeCode; else delete st[code]; return { ...a, struct: st }; }) } };
}
// copy a phase as a new project: its activities, the links between them, the resources and calendars they use (pure: the window stores it)
export function phaseAsProject(project?: any, path?: any) {
  const ids = new Set(project.activities.filter((a?: any) => a.wbs === path || (a.wbs || '').startsWith(path + SEP)).map((a?: any) => a.id));
  if (!ids.size) return { error: 'the phase holds no activities' };
  const acts = project.activities.filter((a?: any) => ids.has(a.id)).map((a?: any) => ({ ...a, preds: (a.preds || []).filter((p?: any) => ids.has(p.id)), predsOff: undefined, wbs: a.wbs === path ? undefined : a.wbs.slice(path.length + SEP.length) }));
  const resIds = new Set(acts.flatMap((a?: any) => Object.keys(a.req || {})));
  return { project: { ...project, key: 'custom', name: leafName(path), activities: acts, resources: (project.resources || []).filter((r?: any) => resIds.has(r.id)), spiderSource: undefined, spiderFp: undefined, spiderFpR: undefined, ext: undefined }, count: acts.length };
}
// insert another project's activities as a phase (ids prefixed so they never clash; internal links kept; resources merged by id)
export function insertProjectAsPhase(project: any, other: any, { name, prefix, source = null }: any) {
  const pre = prefix || 'P' + ((ext(project).inserted ? Object.keys(ext(project).inserted).length : 0) + 2) + '.';
  const nm = freeName(allPaths(project), '', name || other.name || 'Inserted project');
  if (project.activities.some((a?: any) => a.id.startsWith(pre))) return { error: 'prefix ' + pre + ' is in use' };
  const acts = other.activities.map((a?: any) => ({ ...a, id: pre + a.id, preds: (a.preds || []).map((p?: any) => ({ ...p, id: pre + p.id })), predsOff: undefined, wbs: a.wbs ? nm + SEP + a.wbs : nm, cal: project.calendars[a.cal] ? a.cal : project.defaultCal }));
  const have = new Set((project.resources || []).map((r?: any) => r.id));
  const res = [...(project.resources || []), ...(other.resources || []).filter((r?: any) => !have.has(r.id))];
  const horizon = Math.max(project.horizon || 0, Math.ceil(acts.reduce((s?: any, a?: any) => s + a.dur, 0) * 1.2) + (project.horizon || 0));
  const p = { ...project, activities: [...project.activities, ...acts], resources: res, horizon };
  const inserted = { ...(ext(project).inserted || {}), [nm]: { prefix: pre, ...(source || {}) } };
  return finalize(project, withExt(p, { inserted, codes: wbsCodes(withExt(p, { codes: wbsCodes(project) })) }));
}
// refresh an inserted phase from its project: its activities are replaced, links from outside into them stay (same ids)
export function updatePhaseFromProject(project?: any, path?: any, other?: any) {
  const ins = (ext(project).inserted || {})[path];
  if (!ins) return { error: 'phase ' + path + ' was not inserted from a project' };
  const pre = ins.prefix, keep = project.activities.filter((a?: any) => !(a.id.startsWith(pre) && (a.wbs === path || (a.wbs || '').startsWith(path + SEP))));
  const acts = other.activities.map((a?: any) => ({ ...a, id: pre + a.id, preds: (a.preds || []).map((p?: any) => ({ ...p, id: pre + p.id })), predsOff: undefined, wbs: a.wbs ? path + SEP + a.wbs : path, cal: project.calendars[a.cal] ? a.cal : project.defaultCal }));
  const ids = new Set([...keep, ...acts].map((a?: any) => a.id));
  const fixed = keep.map((a?: any) => ({ ...a, preds: (a.preds || []).filter((p?: any) => ids.has(p.id)) })); // a link to an activity the project no longer has goes
  return finalize(project, { ...project, activities: [...fixed, ...acts] });
}

// ---------------------------------------------------------------- the Spider source carries the main WBS (wbs, wbsCont, wbsObjects)
function mirrorWbs(before?: any, p?: any) {
  if (!p.spiderSource) return p;
  const src = cloneSrc(p.spiderSource), t = mainTree(p);
  const sc = mainWbsCode(src) || MAIN;
  if (!src.wbs || !src.wbs.length) src.wbs = [{ Code: sc }];
  const others = (src.wbsCont || []).filter((r?: any) => String(r.StructCode) !== sc), otherObj = (src.wbsObjects || []).filter((r?: any) => String(r.StructCode) !== sc);
  src.wbsCont = [...others, ...t.nodes.map((x?: any) => ({ StructCode: sc, Code: x.code, Name: x.name, Level: String(x.level) }))];
  src.wbsObjects = [...otherObj, ...t.nodes.flatMap((x?: any) => x.acts.map((id?: any) => ({ StructCode: sc, ObjCode: id, ParentCode: x.code })))];
  return { ...p, spiderSource: src };
}
