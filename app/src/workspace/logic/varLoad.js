// Variable load on the F01 Resources page (board L-11): what the engine does with each assignment flagged Variable, and the range the activity could take.
//   varLoadModel(project, id, form) -> { rows: [{ rid, state: 'applied' | 'stored' | 'fixed', range: { full, min } | null }], stored }
//   state: fixed = Variable off; applied = the Spider RSC leveller books the range (spiderVarMin: Spider source, Number min set, a range below Number x Load);
//          stored = kept on the assignment, levelled at Number x Load for the whole duration (the day grid, a crew row, a skill pool, a blank Number min).
//   range.full / range.min: { number, load, units, dur }; dur = workload / units, workload = activity duration x full units.
//   mode (ext.F18.varLoad, default 'off'): any other value makes a row with a range 'applied' on the day grid too (varLoadRanges / airl opts.varLoad).
// ASSUMED: the duration at the minimum is workload / minimum units, the longest the activity could stretch. The leveller books the floor and tops up while capacity is free
// (spiderRsc.js), so the real duration is between the two. Spider documents no formula for it.
import { spiderVarMin } from '../../io/spider.js';
import { actRowOf } from './c02common.js';
import { readAssignments } from './resModel.js';

const num = (v) => { const t = String(v == null ? '' : v).trim().replace(',', '.'); if (t === '') return null; const n = Number(t); return Number.isFinite(n) ? n : null; };

export function varLoadModel(project, id, form, mode = 'off') {
  const a = project.activities.find(x => x.id === id), arow = project.spiderSource ? actRowOf(project.spiderSource, id) : null, rows = [];
  for (const rid of Object.keys(form.req || {})) {
    const r = (form.asg && form.asg[rid]) || {}, n = num(form.req[rid]);
    if (!n) continue;
    if (!r.variable) { rows.push({ rid, state: 'fixed', range: null }); continue; }
    const load = num(r.load) ?? 100, nmin = num(r.numberMin), lmin = num(r.loadMin), full = n * load / 100;
    let lo = null;
    if (nmin !== null) { const l = nmin * (lmin ?? load) / 100; if (l > 1e-9 && l < full - 1e-9) lo = l; } // the same floor as spiderVarMin, also for a day-grid project
    // toggle on (ext.F18.varLoad): the day grid and the Spider leveller both book a range, so a row with a range is applied
    const applied = (!!arow && !!spiderVarMin({ Variable: 'Yes', Number: n, Load: load, NumberMin: nmin, LoadMin: lmin }, arow)) || (mode !== 'off' && lo !== null);
    const work = a ? a.dur * full : 0;
    rows.push({ rid, state: applied ? 'applied' : 'stored', range: lo === null || !a ? null : { full: { number: n, load, units: full, dur: a.dur }, min: { number: nmin, load: lmin ?? load, units: lo, dur: Math.round(work / lo * 10) / 10 } } });
  }
  return { rows, stored: rows.filter(r => r.state === 'stored').length };
}

// ------------------------------------------------------------------------------------------------ the calculation toggle (ext.F18.varLoad)
// L-11: what the levelling does with a variable assignment. Stored with the F18 options (calcOptions.js normalizeRcsOptions), off by default.
//   off     today's output (the day grid books Number x Load; the Spider leveller books the range of a plain assignment, nothing more)
//   spider  Spider's rule: the floor is booked while placing, free capacity tops it up afterwards, durations unchanged (a start can move earlier)
//           (day grid: every variable assignment; Spider: also crew rows and skill pools)
//   extend  lower load for a longer time: an activity may run at its floor for workload / floor days when that finishes it earlier
//   minimum the floor for the whole duration (RCS-014 useLoadMin)
export const VAR_LOAD_MODES = ['off', 'spider', 'extend', 'minimum'];
export const varLoadMode = (project) => { const v = project && project.ext && project.ext.F18 && project.ext.F18.varLoad; return VAR_LOAD_MODES.includes(v) ? v : 'off'; };

const cache = new WeakMap();
/** Day-grid floors { actId: { rid: units } } of every variable assignment with a range (Number min set, below Number x Load): floor = ceil(demand x min / full), at least 1, below the demand.
 *  ASSUMED: the day grid books whole units (a.req is an integer), so the floor is rounded UP; Spider books fractions. A project whose assignments carry no range returns {}. */
export function varLoadRanges(project) {
  if (cache.has(project)) return cache.get(project);
  const out = {};
  for (const r of readAssignments(project).rows) {
    if (r.kind !== 'res' || !r.variable || !(r.number > 0)) continue;
    const nmin = r.numberMin; // readAssignments: the Spider row's NumberMin, else the F11 ext value (setAssignment writes both)
    if (nmin === null) continue;
    const full = r.number * r.load / 100, lo = nmin * (r.loadMin ?? r.load) / 100;
    if (!(lo > 1e-9 && lo < full - 1e-9)) continue;
    const a = project.activities.find(x => x.id === r.act), n = a && a.req ? a.req[r.code] : 0;
    if (!(n > 1)) continue;
    const floor = Math.max(1, Math.ceil(n * lo / full - 1e-9));
    if (floor < n) (out[r.act] = out[r.act] || {})[r.code] = floor;
  }
  cache.set(project, out);
  return out;
}
/** the airl option for this project: { mode, min } or null (toggle off, or nothing to apply) */
export function varLoadOption(project) {
  const mode = varLoadMode(project);
  if (mode === 'off') return null;
  const min = varLoadRanges(project);
  return Object.keys(min).length ? { mode, min } : null;
}
