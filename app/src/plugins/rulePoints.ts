// PLG-031 / PLG-032: the ten engine extension points (PRD 6.10). Pure. For each point: the JSON input the host gives a rule, the check of the
// output the rule returns (a bad output is refused and the host falls back to the built-in behaviour), and the host side that turns the output
// into what the app uses. engine.js and the Spider math are never touched: a rule only supplies inputs (an order, durations, calendars, checks,
// values); the engine computes as always.
//
//   inputOf(point, project, ctx)  ->  the rule's input   ctx = { cpm (solveCPM of project), text, name, strategies, day0 }
//   checkOutput(point, out, input) ->  '' when valid, else the reason
//   orderOf(input, out)            ->  priority.rule: the order for plain airl(project, order)
//   checkRows(out)                 ->  check.pack: Validation rows
//   fieldValues(out)               ->  field.calc: { name, type, values }
//   calendarsOf(project, out, { day0, makeCalendar })   -> calendar.pack: { project (calendars added), ids }
//   durationProposal(project, out) ->  duration.model: { project, rows: [{ id, name, before, after }] }   (a proposal, never a silent edit)
//   riskConfig(out) / riskSummary(simulateResult) -> risk.model: the Monte Carlo cfg (analysis/risk/mc.js simulate), then P50 / P80
//   costRollup(project, out)       ->  cost.rule: { total, byWbs: [{ wbs, total }] }
//   rankStrategies(strategies, out) -> objective: the strategies ranked by the rule's score, lowest first
//   projectOf(out, { makeCalendar, name }) -> import.format: an engine project
//   exportFileOf(out)              ->  export.format: { name, mime, text }

export type EngineRulePoint =
  | 'priority.rule'
  | 'check.pack'
  | 'field.calc'
  | 'calendar.pack'
  | 'duration.model'
  | 'risk.model'
  | 'cost.rule'
  | 'objective'
  | 'import.format'
  | 'export.format';

export const POINTS: EngineRulePoint[] = ['priority.rule', 'check.pack', 'field.calc', 'calendar.pack', 'duration.model', 'risk.model', 'cost.rule', 'objective', 'import.format', 'export.format'];
const isObj = (x: unknown): x is Record<string, any> => !!x && typeof x === 'object' && !Array.isArray(x);
const fin = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isInt = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) <= 1e6;
const ISO = /^\d{4}-\d{2}-\d{2}$/, LINK = ['FS', 'SS', 'FF', 'SF'], STATUS = ['pass', 'warn', 'fail', 'n/c'], DISTS = ['tri', 'pert', 'uni', 'logn'];
const MAX_TEXT = 8 * 1048576;
const idsOf = (input: any): Set<string> => new Set((input.activities || []).map((a: any) => a.id));
const mapOver = (m: unknown, ids: Set<string>, ok: (v: any) => string, what: string): string => {
  if (!isObj(m)) return what + ' must be an object { activityId: value }';
  for (const [k, v] of Object.entries(m)) { if (!ids.has(k)) return what + ': "' + k + '" is not an activity of this project'; const e = ok(v); if (e) return what + '.' + k + ' ' + e; }
  return '';
};

/** The schedule as a rule sees it: plain JSON, CPM dates on the day grid, no names of files or people. */
export function scheduleInput(project: any, cpm: any) {
  const ok = cpm && cpm.ok, at = (m: Record<string, any> | null | undefined, id: string) => (ok && m && m[id] != null ? m[id] : null);
  return {
    name: project.name || '', dataDate: project.dataDate | 0, defaultCal: project.defaultCal || '',
    activities: project.activities.map((a: any) => ({ id: a.id, name: a.name || '', wbs: a.wbs || '', dur: a.dur, cal: a.cal || project.defaultCal || '',
      preds: (a.preds || []).map((p: any) => ({ id: p.id, type: p.type || 'FS', lag: p.lag || 0 })), req: { ...(a.req || {}) }, cost: a.cost ?? null,
      ES: at(cpm && cpm.ES, a.id), EF: at(cpm && cpm.EF, a.id), LS: at(cpm && cpm.LS, a.id), LF: at(cpm && cpm.LF, a.id), TF: at(cpm && cpm.TF, a.id) })),
    resources: (project.resources || []).map((r: any) => ({ id: r.id, name: r.name || r.id, cap: r.cap, rate: r.rate ?? null })),
    makespan: ok ? cpm.makespanWd ?? cpm.makespan : null,
  };
}

