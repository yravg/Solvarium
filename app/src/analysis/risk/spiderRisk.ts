// Spider risk model (help wave C), written from the Spider help topics Trigger, State of trigger, Trigger diagram, Trigger description table, Common
// risks (+ table, Risk properties, Risk period table / properties, Risk exception table / properties, Risk Gantt), Areas for risk analysis by MC (+ Area
// properties / parameter / table), Probability distribution by Monte Carlo, Risk impact analysis and Tornado chart. Pure. Stored in project.ext.F66.spider.
//
// What the engine reads: trigger states (P(state) = trigger probability x state probability; the states of one trigger exclude each other; the trigger
// has occurred when any state is drawn) and the calendar exceptions of common risks, compiled into mc.js `events`. A project with an empty block
// compiles to the very same setup events. Risk periods (cost, material, resource, productivity) are kept as data: no engine uses them (the day-grid MC
// has no unit-cost or productivity series). Areas, the distribution window and the Risk Gantt read a run or the risk table and change nothing.
import { wdAt } from './sensitivity.ts';
import * as E from '../../engine/engine.js';
import { wasmSpiderArea } from '../../engine/analysisWasmBridge.ts';

export interface SpiderRiskItem {
  id: string;
  name: string;
  start: string;
  prob: number;
  off: boolean;
  mc: boolean;
  [k: string]: unknown;
}

export interface SpiderRiskPeriod {
  id: string;
  risk: string;
  kind: string;
  from: string;
  to: string;
  lag: number;
  value: number;
  pct: boolean;
  sched: boolean;
  [k: string]: unknown;
}

export interface SpiderRiskException {
  id: string;
  risk: string;
  name: string;
  typeValue: string;
  o: number;
  ml: number;
  p: number;
  lag: number;
  [k: string]: unknown;
}

export interface SpiderTriggerState {
  id: string;
  name: string;
  prob: number;
  o: number;
  ml: number;
  p: number;
  cost: number;
  notes?: string;
  acts: string[];
  risks: string[];
  [k: string]: unknown;
}

export interface SpiderTrigger {
  id: string;
  name: string;
  prob: number;
  states: SpiderTriggerState[];
  [k: string]: unknown;
}

export interface SpiderAreaParam {
  field: 'finish' | 'cost' | string;
  cond: '<=' | '>=' | '<' | '>' | string;
  value: string | number;
  [k: string]: unknown;
}

export interface SpiderArea {
  id: string;
  name: string;
  invert: boolean;
  params: SpiderAreaParam[];
  [k: string]: unknown;
}

export interface SpiderRiskModel {
  risks: SpiderRiskItem[];
  periods: SpiderRiskPeriod[];
  exceptions: SpiderRiskException[];
  triggers: SpiderTrigger[];
  areas: SpiderArea[];
  day0: string;
}

export interface SpiderRiskProblem {
  key: string;
  id: string;
}

export interface SpiderCompiledEvent {
  id: string;
  name: string;
  acts: string[];
  prob: number;
  xg?: string;
  req?: string | null;
  o: number;
  ml: number;
  p: number;
  cost: number;
}

export interface SpiderProjectLike {
  defaultCal?: string;
  calendars: Record<string, { name?: string; [k: string]: unknown }>;
  activities: Array<{ id: string; dur: number; status?: string; cal?: string; preds: Array<{ id: string }>; [k: string]: unknown }>;
  [k: string]: unknown;
}

export interface SpiderCpmLike {
  ES: Record<string, number>;
  EF: Record<string, number>;
  makespan: number;
}

export interface TriggerImpactRow {
  trigger: string;
  state: string | null;
  name: string;
  prob: number;
  sens: number;
  impact: number;
  states?: undefined;
}

export interface AreaResult {
  n: number;
  prob: number;
  points: Array<{ x: number; y: number; in: boolean }>;
}

