// The Resource overloads indicator under the Gantt (Spider help "Resource overloads indicator"): red vertical bars where at least one resource is
// booked above its available quantity, the right-click "Resource overloads report" for the bar under the pointer, and the Resource peak workloads
// options (resources left out of the peak calculation). Pure; the numbers come from workspace/logic/loading.js `loadingModel`, the same model the
// F14 window and the KPI strip use, so every screen counts the same overloaded days. A resource left out is the F17 `peak: false` flag.
import { setResource } from '../../workspace/logic/resMaster.ts';
import { readResources } from '../../workspace/logic/resModel.js';
import { usageOf } from '../../workspace/logic/plan.js';
import { loadingModel } from '../../workspace/logic/loading.ts';
import { availabilityFn } from '../../workspace/logic/periods.ts';
import {
  wasmGanttOverloadDeficits,
  wasmGanttOverloadRects,
  wasmGanttOverloadSegments,
  wasmGanttOverloadWindowsAt,
} from '../../engine/analysisWasmBridge.ts';

/** The loading model of the plan on screen (the one the F14 window shows); null without usage. */
export function overModelOf(app: any = undefined, p: any = undefined): any {
  const u = usageOf(app, app.leveled ? 'leveled' : 'unleveled') || usageOf(app, 'unleveled');
  return u ? loadingModel({ project: p, resources: readResources(p), usage: u.usage, S: u.S, F: u.F, makespan: u.makespan, day0: u.day0, avail: availabilityFn(p, u.day0, u as any) } as any) : null;
}

/** [[from, to]] day runs (inclusive) where any counted resource is overloaded; overlapping and touching windows of different resources merge. */
export function stripSegments(model: any = undefined): any {
  const wins = model.windows || [];
  if (wins.length > 0) {
    const wf = new Int32Array(wins.length);
    const wt = new Int32Array(wins.length);
    for (let i = 0; i < wins.length; i++) { wf[i] = wins[i].from | 0; wt[i] = wins[i].to | 0; }
    const w = wasmGanttOverloadSegments(model.span | 0, wf, wt);
    if (w) {
      const out: any[] = [];
      for (let i = 0; i + 1 < w.length; i += 2) out.push([w[i], w[i + 1]]);
      return out;
    }
  }
  const flags = new Uint8Array(model.span + 2);
  for (const w of model.windows) for (let d = w.from; d <= w.to; d++) flags[d] = 1;
  const segs: any[] = []; let s = -1;
  for (let d = 0; d < flags.length; d++) { if (flags[d] && s < 0) s = d; if (!flags[d] && s >= 0) { segs.push([s, d - 1]); s = -1; } }
  return segs;
}

/** the bars as pixel boxes: x = from * ppd, w = days * ppd (a one-day bar is never thinner than 2 px) */
export const barRects = (model: any = undefined, ppd: any = undefined) => {
  const wins = model.windows || [];
  if (wins.length > 0) {
    const wf = new Int32Array(wins.length);
    const wt = new Int32Array(wins.length);
    for (let i = 0; i < wins.length; i++) { wf[i] = wins[i].from | 0; wt[i] = wins[i].to | 0; }
    const w = wasmGanttOverloadRects(model.span | 0, wf, wt, Number(ppd));
    if (w) {
      const out: any[] = [];
      for (let i = 0; i + 3 < w.length; i += 4) out.push({ from: w[i], to: w[i + 1], x: w[i + 2], w: w[i + 3] });
      return out;
    }
  }
  return stripSegments(model).map(([a, b]: any = undefined) => ({ from: a, to: b, x: +(a * ppd).toFixed(1), w: Math.max(2, +((b - a + 1) * ppd).toFixed(1)) }));
};

/** windows touching day `from` (or the range from..to) */
export const windowsAt = (model: any, from: any, to: any = from) => {
  const wins = model.windows || [];
  if (wins.length >= 16) {
    const wf = new Int32Array(wins.length);
    const wt = new Int32Array(wins.length);
    for (let i = 0; i < wins.length; i++) { wf[i] = wins[i].from | 0; wt[i] = wins[i].to | 0; }
    const idx = wasmGanttOverloadWindowsAt(wf, wt, from | 0, to | 0);
    if (idx) return Array.from(idx, (k) => wins[k]);
  }
  return model.windows.filter((w: any = undefined) => w.to >= from && w.from <= to);
};

/** rows of the Resource overloads report: code, name, period, remaining (planned) quantity = peak, available quantity, overload = deficit */
export const reportRows = (model: any, wins: any = model.windows) => {
  const name = new Map(model.res.map((r: any = undefined) => [r.id, r.name]));
  if (wins.length >= 8) {
    const pk = new Float64Array(wins.length);
    const cp = new Float64Array(wins.length);
    for (let i = 0; i < wins.length; i++) { pk[i] = wins[i].peak; cp[i] = wins[i].cap; }
    const ov = wasmGanttOverloadDeficits(pk, cp);
    if (ov) return wins.map((w: any, i: number) => ({ res: w.res, name: name.get(w.res) || w.res, from: w.from, to: w.to, peak: w.peak, cap: w.cap, over: ov[i] }));
  }
  return wins.map((w: any = undefined) => ({ res: w.res, name: name.get(w.res) || w.res, from: w.from, to: w.to, peak: w.peak, cap: w.cap, over: Math.round((w.peak - w.cap) * 1e6) / 1e6 }));
};

/** ids of the resources the peak calculation skips (F17 flag peak = false) */
export const peakExcluded = (project: any = undefined) => readResources(project).filter((r: any = undefined) => r.peak === false).map((r: any = undefined) => r.id);

/** Resource peak workloads options: exactly these resources skip the peak calculation (unknown ids ignored). -> the project */
export function setPeakExclusion(project: any = undefined, ids: any = undefined): any {
  const want = new Set(ids), have = new Set(peakExcluded(project));
  let next = project;
  for (const r of project.resources) if (want.has(r.id) !== have.has(r.id)) { const x = setResource(next, r.id, { peak: !want.has(r.id) }); if (x.project) next = x.project; }
  return next;
}
