// F21 WBS / phases and additional structures (OBS, RBS, MBS, structures by fields): the trees, roll-ups and phase operations. Pure.
//
// Main WBS = the day grid's a.wbs path ('Phase / Sub-phase') of every activity, so the Gantt regroups as soon as a path changes; each node
// gets a stable code kept as feature data (project.ext.F21.codes: path -> code; a rename keeps the code). Empty phases live in ext.F21.empty.
// Additional structures (ext.F21.structures) are { code, name, type: OBS | RBS | MBS | PBS | WBS, kind, hidden }:
//   kind 'manual'     nodes [{ code, name, parent }] and one membership per activity: a.struct[structCode] = nodeCode (at most one node per structure)
//   kind 'resources'  RBS derived from the main resource of each activity (largest demand), Unassigned otherwise
//   kind 'fields'     built from field values: byFields { fields: [key, ...], delimiter, filter: { field, value } | null, sort: 'asc' | 'desc', includeNew }
//                     regenerated whenever the values change; includeNew = false freezes the members at build time (byFields.members)
// Phase attributes (ext.F21.attrs[structCode][nodeCode]): priority, manager, costs / mats [{ name, plan, fact, total, contr, risk }].
// Roll-ups: start, finish, duration, cost (activity cost + phase-level entries, each counted once), volume (key-volume rule), resource-hours.
// When the project carries a Spider source the main WBS is written to its wbsCont / wbsObjects (export and re-import keep codes and tree).
import { dphOf, volumeOf, hpdFor } from './activityTypes.js';
import { cloneSrc } from './c02common.js';

export const MAIN = 'struct_main';
const SEP = ' / ';
const n = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const ext = (p) => (p.ext && p.ext.F21) || {};
const withExt = (p, patch) => ({ ...p, ext: { ...(p.ext || {}), F21: { ...ext(p), ...patch } } });
const parentPath = (path) => { const i = path.lastIndexOf(SEP); return i < 0 ? '' : path.slice(0, i); };
const leafName = (path) => { const i = path.lastIndexOf(SEP); return i < 0 ? path : path.slice(i + SEP.length); };
export const mainResourceOf = (a) => Object.keys(a.req || {}).filter(k => a.req[k] > 0).sort((x, y) => (a.req[y] - a.req[x]) || (x < y ? -1 : 1))[0] || null;

// ---------------------------------------------------------------- main WBS
function allPaths(project) {
  const seen = [], add = (p) => { if (p && !seen.includes(p)) seen.push(p); };
  const chain = (path) => { const parts = path.split(SEP); parts.forEach((_, i) => add(parts.slice(0, i + 1).join(SEP))); };
  for (const a of project.activities) if (a.wbs) chain(a.wbs);
  for (const p of ext(project).empty || []) chain(p);
  return seen;
}
// stable codes: kept ones stay, new paths get the next outline number under their parent (1, 2 ... / 1.1, 1.2 ...)
export function wbsCodes(project) {
  const kept = { ...(ext(project).codes || {}) }, out = {};
  const paths = allPaths(project);
  for (const p of paths) if (kept[p]) out[p] = kept[p];
  for (const p of paths) {
    if (out[p]) continue;
    const par = parentPath(p), pre = par ? (out[par] + '.') : '';
    const taken = new Set(Object.values(out).filter(c => c.startsWith(pre) && !c.slice(pre.length).includes('.')).map(c => +c.slice(pre.length)));
    let i = 1; while (taken.has(i)) i++;
    out[p] = pre + i;
  }
  return out;
}
export function mainTree(project) {
  const codes = wbsCodes(project), paths = allPaths(project);
  const nodes = paths.map(p => ({ code: codes[p], path: p, name: leafName(p), parent: parentPath(p) ? codes[parentPath(p)] : null, level: p.split(SEP).length, acts: [] }));
  const byPath = new Map(nodes.map(x => [x.path, x]));
  const loose = [];
  for (const a of project.activities) { const x = a.wbs && byPath.get(a.wbs); if (x) x.acts.push(a.id); else loose.push(a.id); }
  return finishTree(nodes, loose, { code: MAIN, name: 'WBS 1', type: 'WBS', kind: 'main' });
}
function finishTree(nodes, loose, struct) {
  const byCode = new Map(nodes.map(x => [x.code, x]));
  const kids = new Map(); for (const x of nodes) { const k = x.parent || ''; (kids.get(k) || kids.set(k, []).get(k)).push(x); }
  const all = (x) => (x._all || (x._all = [...x.acts, ...(kids.get(x.code) || []).flatMap(all)]));
  // depth-first order, parents before children (the table order)
  const order = []; const walk = (k, lvl) => { for (const x of kids.get(k) || []) { x.level = lvl; order.push(x); walk(x.code, lvl + 1); } }; walk('', 1);
  for (const x of order) { x.all = all(x); x.children = (kids.get(x.code) || []).map(c => c.code); }
  return { struct, nodes: order, byCode, loose };
}

