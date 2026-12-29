// AUTO-DASH AD-01 / AD-02: the template grammar. 15 questions (research Q1-Q15) x 4 audiences x 5 project kinds = 300 specs, deterministic,
// built at runtime from the tables below (no model call). A spec is 7 slots on the study grid: 3 status KPIs (2 from the question, 1 from the
// audience), 2 cause charts, 1 project-kind chart and 1 action table. Each slot lists its tile and its fallbacks (data tier D0-D4 is applied at
// fill time: the first candidate with data that passes the gate's tile rules wins; a slot with none is dropped and the page re-gated).
// fillTemplate writes the R1 message titles from live values ("Finish 129 d (+26 vs BL)"). Pure.
import { CATALOGUE } from './catalogue.ts';
import { normalizeDescription } from './describe.js';
import { evaluateQuery } from './query.js';
import { gateTile, gatePage } from './gate.ts';
import type { GateFailure, GateResult } from './gate.ts';
import type { BoardPage } from './board.ts';
import { lastMcRun } from '../workspace/logic/resultsStats.js';

export interface QuestionDef {
  id: string;
  ask: string;
  status: [string, string];
  cause: [string, string];
  action: string;
}

export interface AudienceDef {
  id: string;
  pool: string[];
}

export interface ProjectKindDef {
  id: string;
  tile: string;
}

export interface TemplateSpec {
  id: string;
  name: string;
  question: string;
  audience: string;
  kind: string;
  tier: number;
  source: string;
  slots: Array<Array<Record<string, any>>>;
}

const CAT: Record<string, any> = Object.fromEntries(CATALOGUE.map(c => [c.id, c.description]));
// key: [catalogue row, label, overrides { form, query, target, vs }]
const T: Record<string, [string, string, Record<string, any>]> = {
  // status (KPI) tiles; target = the reference the delta is taken from when there is no baseline series
  fin: ['C38', 'Finish', { form: 'kpi' }], slip: ['C49', 'Finish slip', { form: 'kpi', target: 0, vs: 'vs BL' }],
  dcma: ['C36', 'DCMA pass', { form: 'kpi', target: 100, vs: 'vs guidance' }], spend: ['C48', 'Spend to date', {}],
  pv: ['C20', 'Planned value', { form: 'kpi' }], ev: ['C28', 'Earned value', { form: 'kpi' }], cost: ['C26', 'Cost to date', { form: 'kpi' }],
  prog: ['C47', 'Progress', {}], cash: ['C17', 'Cash balance', { form: 'kpi' }], p80: ['C29', 'Finish spread', { form: 'kpi' }],
  over: ['C23', 'Overload', { form: 'kpi' }],
  // D0 KPIs: the reference is guidance (DCMA: no failing check; float: no negative float), never an invented baseline
  dcmaF: ['C36', 'DCMA fails', { form: 'kpi', query: { measure: 'fail' }, target: 0, vs: 'vs guidance' }], negF: ['C37', 'Negative float', { form: 'kpi', query: { measure: 'negative' }, target: 0, vs: 'vs 0' }], stageK: ['C52', 'Open items', { form: 'kpi' }],
  // cause charts
  bridge: ['C49', 'Finish bridge', {}], trend: ['C22', 'Finish trend', {}], crit: ['C12', 'Critical path', {}], net: ['C33', 'Network', {}],
  floatR: ['C37', 'Float', { form: 'ranked' }], heat: ['C44', 'Float by WBS', {}], strip: ['C53', 'Status by WBS', {}], prog41: ['C41', 'Progress by WBS', {}],
  evaL: ['C20', 'EVA', {}], banana: ['C08', 'Spend envelope', {}], dur: ['C30', 'Durations', {}], scat: ['C31', 'Float vs duration', {}],
  mta: ['C54', 'Milestone trend', {}], stepper: ['C38', 'Milestones', {}], spark: ['C46', 'Workload by WBS', {}], res: ['C06', 'Labour hours', {}],
  load: ['C45', 'Crew load', {}], cashF: ['C17', 'Cash flow', {}], cashB: ['C51', 'Cash bridge', {}], costB: ['C50', 'Cost bridge', {}],
  dist: ['C29', 'Finish range', {}], torn: ['C32', 'Risk drivers', {}], scen: ['C42', 'Scenarios', {}], stage: ['C52', 'Items by stage', {}],
  cost01: ['C01', 'Cost per week', {}], tl: ['C18', 'Time x location', {}], hier: ['C34', 'Project hierarchy', {}],
  daily: ['C46', 'Daily workload', { query: { period: 'day' } }],
  // action tables
  msT: ['C38', 'Late milestones', { form: 'table' }], floatT: ['C37', 'Low-float list', { form: 'table' }], progT: ['C41', 'Progress table', { form: 'table' }],
  dcmaT: ['C36', 'Failing checks', { form: 'table' }], costT: ['C26', 'Cost table', { form: 'table' }], resT: ['C23', 'Overload days', { form: 'table' }],
  riskT: ['C32', 'Risk list', { form: 'table' }], look: ['C40', 'Look-ahead', {}], stageT: ['C52', 'Stuck items', { form: 'table' }],
  diffT: ['C22', 'Version changes', { form: 'table' }],
};
// fallbacks appended to each slot
const FALL: Record<string, string[]> = { status: ['dcma', 'prog', 'over', 'fin', 'slip', 'dcmaF', 'negF'], // fin / slip (D1), dcmaF / negF (D0): every tier fills 3 status slots (R12)
  cause: ['floatR', 'heat', 'net', 'spark', 'dur', 'scat'], action: ['dcmaT', 'progT', 'floatT'] };

