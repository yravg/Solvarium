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
  isLoaded: () => boolean;
  isIoLoaded: () => boolean;
  load: (mod?: unknown) => Promise<boolean>;
  loadNodeSync: () => boolean;
  analysisCall: (fnName: string, payload: unknown, jsFallback: null) => Record<string, unknown>;
  analysisRawCall: (fnName: string, args: unknown[]) => { ok: boolean; fallback: boolean; value: unknown };
  ioRawCall: (fnName: string, args: unknown[]) => { ok: boolean; fallback: boolean; value: unknown };
}

const door: WasmEngineDoor = {
  enabled: () => (engineApi as unknown as WasmEngineDoor).enabled(),
  isLoaded: () => (engineApi as unknown as WasmEngineDoor).isLoaded(),
  isIoLoaded: () => (engineApi as unknown as WasmEngineDoor).isIoLoaded(),
  load: (mod) => (engineApi as unknown as WasmEngineDoor).load(mod),
  loadNodeSync: () => (engineApi as unknown as WasmEngineDoor).loadNodeSync(),
  analysisCall: (fnName, payload, jsFallback) =>
    (engineApi as unknown as WasmEngineDoor).analysisCall(fnName, payload, jsFallback),
  analysisRawCall: (fnName, args) =>
    (engineApi as unknown as WasmEngineDoor).analysisRawCall(fnName, args),
  ioRawCall: (fnName, args) =>
    (engineApi as unknown as WasmEngineDoor).ioRawCall(fnName, args),
};

export function isAnalysisWasmReady(): boolean {
  if (!door.enabled()) return false;
  if (door.isIoLoaded()) return true;
  return door.loadNodeSync();
}

export function preloadAnalysisWasm(): Promise<boolean> {
  if (!door.enabled()) return Promise.resolve(false);
  if (door.isIoLoaded() || door.loadNodeSync()) return Promise.resolve(true);
  return door.load();
}

export function requireAnalysisWasm<T>(op: string, result: T | null | undefined, preBootEmpty?: T): T {
  if (result !== null && result !== undefined) return result;
  if (preBootEmpty !== undefined && typeof globalThis.window !== 'undefined' && door.enabled() && !door.isLoaded()) {
    void door.load();
    return preBootEmpty;
  }
  if (!door.enabled()) {
    throw new Error(`[analysisWasm] ${op} requires Rust/WASM (disabled via SOLV_ENGINE=js or ?engine=js)`);
  }
  throw new Error(`[analysisWasm] ${op} requires solvarium-wasm (run: node scripts/build-engine-wasm.mjs)`);
}

export function requireAnalysisWasmDefined<T>(op: string, result: T | undefined, preBootEmpty?: T): T {
  if (result !== undefined) return result;
  if (preBootEmpty !== undefined && typeof globalThis.window !== 'undefined' && door.enabled() && !door.isLoaded()) {
    void door.load();
    return preBootEmpty;
  }
  if (!door.enabled()) {
    throw new Error(`[analysisWasm] ${op} requires Rust/WASM (disabled via SOLV_ENGINE=js or ?engine=js)`);
  }
  throw new Error(`[analysisWasm] ${op} requires solvarium-wasm (run: node scripts/build-engine-wasm.mjs)`);
}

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
  if (door.isLoaded()) {
    const res = door.analysisCall(fnName, payload, null);
    if (!res || res.fallback === true) return null;
    return res as unknown as T;
  }
  if (!door.loadNodeSync()) {
    door.analysisCall(fnName, payload, null);
    return null;
  }
  const json = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const raw = door.ioRawCall(fnName, [json]);
  if (!raw || !raw.ok || raw.fallback || typeof raw.value !== 'string') return null;
  try {
    return JSON.parse(raw.value) as T;
  } catch {
    return null;
  }
}

function callWasmRaw<T>(fnName: string, args: unknown[]): T | null {
  if (!door.enabled()) return null;
  if (door.isLoaded()) {
    const res = door.analysisRawCall(fnName, args);
    if (!res || !res.ok || res.fallback) return null;
    return res.value as T;
  }
  if (!door.loadNodeSync()) {
    door.analysisRawCall(fnName, args);
    return null;
  }
  const res = door.ioRawCall(fnName, args);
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

// =========================================================================
// Wave 4 Rust/WASM Zero-JSON Typed-Array Bridges
// =========================================================================

export interface WasmLdSummary {
  p50: number;
  p80: number;
  p90: number;
  pLd: number;
  none: number;
  cap: number | null;
  capUse: number | null;
  capHits: number;
  n: number;
}

export function wasmLdSummary(
  days: ArrayLike<number>,
  capDays?: number | null,
): WasmLdSummary | null {
  if (!door.enabled()) return null;
  const dArr = toFloat64Array(days);
  const capArg = capDays && capDays > 0 ? Number(capDays) : Number.NaN;
  const raw = callWasmRaw<Float64Array>('analysis_ld_summary_typed', [dArr, capArg]);
  if (!raw || raw.length !== 9) return null;
  return {
    p50: raw[0],
    p80: raw[1],
    p90: raw[2],
    pLd: raw[3],
    none: raw[4],
    cap: Number.isNaN(raw[5]) ? null : raw[5],
    capUse: Number.isNaN(raw[6]) ? null : raw[6],
    capHits: raw[7],
    n: raw[8],
  };
}

export function wasmLdHistogram(days: ArrayLike<number>): number[] | null {
  if (!door.enabled()) return null;
  const dArr = toFloat64Array(days);
  const raw = callWasmRaw<Uint32Array>('analysis_ld_histogram_typed', [dArr]);
  if (!raw || raw.length !== 8) return null;
  return Array.from(raw);
}

export interface WasmLdMoneyHistogram {
  edges: number[];
  counts: number[];
  cap: number | null;
  atCap: number;
  step: number;
  nb: number;
  n: number;
}

export function wasmLdMoneyHistogram(
  ld: ArrayLike<number>,
  cap: number | null,
  bins: number,
): WasmLdMoneyHistogram | null {
  if (!door.enabled() || !ld.length) return null;
  const lArr = toFloat64Array(ld);
  const capOk = cap != null && Number.isFinite(cap);
  const raw = callWasmRaw<Float64Array>('analysis_ld_money_histogram_typed', [
    lArr,
    capOk ? Number(cap) : Number.NaN,
    Math.max(1, bins | 0),
  ]);
  if (!raw || raw.length < 4) return null;
  const nb = Math.round(raw[0]);
  const step = raw[1];
  const atCap = raw[2];
  if (raw.length !== 3 + nb + 2) return null;
  const counts: number[] = new Array(nb + 2);
  for (let i = 0; i < nb + 2; i++) counts[i] = raw[3 + i];
  const edges: number[] = new Array(nb + 1);
  for (let i = 0; i <= nb; i++) edges[i] = i * step;
  return {
    edges,
    counts,
    cap: capOk ? Number(cap) : null,
    atCap,
    step,
    nb,
    n: ld.length,
  };
}

export interface WasmLdDelayCurve {
  n: number;
  xs: number[];
  freq: number[];
  cum: number[];
  money: Array<number | null>;
  maxDays: number;
  capKink: { x: number; money: number | null } | null;
  maxMoney: number | null;
}

export function wasmLdDelayCurve(
  days: ArrayLike<number>,
  ldRate: number | null | undefined,
  capDays: number | null | undefined,
  ldCap: number | null | undefined,
): WasmLdDelayCurve | null {
  if (!door.enabled() || !days.length) return null;
  const dArr = toFloat64Array(days);
  const rateArg = ldRate == null ? Number.NaN : Number(ldRate);
  const capDArg = capDays && capDays > 0 ? Number(capDays) : Number.POSITIVE_INFINITY;
  const capMArg = ldCap != null ? Number(ldCap) : Number.POSITIVE_INFINITY;
  const raw = callWasmRaw<Float64Array>('analysis_ld_delay_curve_typed', [
    dArr,
    rateArg,
    capDArg,
    capMArg,
  ]);
  if (!raw || raw.length < 5) return null;
  const maxDays = Math.round(raw[0]);
  const len = maxDays + 1;
  if (raw.length !== 5 + len * 3) return null;
  const hasKink = raw[1] === 1;
  const kinkX = raw[2];
  const kinkMoney = Number.isNaN(raw[3]) ? null : raw[3];
  const maxMoney = Number.isNaN(raw[4]) ? null : raw[4];

  const xs: number[] = new Array(len);
  const freq: number[] = new Array(len);
  const cum: number[] = new Array(len);
  const money: Array<number | null> = new Array(len);
  const baseFreq = 5;
  const baseCum = 5 + len;
  const baseMoney = 5 + len * 2;
  for (let i = 0; i < len; i++) {
    xs[i] = i;
    freq[i] = raw[baseFreq + i];
    cum[i] = raw[baseCum + i];
    const m = raw[baseMoney + i];
    money[i] = Number.isNaN(m) ? null : m;
  }
  return {
    n: days.length,
    xs,
    freq,
    cum,
    money,
    maxDays,
    capKink: hasKink ? { x: kinkX, money: kinkMoney } : null,
    maxMoney,
  };
}

export function wasmLdTradeoff(
  finishes: ArrayLike<number>,
  gains: ArrayLike<number>,
  ldDay: number,
  ldRate: number | null | undefined,
  capDays: number | null | undefined,
  ldCap: number | null | undefined,
): Float64Array | null {
  if (!door.enabled() || !finishes.length || !gains.length) return null;
  const fArr = toFloat64Array(finishes);
  const gArr = toFloat64Array(gains);
  const rateArg = ldRate == null ? Number.NaN : Number(ldRate);
  const capDArg = capDays && capDays > 0 ? Number(capDays) : Number.POSITIVE_INFINITY;
  const capMArg = ldCap != null ? Number(ldCap) : Number.POSITIVE_INFINITY;
  const raw = callWasmRaw<Float64Array>('analysis_ld_tradeoff_typed', [
    fArr,
    gArr,
    ldDay,
    rateArg,
    capDArg,
    capMArg,
  ]);
  if (!raw || raw.length !== gains.length * 3) return null;
  return raw;
}

export interface WasmCostSummary {
  budget: number | null | undefined;
  p50: number;
  p80: number;
  p90: number;
  contingency: number | null;
  pBudget: number | null;
}

export function wasmCostSummary(
  costs: ArrayLike<number>,
  budget?: number | null,
): WasmCostSummary | null {
  if (!door.enabled() || !costs.length) return null;
  const cArr = toFloat64Array(costs);
  const bArg = budget != null ? Number(budget) : Number.NaN;
  const raw = callWasmRaw<Float64Array>('analysis_cost_summary_typed', [cArr, bArg]);
  if (!raw || raw.length !== 5) return null;
  return {
    budget,
    p50: raw[0],
    p80: raw[1],
    p90: raw[2],
    contingency: Number.isNaN(raw[3]) ? null : raw[3],
    pBudget: Number.isNaN(raw[4]) ? null : raw[4],
  };
}

export interface WasmCostHistogram {
  lo: number;
  hi: number;
  w: number;
  counts: number[];
}

export function wasmCostHistogram(
  costs: ArrayLike<number>,
  bins: number,
): WasmCostHistogram | null {
  if (!door.enabled() || !costs.length) return null;
  const cArr = toFloat64Array(costs);
  const nBins = Math.max(1, bins | 0);
  const raw = callWasmRaw<Float64Array>('analysis_cost_histogram_typed', [cArr, nBins]);
  if (!raw || raw.length !== 3 + nBins) return null;
  const counts: number[] = new Array(nBins);
  for (let i = 0; i < nBins; i++) counts[i] = raw[3 + i];
  return { lo: raw[0], hi: raw[1], w: raw[2], counts };
}

export function wasmJcl(
  finishes: ArrayLike<number>,
  costs: ArrayLike<number>,
  day: number,
  budget: number,
): number | null {
  if (!door.enabled() || !finishes.length) return null;
  const fArr = toFloat64Array(finishes);
  const cArr = toFloat64Array(costs);
  const raw = callWasmRaw<number>('analysis_jcl_typed', [fArr, cArr, day, budget]);
  if (typeof raw !== 'number' || Number.isNaN(raw)) return null;
  return raw;
}

export function wasmLateBuckets(
  finishes: ArrayLike<number>,
  wdIdx: ArrayLike<number>,
  ldDay: number,
): number[] | null {
  if (!door.enabled() || !finishes.length || !wdIdx.length) return null;
  const fArr = toFloat64Array(finishes);
  const wArr = toInt32Array(wdIdx);
  const raw = callWasmRaw<Float64Array>('analysis_late_buckets_typed', [fArr, wArr, ldDay]);
  if (!raw || raw.length !== 5) return null;
  return Array.from(raw);
}

export interface WasmAcumenSummary {
  det: number;
  detP: number;
  mean: number;
  sd: number;
  meanP: number;
  p: Record<number, number>;
  p0: number;
  p100: number;
  rangeDays: number;
  rrf: number;
  [k: string]: unknown;
}

export function wasmAcumenSummary(
  sample: ArrayLike<number>,
  det: number,
  pValues: number[],
  detStart: number,
): WasmAcumenSummary | null {
  if (!door.enabled() || !sample.length) return null;
  const sArr = toFloat64Array(sample);
  const pArr = Float64Array.from(pValues);
  const raw = callWasmRaw<Float64Array>('analysis_acumen_summary_typed', [
    sArr,
    det,
    detStart,
    pArr,
  ]);
  if (!raw || raw.length !== 8 + pValues.length) return null;
  const p: Record<number, number> = { 0: raw[4] };
  for (let i = 0; i < pValues.length; i++) p[pValues[i]] = raw[8 + i];
  p[100] = raw[5];
  return {
    det,
    detP: raw[0],
    mean: raw[1],
    sd: raw[2],
    meanP: raw[3],
    p,
    p0: raw[4],
    p100: raw[5],
    rangeDays: raw[6],
    rrf: raw[7],
  };
}

export function wasmAcumenHistogram(
  sample: ArrayLike<number>,
  width: number,
): { x0: number; width: number; hits: number[]; cum: number[] } | null {
  if (!door.enabled() || !sample.length || !(width > 0)) return null;
  const sArr = toFloat64Array(sample);
  const raw = callWasmRaw<Float64Array>('analysis_acumen_histogram_typed', [sArr, width]);
  if (!raw || raw.length < 3) return null;
  const nBins = Math.round(raw[2]);
  if (raw.length !== 3 + nBins * 2) return null;
  const hits: number[] = new Array(nBins);
  const cum: number[] = new Array(nBins);
  for (let i = 0; i < nBins; i++) {
    hits[i] = raw[3 + i];
    cum[i] = raw[3 + nBins + i];
  }
  return { x0: raw[0], width: raw[1], hits, cum };
}

export interface WasmScheduleContingency {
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

export function wasmScheduleContingency(
  finish0: ArrayLike<number>,
  wdIdx: ArrayLike<number>,
  detDay: number,
  pLevel: number,
  postFinish0?: ArrayLike<number> | null,
  postWdIdx?: ArrayLike<number> | null,
): WasmScheduleContingency | null {
  if (!door.enabled() || !finish0.length || !wdIdx.length) return null;
  const fArr = toFloat64Array(finish0);
  const wArr = toInt32Array(wdIdx);
  const pfArr = postFinish0 && postFinish0.length ? toFloat64Array(postFinish0) : new Float64Array(0);
  const pwArr = postWdIdx && postWdIdx.length ? toInt32Array(postWdIdx) : new Int32Array(0);
  const raw = callWasmRaw<Float64Array>('analysis_schedule_contingency_typed', [
    fArr,
    wArr,
    detDay,
    pLevel,
    pfArr,
    pwArr,
  ]);
  if (!raw || raw.length !== 12 || raw[0] !== 1) return null;
  const hasPost = raw[7] === 1;
  return {
    pLevel,
    detDay: raw[1],
    targetDay: raw[2],
    detWd: raw[3],
    targetWd: raw[4],
    bufferWd: raw[5],
    signedBufferWd: raw[6],
    postTargetDay: hasPost ? raw[8] : null,
    postTargetWd: hasPost ? raw[9] : null,
    postBufferWd: hasPost ? raw[10] : null,
    mitigationSavedWd: hasPost ? raw[11] : null,
  };
}

export function wasmParetoOptimal(
  xs: Float64Array,
  ys: Float64Array,
  ns: Float64Array,
  dx: number,
  dy: number,
): Uint32Array | null {
  if (!door.enabled() || !xs.length) return null;
  const raw = callWasmRaw<Uint32Array>('analysis_pareto_optimal_typed', [xs, ys, ns, dx, dy]);
  if (!raw) return null;
  return raw;
}

// ---------------------------------------------------------------------------
// Wave 5: ALICE Materials, Manpower Peak, Spider Risk Area, Earned Schedule,
//         and WBS Hierarchy Rollups (zero-JSON typed-array bindings)
// ---------------------------------------------------------------------------

export function wasmStockCheck(
  matIndices: Uint32Array,
  froms: Int32Array,
  tos: Int32Array,
  units: Float64Array,
  qtys: Float64Array,
  makespan: number,
): Float64Array | null {
  if (!door.enabled() || !qtys.length || makespan < 0) return null;
  const raw = callWasmRaw<Float64Array>('analysis_stock_check_typed', [
    matIndices,
    froms,
    tos,
    units,
    qtys,
    makespan | 0,
  ]);
  return raw || null;
}

export interface WasmWalkCashResult {
  culpritIdx: number;
  short: number[];
  weeks: Array<{ week: number; end: number; min: number }>;
}

export function wasmWalkCash(
  days: Int32Array,
  kinds: Uint8Array,
  amts: Float64Array,
  ranks: Uint32Array,
  makespan: number,
): WasmWalkCashResult | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_walk_cash_typed', [
    days,
    kinds,
    amts,
    ranks,
    makespan | 0,
  ]);
  if (!raw || raw.length < 3) return null;
  const culpritIdx = Math.round(raw[0]);
  const shortLen = Math.round(raw[1]);
  const weeksLen = Math.round(raw[2]);
  if (raw.length !== 3 + shortLen + weeksLen * 3) return null;
  const short: number[] = new Array(shortLen);
  for (let i = 0; i < shortLen; i++) short[i] = raw[3 + i];
  const weeks: Array<{ week: number; end: number; min: number }> = new Array(weeksLen);
  const wOff = 3 + shortLen;
  for (let w = 0; w < weeksLen; w++) {
    const b = wOff + w * 3;
    weeks[w] = { week: raw[b], end: raw[b + 1], min: raw[b + 2] };
  }
  return { culpritIdx, short, weeks };
}

export function wasmManpowerPeak(
  usageFlat: Float64Array,
  offsets: Uint32Array,
  lens: Uint32Array,
  caps: Float64Array,
  fromDay: number,
  days: number,
): Float64Array | null {
  if (!door.enabled() || !offsets.length) return null;
  const raw = callWasmRaw<Float64Array>('analysis_manpower_peak_typed', [
    usageFlat,
    offsets,
    lens,
    caps,
    fromDay | 0,
    days | 0,
  ]);
  if (!raw || raw.length !== 4 + offsets.length * 5) return null;
  return raw;
}

export interface WasmSpiderAreaResult {
  hit: number;
  inside: Uint8Array;
}

