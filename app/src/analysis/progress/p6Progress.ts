import { solveLiveDates } from '../baselines/baselineSync.ts';
import { effectivePct, normalizeStatus } from './progressModel.ts';
import {
  wasmP6PreviewUpdateProgress,
  wasmP6ProgressLinePoints,
  wasmP6RecalcAsgCosts,
  wasmP6SpotlightActivities,
} from '../../engine/analysisWasmBridge.ts';

const num = (v: unknown): number => (Number.isFinite(+(v as number)) ? +(v as number) : 0);

export interface ProgressChangeRow {
  id: string;
  name: string;
  oldStatus: string;
  newStatus: string;
  actualStart: number;
  actualFinish: number | null;
  oldRem: number;
  newRem: number;
  newPct: number;
}

export interface PreviewUpdateProgressOptions {
  newDataDate?: number;
  scopeIds?: string[] | null;
  honourExpectedFinish?: boolean;
}

export interface ActualsUpdatedRow {
  actId: string;
  index: number;
  rsrc: string;
  actualUnits: number;
  actualCost: number;
  remainingUnits: number;
}

export interface ActualsSkippedRow {
  actId: string;
  index: number;
  rsrc: string;
  reason: string;
}

export interface ProgressLinePoint {
  id: string;
  rowIndex: number;
  xDay: number;
  aheadBehindDays: number;
}

export function previewUpdateProgress(project: any, { newDataDate, scopeIds = null, honourExpectedFinish = true }: PreviewUpdateProgressOptions = {}): { targetDd: number; changes: ProgressChangeRow[] } {
  const targetDd = num(newDataDate ?? ((project.dataDate | 0) + 5));
  const scope = Array.isArray(scopeIds) && scopeIds.length ? new Set(scopeIds) : null;
  const live = solveLiveDates(project);
  const acts = project.activities || [];
  if (acts.length > 0) {
    const n = acts.length;
    const inScope = new Uint8Array(n);
    const durArr = new Float64Array(n);
    const esArr = new Float64Array(n);
    const efArr = new Float64Array(n);
    const stArr = new Uint8Array(n);
    const expArr = new Float64Array(n);
    const exStartArr = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = acts[i];
      inScope[i] = !scope || scope.has(a.id) ? 1 : 0;
      const d = Math.max(0, num(a.dur));
      const es = a.id in live.starts ? live.starts[a.id] : num(a.es ?? a.start);
      const ef = a.id in live.finishes ? live.finishes[a.id] : num(a.ef ?? a.finish ?? (es + d));
      durArr[i] = d;
      esArr[i] = es;
      efArr[i] = ef;
      const cs = normalizeStatus(a);
      stArr[i] = cs === 'Complete' ? 2 : cs === 'Active' ? 1 : 0;
      expArr[i] = Number.isFinite(+a.expectedFinishDay) ? num(a.expectedFinishDay) : NaN;
      const exS = a.actStart ?? a.actualStart;
      exStartArr[i] = exS != null ? num(exS) : NaN;
    }
    const w = wasmP6PreviewUpdateProgress(inScope, durArr, esArr, efArr, stArr, expArr, exStartArr, targetDd, honourExpectedFinish);
    if (w) {
      const changes: ProgressChangeRow[] = [];
      for (let k = 0; k < w.length; k += 6) {
        const idx = w[k];
        const a = acts[idx];
        const dur = durArr[idx];
        changes.push({
          id: a.id,
          name: a.name || a.id,
          oldStatus: a.status || 'NotStart',
          newStatus: w[k + 1] === 2 ? 'Complete' : 'Active',
          actualStart: w[k + 2],
          actualFinish: Number.isNaN(w[k + 3]) ? null : w[k + 3],
          oldRem: Number.isFinite(+(a.remain ?? a.remDur)) ? +(a.remain ?? a.remDur) : dur,
          newRem: w[k + 4],
          newPct: w[k + 5],
        });
      }
      return { targetDd, changes };
    }
  }
  const changes: ProgressChangeRow[] = [];
  for (const a of acts) {
    if (scope && !scope.has(a.id)) continue;
    const dur = Math.max(0, num(a.dur));
    const es = a.id in live.starts ? live.starts[a.id] : num(a.es ?? a.start);
    const ef = a.id in live.finishes ? live.finishes[a.id] : num(a.ef ?? a.finish ?? (es + dur));
    const curStatus = normalizeStatus(a);
    if (curStatus === 'Complete') continue;
    if (es >= targetDd && curStatus !== 'Active') continue;
    let nextStatus = 'Active';
    let nextRem = Math.max(0, ef - targetDd);
    let nextPct = dur > 0 ? Math.max(0, Math.min(100, Math.round(((dur - nextRem) / dur) * 100))) : 100;
    if (honourExpectedFinish && Number.isFinite(+a.expectedFinishDay)) {
      nextRem = Math.max(0, num(a.expectedFinishDay) - targetDd);
      nextPct = dur > 0 ? Math.max(0, Math.min(100, Math.round(((dur - nextRem) / dur) * 100))) : 100;
    }
    if (targetDd >= ef || nextRem === 0) {
      nextStatus = 'Complete';
      nextRem = 0;
      nextPct = 100;
    }
    const existingStart = a.actStart ?? a.actualStart ?? es;
    changes.push({
      id: a.id,
      name: a.name || a.id,
      oldStatus: a.status || 'NotStart',
      newStatus: nextStatus,
      actualStart: existingStart,
      actualFinish: nextStatus === 'Complete' ? Math.min(targetDd, ef) : null,
      oldRem: Number.isFinite(+(a.remain ?? a.remDur)) ? +(a.remain ?? a.remDur) : dur,
      newRem: nextRem,
      newPct: nextPct,
    });
  }
  return { targetDd, changes };
}

