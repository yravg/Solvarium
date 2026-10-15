// Spider risk model objects (help wave C): common risks (Start, Off schedule, risk periods, risk exceptions), triggers with states, user-defined
// Monte Carlo areas with conditions, a distribution table and the trigger-state impact (tornado). Pure. Stored in project.ext.F66.spider.
// Engine use: common risks and trigger states are compiled into the existing mc.js `events` (a run of a project without these objects is the
// same run as before: every function returns its input untouched when its object is empty). Areas, the distribution table, the trigger
// diagram / description table and the risk Gantt snapshot are READ-OUTS: no engine reads them. States of one trigger are drawn as independent
// events (ASSUMED: no Spider source gives the exclusive draw), so the state probabilities may add up to at most 100 only as an input check.
import { inverse, pct } from './sample.js';
import { wdAt } from './sensitivity.js';

export const EMPTY = () => ({ common: { start: '', offSchedule: [], periods: [], exceptions: [] }, triggers: [], areas: [], gantt: null, day0: '' });
/** ext.F66.spider normalised (every part present). */
export function spiderOf(setup) {
  const x = (setup && setup.spider) || {}, c = x.common || {};
  return {
    common: { start: c.start || '', offSchedule: [...(c.offSchedule || [])], periods: (c.periods || []).map(p => ({ ...p })), exceptions: (c.exceptions || []).map(p => ({ ...p })) },
    triggers: (x.triggers || []).map(t => ({ ...t, states: (t.states || []).map(s => ({ ...s, acts: [...(s.acts || [])] })) })),
    areas: (x.areas || []).map(a => ({ ...a })), gantt: x.gantt || null, day0: x.day0 || '',
  };
}
export const isEmpty = (sp) => !sp.common.start && !sp.common.offSchedule.length && !sp.common.periods.length && !sp.common.exceptions.length && !sp.triggers.length;

/** Input checks: [{ key, id }] with key 'start' | 'period' | 'trigger_sum' | 'state_prob' | 'state_acts' | 'trigger_code'. */
export function problems(sp) {
  const out = [], day = (s) => (s && !Number.isNaN(Date.parse(s)) ? Date.parse(s) : null);
  if (sp.common.start && day(sp.common.start) == null) out.push({ key: 'start', id: 'start' });
  for (const p of [...sp.common.periods, ...sp.common.exceptions]) if (day(p.from) == null || day(p.to) == null || day(p.to) < day(p.from)) out.push({ key: 'period', id: p.id });
  const seen = new Set();
  for (const t of sp.triggers) {
    if (!t.id || seen.has(t.id)) out.push({ key: 'trigger_code', id: t.id }); seen.add(t.id);
    const sum = t.states.reduce((s, x) => s + (+x.prob || 0), 0);
    if (sum > 100.000001) out.push({ key: 'trigger_sum', id: t.id });
    for (const s of t.states) {
      if (!(+s.prob >= 0 && +s.prob <= 100)) out.push({ key: 'state_prob', id: t.id + ':' + s.id });
      if (!s.acts.length) out.push({ key: 'state_acts', id: t.id + ':' + s.id });
    }
  }
  return out;
}

// ------------------------------------------------------------------ common risks
const overlap = (es, ef, a, b) => es < b && ef > a;
/**
 * Common risks applied to a setup event list. ctx = { det: { ES, EF } (engine day grid, EF exclusive), dayOf(iso) -> engine day }.
 *  - Start: an activity that finishes on or before it cannot be hit; an event left without activities is dropped.
 *  - Risk periods: an event (period.events empty = every event) acts only on the activities that overlap one of its periods.
 *  - Risk exceptions: an activity lying wholly inside an exception (for that event, or all events when none are named) is left out.
 *  - Off schedule: the event keeps its probability and cost but adds no duration (o = ml = p = 0): it moves cost, never the dates.
 * Returns the events untouched (same array) when no common risk is set.
 */
export function applyCommon(events, common, ctx) {
  if (!common.start && !common.periods.length && !common.exceptions.length && !common.offSchedule.length) return events;
  const startDay = common.start ? ctx.dayOf(common.start) : null, off = new Set(common.offSchedule);
  const range = (p) => [ctx.dayOf(p.from), ctx.dayOf(p.to) + 1];
  const out = [];
  for (const e of events) {
    let acts = (e.acts || []).filter(id => ctx.det.EF[id] != null);
    if (startDay != null) acts = acts.filter(id => ctx.det.EF[id] > startDay);
    const per = common.periods.filter(p => !(p.events || []).length || p.events.includes(e.id));
    if (per.length) acts = acts.filter(id => per.some(p => { const [a, b] = range(p); return overlap(ctx.det.ES[id], ctx.det.EF[id], a, b); }));
    const exc = common.exceptions.filter(p => !(p.events || []).length || p.events.includes(e.id));
    acts = acts.filter(id => !exc.some(p => { const [a, b] = range(p); return ctx.det.ES[id] >= a && ctx.det.EF[id] <= b; }));
    if (!acts.length) continue;
    out.push(off.has(e.id) ? { ...e, acts, o: 0, ml: 0, p: 0 } : { ...e, acts });
  }
  return out;
}