// id, question, [status x2], [cause x2], action
export const QUESTIONS: QuestionDef[] = ([
  ['Q01', 'Will we finish on time?', ['fin', 'slip'], ['bridge', 'trend'], 'msT'],
  ['Q02', 'Why did the finish move?', ['slip', 'fin'], ['bridge', 'crit'], 'floatT'],
  ['Q03', 'What is driving the end date?', ['fin', 'dcma'], ['net', 'crit'], 'floatT'],
  ['Q04', 'How much float is left?', ['dcma', 'fin'], ['floatR', 'heat'], 'floatT'],
  ['Q05', 'Are we doing the planned work?', ['prog', 'pv'], ['strip', 'evaL'], 'progT'],
  ['Q06', 'Are we efficient on time and cost?', ['pv', 'spend'], ['evaL', 'costB'], 'costT'],
  ['Q07', 'Is the schedule fit to use?', ['dcma', 'prog'], ['dur', 'scat'], 'dcmaT'],
  ['Q08', 'Which milestones slipped?', ['fin', 'slip'], ['mta', 'stepper'], 'msT'],
  ['Q09', 'What must happen next?', ['fin', 'prog'], ['spark', 'crit'], 'look'],
  ['Q10', 'What is the progress by area?', ['prog', 'dcma'], ['strip', 'prog41'], 'progT'],
  ['Q11', 'Do we have the people?', ['over', 'pv'], ['res', 'load'], 'resT'],
  ['Q12', 'When do we spend cash?', ['cash', 'spend'], ['cashF', 'cashB'], 'costT'],
  ['Q13', 'How likely is the finish date?', ['p80', 'fin'], ['dist', 'torn'], 'riskT'],
  ['Q14', 'Where are permits and RFIs stuck?', ['stageK', 'prog'], ['stage', 'spark'], 'stageT'],
  ['Q15', 'What changed between versions?', ['slip', 'fin'], ['trend', 'mta'], 'diffT'],
] as Array<[string, string, [string, string], [string, string], string]>).map(([id, ask, status, cause, action]) => ({ id, ask, status, cause, action }));
// each audience brings its own status KPI: the first of its pool the question does not show already (pools are disjoint, so specs stay unique)
export const AUDIENCES: AudienceDef[] = ([['planner', ['dcma', 'over', 'stageK']], ['pm', ['pv', 'ev', 'cost']], ['client', ['fin', 'prog', 'slip']], ['executive', ['spend', 'cash', 'p80']]] as Array<[string, string[]]>)
  .map(([id, pool]) => ({ id, pool }));
