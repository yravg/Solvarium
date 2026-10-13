// Variable load on the F01 Resources page (board L-11): what the engine does with each assignment flagged Variable, and the range the activity could take.
//   varLoadModel(project, id, form) -> { rows: [{ rid, state: 'applied' | 'stored' | 'fixed', range: { full, min } | null }], stored }
//   state: fixed = Variable off; applied = the Spider RSC leveller books the range (spiderVarMin: Spider source, Number min set, a range below Number x Load);
//          stored = kept on the assignment, levelled at Number x Load for the whole duration (the day grid, a crew row, a skill pool, a blank Number min).
//   range.full / range.min: { number, load, units, dur }; dur = workload / units, workload = activity duration x full units.
// ASSUMED: the duration at the minimum is workload / minimum units, the longest the activity could stretch. The leveller books the floor and tops up while capacity is free
// (spiderRsc.js), so the real duration is between the two. Spider documents no formula for it.
import { spiderVarMin } from '../../io/spider.js';
import { actRowOf } from './c02common.js';

const num = (v) => { const t = String(v == null ? '' : v).trim().replace(',', '.'); if (t === '') return null; const n = Number(t); return Number.isFinite(n) ? n : null; };

export function varLoadModel(project, id, form) {
  const a = project.activities.find(x => x.id === id), arow = project.spiderSource ? actRowOf(project.spiderSource, id) : null, rows = [];
  for (const rid of Object.keys(form.req || {})) {
    const r = (form.asg && form.asg[rid]) || {}, n = num(form.req[rid]);
    if (!n) continue;
    if (!r.variable) { rows.push({ rid, state: 'fixed', range: null }); continue; }
    const load = num(r.load) ?? 100, nmin = num(r.numberMin), lmin = num(r.loadMin), full = n * load / 100;
    let lo = null;
    if (nmin !== null) { const l = nmin * (lmin ?? load) / 100; if (l > 1e-9 && l < full - 1e-9) lo = l; } // the same floor as spiderVarMin, also for a day-grid project
    const applied = !!arow && !!spiderVarMin({ Variable: 'Yes', Number: n, Load: load, NumberMin: nmin, LoadMin: lmin }, arow);
    const work = a ? a.dur * full : 0;
    rows.push({ rid, state: applied ? 'applied' : 'stored', range: lo === null || !a ? null : { full: { number: n, load, units: full, dur: a.dur }, min: { number: nmin, load: lmin ?? load, units: lo, dur: Math.round(work / lo * 10) / 10 } } });
  }
  return { rows, stored: rows.filter(r => r.state === 'stored').length };
}
