// Strict TypeScript WASM bridge for Wave 2 Rust analysis modules in `solvarium-analysis` / `solvarium-wasm`:
//   - `analysis_drag`          (Critical Path Drag via FastCpmKernel)
//   - `analysis_integrity`     (F05 Logic Integrity Guards: loops, reverse, redundant, OOS, open ends)
//   - `analysis_oos`           (Out-of-Sequence progress detection)
//   - `analysis_float_diag`    (Negative float magnitude groups & hard-constraint relaxation float gain)
//   - `analysis_measured_mile` (AACE 25R-03 Measured Mile productivity disruption)
//   - `analysis_min_cut`       (Phillips–Dessouky min-cut via iterative Dinic max-flow)
//   - `analysis_crash_curve`   (Automated Phillips–Dessouky Time–Cost crash curve)
//
// Respects `engineApi.enabled()` (`?engine=js` opt-out) and falls back cleanly (`null`) whenever
// WASM is unavailable, opted out, or refuses the payload.

import { engineApi } from './engineApi.js';

interface WasmEngineDoor {
  enabled: () => boolean;
  analysisCall: (fnName: string, payload: unknown, jsFallback: null) => Record<string, unknown>;
}

const door = engineApi as unknown as WasmEngineDoor;

export interface PackedCalendar {
  id: string;
  name: string;
  week: number[];
  day0: number;
  horizon: number;
  hoursPerDay: number;
  exceptions: number[];
  workExceptions: number[];
}

export interface PackedProject {
  horizon: number;
  defaultCal: string;
  dataDate: number;
  startDate: string | null;
  deadlineWd: number | null;
  dayCost: number;
  penaltyPerDay: number;
  outOfSequence: string;
  calendars: PackedCalendar[];
  resources: Array<{ id: string; name: string; cap: number; rate: number }>;
  activities: Array<Record<string, unknown>>;
}

function normalizeStatus(a: Record<string, unknown>): string {
  const raw = String(a.status || 'NotStart');
  if (raw === 'Complete' || raw === 'Completed' || raw === 'TK_Complete') return 'Complete';
  if (raw === 'Active' || raw === 'In Progress' || raw === 'TK_Active') return 'Active';
  return 'NotStart';
}

export function packProjectForAnalysis(
  project: Record<string, unknown> | null | undefined,
  opts: { outOfSequence?: string } = {},
): PackedProject | null {
  if (!project || !Array.isArray(project.activities)) return null;

  const rawCals = project.calendars;
  let calendars: PackedCalendar[] = [];
  if (Array.isArray(rawCals)) {
    calendars = rawCals.map((c: Record<string, unknown>) => ({
      id: String(c.id || 'wd5'),
      name: String(c.name || ''),
      week: Array.isArray(c.week) ? c.week.map((w) => (w ? 1 : 0)) : [1, 1, 1, 1, 1, 0, 0],
      day0: Number(c.day0) | 0,
      horizon: Number(c.horizon ?? project.horizon ?? 365) | 0,
      hoursPerDay: Number(c.hoursPerDay ?? 8) || 8,
      exceptions: Array.isArray(c.exceptions)
        ? (c.exceptions as number[])
        : Array.isArray(c.nonWorkDays)
          ? (c.nonWorkDays as number[])
          : [],
      workExceptions: Array.isArray(c.workExceptions)
        ? (c.workExceptions as number[])
        : Array.isArray(c.workDays)
          ? (c.workDays as number[])
          : [],
    }));
  } else if (rawCals && typeof rawCals === 'object') {
    calendars = Object.entries(rawCals as Record<string, Record<string, unknown>>).map(([id, c]) => ({
      id: String(c.id || id),
      name: String(c.name || ''),
      week: Array.isArray(c.week) ? c.week.map((w) => (w ? 1 : 0)) : [1, 1, 1, 1, 1, 0, 0],
      day0: Number(c.day0) | 0,
      horizon: Number(c.horizon ?? project.horizon ?? 365) | 0,
      hoursPerDay: Number(c.hoursPerDay ?? 8) || 8,
      exceptions: Array.isArray(c.exceptions)
        ? (c.exceptions as number[])
        : Array.isArray(c.nonWorkDays)
          ? (c.nonWorkDays as number[])
          : [],
      workExceptions: Array.isArray(c.workExceptions)
        ? (c.workExceptions as number[])
        : Array.isArray(c.workDays)
          ? (c.workDays as number[])
          : [],
    }));
  }

  const resources = Array.isArray(project.resources)
    ? (project.resources as Array<Record<string, unknown>>).map((r) => ({
        id: String(r.id || ''),
        name: String(r.name || r.id || ''),
        cap: Number(r.cap) || 0,
        rate: Number(r.rate) || 0,
      }))
    : [];

  const activities = (project.activities as Array<Record<string, unknown>>).map((a) => {
    const c1 = a.cstr as { type?: string; day?: number } | null | undefined;
    const c2 = a.cstr2 as { type?: string; day?: number } | null | undefined;
    const preds = Array.isArray(a.preds)
      ? (a.preds as Array<Record<string, unknown>>).map((l) => ({
          id: String(l.id || ''),
          type: String(l.type || 'FS'),
          lag: Number(l.lag) | 0,
        }))
      : [];
    return {
      id: String(a.id || ''),
      name: String(a.name ?? a.id ?? ''),
      wbs: String(a.wbs || ''),
      dur: Number(a.dur) | 0,
      remain: a.remain != null ? Number(a.remain) | 0 : a.remDur != null ? Number(a.remDur) | 0 : null,
      cal: a.cal != null ? String(a.cal) : null,
      kind: a.kind != null ? String(a.kind) : null,
      status: normalizeStatus(a),
      preds,
      req: (a.req && typeof a.req === 'object' ? a.req : {}) as Record<string, number>,
      cstr: c1 && c1.type ? { type: String(c1.type), day: c1.day != null ? Number(c1.day) | 0 : null } : null,
      cstr2: c2 && c2.type ? { type: String(c2.type), day: c2.day != null ? Number(c2.day) | 0 : null } : null,
      actStart: a.actStart != null ? Number(a.actStart) | 0 : null,
      actFinish: a.actFinish != null ? Number(a.actFinish) | 0 : null,
      blStart: a.blStart != null ? Number(a.blStart) | 0 : null,
      blFinish: a.blFinish != null ? Number(a.blFinish) | 0 : null,
      cost: Number(a.cost) || 0,
      actCost: Number(a.actCost) || 0,
      pctComplete: Number(a.pctComplete ?? a.pct ?? 0) || 0,
      start: a.start != null ? Number(a.start) | 0 : null,
      finish: a.finish != null ? Number(a.finish) | 0 : null,
    };
  });

  const ext = project.ext as { F19?: { p6?: { progress?: string } } } | undefined;
  const oosMode =
    opts.outOfSequence ||
    (ext?.F19?.p6?.progress === 'Progress override' ? 'progressOverride' : 'retained');

  return {
    horizon: Number(project.horizon ?? 365) | 0,
    defaultCal: String(project.defaultCal || (calendars[0] && calendars[0].id) || 'wd5'),
    dataDate: Number(project.dataDate ?? 0) | 0,
    startDate: project.startDate != null ? String(project.startDate) : null,
    deadlineWd: project.deadlineWd != null ? Number(project.deadlineWd) | 0 : null,
    dayCost: Number(project.dayCost) || 0,
    penaltyPerDay: Number(project.penaltyPerDay) || 0,
    outOfSequence: oosMode,
    calendars,
    resources,
    activities,
  };
}