// each project kind brings one chart that shows how that kind of job is run
export const KINDS: ProjectKindDef[] = ([['building', 'strip'], ['infrastructure', 'tl'], ['plant', 'load'], ['shutdown', 'daily'], ['portfolio', 'hier']] as Array<[string, string]>).map(([id, tile]) => ({ id, tile }));

// the data tier a source needs (PRD 6.1: D0 logic, D1 baseline, D2 resources / cost, D3 progress / EVA, D4 risk runs)
const TIER: Record<string, number> = { activities: 0, float: 0, dcma: 0, structure: 0, milestones: 1, trend: 1, bridge: 1, cost: 2, resource: 2, cash: 2, material: 2, register: 2, userfield: 2, eva: 3, risk: 4, scenario: 4 };

const ROLE_LAYOUT: [number, number, number, number][] = [[0, 0, 4, 2], [4, 0, 4, 2], [8, 0, 4, 2], [0, 2, 6, 4], [6, 2, 6, 4], [0, 6, 6, 4], [6, 6, 6, 4]];
function desc(key: string, i: number): Record<string, any> {
  const [cat, label, o] = T[key], d = CAT[cat], [x, y, w, h] = ROLE_LAYOUT[i];
  const r: any = normalizeDescription({ ...d, id: 'w' + (i + 1), title: label, form: o.form || d.form, query: { ...d.query, ...(o.query || {}) }, layout: { x, y, w, h } });
  if (!r.ok) throw new Error('grammar tile ' + key + ': ' + r.error);
  return { ...r.value, key };
}
const sameTile = (a: string, b: string): boolean => T[a][0] === T[b][0] && (T[a][2].form || CAT[T[a][0]].form) === (T[b][2].form || CAT[T[b][0]].form);
const chain = (first: string[], fall: string[], i: number): Record<string, any>[] => [...new Set([...first, ...fall])].map(k => desc(k, i));

/** the 300 specs, in grammar order: { id: 'Qnn-audience-kind', name, question, audience, kind, tier, slots: [[primary, ...fallbacks]] } */
export function generateTemplates(): TemplateSpec[] {
  const out: TemplateSpec[] = [];
  for (const q of QUESTIONS) for (const a of AUDIENCES) for (const k of KINDS) {
    const aud = a.pool.find(p => !q.status.some(s => sameTile(s, p)))!;
    const kind = [k.tile, ...FALL.cause].find(t => !q.cause.some(c => sameTile(c, t)) || T[t][2].query)!; // a kind chart the question already draws gives way
    const keys: [string, string][] = [[q.status[0], 'status'], [q.status[1], 'status'], [aud, 'status'], [q.cause[0], 'cause'], [q.cause[1], 'cause'], [kind, 'cause'], [q.action, 'action']];
    const slots = keys.map(([key, role], i) => chain([key], FALL[role], i));
    const tier = Math.max(...slots.map(s => TIER[s[0].query.source] ?? 0));
    out.push({ id: q.id + '-' + a.id + '-' + k.id, name: q.ask, question: q.id, audience: a.id, kind: k.id, tier, source: 'By Solvarium', slots });
  }
  return out;
}

/** project profile -> data tier 0-4 (each tier needs the ones below it) */
export function tierOf(project: any, ctx: Record<string, any> = {}): number {
  if (!ctx.baseline) return 0;
  if (!ctx.priced && !(project.resources || []).length) return 1;
  if (!(project.activities || []).some((a: any) => +a.pct > 0 || +a.progress > 0 || a.actualStart != null)) return 2;
  return lastMcRun(project) ? 4 : 3;
}

// ---------------------------------------------------------------- R1 message titles from live values
const num = (v: number): string => { const a = Math.abs(v); return String(a >= 100 ? Math.round(v) : Math.round(v * 10) / 10); };
const signed = (d: number): string => (Math.abs(d) < 0.05 ? '±0' : (d > 0 ? '+' : '-') + num(Math.abs(d)));
const unitOf = (u: string | undefined): string => (!u ? '' : ' ' + u);
const last = (s: any): number | null => (s && s.pts.length ? s.pts[s.pts.length - 1].v : null);