export interface RiskGanttRow {
  id: string;
  name: string;
  start: string;
  from: string;
  to: string;
  bars: Array<{ id: string; kind: string; from: string; to: string }>;
}

export const EMPTY = (): SpiderRiskModel => ({ risks: [], periods: [], exceptions: [], triggers: [], areas: [], day0: '' });
const num = (v: unknown, d = 0): number => { const x = Number(v); return Number.isFinite(x) ? x : d; };
/** ext.F66.spider normalised (every part present). */
export function spiderOf(setup?: { spider?: { risks?: Array<Partial<SpiderRiskItem>>; periods?: Array<Partial<SpiderRiskPeriod>>; exceptions?: Array<Partial<SpiderRiskException>>; triggers?: Array<Partial<Omit<SpiderTrigger, 'states'>> & { states?: Array<Partial<SpiderTriggerState>> }>; areas?: Array<Partial<Omit<SpiderArea, 'params'>> & { params?: Array<Partial<SpiderAreaParam>> }>; day0?: string } } | null): SpiderRiskModel {
  const x = (setup && setup.spider) || {};
  return {
    risks: (x.risks || []).map((r) => ({ id: '', name: '', start: '', prob: 0, off: false, mc: true, ...r })),
    periods: (x.periods || []).map((p) => ({ id: '', risk: '', kind: 'cost', from: '', to: '', lag: 0, value: 0, pct: false, sched: true, ...p })),
    exceptions: (x.exceptions || []).map((p) => ({ id: '', risk: '', name: '', typeValue: '', o: 0, ml: 0, p: 0, lag: 0, ...p })),
    triggers: (x.triggers || []).map((t) => ({ id: '', name: '', prob: 100, ...t, states: (t.states || []).map((s) => ({ id: '', name: '', prob: 0, o: 0, ml: 0, p: 0, cost: 0, ...s, acts: [...(s.acts || [])], risks: [...(s.risks || [])] })) })),
    areas: (x.areas || []).map((a) => ({ id: '', name: '', invert: false, ...a, params: (a.params || []).map((p) => ({ field: 'finish', cond: '<=', value: '', ...p })) })),
    day0: x.day0 || '',
  };
}
export const isEmpty = (sp: SpiderRiskModel): boolean => !sp.risks.length && !sp.periods.length && !sp.exceptions.length && !sp.triggers.length;

const dateMs = (s: unknown): number | null => (typeof s === 'string' && s && !Number.isNaN(Date.parse(s)) ? Date.parse(s) : null);
/** Input checks: [{ key, id }]. Keys: risk_code, start, risk_prob, period, period_risk, exc_risk, exc_dur, trigger_code, trig_prob, trigger_sum, state_code, state_prob, area_value. */
export function problems(sp: SpiderRiskModel): SpiderRiskProblem[] {
  const out: SpiderRiskProblem[] = [], codes = new Set<string>(), rid = new Set(sp.risks.map((r) => r.id));
  for (const r of sp.risks) {
    if (!r.id || codes.has(r.id)) out.push({ key: 'risk_code', id: r.id }); codes.add(r.id);
    if (r.start && dateMs(r.start) == null) out.push({ key: 'start', id: r.id });
    if (!(num(r.prob) >= 0 && num(r.prob) <= 100)) out.push({ key: 'risk_prob', id: r.id });
  }
  for (const p of sp.periods) {
    if (!rid.has(p.risk)) out.push({ key: 'period_risk', id: p.id });
    const pf = dateMs(p.from), pt = dateMs(p.to);
    if (pf == null || pt == null || pt < pf) out.push({ key: 'period', id: p.id });
  }
  for (const x of sp.exceptions) {
    if (!rid.has(x.risk)) out.push({ key: 'exc_risk', id: x.id });
    if (!(num(x.o) >= 0 && num(x.o) <= num(x.ml) && num(x.ml) <= num(x.p))) out.push({ key: 'exc_dur', id: x.id });
  }
  const seen = new Set<string>();
  for (const t of sp.triggers) {
    if (!t.id || seen.has(t.id)) out.push({ key: 'trigger_code', id: t.id }); seen.add(t.id);
    if (!(num(t.prob) >= 0 && num(t.prob) <= 100)) out.push({ key: 'trig_prob', id: t.id });
    if (t.states.length && Math.abs(t.states.reduce((s, x) => s + num(x.prob), 0) - 100) > 1e-6) out.push({ key: 'trigger_sum', id: t.id });
    const sc = new Set<string>();
    for (const s of t.states) {
      if (!s.id || sc.has(s.id)) out.push({ key: 'state_code', id: t.id + ':' + s.id }); sc.add(s.id);
      if (!(num(s.prob) >= 0 && num(s.prob) <= 100)) out.push({ key: 'state_prob', id: t.id + ':' + s.id });
    }
  }
  for (const a of sp.areas) for (const q of a.params) if (q.value === '' || !Number.isFinite(Number(q.value))) out.push({ key: 'area_value', id: a.id });
  return out;
}