export function applyUpdateProgress(project: any, opts: PreviewUpdateProgressOptions = {}): { project: any; preview: { targetDd: number; changes: ProgressChangeRow[] } } {
  const preview = previewUpdateProgress(project, opts);
  const byId = new Map(preview.changes.map((c) => [c.id, c]));
  const activities = (project.activities || []).map((a: any) => {
    const c = byId.get(a.id);
    if (!c) return a;
    const next: any = {
      ...a,
      status: c.newStatus,
      done: c.newStatus === 'Complete',
      actStart: c.actualStart,
      actualStart: c.actualStart,
      remain: c.newRem,
      remDur: c.newRem,
      pct: c.newPct,
      pctComplete: c.newPct,
      percentComplete: c.newPct,
      phys: c.newPct,
      p6: { ...(a.p6 || {}), phys: c.newPct, remain: c.newRem },
    };
    if (c.actualFinish != null) {
      next.actFinish = c.actualFinish;
      next.actualFinish = c.actualFinish;
    } else {
      delete next.actFinish;
      delete next.actualFinish;
    }
    return next;
  });
  return { project: { ...project, dataDate: preview.targetDd, activities }, preview };
}

export function previewApplyActuals(project: any, { newDataDate }: { newDataDate?: number } = {}): { dataDate: number; updated: ActualsUpdatedRow[]; skipped: ActualsSkippedRow[] } {
  const dd = num(newDataDate ?? project.dataDate);
  const updated: ActualsUpdatedRow[] = [];
  const skipped: ActualsSkippedRow[] = [];
  const rsrcRates = new Map<string, number>((project.resources || []).map((r: any) => [r.id, num(r.rate || r.costPerUnit || 100)]));
  for (const a of project.activities || []) {
    const pct = effectivePct(a);
    const asgs: any[] = Array.isArray(a.asg) ? a.asg : [];
    asgs.forEach((g, idx) => {
      const auto = g.autoComputeActuals !== undefined ? !!g.autoComputeActuals : a.autoComputeActuals !== false;
      const budgeted = num(g.budgeted || (num(g.unitsPerDay || 1) * num(a.dur || 1)));
      const rate = g.rateSource === 'override' && num(g.overrideRate) > 0 ? num(g.overrideRate) : (rsrcRates.get(g.rsrc) || 100);
      const ot = num(g.overtimeFactor) > 0 ? num(g.overtimeFactor) : 1;
      if (!auto) {
        skipped.push({ actId: a.id, index: idx, rsrc: g.rsrc || g.role || 'Unassigned', reason: 'Auto Compute Actuals = Off' });
        return;
      }
      const actualUnits = +(budgeted * (pct / 100)).toFixed(2);
      const actualCost = Math.round(actualUnits * rate * ot);
      updated.push({ actId: a.id, index: idx, rsrc: g.rsrc || g.role || 'Unassigned', actualUnits, actualCost, remainingUnits: +(budgeted - actualUnits).toFixed(2) });
    });
  }
  return { dataDate: dd, updated, skipped };
}