export function wasmSpiderArea(
  finish0: ArrayLike<number>,
  wdIdx: ArrayLike<number>,
  cost: ArrayLike<number>,
  fieldCodes: Uint8Array,
  condCodes: Uint8Array,
  targets: Float64Array,
  invert: boolean,
): WasmSpiderAreaResult | null {
  if (!door.enabled()) return null;
  const fArr = toFloat64Array(finish0);
  const wArr = toInt32Array(wdIdx);
  const cArr = toFloat64Array(cost);
  const raw = callWasmRaw<Uint8Array>('analysis_spider_area_typed', [
    fArr,
    wArr,
    cArr,
    fieldCodes,
    condCodes,
    targets,
    invert ? 1 : 0,
  ]);
  if (!raw || raw.length < 4) return null;
  const hit = (raw[0] | (raw[1] << 8) | (raw[2] << 16) | (raw[3] << 24)) >>> 0;
  return { hit, inside: raw.subarray(4) };
}

export function wasmCumulativePlan(
  ts: Float64Array,
  cs: Float64Array,
  isCost: boolean,
): Float64Array | null {
  if (!door.enabled() || !ts.length) return null;
  const raw = callWasmRaw<Float64Array>('analysis_cumulative_plan_typed', [
    ts,
    cs,
    isCost ? 1 : 0,
  ]);
  if (!raw || raw.length !== ts.length * 5) return null;
  return raw;
}

export function wasmEarnedScheduleBatch(
  curveT: Float64Array,
  curveW: Float64Array,
  isCost: boolean,
  queries: Float64Array,
): Float64Array | null {
  if (!door.enabled() || !queries.length) return null;
  const raw = callWasmRaw<Float64Array>('analysis_earned_schedule_batch_typed', [
    curveT,
    curveW,
    isCost ? 1 : 0,
    queries,
  ]);
  if (!raw || raw.length !== queries.length) return null;
  return raw;
}

export function wasmFloatBands(tfs: Float64Array): Uint32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint32Array>('analysis_float_bands_typed', [tfs]);
  if (!raw || raw.length !== 6) return null;
  return raw;
}

export function wasmWbsRollups(
  starts: Float64Array,
  finishes: Float64Array,
  tfs: Float64Array,
  crits: Uint8Array,
  durs: Float64Array,
  pcts: Float64Array,
  costs: Float64Array,
  bucketOffsets: Uint32Array,
  bucketActs: Uint32Array,
  idxBefore: Int32Array,
  calHorizon: number,
  phaseCosts: Float64Array,
): Float64Array | null {
  if (!door.enabled() || bucketOffsets.length < 2) return null;
  const raw = callWasmRaw<Float64Array>('analysis_wbs_rollups_typed', [
    starts,
    finishes,
    tfs,
    crits,
    durs,
    pcts,
    costs,
    bucketOffsets,
    bucketActs,
    idxBefore,
    calHorizon | 0,
    phaseCosts,
  ]);
  if (!raw || raw.length !== (bucketOffsets.length - 1) * 11) return null;
  return raw;
}

export function wasmTightenFloat(
  durs: Int32Array,
  calIds: Uint32Array,
  itemOrder: Int32Array,
  zoneIds: Int32Array,
  idRanks: Uint32Array,
  predOffsets: Uint32Array,
  predFrom: Uint32Array,
  predTypes: Uint8Array,
  predLags: Int32Array,
  wlOffsets: Uint32Array,
  wlData: Int32Array,
  fiOffsets: Uint32Array,
  fiData: Int32Array,
  ibOffsets: Uint32Array,
  ibData: Int32Array,
  horizons: Int32Array,
  dataDate: number,
  limitDays: number,
): Int32Array | null {
  if (!door.enabled() || !durs.length) return null;
  const raw = callWasmRaw<Int32Array>('analysis_tighten_float_typed', [
    durs,
    calIds,
    itemOrder,
    zoneIds,
    idRanks,
    predOffsets,
    predFrom,
    predTypes,
    predLags,
    wlOffsets,
    wlData,
    fiOffsets,
    fiData,
    ibOffsets,
    ibData,
    horizons,
    dataDate | 0,
    limitDays | 0,
  ]);
  if (!raw || (raw.length & 1) !== 0) return null;
  return raw;
}

export function wasmSchedgenClassifyBatch(
  docCounts: Float64Array,
  totCounts: Float64Array,
  vocabSize: number,
  tokOffsets: Uint32Array,
  tokTypes: Uint32Array,
  tokCounts: Float64Array,
  actDurs: Float64Array,
  actTokOffsets: Uint32Array,
  actTokIds: Uint32Array,
): Float64Array | null {
  if (!door.enabled() || !actDurs.length) return null;
  const raw = callWasmRaw<Float64Array>('analysis_schedgen_classify_batch_typed', [
    docCounts,
    totCounts,
    vocabSize >>> 0,
    tokOffsets,
    tokTypes,
    tokCounts,
    actDurs,
    actTokOffsets,
    actTokIds,
  ]);
  if (!raw || raw.length !== actDurs.length * 3) return null;
  return raw;
}

export function wasmRiskInverseBatch(
  distCodes: Uint8Array,
  o: Float64Array,
  ml: Float64Array,
  p: Float64Array,
  u: Float64Array,
): Float64Array | null {
  if (!door.enabled() || !u.length) return null;
  const raw = callWasmRaw<Float64Array>('analysis_risk_inverse_batch_typed', [
    distCodes,
    o,
    ml,
    p,
    u,
  ]);
  if (!raw || raw.length !== u.length) return null;
  return raw;
}

export function wasmRiskNormInvBatch(ps: Float64Array): Float64Array | null {
  if (!door.enabled() || !ps.length) return null;
  const raw = callWasmRaw<Float64Array>('analysis_risk_norm_inv_batch_typed', [ps]);
  if (!raw || raw.length !== ps.length) return null;
  return raw;
}

export function wasmRiskNormCdfBatch(xs: Float64Array): Float64Array | null {
  if (!door.enabled() || !xs.length) return null;
  const raw = callWasmRaw<Float64Array>('analysis_risk_norm_cdf_batch_typed', [xs]);
  if (!raw || raw.length !== xs.length) return null;
  return raw;
}

export function wasmXlgWeatherDowntime(
  starts: Int32Array,
  ends: Int32Array,
  vesselIds: Int32Array,
  opIds: Int32Array,
  limitHs: Float64Array,
  limitWind: Float64Array,
  seriesMinDay: number,
  seriesHs: Float64Array,
  seriesWind: Float64Array,
  numVessels: number,
): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_xlg_weather_downtime_typed', [
    starts,
    ends,
    vesselIds,
    opIds,
    limitHs,
    limitWind,
    seriesMinDay | 0,
    seriesHs,
    seriesWind,
    numVessels >>> 0,
  ]);
  const expected = 1 + starts.length * 5 + (numVessels >>> 0) * 2;
  if (!raw || raw.length !== expected) return null;
  return raw;
}

export function wasmCpmKernelSolveBatch(
  ord: Int32Array,
  pS: Int32Array,
  pA: Int32Array,
  pT: Int8Array,
  pL: Int32Array,
  sS: Int32Array,
  sA: Int32Array,
  sT: Int8Array,
  sL: Int32Array,
  cal: Int32Array,
  status: Uint8Array,
  s0: Int32Array,
  hasFin: Uint8Array,
  actFin: Int32Array,
  cOff: Int32Array,
  cType: Int8Array,
  cDay: Int32Array,
  wlOff: Uint32Array,
  wlData: Int32Array,
  fiOff: Uint32Array,
  fiData: Int32Array,
  ibOff: Uint32Array,
  ibData: Int32Array,
  hz: Int32Array,
  dataDate: number,
  allowNeg: boolean,
  nIters: number,
  dBatch: Int32Array,
  remBatch: Int32Array,
): Int32Array | null {
  if (!door.enabled() || !ord.length || nIters <= 0) return null;
  const raw = callWasmRaw<Int32Array>('analysis_cpm_kernel_solve_batch_typed', [
    ord,
    pS,
    pA,
    pT,
    pL,
    sS,
    sA,
    sT,
    sL,
    cal,
    status,
    s0,
    hasFin,
    actFin,
    cOff,
    cType,
    cDay,
    wlOff,
    wlData,
    fiOff,
    fiData,
    ibOff,
    ibData,
    hz,
    dataDate | 0,
    allowNeg ? 1 : 0,
    nIters >>> 0,
    dBatch,
    remBatch,
  ]);
  if (!raw || raw.length !== (nIters >>> 0) + ord.length * 9) return null;
  return raw;
}

// ---------------------------------------------------------------------------
// Wave 7: AON Network Lane Packing & Loop Detection, XLG Rate Curve & Learning,
//         Risk Benchmark S-Curve, Value Distribution, SchedGen Progress & PERT
// ---------------------------------------------------------------------------

export function wasmAonPackLanes(
  x0: Int32Array,
  x1: Int32Array,
  crit: Uint8Array,
  group: Int32Array,
  numGroups: number,
  minSpan: number,
  byWbs: boolean,
): Int32Array | null {
  if (!door.enabled() || !x0.length) return null;
  const raw = callWasmRaw<Int32Array>('analysis_aon_pack_lanes_typed', [
    x0,
    x1,
    crit,
    group,
    numGroups >>> 0,
    minSpan | 0,
    byWbs ? 1 : 0,
  ]);
  const expected = 1 + x0.length + (byWbs ? (numGroups >>> 0) * 2 : 0);
  if (!raw || raw.length !== expected) return null;
  return raw;
}

export function wasmFindLoop(
  n: number,
  adjOff: Uint32Array,
  adjDst: Uint32Array,
): Int32Array | null {
  if (!door.enabled() || n <= 0) return null;
  const raw = callWasmRaw<Int32Array>('analysis_find_loop_typed', [n >>> 0, adjOff, adjDst]);
  if (!raw) return null;
  return raw;
}

export function wasmXlgCurveStats(values: Float64Array): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_xlg_curve_stats_typed', [values]);
  if (!raw || raw.length !== 7) return null;
  return raw;
}

export function wasmXlgLearningCurve(
  qty: Int32Array,
  lineId: Int32Array,
  numLines: number,
  firstN: number,
  steadyTo: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_xlg_learning_curve_typed', [
    qty,
    lineId,
    numLines >>> 0,
    firstN >>> 0,
    steadyTo >>> 0,
  ]);
  if (!raw || raw.length !== 5 + (steadyTo >>> 0) * 2) return null;
  return raw;
}

export function wasmRiskBenchmarkCurve(
  finishSamples: Float64Array,
  refT: Float64Array,
  refP: Float64Array,
  dateT: Float64Array,
): Float64Array | null {
  if (!door.enabled() || !finishSamples.length || !refT.length) return null;
  const raw = callWasmRaw<Float64Array>('analysis_risk_benchmark_curve_typed', [
    finishSamples,
    refT,
    refP,
    dateT,
  ]);
  if (!raw || raw.length < 4) return null;
  return raw;
}

export function wasmValueDistSamples(
  finishes: Float64Array,
  params: Float64Array,
  binCount = 12,
): Float64Array | null {
  if (!door.enabled() || !finishes.length || params.length < 12) return null;
  const raw = callWasmRaw<Float64Array>('analysis_value_dist_samples_typed', [
    finishes,
    params,
    binCount >>> 0,
  ]);
  if (!raw || raw.length !== 10 + (binCount >>> 0)) return null;
  return raw;
}

export function wasmSchedgenProgressSnapshots(
  dur: Int32Array,
  es: Int32Array,
  ef: Int32Array,
  idxBefore: Int32Array,
  isWork: Uint8Array,
  horizon: number,
  span: number,
  count: number,
): Int32Array | null {
  if (!door.enabled() || count <= 0 || span <= 0) return null;
  const raw = callWasmRaw<Int32Array>('analysis_schedgen_progress_snapshots_typed', [
    dur,
    es,
    ef,
    idxBefore,
    isWork,
    horizon | 0,
    span | 0,
    count >>> 0,
  ]);
  const expected = (count >>> 0) * 4 + (count >>> 0) * dur.length * 3;
  if (!raw || raw.length !== expected) return null;
  return raw;
}

export function wasmSchedgenThreePoint(
  dur: Int32Array,
  ro: Float64Array,
  rp: Float64Array,
): Int32Array | null {
  if (!door.enabled() || !dur.length) return null;
  const raw = callWasmRaw<Int32Array>('analysis_schedgen_three_point_typed', [dur, ro, rp]);
  if (!raw || raw.length !== dur.length * 4) return null;
  return raw;
}

// ---------------------------------------------------------------------------
// Wave 8: Baseline EVM & S-Curve, DCMA 14-Point Evaluator, XLG DSV Curves,
//         Spider Summary/Topo/WorkDays, and SchedGen Features/Realism
//         (zero-JSON typed-array bindings)
// ---------------------------------------------------------------------------

export function wasmBaselineEvm(
  starts: Float64Array,
  finishes: Float64Array,
  liveFinishes: Float64Array,
  bacs: Float64Array,
  pcts: Float64Array,
  acs: Float64Array,
  wbsIndices: Uint32Array,
  numWbs: number,
  dataDate: number,
  blFinishDay: number,
  buckets: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const bCnt = Math.max(1, buckets >>> 0);
  const raw = callWasmRaw<Float64Array>('analysis_baseline_evm_typed', [
    starts,
    finishes,
    liveFinishes,
    bacs,
    pcts,
    acs,
    wbsIndices,
    numWbs >>> 0,
    dataDate,
    blFinishDay,
    bCnt,
  ]);
  const expected = 14 + (numWbs >>> 0) * 8 + (bCnt + 1) * 7;
  if (!raw || raw.length !== expected) return null;
  return raw;
}

export function wasmDcma14Eval(
  actFlags: Uint8Array,
  tfWd: Float64Array,
  remDur: Float64Array,
  actStart: Float64Array,
  actFinish: Float64Array,
  es: Float64Array,
  blFinish: Float64Array,
  linkFlags: Uint8Array,
  linkLag: Float64Array,
  hasCpm: boolean,
  hasResources: boolean,
  dataDate: number,
  floatWd: number,
  durWd: number,
): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_dcma14_eval_typed', [
    actFlags,
    tfWd,
    remDur,
    actStart,
    actFinish,
    es,
    blFinish,
    linkFlags,
    linkLag,
    hasCpm ? 1 : 0,
    hasResources ? 1 : 0,
    dataDate,
    floatWd,
    durWd,
  ]);
  const expected = 16 + actFlags.length + linkFlags.length;
  if (!raw || raw.length !== expected) return null;
  return raw;
}

export function wasmDsvPlannedCurve(
  weights: Float64Array,
  pStarts: Float64Array,
  pFinishes: Float64Array,
  endAts: Float64Array,
): Float64Array | null {
  if (!door.enabled() || !weights.length || !endAts.length) return null;
  const raw = callWasmRaw<Float64Array>('analysis_dsv_planned_curve_typed', [
    weights,
    pStarts,
    pFinishes,
    endAts,
  ]);
  if (!raw || raw.length !== endAts.length) return null;
  return raw;
}

export function wasmDsvForecastCurve(
  weights: Float64Array,
  prog14: Float64Array,
  fStarts: Float64Array,
  fFinishes: Float64Array,
  endAts: Float64Array,
  dataDate: number,
): Float64Array | null {
  if (!door.enabled() || !weights.length || !endAts.length) return null;
  const raw = callWasmRaw<Float64Array>('analysis_dsv_forecast_curve_typed', [
    weights,
    prog14,
    fStarts,
    fFinishes,
    endAts,
    dataDate,
  ]);
  if (!raw || raw.length !== endAts.length) return null;
  return raw;
}

export function wasmDsvActualCurve(
  ptAts: Float64Array,
  ptPcts: Float64Array,
  endAts: Float64Array,
  dataDate: number,
): Float64Array | null {
  if (!door.enabled() || !ptAts.length || !endAts.length) return null;
  const raw = callWasmRaw<Float64Array>('analysis_dsv_actual_curve_typed', [
    ptAts,
    ptPcts,
    endAts,
    dataDate,
  ]);
  if (!raw || raw.length !== endAts.length) return null;
  return raw;
}

export function wasmDsvSpoolCurve(
  statuses: Uint8Array,
  dates: Float64Array,
  endAts: Float64Array,
  dataDate: number,
): Int32Array | null {
  if (!door.enabled() || !endAts.length) return null;
  const raw = callWasmRaw<Int32Array>('analysis_dsv_spool_curve_typed', [
    statuses,
    dates,
    endAts,
    dataDate,
  ]);
  if (!raw || raw.length !== 1 + endAts.length * 2) return null;
  return raw;
}

export function wasmSpiderSummaryUnion(
  segStarts: Float64Array,
  segEnds: Float64Array,
  extraDays: Int32Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_spider_summary_union_typed', [
    segStarts,
    segEnds,
    extraDays,
  ]);
  if (!raw || raw.length !== 2) return null;
  return raw;
}

export function wasmSpiderTopoOrder(
  n: number,
  fromIdx: Uint32Array,
  toIdx: Uint32Array,
): Int32Array | null {
  if (!door.enabled() || n <= 0) return null;
  const raw = callWasmRaw<Int32Array>('analysis_spider_topo_order_typed', [
    n >>> 0,
    fromIdx,
    toIdx,
  ]);
  if (!raw) return null;
  return raw;
}

export function wasmSpiderWorkDaysBatch(
  calStarts: Float64Array,
  calEnds: Float64Array,
  reqA: Float64Array,
  reqB: Float64Array,
): Int32Array | null {
  if (!door.enabled() || !reqA.length) return null;
  const raw = callWasmRaw<Int32Array>('analysis_spider_work_days_batch_typed', [
    calStarts,
    calEnds,
    reqA,
    reqB,
  ]);
  if (!raw || raw.length !== reqA.length) return null;
  return raw;
}

export function wasmSchedgenNetMetrics(
  durs: Float64Array,
  reqTotals: Float64Array,
  es: Int32Array,
  ef: Int32Array,
  tfs: Float64Array,
  critFlags: Uint8Array,
  makespan: number,
): Float64Array | null {
  if (!door.enabled() || !durs.length) return null;
  const raw = callWasmRaw<Float64Array>('analysis_schedgen_net_metrics_typed', [
    durs,
    reqTotals,
    es,
    ef,
    tfs,
    critFlags,
    makespan | 0,
  ]);
  if (!raw || raw.length !== 4) return null;
  return raw;
}

export function wasmSchedgenRealismDurFit(
  typeIds: Int32Array,
  durs: Float64Array,
  refDurs: Float64Array,
  refSigs: Float64Array,
  refNs: Int32Array,
): Float64Array | null {
  if (!door.enabled() || !durs.length || !refDurs.length) return null;
  const raw = callWasmRaw<Float64Array>('analysis_schedgen_realism_dur_fit_typed', [
    typeIds,
    durs,
    refDurs,
    refSigs,
    refNs,
  ]);
  if (!raw || raw.length !== 3) return null;
  return raw;
}

export function wasmAliceCostReport(
  usageFlat: Float64Array,
  isWork: Uint8Array,
  rates: Float64Array,
  caps: Float64Array,
  makespan: number,
): Float64Array | null {
  if (!door.enabled() || !rates.length) return null;
  const raw = callWasmRaw<Float64Array>('analysis_alice_cost_report_typed', [
    usageFlat,
    isWork,
    rates,
    caps,
    makespan >>> 0,
  ]);
  if (!raw || raw.length !== rates.length * 4) return null;
  return raw;
}

export function wasmPlvScurve(
  lineWeights: Float64Array,
  lineJoints: Float64Array,
  evLine: Uint32Array,
  evKind: Uint8Array,
  evT0: Float64Array,
  evT1: Float64Array,
  evJoints: Float64Array,
  points: Float64Array,
): Float64Array | null {
  if (!door.enabled() || !points.length) return null;
  const raw = callWasmRaw<Float64Array>('analysis_plv_scurve_typed', [
    lineWeights,
    lineJoints,
    evLine,
    evKind,
    evT0,
    evT1,
    evJoints,
    points,
  ]);
  if (!raw || raw.length !== points.length) return null;
  return raw;
}

