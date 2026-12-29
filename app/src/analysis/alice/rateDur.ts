// ALICE durations from production rates on any schedule (G5, docs/roadmap/alice-parity.md; TCM paper: duration = work / (rate x crews x
// equipment)). rates = { resourceId: quantity one unit of that crew does per working day }. A task with a quantity (a.volume, or the cost
// entries' project.ext.F32.volumes) whose crew-like resource has a rate gets dur = ceil(quantity / (rate x units)), at least 1; when several
// rated crews work on it, the one it needs most leads. Kept as they are: tasks marked a.durFixed (ALICE's "fixed" duration), done or started
// tasks, LOE, tasks without a quantity or a rated crew. Rates stay on project.ext.ALICE_RATES. The duration rounds up to
// an interval of 1, 5 or 10 working days (argument, else project.ext.ALICE_ROUND, else 1 = today). Equipment as a factor is not modelled (ASSUMED:
// the crew rate already holds its equipment).
import { activityVolume } from '../../workspace/logic/ctx.js';
import { crewLike } from '../../workspace/logic/generate.js';
import { roundInterval, roundUpDays } from './roundUp.ts';
import { wasmAliceRatedurBatch } from '../../engine/analysisWasmBridge.ts';

export interface RateDurationResource {
  id: string;
  kind?: string;
  type?: string;
  [k: string]: unknown;
}

export interface RateDurationActivity {
  id: string;
  dur: number;
  durFixed?: boolean;
  kind?: string;
  status?: string;
  req?: Record<string, number>;
  volume?: number;
  [k: string]: unknown;
}

export interface RateDurationProject {
  resources: RateDurationResource[];
  activities: RateDurationActivity[];
  ext?: Record<string, unknown>;
  [k: string]: unknown;
}

export interface RateDurationChange {
  id: string;
  from: number;
  to: number;
}

export interface RateDurationsResult {
  project: RateDurationProject;
  changed: RateDurationChange[];
}

/** -> { project (copy), changed: [{ id, from, to }] }. interval is 1, 5 or 10 working days. */
export function rateDurations(
  project: RateDurationProject,
  rates: Record<string, number | string> | null | undefined,
  interval?: number | string | null,
): RateDurationsResult {
  const step = roundInterval(interval != null ? interval : project.ext && project.ext.ALICE_ROUND);
  const good: Record<string, number> = Object.fromEntries(
    Object.entries(rates || {}).filter(([, v]) => Number.isFinite(+v) && +v > 0).map(([k, v]) => [k, +v]),
  );
  const res = new Map(project.resources.map((r) => [r.id, r])), ctx = { project }, changed: RateDurationChange[] = [];
  const acts = project.activities;
  const rList = project.resources;
  if (acts.length > 0 && rList.length > 0) {
    const rIdx = new Map<string, number>();
    const resRate = new Float64Array(rList.length);
    const resIsCrew = new Uint8Array(rList.length);
    for (let i = 0; i < rList.length; i++) {
      rIdx.set(rList[i].id, i);
      resRate[i] = good[rList[i].id] || 0;
      resIsCrew[i] = crewLike(rList[i]) ? 1 : 0;
    }
    const actElig = new Uint8Array(acts.length);
    const actDur = new Float64Array(acts.length);
    const actQty = new Float64Array(acts.length);
    const reqOff = new Uint32Array(acts.length + 1);
    const rr: number[] = [];
    const rq: number[] = [];
    for (let i = 0; i < acts.length; i++) {
      const a = acts[i];
      const elig = !a.durFixed && a.dur > 0 && a.kind !== 'LOE' && (!a.status || a.status === 'NotStart');
      actElig[i] = elig ? 1 : 0;
      actDur[i] = a.dur || 0;
      if (elig && a.req) {
        let hasRatedCrew = false;
        for (const [id, q] of Object.entries(a.req)) {
          const ri = rIdx.get(id);
          if (ri !== undefined) {
            rr.push(ri); rq.push(q);
            if (q >= 1 && resRate[ri] > 0 && resIsCrew[ri]) hasRatedCrew = true;
          }
        }
        actQty[i] = hasRatedCrew ? ((activityVolume(ctx, a) as number) || 0) : 0;
      }
      reqOff[i + 1] = rr.length;
    }
    const w = wasmAliceRatedurBatch(actElig, actDur, actQty, reqOff, Uint32Array.from(rr), Float64Array.from(rq), resRate, resIsCrew, step);
    if (w) {
      const activities = acts.map((a, i) => {
        if (w[i] === a.dur) return a;
        changed.push({ id: a.id, from: a.dur, to: w[i] });
        return { ...a, dur: w[i] };
      });
      const ext: Record<string, unknown> = { ...(project.ext || {}), ALICE_RATES: good };
      if (step === 1) delete ext.ALICE_ROUND; else ext.ALICE_ROUND = step;
      return { project: { ...project, activities, ext }, changed };
    }
  }
  const activities = project.activities.map((a) => {
    if (a.durFixed || !(a.dur > 0) || a.kind === 'LOE' || (a.status && a.status !== 'NotStart')) return a;
    const crew = Object.entries(a.req || {}).filter(([id, q]) => q >= 1 && good[id] && res.has(id) && crewLike(res.get(id))).sort((x, y) => y[1] - x[1])[0];
    const qty = crew ? (activityVolume(ctx, a) as number) : 0;
    if (!(qty > 0)) return a;
    const dur = roundUpDays(qty / (good[crew[0]] * crew[1]), step);
    if (dur === a.dur) return a;
    changed.push({ id: a.id, from: a.dur, to: dur });
    return { ...a, dur };
  });
  const ext: Record<string, unknown> = { ...(project.ext || {}), ALICE_RATES: good };
  if (step === 1) delete ext.ALICE_ROUND; else ext.ALICE_ROUND = step;
  return { project: { ...project, activities, ext }, changed };
}