export function applyActuals(project: any, opts: { newDataDate?: number } = {}): { project: any; preview: { dataDate: number; updated: ActualsUpdatedRow[]; skipped: ActualsSkippedRow[] } } {
  const preview = previewApplyActuals(project, opts);
  const byKey = new Map(preview.updated.map((u) => [`${u.actId}:${u.index}`, u]));
  const activities = (project.activities || []).map((a: any) => {
    if (!Array.isArray(a.asg) || !a.asg.length) return a;
    let actCostSum = 0;
    const asg = a.asg.map((g: any, idx: number) => {
      const hit = byKey.get(`${a.id}:${idx}`);
      if (!hit) { actCostSum += num(g.actualCost); return g; }
      actCostSum += hit.actualCost;
      return { ...g, actual: hit.actualUnits, remaining: hit.remainingUnits, actualCost: hit.actualCost };
    });
    return { ...a, asg, actualCost: actCostSum, actCost: actCostSum };
  });
  return { project: { ...project, activities }, preview };
}

export function recalculateAssignmentCosts(project: any, { activeOnly = false, syncOvertime = true }: { activeOnly?: boolean; syncOvertime?: boolean } = {}): { project: any; count: number } {
  const rsrcRates = new Map<string, number>((project.resources || []).map((r: any) => [r.id, num(r.rate || r.costPerUnit || 100)]));
  const roleRates = new Map<string, number>((project.roles || []).map((r: any) => [String(r.id), num(r.rate || 95)]));
  const acts = project.activities || [];
  const budList: number[] = [];
  const actList: number[] = [];
  const remList: number[] = [];
  const rateList: number[] = [];
  for (const a of acts) {
    if (activeOnly && a.status === 'Complete') continue;
    if (!Array.isArray(a.asg) || !a.asg.length) continue;
    for (const g of a.asg) {
      const rate = g.rateSource === 'override' && num(g.overrideRate) > 0
        ? num(g.overrideRate)
        : g.rateSource === 'role'
          ? (roleRates.get(String(g.role || '')) || 95)
          : (rsrcRates.get(g.rsrc) || 100);
      const ot = syncOvertime && num(g.overtimeFactor) > 0 ? num(g.overtimeFactor) : 1;
      const bud = num(g.budgeted || (num(g.unitsPerDay || 1) * num(a.dur || 1)));
      const act = num(g.actual);
      const rem = Number.isFinite(+g.remaining) ? +g.remaining : Math.max(0, bud - act);
      budList.push(bud); actList.push(act); remList.push(rem); rateList.push(rate * ot);
    }
  }
  const count = budList.length;
  const w = count > 0 ? wasmP6RecalcAsgCosts(Float64Array.from(budList), Float64Array.from(actList), Float64Array.from(remList), Float64Array.from(rateList)) : null;
  let cursor = 0;
  const activities = acts.map((a: any) => {
    if (activeOnly && a.status === 'Complete') return a;
    if (!Array.isArray(a.asg) || !a.asg.length) return a;
    const asg = a.asg.map((g: any) => {
      const k = cursor++;
      if (w) {
        return { ...g, budgetedCost: w[k * 3], actualCost: w[k * 3 + 1], remainingCost: w[k * 3 + 2] };
      }
      const effRate = rateList[k];
      return {
        ...g,
        budgetedCost: Math.round(budList[k] * effRate),
        actualCost: Math.round(actList[k] * effRate),
        remainingCost: Math.round(remList[k] * effRate),
      };
    });
    return { ...a, asg };
  });
  return { project: { ...project, activities }, count };
}