export function inputOf(point: string, project: any, ctx: Record<string, any> = {}): Record<string, any> {
  if (point === 'import.format') return { name: String(ctx.name || ''), text: String(ctx.text || '') };
  const base = scheduleInput(project, ctx.cpm);
  if (point === 'objective') return { ...base, strategies: (ctx.strategies || []).map((s: any) => ({ id: s.id, label: s.label || '', finish: s.finish, cost: s.cost, peakSum: s.peakSum || 0 })) };
  if (point === 'calendar.pack') return { ...base, day0: ctx.day0 || '' };
  return base;
}

const CHECKS: Record<string, (out: Record<string, any>, input: any) => string> = {
  'priority.rule': (out, input) => {
    const ids = idsOf(input);
    if (Array.isArray(out.order)) {
      if (out.order.length !== ids.size) return 'order must list every activity once (' + ids.size + '), it lists ' + out.order.length;
      const seen = new Set<string>(); for (const id of out.order) { if (!ids.has(id)) return 'order: "' + id + '" is not an activity'; if (seen.has(id)) return 'order: "' + id + '" twice'; seen.add(id); }
      return '';
    }
    if (isObj(out.keys)) { const e = mapOver(out.keys, ids, (v) => (fin(v) ? '' : 'must be a finite number'), 'keys'); return e || (Object.keys(out.keys).length === ids.size ? '' : 'keys must give every activity a number'); }
    return 'a priority rule returns { order: [id] } or { keys: { id: number } }';
  },
  'check.pack': (out, input) => {
    if (!Array.isArray(out.checks) || !out.checks.length || out.checks.length > 64) return 'checks must be a list of 1..64 checks';
    const ids = idsOf(input), seen = new Set<string>();
    for (const [i, c] of out.checks.entries()) {
      if (!isObj(c) || typeof c.id !== 'string' || !c.id || seen.has(c.id)) return 'checks[' + i + '].id must be a unique text'; seen.add(c.id);
      if (typeof c.name !== 'string' || !c.name.trim() || c.name.length > 120) return 'checks[' + i + '].name must be a short text';
      if (!STATUS.includes(c.status)) return 'checks[' + i + '].status must be one of ' + STATUS.join(', ');
      if (c.ids != null && !(Array.isArray(c.ids) && c.ids.every((id: string) => ids.has(id)))) return 'checks[' + i + '].ids must list activities of this project';
      for (const k of ['metric', 'threshold']) if (c[k] != null && !fin(c[k]) && typeof c[k] !== 'string') return 'checks[' + i + '].' + k + ' must be a number or a text';
      if (c.message != null && (typeof c.message !== 'string' || c.message.length > 400)) return 'checks[' + i + '].message must be a text of at most 400 characters';
    }
    return '';
  },
  'field.calc': (out, input) => {
    if (out.type != null && !['number', 'text'].includes(out.type)) return 'type must be number or text';
    if (out.name != null && (typeof out.name !== 'string' || out.name.length > 60)) return 'name must be a short text';
    const num = out.type !== 'text';
    return mapOver(out.values, idsOf(input), (v) => (v == null || (num ? fin(v) : typeof v === 'string' && v.length <= 200) ? '' : num ? 'must be a number' : 'must be a text of at most 200 characters'), 'values');
  },
  'calendar.pack': (out) => {
    if (!Array.isArray(out.calendars) || !out.calendars.length || out.calendars.length > 32) return 'calendars must be a list of 1..32 calendars';
    for (const [i, c] of out.calendars.entries()) {
      const at = 'calendars[' + i + ']';
      if (!isObj(c) || typeof c.id !== 'string' || !/^[A-Za-z0-9_.-]{1,40}$/.test(c.id)) return at + '.id must be a short id';
      if (typeof c.name !== 'string' || !c.name.trim()) return at + '.name is required';
      if (!Array.isArray(c.week) || c.week.length !== 7) return at + '.week must be 7 working flags, Monday first';
      for (const k of ['holidays', 'workdays']) if (c[k] != null && !(Array.isArray(c[k]) && c[k].length <= 2000 && c[k].every((d: unknown) => typeof d === 'string' && ISO.test(d)))) return at + '.' + k + ' must be dates like 2026-12-25';
    }
    return '';
  },
  'duration.model': (out, input) => mapOver(out.durations, idsOf(input), (v) => (isInt(v) ? '' : 'must be a whole number of working days'), 'durations'),
  'risk.model': (out, input) => {
    const e = mapOver(out.inputs, idsOf(input), (v) => (!isObj(v) || ![v.o, v.ml, v.p].every((x) => fin(x) && x >= 0) ? 'must be { o, ml, p } of numbers' : !(v.o <= v.ml && v.ml <= v.p) ? 'must have o <= ml <= p' : v.dist != null && !DISTS.includes(v.dist) ? 'dist must be one of ' + DISTS.join(', ') : ''), 'inputs');
    return e || (Object.keys(out.inputs).length ? '' : 'inputs must give at least one activity a range');
  },
  'cost.rule': (out, input) => mapOver(out.costs, idsOf(input), (v) => (fin(v) && v >= 0 ? '' : 'must be a cost of 0 or more'), 'costs'),
  'objective': (out, input) => {
    const ids = new Set<string>((input.strategies || []).map((s: any) => s.id));
    if (!isObj(out.scores)) return 'an objective returns { scores: { strategyId: number } }';
    for (const [k, v] of Object.entries(out.scores)) { if (!ids.has(k)) return 'scores: "' + k + '" is not a strategy'; if (!fin(v)) return 'scores.' + k + ' must be a finite number'; }
    return Object.keys(out.scores).length === ids.size ? '' : 'scores must score every strategy';
  },
  'import.format': (out) => {
    const p = out.project;
    if (!isObj(p) || !Array.isArray(p.activities) || !p.activities.length || p.activities.length > 100000) return 'an import returns { project: { name, activities: [...] } } with 1..100000 activities';
    const ids = new Set<string>();
    for (const [i, a] of p.activities.entries()) { if (!isObj(a) || typeof a.id !== 'string' || !a.id || ids.has(a.id)) return 'activities[' + i + '].id must be a unique text'; ids.add(a.id); if (!isInt(a.dur)) return 'activities[' + i + '].dur must be a whole number of working days'; }
    const rids = new Set<string>();
    for (const [i, r] of (p.resources || []).entries()) { if (!isObj(r) || typeof r.id !== 'string' || !r.id || rids.has(r.id)) return 'resources[' + i + '].id must be a unique text'; if (!(Number.isInteger(r.cap) && r.cap >= 0)) return 'resources[' + i + '].cap must be a whole number'; rids.add(r.id); }
    for (const a of p.activities) {
      for (const l of a.preds || []) if (!isObj(l) || !ids.has(l.id) || l.id === a.id || (l.type != null && !LINK.includes(l.type)) || (l.lag != null && !Number.isInteger(l.lag))) return a.id + ': every link needs an activity id of the file, a type ' + LINK.join(' / ') + ' and a whole lag';
      for (const [rid, n] of Object.entries(a.req || {})) if (!rids.has(rid) || !(Number.isInteger(n) && (n as number) >= 0)) return a.id + ': demand on "' + rid + '" must name a resource of the file with a whole number';
    }
    return '';
  },
  'export.format': (out) => {
    if (typeof out.name !== 'string' || !/^[\w][\w .()-]{0,100}\.[A-Za-z0-9]{1,8}$/.test(out.name)) return 'name must be a file name like plan.txt';
    if (typeof out.text !== 'string' || out.text.length > MAX_TEXT) return 'text must be the file content, at most 8 MB';
    if (out.mime != null && !(typeof out.mime === 'string' && /^[\w.+-]+\/[\w.+-]+$/.test(out.mime))) return 'mime must look like text/plain';
    return '';
  },
};

