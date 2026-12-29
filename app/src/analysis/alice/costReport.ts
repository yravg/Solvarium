// ALICE cost report (G13, docs/roadmap/alice-parity.md): per resource and per kind, direct vs idle cost and the utilization ratio of one AIRL result.
// direct = unit-days in use x rate; idle = engine.computeCosts idle (peak minus use on working days between first and last use) x rate, so both agree.
// utilization = unit-days in use / (capacity x working days between first and last use). ASSUMED: ALICE's ratio is not defined in the sources; this is
// the share of the held capacity that worked. kind: r.kind ('crew' | 'equipment' | 'crane' | 'material'), default 'crew'.
import { computeCosts } from '../../engine/engine.js';
import { wasmAliceCostReport } from '../../engine/analysisWasmBridge.ts';

export interface CostReportResourceInput {
  id: string;
  name?: string;
  kind?: string;
  rate?: number;
  cap?: number;
}

export interface CostReportCalendar {
  isWork: ArrayLike<boolean | number>;
}

export interface CostReportProject {
  defaultCal: string;
  calendars: Record<string, CostReportCalendar>;
  resources: CostReportResourceInput[];
}

export interface CostReportScheduleResult {
  makespan: number;
  usage: Record<string, number[]>;
}

export interface CostReportResourceRow {
  id: string;
  name: string;
  kind: string;
  busyUnitDays: number;
  direct: number;
  idle: number;
  utilization: number;
}

export interface CostReportTotals {
  direct: number;
  idle: number;
}

export interface CostReportResult {
  resources: CostReportResourceRow[];
  byKind: Record<string, CostReportTotals>;
  total: CostReportTotals;
}

export function costReport(project: CostReportProject, res: CostReportScheduleResult): CostReportResult {
  const cal = project.calendars[project.defaultCal];
  const nRes = project.resources.length;
  const makespan = Math.max(0, res.makespan | 0);
  const stride = makespan + 1;

  if (nRes > 0 && cal && cal.isWork) {
    const usageFlat = new Float64Array(nRes * stride);
    const rates = new Float64Array(nRes);
    const caps = new Float64Array(nRes);
    for (let r = 0; r < nRes; r++) {
      const rr = project.resources[r];
      rates[r] = rr.rate || 0;
      caps[r] = rr.cap || 0;
      const u = res.usage[rr.id];
      if (u) {
        const lim = Math.min(stride, u.length);
        const base = r * stride;
        for (let t = 0; t < lim; t++) usageFlat[base + t] = u[t] || 0;
      }
    }
    const isWork = cal.isWork instanceof Uint8Array
      ? cal.isWork
      : Uint8Array.from({ length: stride }, (_, t) => (cal.isWork[t] ? 1 : 0));
    const raw = wasmAliceCostReport(usageFlat, isWork, rates, caps, makespan);
    if (raw) {
      const resources: CostReportResourceRow[] = new Array(nRes);
      const byKind: Record<string, CostReportTotals> = {};
      const total: CostReportTotals = { direct: 0, idle: 0 };
      for (let r = 0; r < nRes; r++) {
        const rr = project.resources[r];
        const kind = rr.kind || 'crew';
        const o = r * 4;
        const direct = raw[o + 1];
        const idle = raw[o + 2];
        resources[r] = {
          id: rr.id,
          name: rr.name || rr.id,
          kind,
          busyUnitDays: raw[o],
          direct,
          idle,
          utilization: raw[o + 3],
        };
        const k = (byKind[kind] ||= { direct: 0, idle: 0 });
        k.direct += direct;
        k.idle += idle;
        total.direct += direct;
        total.idle += idle;
      }
      return { resources, byKind, total };
    }
  }

  const { idleByRes } = computeCosts(project, res) as unknown as { idleByRes: Record<string, { cost: number } | undefined> };
  const resources: CostReportResourceRow[] = project.resources.map((r) => {
    const u = res.usage[r.id] || [];
    let busy = 0, first = -1, last = -1;
    for (let t = 0; t <= res.makespan; t++) if (u[t] > 0) { busy += u[t]; if (first < 0) first = t; last = t; }
    let span = 0;
    if (first >= 0) for (let t = first; t <= last; t++) if (cal.isWork[t]) span++;
    const rate = r.rate || 0, idle = idleByRes[r.id] ? idleByRes[r.id]!.cost : 0;
    return { id: r.id, name: r.name || r.id, kind: r.kind || 'crew', busyUnitDays: busy, direct: busy * rate, idle, utilization: span && r.cap ? Math.min(1, busy / (r.cap * span)) : 0 };
  });
  const byKind: Record<string, CostReportTotals> = {}, total: CostReportTotals = { direct: 0, idle: 0 };
  for (const r of resources) {
    const k = (byKind[r.kind] ||= { direct: 0, idle: 0 });
    k.direct += r.direct; k.idle += r.idle; total.direct += r.direct; total.idle += r.idle;
  }
  return { resources, byKind, total };
}