// ------------------------------------------------------------------ triggers
export const stateEventId = (t, s) => 'T:' + t.id + ':' + s.id;
/** Setup-style events (percent) of every trigger state, to be appended to the setup events. */
export const triggerEvents = (triggers) => triggers.flatMap(t => t.states.filter(s => +s.prob > 0 && s.acts.length).map(s => ({ id: stateEventId(t, s), name: (t.name || t.id) + ' / ' + (s.name || s.id), acts: s.acts, prob: +s.prob, o: +s.o || 0, ml: +s.ml || 0, p: +s.p || 0, cost: +s.cost || 0 })));
/** Trigger description table: one row per state. */
export const triggerTable = (triggers) => triggers.flatMap(t => t.states.map(s => ({ trigger: t.id, name: t.name || t.id, state: s.id, stateName: s.name || s.id, prob: +s.prob || 0, acts: s.acts, o: +s.o || 0, ml: +s.ml || 0, p: +s.p || 0, cost: +s.cost || 0 })));
/** Trigger diagram: a box per trigger, a box per state, a link trigger -> state and state -> activity. Grid layout in unit cells. */
export function triggerDiagram(triggers) {
  const nodes = [], edges = [];
  triggers.forEach((t, r) => {
    nodes.push({ id: t.id, kind: 'trigger', label: t.name || t.id, col: 0, row: r });
    t.states.forEach((s, c) => {
      const id = t.id + ':' + s.id;
      nodes.push({ id, kind: 'state', label: (s.name || s.id) + ' ' + (+s.prob || 0) + '%', col: c + 1, row: r });
      edges.push({ from: t.id, to: id });
      for (const a of s.acts) edges.push({ from: id, to: a });
    });
  });
  return { nodes, edges };
}

/** Trigger-state impact (Spider-style tornado): per state, the mean finish (working days) of the iterations where its event fired minus
 *  the iterations where it did not, and the P80 shift; ranked by size. Needs a run made with these events; a state without a draw is skipped. */
export function triggerImpact(res, triggers, k = 0) {
  const E = res.events.length, n = res.iterations, fin = Array.from(res.finish[k], t => wdAt(res, t)), rows = [];
  for (const t of triggers) for (const s of t.states) {
    const j = res.events.findIndex(e => e.id === stateEventId(t, s));
    if (j < 0) continue;
    const a = [], b = [];
    for (let i = 0; i < n; i++) (res.firedBits[i * E + j] ? a : b).push(fin[i]);
    if (!a.length || !b.length) continue;
    const mean = (x) => x.reduce((q, v) => q + v, 0) / x.length, p80 = (x) => pct(x.slice().sort((u, v) => u - v), 0.8);
    rows.push({ trigger: t.id, state: s.id, id: stateEventId(t, s), fired: a.length, share: a.length / n, withMean: mean(a), withoutMean: mean(b), delta: mean(a) - mean(b), p80Delta: p80(a) - p80(b) });
  }
  return rows.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta));
}

// ------------------------------------------------------------------ areas
/** Activities that meet every condition of the area: wbs (prefix of the WBS path), resource (id in req), text (name contains), minDur (days). */
export function areaMembers(project, a) {
  const txt = (a.text || '').trim().toLowerCase();
  return project.activities.filter(x =>
    (!a.wbs || String(x.wbs || '') === a.wbs || String(x.wbs || '').startsWith(a.wbs + ' / ')) &&
    (!a.resource || (x.req && x.req[a.resource] > 0)) &&
    (!txt || String(x.name || '').toLowerCase().includes(txt)) &&
    (!(+a.minDur > 0) || (x.dur || 0) >= +a.minDur));
}
/** Area table: members, highest and mean criticality index, events that touch it, summed duration spread (sd, working days). */
export function areaRows(res, project, areas) {
  const sd = new Map((res.durStats || []).map(d => [d.id, d.sd]));
  return areas.map(a => {
    const ids = areaMembers(project, a).map(x => x.id), set = new Set(ids), crit = ids.map(id => (res.crit && res.crit[id]) || 0);
    return { id: a.id, name: a.name || a.id, n: ids.length, maxCrit: crit.length ? Math.max(...crit) : 0, meanCrit: crit.length ? crit.reduce((s, v) => s + v, 0) / crit.length : 0,
      events: res.events.filter(e => e.acts.some(id => set.has(id))).map(e => e.id), sdSum: ids.reduce((s, id) => s + (sd.get(id) || 0), 0) };
  });
}

// ------------------------------------------------------------------ distribution table and Risk Gantt snapshot
/** Distribution window rows: per input its shape, O / ML / P, mean (average of 99 quantiles) and P10 / P50 / P90. */
export function distRows(inputs) {
  return Object.entries(inputs).map(([id, r]) => {
    let m = 0; for (let i = 1; i <= 99; i++) m += inverse(r, i / 100);
    return { id, dist: r.dist, o: r.o, ml: r.ml, p: r.p, mean: m / 99, p10: inverse(r, 0.1), p50: inverse(r, 0.5), p90: inverse(r, 0.9) };
  });
}
/** Create the Risk Gantt: the rows are kept in the setup (a copy of a run's read-out, stamped); delete drops them. */
export const createRiskGantt = (rows, stamp) => ({ at: stamp, rows: rows.map(r => ({ ...r })) });
