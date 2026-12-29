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
  analysisRawCall: (fnName: string, args: unknown[]) => { ok: boolean; fallback: boolean; value: unknown };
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

function callWasmRaw<T>(fnName: string, args: unknown[]): T | null {
  if (!door.enabled()) return null;
  const res = door.analysisRawCall(fnName, args);
  if (!res || !res.ok || res.fallback) return null;
  return res.value as T;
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

const MM_COL_PERIOD = /^(?:period|week|wk|month|date|day|shift|period ending|week ending|w e|reporting period)\b|\b(?:period|week|month)\s*(?:no|number|ending)?$/;
const MM_COL_QTY = /\b(?:quantity|qty|units|installed|output|production|produced|placed|laid|erected|completed|done)\b|\b(?:m3|m2|lm|tonnes?|tons?|t)\b/;
const MM_COL_HOURS = /\b(?:hours|hrs|hr|man ?hours|manhours|mh|labour|labor|work ?hours|crew hours)\b/;
const MM_COL_FLAG = /\b(?:impacted|disrupted|affected|impact|disruption)\b/;
const MM_YES = /^(?:y|yes|true|1|x|impacted|disrupted|affected)$/i;
const MM_NO = /^(?:n|no|false|0|-|unimpacted|normal|none)?$/i;
const MM_NUM = /^-?\d+(?:\.\d+)?/;

function mmParseNum(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : Number.NaN;
  if (v == null || v === '') return Number.NaN;
  const s = String(v).replace(/,/g, '').trim();
  const m = MM_NUM.exec(s);
  return m ? +m[0] : Number.NaN;
}

function mmFlagCode(v: unknown): number {
  // Returns 1 (yes), 0 (no), or -1 (invalid)
  if (v == null || v === '' || v === false || v === 0) return 0;
  if (v === true || v === 1) return 1;
  if (typeof v === 'string') {
    const s = v.trim();
    if (s === 'Yes' || s === 'yes' || s === 'Y' || s === 'y' || s === '1') return 1;
    if (s === 'No' || s === 'no' || s === 'N' || s === 'n' || s === '0' || s === '' || s === '-') return 0;
    if (MM_YES.test(s)) return 1;
    if (MM_NO.test(s)) return 0;
    return -1;
  }
  const s = String(v).trim();
  if (MM_YES.test(s)) return 1;
  if (MM_NO.test(s)) return 0;
  return -1;
}

export function wasmMeasuredMile<T>(
  sheets: unknown,
  opts: { reference?: [string, string] | null; rate?: number | null } = {},
): T | null {
  if (!door.enabled()) return null;
  const list = Array.isArray(sheets) ? (sheets as Array<{ name: string; rows?: unknown[][]; grid?: unknown[][] }>) : [];
  const reference = opts.reference ?? null;
  const rate = opts.rate != null && Number.isFinite(Number(opts.rate)) ? Number(opts.rate) : Number.NaN;

  for (let si = 0; si < list.length; si++) {
    const s = list[si];
    const grid = s.rows || s.grid || [];
    const lim = Math.min(grid.length, 30);
    for (let i = 0; i < lim; i++) {
      const head = grid[i] || [];
      let pIdx = -1;
      let qIdx = -1;
      let hIdx = -1;
      let fIdx = -1;
      for (let j = 0; j < head.length; j++) {
        const c = head[j];
        if (c == null) continue;
        const h = String(c).toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
        if (!h) continue;
        if (fIdx < 0 && MM_COL_FLAG.test(h)) fIdx = j;
        else if (hIdx < 0 && MM_COL_HOURS.test(h)) hIdx = j;
        else if (pIdx < 0 && MM_COL_PERIOD.test(h)) pIdx = j;
        else if (qIdx < 0 && MM_COL_QTY.test(h)) qIdx = j;
      }
      if (pIdx < 0 || qIdx < 0 || hIdx < 0) continue;

      const names: Record<string, string> = {};
      if (pIdx >= 0) names.period = String(head[pIdx]);
      if (qIdx >= 0) names.qty = String(head[qIdx]);
      if (hIdx >= 0) names.hours = String(head[hIdx]);
      if (fIdx >= 0) names.flag = String(head[fIdx]);

      const maxRows = grid.length - (i + 1);
      const lines = new Int32Array(maxRows);
      const periods: string[] = [];
      const qtysBuf = new Float64Array(maxRows);
      const hoursBuf = new Float64Array(maxRows);
      const flagsBuf = new Uint8Array(maxRows);
      let allFlagsValid = fIdx >= 0;
      let count = 0;

      for (let rIdx = i + 1; rIdx < grid.length; rIdx++) {
        const r = grid[rIdx];
        if (!r) continue;
        const pRaw = r[pIdx];
        const period = pRaw == null ? '' : typeof pRaw === 'string' ? pRaw.trim() : String(pRaw).trim();
        if (!period) continue;
        const qty = mmParseNum(r[qIdx]);
        const hours = mmParseNum(r[hIdx]);
        if (Number.isNaN(qty) || Number.isNaN(hours) || hours <= 0) continue;
        lines[count] = rIdx + 1;
        periods.push(period);
        qtysBuf[count] = qty;
        hoursBuf[count] = hours;
        if (allFlagsValid) {
          const fc = mmFlagCode(r[fIdx]);
          if (fc < 0) allFlagsValid = false;
          else flagsBuf[count] = fc;
        }
        count++;
      }

      if (count === 0) {
        return { ok: false, reason: 'no-rows', sheet: s.name, cols: names } as unknown as T;
      }

      const qtys = qtysBuf.subarray(0, count);
      const hours = hoursBuf.subarray(0, count);
      const impacted = flagsBuf.subarray(0, count);

      let basis: 'flag' | 'reference';
      if (allFlagsValid) {
        basis = 'flag';
      } else if (reference) {
        const refLo = reference[0].toLowerCase();
        const refHi = reference[1].toLowerCase();
        let lo = -1;
        let hi = -1;
        for (let k = 0; k < count; k++) {
          const lp = periods[k].toLowerCase();
          if (lo < 0 && lp === refLo) lo = k;
          if (hi < 0 && lp === refHi) hi = k;
        }
        if (lo < 0 || hi < lo) {
          return { ok: false, reason: 'no-reference', sheet: s.name, cols: names, periods } as unknown as T;
        }
        basis = 'reference';
        for (let k = 0; k < count; k++) impacted[k] = k < lo || k > hi ? 1 : 0;
      } else {
        return { ok: false, reason: 'no-reference', sheet: s.name, cols: names, periods } as unknown as T;
      }

      let refCount = 0;
      let impCount = 0;
      for (let k = 0; k < count; k++) {
        if (impacted[k]) impCount++;
        else refCount++;
      }
      if (refCount === 0) {
        return { ok: false, reason: 'no-reference', sheet: s.name, cols: names, periods } as unknown as T;
      }
      if (impCount === 0) {
        return { ok: false, reason: 'no-impacted', sheet: s.name, cols: names } as unknown as T;
      }

      const packed = callWasmRaw<Float64Array>('analysis_measured_mile_typed', [qtys, hours, impacted, rate]);
      if (!packed || packed.length !== 5 + count * 2) return null;

      const refPeriods: string[] = [];
      const outRows = new Array(count);
      for (let k = 0; k < count; k++) {
        const isImp = impacted[k] !== 0;
        if (!isImp) refPeriods.push(periods[k]);
        outRows[k] = {
          line: lines[k],
          period: periods[k],
          qty: qtys[k],
          hours: hours[k],
          rate: packed[5 + k * 2],
          impacted: isImp,
          lostH: packed[5 + k * 2 + 1],
        };
      }
      const qtyHeader = names.qty || '';
      const unitMatch = /\(([^)]+)\)/.exec(qtyHeader);
      return {
        ok: true,
        sheet: s.name,
        headerRow: i + 1,
        cols: names,
        basis,
        ref: {
          periods: refPeriods,
          qty: packed[0],
          hours: packed[1],
          rate: packed[2],
        },
        rows: outRows,
        lostH: packed[3],
        cost: Number.isNaN(packed[4]) ? null : packed[4],
        unit: (unitMatch && unitMatch[1]) || 'units',
      } as unknown as T;
    }
  }
  // Ensure `lastEngine` reflects WASM when returning deterministic no-header result
  const ping = callWasmRaw<Float64Array>('analysis_measured_mile_typed', [
    new Float64Array(0),
    new Float64Array(0),
    new Uint8Array(0),
    Number.NaN,
  ]);
  if (!ping) return null;
  return { ok: false, reason: 'no-header' } as unknown as T;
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

// --------------------------------------------------------------------------- Wave 3 Rust Analysis Bridges

export function wasmCollapse<T>(
  rev: { project: Record<string, unknown>; startDate?: string; options?: unknown },
  events: Array<{ id: string; title?: string; tag?: string }>,
): T | null {
  if (!rev || !rev.project) return null;
  const o = (rev.options ||
    (rev.project.schedOptions as Record<string, unknown> | undefined) ||
    ((rev.project.meta as Record<string, unknown> | undefined)?.schedOptions as Record<string, unknown> | undefined)) as
    | { progressOverride?: boolean }
    | undefined;
  const packed = packProjectForAnalysis(rev.project, {
    outOfSequence: o && o.progressOverride ? 'progressOverride' : 'retained',
  });
  if (!packed) return null;

  const tiaByAct: Record<string, string> = {};
  const msKindByAct: Record<string, string> = {};
  for (const a of (rev.project.activities as Array<Record<string, unknown>>) || []) {
    const id = String(a.id || '');
    if (typeof a.tia === 'string' && a.tia) tiaByAct[id] = a.tia;
    if (typeof a.msKind === 'string' && a.msKind) msKindByAct[id] = a.msKind;
  }

  const res = callWasm<Record<string, unknown>>('analysis_collapsed', {
    project: packed,
    startDate: rev.startDate ?? packed.startDate ?? '2024-07-15',
    events: (events || []).map((ev) => ({
      id: String(ev.id || ''),
      title: String(ev.title || ''),
      tag: ev.tag != null ? String(ev.tag) : 'neutral',
    })),
    tiaByAct,
    msKindByAct,
  });
  if (!res || typeof res.ok !== 'boolean') return null;
  if (res.ok === false && typeof res.error === 'string' && !res.reason) return null;
  return res as unknown as T;
}

export function wasmCheckMatrix<T>(
  groups: Array<{ id?: string; name?: string; acts?: string[]; rho?: number | string }> | null | undefined,
): T | null {
  const packed = (groups || []).map((g) => ({
    id: g.id ?? null,
    name: g.name ?? null,
    acts: Array.isArray(g.acts) ? g.acts.map((x) => String(x)) : [],
    rho: Number(g.rho) || 0,
  }));
  const res = callWasm<Record<string, unknown>>('analysis_correlate_check', packed);
  if (!res || typeof res.ok !== 'boolean' || !Array.isArray(res.ids)) return null;
  return res as unknown as T;
}

function toFloat64Array(xs: ArrayLike<number>): Float64Array {
  if (xs instanceof Float64Array) return xs;
  const out = new Float64Array(xs.length);
  for (let i = 0; i < xs.length; i++) out[i] = Number(xs[i]);
  return out;
}

function toInt32Array(xs: ArrayLike<number>): Int32Array {
  if (xs instanceof Int32Array) return xs;
  const out = new Int32Array(xs.length);
  for (let i = 0; i < xs.length; i++) out[i] = Number(xs[i]) | 0;
  return out;
}

function toUint8Array(xs: ArrayLike<number>): Uint8Array {
  if (xs instanceof Uint8Array) return xs;
  const out = new Uint8Array(xs.length);
  for (let i = 0; i < xs.length; i++) out[i] = xs[i] ? 1 : 0;
  return out;
}

export function wasmSpearman(a: ArrayLike<number>, b: ArrayLike<number>): number | null {
  if (!door.enabled()) return null;
  const fa = toFloat64Array(a);
  const fb = toFloat64Array(b);
  const val = callWasmRaw<number>('analysis_spearman', [fa, fb]);
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

interface PackedHindcast {
  len: number;
  ts: Float64Array;
  hs: Float64Array;
  tp: Float64Array;
}

const hindcastCache = new WeakMap<object, PackedHindcast>();

function packHindcastRows(rows: Array<{ t: number; hs: number; tp?: number | null }>): PackedHindcast {
  const cached = hindcastCache.get(rows);
  if (cached && cached.len === rows.length) return cached;
  const n = rows.length;
  const ts = new Float64Array(n);
  const hs = new Float64Array(n);
  const tp = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const r = rows[i];
    ts[i] = r.t;
    hs[i] = r.hs;
    tp[i] = r.tp == null ? Number.NaN : r.tp;
  }
  const packed: PackedHindcast = { len: n, ts, hs, tp };
  hindcastCache.set(rows, packed);
  return packed;
}

export function wasmMonthlyWorkability(
  rows: Array<{ t: number; hs: number; tp?: number | null }>,
  op: { hs: number; alpha?: number; tpMin?: number | null; tpMax?: number | null },
): Array<number | null> | null {
  if (!door.enabled() || !Array.isArray(rows)) return null;
  const p = packHindcastRows(rows);
  const res = callWasmRaw<Float64Array>('analysis_weather_workability', [
    p.ts,
    p.hs,
    p.tp,
    op.hs,
    op.alpha ?? 1,
    op.tpMin == null ? Number.NaN : op.tpMin,
    op.tpMax == null ? Number.NaN : op.tpMax,
  ]);
  if (!res || res.length !== 12) return null;
  const out: Array<number | null> = new Array(12);
  for (let m = 0; m < 12; m++) out[m] = Number.isNaN(res[m]) ? null : res[m];
  return out;
}

export interface WasmWaitingTimeResult {
  p50: number | null;
  p90: number | null;
  samples: number;
  noWindow: number;
}

export function wasmWaitingTime(
  rows: Array<{ t: number; hs: number; tp?: number | null }>,
  stepH: number,
  op: { hs: number; alpha?: number; tpMin?: number | null; tpMax?: number | null; hours: number },
  month: number,
  opts: { samples?: number; seed?: number } = {},
): { handled: true; value: WasmWaitingTimeResult | null } | null {
  if (!door.enabled() || !Array.isArray(rows)) return null;
  const p = packHindcastRows(rows);
  const res = callWasmRaw<Float64Array>('analysis_weather_waiting', [
    p.ts,
    p.hs,
    p.tp,
    stepH,
    op.hs,
    op.alpha ?? 1,
    op.tpMin == null ? Number.NaN : op.tpMin,
    op.tpMax == null ? Number.NaN : op.tpMax,
    op.hours,
    month | 0,
    Math.max(0, (opts.samples ?? 500) | 0),
    (opts.seed ?? 1) | 0,
  ]);
  if (!res || res.length !== 5) return null;
  if (res[0] === 0) return { handled: true, value: null };
  return {
    handled: true,
    value: {
      p50: Number.isNaN(res[1]) ? null : res[1],
      p90: Number.isNaN(res[2]) ? null : res[2],
      samples: res[3],
      noWindow: res[4],
    },
  };
}

export function wasmDetectShape<T>(
  finishes: ArrayLike<number>,
  wdIdx: ArrayLike<number>,
): T | null {
  if (!door.enabled()) return null;
  const fArr = toFloat64Array(finishes);
  const wArr = toInt32Array(wdIdx);
  const raw = callWasmRaw<string>('analysis_qsra_shape', [fArr, wArr]);
  if (typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed.shape !== 'string') return null;
    return parsed as unknown as T;
  } catch {
    return null;
  }
}

