// Progress fill (SPG-10 / F48 task 6). Physical % is the default and is read as stored in the XER
// (TASK.phys_complete_pct), never rebuilt from dates. Duration % = (orig - remain) / orig, clamped 0-100.

import { wasmGanttActivityBacBatch } from '../../engine/analysisWasmBridge.ts';

export interface ProgressActivityP6 {
  status?: string;
  target?: number;
  remain?: number;
  phys?: number | null;
  pctType?: string;
}

export interface ProgressStep {
  weight?: number | string;
  pct?: number | string;
}

export interface ProgressActivityLike {
  dur?: number;
  status?: string;
  phys?: number | string | null;
  pctType?: string;
  cost?: number;
  p6?: ProgressActivityP6 | null;
  req?: Record<string, number>;
  reqRaw?: Record<string, number>;
  steps?: ProgressStep[];
}

export interface ProgressProjectLike {
  activities: ProgressActivityLike[];
  resources?: Array<{ id: string; rate?: number | string }>;
}

const clamp = (v: number): number => Math.max(0, Math.min(100, v));

/** a.phys (kept on the activity, P6BP-140) wins; else a.p6.phys from a file that still carries the bag. Milestones show 0 or 100. */
export function progressPct(a: ProgressActivityLike, field: 'phys' | 'dur' | 'eva' | string = 'phys', { bac }: { bac?: number } = {}): number | null {
  const p6 = a.p6 || {};
  const done = a.status === 'Complete' || p6.status === 'TK_Complete';
  if (a.dur === 0) return done ? 100 : 0;
  if (field === 'dur') {
    if (!((p6.target ?? 0) > 0)) return done ? 100 : null;
    return clamp(Math.round((((p6.target!) - (p6.remain ?? p6.target!)) / p6.target!) * 100));
  }
  const own = a.phys != null && a.phys !== '' && Number.isFinite(+a.phys) ? clamp(+a.phys) : null;
  const phys = own != null ? own : (p6.phys == null ? (done ? 100 : null) : clamp(p6.phys));
  if (field === 'eva') return (bac ?? 0) > 0 ? phys : null; // BCWP / BAC of an activity is its physical %
  return phys;
}

/** FEAT-05: the units of an assignment for cost and export: the P6 fraction kept on a.reqRaw while the whole engine demand still rounds to it
 * (an edit of a.req since the import wins), else a.req. */
export const unitsOf = (a: ProgressActivityLike, k: string): number => {
  const u = +((a.req || {})[k]) || 0, r = a.reqRaw && a.reqRaw[k];
  return r != null && r > 0 && Math.max(1, Math.round(r)) === u ? r : u;
};
/** FEAT-06: physical % from the weighted steps (P6 TASKPROC) -> 0-100 or null without steps / weights. */
export function stepsPct(a: ProgressActivityLike | null | undefined): number | null {
  const st = (a && a.steps) || [], w = st.reduce((t, s) => t + (+(s.weight ?? 0) > 0 ? +(s.weight ?? 0) : 0), 0);
  return w > 0 ? Math.round(st.reduce((t, s) => t + (+(s.weight ?? 0) > 0 ? +(s.weight ?? 0) : 0) * clamp(+(s.pct ?? 0) || 0), 0) / w) : null;
}

/** EVA % needs cost (F42): with zero BAC the option is disabled. */
export const activityBac = (a: ProgressActivityLike, rates: Record<string, number> = {}): number =>
  (a.cost ?? 0) > 0 ? a.cost! : Object.keys(a.req || {}).reduce((t, k) => t + unitsOf(a, k) * (rates[k] || 0) * (a.dur || 0), 0);
export const evaAvailable = (project: ProgressProjectLike): boolean => {
  const rates = Object.fromEntries((project.resources || []).map(r => [r.id, +(r.rate ?? 0) || 0]));
  const acts = project.activities;
  if (acts.length >= 8) {
    const actCost = new Float64Array(acts.length);
    const actDur = new Float64Array(acts.length);
    const reqOff = new Uint32Array(acts.length + 1);
    const ru: number[] = [], rr: number[] = [], rt: number[] = [];
    for (let i = 0; i < acts.length; i++) {
      const a = acts[i];
      actCost[i] = a.cost ?? 0;
      actDur[i] = a.dur ?? 0;
      if (!(actCost[i] > 0) && a.req) {
        for (const k of Object.keys(a.req)) {
          ru.push(+(a.req[k]) || 0);
          const raw = a.reqRaw && a.reqRaw[k];
          rr.push(raw != null ? raw : NaN);
          rt.push(rates[k] || 0);
        }
      }
      reqOff[i + 1] = ru.length;
    }
    const bacs = wasmGanttActivityBacBatch(actCost, actDur, reqOff, Float64Array.from(ru), Float64Array.from(rr), Float64Array.from(rt));
    if (bacs) {
      for (let i = 0; i < bacs.length; i++) if (bacs[i] > 0) return true;
      return false;
    }
  }
  return project.activities.some(a => activityBac(a, rates) > 0);
};

/** Tooltip badge when the activity's P6 % type is not Physical (the client's P6 bar follows its own type). */
export function pctTypeNote(a: ProgressActivityLike): string {
  const t = a.pctType || (a.p6 || {}).pctType;
  if (!t || t === 'CP_Phys') return '';
  const labels: Record<string, string> = { CP_Drtn: 'Duration', CP_Units: 'Units' };
  return 'P6 type: ' + (labels[t] || t);
}
