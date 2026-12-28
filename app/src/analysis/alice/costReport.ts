// ALICE cost report (G13, docs/roadmap/alice-parity.md): per resource and per kind, direct vs idle cost and the utilization ratio of one AIRL result.
// direct = unit-days in use x rate; idle = engine.computeCosts idle (peak minus use on working days between first and last use) x rate, so both agree.
// utilization = unit-days in use / (capacity x working days between first and last use). ASSUMED: ALICE's ratio is not defined in the sources; this is
// the share of the held capacity that worked. kind: r.kind ('crew' | 'equipment' | 'crane' | 'material'), default 'crew'.
import { computeCosts } from '../../engine/engine.js';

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
  const cal = project.calendars[project.defaultCal], { idleByRes } = computeCosts(project, res) as unknown as { idleByRes: Record<string, { cost: number } | undefined> };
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
