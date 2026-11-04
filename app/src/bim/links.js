// IFC / BIM 3D step 5 (board BM05, matrix BIM-040 to BIM-043): links between schedule activities and model elements, pure.
// Stored on the project as ext.F187.links = { [GlobalId]: activityId } (one activity per element; GlobalIds survive a model update).
// The F12 IFC tab's group binds (ext.F12.ifc.bind = { 'IfcWall|Wall': activityId }) are read through and never changed: while
// ext.F187.links is absent every element of a bound group counts as linked, and the first link edit writes the merged map (no loss).
//   levelsOf(spatial)                      Map elementId -> storey name (nearest IfcBuildingStorey above it)
//   linksOf(project, index)                { byId: Map elementId -> activityId, store: {guid: act}, fromF12: n, stale: [guid], gone: [guid] }
//   linkTo(store, guids, act) / unlink     the new store and how many elements moved from another activity
//   countsOf(project)                      Map activityId -> element count, for the Gantt "Elements" column (no model needed)
//   previewRule(acts, index, levels, conds) element -> activity by rule; an element matching two activities is never guessed
import { groupKey } from '../workspace/logic/ifcBind.js';
import { elementCounts as countsOf } from './counts.js';
export { countsOf };

const f12Of = (project) => (project && project.ext && project.ext.F12 && project.ext.F12.ifc) || null;
const ownOf = (project) => (project && project.ext && project.ext.F187 && project.ext.F187.links) || null;

export function levelsOf(spatial) {
  const out = new Map();
  const walk = (n, lvl) => {
    const storey = /storey/i.test(n.type || ''), here = storey ? (n.name || n.type) : lvl;
    if (here && !storey) out.set(n.id, here);
    for (const c of n.children || []) walk(c, here);
  };
  if (spatial) walk(spatial, '');
  return out;
}

/** the effective links of the open model; `store` is what a link edit starts from (own links, else the F12 binds as GlobalIds) */
export function linksOf(project, index) {
  const acts = new Set(((project && project.activities) || []).map(a => a.id)), own = ownOf(project), byGuid = new Map((index || []).map(e => [e.guid, e]));
  let store = own ? { ...own } : {}, fromF12 = 0;
  if (!own) {
    const old = f12Of(project), bind = (old && old.bind) || {};
    for (const e of index || []) { const a = e.guid && bind[groupKey(e.cls, e.name)]; if (a) { store[e.guid] = a; fromF12++; } }
  }
  const byId = new Map(), stale = [], gone = [];
  for (const [g, a] of Object.entries(store)) {
    const e = byGuid.get(g);
    if (!e) { stale.push(g); continue; }
    if (!acts.has(a)) { gone.push(g); continue; }
    byId.set(e.id, a);
  }
  return { byId, store, fromF12, stale, gone };
}

export function linkTo(store, guids, act) {
  const next = { ...store }; let moved = 0;
  for (const g of guids) { if (next[g] && next[g] !== act) moved++; next[g] = act; }
  return { links: next, moved };
}
export function unlink(store, guids) {
  const next = { ...store }; let n = 0;
  for (const g of guids) if (next[g]) { delete next[g]; n++; }
  return { links: next, n };
}

// ---------------------------------------------------------------- link by rule
export const RULE_FIELDS = ['Class word', 'Level', 'Family', 'Element name'];
export const RULE_OPS = ['contains', 'starts with', 'ends with'];
const norm = (s) => String(s || '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map(w => (w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w)).join(' ');
const fieldValues = (field, e, levels) => {
  if (field === 'Class word') return [norm(String(e.cls || '').replace(/^Ifc/, '').replace(/StandardCase$/, ''))];
  if (field === 'Family') return [norm(e.family)];
  if (field === 'Element name') return [norm(e.name)];
  const l = levels.get(e.id) || '', n = norm(l), m = n.match(/^([a-z])[a-z]* (\d+)$/);  // 'Level 2' also matches 'L2' (ours: a common short form)
  return m ? [n, m[1] + m[2]] : [n];
};
const test = (op, text, v) => !!v && (op === 'starts with' ? text === v || text.startsWith(v + ' ') : op === 'ends with' ? text === v || text.endsWith(' ' + v) : (' ' + text + ' ').includes(' ' + v + ' '));

/** conds = [{ field, op }] (all must hold, the activity name is the left side). rows: activities with their element ids;
 *  unmatched: activities no element matched; ambiguous: elements that matched more than one activity (left unlinked) */
export function previewRule(activities, index, levels, conds) {
  const cs = (conds || []).filter(c => RULE_FIELDS.includes(c.field) && RULE_OPS.includes(c.op));
  const acts = (activities || []).map(a => ({ a, t: norm(a.name) })), hit = new Map(acts.map(x => [x.a.id, []]));
  let ambiguous = 0;
  if (cs.length) for (const e of index || []) {
    const vs = cs.map(c => fieldValues(c.field, e, levels));
    const who = acts.filter(x => cs.every((c, i) => vs[i].some(v => test(c.op, x.t, v))));
    if (who.length === 1) hit.get(who[0].a.id).push(e.id); else if (who.length > 1) ambiguous++;
  }
  const rows = acts.filter(x => hit.get(x.a.id).length).map(x => ({ id: x.a.id, name: x.a.name, ids: hit.get(x.a.id) }));
  return { rows, unmatched: acts.filter(x => !hit.get(x.a.id).length).map(x => ({ id: x.a.id, name: x.a.name })), ambiguous, total: rows.reduce((s, r) => s + r.ids.length, 0) };
}