// ------------------------------------------------------------------ compile to mc.js events
export const stateEventId = (t: { id: string }, s: { id: string }): string => 'T:' + t.id + ':' + s.id;
/** Delete a risk with its periods and exceptions, and take it out of every state. */
export const removeRisk = (sp: SpiderRiskModel, id: string): SpiderRiskModel => ({ ...sp, risks: sp.risks.filter((r) => r.id !== id), periods: sp.periods.filter((p) => p.risk !== id), exceptions: sp.exceptions.filter((x) => x.risk !== id),
  triggers: sp.triggers.map((t) => ({ ...t, states: t.states.map((s) => ({ ...s, risks: s.risks.filter((q) => q !== id) })) })) });

const calHit = (project: SpiderProjectLike, a: SpiderProjectLike['activities'][number], x: SpiderRiskException): boolean =>
  !x.typeValue || (a.cal || project.defaultCal) === x.typeValue || (project.calendars[a.cal || project.defaultCal || ''] || {}).name === x.typeValue;
/** Activities a calendar exception of risk `r` reaches: not complete, calendar of the exception's type, and overlapping the window that opens at
 *  Start + Lag and lasts the exception's most likely duration (engine day grid, EF exclusive). Without a Start the risk has no date: none. */
export function exceptionHits(sp: SpiderRiskModel, project: SpiderProjectLike, det: SpiderCpmLike, dayOf: (iso: string) => number, x: SpiderRiskException, basis: 'o' | 'ml' | 'p' = 'ml'): string[] {
  const r = sp.risks.find((q) => q.id === x.risk);
  if (!r || !r.start || dateMs(r.start) == null) return [];
  const a0 = dayOf(r.start) + Math.round(num(x.lag)), b0 = a0 + Math.max(1, Math.round(num(x[basis])));
  return project.activities.filter((a) => a.status !== 'Complete' && det.EF[a.id] != null && det.EF[a.id] > a0 && det.ES[a.id] < b0 && calHit(project, a, x)).map((a) => a.id);
}
/** mc.js setup-style events (percent) of the Spider objects. Trigger states: one exclusive group per trigger, conditional probabilities
 *  q_i = p_i / (1 - sum of the earlier p) with p_i = trigger % x state % (so the unconditional chance of state i is p_i). Risk exceptions: on a state
 *  they happen when it is drawn (the event requires it); a risk no state holds happens by itself with its own probability. */