export function wasmPlvVesselTime(
  clsCodes: Uint8Array,
  hours: Float64Array,
): Float64Array | null {
  if (!door.enabled() || !clsCodes.length) return null;
  const raw = callWasmRaw<Float64Array>('analysis_plv_vessel_time_typed', [
    clsCodes,
    hours,
  ]);
  if (!raw || raw.length !== 11) return null;
  return raw;
}

export function wasmVesselUtilisation(
  statesFlat: Uint8Array,
  vesselLens: Uint32Array,
  rates: Float64Array,
  period: number,
): Float64Array | null {
  if (!door.enabled() || !vesselLens.length) return null;
  const raw = callWasmRaw<Float64Array>('analysis_vessel_utilisation_typed', [
    statesFlat,
    vesselLens,
    rates,
    period >>> 0,
  ]);
  if (!raw || raw.length < 1) return null;
  return raw;
}

export function wasmHlvVesselTime(
  clsIds: Uint8Array,
  starts: Float64Array,
  ends: Float64Array,
  cutoff: number,
): Float64Array | null {
  if (!door.enabled() || !clsIds.length) return null;
  const raw = callWasmRaw<Float64Array>('analysis_hlv_vessel_time_typed', [
    clsIds,
    starts,
    ends,
    cutoff,
  ]);
  if (!raw || raw.length !== 24) return null;
  return raw;
}

export function wasmUtmToLatLonBatch(
  eastings: Float64Array,
  northings: Float64Array,
  zones: Uint32Array,
  southFlags: Uint8Array,
): Float64Array | null {
  if (!door.enabled() || !eastings.length) return null;
  const raw = callWasmRaw<Float64Array>('analysis_utm_to_latlon_batch_typed', [
    eastings,
    northings,
    zones,
    southFlags,
  ]);
  if (!raw || raw.length !== eastings.length * 2) return null;
  return raw;
}

export function wasmNmiDistanceMatrix(
  lats: Float64Array,
  lons: Float64Array,
): Float64Array | null {
  if (!door.enabled() || !lats.length) return null;
  const raw = callWasmRaw<Float64Array>('analysis_nmi_distance_matrix_typed', [
    lats,
    lons,
  ]);
  if (!raw || raw.length !== lats.length * lats.length) return null;
  return raw;
}

export function wasmSchedgenCalendarScan(
  startEpochDay: number,
  week: Uint8Array,
  day0: number,
  holidayMd: Uint16Array,
  seasonMask: number,
  weather: number,
  horizon: number,
): Uint32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint32Array>('analysis_schedgen_calendar_scan_typed', [
    startEpochDay | 0,
    week,
    day0 >>> 0,
    holidayMd,
    seasonMask & 0xffff,
    weather,
    horizon >>> 0,
  ]);
  if (!raw || raw.length < 3) return null;
  return raw;
}

// ============================================================================
// Wave 10: Logic Gen, Playback Curves, XLG Rate Curves, ALICE Resource Level, Contract Exposure
// ============================================================================

export function wasmLogicOpenCounts(
  flags: Uint8Array,
  predOffsets: Uint32Array,
  predFrom: Uint32Array,
): Uint32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint32Array>('analysis_logic_open_counts_typed', [
    flags,
    predOffsets,
    predFrom,
  ]);
  if (!raw || raw.length !== 3) return null;
  return raw;
}

export function wasmLogicGenerate(
  flags: Uint8Array,
  idRank: Uint32Array,
  starts: Float64Array,
  finishes: Float64Array,
  reqCounts: Uint32Array,
  wbsGroups: Int32Array,
  predOffsets: Uint32Array,
  predFrom: Uint32Array,
  resOffsets: Uint32Array,
  resActs: Uint32Array,
  depth: number,
  pass: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_logic_generate_typed', [
    flags,
    idRank,
    starts,
    finishes,
    reqCounts,
    wbsGroups,
    predOffsets,
    predFrom,
    resOffsets,
    resActs,
    depth >>> 0,
    pass >>> 0,
  ]);
  if (!raw) return null;
  return raw;
}

export function wasmPlaybackSCurve(
  starts: Float64Array,
  finishes: Float64Array,
  costs: Float64Array,
  dataDate: number,
  t0: number,
  t1: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_playback_scurve_typed', [
    starts,
    finishes,
    costs,
    dataDate | 0,
    t0 | 0,
    t1 | 0,
  ]);
  if (!raw || raw.length < 1) return null;
  return raw;
}

export function wasmAccruedCostCurve(daily: Float64Array): Float64Array {
  return requireAnalysisWasm('accrued cost curve', callWasmRaw<Float64Array>('analysis_accrued_cost_curve', [daily]), new Float64Array(0));
}

export function wasmPlaybackCountCurve(
  finishes: Float64Array,
  t0: number,
  t1: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_playback_count_curve_typed', [
    finishes,
    t0 | 0,
    t1 | 0,
  ]);
  if (!raw || raw.length < 1) return null;
  return raw;
}

export function wasmXlgRateSCurve(
  qty: Float64Array,
  prodMin: Float64Array,
  planRate: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_xlg_rate_scurve_typed', [
    qty,
    prodMin,
    planRate,
  ]);
  if (!raw || raw.length !== 3 + 2 * qty.length) return null;
  return raw;
}

export function wasmXlgRatePearson(xs: Float64Array, ys: Float64Array): number | undefined {
  if (!door.enabled()) return undefined;
  const raw = callWasmRaw<number>('analysis_xlg_rate_pearson_typed', [xs, ys]);
  if (raw === null || raw === undefined) return undefined;
  return raw;
}

export function wasmXlgRateHistogram(mins: Float64Array, bounds: Float64Array): Uint32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint32Array>('analysis_xlg_rate_histogram_typed', [mins, bounds]);
  if (!raw || raw.length !== bounds.length + 1) return null;
  return raw;
}

export function wasmXlgRateLineTable(
  km: Float64Array,
  layDays: Float64Array,
  joints: Float64Array,
  prodH: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_xlg_rate_line_table_typed', [
    km,
    layDays,
    joints,
    prodH,
  ]);
  if (!raw || raw.length !== km.length * 3 + 7) return null;
  return raw;
}

export function wasmXlgRateDowntimeSplit(
  hFlat: Float64Array,
  nRows: number,
  nCauses: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_xlg_rate_downtime_split_typed', [
    hFlat,
    nRows >>> 0,
    nCauses >>> 0,
  ]);
  if (!raw || raw.length !== 1 + 2 * nCauses + nRows) return null;
  return raw;
}

export function wasmXlgRateRepairRates(
  repairs: Float64Array,
  joints: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_xlg_rate_repair_rates_typed', [repairs, joints]);
  if (!raw || raw.length !== repairs.length + 3) return null;
  return raw;
}

export function wasmXlgRateMatrix(
  hFlat: Float64Array,
  nRows: number,
  nLocs: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_xlg_rate_matrix_typed', [
    hFlat,
    nRows >>> 0,
    nLocs >>> 0,
  ]);
  if (!raw || raw.length !== 3 * nRows + nLocs + 1) return null;
  return raw;
}

export function wasmAliceResourceLevel(
  durs: Float64Array,
  asgOffsets: Uint32Array,
  asgRsrcIdx: Int32Array,
  asgBudgeted: Float64Array,
  rsrcIsTrade: Uint8Array,
): Uint32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint32Array>('analysis_alice_resource_level_typed', [
    durs,
    asgOffsets,
    asgRsrcIdx,
    asgBudgeted,
    rsrcIsTrade,
  ]);
  if (!raw || raw.length !== 5 + durs.length) return null;
  return raw;
}

export function wasmContractExposure(
  statusCode: Uint8Array,
  modeCode: Uint8Array,
  dueVal: Float64Array,
  fcVal: Float64Array,
  rate: Float64Array,
  isWeek: Uint8Array,
  cap: Float64Array,
  grace: Float64Array,
  weekMask: Uint8Array,
  offDays: Int32Array,
  onDays: Int32Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_contract_exposure_typed', [
    statusCode,
    modeCode,
    dueVal,
    fcVal,
    rate,
    isWeek,
    cap,
    grace,
    weekMask,
    offDays,
    onDays,
  ]);
  if (!raw || raw.length !== 7 + statusCode.length * 5) return null;
  return raw;
}

export function wasmObjectiveMobilisation(
  usageFlat: Float64Array,
  stride: number,
  nRes: number,
  gap: number,
): Uint32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint32Array>('analysis_objective_mobilisation_typed', [
    usageFlat,
    stride >>> 0,
    nRes >>> 0,
    gap >>> 0,
  ]);
  if (!raw || raw.length !== (nRes >>> 0) + 1) return null;
  return raw;
}

export function wasmObjectiveRankMetrics(
  usageFlat: Float64Array,
  stride: number,
  nRes: number,
  actWbs: Int32Array,
  actS: Float64Array,
  actF: Float64Array,
  nWbs: number,
  msF: Float64Array,
  msTarget: Float64Array,
  msEarly: Float64Array,
  msLate: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_objective_rank_metrics_typed', [
    usageFlat,
    stride >>> 0,
    nRes >>> 0,
    actWbs,
    actS,
    actF,
    nWbs >>> 0,
    msF,
    msTarget,
    msEarly,
    msLate,
  ]);
  if (!raw || raw.length !== 3 + msF.length) return null;
  return raw;
}

export function wasmScorecardComposite(
  nos: Uint32Array,
  results: Uint8Array,
  weights: Float64Array,
): number | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<number>('analysis_scorecard_composite_typed', [nos, results, weights]);
  return typeof raw === 'number' ? raw : null;
}

export function wasmScorecardGroupCards(
  catIds: Uint32Array,
  results: Uint8Array,
  weights: Float64Array,
  nCats: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_scorecard_group_cards_typed', [
    catIds,
    results,
    weights,
    nCats >>> 0,
  ]);
  if (!raw || raw.length !== (nCats >>> 0) * 6) return null;
  return raw;
}

export function wasmScorecardMaturity(score: number): number | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<number>('analysis_scorecard_maturity_typed', [score]);
  return typeof raw === 'number' ? raw : null;
}

export function wasmHlvShiftHours(
  cellShifts: Uint32Array,
  aH: Float64Array,
  bH: Float64Array,
  lars: Float64Array,
  bottom: Float64Array,
  recover: Float64Array,
  cutsPerDive: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_hlv_shift_hours_typed', [
    cellShifts,
    aH,
    bH,
    lars,
    bottom,
    recover,
    cutsPerDive,
  ]);
  if (!raw || raw.length !== 4 + aH.length * 4) return null;
  return raw;
}

export function wasmHlvCheckMain(
  taskIsMain: Uint8Array,
  taskStarts: Float64Array,
  taskH: Float64Array,
  shiftStarts: Float64Array,
  shiftAH: Float64Array,
  shiftBH: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_hlv_check_main_typed', [
    taskIsMain,
    taskStarts,
    taskH,
    shiftStarts,
    shiftAH,
    shiftBH,
  ]);
  if (!raw || raw.length < 1) return null;
  return raw;
}

export function wasmHlvVesselPool(
  vesselIds: Uint32Array,
  projectIds: Uint32Array,
  starts: Float64Array,
  ends: Float64Array,
  nVessels: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_hlv_vessel_pool_typed', [
    vesselIds,
    projectIds,
    starts,
    ends,
    nVessels >>> 0,
  ]);
  if (!raw || raw.length < 1) return null;
  return raw;
}

export function wasmHlvFuelPlan(
  capacity: number,
  rob: number,
  minFrac: number,
  legStarts: Float64Array,
  legHours: Float64Array,
  legRates: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_hlv_fuel_plan_typed', [
    capacity,
    rob,
    minFrac,
    legStarts,
    legHours,
    legRates,
  ]);
  if (!raw || raw.length < 6) return null;
  return raw;
}

export function wasmXlgEarnedVsPlanned(
  dayOffsets: Float64Array,
  qtys: Float64Array,
  planRate: number,
  total: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_xlg_earned_vs_planned_typed', [
    dayOffsets,
    qtys,
    planRate,
    total,
  ]);
  if (!raw || raw.length !== 5 + dayOffsets.length * 4) return null;
  return raw;
}

export function wasmXlgRateAlarm(avg3: Float64Array, p10: number): Uint8Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint8Array>('analysis_xlg_rate_alarm_typed', [avg3, p10]);
  if (!raw || raw.length !== avg3.length) return null;
  return raw;
}

export function wasmXlgWeeklyReport(
  dayNums: Int32Array,
  qtys: Float64Array,
  prodMins: Float64Array,
  fromDay: number,
  toDay: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_xlg_weekly_report_typed', [
    dayNums,
    qtys,
    prodMins,
    fromDay | 0,
    toDay | 0,
  ]);
  if (!raw || raw.length !== 5) return null;
  return raw;
}

export function wasmHlvLiftRegister(
  dry: Float64Array,
  rig: Float64Array,
  daf: Float64Array,
  cont: Float64Array,
  cap: Float64Array,
  hasSignoff: Uint8Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_hlv_lift_register_typed', [
    dry,
    rig,
    daf,
    cont,
    cap,
    hasSignoff,
  ]);
  if (!raw || raw.length !== dry.length * 4) return null;
  return raw;
}

export function wasmHlvLiftKpis(
  dry: Float64Array,
  doneTimes: Float64Array,
  pilePen: Float64Array,
  pileHours: Float64Array,
  from: number,
  to: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_hlv_lift_kpis_typed', [
    dry,
    doneTimes,
    pilePen,
    pileHours,
    from,
    to,
  ]);
  if (!raw || raw.length !== 7) return null;
  return raw;
}

export function wasmPlvLayLog(
  days: Int32Array,
  shifts: Uint8Array,
  joints: Float64Array,
  repCounts: Uint32Array,
  jointLen: number,
  fromDay: number,
  toDay: number,
  plan: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_plv_lay_log_typed', [
    days,
    shifts,
    joints,
    repCounts,
    jointLen,
    fromDay,
    toDay,
    plan,
  ]);
  if (!raw || raw.length < 5) return null;
  return raw;
}

export function wasmPlvCloseOut(
  lineJoints: Float64Array,
  lineJointLen: Float64Array,
  lineLayHours: Float64Array,
  shiftLine: Uint32Array,
  shiftDay: Int32Array,
  shiftJoints: Float64Array,
  shiftReps: Uint32Array,
  shiftAnchors: Float64Array,
  threshold: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_plv_close_out_typed', [
    lineJoints,
    lineJointLen,
    lineLayHours,
    shiftLine,
    shiftDay,
    shiftJoints,
    shiftReps,
    shiftAnchors,
    threshold,
  ]);
  if (!raw || raw.length !== (lineJoints.length + 1) * 13 + 1) return null;
  return raw;
}

export function wasmPlvDayRate(
  shiftDays: Int32Array,
  shiftJoints: Float64Array,
  logDays: Int32Array,
  logIsPl: Uint8Array,
  logH: Float64Array,
  cycleDays: Int32Array,
  cycleMins: Float64Array,
  targetDay: number,
  plan: number,
  target: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_plv_day_rate_typed', [
    shiftDays,
    shiftJoints,
    logDays,
    logIsPl,
    logH,
    cycleDays,
    cycleMins,
    targetDay | 0,
    plan,
    target,
  ]);
  if (!raw || raw.length !== 7) return null;
  return raw;
}

export function wasmFieldDowntimeSummary(
  vesselIds: Uint32Array,
  dayIds: Int32Array,
  mins: Float64Array,
  groupCodes: Uint8Array,
  weatherCodes: Uint8Array,
  criticalFlags: Uint8Array,
  vesselCal: Float64Array,
  vesselRep: Float64Array,
  nVessels: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_field_downtime_summary_typed', [
    vesselIds,
    dayIds,
    mins,
    groupCodes,
    weatherCodes,
    criticalFlags,
    vesselCal,
    vesselRep,
    nVessels >>> 0,
  ]);
  if (!raw || raw.length < (nVessels >>> 0) * 20) return null;
  return raw;
}

export function wasmFieldPobCapacity(
  vesselIds: Uint32Array,
  groupIds: Uint32Array,
  beds: Float64Array,
  nVessels: number,
  nGroups: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_field_pob_capacity_typed', [
    vesselIds,
    groupIds,
    beds,
    nVessels >>> 0,
    nGroups >>> 0,
  ]);
  if (!raw || raw.length !== 5 + (nVessels >>> 0) * (4 + (nGroups >>> 0))) return null;
  return raw;
}

export function wasmFieldPobForecast(
  startPob: Float64Array,
  beds: Float64Array,
  moveVessel: Uint32Array,
  moveDay: Int32Array,
  moveIn: Float64Array,
  moveOut: Float64Array,
  nVessels: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_field_pob_forecast_typed', [
    startPob,
    beds,
    moveVessel,
    moveDay,
    moveIn,
    moveOut,
    nVessels >>> 0,
  ]);
  if (!raw || raw.length < (nVessels >>> 0)) return null;
  return raw;
}

export function wasmFieldPobCertChecks(
  personIds: Uint32Array,
  vesselIds: Uint32Array,
  bosietDays: Int32Array,
  medicalDays: Int32Array,
  refDay: number,
  limDay: number,
): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_field_pob_cert_checks_typed', [
    personIds,
    vesselIds,
    bosietDays,
    medicalDays,
    refDay | 0,
    limDay | 0,
  ]);
  if (!raw || raw.length < 3) return null;
  return raw;
}

export function wasmCdRiskPdates(
  samples: Float64Array,
  requiredDay: number,
  pValues: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_cd_risk_pdates_typed', [
    samples,
    requiredDay,
    pValues,
  ]);
  if (!raw || raw.length !== 2 + pValues.length) return null;
  return raw;
}

export function wasmCdRiskLdExposure(
  reqDays: Float64Array,
  fcDays: Float64Array,
  p80Days: Float64Array,
  rate: number,
  hasCap: boolean,
  capPct: number,
  capOf: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_cd_risk_ld_exposure_typed', [
    reqDays,
    fcDays,
    p80Days,
    rate,
    hasCap ? 1 : 0,
    capPct,
    capOf,
  ]);
  if (!raw || raw.length !== 4 + reqDays.length * 4) return null;
  return raw;
}

export function wasmCdRiskEotTracker(
  firstDays: Int32Array,
  notifiedDays: Int32Array,
  noticedDays: Int32Array,
  notifyDays: number,
  noticeDays: number,
  dataDate: number,
): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_cd_risk_eot_tracker_typed', [
    firstDays,
    notifiedDays,
    noticedDays,
    notifyDays | 0,
    noticeDays | 0,
    dataDate | 0,
  ]);
  if (!raw || raw.length !== firstDays.length * 4) return null;
  return raw;
}

export function wasmAliceCheckGroup(
  nNodes: number,
  startNodes: Uint32Array,
  edgeU: Uint32Array,
  edgeV: Uint32Array,
): Uint32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint32Array>('analysis_alice_check_group_typed', [
    nNodes >>> 0,
    startNodes,
    edgeU,
    edgeV,
  ]);
  return raw || null;
}

export function wasmAliceSpanningForest(
  nNodes: number,
  startNodes: Uint32Array,
  edgeU: Uint32Array,
  edgeV: Uint32Array,
  useRandom: boolean,
  seed: number,
): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_alice_spanning_forest_typed', [
    nNodes >>> 0,
    startNodes,
    edgeU,
    edgeV,
    useRandom ? 1 : 0,
    seed >>> 0,
  ]);
  if (!raw || raw.length !== (nNodes >>> 0) + 1) return null;
  return raw;
}