export function spotlightActivities(project: any, cpm: any, { startDay, endDay }: { startDay?: number; endDay?: number } = {}): { startDay: number; endDay: number; ids: string[] } {
  const s0 = num(startDay ?? project.dataDate);
  const s1 = num(endDay ?? (s0 + 5));
  const acts = project.activities || [];
  if (acts.length > 0) {
    const esArr = new Float64Array(acts.length);
    const efArr = new Float64Array(acts.length);
    for (let i = 0; i < acts.length; i++) {
      const a = acts[i];
      const es = num((cpm && cpm.ES && cpm.ES[a.id]) ?? a.es ?? a.start);
      esArr[i] = es;
      efArr[i] = num((cpm && cpm.EF && cpm.EF[a.id]) ?? a.ef ?? a.finish ?? (es + num(a.dur)));
    }
    const w = wasmP6SpotlightActivities(esArr, efArr, s0, s1);
    if (w) return { startDay: s0, endDay: s1, ids: Array.from(w, (idx) => acts[idx].id) };
  }
  const ids: string[] = [];
  for (const a of acts) {
    const es = num((cpm && cpm.ES && cpm.ES[a.id]) ?? a.es ?? a.start);
    const ef = num((cpm && cpm.EF && cpm.EF[a.id]) ?? a.ef ?? a.finish ?? (es + num(a.dur)));
    if (ef >= s0 && es <= s1) ids.push(a.id);
  }
  return { startDay: s0, endDay: s1, ids };
}

export function progressLinePoints(activities: any[] | null | undefined, cpm: any, dataDateDay: number): ProgressLinePoint[] {
  const dd = num(dataDateDay);
  const acts = activities || [];
  if (acts.length > 0) {
    const esArr = new Float64Array(acts.length);
    const efArr = new Float64Array(acts.length);
    const compArr = new Uint8Array(acts.length);
    const pctArr = new Float64Array(acts.length);
    for (let i = 0; i < acts.length; i++) {
      const a = acts[i];
      const es = num((cpm && cpm.ES && cpm.ES[a.id]) ?? a.es ?? a.start);
      esArr[i] = es;
      efArr[i] = num((cpm && cpm.EF && cpm.EF[a.id]) ?? a.ef ?? a.finish ?? (es + num(a.dur)));
      compArr[i] = a.status === 'Complete' || a.done ? 1 : 0;
      pctArr[i] = num(a.pctComplete);
    }
    const w = wasmP6ProgressLinePoints(esArr, efArr, compArr, pctArr, dd);
    if (w) {
      return acts.map((a, rowIndex) => ({
        id: a.id,
        rowIndex,
        xDay: w[rowIndex * 2],
        aheadBehindDays: w[rowIndex * 2 + 1],
      }));
    }
  }
  return acts.map((a, rowIndex) => {
    const es = num((cpm && cpm.ES && cpm.ES[a.id]) ?? a.es ?? a.start);
    const ef = num((cpm && cpm.EF && cpm.EF[a.id]) ?? a.ef ?? a.finish ?? (es + num(a.dur)));
    const span = Math.max(1, ef - es);
    const pct = a.status === 'Complete' || a.done ? 100 : num(a.pctComplete);
    const progressDay = es + span * (pct / 100);
    const aheadBehindDays = +(progressDay - dd).toFixed(1);
    const xDay = a.status === 'Complete' ? dd : (es > dd && pct === 0 ? dd : progressDay);
    return { id: a.id, rowIndex, xDay, aheadBehindDays };
  });
}