export function compileEvents(sp: SpiderRiskModel, project: SpiderProjectLike): SpiderCompiledEvent[] {
  if (isEmpty(sp)) return [];
  const det = E.solveCPM(project) as SpiderCpmLike, d0 = Date.parse(sp.day0 || '2024-07-15'), dayOf = (iso: string): number => Math.floor((Date.parse(iso) - d0) / 864e5);
  const out: SpiderCompiledEvent[] = [], held = new Set<string>(), later: SpiderCompiledEvent[] = [];
  const onRisks = (rids: string[], req: string | null, tag: string): void => {
    for (const rid of rids) {
      const r = sp.risks.find((q) => q.id === rid);
      if (!r || r.mc === false) continue;
      for (const x of sp.exceptions.filter((q) => q.risk === rid)) {
        const acts = exceptionHits(sp, project, det, dayOf, x);
        if (acts.length) later.push({ id: 'R:' + rid + ':' + x.id + (tag ? '@' + tag : ''), name: (r.name || r.id) + ' / ' + (x.name || x.id), acts, prob: req ? 100 : num(r.prob), req, o: num(x.o), ml: num(x.ml), p: num(x.p), cost: 0 });
      }
    }
  };
  for (const t of sp.triggers) {
    let used = 0;
    for (const s of t.states) {
      for (const q of s.risks) held.add(q);
      const p = num(t.prob) / 100 * num(s.prob) / 100, q = used < 1 - 1e-12 ? p / (1 - used) : 0;
      used += p;
      const id = stateEventId(t, s);
      let acts = s.acts.filter((a) => det.EF[a] != null);
      if (!acts.length) acts = s.risks.flatMap((rid) => sp.exceptions.filter((x) => x.risk === rid).flatMap((x) => exceptionHits(sp, project, det, dayOf, x))).slice(0, 1); // carrier of a state that only holds risks (adds 0)
      if (q > 0 && acts.length) {
        out.push({ id, name: (t.name || t.id) + ' / ' + (s.name || s.id), acts, prob: Math.min(100, q * 100), xg: 'X:' + t.id, ...(s.acts.length ? { o: num(s.o), ml: num(s.ml), p: num(s.p), cost: num(s.cost) } : { o: 0, ml: 0, p: 0, cost: num(s.cost) }) });
        onRisks(s.risks, id, t.id + ':' + s.id);
      }
    }
  }
  onRisks(sp.risks.filter((r) => !held.has(r.id) && num(r.prob) > 0).map((r) => r.id), null, '');
  return [...out, ...later];
}

// ------------------------------------------------------------------ trigger description table and diagram
/** Trigger description table: Activity code, Activity name, state code, state name, probability, notes; one row per state, no New. */
export const triggerTable = (triggers: SpiderTrigger[]): Array<{ trigger: string; name: string; state: string; stateName: string; prob: number; notes: string }> =>
  triggers.flatMap((t) => t.states.map((s) => ({ trigger: t.id, name: t.name || t.id, state: s.id, stateName: s.name || s.id, prob: num(s.prob), notes: s.notes || '' })));
/** Trigger diagram: the triggers and the links between them (a link of the project from a trigger, directly or through other activities, to another
 *  trigger). Columns follow the longest chain of trigger links. A trigger that is not an activity of the project has no links. */
export function triggerDiagram(sp: SpiderRiskModel, project: SpiderProjectLike): { nodes: Array<{ id: string; label: string; prob: number; col: number; row: number }>; edges: Array<{ from: string; to: string }> } {
  const ids = new Set(sp.triggers.map((t) => t.id)), succ = new Map<string, Set<string>>(sp.triggers.map((t) => [t.id, new Set()])), by = new Map(project.activities.map((a) => [a.id, a]));
  const reach = (from: string, id: string, seen: Set<string>): void => { for (const a of project.activities) if (a.preds.some((p) => p.id === id) && !seen.has(a.id)) { seen.add(a.id); if (ids.has(a.id)) succ.get(from)!.add(a.id); else reach(from, a.id, seen); } };
  for (const t of sp.triggers) if (by.has(t.id)) reach(t.id, t.id, new Set());
  const col = new Map<string, number>(), depth = (id: string, d = 0): number => { if (d > ids.size) return 0; let m = 0; for (const [k, s] of succ) if (s.has(id)) m = Math.max(m, depth(k, d + 1) + 1); return m; };
  const rows = new Map<number, number>(), nodes = sp.triggers.map((t) => { const c = depth(t.id); col.set(t.id, c); const r = rows.get(c) || 0; rows.set(c, r + 1); return { id: t.id, label: t.name || t.id, prob: num(t.prob), col: c, row: r }; });
  return { nodes, edges: [...succ].flatMap(([from, s]) => [...s].map((to) => ({ from, to }))) };
}