export function wasmDsvDeriveLog(starts: Float64Array, end: number): Float64Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Float64Array>('analysis_dsv_derive_log_typed', [starts, end]) || null;
}

export function wasmDsvDayCheck(
  starts: Float64Array,
  endRefs: Int32Array,
  end: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Float64Array>('analysis_dsv_day_check_typed', [starts, endRefs, end]) || null;
}

export function wasmDsvBreakdowns(
  starts: Float64Array,
  ends: Float64Array,
  catCodes: Uint8Array,
  platformIds: Uint32Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Float64Array>('analysis_dsv_breakdowns_typed', [starts, ends, catCodes, platformIds]) || null;
}

export function wasmDsvCharterTable(
  starts: Float64Array,
  ends: Float64Array,
  catIds: Uint32Array,
  catShares: Float64Array,
  claimFlags: Uint8Array,
  nCats: number,
  rateDay: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Float64Array>('analysis_dsv_charter_table_typed', [
    starts,
    ends,
    catIds,
    catShares,
    claimFlags,
    nCats >>> 0,
    rateDay,
  ]) || null;
}

export function wasmDsvCharterPeriod(
  starts: Float64Array,
  ends: Float64Array,
  onHire: number,
  offHire: number | null,
): number | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<number>('analysis_dsv_charter_period_typed', [
    starts,
    ends,
    onHire,
    offHire == null ? 0 : 1,
    offHire ?? 0,
  ]);
  return typeof raw === 'number' ? raw : null;
}

export function wasmDsvSpoolStatus(
  spoolKinds: Uint8Array,
  stepSpoolIds: Int32Array,
  stepWeights: Float64Array,
  stepProg14: Float64Array,
  stepAfinish: Float64Array,
  stepFfinish: Float64Array,
  nSpools: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_dsv_spool_status_typed', [
    spoolKinds,
    stepSpoolIds,
    stepWeights,
    stepProg14,
    stepAfinish,
    stepFfinish,
    nSpools >>> 0,
  ]);
  if (!raw || raw.length !== (nSpools >>> 0) * 3) return null;
  return raw;
}

export function wasmDsvTieinCounts(
  spoolKinds: Uint8Array,
  lineIds: Uint32Array,
  upGsk: Uint8Array,
  upToKind: Uint8Array,
  downGsk: Uint8Array,
  downToKind: Uint8Array,
  nLines: number,
): Uint32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint32Array>('analysis_dsv_tiein_counts_typed', [
    spoolKinds,
    lineIds,
    upGsk,
    upToKind,
    downGsk,
    downToKind,
    nLines >>> 0,
  ]);
  if (!raw || raw.length !== 8 + (nLines >>> 0)) return null;
  return raw;
}

export function wasmDsvLiftCheck(
  spoolKinds: Uint8Array,
  dryWeights: Float64Array,
  swl: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_dsv_lift_check_typed', [spoolKinds, dryWeights, swl]);
  if (!raw || raw.length !== 3) return null;
  return raw;
}

export function wasmDsvPunchSummary(
  closedFlags: Uint8Array,
  dueDates: Float64Array,
  dueBy: number,
): Uint32Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Uint32Array>('analysis_dsv_punch_summary_typed', [closedFlags, dueDates, dueBy]) || null;
}

export function wasmCdEdateBatch(epochDays: Int32Array, months: Int32Array): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_cd_edate_batch_typed', [epochDays, months]);
  if (!raw || raw.length !== Math.min(epochDays.length, months.length)) return null;
  return raw;
}

export function wasmCdNtpChain(
  statedDays: Int32Array,
  hasStated: Uint8Array,
  intervals: Int32Array,
): Int32Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Int32Array>('analysis_cd_ntp_chain_typed', [statedDays, hasStated, intervals]) || null;
}

export function wasmCdFromNtp(
  effectiveDay: number,
  months: number,
  firstQty: Int32Array,
  firstRuleDays: Int32Array,
  firstStruck: Uint8Array,
  furtherQty: Int32Array,
  furtherRuleDays: Int32Array,
  furtherStruck: Uint8Array,
  extDays: Int32Array,
  extCd: Uint8Array,
  extApproved: Uint8Array,
): Int32Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Int32Array>('analysis_cd_from_ntp_typed', [
    effectiveDay | 0,
    months | 0,
    firstQty,
    firstRuleDays,
    firstStruck,
    furtherQty,
    furtherRuleDays,
    furtherStruck,
    extDays,
    extCd,
    extApproved,
  ]) || null;
}

export function wasmCdTimeToCd(
  startDays: Int32Array,
  reqDays: Int32Array,
  dataDates: Int32Array,
  hasActual: Uint8Array,
  fcOffsets: Uint32Array,
  fcFinishDays: Int32Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Float64Array>('analysis_cd_time_to_cd_typed', [
    startDays,
    reqDays,
    dataDates,
    hasActual,
    fcOffsets,
    fcFinishDays,
  ]) || null;
}

export function wasmCdRegisterBatch(
  ntpEffDays: Int32Array,
  ntpStatedDays: Int32Array,
  ntpMonths: Int32Array,
  firstSum: Int32Array,
  furtherSum: Int32Array,
  actualCd1: Int32Array,
  fcCd1: Int32Array,
  actualCd2: Int32Array,
  fcCd2: Int32Array,
): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_cd_register_batch_typed', [
    ntpEffDays,
    ntpStatedDays,
    ntpMonths,
    firstSum,
    furtherSum,
    actualCd1,
    fcCd1,
    actualCd2,
    fcCd2,
  ]);
  if (!raw || raw.length !== ntpEffDays.length * 10) return null;
  return raw;
}

export function wasmCdKeyDates(
  chainDays: Int32Array,
  months: Int32Array,
  actualDays: Int32Array,
  fcDays: Int32Array,
): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_cd_key_dates_typed', [chainDays, months, actualDays, fcDays]);
  if (!raw || raw.length !== chainDays.length * 3) return null;
  return raw;
}

export function wasmExcCheckSummary(outcomeCodes: Uint8Array): Uint32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint32Array>('analysis_exc_check_summary_typed', [outcomeCodes]);
  if (!raw || raw.length !== 5) return null;
  return raw;
}

export function wasmExcSubmissionCalendar(
  anchorDays: Int32Array,
  offsets: Int32Array,
  everys: Int32Array,
  hasSubmitted: Uint8Array,
  hasApproved: Uint8Array,
  dataDate: number,
): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_exc_submission_calendar_typed', [
    anchorDays,
    offsets,
    everys,
    hasSubmitted,
    hasApproved,
    dataDate | 0,
  ]);
  if (!raw || raw.length !== anchorDays.length * 3) return null;
  return raw;
}

export function wasmExcLookahead(
  starts: Int32Array,
  finishes: Int32Array,
  cats: Uint8Array,
  doneFlags: Uint8Array,
  earlyFlags: Uint8Array,
  fromDay: number,
  days: number,
): Int32Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Int32Array>('analysis_exc_lookahead_typed', [
    starts,
    finishes,
    cats,
    doneFlags,
    earlyFlags,
    fromDay | 0,
    days | 0,
  ]) || null;
}

export function wasmFieldActualsFromLog(
  rowActIds: Int32Array,
  rowStarts: Float64Array,
  rowEnds: Float64Array,
  rowIsOp: Uint8Array,
  planHours: Float64Array,
  cutoff: number | null,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_field_actuals_from_log_typed', [
    rowActIds,
    rowStarts,
    rowEnds,
    rowIsOp,
    planHours,
    cutoff == null ? 0 : 1,
    cutoff ?? 0,
  ]);
  if (!raw || raw.length !== planHours.length * 5) return null;
  return raw;
}

export function wasmFieldForecastRerun(
  finishMin: number,
  rowConfirmed: Uint8Array,
  rowIsOp: Uint8Array,
  rowRework: Uint8Array,
  rowStarts: Float64Array,
  rowEnds: Float64Array,
  rowUntilMin: Float64Array,
  hasBuffer: boolean,
  bufferRemH: number,
  openOffPath: Uint8Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Float64Array>('analysis_field_forecast_rerun_typed', [
    finishMin,
    rowConfirmed,
    rowIsOp,
    rowRework,
    rowStarts,
    rowEnds,
    rowUntilMin,
    hasBuffer ? 1 : 0,
    bufferRemH,
    openOffPath,
  ]) || null;
}

export function wasmFieldInWindow(
  confirmed: Uint8Array,
  dayNos: Int32Array,
  fromDay: number,
  toDay: number,
): Uint8Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint8Array>('analysis_field_in_window_typed', [
    confirmed,
    dayNos,
    fromDay | 0,
    toDay | 0,
  ]);
  if (!raw || raw.length !== dayNos.length) return null;
  return raw;
}

export function wasmHlvHookupCounts(doneFlags: Uint8Array): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_hlv_hookup_counts_typed', [doneFlags]);
  if (!raw || raw.length !== 3) return null;
  return raw;
}

export function wasmHlvHookupDelays(
  targets: Float64Array,
  doneFlags: Uint8Array,
  cutoffDay: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Float64Array>('analysis_hlv_hookup_delays_typed', [targets, doneFlags, cutoffDay]) || null;
}

export function wasmHlvHookupStepPlan(
  targets: Float64Array,
  doneFlags: Uint8Array,
  cutoffDay: number,
  days: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Float64Array>('analysis_hlv_hookup_step_plan_typed', [
    targets,
    doneFlags,
    cutoffDay,
    days,
  ]) || null;
}

export function wasmHlvHookupRollup(
  barIds: Uint32Array,
  doneFlags: Uint8Array,
  nBars: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_hlv_hookup_rollup_typed', [
    barIds,
    doneFlags,
    nBars >>> 0,
  ]);
  if (!raw || raw.length !== 3 + (nBars >>> 0) * 3) return null;
  return raw;
}

export function wasmFieldPassagePlans(
  stepCounts: Uint32Array,
  doneCounts: Uint32Array,
  cancelledFlags: Uint8Array,
  transitMins: Float64Array,
  leadMin: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_field_passage_plans_typed', [
    stepCounts,
    doneCounts,
    cancelledFlags,
    transitMins,
    leadMin,
  ]);
  if (!raw || raw.length !== 4 + stepCounts.length * 2) return null;
  return raw;
}

export function wasmFieldHandoverLags(
  effectiveDay: number,
  siteMemoDay: number,
  qcMemoDay: number,
): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_field_handover_lags_typed', [
    effectiveDay | 0,
    siteMemoDay | 0,
    qcMemoDay | 0,
  ]);
  if (!raw || raw.length !== 3) return null;
  return raw;
}

export function wasmFieldMwsChain(
  hasCoa: Uint8Array,
  hasRfi: Uint8Array,
  hasInstall: Uint8Array,
  hasPlanned: Uint8Array,
): Uint8Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint8Array>('analysis_field_mws_chain_typed', [
    hasCoa,
    hasRfi,
    hasInstall,
    hasPlanned,
  ]);
  if (!raw || raw.length !== hasCoa.length * 2) return null;
  return raw;
}

export function wasmCdSourceSpread(rowOffsets: Uint32Array, fcDays: Int32Array): Int32Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Int32Array>('analysis_cd_source_spread_typed', [rowOffsets, fcDays]) || null;
}

export function wasmCdDrivingPath(
  finishes: Float64Array,
  predOffsets: Uint32Array,
  predTargets: Uint32Array,
  targetIdx: number,
): Int32Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Int32Array>('analysis_cd_driving_path_typed', [
    finishes,
    predOffsets,
    predTargets,
    targetIdx >>> 0,
  ]) || null;
}

export function wasmCdSeasonalInside(
  reqMmdd: Uint32Array,
  fromMmdd: number,
  toMmdd: number,
): Uint8Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint8Array>('analysis_cd_seasonal_inside_typed', [
    reqMmdd,
    fromMmdd >>> 0,
    toMmdd >>> 0,
  ]);
  if (!raw || raw.length !== reqMmdd.length) return null;
  return raw;
}

export function wasmRateToDuration(
  km: number,
  jointM: number,
  rateVal: number,
  rateBasisCode: number,
  u: number,
  hasCross: boolean,
  crossVal: number,
  crossBasisCode: number,
  p10: number,
  p90: number,
  hasHeld: boolean,
  heldDays: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_rate_to_duration_typed', [
    km,
    jointM,
    rateVal,
    rateBasisCode & 0xff,
    u,
    hasCross ? 1 : 0,
    crossVal,
    crossBasisCode & 0xff,
    p10,
    p90,
    hasHeld ? 1 : 0,
    heldDays,
  ]);
  if (!raw || raw.length !== 10) return null;
  return raw;
}

export function wasmRateSpiderFeed(joints: number, dayRate: number): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_rate_spider_feed_typed', [joints, dayRate]);
  if (!raw || raw.length !== 4) return null;
  return raw;
}

export function wasmRateAirlFeed(
  joints: number,
  dayRate: number,
  factor: number,
  firstN: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_rate_airl_feed_typed', [joints, dayRate, factor, firstN]);
  if (!raw || raw.length !== 3) return null;
  return raw;
}

export function wasmRateRiskFeed(
  joints: number,
  p10: number,
  p50: number,
  p90: number,
  weatherOn: boolean,
  u: number,
  uFree: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_rate_risk_feed_typed', [
    joints,
    p10,
    p50,
    p90,
    weatherOn ? 1 : 0,
    u,
    uFree,
  ]);
  if (!raw || raw.length !== 3) return null;
  return raw;
}

export function wasmRateToDurationBatch(
  kms: Float64Array,
  jointMs: Float64Array,
  rateVals: Float64Array,
  rateBasisCodes: Uint8Array,
  us: Float64Array,
  crossVals: Float64Array,
  crossBasisCodes: Uint8Array,
  p10s: Float64Array,
  p90s: Float64Array,
  heldDays: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_rate_to_duration_batch_typed', [
    kms,
    jointMs,
    rateVals,
    rateBasisCodes,
    us,
    crossVals,
    crossBasisCodes,
    p10s,
    p90s,
    heldDays,
  ]);
  if (!raw || raw.length !== kms.length * 10) return null;
  return raw;
}

export function wasmRateBenchmark(
  aVals: Float64Array,
  bVals: Float64Array,
  sameBasis: Uint8Array,
  factorVals: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_rate_benchmark_typed', [
    aVals,
    bVals,
    sameBasis,
    factorVals,
  ]);
  if (!raw || raw.length !== aVals.length * 3) return null;
  return raw;
}

export function wasmRateTenderEstimate(
  jointM: number,
  perProdH: number,
  learn: number,
  firstN: number,
  startEndD: number,
  dayRateK: number,
  p50: number,
  lineAvgs: Float64Array,
  lineKms: Float64Array,
  lineProdHd: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_rate_tender_estimate_typed', [
    jointM,
    perProdH,
    learn,
    firstN,
    startEndD,
    dayRateK,
    p50,
    lineAvgs,
    lineKms,
    lineProdHd,
  ]);
  if (!raw || raw.length !== 6 + lineKms.length * 6) return null;
  return raw;
}

export function wasmGanttDailySumSeries(
  usageFlat: Float64Array,
  nRes: number,
  win: number,
  isHours: boolean,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_gantt_daily_sum_series_typed', [
    usageFlat,
    nRes >>> 0,
    win >>> 0,
    isHours ? 1 : 0,
  ]);
  if (!raw || raw.length !== (win >>> 0)) return null;
  return raw;
}

export function wasmGanttBucketize(
  series: Float64Array,
  cap: number,
  bucketMode: number,
  day0Ms: number,
  isHours: boolean,
): Float64Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Float64Array>('analysis_gantt_bucketize_typed', [
    series,
    cap,
    bucketMode & 0xff,
    day0Ms,
    isHours ? 1 : 0,
  ]) || null;
}

export function wasmGanttDepartments(
  resDeptIds: Uint32Array,
  resRates: Float64Array,
  nDepts: number,
  actDurs: Float64Array,
  actHpds: Float64Array,
  actStarts: Float64Array,
  actFinishes: Float64Array,
  reqActIds: Uint32Array,
  reqResIds: Uint32Array,
  reqUnits: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_gantt_departments_typed', [
    resDeptIds,
    resRates,
    nDepts >>> 0,
    actDurs,
    actHpds,
    actStarts,
    actFinishes,
    reqActIds,
    reqResIds,
    reqUnits,
  ]);
  if (!raw || raw.length !== (nDepts >>> 0) * 5 + 1) return null;
  return raw;
}

export function wasmGanttEvaPanel(
  actStarts: Float64Array,
  actFinishes: Float64Array,
  actBacs: Float64Array,
  actPcts: Float64Array,
  dataDate: number,
  makespan: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Float64Array>('analysis_gantt_eva_panel_typed', [
    actStarts,
    actFinishes,
    actBacs,
    actPcts,
    dataDate | 0,
    makespan,
  ]) || null;
}

// =========================================================================
// Wave 13 WASM Bridge Functions (14 engines)
// =========================================================================

export function wasmStdCoreClassRollup(clsCodes: Int32Array, mins: Float64Array): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_std_core_class_rollup_typed', [clsCodes, mins]);
  return raw && raw.length === 7 ? raw : null;
}

export function wasmStdCoreOpMinutes(
  matched: Uint8Array,
  fromMinDay: Float64Array,
  rowMins: Float64Array,
  winFrom: number,
  winTo: number,
): number | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<number>('analysis_std_core_op_minutes_typed', [
    matched, fromMinDay, rowMins, winFrom, winTo,
  ]);
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
}

export function wasmStdCoreDayCheck(
  streamIds: Uint32Array,
  starts: Float64Array,
  ends: Float64Array,
  nStreams: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_std_core_day_check_typed', [
    streamIds, starts, ends, nStreams >>> 0,
  ]);
  return raw && raw.length === (nStreams >>> 0) * 3 ? raw : null;
}

export function wasmStdCoreLedger(
  opening: number,
  received: number,
  transferred: number,
  used: number,
  last7: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_std_core_ledger_typed', [
    opening, received, transferred, used, last7,
  ]);
  return raw && raw.length === 2 ? raw : null;
}

export function wasmStdCoreToDate(
  values: Float64Array,
  nDays: number,
  nKeys: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_std_core_to_date_typed', [
    values, nDays >>> 0, nKeys >>> 0,
  ]);
  return raw && raw.length === (nDays >>> 0) * (nKeys >>> 0) * 3 ? raw : null;
}

export function wasmRulesApplyRiskRun(
  remDays: Float64Array,
  reqDays: Float64Array,
  d0: number,
  iterations: number,
  seed: number,
  spreadMin: number,
  spreadMax: number,
  pVals: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Float64Array>('analysis_rules_apply_risk_run_typed', [
    remDays, reqDays, d0, iterations >>> 0, seed | 0, spreadMin, spreadMax, pVals,
  ]) || null;
}

export function wasmRulesApplyLdTotal(
  days: Float64Array,
  rate: number,
  hasCap: boolean,
  capVal: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_rules_apply_ld_total_typed', [
    days, rate, hasCap ? 1 : 0, capVal,
  ]);
  return raw && raw.length === days.length + 2 ? raw : null;
}

export function wasmRulesApplyEvalCdChecks(
  kind: number,
  reqDays: Int32Array,
  otherDays: Int32Array,
  hasOther: Uint8Array,
  limit: number,
  dataDate: number,
): Int32Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Int32Array>('analysis_rules_apply_eval_cd_checks_typed', [
    kind & 0xff, reqDays, otherDays, hasOther, limit, dataDate | 0,
  ]) || null;
}