/** a tile's computed title, or null when the result cannot carry a message (no value, KPI without a reference) */
export function messageTitle(d: any, res: any, label: string, o: Record<string, any> = {}): string | null {
  const s0 = res.series[0]; if (!s0 || !s0.pts.length) return null;
  const u = unitOf(res.unit), v = last(s0);
  let t: string;
  if (d.form === 'kpi' || d.form === 'kpispark') {
    const base = res.series.find((s: any) => s.name === 'Baseline' || s.name === 'Baseline · ' + s0.name), timed = s0.pts.every((p: any) => p.label == null); // 'vs last' only on a time series
    const prev = timed && s0.pts.length > 1 ? s0.pts[s0.pts.length - 2].v : null;
    const [ref, vs]: [number | null, string?] = base ? [last(base), 'vs BL'] : o.target != null ? [o.target, o.vs || 'vs target'] : prev != null ? [prev, 'vs last'] : [null];
    if (ref == null || v == null) return null;
    t = label + ' ' + num(v) + u + ' (' + signed(v - ref) + ' ' + vs + ')';
  } else if (d.form === 'table' || d.form === 'chips') t = label + ': ' + s0.pts.length + (s0.pts.length === 1 ? ' row' : ' rows');
  else {
    const top = s0.pts.reduce((m: any, p: any) => (p.v > m.v ? p : m), s0.pts[0]);
    t = top.label ? label + ': ' + String(top.label).slice(0, 28) + ' ' + num(top.v) + u : label + ': peak ' + num(top.v) + u;
  }
  return d.query.source === 'dcma' && !/guidance/.test(t) ? t + ' vs guidance' : t; // R10
}

/** one described tile + its label (and target / vs) on this project -> { w, title, failures }: w carries the R1 title from the value
 *  (the label alone when there is none, title = null); shared by fillTemplate and draftGen.fillDraft */
export function fillTile(d: any, label: string, o: Record<string, any>, project: any, schedule: any, ctx: Record<string, any> = {}): { w: any; title: string | null; failures: GateFailure[] } {
  const res = evaluateQuery(project, schedule, d.query, ctx), title = messageTitle(d, res, label, o);
  const { key: _key, ...w } = { ...d, title: title || label };
  return { w, title, failures: gateTile(w, res, ctx) };
}

/** spec + project -> { page, dropped: [{ slot, why }], gate } (gate = gatePage on the filled page) */
export function fillTemplate(spec: TemplateSpec, project: any, schedule: any, ctx: Record<string, any> = {}): { page: BoardPage; dropped: Array<{ slot: number; why: string }>; gate: GateResult } {
  const used = new Set<string>(), widgets: any[] = [], dropped: Array<{ slot: number; why: string }> = [];
  spec.slots.forEach((cands, i) => {
    let why = 'no candidate';
    for (const c of cands) {
      const k = c.form + JSON.stringify(c.query); if (used.has(k)) continue;
      const { w, title, failures: f } = fillTile(c, T[c.key][1], T[c.key][2], project, schedule, ctx);
      if (title && !f.length) { used.add(k); widgets.push(w); return; }
      why = (f[0] && f[0].why) || 'no value to state';
    }
    dropped.push({ slot: i, why });
  });
  // a row that lost a tile: the others share its width
  for (const y of new Set(widgets.map(w => w.layout.y))) {
    const row = widgets.filter(w => w.layout.y === y).sort((a, b) => a.layout.x - b.layout.x), w = 12 / row.length;
    row.forEach((t, j) => { t.layout = { ...t.layout, x: j * w, w }; });
  }
  const page: BoardPage = { id: 'page-' + spec.id, title: spec.name, filters: { wbs: 'All', phase: 'All', responsible: 'All', period: 'week' }, widgets,
    gen: { template: spec.id, question: spec.question, audience: spec.audience, kind: spec.kind } };
  return { page, dropped, gate: gatePage(page, project, schedule, ctx) };
}
