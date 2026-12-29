// TIA-006: a recovery plan on the impacted schedule. Takes the update and the delay events (as tiaRun does), inserts the fragnets (insertFragnets),
// then shortens open, driving (zero-float) work, longest first, one cut at a time, re-solving after each, until the impacted finish is back on the
// unimpacted one or nothing is left to cut. Edits come back in the agent's edit shape; nothing is applied. The delay events themselves are never cut.
import { insertFragnets } from './tia.js';
import { prep, finishActivity, finishIso, wdDiff } from './rev.ts';
import * as E from '../../engine/engine.js';
import { optimiseScenario } from '../../workspace/logic/optRun.js';
import { offPage, BIG } from '../../workspace/logic/offPage.js';
import { wasmForensicsRecoveryCritRank, wasmForensicsRecoveryOptGains } from '../../engine/analysisWasmBridge.ts';

/** TIA-006 · recovery by the optimiser: the fragnets go into a copy of the update, the copy is levelled by the LST rule (before) and then
 *  searched by the optimiser (the engine of the F80 window); the list is the existing work that finishes earlier in the optimised plan.
 *  Finishes are working days of the levelled plans, the delay is against the levelled unimpacted plan. Nothing is applied. A schedule with
 *  no resource limit has nothing to re-sequence: { ok: false, reason: 'no-resources' }.
 *  -> { ok, unimpactedWd, beforeWd, afterWd, delayWd, recoveredWd, residualWd, rows: [{ id, name, before, after, days }], more, order, caveats } */
export function recoveryByOptimiser(r0: any = undefined, events: any = undefined, { maxEvals = 300, seed = 12, budgetMs, max = 8 }: any = {}) {
  const base = prep(r0), imp = insertFragnets(base, events).project;
  if (!(imp.resources || []).length || !imp.activities.some((a: any = undefined) => Object.keys(a.req || {}).length)) return { ok: false, reason: 'no-resources' };
  const lev = (p: any = undefined): any => E.airl(p, E.makeOrder(p, 'LST')) as any;
  const plan0: any = lev(base.project), before: any = lev(imp), x: any = optimiseScenario(imp, { maxEvals, seed, budgetMs, run: 'tia-recovery' });
  if (!plan0.ok || !before.ok || !x.res.ok) return { ok: false, reason: 'not-levelled' };
  const acts = imp.activities;
  const wGains = wasmForensicsRecoveryOptGains(
    new Uint8Array(acts.map((a: any) => (a.tia ? 1 : 0))),
    new Float64Array(acts.map((a: any) => +a.dur || 0)),
    new Float64Array(acts.map((a: any) => before.F[a.id])),
    new Float64Array(acts.map((a: any) => x.res.F[a.id])),
    max,
  );
  if (wGains) {
    const total = wGains[0];
    const rows = [];
    for (let k = 1; k + 3 < wGains.length; k += 4) {
      const a = acts[wGains[k]];
      rows.push({ id: a.id, name: a.name, before: wGains[k + 1], after: wGains[k + 2], days: wGains[k + 3] });
    }
    return { ok: true, unimpactedWd: plan0.makespanWd, beforeWd: before.makespanWd, afterWd: x.res.makespanWd, delayWd: before.makespanWd - plan0.makespanWd, recoveredWd: before.makespanWd - x.res.makespanWd,
      residualWd: Math.max(0, x.res.makespanWd - plan0.makespanWd), rows, more: Math.max(0, total - max), order: x.order, caveats: x.caveats };
  }
  const all = acts.filter((a: any = undefined) => !a.tia && a.dur > 0 && x.res.F[a.id] < before.F[a.id])
    .map((a: any = undefined) => ({ id: a.id, name: a.name, before: before.F[a.id], after: x.res.F[a.id], days: before.F[a.id] - x.res.F[a.id] })).sort((p: any, q: any) => q.days - p.days || p.after - q.after);
  return { ok: true, unimpactedWd: plan0.makespanWd, beforeWd: before.makespanWd, afterWd: x.res.makespanWd, delayWd: before.makespanWd - plan0.makespanWd, recoveredWd: before.makespanWd - x.res.makespanWd,
    residualWd: Math.max(0, x.res.makespanWd - plan0.makespanWd), rows: all.slice(0, max), more: Math.max(0, all.length - max), order: x.order, caveats: x.caveats };
}

/** NFR-003: the same answer as a promise; the levellings and the search of an update of 2,000 activities or more run in a worker */
export const recoveryAsync = async (r0: any, events: any, o: any) => (r0.project.activities.length >= BIG ? offPage('recovery', [r0, events, o], () => recoveryByOptimiser(r0, events, o)) : recoveryByOptimiser(r0, events, o));

/** -> { delayWd, recoveredWd, residualWd, edits: [{ activityId, activityName, field: 'duration', before, after }], steps, ok } */
export function recoveryPlan(r0: any = undefined, events: any = undefined, { maxEdits = 12, minDur = 1 }: any = {}) {
  const base = prep(r0), fin = finishActivity(base), baseFin = finishIso(base, fin);
  let cur = prep(insertFragnets(base, events));
  const lateBy = (r: any = undefined): any => wdDiff(base, baseFin, finishIso(r, finishActivity(r)));
  const delayWd: any = lateBy(cur), edits: any[] = [];
  const open = (a: any = undefined) => a.status !== 'Complete' && a.status !== 'Active' && a.kind !== 'LOE' && a.kind !== 'WBS' && !a.tia && a.dur > minDur;
  const withDur = (r: any = undefined, id: any = undefined, dur: any = undefined) => prep({ ...r, cpm: undefined, byId: undefined, project: { ...r.project, activities: r.project.activities.map((a: any = undefined) => (a.id === id ? { ...a, dur } : a)) } });
  while (lateBy(cur) > 0 && edits.length < maxEdits) {
    const sorted = [...cur.project.activities].sort((x: any, y: any) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
    const wCrit = wasmForensicsRecoveryCritRank(
      new Uint8Array(sorted.map((a: any) => (open(a) ? 1 : 0))),
      new Float64Array(sorted.map((a: any) => (cur.cpm as any).TF[a.id])),
      new Float64Array(sorted.map((a: any) => a.dur)),
    );
    const crit = wCrit ? Array.from(wCrit, (i) => sorted[i]) : sorted.filter((a: any = undefined) => open(a) && (cur.cpm as any).TF[a.id] === 0).sort((x: any, y: any) => y.dur - x.dur || (x.id < y.id ? -1 : 1));
    let made = false;
    for (const a of crit) {
      const late = lateBy(cur);
      for (let cut = Math.min(a.dur - minDur, late); cut >= 1; cut--) {
        const next = withDur(cur, a.id, a.dur - cut);
        if (lateBy(next) < late) { edits.push({ activityId: a.id, activityName: a.name, field: 'duration', before: a.dur, after: a.dur - cut }); cur = next; made = true; break; }
      }
      if (made) break;
    }
    if (!made) break;
  }
  const residualWd = Math.max(0, lateBy(cur));
  return { delayWd, recoveredWd: Math.max(0, delayWd - residualWd), residualWd, edits, ok: residualWd === 0, steps: edits.length };
}