// ---------------------------------------------------------------- structures
export function structureList(project) {
  const extra = ext(project).structures;
  const list = extra || [{ code: 'struct_rbs', name: 'RBS 1', type: 'RBS', kind: 'resources' }];
  return [{ code: MAIN, name: 'WBS 1', type: 'WBS', kind: 'main' }, ...list];
}
export const structLabel = (s) => s.name + ' (Code: ' + s.code + ')';
export const FIELDS = {
  discipline: { label: 'Discipline (activity code name)', of: (a) => (a.codes || [])[0] || null },
  code: { label: 'Activity code', of: (a) => (a.codes || [])[1] || null },
  mainRes: { label: 'Main resource', of: (a) => mainResourceOf(a) },
  cal: { label: 'Calendar', of: (a, p) => a.cal || p.defaultCal },
  type: { label: 'Type DPH', of: (a) => dphOf(a) },
  phase: { label: 'WBS phase (top level)', of: (a) => (a.wbs ? a.wbs.split(SEP)[0] : null) },
  status: { label: 'Status', of: (a) => a.status || 'NotStart' },
};
export const fieldValue = (project, a, key) => (FIELDS[key] ? FIELDS[key].of(a, project) : ((a.fields || {})[key] ?? null));
export function treeOf(project, s) {
  if (!s || s.kind === 'main') return mainTree(project);
  if (s.kind === 'resources') {
    const res = project.resources || [], nodes = res.map(r => ({ code: r.id, path: r.id, name: r.name || r.id, parent: null, acts: [] })), loose = [];
    const byCode = new Map(nodes.map(x => [x.code, x]));
    let other = null;
    for (const a of project.activities) { const r = mainResourceOf(a); if (r && byCode.get(r)) byCode.get(r).acts.push(a.id); else { if (!other) { other = { code: '~none', path: '~none', name: 'Unassigned', parent: null, acts: [] }; nodes.push(other); } other.acts.push(a.id); } }
    return finishTree(nodes, loose, s);
  }
  if (s.kind === 'fields') {
    const bf = s.byFields || { fields: [] }, nodes = [], byPath = new Map(), loose = [];
    const frozen = bf.includeNew === false && bf.members ? bf.members : null;
    const ensure = (parts) => {
      let parent = null, path = '';
      parts.forEach((v) => {
        path = path ? path + (bf.delimiter || SEP) + v : v;
        if (!byPath.has(path)) { const x = { code: path, path, name: v, parent, acts: [] }; byPath.set(path, x); nodes.push(x); }
        parent = path;
      });
      return byPath.get(path);
    };
    let acts = project.activities.filter(a => !bf.filter || !bf.filter.field || String(fieldValue(project, a, bf.filter.field) ?? '') === String(bf.filter.value));
    if (frozen) acts = acts.filter(a => a.id in frozen);
    for (const a of acts) {
      const parts = frozen ? frozen[a.id] : (bf.fields || []).map(f => { const v = fieldValue(project, a, f); return v == null || v === '' ? 'Other' : String(v); });
      if (!parts || !parts.length) { loose.push(a.id); continue; }
      ensure(parts).acts.push(a.id);
    }
    for (const a of project.activities) if (!acts.includes(a)) loose.push(a.id);
    const dir = bf.sort === 'desc' ? -1 : 1;
    nodes.sort((x, y) => ((x.name === 'Other') - (y.name === 'Other')) || (x.path < y.path ? -dir : x.path > y.path ? dir : 0));
    return finishTree(nodes, loose, s);
  }
  // manual
  const nodes = (s.nodes || []).map(x => ({ ...x, path: x.code, acts: [] })), byCode = new Map(nodes.map(x => [x.code, x])), loose = [];
  for (const a of project.activities) { const c = (a.struct || {})[s.code]; if (c && byCode.get(c)) byCode.get(c).acts.push(a.id); else loose.push(a.id); }
  return finishTree(nodes, loose, s);
}
// one activity, the node it sits in for every structure (the WBS-OBS cross view)
export function membership(project, a) {
  const out = {};
  for (const s of structureList(project)) {
    const t = treeOf(project, s), x = t.nodes.find(nd => nd.acts.includes(a.id));
    out[s.code] = x ? { code: x.code, name: x.name, path: x.path } : null;
  }
  return out;
}

