// Resource loading series for the inspector's Loading tab and the bottom panel's Resources tab. Reads the usage of the plan on screen
// (engine usage arrays: units in use per day index, as the Gantt histogram does) against the resource limit. Pure.
import { availabilityFn } from './periods.js';

export interface HistogramResource {
  id: string;
  name?: string;
  color?: string;
  cap: number;
  [key: string]: unknown;
}

export interface HistogramProject {
  resources?: HistogramResource[];
  [key: string]: unknown;
}

export interface ResourceLoadRow {
  id: string;
  name: string;
  color: string;
  cap: number;
  peak: number;
  over: number;
  series: number[];
  avail?: number[];
}

export interface HistogramBar {
  x: number;
  w: number;
  h: number;
  y: number;
  over: boolean;
  t: number;
  u: number;
}

export interface HistogramStepPoint {
  x: number;
  y: number;
}

export interface HistogramGeometry {
  bars: HistogramBar[];
  capY: number;
  top: number;
  steps: HistogramStepPoint[];
}

export interface DayUsageRow {
  id: string;
  name: string;
  color: string;
  cap: number;
  use: number;
  over: boolean;
}

export function usageSeries(usage: Record<string, ArrayLike<number>> | null | undefined, rid: string, makespan: number): number[] {
  const u = (usage && usage[rid]) || [];
  const n = Math.max(0, makespan | 0), out: number[] = [];
  for (let t = 0; t < n; t++) out.push(u[t] | 0);
  return out;
}

// One row per resource: limit, peak, overloaded days (days above the limit) and the series. day0Ms (the plan's day 0, UTC ms) switches on the F57 period capacity:
// a day is over when it is above the quantity available THAT day (avail[t]) and cap is the capacity of the day of the largest shortfall (else of the peak).
// Without day0Ms, or without periods, the limit is the base Number, as before.
export function resourceLoad(
  project: HistogramProject | null | undefined,
  usage: Record<string, ArrayLike<number>> | null | undefined,
  makespan: number,
  day0Ms: number | null = null,
): ResourceLoadRow[] {
  const fn = day0Ms != null ? (availabilityFn(project, day0Ms) as (r: HistogramResource, t: number) => number) : undefined;
  return ((project && project.resources) || []).map(r => {
    const series = usageSeries(usage, r.id, makespan), avail = fn ? series.map((_, t) => fn(r, t)) : null;
    let peak = 0, over = 0, cap = r.cap, worst = 0;
    series.forEach((x, t) => { const a = avail ? avail[t] : r.cap; if (x > a) over++; if (x - a > worst) { worst = x - a; cap = a; } if (x > peak) { peak = x; if (!worst && avail) cap = a; } });
    return { id: r.id, name: r.name || r.id, color: r.color || '#3F76A6', cap, peak, over, series, ...(avail ? { avail } : {}) };
  });
}

// SVG geometry of one histogram: bars (x, y, w, h, over) in a width x height box with the limit line.
// avail (optional, one quantity per day): the F57 period capacity; a bar is over when above its own day and steps is the stepped limit line [{ x, y }].
export function histogramGeometry(
  series: number[],
  cap: number,
  width: number,
  height: number,
  pad = 2,
  avail: number[] | null = null,
): HistogramGeometry {
  const n = series.length || 1, top = Math.max(cap, ...series, ...(avail || []), 1), bw = (width - pad * 2) / n, sc = (height - pad * 2) / top;
  const bars: HistogramBar[] = series.map((u, i) => ({ x: pad + i * bw, w: Math.max(0.8, bw - 0.4), h: u * sc, y: height - pad - u * sc, over: u > (avail ? avail[i] : cap), t: i, u }));
  const steps: HistogramStepPoint[] = avail ? avail.flatMap((a, i) => [{ x: pad + i * bw, y: height - pad - a * sc }, { x: pad + (i + 1) * bw, y: height - pad - a * sc }]) : [];
  return { bars, capY: height - pad - cap * sc, top, steps };
}

// Usage of every resource on one day (the Gantt cursor date), from the series the histogram draws; [] outside the project.
export function usageAtDay(rows: ResourceLoadRow[], day: number): DayUsageRow[] {
  const d = Math.floor(day);
  if (!rows.length || !(d >= 0) || d >= rows[0].series.length) return [];
  return rows.map(r => { const cap = r.avail ? r.avail[d] : r.cap; return { id: r.id, name: r.name, color: r.color, cap, use: r.series[d], over: r.series[d] > cap }; });
}

// The resources whose peak is above the limit (the report's "warnings by resource").
export const overloaded = (rows: ResourceLoadRow[]): ResourceLoadRow[] => rows.filter(r => r.over > 0 && r.peak > r.cap);
