// Intelligent Scheduling S6 (docs/roadmap/intelligent-scheduling.md; PRD rev B SOLIS-003 scope from IFC, 064 task report, 065 period map; board IS18).
// Pure. IFC: the existing reader (workspace/logic/ifcBind.js readIfc) and ALICE ifcModel.ifcElements give one element per IFC product with its box
// Volume and Level (rank of its base height); each mapped element becomes a scope item, so the same generator, zone sets and regeneration apply.
//   ifcClasses(read) -> [{ cls, n }]                       the IFC classes with geometry, for the class -> cost item mapping
//   scopeFromIfc(read, map, { file }) -> { scope, costItems, zoneSets, unmapped, skipped, boq }   map = { IfcClass: cost item code }
//        scope item: { id, code, desc: element id, qty: Volume, unit: 'm3', tags: { level: 'L<n>', ifc: class } }; one zone set "Level" in height order
//   periods(t0, t1, { by: 'week' | 'month', startISO }) -> [{ key, label, from, to }]   day indices, `to` exclusive
//   periodMap(project, cpm, zoneSet, cols, { base }) -> { rows: [{ id, name, cells: [status] }], counts }
//        status at the end of each period: 'done' (every task of the zone finished), 'progress' (one started), 'not', or '' (no task in the zone);
//        with base (a second CPM, e.g. the baseline) each cell also says 'late' when the plan is behind the base at that period
//   taskReport(project, cpm, ids, { by, startISO }) -> [{ key, label, cost, labour, qty }]   per period: cost and qty pro-rated by working days,
//        labour = resource units x working days (the req of each task)
// ASSUMED: the IFC length unit is metres (Volume in m3); a status uses the dates the screens show (S, F); 'late' compares done / progress ranks.
import { ifcElements } from '../alice/ifcModel.js';
import { wdBefore } from '../../engine/engine.js';

const DAY = 86400000;
const isoOf = (startISO, t) => new Date(Date.parse(startISO + 'T00:00:00Z') + t * DAY).toISOString().slice(0, 10);
const S = (cpm, id) => (cpm.S && cpm.S[id] != null ? cpm.S[id] : cpm.ES[id]), F = (cpm, id) => (cpm.F && cpm.F[id] != null ? cpm.F[id] : cpm.EF[id]);

export function ifcClasses(read) {
  const n = new Map();
  for (const b of read.boxes || []) { const g = read.groups.find(x => x.key === b.k); if (g) n.set(g.cls, (n.get(g.cls) || 0) + 1); }
  return [...n.entries()].map(([cls, k]) => ({ cls, n: k })).sort((a, b) => (a.cls < b.cls ? -1 : 1));
}

export function scopeFromIfc(read, map, { file = 'model.ifc' } = {}) {
  const r = ifcElements(read, map), round = (v) => Math.round(v * 1000) / 1000;
  const scope = r.elements.map(e => ({ id: e.id, code: String(e.recipe), desc: e.id, qty: round(e.props.Volume), unit: 'm3', tags: { level: 'L' + e.props.Level, ifc: Object.keys(map).find(k => map[k] === e.recipe) || '' } }));
  const levels = [...new Set(r.elements.map(e => e.props.Level))].sort((a, b) => a - b).map(n => 'L' + n);
  const zoneSets = levels.length ? [{ id: 'level', name: 'Level', items: levels.map(v => ({ id: 'level:' + v, name: v, match: { level: v } })), links: [] }] : [];
  return { scope, costItems: {}, zoneSets, unmapped: r.unmapped, skipped: r.skipped, boq: { file, sheet: 'IFC', rows: scope.length } };
}

export function periods(t0, t1, { by = 'month', startISO = '2024-07-15' } = {}) {
  const out = [];
  if (by === 'week') { for (let t = t0, i = 1; t < t1; t += 7, i++) out.push({ key: 'W' + i, label: 'W' + i + ' ' + isoOf(startISO, t).slice(5), from: t, to: t + 7 }); return out; }
  let t = t0, i = 1;
  while (t < t1) {
    const d = new Date(Date.parse(isoOf(startISO, t) + 'T00:00:00Z')), next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
    const to = Math.round((next - Date.parse(startISO + 'T00:00:00Z')) / DAY);
    out.push({ key: 'M' + i, label: 'M' + i + ' ' + isoOf(startISO, t).slice(0, 7), from: t, to }); t = to; i++;
  }
  return out;
}

const statusAt = (acts, cpm, end) => (!acts.length ? '' : acts.every(a => F(cpm, a.id) <= end) ? 'done' : acts.some(a => S(cpm, a.id) < end) ? 'progress' : 'not');
const RANK = { not: 0, progress: 1, done: 2, '': -1 };

export function periodMap(project, cpm, zoneSet, cols, { base = null } = {}) {
  const by = new Map(zoneSet.items.map(z => [z.id, []]));
  for (const a of project.activities || []) if (a.gen && a.gen.path && S(cpm, a.id) != null) for (const z of a.gen.path) if (by.has(z)) by.get(z).push(a);
  const counts = { done: 0, progress: 0, not: 0, late: 0 };
  const rows = zoneSet.items.map(z => ({ id: z.id, name: z.name, cells: cols.map(c => {
    const st = statusAt(by.get(z.id), cpm, c.to);
    if (st) counts[st]++;
    if (base && st) { const b = statusAt(by.get(z.id).filter(a => S(base, a.id) != null), base, c.to); if (b && RANK[st] < RANK[b]) { counts.late++; return st + ' late'; } }
    return st;
  }) }));
  return { rows, counts };
}

export function taskReport(project, cpm, ids, { by = 'month', startISO = '2024-07-15' } = {}) {
  const acts = (project.activities || []).filter(a => ids.includes(a.id) && S(cpm, a.id) != null && a.dur > 0);
  if (!acts.length) return [];
  const t0 = Math.min(...acts.map(a => S(cpm, a.id))), t1 = Math.max(...acts.map(a => F(cpm, a.id)));
  const cols = periods(t0, t1, { by, startISO });
  return cols.map(c => {
    let cost = 0, labour = 0, qty = 0;
    for (const a of acts) {
      const cal = project.calendars[a.cal || project.defaultCal], wd = (t) => wdBefore(cal, t), s = S(cpm, a.id), f = F(cpm, a.id);
      const days = wd(Math.min(f, c.to)) - wd(Math.max(s, c.from)), dur = wd(f) - wd(s);
      if (!(days > 0) || !(dur > 0)) continue;
      cost += ((a.gen && +a.gen.cost) || 0) * days / dur; qty += ((a.gen ? +a.gen.qty : +a.volume) || 0) * days / dur;
      labour += Object.values(a.req || {}).reduce((t, u) => t + (+u || 0), 0) * days;
    }
    return { key: c.key, label: c.label, cost, labour, qty };
  });
}