// ------------------------------------------------------------------ risk impact (tornado)
const finishWith = (project: SpiderProjectLike, adds: Array<[string, number]>): number => {
  const m = new Map<string, number>();
  for (const [a, d] of adds) m.set(a, (m.get(a) || 0) + d);
  return (E.solveCPM({ ...project, activities: project.activities.map((a) => (m.has(a.id) ? { ...a, dur: a.dur + m.get(a.id)! } : a)) }) as SpiderCpmLike).makespan;
};
/** Risk impact analysis: per trigger state the finish (engine days) of the plan with that state's values (basis o | ml | p) minus the finish of the plan
 *  with the trigger not occurred = the sensitivity; the impact is the sensitivity x the trigger probability. A trigger's own bar is the probability-
 *  weighted mean of its states. Triggers are ranked by the chosen measure (largest first), each followed by its states. Only duration is measured. */
export function triggerImpact(sp: SpiderRiskModel, project: SpiderProjectLike, { basis = 'ml', measure = 'sensitivity' }: { basis?: 'o' | 'ml' | 'p'; measure?: 'sensitivity' | 'impact' } = {}): TriggerImpactRow[] {
  const det = E.solveCPM(project) as SpiderCpmLike, base = det.makespan, d0 = Date.parse(sp.day0 || '2024-07-15'), dayOf = (iso: string): number => Math.floor((Date.parse(iso) - d0) / 864e5);
  const rows = sp.triggers.map((t) => {
    const pt = num(t.prob) / 100, states: TriggerImpactRow[] = t.states.map((s) => {
      const adds: Array<[string, number]> = s.acts.map((a) => [a, Math.max(0, Math.round(num(s[basis])))]);
      for (const rid of s.risks) for (const x of sp.exceptions.filter((q) => q.risk === rid)) for (const a of exceptionHits(sp, project, det, dayOf, x, basis)) adds.push([a, Math.max(0, Math.round(num(x[basis])))]);
      const sens = finishWith(project, adds) - base;
      return { trigger: t.id, state: s.id, name: s.name || s.id, prob: num(s.prob), sens, impact: sens * pt };
    });
    const sens = states.reduce((q, s) => q + s.prob / 100 * s.sens, 0);
    return { trigger: t.id, state: null as string | null, name: t.name || t.id, prob: num(t.prob), sens, impact: sens * pt, states };
  });
  const key = measure === 'impact' ? 'impact' : 'sens';
  return rows.sort((a, b) => Math.abs(b[key]) - Math.abs(a[key])).flatMap((r) => [{ ...r, states: undefined }, ...r.states.sort((a, b) => Math.abs(b[key]) - Math.abs(a[key]))]);
}

// ------------------------------------------------------------------ areas of the scatter diagram
export const AREA_FIELDS = ['finish', 'cost'] as const;
export const AREA_CONDS = ['<=', '>=', '<', '>'] as const;
const holds = (v: number, c: string, x: number): boolean => (c === '<' ? v < x : c === '>' ? v > x : c === '>=' ? v >= x : v <= x);
/** Area of a Monte Carlo scatter diagram: the iterations meeting every parameter (field, condition, target value); Invert takes the others. The first
 *  parameter is the X axis, the second the Y axis. Fields: finish (working days of the first tracked activity) and cost. -> { n, prob, points } */