export function wasmRulesStdSemverCmpBatch(
  aMaj: Int32Array,
  aMin: Int32Array,
  aPat: Int32Array,
  aRel: Uint8Array,
  bMaj: Int32Array,
  bMin: Int32Array,
  bPat: Int32Array,
  bRel: Uint8Array,
): Int32Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Int32Array>('analysis_rules_std_semver_cmp_batch_typed', [
    aMaj, aMin, aPat, aRel, bMaj, bMin, bPat, bRel,
  ]) || null;
}

export function wasmRulesStdSectionCounts(secIds: Uint8Array, nSecs: number): Uint32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint32Array>('analysis_rules_std_section_counts_typed', [secIds, nSecs >>> 0]);
  return raw && raw.length === (nSecs >>> 0) ? raw : null;
}

export function wasmRulesStdValidateBatch(
  valNums: Float64Array,
  hasNumRange: Uint8Array,
  rangeLo: Float64Array,
  rangeHi: Float64Array,
  enumOk: Uint8Array,
  hasDraft: Uint8Array,
  hasClause: Uint8Array,
): Uint8Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint8Array>('analysis_rules_std_validate_batch_typed', [
    valNums, hasNumRange, rangeLo, rangeHi, enumOk, hasDraft, hasClause,
  ]);
  return raw && raw.length === valNums.length ? raw : null;
}

export function wasmRulesStdKmQtyBatch(kms: Float64Array, roundUp: boolean): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_rules_std_km_qty_batch_typed', [kms, roundUp ? 1 : 0]);
  return raw && raw.length === kms.length ? raw : null;
}

export function wasmP6EditCriticalPath(
  nActs: number,
  targetIdx: number,
  mode: number,
  maxPaths: number,
  dur: Float64Array,
  es: Float64Array,
  ef: Float64Array,
  tf: Float64Array,
  predOffsets: Uint32Array,
  predIds: Uint32Array,
  predLags: Float64Array,
  succOffsets: Uint32Array,
  succIds: Uint32Array,
  succLags: Float64Array,
  resOffsets: Uint32Array,
  resIds: Uint32Array,
): Uint8Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint8Array>('analysis_p6_edit_critical_path_typed', [
    nActs >>> 0, targetIdx >>> 0, mode & 0xff, maxPaths >>> 0,
    dur, es, ef, tf,
    predOffsets, predIds, predLags,
    succOffsets, succIds, succLags,
    resOffsets, resIds,
  ]);
  return raw && raw.length === (nActs >>> 0) ? raw : null;
}

export function wasmP6EditDissolveBridge(
  predIds: Uint32Array,
  predTypes: Uint8Array,
  predLags: Float64Array,
  succIds: Uint32Array,
  succTypes: Uint8Array,
  succLags: Float64Array,
  retainLag: boolean,
): Float64Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Float64Array>('analysis_p6_edit_dissolve_bridge_typed', [
    predIds, predTypes, predLags, succIds, succTypes, succLags, retainLag ? 1 : 0,
  ]) || null;
}

export function wasmXlgBookRipple(
  beforeV: Uint32Array,
  beforeS: Int32Array,
  beforeE: Int32Array,
  afterIdx: Int32Array,
  afterV: Uint32Array,
  afterS: Int32Array,
  afterE: Int32Array,
  nVessels: number,
): Int32Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Int32Array>('analysis_xlg_book_ripple_typed', [
    beforeV, beforeS, beforeE, afterIdx, afterV, afterS, afterE, nVessels >>> 0,
  ]) || null;
}

export function wasmXlgBookRevisionCompare(
  baseKeys: Uint32Array,
  baseS: Int32Array,
  baseE: Int32Array,
  cmpKeys: Uint32Array,
  cmpS: Int32Array,
  cmpE: Int32Array,
  nKeys: number,
): Int32Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Int32Array>('analysis_xlg_book_revision_compare_typed', [
    baseKeys, baseS, baseE, cmpKeys, cmpS, cmpE, nKeys >>> 0,
  ]) || null;
}

export function wasmGanttFreeFloats(
  nActs: number,
  es: Float64Array,
  ef: Float64Array,
  tf: Float64Array,
  actCal: Uint32Array,
  calOffsets: Uint32Array,
  calWdBefore: Int32Array,
  linkSucc: Uint32Array,
  linkPred: Uint32Array,
  linkType: Uint8Array,
  linkLag: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_gantt_free_floats_typed', [
    nActs >>> 0, es, ef, tf, actCal, calOffsets, calWdBefore,
    linkSucc, linkPred, linkType, linkLag,
  ]);
  return raw && raw.length === (nActs >>> 0) ? raw : null;
}

export function wasmGanttSplitGaps(
  isWork: Uint8Array,
  week: Uint8Array,
  horizon: number,
  day0: number,
  s: number,
  f: number,
  minGapH: number,
): Int32Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Int32Array>('analysis_gantt_split_gaps_typed', [
    isWork, week, horizon >>> 0, day0 >>> 0, s, f, minGapH,
  ]) || null;
}

export function wasmGanttResourceDeps(
  nActs: number,
  nRes: number,
  usageStride: number,
  evAct: Uint32Array,
  evStart: Int32Array,
  evPrecStart: Int32Array,
  evDelayed: Float64Array,
  resS: Float64Array,
  resF: Float64Array,
  actReqOffsets: Uint32Array,
  actReqRes: Uint32Array,
  actReqQty: Float64Array,
  resCaps: Float64Array,
  usageFlat: Float64Array,
  actCal: Uint32Array,
  calOffsets: Uint32Array,
  calIsWork: Uint8Array,
): Uint32Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Uint32Array>('analysis_gantt_resource_deps_typed', [
    nActs >>> 0, nRes >>> 0, usageStride >>> 0,
    evAct, evStart, evPrecStart, evDelayed,
    resS, resF, actReqOffsets, actReqRes, actReqQty, resCaps, usageFlat,
    actCal, calOffsets, calIsWork,
  ]) || null;
}

export function wasmGanttNonWorkBands(
  isWork: Uint8Array,
  week: Uint8Array,
  horizon: number,
  day0: number,
  win: number,
  ppd: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Float64Array>('analysis_gantt_non_work_bands_typed', [
    isWork, week, horizon >>> 0, day0 >>> 0, win >>> 0, ppd,
  ]) || null;
}

export function wasmGanttProjectMonths(day0UtcDay: number, ts: Int32Array): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_gantt_project_months_typed', [day0UtcDay | 0, ts]);
  return raw && raw.length === ts.length ? raw : null;
}

export function wasmGanttAlignDays(
  day0UtcDay: number,
  ts: Int32Array,
  mode: number,
  hi: boolean,
): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_gantt_align_days_typed', [
    day0UtcDay | 0, ts, mode & 0xff, hi ? 1 : 0,
  ]);
  return raw && raw.length === ts.length ? raw : null;
}

export function wasmRegisterMapEvalRows(
  probVal: Float64Array,
  probIsPct: Uint8Array,
  hasTitle: Uint8Array,
  hasProbText: Uint8Array,
  oVal: Float64Array,
  mlVal: Float64Array,
  pVal: Float64Array,
  hasMlText: Uint8Array,
  hasActs: Uint8Array,
  ranged: boolean,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_register_map_eval_rows_typed', [
    probVal, probIsPct, hasTitle, hasProbText,
    oVal, mlVal, pVal, hasMlText, hasActs, ranged ? 1 : 0,
  ]);
  return raw && raw.length === 1 + probVal.length * 6 ? raw : null;
}

export function wasmProgressEffectiveBatch(
  status: Uint8Array,
  pctType: Uint8Array,
  origDur: Float64Array,
  durForRem: Float64Array,
  remDur: Float64Array,
  phys: Float64Array,
  explicitPct: Float64Array,
  budgetedUnits: Float64Array,
  actualUnits: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_progress_effective_batch_typed', [
    status, pctType, origDur, durForRem, remDur, phys, explicitPct, budgetedUnits, actualUnits,
  ]);
  return raw && raw.length === status.length * 2 ? raw : null;
}

export function wasmProgressApplyBatch(
  curStatus: Uint8Array,
  pctType: Uint8Array,
  actDur: Float64Array,
  curPct: Float64Array,
  curRem: Float64Array,
  budgetedUnits: Float64Array,
  actStart: Float64Array,
  actFinish: Float64Array,
  fallbackStart: Float64Array,
  patchStatus: Uint8Array,
  patchPct: Float64Array,
  patchRem: Float64Array,
  patchUnits: Float64Array,
  patchActStart: Float64Array,
  patchActFinish: Float64Array,
  patchActCost: Float64Array,
  dataDate: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_progress_apply_batch_typed', [
    curStatus, pctType, actDur, curPct, curRem, budgetedUnits,
    actStart, actFinish, fallbackStart, patchStatus, patchPct,
    patchRem, patchUnits, patchActStart, patchActFinish, patchActCost,
    dataDate,
  ]);
  return raw && raw.length === curStatus.length * 9 ? raw : null;
}

export function wasmP6ProgressLinePoints(
  es: Float64Array,
  ef: Float64Array,
  isComplete: Uint8Array,
  pctComplete: Float64Array,
  dataDate: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_p6_progress_line_points_typed', [
    es, ef, isComplete, pctComplete, dataDate,
  ]);
  return raw && raw.length === es.length * 2 ? raw : null;
}

export function wasmP6SpotlightActivities(
  es: Float64Array,
  ef: Float64Array,
  startDay: number,
  endDay: number,
): Uint32Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Uint32Array>('analysis_p6_spotlight_activities_typed', [
    es, ef, startDay, endDay,
  ]) || null;
}

export function wasmP6PreviewUpdateProgress(
  inScope: Uint8Array,
  dur: Float64Array,
  es: Float64Array,
  ef: Float64Array,
  status: Uint8Array,
  expectedFinish: Float64Array,
  existingStart: Float64Array,
  targetDd: number,
  honourExpectedFinish: boolean,
): Float64Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Float64Array>('analysis_p6_preview_update_progress_typed', [
    inScope, dur, es, ef, status, expectedFinish, existingStart,
    targetDd, honourExpectedFinish ? 1 : 0,
  ]) || null;
}

export function wasmP6RecalcAsgCosts(
  bud: Float64Array,
  act: Float64Array,
  rem: Float64Array,
  effRate: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_p6_recalc_asg_costs_typed', [
    bud, act, rem, effRate,
  ]);
  return raw && raw.length === bud.length * 3 ? raw : null;
}

export function wasmP6DatesProjectFinish(
  af: Float64Array,
  ef: Float64Array,
  rf: Float64Array,
  baseMs: number,
): number | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<number>('analysis_p6_dates_project_finish_typed', [af, ef, rf, baseMs]);
  return typeof raw === 'number' ? raw : null;
}

export function wasmP6DatesDayBatch(ms: Float64Array, finishFlags: Uint8Array): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_p6_dates_day_batch_typed', [ms, finishFlags]);
  return raw && raw.length === ms.length ? raw : null;
}

export function wasmP6DatesDeltaBatch(
  p6Ms: Float64Array,
  engMs: Float64Array,
  isMinute: Uint8Array,
  finishFlags: Uint8Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_p6_dates_delta_batch_typed', [
    p6Ms, engMs, isMinute, finishFlags,
  ]);
  return raw && raw.length === p6Ms.length * 2 ? raw : null;
}

export function wasmStdPlvProduction(
  laidBefore: number,
  jointDm: number,
  shiftJoints: Float64Array,
  shiftMins: Float64Array,
  shiftFjc: Float64Array,
  shiftNdt: Float64Array,
  shiftAcc: Float64Array,
  shiftRep: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_std_plv_production_typed', [
    laidBefore, jointDm, shiftJoints, shiftMins, shiftFjc, shiftNdt, shiftAcc, shiftRep,
  ]);
  return raw && raw.length === shiftJoints.length * 5 + 10 ? raw : null;
}

export function wasmStdPlvLineQuantity(
  jointDm: number,
  joints: Float64Array,
  laidJ: Float64Array,
  repairs: Float64Array,
  layMin: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_std_plv_line_quantity_typed', [
    jointDm, joints, laidJ, repairs, layMin,
  ]);
  return raw && raw.length === joints.length * 6 + 8 ? raw : null;
}

export function wasmStdPlvBalanceDays(balance: number, avg7: number, cutoffMin: number): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_std_plv_balance_days_typed', [balance, avg7, cutoffMin]);
  return raw && raw.length === 2 ? raw : null;
}

export function wasmStdPlvSpecialOps(
  isAr: Uint8Array,
  abandonMin: Float64Array,
  recoverMin: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_std_plv_special_ops_typed', [
    isAr, abandonMin, recoverMin,
  ]);
  return raw && raw.length === isAr.length ? raw : null;
}

export function wasmStdHlvLiftRegister(
  dry: Float64Array,
  rig: Float64Array,
  daf: Float64Array,
  cont: Float64Array,
  cap: Float64Array,
  statusSet: Uint8Array,
  hasCoa: Uint8Array,
  setMin: Float64Array,
  flagAt: number,
  fromMin: number,
  toMin: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_std_hlv_lift_register_typed', [
    dry, rig, daf, cont, cap, statusSet, hasCoa, setMin, flagAt, fromMin, toMin,
  ]);
  return raw && raw.length === dry.length * 4 + 3 ? raw : null;
}

export function wasmStdHlvPileRegister(stepCodes: Uint8Array, nPiles: number): Uint32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint32Array>('analysis_std_hlv_pile_register_typed', [stepCodes, nPiles >>> 0]);
  return raw && raw.length === 18 ? raw : null;
}

export function wasmStdHlvHookup(
  items: Float64Array,
  fitup: Float64Array,
  weld: Float64Array,
  visual: Float64Array,
  ndt: Float64Array,
  paint: Float64Array,
  otherDone: Float64Array,
  otherAppl: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_std_hlv_hookup_typed', [
    items, fitup, weld, visual, ndt, paint, otherDone, otherAppl,
  ]);
  return raw && raw.length === items.length * 4 ? raw : null;
}

export function wasmStdHlvWeightedWbs(
  jacketPts: Float64Array,
  piles: Float64Array,
  topside: Float64Array,
  platformPts: number,
  pilePts: number,
  maxPiles: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_std_hlv_weighted_wbs_typed', [
    jacketPts, piles, topside, platformPts, pilePts, maxPiles,
  ]);
  return raw && raw.length === jacketPts.length * 3 + 3 ? raw : null;
}

export function wasmStdHlvLimitWindows(
  hs: Float64Array,
  wind: Float64Array,
  curr: Float64Array,
  limHs: number,
  limWind: number,
  limCurr: number,
): Uint32Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Uint32Array>('analysis_std_hlv_limit_windows_typed', [
    hs, wind, curr, limHs, limWind, limCurr,
  ]) || null;
}

export function wasmStdHlvDowntimeFlags(
  isDowntime: Uint8Array,
  isWx: Uint8Array,
  isCritical: Uint8Array,
  wxAgreed: Uint8Array,
  mins: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_std_hlv_downtime_flags_typed', [
    isDowntime, isWx, isCritical, wxAgreed, mins,
  ]);
  return raw && raw.length === 7 ? raw : null;
}

export function wasmStdDsvDiveLog(
  ls: Float64Array,
  rb: Float64Array,
  lb: Float64Array,
  rs: Float64Array,
  depth: Float64Array,
  isSurd: Uint8Array,
  diverIds: Uint32Array,
  standbyIds: Uint32Array,
  nDivers: number,
  surdMin: number,
  minIntervalMin: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_std_dsv_dive_log_typed', [
    ls, rb, lb, rs, depth, isSurd, diverIds, standbyIds, nDivers >>> 0, surdMin, minIntervalMin,
  ]);
  return raw && raw.length === ls.length * 4 + (nDivers >>> 0) * 6 + 7 ? raw : null;
}

export function wasmStdDsvSpoolProgress(
  newC: Float64Array,
  instC: Float64Array,
  remC: Float64Array,
  remdC: Float64Array,
  weight: Float64Array,
  pct: Float64Array,
  punch: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_std_dsv_spool_progress_typed', [
    newC, instC, remC, remdC, weight, pct, punch,
  ]);
  return raw && raw.length === newC.length * 2 + 8 ? raw : null;
}

export function wasmStdDsvSimopsConflicts(
  diveZone: Uint32Array,
  diveFrom: Float64Array,
  diveTo: Float64Array,
  otherZone: Uint32Array,
  otherUnit: Uint32Array,
  otherFrom: Float64Array,
  otherTo: Float64Array,
  ruleZone: Uint32Array,
  exclOffsets: Uint32Array,
  exclUnits: Uint32Array,
): Uint32Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Uint32Array>('analysis_std_dsv_simops_conflicts_typed', [
    diveZone, diveFrom, diveTo, otherZone, otherUnit, otherFrom, otherTo,
    ruleZone, exclOffsets, exclUnits,
  ]) || null;
}

// =========================================================================
// Wave 14 (16 engines -> 97 total)
// =========================================================================

export function wasmTimecostAccelPriceCuts(
  actCut: Float64Array,
  optOffsets: Uint32Array,
  optCap: Float64Array,
  optModeStep: Uint8Array,
  optTotal: Float64Array,
  optSlope: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_timecost_accel_price_cuts_typed', [
    actCut, optOffsets, optCap, optModeStep, optTotal, optSlope,
  ]);
  return raw && raw.length === actCut.length * 3 + 1 ? raw : null;
}

export function wasmTimecostAccelSnapPicks(
  caps: Float64Array,
  pickOn: Uint8Array,
  pickCut: Float64Array,
  optOffsets: Uint32Array,
  optCap: Float64Array,
  stepMode: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_timecost_accel_snap_picks_typed', [
    caps, pickOn, pickCut, optOffsets, optCap, stepMode & 0xff,
  ]);
  return raw && raw.length === caps.length ? raw : null;
}

export function wasmQualityCleanseRankCands(
  n: number,
  live: Uint8Array,
  es: Float64Array,
  ef: Float64Array,
  wbsId: Uint32Array,
  wbs1Id: Uint32Array,
  reachOff: Uint32Array,
  reachTo: Uint32Array,
  haveOff: Uint32Array,
  haveTo: Uint32Array,
  queryIdx: Uint32Array,
  isSuccMode: number,
  exclId: number,
  candN: number,
): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_quality_cleanse_rank_cands_typed', [
    n >>> 0, live, es, ef, wbsId, wbs1Id, reachOff, reachTo, haveOff, haveTo,
    queryIdx, isSuccMode & 0xff, exclId | 0, candN >>> 0,
  ]);
  return raw && raw.length === queryIdx.length * (candN >>> 0) ? raw : null;
}

export function wasmReportMovement(priorFinish: Float64Array, finish: Float64Array, priorFloat: Float64Array, float: Float64Array): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_report_movement', [priorFinish, finish, priorFloat, float]);
  return raw?.length === priorFinish.length * 2 ? raw : null;
}

export function wasmReportsPortfolioScoreSub(
  findStatus: Uint8Array,
  findCatMask: Uint8Array,
  findIsHard: Uint8Array,
  catMins: Float64Array,
  minScore: number,
  score: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_reports_portfolio_score_sub_typed', [
    findStatus, findCatMask, findIsHard, catMins, minScore, score,
  ]);
  return raw && raw.length === 8 ? raw : null;
}

export function wasmReportsPortfolioTopRisks(
  isClosed: Uint8Array,
  scores: Float64Array,
  threshold: number,
): Uint32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint32Array>('analysis_reports_portfolio_top_risks_typed', [
    isClosed, scores, threshold,
  ]);
  return raw && raw.length === 2 ? raw : null;
}