export function wasmTailAnalysis<T>(
  finishes: ArrayLike<number>,
  wdIdx: ArrayLike<number>,
  firedBits: ArrayLike<number>,
  eventIds: string[],
  detWd: number,
  percentile: number,
  top: number,
): T | null {
  if (!door.enabled()) return null;
  const fArr = toFloat64Array(finishes);
  const wArr = toInt32Array(wdIdx);
  const bArr = toUint8Array(firedBits);
  const raw = callWasmRaw<string>('analysis_qsra_tail', [
    fArr,
    wArr,
    bArr,
    JSON.stringify(eventIds),
    detWd,
    percentile,
    Math.max(0, top | 0),
  ]);
  if (typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || !Array.isArray(parsed.groups)) return null;
    return parsed as unknown as T;
  } catch {
    return null;
  }
}

export function wasmCostTornadoEvents(
  costs: ArrayLike<number>,
  firedBits: ArrayLike<number>,
  nEvents: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const cArr = toFloat64Array(costs);
  const bArr = toUint8Array(firedBits);
  const res = callWasmRaw<Float64Array>('analysis_cost_tornado_events', [cArr, bArr, Math.max(0, nEvents | 0)]);
  if (!res || res.length !== nEvents) return null;
  return res;
}

export function wasmHistogram(
  finishes: ArrayLike<number>,
  bins: number,
): Array<{ from: number; to: number; n: number }> | null {
  if (!door.enabled()) return null;
  const fArr = toFloat64Array(finishes);
  const raw = callWasmRaw<Float64Array>('analysis_histogram', [fArr, Math.max(1, bins | 0)]);
  if (!raw || raw.length % 3 !== 0) return null;
  const count = raw.length / 3;
  const out: Array<{ from: number; to: number; n: number }> = new Array(count);
  for (let i = 0; i < count; i++) {
    out[i] = { from: raw[i * 3], to: raw[i * 3 + 1], n: raw[i * 3 + 2] };
  }
  return out;
}
