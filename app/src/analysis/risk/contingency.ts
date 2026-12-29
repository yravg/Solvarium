import { inverse, pct } from './sample.ts';
import { wdAt } from './sensitivity.ts';
import { wasmScheduleContingency } from '../../engine/analysisWasmBridge.ts';

export const CONTINGENCY_PLEVELS = [50, 75, 80, 85, 90] as const;
export type ContingencyPLevel = (typeof CONTINGENCY_PLEVELS)[number];
export type ContingencyApplyMode = 'buffer' | 'percentile';
export type DriverTornadoMode = 'correlation' | 'swing';

export interface ScheduleContingencySummary {
  pLevel: number;
  detDay: number;
  targetDay: number;
  detWd: number;
  targetWd: number;
  bufferWd: number;
  signedBufferWd: number;
  postTargetDay: number | null;
  postTargetWd: number | null;
  postBufferWd: number | null;
  mitigationSavedWd: number | null;
}

export interface DriverTornadoEntry {
  id: string;
  name: string;
  ci: number;
  sd: number;
  r: number;
  swingWd: number;
}

export interface ActivityCriticalityRow {
  id: string;
  name: string;
  ci: number;
  tf: number;
}

export interface ContingencyApplyResult {
  project: Record<string, any>;
  label: string;
  changed: number;
  bufferId: string | null;
  bufferWd: number;
}

export const CONTINGENCY_ACT_ID = 'CONT-BUF';

function sortedFinish0(res: Record<string, any>): number[] {
  return Array.from((res.finish && res.finish[0]) || [] as number[], (x) => Number(x)).sort((a, b) => a - b);
}

export function scheduleContingency(
  res: Record<string, any> | null | undefined,
  pLevel = 80,
  resPost: Record<string, any> | null | undefined = null,
): ScheduleContingencySummary | null {
  if (!res || !res.finish || !res.finish[0] || !res.finish[0].length || !res.det || !res.tracked || !res.tracked.length) {
    return null;
  }
  const detDay = res.det.EF[res.tracked[0]];
  if (!Number.isFinite(detDay)) return null;
  const postFin = resPost && resPost.finish && resPost.finish[0] && resPost.finish[0].length ? resPost.finish[0] : null;
  const postWdIdx = postFin && resPost && resPost.wdIdx ? resPost.wdIdx : null;
  if (res.wdIdx) {
    const wasmRes = wasmScheduleContingency(res.finish[0], res.wdIdx, detDay, pLevel, postFin, postWdIdx);
    if (wasmRes) return wasmRes;
  }
  const s = sortedFinish0(res);
  const q = Math.min(0.99, Math.max(0.01, pLevel / 100));
  const targetDay = pct(s, q);
  if (!Number.isFinite(targetDay)) return null;
  const detWd = wdAt(res, detDay);
  const targetWd = wdAt(res, targetDay);
  const signedBufferWd = targetWd - detWd;
  const bufferWd = Math.max(0, signedBufferWd);

  let postTargetDay: number | null = null;
  let postTargetWd: number | null = null;
  let postBufferWd: number | null = null;
  let mitigationSavedWd: number | null = null;
  if (resPost && resPost.finish && resPost.finish[0] && resPost.finish[0].length) {
    const sp = sortedFinish0(resPost);
    const pDay = pct(sp, q);
    if (Number.isFinite(pDay)) {
      const pWd = wdAt(resPost, pDay);
      postTargetDay = pDay;
      postTargetWd = pWd;
      postBufferWd = Math.max(0, pWd - detWd);
      mitigationSavedWd = targetWd - pWd;
    }
  }
  return {
    pLevel,
    detDay,
    targetDay,
    detWd,
    targetWd,
    bufferWd,
    signedBufferWd,
    postTargetDay,
    postTargetWd,
    postBufferWd,
    mitigationSavedWd,
  };
}

export function driverTornado(
  res: Record<string, any> | null | undefined,
  mode: DriverTornadoMode,
  top = 10,
  inputs: Record<string, Record<string, any>> | null | undefined = null,
): DriverTornadoEntry[] {
  if (!res || !Array.isArray(res.durStats)) return [];
  const projSd = Number.isFinite(res.projSdWd) ? res.projSdWd : 0;
  const rows: DriverTornadoEntry[] = (res.durStats as Array<Record<string, any>>).map((d) => {
    const ci = (res.crit && res.crit[d.id]) || 0;
    const sd = Number.isFinite(d.sd) ? d.sd : 0;
    const r = Number.isFinite(d.timeCorr) ? Math.max(-1, Math.min(1, d.timeCorr)) : 0;
    let swingWd = Number.isFinite(d.swingWd) ? d.swingWd : 0;
    if (!swingWd && r !== 0) {
      const sp = inputs && inputs[d.id];
      const span = sp && Number.isFinite(+sp.p) && Number.isFinite(+sp.o) ? Math.max(0, +sp.p - +sp.o) : 0;
      swingWd = sd > 1e-9 && span > 0 ? (r * projSd / sd) * span : r * projSd * 2.5631;
    }
    return {
      id: d.id,
      name: (res.names && res.names[d.id]) || d.id,
      ci,
      sd,
      r,
      swingWd,
    };
  });
  const metric = (x: DriverTornadoEntry): number => (mode === 'swing' ? Math.abs(x.swingWd) : Math.abs(x.r));
  return rows
    .filter((x) => metric(x) > 1e-6 || x.ci > 0)
    .sort((a, b) => metric(b) - metric(a) || b.ci - a.ci || a.id.localeCompare(b.id))
    .slice(0, top);
}