export function wasmHandoverDelaySplit(
  evParty: Uint8Array,
  evConcurrent: Uint8Array,
  evImpact: Float64Array,
  evalFinishWd: number,
  baselineWd: number,
  abCompletionWd: number,
  eotAwarded: number,
  baseTargetWd: number,
  ldPerDay: number,
  ldCap: number,
  grossLdExposure: number,
  dailyIndirectCost: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_handover_delay_split_typed', [
    evParty, evConcurrent, evImpact, evalFinishWd, baselineWd, abCompletionWd,
    eotAwarded, baseTargetWd, ldPerDay, ldCap, grossLdExposure, dailyIndirectCost,
  ]);
  return raw && raw.length === 15 ? raw : null;
}

export function wasmSimpleBriefKpis(
  costs: Float64Array,
  pcts: Float64Array,
  actualCosts: Float64Array,
  blStarts: Float64Array,
  blFinishes: Float64Array,
  schedStarts: Float64Array,
  schedFinishes: Float64Array,
  tfs: Float64Array,
  dd: number,
  makespanFinishDay: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_simple_brief_kpis_typed', [
    costs, pcts, actualCosts, blStarts, blFinishes, schedStarts, schedFinishes,
    tfs, dd, makespanFinishDay,
  ]);
  return raw && raw.length === 15 ? raw : null;
}

export function wasmSimpleBriefScurve(
  costs: Float64Array,
  durs: Float64Array,
  pcts: Float64Array,
  starts: Float64Array,
  finishes: Float64Array,
  dd: number,
  span: number,
  pointsCount: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_simple_brief_scurve_typed', [
    costs, durs, pcts, starts, finishes, dd, span, pointsCount >>> 0,
  ]);
  return raw && raw.length === ((pointsCount >>> 0) + 1) * 3 ? raw : null;
}

export function wasmForensicsMonthlyMetrics(
  isLoe: Uint8Array,
  inBase: Uint8Array,
  mileKind: Uint8Array,
  started: Uint8Array,
  done: Uint8Array,
  underway: Uint8Array,
  blStartDay: Int32Array,
  blFinDay: Int32Array,
  curTf: Float64Array,
  baseDur: Float64Array,
  curSpan: Float64Array,
  fromDay: number,
  toDay: number,
  nearWd: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_forensics_monthly_metrics_typed', [
    isLoe, inBase, mileKind, started, done, underway, blStartDay, blFinDay,
    curTf, baseDur, curSpan, fromDay | 0, toDay | 0, nearWd,
  ]);
  return raw && raw.length === 21 ? raw : null;
}

export function wasmForensicsDiffMatch(
  aId: Uint32Array,
  bId: Uint32Array,
  aNw: Uint32Array,
  bNw: Uint32Array,
): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_forensics_diff_match_typed', [
    aId, bId, aNw, bNw,
  ]);
  return raw && raw.length === aId.length ? raw : null;
}

export function wasmForensicsDiffNumeric(
  durA: Float64Array,
  durB: Float64Array,
  remA: Float64Array,
  remB: Float64Array,
  tfA: Float64Array,
  tfB: Float64Array,
  activeA: Uint8Array,
  activeB: Uint8Array,
  isLoeBoth: Uint8Array,
): Uint8Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint8Array>('analysis_forensics_diff_numeric_typed', [
    durA, durB, remA, remB, tfA, tfB, activeA, activeB, isLoeBoth,
  ]);
  return raw && raw.length === durA.length ? raw : null;
}

export function wasmQualityRibbonScores(
  results: Uint8Array,
  nRows: number,
  nCols: number,
): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_quality_ribbon_scores_typed', [
    results, nRows >>> 0, nCols >>> 0,
  ]);
  return raw && raw.length === (nCols >>> 0) * 6 ? raw : null;
}

export function wasmQualityRibbonOrder(
  ranks: Uint8Array,
  nums: Float64Array,
): Uint32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint32Array>('analysis_quality_ribbon_order_typed', [
    ranks, nums,
  ]);
  return raw && raw.length === ranks.length ? raw : null;
}

export function wasmForensicsEotAddWdBatch(
  startDays: Int32Array,
  deltas: Int32Array,
  weekMask: number,
  offDays: Int32Array,
  onDays: Int32Array,
): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_forensics_eot_add_wd_batch_typed', [
    startDays, deltas, weekMask & 0xff, offDays, onDays,
  ]);
  return raw && raw.length === startDays.length ? raw : null;
}

export function wasmForensicsEotWdBetweenBatch(
  aDays: Int32Array,
  bDays: Int32Array,
  weekMask: number,
  offDays: Int32Array,
  onDays: Int32Array,
): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_forensics_eot_wd_between_batch_typed', [
    aDays, bDays, weekMask & 0xff, offDays, onDays,
  ]);
  return raw && raw.length === aDays.length ? raw : null;
}

export function wasmForensicsEotTotals(
  msOffsets: Uint32Array,
  claimed: Float64Array,
  awarded: Float64Array,
  statusCode: Uint8Array,
  noticeDays: Float64Array,
  limitDays: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const nMs = Math.max(0, msOffsets.length - 1);
  const raw = callWasmRaw<Float64Array>('analysis_forensics_eot_totals_typed', [
    msOffsets, claimed, awarded, statusCode, noticeDays, limitDays,
  ]);
  return raw && raw.length === 6 + nMs * 3 ? raw : null;
}

export function wasmForensicsHalfstepDelta(
  aDays: Int32Array,
  sDays: Int32Array,
  bDays: Int32Array,
  weekMask: number,
  offDays: Int32Array,
  onDays: Int32Array,
): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_forensics_halfstep_delta_typed', [
    aDays, sDays, bDays, weekMask & 0xff, offDays, onDays,
  ]);
  return raw && raw.length === aDays.length * 3 ? raw : null;
}

export function wasmForensicsHalfstepPlanChanges(
  cats: Uint8Array,
  fields: Uint8Array,
  fkeys: Uint8Array,
): Uint32Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Uint32Array>('analysis_forensics_halfstep_plan_changes_typed', [
    cats, fields, fkeys,
  ]) || null;
}

export function wasmParityCertifyFixedpoint(
  n: number,
  live: Uint8Array,
  lateCarrier: Uint8Array,
  status: Uint8Array,
  hasExpEnd: Uint8Array,
  notStartOk: Uint8Array,
  notLateOk: Uint8Array,
  hasMand: Uint8Array,
  staleCal: Uint8Array,
  ddIdx: Float64Array,
  esIdx: Float64Array,
  lsIdx: Float64Array,
  lfIdx: Float64Array,
  dur: Float64Array,
  maxInIdx: Float64Array,
  finLimIdx: Float64Array,
  hasScdEnd: number,
  retainedLogic: number,
  predOff: Uint32Array,
  predFrom: Uint32Array,
  predArefIdx: Float64Array,
  succOff: Uint32Array,
  succTo: Uint32Array,
  succType: Uint8Array,
  succArlsIdx: Float64Array,
  succSameCal: Uint8Array,
  succLag: Float64Array,
  lagCalBlocked: number,
  hasExtRefEqEs: Uint8Array,
  hasExtRlsEqLf: Uint8Array,
  hasFinEqLf: Uint8Array,
  extRlsAllHaveArls: Uint8Array,
  extRlsAllLt: Uint8Array,
): Uint32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint32Array>('analysis_parity_certify_fixedpoint_typed', [
    n >>> 0, live, lateCarrier, status, hasExpEnd, notStartOk, notLateOk,
    hasMand, staleCal, ddIdx, esIdx, lsIdx, lfIdx, dur, maxInIdx, finLimIdx,
    hasScdEnd & 0xff, retainedLogic & 0xff, predOff, predFrom, predArefIdx,
    succOff, succTo, succType, succArlsIdx, succSameCal, succLag, lagCalBlocked & 0xff,
    hasExtRefEqEs, hasExtRlsEqLf, hasFinEqLf, extRlsAllHaveArls, extRlsAllLt,
  ]);
  return raw && raw.length === (n >>> 0) * 6 + 6 ? raw : null;
}

export function wasmRiskHourKernelFwd(
  order: Int32Array,
  typ: Uint8Array,
  st: Uint8Array,
  dur: Float64Array,
  aStart: Float64Array,
  aEnd: Float64Array,
  extEs: Float64Array,
  hasCstr: Uint8Array,
  dateCstr: Uint8Array,
  taskCal: Uint32Array,
  pS: Int32Array,
  pFrom: Int32Array,
  pType: Uint8Array,
  pLag: Float64Array,
  pOff: Uint8Array,
  pCal: Uint32Array,
  cstrOff: Uint32Array,
  cstrKind: Uint8Array,
  cstrT: Float64Array,
  calSegOff: Uint32Array,
  segStarts: Float64Array,
  segEnds: Float64Array,
  segCum: Float64Array,
  unitMs: number,
  dd: number,
  overrideFlag: number,
  extStart: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_risk_hour_kernel_fwd_typed', [
    order, typ, st, dur, aStart, aEnd, extEs, hasCstr, dateCstr, taskCal,
    pS, pFrom, pType, pLag, pOff, pCal, cstrOff, cstrKind, cstrT,
    calSegOff, segStarts, segEnds, segCum, unitMs, dd, overrideFlag & 0xff, extStart & 0xff,
  ]);
  return raw && raw.length === 1 + typ.length * 4 ? raw : null;
}

export function wasmGanttInterruptBatch(
  stageOff: Uint32Array,
  stagePct: Float64Array,
  pieceS: Float64Array,
  pieceF: Float64Array,
  pauseOff: Uint32Array,
  pauseX0: Float64Array,
  pauseX1: Float64Array,
  workDur: Float64Array,
  ppd: number,
  mergePx: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const n = Math.max(0, stageOff.length - 1);
  const raw = callWasmRaw<Float64Array>('analysis_gantt_interrupt_batch_typed', [
    stageOff, stagePct, pieceS, pieceF, pauseOff, pauseX0, pauseX1, workDur, ppd, mergePx,
  ]);
  return raw && raw.length === n * 5 + stagePct.length ? raw : null;
}

export function wasmProgressStatusConflicts(
  actExists: Uint8Array,
  actStatus: Uint8Array,
  actStart: Float64Array,
  actFinish: Float64Array,
  protStatus: Uint8Array,
  protStart: Uint8Array,
  protFinish: Uint8Array,
  rowPct: Float64Array,
  rowStart: Float64Array,
  rowFinish: Float64Array,
  rowAsOf: Float64Array,
  isPartial: number,
): Uint8Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint8Array>('analysis_progress_status_conflicts_typed', [
    actExists, actStatus, actStart, actFinish, protStatus, protStart, protFinish,
    rowPct, rowStart, rowFinish, rowAsOf, isPartial & 0xff,
  ]);
  return raw && raw.length === actExists.length ? raw : null;
}

export function wasmThreeScenariosBatch(
  modelCode: number,
  cw: number,
  qPct: Float64Array,
  hpd: Float64Array,
  dur: Float64Array,
  fin: Float64Array,
  given: Float64Array,
  targetDay: Float64Array,
  cost: Float64Array,
  unitsSum: Float64Array,
  npv: Float64Array,
  irr: Float64Array,
  hasCrit: Uint8Array,
  critWb: Float64Array,
  mlIdx: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_three_scenarios_batch_typed', [
    modelCode & 0xff, cw & 0xff, qPct, hpd, dur, fin, given, targetDay, cost, unitsSum,
    npv, irr, hasCrit, critWb, mlIdx,
  ]);
  return raw && raw.length === qPct.length * 21 ? raw : null;
}

export function wasmSolutionMetricsBatch(
  resOff: Uint32Array,
  isLab: Uint8Array,
  direct: Float64Array,
  idle: Float64Array,
  util: Float64Array,
  busyUd: Float64Array,
  nActs: Uint32Array,
  nCrit: Uint32Array,
  cpmOk: Uint8Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const m = Math.max(0, resOff.length - 1);
  const raw = callWasmRaw<Float64Array>('analysis_solution_metrics_batch_typed', [
    resOff, isLab, direct, idle, util, busyUd, nActs, nCrit, cpmOk,
  ]);
  return raw && raw.length === m * 4 ? raw : null;
}

export function wasmSpiderRscSegmentsBatch(
  calStarts: Float64Array,
  calEnds: Float64Array,
  unit: number,
  qStarts: Float64Array,
  qCounts: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_spider_rsc_segments_batch_typed', [
    calStarts, calEnds, unit, qStarts, qCounts,
  ]);
  return raw && raw.length >= qStarts.length + 1 ? raw : null;
}

export function wasmSpiderRscFirstConflict(
  segS: Float64Array,
  segE: Float64Array,
  occS: Float64Array,
  occE: Float64Array,
  occU: Float64Array,
  occSegOff: Uint32Array,
  occSegS: Float64Array,
  occSegE: Float64Array,
  avS: Float64Array,
  avF: Float64Array,
  avCap: Float64Array,
  req: number,
  cap: number,
  spanOcc: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_spider_rsc_first_conflict_typed', [
    segS, segE, occS, occE, occU, occSegOff, occSegS, occSegE, avS, avF, avCap,
    req, cap, spanOcc & 0xff,
  ]);
  return raw && raw.length === 4 ? raw : null;
}

export function wasmSpiderRscTeamWeightsBatch(
  share: Float64Array,
  lag: Float64Array,
  memberProdSum: Float64Array,
  dd: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_spider_rsc_team_weights_batch_typed', [
    share, lag, memberProdSum, dd,
  ]);
  return raw && raw.length === share.length ? raw : null;
}

export function wasmRiskMcStatsBatch(
  finish0: Int32Array,
  idxBefore: Int32Array,
  cost: Float64Array,
  dSum: Float64Array,
  dSq: Float64Array,
  dxC: Float64Array,
  dxT: Float64Array,
  spans: Float64Array,
  every: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_risk_mc_stats_batch_typed', [
    finish0, idxBefore, cost, dSum, dSq, dxC, dxT, spans, every >>> 0,
  ]);
  return raw && raw.length >= 5 ? raw : null;
}

export function wasmRiskMcFnvI32(initH: number, vals: Int32Array): number | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<number>('analysis_risk_mc_fnv_i32_typed', [initH >>> 0, vals]);
  return typeof raw === 'number' ? raw >>> 0 : null;
}

export function wasmQualityMetricsComposite(
  resultCodes: Uint8Array,
  weights: Float64Array,
  severities: Float64Array,
  gates: Uint8Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_quality_metrics_composite_typed', [
    resultCodes, weights, severities, gates,
  ]);
  return raw && raw.length === 3 ? raw : null;
}

export function wasmQualityMetricsAliceChain(
  nActs: number,
  isCrit: Uint8Array,
  startIdx: number,
  sinkIdx: number,
  linkFrom: Uint32Array,
  linkTo: Uint32Array,
): Uint8Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint8Array>('analysis_quality_metrics_alice_chain_typed', [
    nActs >>> 0, isCrit, startIdx | 0, sinkIdx | 0, linkFrom, linkTo,
  ]);
  return raw && raw.length === nActs + 1 ? raw : null;
}

export function wasmQualityMetricsStartPeakAndCostVar(
  es: Float64Array,
  dur: Float64Array,
  incomplete: Uint8Array,
  isLoe: Uint8Array,
  openOnly: number,
  bac: Float64Array,
  pct: Float64Array,
  actCost: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_quality_metrics_start_peak_and_cost_var_typed', [
    es, dur, incomplete, isLoe, openOnly & 0xff, bac, pct, actCost,
  ]);
  return raw && raw.length === 6 ? raw : null;
}

export function wasmParityNetworkOpenEndsAndWbs(
  taskType: Uint8Array,
  taskStatus: Uint8Array,
  taskWbsIdx: Int32Array,
  wbsParentIdx: Int32Array,
  linkFrom: Uint32Array,
  linkTo: Uint32Array,
): Uint32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint32Array>('analysis_parity_network_open_ends_and_wbs_typed', [
    taskType, taskStatus, taskWbsIdx, wbsParentIdx, linkFrom, linkTo,
  ]);
  return raw && raw.length >= 2 ? raw : null;
}

export function wasmTimecostCostsLdBatch(
  ldRate: number,
  ldCap: number,
  ldWd: number,
  stepsWd: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_timecost_costs_ld_batch_typed', [
    ldRate, ldCap, ldWd, stepsWd,
  ]);
  return raw && raw.length === 1 + stepsWd.length * 2 ? raw : null;
}

export function wasmTimecostCostsSpreadUnion(
  nActs: number,
  spreadOff: Uint32Array,
  dayRates: Float64Array,
  actIdx: Uint32Array,
  ivStart: Float64Array,
  ivFinish: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_timecost_costs_spread_union_typed', [
    nActs >>> 0, spreadOff, dayRates, actIdx, ivStart, ivFinish,
  ]);
  return raw && raw.length === dayRates.length + nActs ? raw : null;
}

export function wasmSpiderLevelStretchDurations(
  baseDur: Float64Array,
  curDur: Float64Array,
  unit: number,
  asgOff: Uint32Array,
  aUnits: Float64Array,
  aMin: Float64Array,
  stepOff: Uint32Array,
  stepS: Float64Array,
  stepF: Float64Array,
  stepU: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_spider_level_stretch_durations_typed', [
    baseDur, curDur, unit, asgOff, aUnits, aMin, stepOff, stepS, stepF, stepU,
  ]);
  return raw && raw.length === baseDur.length ? raw : null;
}

export function wasmRiskRegisterScoresAndHeat(
  prob: Float64Array,
  postProb: Float64Array,
  ml: Float64Array,
  postMl: Float64Array,
  isWeather: Uint8Array,
  idNum: Float64Array,
  usePost: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_risk_register_scores_and_heat_typed', [
    prob, postProb, ml, postMl, isWeather, idNum, usePost & 0xff,
  ]);
  return raw && raw.length === prob.length * 5 ? raw : null;
}

export function wasmRiskRegisterConflictDays(
  resCap: Float64Array,
  resOff: Uint32Array,
  spanEs: Int32Array,
  spanEf: Int32Array,
  spanQty: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_risk_register_conflict_days_typed', [
    resCap, resOff, spanEs, spanEf, spanQty,
  ]);
  return raw && raw.length === resCap.length * 3 ? raw : null;
}

export function wasmForensicsTiaFloatPaths(
  tfBase: Float64Array,
  tfImp: Float64Array,
  predOff: Uint32Array,
  predIdx: Uint32Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_forensics_tia_float_paths_typed', [
    tfBase, tfImp, predOff, predIdx,
  ]);
  return raw && raw.length >= 1 ? raw : null;
}

export function wasmForensicsTiaOverlaySort(
  skip: Uint8Array,
  isFragnet: Uint8Array,
  impS: Float64Array,
  impF: Float64Array,
  baseS: Float64Array,
  baseF: Float64Array,
  idRank: Uint32Array,
  maxRows: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_forensics_tia_overlay_sort_typed', [
    skip, isFragnet, impS, impF, baseS, baseF, idRank, maxRows >>> 0,
  ]);
  return raw && raw.length >= 4 ? raw : null;
}

export function wasmGenGenerateTarjanScc(
  nNodes: number,
  linkFrom: Uint32Array,
  linkTo: Uint32Array,
): Uint32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint32Array>('analysis_gen_generate_tarjan_scc_typed', [
    nNodes >>> 0, linkFrom, linkTo,
  ]);
  return raw && raw.length >= 1 ? raw : null;
}