export function checkOutput(point: string, out: unknown, input: any): string {
  if (!CHECKS[point]) return 'unknown engine point ' + point;
  if (!isObj(out)) return 'the rule returned no object';
  return CHECKS[point](out, input) || '';
}

/** priority.rule: an order of every activity; keys sort low first, ties as makeOrder (latest start, then earliest start, then id). */
export function orderOf(input: any, out: any): string[] {
  if (Array.isArray(out.order)) return out.order.slice();
  const by = new Map<string, any>(input.activities.map((a: any) => [a.id, a]));
  return input.activities.map((a: any) => a.id).sort((x: string, y: string) => out.keys[x] - out.keys[y] || (by.get(x).LS ?? 0) - (by.get(y).LS ?? 0) || (by.get(x).ES ?? 0) - (by.get(y).ES ?? 0) || (x > y ? 1 : -1));
}

export const checkRows = (out: any) => out.checks.map((c: any) => ({ id: c.id, name: c.name, status: c.status, metric: c.metric ?? null, threshold: c.threshold ?? null, message: c.message || '', ids: (c.ids || []).slice() }));

export const fieldValues = (out: any) => ({ name: out.name || '', type: out.type === 'text' ? 'text' : 'number', values: { ...out.values } });

// day index of an ISO date on the project's day grid (day 0 = day0)
const dayOf = (iso: string, day0: string): number => Math.round((Date.parse(iso + 'T00:00:00Z') - Date.parse(day0 + 'T00:00:00Z')) / 864e5);
export function calendarsOf(project: any, out: any, { day0, makeCalendar }: { day0: string; makeCalendar: (...args: any[]) => any }) {
  const ref: any = project.calendars && (project.calendars[project.defaultCal] || Object.values(project.calendars)[0]);
  const wd0 = ref ? ref.day0 : 0, H = project.horizon, cals = { ...project.calendars }, inGrid = (d: number) => d >= 0 && d <= H + 1;
  for (const c of out.calendars) {
    const days = (l: string[] | undefined) => (l || []).map((d) => dayOf(d, day0)).filter(inGrid);
    cals[c.id] = makeCalendar(c.id, c.name, c.week.map(Boolean), wd0, H, { nonWorkDays: days(c.holidays), workDays: days(c.workdays) });
  }
  return { project: { ...project, calendars: cals }, ids: out.calendars.map((c: any) => c.id) as string[] };
}