// ---------------------------------------------------------------- roll-ups
// cost of an activity: demand x day rate x days (+ its fixed cost); resource-hours: demand x hours
export function activityCost(project, a) {
  const rate = (r) => ((project.resources || []).find(x => x.id === r) || {}).rate || 0;
  return Object.entries(a.req || {}).reduce((s, [r, q]) => s + (q > 0 ? q * rate(r) * a.dur : 0), 0) + n(a.fixedCost);
}
export function rollup(project, ids, { solved, attrsOf = () => null, nodeCodes = [] } = {}) {
  const map = new Map(project.activities.map(a => [a.id, a]));
  const acts = ids.map(id => map.get(id)).filter(Boolean);
  let start = null, finish = null;
  for (const a of acts) { const r = solved && solved.rows.get(a.id); if (!r) continue; if (start == null || r.s < start) start = r.s; if (finish == null || r.f > finish) finish = r.f; }
  const hours = (a) => (a.durH > 0 ? a.durH : a.dur * hpdFor(project, a.cal));
  const actCost = acts.reduce((s, a) => s + activityCost(project, a), 0);
  let phaseCost = 0;
  for (const c of nodeCodes) { const at = attrsOf(c); if (at && at.costs) phaseCost += at.costs.reduce((s, e) => s + n(e.total != null && e.total !== '' ? e.total : e.plan), 0); }
  const withVol = acts.filter(a => volumeOf(a).plan > 0), keys = withVol.filter(a => a.keyVol);
  const volSet = keys.length ? keys : withVol, units = [...new Set(volSet.map(a => volumeOf(a).unit))];
  const resHours = acts.reduce((s, a) => s + Object.values(a.req || {}).reduce((t, q) => t + (q > 0 ? q * hours(a) : 0), 0), 0);
  const days = start != null && finish != null ? Math.round((finish - start) / 86400000) + 1 : null;
  return { count: acts.length, start, finish, days, actCost, phaseCost, cost: actCost + phaseCost, volume: volSet.reduce((s, a) => s + volumeOf(a).plan, 0), volUnit: units.length === 1 ? units[0] : units.length ? 'mixed' : '', keyRule: keys.length > 0, resHours };
}
// the working-day duration of a set on the day grid (the Gantt summary row's figure)
export function workingDays(project, solved, ids) {
  if (!solved || solved.kind !== 'day') return null;
  let s = null, f = null;
  for (const id of ids) { const r = solved.rows.get(id); if (!r) continue; if (s == null || r.S < s) s = r.S; if (f == null || r.F > f) f = r.F; }
  const cal = project.calendars[project.defaultCal];
  return s == null ? null : cal.idxBefore[Math.min(f, cal.horizon + 1)] - cal.idxBefore[Math.min(s, cal.horizon + 1)];
}
export function effectivePriority(project, a) {
  const own = a.prior != null ? a.prior : project.spiderSource ? (project.spiderSource.activities || []).find(r => String(r.Code) === a.id)?.Prior : null;
  if (own != null && own !== '') return { value: n(own), from: 'own' };
  const t = mainTree(project), attrs = (ext(project).attrs || {})[MAIN] || {};
  let x = t.nodes.find(nd => nd.acts.includes(a.id));
  while (x) { const at = attrs[x.code]; if (at && at.priority != null && at.priority !== '') return { value: n(at.priority), from: x.code }; x = x.parent ? t.byCode.get(x.parent) : null; }
  return { value: null, from: null };
}