export function wasmGenGenerateHoursBatch(
  leafOff: Uint32Array,
  scopeQty: Float64Array,
  scopeUnitCost: Float64Array,
  dailyOutput: Float64Array,
  crew: Float64Array,
  methHours: Float64Array,
  hpd: number,
  defH: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_gen_generate_hours_batch_typed', [
    leafOff, scopeQty, scopeUnitCost, dailyOutput, crew, methHours, hpd, defH,
  ]);
  return raw && raw.length === dailyOutput.length * 3 ? raw : null;
}

export function wasmSpiderOptimizeVerifyOcc(
  resSegOff: Uint32Array,
  segS: Float64Array,
  segE: Float64Array,
  segU: Float64Array,
  resAvOff: Uint32Array,
  avS: Float64Array,
  avF: Float64Array,
  avCap: Float64Array,
  resCap: Float64Array,
  resUse: Uint8Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_spider_optimize_verify_occ_typed', [
    resSegOff, segS, segE, segU, resAvOff, avS, avF, avCap, resCap, resUse,
  ]);
  return raw && raw.length >= 1 ? raw : null;
}

export function wasmSpiderOptimizeScore(
  units: Float64Array,
  sumFin: Float64Array,
  nReal: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_spider_optimize_score_typed', [
    units, sumFin, nReal >>> 0,
  ]);
  return raw && raw.length === units.length ? raw : null;
}

export function wasmSpiderParityScoreBatch(
  live: Float64Array,
  exp: Float64Array,
  present: Uint8Array,
  tolH: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const n = Math.floor(live.length / 8);
  const raw = callWasmRaw<Float64Array>('analysis_spider_parity_score_batch_typed', [
    live, exp, present, tolH,
  ]);
  return raw && raw.length === 20 + n ? raw : null;
}

export function wasmSchedgenGeneratePeakCaps(
  nRes: number,
  makespan: number,
  actEs: Int32Array,
  actEf: Int32Array,
  actDur: Float64Array,
  reqOff: Uint32Array,
  reqRes: Uint32Array,
  reqQty: Float64Array,
  resRate: Float64Array,
  matCostPerAct: Float64Array,
  isMs: Uint8Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_schedgen_generate_peak_caps_typed', [
    nRes >>> 0, makespan >>> 0, actEs, actEf, actDur, reqOff, reqRes, reqQty,
    resRate, matCostPerAct, isMs,
  ]);
  return raw && raw.length === 2 + nRes + actEs.length * 2 ? raw : null;
}

export function wasmSchedgenLibraryMergeStats(
  na: Float64Array,
  ma: Float64Array,
  sa: Float64Array,
  nb: Float64Array,
  mb: Float64Array,
  sb: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_schedgen_library_merge_stats_typed', [
    na, ma, sa, nb, mb, sb,
  ]);
  return raw && raw.length === na.length * 6 ? raw : null;
}

export function wasmGenScopeSetsRangeMatch(
  scopeVal: Float64Array,
  scopeQty: Float64Array,
  scopeUnitCost: Float64Array,
  zoneFrom: Float64Array,
  zoneTo: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_gen_scope_sets_range_match_typed', [
    scopeVal, scopeQty, scopeUnitCost, zoneFrom, zoneTo,
  ]);
  return raw && raw.length === zoneFrom.length * 3 + scopeVal.length ? raw : null;
}

export function wasmSpiderDragComputeHours(
  aVal: Float64Array,
  bVal: Float64Array,
  meanDay: Float64Array,
  valid: Uint8Array,
  uPerHour: number,
  is24h: number,
  isBackward: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_spider_drag_compute_hours_typed', [
    aVal, bVal, meanDay, valid, uPerHour, is24h & 0xff, isBackward & 0xff,
  ]);
  return raw && raw.length === aVal.length * 2 ? raw : null;
}

export function wasmSpiderDragAdjustBounds(
  adjOff: Uint32Array,
  predIsStart: Uint8Array,
  predW: Float64Array,
  sbInit: Float64Array,
  floorDur: Float64Array,
  curDur: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_spider_drag_adjust_bounds_typed', [
    adjOff, predIsStart, predW, sbInit, floorDur, curDur,
  ]);
  return raw && raw.length === 1 + sbInit.length ? raw : null;
}

export function wasmForensicsWindowsLongestPath(
  skip: Uint8Array,
  stArr: Float64Array,
  efArr: Float64Array,
  predOff: Uint32Array,
  predIdx: Uint32Array,
  predImplied: Float64Array,
  endIdx: number,
): Uint32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint32Array>('analysis_forensics_windows_longest_path_typed', [
    skip, stArr, efArr, predOff, predIdx, predImplied, endIdx | 0,
  ]);
  return raw ?? null;
}

export function wasmTlchartDeriveBands(
  xs: Float64Array,
  xf: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_tlchart_derive_bands_typed', [xs, xf]);
  return raw && raw.length >= 3 ? raw : null;
}

export function wasmTlchartDeriveGeometryBands(
  from: number,
  to: number,
  count: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_tlchart_derive_geometry_bands_typed', [
    from, to, count >>> 0,
  ]);
  return raw && raw.length === count * 2 ? raw : null;
}

export function wasmGenPeriodMap(
  zoneActOff: Uint32Array,
  actS: Float64Array,
  actF: Float64Array,
  baseS: Float64Array,
  baseF: Float64Array,
  colTo: Float64Array,
  hasBase: number,
): Uint32Array | null {
  if (!door.enabled()) return null;
  const nz = Math.max(0, zoneActOff.length - 1);
  const raw = callWasmRaw<Uint32Array>('analysis_gen_period_map_typed', [
    zoneActOff, actS, actF, baseS, baseF, colTo, hasBase & 0xff,
  ]);
  return raw && raw.length === 4 + nz * colTo.length ? raw : null;
}

export function wasmGenPeriodTaskReport(
  colFrom: Int32Array,
  colTo: Int32Array,
  actS: Int32Array,
  actF: Int32Array,
  actCost: Float64Array,
  actQty: Float64Array,
  actLabourRate: Float64Array,
  actCal: Uint32Array,
  calWdOff: Uint32Array,
  calIdxBefore: Int32Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_gen_period_task_report_typed', [
    colFrom, colTo, actS, actF, actCost, actQty, actLabourRate, actCal, calWdOff, calIdxBefore,
  ]);
  return raw && raw.length === colFrom.length * 3 ? raw : null;
}

// ============================================================================
// Wave 16 — 24 Analysis & SchedGen Engines (zero-JSON typed buffers)
// ============================================================================

export function wasmGenRegenClassify(
  oldHasGen: Uint8Array,
  oldStarted: Uint8Array,
  oldMatchLeaf: Int32Array,
  oldDur: Float64Array,
  oldHasGenDur: Uint8Array,
  oldGenDur: Float64Array,
  oldGenHours: Float64Array,
  oldGenQty: Float64Array,
  oldGenCost: Float64Array,
  leafHours: Float64Array,
  leafQty: Float64Array,
  leafCost: Float64Array,
  hpd: number,
  removeUnstarted: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_gen_regen_classify_typed', [
    oldHasGen, oldStarted, oldMatchLeaf, oldDur, oldHasGenDur, oldGenDur, oldGenHours,
    oldGenQty, oldGenCost, leafHours, leafQty, leafCost, hpd, removeUnstarted & 0xff,
  ]);
  return raw && raw.length === oldHasGen.length * 4 + 6 ? raw : null;
}

export function wasmGenRegenLinksDiff(
  oldAct: Uint32Array,
  oldIsGen: Uint8Array,
  oldPredAlive: Uint8Array,
  oldKeepOld: Uint8Array,
  oldKey: Int32Array,
  oldLag: Float64Array,
  oldLagH: Float64Array,
  freshAct: Uint32Array,
  freshKey: Int32Array,
  freshLag: Float64Array,
  freshLagH: Float64Array,
): Uint32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint32Array>('analysis_gen_regen_links_diff_typed', [
    oldAct, oldIsGen, oldPredAlive, oldKeepOld, oldKey, oldLag, oldLagH,
    freshAct, freshKey, freshLag, freshLagH,
  ]);
  return raw && raw.length === 3 + freshAct.length ? raw : null;
}

export function wasmSchedgenEnrichCalc(
  actDur: Float64Array,
  actHasVol: Uint8Array,
  actVol: Float64Array,
  prod: Float64Array,
  ro: Float64Array,
  rp: Float64Array,
  crewOff: Uint32Array,
  crewUnits: Float64Array,
  crewRate: Float64Array,
  matOff: Uint32Array,
  matPer: Float64Array,
  matPrice: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_schedgen_enrich_calc_typed', [
    actDur, actHasVol, actVol, prod, ro, rp, crewOff, crewUnits, crewRate, matOff, matPer, matPrice,
  ]);
  return raw && raw.length === actDur.length * 8 ? raw : null;
}

export function wasmSchedgenEnrichMissingLinks(
  actHasPred: Uint8Array,
  actType: Int32Array,
  nTypes: number,
  succMatrix: Uint32Array,
): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_schedgen_enrich_missing_links_typed', [
    actHasPred, actType, nTypes >>> 0, succMatrix,
  ]);
  return raw && raw.length === actHasPred.length * 2 ? raw : null;
}

export function wasmParityBenchmarkScore(
  storedS: Float64Array,
  appS: Float64Array,
  storedF: Float64Array,
  appF: Float64Array,
  storedTf: Float64Array,
  appTf: Float64Array,
  storedCost: Float64Array,
  appCost: Float64Array,
  isP6Day: Uint8Array,
  tolDateMs: number,
  tolFloatH: number,
  tolCost: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_parity_benchmark_score_typed', [
    storedS, appS, storedF, appF, storedTf, appTf, storedCost, appCost, isP6Day,
    tolDateMs, tolFloatH, tolCost,
  ]);
  return raw && raw.length === storedS.length * 9 + 2 ? raw : null;
}

export function wasmSchedgenRulesRankCols(
  counts: Uint32Array,
  valid: Uint8Array,
  maxTake: number,
): Uint32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint32Array>('analysis_schedgen_rules_rank_cols_typed', [
    counts, valid, maxTake >>> 0,
  ]);
  return raw ?? null;
}

export function wasmSchedgenRulesSignals(
  tf: Float64Array,
  cost: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_schedgen_rules_signals_typed', [tf, cost]);
  return raw && raw.length === Math.min(tf.length, cost.length) * 3 ? raw : null;
}

export function wasmSpiderDelayFindDrivers(
  taskIsHam: Uint8Array,
  taskIsComplete: Uint8Array,
  taskIsActiveStarted: Uint8Array,
  taskIsNotStart: Uint8Array,
  taskHasEs: Uint8Array,
  taskDur: Float64Array,
  taskEsW: Float64Array,
  taskDdW: Float64Array,
  taskEsMs: Float64Array,
  taskEs0Ms: Float64Array,
  taskIsAlap: Uint8Array,
  toOff: Uint32Array,
  linkOrigIdx: Int32Array,
  linkFrom: Uint32Array,
  linkType: Uint8Array,
  linkShiftedW: Float64Array,
  linkShiftedMs: Float64Array,
  restoreInProgress: number,
): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_spider_delay_find_drivers_typed', [
    taskIsHam, taskIsComplete, taskIsActiveStarted, taskIsNotStart, taskHasEs,
    taskDur, taskEsW, taskDdW, taskEsMs, taskEs0Ms, taskIsAlap,
    toOff, linkOrigIdx, linkFrom, linkType, linkShiftedW, linkShiftedMs, restoreInProgress & 0xff,
  ]);
  return raw && raw.length === taskIsHam.length ? raw : null;
}

export function wasmProgressCreditBatch(
  stepOff: Uint32Array,
  stepW: Float64Array,
  stepDone: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const n = Math.max(0, stepOff.length - 1);
  const raw = callWasmRaw<Float64Array>('analysis_progress_credit_batch_typed', [
    stepOff, stepW, stepDone,
  ]);
  return raw && raw.length === n ? raw : null;
}

export function wasmProgressQtyPctBatch(
  installed: Float64Array,
  total: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_progress_qty_pct_batch_typed', [installed, total]);
  return raw && raw.length === Math.min(installed.length, total.length) ? raw : null;
}

export function wasmForensicsSnapshotMatrix(
  nActs: number,
  nRevs: number,
  states: Uint8Array,
): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_forensics_snapshot_matrix_typed', [
    nActs >>> 0, nRevs >>> 0, states,
  ]);
  return raw && raw.length >= 1 + nRevs ? raw : null;
}

export function wasmForensicsTopMovements(
  df: Float64Array,
  topK: number,
): Uint32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint32Array>('analysis_forensics_top_movements_typed', [df, topK >>> 0]);
  return raw ?? null;
}

export function wasmXlgSequenceCheck(
  nPlatforms: number,
  actPf: Int32Array,
  actPhase: Int32Array,
  actStart: Int32Array,
  actEnd: Int32Array,
  actIdRank: Uint32Array,
  ruleBefore: Uint8Array,
  ruleAfter: Uint8Array,
  ruleGap: Int32Array,
  excPf: Int32Array,
  excBefore: Uint8Array,
  excAfter: Uint8Array,
  excSkip: Uint8Array,
  excGap: Int32Array,
): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_xlg_sequence_check_typed', [
    nPlatforms >>> 0, actPf, actPhase, actStart, actEnd, actIdRank,
    ruleBefore, ruleAfter, ruleGap, excPf, excBefore, excAfter, excSkip, excGap,
  ]);
  return raw && raw.length >= 2 ? raw : null;
}

export function wasmAliceFormulaEvalRpn(
  ops: Uint8Array,
  args: Uint32Array,
  consts: Float64Array,
  nSets: number,
  nVars: number,
  varMatrix: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_alice_formula_eval_rpn_typed', [
    ops, args, consts, nSets >>> 0, nVars >>> 0, varMatrix,
  ]);
  return raw && raw.length === nSets ? raw : null;
}

export function wasmAliceFormulaRange(
  ops: Uint8Array,
  args: Uint32Array,
  consts: Float64Array,
  nSets: number,
  nVars: number,
  varMatrix: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_alice_formula_range_typed', [
    ops, args, consts, nSets >>> 0, nVars >>> 0, varMatrix,
  ]);
  return raw && raw.length === 2 ? raw : null;
}

export function wasmAliceHoursToDaysBatch(
  hours: Float64Array,
  hpd: number,
): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_alice_hours_to_days_batch_typed', [hours, hpd]);
  return raw && raw.length === hours.length ? raw : null;
}

export function wasmGenLevelRangePeaks(
  from: number,
  to: number,
  actS: Int32Array,
  actF: Int32Array,
  actCal: Uint32Array,
  calOff: Uint32Array,
  calIsWork: Uint8Array,
  nRes: number,
  reqFlat: Float64Array,
  limits: Float64Array,
  skipGrid: Uint8Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_gen_level_range_peaks_typed', [
    from | 0, to | 0, actS, actF, actCal, calOff, calIsWork, nRes >>> 0, reqFlat, limits, skipGrid,
  ]);
  return raw && raw.length === nRes + 4 ? raw : null;
}

export function wasmXlgPlvKpStrip(
  lineKpFrom: Float64Array,
  lineKpTo: Float64Array,
  lineJointLen: Float64Array,
  shiftLine: Uint32Array,
  shiftDay: Float64Array,
  shiftJoints: Float64Array,
  baseLine: Uint32Array,
  baseT0: Float64Array,
  baseT1: Float64Array,
  baseJoints: Float64Array,
  cutoff: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_xlg_plv_kp_strip_typed', [
    lineKpFrom, lineKpTo, lineJointLen, shiftLine, shiftDay, shiftJoints,
    baseLine, baseT0, baseT1, baseJoints, cutoff,
  ]);
  return raw && raw.length === lineKpFrom.length * 4 ? raw : null;
}

export function wasmXlgPlvLayForecastBatch(
  cutoff: number,
  remaining: number,
  rates: Float64Array,
  onDeck: number,
  lineLeft: number,
  hasNext: number,
  nextArrival: number,
  fixedH: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_xlg_plv_lay_forecast_batch_typed', [
    cutoff, remaining, rates, onDeck, lineLeft, hasNext & 0xff, nextArrival, fixedH,
  ]);
  return raw && raw.length === rates.length * 3 ? raw : null;
}

export function wasmXlgPlvArTicks(
  evLine: Uint32Array,
  evJoint: Float64Array,
  lineJointLen: Float64Array,
  rowLine: Uint32Array,
  rowIsLay: Uint8Array,
  rowKpFrom: Float64Array,
  rowKpTo: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_xlg_plv_ar_ticks_typed', [
    evLine, evJoint, lineJointLen, rowLine, rowIsLay, rowKpFrom, rowKpTo,
  ]);
  return raw && raw.length === evLine.length * 2 ? raw : null;
}

export function wasmXlgPlvTallyCum(
  lineRank: Uint32Array,
  joints: Float64Array,
  lens: Float64Array,
  jointLen: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_xlg_plv_tally_cum_typed', [
    lineRank, joints, lens, jointLen,
  ]);
  return raw && raw.length === lineRank.length * 3 ? raw : null;
}

export function wasmXlgPlvCargoBalance(
  shipShipped: Float64Array,
  shipRejected: Float64Array,
  shipReturned: Float64Array,
  shipArrived: Uint8Array,
  shipLate: Uint8Array,
  shipLaid: Float64Array,
  shipDeck: Float64Array,
  lineJoints: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_xlg_plv_cargo_balance_typed', [
    shipShipped, shipRejected, shipReturned, shipArrived, shipLate, shipLaid, shipDeck, lineJoints,
  ]);
  return raw && raw.length === shipShipped.length * 2 + 8 ? raw : null;
}

export function wasmGenCostVersionRollup(
  nCodes: number,
  scopeCode: Uint32Array,
  scopeQty: Float64Array,
  codeUnitCost: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_gen_cost_version_rollup_typed', [
    nCodes >>> 0, scopeCode, scopeQty, codeUnitCost,
  ]);
  return raw && raw.length === nCodes + 1 ? raw : null;
}

export function wasmGenCostCompare(
  aPresent: Uint8Array,
  aQty: Float64Array,
  aUnit: Float64Array,
  bPresent: Uint8Array,
  bQty: Float64Array,
  bUnit: Float64Array,
  aTotal: number,
  bTotal: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_gen_cost_compare_typed', [
    aPresent, aQty, aUnit, bPresent, bQty, bUnit, aTotal, bTotal,
  ]);
  return raw && raw.length === aPresent.length * 4 + 1 ? raw : null;
}

export function wasmForensicsRecoveryCritRank(
  isOpen: Uint8Array,
  tf: Float64Array,
  dur: Float64Array,
): Uint32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint32Array>('analysis_forensics_recovery_crit_rank_typed', [
    isOpen, tf, dur,
  ]);
  return raw ?? null;
}

export function wasmForensicsRecoveryOptGains(
  isTia: Uint8Array,
  dur: Float64Array,
  beforeF: Float64Array,
  afterF: Float64Array,
  maxRows: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_forensics_recovery_opt_gains_typed', [
    isTia, dur, beforeF, afterF, maxRows >>> 0,
  ]);
  return raw && raw.length >= 1 ? raw : null;
}

export function wasmForensicsSpreadUnion(
  nVessels: number,
  spanVessel: Uint32Array,
  spanStart: Int32Array,
  spanEnd: Int32Array,
): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_forensics_spread_union_typed', [
    nVessels >>> 0, spanVessel, spanStart, spanEnd,
  ]);
  return raw && raw.length === nVessels * 4 + 1 ? raw : null;
}

export function wasmReportsLdShareBatch(
  contribWd: Float64Array,
  rate: number,
  hasCap: number,
  cap: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_reports_ld_share_batch_typed', [
    contribWd, rate, hasCap & 0xff, cap,
  ]);
  return raw && raw.length === contribWd.length + 1 ? raw : null;
}

