// G32 Optimize screen, pure cores over a list of scored solution records (docs/design/optimize-canvas, O-03 .. O-09). No React, no engine.
//
// A record is what solutionMetrics.js builds: { n, key, planId, scenarioId, scenarioName, type, calendarDays, finish (working days),
//   endDay (UTC day number of the last working day), cost, direct, idle, utilization (0..1), critical (0..1), ms: { actId: finish day }, S: { actId: start day } }.
//
//   axisChoices(milestones) / axisValue(rec, key) / normalizeAxes(axes, choices)   O-03 what the two axes can show
//   clusterNear(recs, { off, days, costPct }) / clusterLabel(cluster)              O-04 near-equal solutions as one dot
//   filterSolutions(recs, spec) -> { match: [key], dimmed: [key] }                 O-09 limits are inclusive, a blank limit is none
//   setFavourite(state, key) -> { favourite }                                      O-07 one per project; the same key again clears it
//   metricsTable(recs, cols) / toCsv(table, labels)                                O-08 table of two or more, CSV
//   compareTwo(a, b) / movedActivities(Sa, Sb, names)                              O-08 exactly two: deltas (b against a) and the activities that move
//   solutionType(sol) / numberSolutions(groups) / rangeSummary(recs)               type for the filter, numbers across the set, range text of a scenario
//
// ASSUMED (the brief gives no figure): near-equal = within 1 calendar day AND 1% of the anchor's cost (the canvas example), measured against the
// first solution of the cluster so a chain of small steps cannot drift, and only inside one plan and scenario. Solution type: crews changed ->
// 'crew', else starts held back -> 'hold', else 'order' (the sequence alone).

export const DEFAULT_AXES = { x: 'calendarDays', y: 'cost' };
const X_BASE = ['calendarDays', 'workingDays', 'endDate'];
const Y_ALL = ['cost', 'direct', 'idle'];

export const axisChoices = (milestones = []) => ({ x: [...X_BASE, ...milestones.map(m => 'ms:' + m.id)], y: [...Y_ALL] });

export function axisValue(rec, key) {
  if (key === 'calendarDays') return rec.calendarDays ?? null;
  if (key === 'workingDays') return rec.finish ?? null;
  if (key === 'endDate') return rec.endDay ?? null;
  if (typeof key === 'string' && key.startsWith('ms:')) return (rec.ms && rec.ms[key.slice(3)]) ?? null;
  return Y_ALL.includes(key) ? (rec[key] ?? null) : null;
}

export const normalizeAxes = (axes, choices) => ({
  x: axes && choices.x.includes(axes.x) ? axes.x : DEFAULT_AXES.x,
  y: axes && choices.y.includes(axes.y) ? axes.y : DEFAULT_AXES.y,
});

const group = (r) => (r.planId ?? '') + '|' + r.scenarioId;
const isNear = (anchor, r, days, costPct) => Math.abs(r.calendarDays - anchor.calendarDays) <= days && Math.abs(r.cost - anchor.cost) <= costPct * Math.abs(anchor.cost);

/** clusters [{ ns, rep, members }] in the order of their first solution; off = one cluster per solution. */
export function clusterNear(recs, { off = false, days = 1, costPct = 0.01 } = {}) {
  const out = [];
  for (const r of [...recs].sort((a, b) => a.n - b.n)) {
    const hit = off ? null : out.find(c => group(c.rep) === group(r) && isNear(c.rep, r, days, costPct));
    if (hit) { hit.ns.push(r.n); hit.members.push(r); } else out.push({ ns: [r.n], rep: r, members: [r] });
  }
  return out;
}
export const clusterLabel = (c) => c.ns.join('·');

const limit = (v) => { if (v === '' || v == null) return null; const x = Number(v); return Number.isFinite(x) ? x : null; };
export function filterSolutions(recs, spec = {}) {
  const costMax = limit(spec.costMax), daysMax = limit(spec.daysMax), utilMin = limit(spec.utilMin), critMax = limit(spec.critMax), types = spec.types || [];
  const pass = (r) => (costMax == null || r.cost <= costMax) && (daysMax == null || r.calendarDays <= daysMax) && (utilMin == null || r.utilization >= utilMin)
    && (critMax == null || r.critical <= critMax) && (!types.length || types.includes(r.type));
  const match = [], dimmed = [];
  for (const r of recs) (pass(r) ? match : dimmed).push(r.key);
  return { match, dimmed };
}

export const setFavourite = (state, key) => ({ favourite: state && state.favourite === key ? null : key });

export function solutionType(sol) {
  if (sol.crews && Object.keys(sol.crews).length) return 'crew';
  if (sol.holds && Object.keys(sol.holds).length) return 'hold';
  return 'order';
}

/** groups [{ planId, scenarioId, sols }] -> [{ planId, scenarioId, n, key, sol }] numbered 1..N across the whole set. */
export function numberSolutions(groups) {
  let n = 0;
  return groups.flatMap(g => g.sols.map(sol => { n++; return { planId: g.planId, scenarioId: g.scenarioId, n, key: `${g.planId}|${g.scenarioId}|${n}`, sol }; }));
}

export function rangeSummary(recs) {
  if (!recs.length) return null;
  const span = (f) => [Math.min(...recs.map(f)), Math.max(...recs.map(f))];
  return { wd: span(r => r.finish), calendar: span(r => r.calendarDays) };
}

export const TABLE_COLS = ['n', 'scenarioName', 'calendarDays', 'cost', 'utilization', 'critical'];
export const metricsTable = (recs, cols = TABLE_COLS) => ({ cols: [...cols], rows: recs.map(r => cols.map(c => r[c])) });

const PERCENT = new Set(['utilization', 'critical']);
const cell = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export function toCsv(table, labels = {}) {
  const lines = [table.cols.map(c => cell(labels[c] ?? c)).join(',')];
  for (const row of table.rows) lines.push(row.map((v, i) => cell(PERCENT.has(table.cols[i]) && typeof v === 'number' ? Math.round(v * 100) : v)).join(','));
  return lines.join('\n');
}

const DELTA = ['calendarDays', 'finish', 'cost', 'direct', 'idle', 'utilization', 'critical'];
/** b against a: negative = sooner / cheaper. */
export const compareTwo = (a, b) => Object.fromEntries(DELTA.filter(k => a[k] != null && b[k] != null).map(k => [k, b[k] - a[k]]));

export function movedActivities(Sa, Sb, names = {}) {
  const out = [];
  for (const id of Object.keys(Sa)) if (Sb[id] != null && Sb[id] !== Sa[id]) out.push({ id, name: names[id] ?? id, a: Sa[id], b: Sb[id], delta: Sb[id] - Sa[id] });
  return out.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta) || (x.id < y.id ? -1 : 1));
}