// ---------------------------------------------------------------- operations (project -> { project } | { error }); each is one api.commit
const setWbs = (project, fn) => ({ ...project, activities: project.activities.map(a => { const w = fn(a); return w === a.wbs ? a : { ...a, wbs: w }; }) });
const renamePrefix = (path, from, to) => (path === from ? to : path && path.startsWith(from + SEP) ? to + path.slice(from.length) : path);
function rekey(codes, from, to) { const out = {}; for (const [p, c] of Object.entries(codes)) out[renamePrefix(p, from, to)] = c; return out; }
const finalize = (before, p) => ({ project: mirrorWbs(before, p) });
const freeName = (paths, base, name) => { let nm = name, i = 2; while (paths.includes(base ? base + SEP + nm : nm)) nm = name + ' ' + i++; return nm; };

export function newPhase(project, { at, below = false, name = 'New phase' }) {
  const codes = wbsCodes(project), paths = allPaths(project);
  const base = at ? (below ? at : parentPath(at)) : '';
  const nm = freeName(paths, base, name), path = base ? base + SEP + nm : nm;
  const p = withExt(project, { codes, empty: [...(ext(project).empty || []), path] });
  return finalize(project, withExt(p, { codes: wbsCodes(p) }));
}
export function renamePhase(project, path, name) {
  const nm = String(name || '').trim();
  if (!nm || nm.includes('/')) return { error: 'a phase name is not empty and has no /' };
  const to = parentPath(path) ? parentPath(path) + SEP + nm : nm;
  if (to !== path && allPaths(project).includes(to)) return { error: 'a phase ' + to + ' exists' };
  const codes = wbsCodes(project);
  const p = setWbs(project, a => renamePrefix(a.wbs, path, to));
  return finalize(project, withExt(p, { codes: rekey(codes, path, to), empty: (ext(project).empty || []).map(e => renamePrefix(e, path, to)) }));
}
export function moveActivities(project, ids, path) {
  if (path && !allPaths(project).includes(path)) return { error: 'no phase ' + path };
  const codes = wbsCodes(project);
  const p = setWbs(project, a => (ids.includes(a.id) ? path || undefined : a.wbs));
  return finalize(project, withExt(p, { codes, empty: keepEmpty(project, p) }));
}
// a phase that loses its last activity stays as an empty phase (nodes are not deleted by a move)
function keepEmpty(before, after) {
  const now = new Set(allPaths({ ...after, ext: { ...(after.ext || {}), F21: { ...ext(after), empty: [] } } }));
  const empty = new Set(ext(before).empty || []);
  for (const p of allPaths(before)) if (!now.has(p)) empty.add(p);
  return [...empty];
}
// wrap selected phases and / or activities into a new phase at the level of the first item
export function enclose(project, { paths = [], ids = [], name = 'New phase' }) {
  if (!paths.length && !ids.length) return { error: 'select phases or activities to enclose' };
  const map = new Map(project.activities.map(a => [a.id, a]));
  const first = paths[0] || (map.get(ids[0]) || {}).wbs || '';
  const base = paths[0] ? parentPath(paths[0]) : first;
  if (paths.some(p => parentPath(p) !== base)) return { error: 'enclose phases of one parent' };
  const nm = freeName(allPaths(project), base, name), np = base ? base + SEP + nm : nm;
  const codes = wbsCodes(project);
  let p = setWbs(project, a => { for (const x of paths) { const r = renamePrefix(a.wbs, x, np + SEP + leafName(x)); if (r !== a.wbs) return r; } return ids.includes(a.id) ? np : a.wbs; });
  let c2 = codes; for (const x of paths) c2 = rekey(c2, x, np + SEP + leafName(x));
  const empty = (ext(project).empty || []).map(e => { for (const x of paths) { const r = renamePrefix(e, x, np + SEP + leafName(x)); if (r !== e) return r; } return e; });
  // the enclosed phases keep their codes (a code is the node's identity, not its position); the new phase gets the next free one
  p = withExt(p, { codes: c2, empty: [...empty, np] });
  return finalize(project, withExt(p, { codes: wbsCodes(p) }));
}
export function deletePhase(project, path) {
  const t = mainTree(project), x = t.nodes.find(nd => nd.path === path);
  if (!x) return { error: 'no phase ' + path };
  if (x.all.length) return { error: 'phase ' + x.code + ' still holds ' + x.all.length + ' activities: move them first' };
  return finalize(project, withExt(project, { empty: (ext(project).empty || []).filter(e => !(e === path || e.startsWith(path + SEP))) }));
}
// insert a grouping level under `path`: its activities move into one sub-phase per value of `field` ('Other' for a missing value)
export function addLevelByField(project, path, field) {
  if (!FIELDS[field]) return { error: 'unknown field ' + field };
  const codes = wbsCodes(project);
  const p = setWbs(project, a => (a.wbs === path ? path + SEP + String(fieldValue(project, a, field) ?? 'Other').replace(/\//g, '-') : a.wbs));
  return finalize(project, withExt(p, { codes: wbsCodes(withExt(p, { codes })) }));
}
export function setPhaseAttrs(project, structCode, nodeCode, attrs) {
  const all = { ...(ext(project).attrs || {}) };
  all[structCode] = { ...(all[structCode] || {}), [nodeCode]: { ...((all[structCode] || {})[nodeCode] || {}), ...attrs } };
  return { project: withExt(project, { attrs: all }) };
}
// additional structures
export function addStructure(project, { name, type = 'OBS', kind = 'manual', byFields = null }) {
  const list = structureList(project).slice(1);
  let i = 1; while (list.some(s => s.code === 'struct_' + type.toLowerCase() + i)) i++;
  const s = { code: 'struct_' + type.toLowerCase() + i, name: name || type + ' ' + i, type, kind, ...(kind === 'manual' ? { nodes: [] } : {}), ...(byFields ? { byFields } : {}) };
  if (kind === 'fields' && byFields && byFields.includeNew === false) s.byFields = { ...byFields, members: freeze(project, byFields) };
  return { project: withExt(project, { structures: [...list, s], active: s.code }), code: s.code };
}
function freeze(project, bf) {
  const out = {}; for (const a of project.activities) out[a.id] = (bf.fields || []).map(f => { const v = fieldValue(project, a, f); return v == null || v === '' ? 'Other' : String(v); }); return out;
}
export function updateStructure(project, code, patch) {
  if (code === MAIN) return { error: 'the main WBS is the activities\' own phases' };
  const list = structureList(project).slice(1);
  if (!list.some(s => s.code === code)) return { error: 'no structure ' + code };
  return { project: withExt(project, { structures: list.map(s => (s.code === code ? { ...s, ...patch } : s)) }) };
}
export function addNode(project, code, { name, parent = null }) {
  const s = structureList(project).find(x => x.code === code);
  if (!s || s.kind !== 'manual') return { error: 'nodes are added to a manual structure' };
  const pre = String(s.type || 'N').toUpperCase();
  let i = 1; while ((s.nodes || []).some(x => x.code === pre + i)) i++;
  const node = { code: pre + i, name: String(name || 'Node ' + i), parent };
  return { ...updateStructure(project, code, { nodes: [...(s.nodes || []), node] }), node: node.code };
}
export function assignMember(project, code, actId, nodeCode) {
  const s = structureList(project).find(x => x.code === code);
  if (!s || s.kind !== 'manual') return { error: 'members are set on a manual structure' };
  if (nodeCode && !(s.nodes || []).some(x => x.code === nodeCode)) return { error: 'no node ' + nodeCode };
  return { project: { ...project, activities: project.activities.map(a => { if (a.id !== actId) return a; const st = { ...(a.struct || {}) }; if (nodeCode) st[code] = nodeCode; else delete st[code]; return { ...a, struct: st }; }) } };
}
// copy a phase as a new project: its activities, the links between them, the resources and calendars they use (pure: the window stores it)
export function phaseAsProject(project, path) {
  const ids = new Set(project.activities.filter(a => a.wbs === path || (a.wbs || '').startsWith(path + SEP)).map(a => a.id));
  if (!ids.size) return { error: 'the phase holds no activities' };
  const acts = project.activities.filter(a => ids.has(a.id)).map(a => ({ ...a, preds: (a.preds || []).filter(p => ids.has(p.id)), predsOff: undefined, wbs: a.wbs === path ? undefined : a.wbs.slice(path.length + SEP.length) }));
  const resIds = new Set(acts.flatMap(a => Object.keys(a.req || {})));
  return { project: { ...project, key: 'custom', name: leafName(path), activities: acts, resources: (project.resources || []).filter(r => resIds.has(r.id)), spiderSource: undefined, spiderFp: undefined, spiderFpR: undefined, ext: undefined }, count: acts.length };
}
// insert another project's activities as a phase (ids prefixed so they never clash; internal links kept; resources merged by id)
export function insertProjectAsPhase(project, other, { name, prefix, source = null }) {
  const pre = prefix || 'P' + ((ext(project).inserted ? Object.keys(ext(project).inserted).length : 0) + 2) + '.';
  const nm = freeName(allPaths(project), '', name || other.name || 'Inserted project');
  if (project.activities.some(a => a.id.startsWith(pre))) return { error: 'prefix ' + pre + ' is in use' };
  const acts = other.activities.map(a => ({ ...a, id: pre + a.id, preds: (a.preds || []).map(p => ({ ...p, id: pre + p.id })), predsOff: undefined, wbs: a.wbs ? nm + SEP + a.wbs : nm, cal: project.calendars[a.cal] ? a.cal : project.defaultCal }));
  const have = new Set((project.resources || []).map(r => r.id));
  const res = [...(project.resources || []), ...(other.resources || []).filter(r => !have.has(r.id))];
  const horizon = Math.max(project.horizon || 0, Math.ceil(acts.reduce((s, a) => s + a.dur, 0) * 1.2) + (project.horizon || 0));
  const p = { ...project, activities: [...project.activities, ...acts], resources: res, horizon };
  const inserted = { ...(ext(project).inserted || {}), [nm]: { prefix: pre, ...(source || {}) } };
  return finalize(project, withExt(p, { inserted, codes: wbsCodes(withExt(p, { codes: wbsCodes(project) })) }));
}
// refresh an inserted phase from its project: its activities are replaced, links from outside into them stay (same ids)
export function updatePhaseFromProject(project, path, other) {
  const ins = (ext(project).inserted || {})[path];
  if (!ins) return { error: 'phase ' + path + ' was not inserted from a project' };
  const pre = ins.prefix, keep = project.activities.filter(a => !(a.id.startsWith(pre) && (a.wbs === path || (a.wbs || '').startsWith(path + SEP))));
  const acts = other.activities.map(a => ({ ...a, id: pre + a.id, preds: (a.preds || []).map(p => ({ ...p, id: pre + p.id })), predsOff: undefined, wbs: a.wbs ? path + SEP + a.wbs : path, cal: project.calendars[a.cal] ? a.cal : project.defaultCal }));
  const ids = new Set([...keep, ...acts].map(a => a.id));
  const fixed = keep.map(a => ({ ...a, preds: (a.preds || []).filter(p => ids.has(p.id)) })); // a link to an activity the project no longer has goes
  return finalize(project, { ...project, activities: [...fixed, ...acts] });
}

// ---------------------------------------------------------------- the Spider source carries the main WBS (wbs, wbsCont, wbsObjects)
function mirrorWbs(before, p) {
  if (!p.spiderSource) return p;
  const src = cloneSrc(p.spiderSource), t = mainTree(p);
  const sc = (src.wbs && src.wbs[0] && String(src.wbs[0].Code)) || (src.wbsCont && src.wbsCont[0] && String(src.wbsCont[0].StructCode)) || MAIN;
  if (!src.wbs || !src.wbs.length) src.wbs = [{ Code: sc }];
  const others = (src.wbsCont || []).filter(r => String(r.StructCode) !== sc), otherObj = (src.wbsObjects || []).filter(r => String(r.StructCode) !== sc);
  src.wbsCont = [...others, ...t.nodes.map(x => ({ StructCode: sc, Code: x.code, Name: x.name, Level: String(x.level) }))];
  src.wbsObjects = [...otherObj, ...t.nodes.flatMap(x => x.acts.map(id => ({ StructCode: sc, ObjCode: id, ParentCode: x.code })))];
  return { ...p, spiderSource: src };
}