export function wasmAliceZonesGrid(
  levels: number,
  nSections: number,
  nRecipes: number,
  levelTotals: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_alice_zones_grid_typed', [
    levels >>> 0, nSections >>> 0, nRecipes >>> 0, levelTotals,
  ]);
  return raw && raw.length === levelTotals.length + levels * nSections * nRecipes * 4 ? raw : null;
}

export function wasmGenTaskActsBatch(
  taskOff: Uint32Array,
  rowTimeBased: Uint8Array,
  rowQty: Float64Array,
  rowDailyOutput: Float64Array,
  rowCrew: Float64Array,
  rowUnitCost: Float64Array,
  taskMode: Uint8Array,
  taskDays: Float64Array,
  useComputedDays: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const nt = Math.max(0, taskOff.length - 1);
  const raw = callWasmRaw<Float64Array>('analysis_gen_task_acts_batch_typed', [
    taskOff, rowTimeBased, rowQty, rowDailyOutput, rowCrew, rowUnitCost,
    taskMode, taskDays, useComputedDays & 0xff,
  ]);
  return raw && raw.length === nt * 5 ? raw : null;
}

export function wasmParityBranchState(
  dphKind: Uint8Array,
  switchNo: Uint8Array,
  triggerProb: Float64Array,
  forcedState: Uint8Array,
  mlOn: number,
  mlThresholdMode: number,
  mlThreshold: number,
  linkFrom: Uint32Array,
  linkTo: Uint32Array,
  linkCond: Uint8Array,
): Uint8Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint8Array>('analysis_parity_branch_state_typed', [
    dphKind, switchNo, triggerProb, forcedState, mlOn & 0xff, mlThresholdMode & 0xff, mlThreshold,
    linkFrom, linkTo, linkCond,
  ]);
  return raw && raw.length === dphKind.length * 2 + linkFrom.length * 2 ? raw : null;
}

export function wasmAliceOperationsBatch(
  isContinuous: Uint8Array,
  hours: Float64Array,
  calHpd: Float64Array,
  baseHpd: number,
  otHpd: number,
  reqUnits: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_alice_operations_batch_typed', [
    isContinuous, hours, calHpd, baseHpd, otHpd, reqUnits,
  ]);
  return raw && raw.length === isContinuous.length * 3 + 1 ? raw : null;
}

export function wasmAliceWhatifCompareBatch(
  baseFinish: number,
  baseCost: number,
  scenFinish: Float64Array,
  scenCost: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_alice_whatif_compare_batch_typed', [
    baseFinish, baseCost, scenFinish, scenCost,
  ]);
  return raw && raw.length === Math.min(scenFinish.length, scenCost.length) * 2 ? raw : null;
}

export function wasmAliceWhatifCapValidate(
  resExists: Uint8Array,
  capVal: Float64Array,
): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_alice_whatif_cap_validate_typed', [
    resExists, capVal,
  ]);
  return raw && raw.length === Math.min(resExists.length, capVal.length) ? raw : null;
}

export function wasmSchedgenApplyPlan(
  actHasReq: Uint8Array,
  rowAct: Int32Array,
  rowKind: Uint8Array,
  rowApply: Uint8Array,
  rowLinkTicked: Uint8Array,
  rowLinkPredExists: Uint8Array,
): Uint8Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint8Array>('analysis_schedgen_apply_plan_typed', [
    actHasReq, rowAct, rowKind, rowApply, rowLinkTicked, rowLinkPredExists,
  ]);
  return raw && raw.length === rowAct.length ? raw : null;
}

export function wasmXlgPlvCrossings(
  joints: Float64Array,
  jointLens: Float64Array,
  kpDesign: Float64Array,
  sepDesign: Float64Array,
  sepLaid: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_xlg_plv_crossings_typed', [
    joints, jointLens, kpDesign, sepDesign, sepLaid,
  ]);
  return raw && raw.length === joints.length * 3 ? raw : null;
}

export function wasmXlgPlvArLog(
  abandon: Float64Array,
  recover: Float64Array,
  clsCode: Uint8Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_xlg_plv_ar_log_typed', [
    abandon, recover, clsCode,
  ]);
  return raw && raw.length === abandon.length + 4 ? raw : null;
}

export function wasmXlgPlvHeadBox(
  along: Float64Array,
  across: Float64Array,
  limAlong: number,
  limAcross: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_xlg_plv_head_box_typed', [
    along, across, limAlong, limAcross,
  ]);
  return raw && raw.length === Math.min(along.length, across.length) * 2 + 1 ? raw : null;
}

export function wasmForensicsAsbuiltBatch(
  baseS: Float64Array,
  baseF: Float64Array,
  baseDurFb: Float64Array,
  curS: Float64Array,
  curF: Float64Array,
  curDurFb: Float64Array,
  baseCal: Uint32Array,
  curCal: Uint32Array,
  calOff: Uint32Array,
  calIdxBefore: Int32Array,
  finishVarWd: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_forensics_asbuilt_batch_typed', [
    baseS, baseF, baseDurFb, curS, curF, curDurFb, baseCal, curCal, calOff, calIdxBefore, finishVarWd,
  ]);
  return raw && raw.length >= baseS.length * 2 + 1 ? raw : null;
}

export function wasmAliceAutoparamModes(
  actEligible: Uint8Array,
  actDur: Float64Array,
  reqOffsets: Uint32Array,
  reqRes: Uint32Array,
  reqQty: Float64Array,
  resIsCrew: Uint8Array,
  resCap: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_alice_autoparam_modes_typed', [
    actEligible, actDur, reqOffsets, reqRes, reqQty, resIsCrew, resCap,
  ]);
  return raw && raw.length >= 1 ? raw : null;
}

export function wasmAliceCrewsBounds(
  nRes: number,
  reqRes: Uint32Array,
  reqQty: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_alice_crews_bounds_typed', [
    nRes >>> 0, reqRes, reqQty,
  ]);
  return raw && raw.length === (nRes >>> 0) * 2 ? raw : null;
}

export function wasmAliceRatedurBatch(
  actEligible: Uint8Array,
  actDur: Float64Array,
  actQty: Float64Array,
  reqOffsets: Uint32Array,
  reqRes: Uint32Array,
  reqQty: Float64Array,
  resRate: Float64Array,
  resIsCrew: Uint8Array,
  interval: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_alice_ratedur_batch_typed', [
    actEligible, actDur, actQty, reqOffsets, reqRes, reqQty, resRate, resIsCrew, interval,
  ]);
  return raw && raw.length === actDur.length ? raw : null;
}

export function wasmAliceRoundUpDaysBatch(days: Float64Array, interval: number): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_alice_round_up_days_batch_typed', [days, interval]);
  return raw && raw.length === days.length ? raw : null;
}

export function wasmGanttOverloadSegments(
  span: number,
  winFrom: Int32Array,
  winTo: Int32Array,
): Int32Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Int32Array>('analysis_gantt_overload_segments_typed', [
    span >>> 0, winFrom, winTo,
  ]) || null;
}

export function wasmGanttOverloadRects(
  span: number,
  winFrom: Int32Array,
  winTo: Int32Array,
  ppd: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Float64Array>('analysis_gantt_overload_rects_typed', [
    span >>> 0, winFrom, winTo, ppd,
  ]) || null;
}

export function wasmGanttOverloadWindowsAt(
  winFrom: Int32Array,
  winTo: Int32Array,
  from: number,
  to: number,
): Uint32Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Uint32Array>('analysis_gantt_overload_windows_at_typed', [
    winFrom, winTo, from | 0, to | 0,
  ]) || null;
}

export function wasmGanttOverloadDeficits(
  winPeak: Float64Array,
  winCap: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_gantt_overload_deficits_typed', [winPeak, winCap]);
  return raw && raw.length === Math.min(winPeak.length, winCap.length) ? raw : null;
}

export function wasmGanttProgressPctBatch(
  dur: Float64Array,
  done: Uint8Array,
  target: Float64Array,
  remain: Float64Array,
  ownPhys: Float64Array,
  p6Phys: Float64Array,
  bac: Float64Array,
  fieldCode: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_gantt_progress_pct_batch_typed', [
    dur, done, target, remain, ownPhys, p6Phys, bac, fieldCode & 0xff,
  ]);
  return raw && raw.length === dur.length ? raw : null;
}

export function wasmGanttStepsPctBatch(
  stepOffsets: Uint32Array,
  stepWeights: Float64Array,
  stepPcts: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_gantt_steps_pct_batch_typed', [
    stepOffsets, stepWeights, stepPcts,
  ]);
  return raw && raw.length === Math.max(0, stepOffsets.length - 1) ? raw : null;
}

export function wasmGanttActivityBacBatch(
  actCost: Float64Array,
  actDur: Float64Array,
  reqOffsets: Uint32Array,
  reqUnits: Float64Array,
  reqRaw: Float64Array,
  reqRates: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_gantt_activity_bac_batch_typed', [
    actCost, actDur, reqOffsets, reqUnits, reqRaw, reqRates,
  ]);
  return raw && raw.length === actCost.length ? raw : null;
}

export function wasmGanttRowTops(heights: Float64Array): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_gantt_row_tops_typed', [heights]);
  return raw && raw.length === heights.length + 1 ? raw : null;
}

export function wasmGanttRowWindowBatch(
  tops: Float64Array,
  scrollTops: Float64Array,
  viewHs: Float64Array,
  over: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_gantt_row_window_batch_typed', [
    tops, scrollTops, viewHs, over >>> 0,
  ]);
  return raw && raw.length === Math.min(scrollTops.length, viewHs.length) * 4 ? raw : null;
}

export function wasmGenUnitsToDaysBatch(hours: Float64Array, hpd: number): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_gen_units_to_days_batch_typed', [hours, hpd]);
  return raw && raw.length === hours.length ? raw : null;
}

export function wasmGenUnitsLagToDaysBatch(hours: Float64Array, hpd: number): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_gen_units_lag_to_days_batch_typed', [hours, hpd]);
  return raw && raw.length === hours.length ? raw : null;
}

export function wasmGenUnitsToMinutesBatch(hours: Float64Array): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_gen_units_to_minutes_batch_typed', [hours]);
  return raw && raw.length === hours.length ? raw : null;
}

export function wasmParityElapsedIdxBatch(ts: Float64Array, unit: number): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_parity_elapsed_idx_batch_typed', [ts, unit]);
  return raw && raw.length === ts.length ? raw : null;
}

export function wasmParityElapsedAddBatch(
  ts: Float64Array,
  ns: Float64Array,
  unit: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_parity_elapsed_add_batch_typed', [ts, ns, unit]);
  return raw && raw.length === Math.min(ts.length, ns.length) ? raw : null;
}

export function wasmParityMspPresentBatch(
  zeroMs: number,
  taskStatus: Uint8Array,
  taskDur: Float64Array,
  calHpd: Float64Array,
  actStartMs: Float64Array,
  actEndMs: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_parity_msp_present_batch_typed', [
    zeroMs, taskStatus, taskDur, calHpd, actStartMs, actEndMs,
  ]);
  return raw && raw.length === taskStatus.length * 3 ? raw : null;
}

export function wasmParityMspFinishDay(
  makespan: number,
  mspProgress: boolean,
  actS: Float64Array,
  actF: Float64Array,
): number | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<number>('analysis_parity_msp_finish_day_typed', [
    makespan, mspProgress ? 1 : 0, actS, actF,
  ]);
  return typeof raw === 'number' ? raw : null;
}

export function wasmParityRscDragMap(
  unit: number,
  unitsByTask: Float64Array,
  calHpd: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_parity_rsc_drag_map_typed', [
    unit, unitsByTask, calHpd,
  ]);
  return raw && raw.length === unitsByTask.length * 2 ? raw : null;
}

export function wasmParitySpiderMatAmounts(
  rowTask: Uint32Array,
  rowHasFix: Uint8Array,
  rowFix: Float64Array,
  rowHasHour: Uint8Array,
  rowHour: Float64Array,
  rowPlan: Float64Array,
  taskHrs: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_parity_spider_mat_amounts_typed', [
    rowTask, rowHasFix, rowFix, rowHasHour, rowHour, rowPlan, taskHrs,
  ]);
  return raw && raw.length === rowTask.length ? raw : null;
}

export function wasmParitySpiderCostLimitsAgg(
  nTasks: number,
  nComps: number,
  nRes: number,
  taskHrs: Float64Array,
  acComp: Uint32Array,
  acTask: Uint32Array,
  acFix: Float64Array,
  acHour: Float64Array,
  rcComp: Uint32Array,
  rcRes: Uint32Array,
  rcHour: Float64Array,
  asgRes: Uint32Array,
  asgTask: Uint32Array,
  asgNum: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_parity_spider_cost_limits_agg_typed', [
    nTasks >>> 0, nComps >>> 0, nRes >>> 0, taskHrs, acComp, acTask, acFix, acHour,
    rcComp, rcRes, rcHour, asgRes, asgTask, asgNum,
  ]);
  return raw && raw.length === ((nComps >>> 0) + 1) * (nTasks >>> 0) ? raw : null;
}

export function wasmParitySpiderResRates(
  nRes: number,
  rowRes: Uint32Array,
  rowHour: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_parity_spider_res_rates_typed', [
    nRes >>> 0, rowRes, rowHour,
  ]);
  return raw && raw.length === (nRes >>> 0) ? raw : null;
}

export function wasmParitySpiderPoolOrder(
  priors: Float64Array,
  rates: Float64Array,
): Uint32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint32Array>('analysis_parity_spider_pool_order_typed', [priors, rates]);
  return raw && raw.length === Math.min(priors.length, rates.length) ? raw : null;
}

export function wasmParitySpiderProjectDuration(
  taskCal: Uint32Array,
  es: Float64Array,
  ef: Float64Array,
  calOff: Uint32Array,
  calStarts: Float64Array,
  calEnds: Float64Array,
): number | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<number>('analysis_parity_spider_project_duration_typed', [
    taskCal, es, ef, calOff, calStarts, calEnds,
  ]);
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
}

export function wasmParitySpiderFinishFloat(
  efIdx: Float64Array,
  lfIdx: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_parity_spider_finish_float_typed', [efIdx, lfIdx]);
  return raw && raw.length === Math.min(efIdx.length, lfIdx.length) ? raw : null;
}

export function wasmParitySpiderCostRollup(
  plans: Float64Array,
  exported: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_parity_spider_cost_rollup_typed', [plans, exported]);
  return raw && raw.length === 2 ? raw : null;
}

export function wasmProgressCheckDataDate(
  statusMs: number,
  actualMs: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_progress_check_data_date_typed', [statusMs, actualMs]);
  return raw && raw.length === 3 ? raw : null;
}

export function wasmQualityTrendSparkline(
  scores: Float64Array,
  w: number,
  h: number,
  pad: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  return callWasmRaw<Float64Array>('analysis_quality_trend_sparkline_typed', [
    scores, w, h, pad,
  ]) || null;
}

export function wasmRiskFnv1aStr(s: string): number | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<number>('analysis_risk_fnv1a_str_typed', [s]);
  return typeof raw === 'number' ? raw >>> 0 : null;
}

export function wasmRiskFnv1aUtf16(codeUnits: Uint16Array): number | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<number>('analysis_risk_fnv1a_utf16_typed', [codeUnits]);
  return typeof raw === 'number' ? raw >>> 0 : null;
}

export function wasmRiskFnv1aBytes(bytes: Uint8Array): number | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<number>('analysis_risk_fnv1a_bytes_typed', [bytes]);
  return typeof raw === 'number' ? raw >>> 0 : null;
}

export function wasmRiskSpiderScaleDurs(
  baseDur: Float64Array,
  plannedWd: Float64Array,
  sampledWd: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_risk_spider_scale_durs_typed', [
    baseDur, plannedWd, sampledWd,
  ]);
  return raw && raw.length === baseDur.length ? raw : null;
}

export function wasmRiskSpiderMapDays(
  day0Ms: number,
  resS: Float64Array,
  resF: Float64Array,
  tf: Float64Array,
  isComplete: Uint8Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_risk_spider_map_days_typed', [
    day0Ms, resS, resF, tf, isComplete,
  ]);
  return raw && raw.length === resS.length * 3 ? raw : null;
}

export function wasmRiskUncertaintyCoverage(
  isComplete: Uint8Array,
  isLoe: Uint8Array,
  isActive: Uint8Array,
  dur: Float64Array,
  remain: Float64Array,
  hasInput: Uint8Array,
  isCrit: Uint8Array,
  es: Float64Array,
  hasEs: boolean,
): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_risk_uncertainty_coverage_typed', [
    isComplete, isLoe, isActive, dur, remain, hasInput, isCrit, es, hasEs ? 1 : 0,
  ]);
  return raw && raw.length >= 3 ? raw : null;
}

export function wasmRiskUncertaintyExpand(
  isComplete: Uint8Array,
  isLoe: Uint8Array,
  isActive: Uint8Array,
  dur: Float64Array,
  remain: Float64Array,
  filterPass: Uint8Array,
  lo: number,
  hi: number,
  minDur: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_risk_uncertainty_expand_typed', [
    isComplete, isLoe, isActive, dur, remain, filterPass, lo, hi, minDur,
  ]);
  return raw && raw.length === dur.length * 3 ? raw : null;
}

export function wasmSaturateCaps(
  nRes: number,
  resCap: Float64Array,
  priorCap: Float64Array,
  isLocked: Uint8Array,
  reqRes: Uint32Array,
  reqQty: Float64Array,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_saturate_caps_typed', [
    nRes >>> 0, resCap, priorCap, isLocked, reqRes, reqQty,
  ]);
  return raw && raw.length === (nRes >>> 0) ? raw : null;
}

export function wasmSchedgenIsHoldoutBatch(hashes: Uint32Array): Uint8Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Uint8Array>('analysis_schedgen_is_holdout_batch_typed', [hashes]);
  return raw && raw.length === hashes.length ? raw : null;
}

export function wasmSchedgenHoldoutDurEval(
  actType: Uint32Array,
  actDur: Float64Array,
  nTypes: number,
  libDur: Float64Array,
): Int32Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Int32Array>('analysis_schedgen_holdout_dur_eval_typed', [
    actType, actDur, nTypes >>> 0, libDur,
  ]);
  return raw && raw.length === (nTypes >>> 0) ? raw : null;
}

export function wasmSchedgenHash32Str(s: string): number | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<number>('analysis_schedgen_hash32_str_typed', [s]);
  return typeof raw === 'number' ? raw >>> 0 : null;
}

export function wasmSchedgenMulberry32Batch(seed: number, n: number): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_schedgen_mulberry32_batch_typed', [seed >>> 0, n >>> 0]);
  return raw && raw.length === (n >>> 0) ? raw : null;
}

export function wasmSchedgenNormalBatch(seed: number, n: number): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_schedgen_normal_batch_typed', [seed >>> 0, n >>> 0]);
  return raw && raw.length === (n >>> 0) ? raw : null;
}

export function wasmSchedgenLognBatch(
  seed: number,
  n: number,
  median: number,
  sigma: number,
): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_schedgen_logn_batch_typed', [
    seed >>> 0, n >>> 0, median, sigma,
  ]);
  return raw && raw.length === (n >>> 0) ? raw : null;
}

export function wasmSchedgenStats(xs: Float64Array): Float64Array | null {
  if (!door.enabled()) return null;
  const raw = callWasmRaw<Float64Array>('analysis_schedgen_stats_typed', [xs]);
  return raw && raw.length === 7 ? raw : null;
}