function callWasm<T>(fnName: string, payload: unknown): T | null {
  if (!door.enabled()) return null;
  const res = door.analysisCall(fnName, payload, null);
  if (!res || res.fallback === true) return null;
  return res as unknown as T;
}

export interface WasmDragRow {
  id: string;
  name: string;
  dur: number;
  withDur: number;
  withoutDur: number;
  withWd: number;
  withoutWd: number;
  drag: number;
  dragWd: number;
  dragCost: number;
  critical: boolean;
  float: number;
}

export interface WasmDragResult {
  ok: boolean;
  error?: string;
  mode: string;
  baseMakespan: number;
  baseMakespanWd: number;
  rows: WasmDragRow[];
}

export function wasmComputeDrag(
  project: Record<string, unknown>,
  opts: { outOfSequence?: string } = {},
): WasmDragResult | null {
  const packed = packProjectForAnalysis(project, opts);
  if (!packed) return null;
  const res = callWasm<WasmDragResult>('analysis_drag', { project: packed });
  if (!res || !res.ok) return null;
  return res;
}

export interface WasmOosRow {
  from: string;
  to: string;
  type: string;
  lag: number;
  reason: string;
  early: number | null;
  allowed?: number;
  actual?: number;
}

export interface WasmOosResult {
  ok: boolean;
  rows: WasmOosRow[];
}

export function wasmOutOfSequence(project: Record<string, unknown>): WasmOosRow[] | null {
  const packed = packProjectForAnalysis(project);
  if (!packed) return null;
  const hasDataDate = project.dataDate != null;
  const res = callWasm<WasmOosResult>('analysis_oos', {
    project: packed,
    hasDataDate: true,
    dataDateOpt: hasDataDate ? Number(project.dataDate) | 0 : null,
  });
  if (!res || !res.ok || !Array.isArray(res.rows)) return null;
  return res.rows;
}

export interface WasmGuardsResult {
  ok: boolean;
  loops: string[][];
  reverse: Array<{ from: string; to: string; type: string; note: string }>;
  redundant: Array<{ from: string; to: string; via: string[]; note: string }>;
  oos: Array<{ from: string; to: string; type: string; note: string }>;
  openEnds: {
    noPred: string[];
    noSucc: string[];
    start: string | null;
    finish: string | null;
    n: number;
  };
  blocked: { reason: string; ids: string[]; text: string } | null;
}