export function areaResult(res: { iterations: number; cost: ArrayLike<number>; finish: Array<ArrayLike<number>>; [k: string]: unknown }, area: SpiderArea): AreaResult {
  const n = res.iterations;
  const pCount = area.params.length;
  const wdIdx = (res.wdIdx as ArrayLike<number> | undefined) || [];
  if (n > 0 && res.finish && res.finish[0] && res.cost) {
    const fieldCodes = new Uint8Array(pCount);
    const condCodes = new Uint8Array(pCount);
    const targets = new Float64Array(pCount);
    for (let k = 0; k < pCount; k++) {
      const p = area.params[k];
      fieldCodes[k] = p.field === 'cost' ? 1 : 0;
      condCodes[k] = p.cond === '<' ? 2 : p.cond === '>' ? 3 : p.cond === '>=' ? 1 : 0;
      targets[k] = Number(p.value);
    }
    const wRes = wasmSpiderArea(res.finish[0], wdIdx, res.cost, fieldCodes, condCodes, targets, Boolean(area.invert));
    if (wRes) {
      let points: AreaResult['points'] = [];
      if (pCount >= 2) {
        const f0 = res.finish[0], cst = res.cost, fX = fieldCodes[0] === 1, fY = fieldCodes[1] === 1;
        points = new Array(n);
        for (let i = 0; i < n; i++) {
          points[i] = {
            x: fX ? cst[i] : (wdAt(res, f0[i]) as number),
            y: fY ? cst[i] : (wdAt(res, f0[i]) as number),
            in: wRes.inside[i] === 1,
          };
        }
      }
      return { n: wRes.hit, prob: n ? wRes.hit / n : 0, points };
    }
  }
  const col = (f: string): number[] => (f === 'cost' ? Array.from(res.cost) : Array.from(res.finish[0], (t) => wdAt(res, t) as number));
  const cols = area.params.map((p) => col(p.field)), inside = new Uint8Array(n);
  let hit = 0;
  for (let i = 0; i < n; i++) {
    let ok = area.params.length > 0;
    area.params.forEach((p, k) => { if (!holds(cols[k][i], p.cond, Number(p.value))) ok = false; });
    if (area.invert ? !ok : ok) { hit++; inside[i] = 1; }
  }
  return { n: hit, prob: n ? hit / n : 0, points: cols.length >= 2 ? Array.from({ length: n }, (_, i) => ({ x: cols[0][i], y: cols[1][i], in: !!inside[i] })) : [] };
}

// ------------------------------------------------------------------ Risk Gantt
/** Risk Gantt rows: per common risk the bars of its periods (Start + Lag .. Finish) and exceptions (Start + Lag, most likely days), dates as ISO. */
export function riskGanttRows(sp: SpiderRiskModel): RiskGanttRow[] {
  const iso = (ms: number): string => new Date(ms).toISOString().slice(0, 10), add = (s: string, d: number): string => iso(Date.parse(s) + Math.round(num(d)) * 864e5);
  return sp.risks.map((r) => {
    const bars: RiskGanttRow['bars'] = [];
    if (dateMs(r.start) != null) {
      for (const p of sp.periods.filter((q) => q.risk === r.id && dateMs(q.from) != null && dateMs(q.to) != null)) bars.push({ id: p.id, kind: p.kind, from: add(p.from, p.lag), to: add(p.to, p.lag) });
      for (const x of sp.exceptions.filter((q) => q.risk === r.id)) bars.push({ id: x.id, kind: 'exception', from: add(r.start, x.lag), to: add(r.start, num(x.lag) + Math.max(0, num(x.ml) - 1)) });
    }
    const from = bars.length ? bars.reduce((m, b) => (b.from < m ? b.from : m), bars[0].from) : r.start || '', to = bars.length ? bars.reduce((m, b) => (b.to > m ? b.to : m), bars[0].to) : r.start || '';
    return { id: r.id, name: r.name || r.id, start: r.start, from, to, bars };
  });
}