export function activityCriticalityRows(
  res: Record<string, any> | null | undefined,
  top = 20,
): ActivityCriticalityRow[] {
  if (!res || !res.crit) return [];
  return Object.entries(res.crit as Record<string, number>)
    .map(([id, ci]) => ({
      id,
      name: (res.names && res.names[id]) || id,
      ci: Number.isFinite(ci) ? ci : 0,
      tf: res.det && res.det.TF && Number.isFinite(res.det.TF[id]) ? res.det.TF[id] : 0,
    }))
    .sort((a, b) => b.ci - a.ci || a.tf - b.tf || a.id.localeCompare(b.id))
    .slice(0, top);
}

export function applyContingencyBuffer(
  project: Record<string, any>,
  opts: {
    bufferWd: number;
    pLevel: number;
    mode: ContingencyApplyMode;
    inputs?: Record<string, Record<string, any>>;
  },
): ContingencyApplyResult {
  const { pLevel, mode } = opts;
  const acts = (project.activities || []) as Array<Record<string, any>>;

  if (mode === 'percentile') {
    const inputs = opts.inputs || {};
    const q = Math.min(0.999, Math.max(0.001, pLevel / 100));
    let changed = 0;
    const nextActs = acts.map((a) => {
      const sp = inputs[a.id];
      if (!sp || a.status === 'Complete' || a.kind === 'LOE') return a;
      const v = Math.max(0, Math.round(inverse(sp, q)));
      const key = a.status === 'Active' ? 'remain' : 'dur';
      const cur = key === 'remain' ? (a.remain ?? a.dur) : a.dur;
      if (v === cur) return a;
      changed++;
      return { ...a, [key]: v };
    });
    return {
      project: { ...project, activities: nextActs },
      label: `Apply P${pLevel} durations (${changed} activities)`,
      changed,
      bufferId: null,
      bufferWd: Math.max(0, Math.round(opts.bufferWd)),
    };
  }

  const bufWd = Math.max(0, Math.round(opts.bufferWd));
  if (bufWd <= 0) {
    return { project, label: `Schedule Contingency (P${pLevel})`, changed: 0, bufferId: null, bufferWd: 0 };
  }

  const existingIdx = acts.findIndex((a) => a.id === CONTINGENCY_ACT_ID);
  const name = `Schedule Contingency (P${pLevel})`;
  const nextHorizon = Math.max(project.horizon || 365, (project.horizon || 365) + bufWd + 30);

  if (existingIdx >= 0) {
    const prev = acts[existingIdx];
    if (prev.dur === bufWd && prev.name === name) {
      return { project, label: name, changed: 0, bufferId: CONTINGENCY_ACT_ID, bufferWd: bufWd };
    }
    const nextActs = acts.map((a, i) => (i === existingIdx ? { ...a, name, dur: bufWd } : a));
    return {
      project: { ...project, activities: nextActs, horizon: nextHorizon },
      label: `Update ${name} (+${bufWd} wd)`,
      changed: 1,
      bufferId: CONTINGENCY_ACT_ID,
      bufferWd: bufWd,
    };
  }

  const hasSucc = new Set<string>();
  for (const a of acts) {
    if (a.id === CONTINGENCY_ACT_ID) continue;
    for (const pr of a.preds || []) hasSucc.add(pr.id);
  }
  const sinks = acts
    .filter((a) => a.id !== CONTINGENCY_ACT_ID && a.status !== 'Complete' && a.kind !== 'LOE' && !hasSucc.has(a.id))
    .map((a) => ({ id: a.id, type: 'FS', lag: 0 }));
  const preds = sinks.length
    ? sinks
    : acts.length
      ? [{ id: acts[acts.length - 1].id, type: 'FS', lag: 0 }]
      : [];
  const cal = (acts[0] && acts[0].cal) || project.defaultCal || 'wd5';
  const bufAct = {
    id: CONTINGENCY_ACT_ID,
    name,
    dur: bufWd,
    status: 'Not Started',
    kind: 'buffer',
    wbs: 'Contingency',
    cal,
    preds,
    req: {},
  };
  return {
    project: { ...project, activities: [...acts, bufAct], horizon: nextHorizon },
    label: `Apply ${name} (+${bufWd} wd)`,
    changed: 1,
    bufferId: CONTINGENCY_ACT_ID,
    bufferWd: bufWd,
  };
}

export function applyMitigationToRegister(
  register: Array<Record<string, any>>,
): { register: Array<Record<string, any>>; affected: number } {
  let affected = 0;
  const next = register.map((r) => {
    if (r.status !== 'accepted' || r.enabled === false) return r;
    const nextProb = r.postProb != null ? +r.postProb : +r.prob;
    const nextO = r.postO != null ? +r.postO : r.o;
    const nextMl = r.postMl != null ? +r.postMl : r.ml;
    const nextP = r.postP != null ? +r.postP : r.p;
    if (nextProb === +r.prob && nextO === r.o && nextMl === r.ml && nextP === r.p) return r;
    affected++;
    return { ...r, prob: nextProb, o: nextO, ml: nextMl, p: nextP };
  });
  return { register: next, affected };
}