export function wasmRunGuards(
  project: Record<string, unknown>,
  redundantCap = 20000,
): WasmGuardsResult | null {
  const packed = packProjectForAnalysis(project);
  if (!packed) return null;
  const hasDataDate = project.dataDate != null;
  const res = callWasm<WasmGuardsResult>('analysis_integrity', {
    project: packed,
    hasDataDate: true,
    dataDateOpt: hasDataDate ? Number(project.dataDate) | 0 : null,
    redundantCap,
  });
  if (!res || !res.ok) return null;
  return res;
}

export interface WasmFloatDiagResult {
  ok: boolean;
  error?: string;
  negativeFloat: {
    total: number;
    groups: Array<{
      key: string;
      lbl: string;
      n: number;
      ids: string[];
      rows: Array<{ id: string; name: string; wbs: string; tfWd: number }>;
    }>;
    worst: number | null;
  };
  constraintFloat: {
    total: number;
    cap: number;
    capped: boolean;
    rows: Array<{
      id: string;
      name: string;
      wbs: string;
      types: string;
      tfWd: number | null;
      relaxedWd: number | null;
      gainWd: number | null;
    }>;
  };
}

export function wasmFloatDiag(
  project: Record<string, unknown>,
  cap = 40,
): WasmFloatDiagResult | null {
  const packed = packProjectForAnalysis(project);
  if (!packed) return null;
  const res = callWasm<WasmFloatDiagResult>('analysis_float_diag', {
    project: packed,
    cap,
  });
  if (!res || !res.ok) return null;
  return res;
}

export function wasmMeasuredMile<T>(
  sheets: unknown,
  opts: { reference?: [string, string] | null; rate?: number | null } = {},
): T | null {
  const rate = opts.rate != null && Number.isFinite(Number(opts.rate)) ? Number(opts.rate) : null;
  const res = callWasm<Record<string, unknown>>('analysis_measured_mile', {
    sheets: Array.isArray(sheets) ? sheets : [],
    reference: opts.reference ?? null,
    rate,
  });
  if (!res || typeof res.ok !== 'boolean') return null;
  if (res.ok === false && typeof res.error === 'string' && !res.reason) return null;
  return res as unknown as T;
}

export interface WasmMinCutResult {
  ok: boolean;
  feasible: boolean;
  cost: number;
  shorten: string[];
  lengthen: string[];
}

export function wasmMinCut(
  net: {
    end: string | null;
    events: Set<string>;
    acts: Set<string>;
    durOn: Set<string>;
    inLinks: Map<string, Array<{ from: string; type?: string }>>;
  },
  up: Record<string, number>,
  low: Record<string, number>,
): { cost: number; shorten: string[]; lengthen: string[] } | null | undefined {
  if (!net || !net.end) return undefined;
  const inLinksObj: Record<string, Array<{ from: string; type: string }>> = {};
  for (const [k, ls] of net.inLinks.entries()) {
    inLinksObj[k] = ls.map((l) => ({ from: l.from, type: l.type || 'FS' }));
  }
  const cleanUp: Record<string, number> = {};
  for (const [k, v] of Object.entries(up || {})) {
    if (Number.isFinite(v)) cleanUp[k] = v;
  }
  const cleanLow: Record<string, number> = {};
  for (const [k, v] of Object.entries(low || {})) {
    if (Number.isFinite(v)) cleanLow[k] = v;
  }
  const res = callWasm<WasmMinCutResult>('analysis_min_cut', {
    end: net.end,
    events: [...net.events],
    acts: [...net.acts],
    durOn: [...net.durOn],
    inLinks: inLinksObj,
    up: cleanUp,
    low: cleanLow,
  });
  if (!res || !res.ok) return undefined;
  if (!res.feasible) return null;
  return { cost: res.cost, shorten: res.shorten, lengthen: res.lengthen };
}

export interface WasmCrashCurveResult {
  ok: boolean;
  error?: string;
  cuts: Record<string, number>;
  added: number;
  stop: string | null;
  log: Array<Record<string, unknown>>;
}

export function wasmCrashCurve(req: {
  project: Record<string, unknown>;
  endId: string;
  optionsBy: Record<string, Array<{ cap: number; slope: number; mode?: string; total?: number; minRem?: number }>>;
  rateWeek?: number;
  normalDirect?: number | null;
  deadlineEnd?: number | null;
  exclude?: string[];
  include?: string[];
  maxLenWd?: number;
  soften?: boolean;
  maxSteps?: number;
}): WasmCrashCurveResult | null {
  const packed = packProjectForAnalysis(req.project);
  if (!packed) return null;
  const res = callWasm<WasmCrashCurveResult>('analysis_crash_curve', {
    project: packed,
    endId: req.endId,
    optionsBy: req.optionsBy,
    rateWeek: Number(req.rateWeek) || 0,
    normalDirect: req.normalDirect ?? null,
    deadlineEnd: req.deadlineEnd ?? null,
    exclude: req.exclude || [],
    include: req.include || [],
    maxLenWd: req.maxLenWd ?? 100,
    soften: !!req.soften,
    maxSteps: req.maxSteps ?? 60,
  });
  if (!res || !res.ok) return null;
  return res;
}
