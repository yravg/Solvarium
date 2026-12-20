export const VBP_AXES = ['expectedValue', 'sdpmSuccessProb', 'totalPDrag'];
export const COLOR_CHOICES = ['scenario', ...VBP_AXES];
export const DEFAULT_AXES = { x: 'calendarDays', y: 'cost' };
const X_BASE = ['calendarDays', 'workingDays', 'endDate', ...VBP_AXES];
const Y_ALL = ['cost', 'direct', 'idle', ...VBP_AXES];

export const axisChoices = (milestones = []) => ({
  x: [...X_BASE, ...milestones.map(m => 'ms:' + m.id)],
  y: [...Y_ALL],
  color: [...COLOR_CHOICES],
});

export function axisValue(rec, key) {
  if (!rec) return null;
  if (key === 'calendarDays') return rec.calendarDays ?? null;
  if (key === 'workingDays') return rec.finish ?? null;
  if (key === 'endDate') return rec.endDay ?? null;
  if (typeof key === 'string' && key.startsWith('ms:')) return (rec.ms && rec.ms[key.slice(3)]) ?? null;
  return Y_ALL.includes(key) ? (rec[key] ?? null) : null;
}

export const axisDirection = (key) => (key === 'expectedValue' || key === 'sdpmSuccessProb' ? 1 : -1);

export function paretoOptimal(recs, xKey = DEFAULT_AXES.x, yKey = DEFAULT_AXES.y) {
  const pts = (recs || [])
    .map(r => ({ r, x: axisValue(r, xKey), y: axisValue(r, yKey) }))
    .filter(p => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (!pts.length) return [];
  const dx = axisDirection(xKey), dy = axisDirection(yKey);
  const front = pts.filter((a) => !pts.some((b) => {
    if (b.r.key === a.r.key) return false;
    const bx = dx * b.x, ax = dx * a.x, by = dy * b.y, ay = dy * a.y;
    return bx >= ax && by >= ay && (bx > ax || by > ay);
  }));
  front.sort((a, b) => (a.x - b.x) || (dy * (b.y - a.y)) || ((a.r.n || 0) - (b.r.n || 0)));
  return front.map(p => p.r.key);
}

export const normalizeAxes = (axes, choices) => {
  const out = {
    x: axes && choices.x.includes(axes.x) ? axes.x : DEFAULT_AXES.x,
    y: axes && choices.y.includes(axes.y) ? axes.y : DEFAULT_AXES.y,
  };
  if (axes && Object.prototype.hasOwnProperty.call(axes, 'color')) {
    const cols = choices.color || COLOR_CHOICES;
    out.color = cols.includes(axes.color) ? axes.color : 'scenario';
  }
  return out;
};

const group = (r) => (r.planId ?? '') + '|' + r.scenarioId;
const isNear = (anchor, r, days, costPct) => Math.abs(r.calendarDays - anchor.calendarDays) <= days && Math.abs(r.cost - anchor.cost) <= costPct * Math.abs(anchor.cost);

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

const DELTA = ['calendarDays', 'finish', 'cost', 'direct', 'idle', 'utilization', 'critical', 'expectedValue', 'sdpmSuccessProb', 'totalPDrag'];
export const compareTwo = (a, b) => Object.fromEntries(DELTA.filter(k => a[k] != null && b[k] != null).map(k => [k, b[k] - a[k]]));

export function movedActivities(Sa, Sb, names = {}) {
  const out = [];
  for (const id of Object.keys(Sa)) if (Sb[id] != null && Sb[id] !== Sa[id]) out.push({ id, name: names[id] ?? id, a: Sa[id], b: Sb[id], delta: Sb[id] - Sa[id] });
  return out.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta) || (x.id < y.id ? -1 : 1));
}