export function durationProposal(project: any, out: any) {
  const rows: Array<{ id: string; name: string; before: number; after: number }> = [];
  const acts = project.activities.map((a: any) => {
    const d = out.durations[a.id];
    if (d == null || d === a.dur) return a;
    rows.push({ id: a.id, name: a.name || '', before: a.dur, after: d });
    return { ...a, dur: d };
  });
  return { project: rows.length ? { ...project, activities: acts } : project, rows };
}

/** risk.model: P50 / P80 of the project finish (latest tracked finish per iteration, nearest rank as analysis/risk/sample.ts pct) of a simulate() result */
export function riskSummary(r: any) {
  if (!r || !r.ok || !r.finish || !r.finish.length) return null;
  const n = r.finish[0].length, finArr: number[] = new Array(n);
  for (let i = 0; i < n; i++) { let m = -Infinity; for (const f of r.finish) if (f[i] > m) m = f[i]; finArr[i] = m; }
  finArr.sort((a, b) => a - b);
  const q = (x: number) => finArr[Math.min(n - 1, Math.max(0, Math.ceil(x * n) - 1))], wd = (t: number) => (r.wdIdx ? r.wdIdx[Math.max(0, Math.min(t, r.wdIdx.length - 1))] : t);
  return { iterations: n, seed: r.seed, p50: q(0.5), p80: q(0.8), p50Wd: wd(q(0.5)), p80Wd: wd(q(0.8)), fingerprint: r.fingerprint || '' };
}
export const riskConfig = (out: any) => ({ inputs: Object.fromEntries(Object.entries<any>(out.inputs).map(([id, r]) => [id, { o: r.o, ml: r.ml, p: r.p, dist: r.dist || 'tri' }])) });

export function costRollup(project: any, out: any) {
  const by = new Map<string, number>();
  let total = 0;
  for (const a of project.activities) { const c = out.costs[a.id]; if (c == null) continue; total += c; const w = a.wbs || ''; by.set(w, (by.get(w) || 0) + c); }
  return { total, byWbs: [...by.entries()].sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0)).map(([wbs, t]) => ({ wbs, total: t })) };
}

export const rankStrategies = (strategies: any[], out: any) => strategies.slice().sort((a, b) => out.scores[a.id] - out.scores[b.id] || (a.id < b.id ? -1 : 1)).map((s, i) => ({ ...s, score: out.scores[s.id], rank: i + 1 }));

/** import.format: the rule's project into an engine project on a 5-day week (day 0 = Monday) with a 24/7 calendar beside it. */
export function projectOf(out: any, { makeCalendar, name }: { makeCalendar?: (...args: any[]) => any; name?: string } = {}) {
  const p = out.project, acts = p.activities;
  const H = Math.max(60, 2 * acts.reduce((s: number, a: any) => s + a.dur + (a.preds || []).reduce((t: number, l: any) => t + Math.max(0, l.lag || 0), 0), 0) + 20);
  const cals = { wd5: makeCalendar!('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], 0, H), all7: makeCalendar!('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], 0, H) };
  return {
    key: 'custom', name: String(p.name || name || 'Imported'), unit: 'wd', horizon: H, defaultCal: 'wd5', calendars: cals,
    resources: (p.resources || []).map((r: any) => ({ id: r.id, name: String(r.name || r.id), cap: r.cap, rate: fin(r.rate) ? r.rate : 0 })),
    activities: acts.map((a: any) => ({ id: a.id, name: String(a.name || a.id), dur: a.dur, wbs: String(a.wbs || ''), cal: 'wd5', crash: null,
      preds: (a.preds || []).map((l: any) => ({ id: l.id, type: l.type || 'FS', lag: l.lag || 0 })), req: { ...(a.req || {}) } })),
    dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '',
  };
}

export const exportFileOf = (out: any) => ({ name: out.name, mime: out.mime || 'text/plain', text: out.text });
