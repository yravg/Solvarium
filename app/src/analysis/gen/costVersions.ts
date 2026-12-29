// Intelligent Scheduling S7 (docs/roadmap/intelligent-scheduling.md; PRD rev B SOLIS-010 cost versions, 074 monthly snapshots; board IS17). Pure.
// Owner Q3 (2026-11-09, PRD proposal): a cost version stands behind the generated task costs. A version is the priced scope of one BoQ revision
// (items by cost item code: qty and unit rate); a schedule binds one, and each generated task's cost becomes the sum of its BoQ rows (gen.rows) at
// that version's rates. A monthly snapshot is a frozen version plus the task dates of that day, kept for claims.
//   costVersion(boq, { id, name, source }) -> { id, name, source, frozen: false, items: { code: { qty, unitCost } }, total, n }
//   bindCost(project, boq, version) -> { project, changed }   gen.cost of every generated task re-priced; project.gen.costVersion = version id
//   compareCost(a, b) -> { rows: [{ code, a, b, change, state: 'same' | 'changed' | 'new' | 'gone' }], delta }
//   snapshot(project, cpm, boq, { id, name, at }) -> frozen version with dates: { S, F } of every task

import { wasmGenCostVersionRollup, wasmGenCostCompare } from '../../engine/analysisWasmBridge.ts';

export interface BoqScopeRow {
  id: string;
  code: string;
  qty?: number | string;
  [k: string]: unknown;
}

export interface BoqInput {
  scope?: BoqScopeRow[];
  costItems?: Record<string, { unitCost?: number | string } | undefined>;
  boq?: { file?: string };
}

export interface CostVersionItem {
  qty: number;
  unitCost: number;
}

export interface CostVersion {
  id?: string;
  name?: string;
  source: string;
  frozen: boolean;
  items: Record<string, CostVersionItem>;
  total: number;
  n: number;
}

export interface CostVersionOptions {
  id?: string;
  name?: string;
  source?: string;
}

export interface CostSnapshot extends CostVersion {
  frozen: true;
  at: string;
  dates: { S: Record<string, number>; F: Record<string, number> };
}

export interface CostVersionActivity {
  id: string;
  gen?: { rows?: string[]; cost?: number; [k: string]: unknown };
  [k: string]: unknown;
}

export interface CostVersionProject {
  activities: CostVersionActivity[];
  gen?: Record<string, unknown>;
  [k: string]: unknown;
}

export interface CostChangeEntry {
  id: string;
  from: number | undefined;
  to: number;
}

export interface CompareCostRow {
  code: string;
  a: number | null;
  b: number | null;
  change: number;
  state: 'same' | 'changed' | 'new' | 'gone';
}

export interface CostVersionCpm {
  S?: Record<string, number>;
  F?: Record<string, number>;
  ES: Record<string, number>;
  EF: Record<string, number>;
}

const round = (v: number): number => Math.round(v * 100) / 100;

export function costVersion(boq: BoqInput | null | undefined, { id, name, source = '' }: CostVersionOptions = {}): CostVersion {
  const scope = (boq && boq.scope) || [];
  const codeList: string[] = [];
  const codeIdx = new Map<string, number>();
  const sCode = new Uint32Array(scope.length), sQty = new Float64Array(scope.length);
  for (let i = 0; i < scope.length; i++) {
    const s = scope[i];
    let ci = codeIdx.get(s.code);
    if (ci == null) { ci = codeList.length; codeList.push(s.code); codeIdx.set(s.code, ci); }
    sCode[i] = ci;
    sQty[i] = +(s.qty ?? 0) || 0;
  }
  const unitCosts = new Float64Array(codeList.length);
  for (let c = 0; c < codeList.length; c++) unitCosts[c] = +(((boq && boq.costItems) || {})[codeList[c]]?.unitCost ?? 0) || 0;
  const w = wasmGenCostVersionRollup(codeList.length, sCode, sQty, unitCosts);
  if (w) {
    const items: Record<string, CostVersionItem> = {};
    for (let c = 0; c < codeList.length; c++) items[codeList[c]] = { qty: w[c], unitCost: unitCosts[c] };
    return { id, name, source: source || ((boq && boq.boq && boq.boq.file) || ''), frozen: false, items, total: w[codeList.length], n: scope.length };
  }
  const items: Record<string, CostVersionItem> = {};
  for (const s of scope) {
    const it = items[s.code] || (items[s.code] = { qty: 0, unitCost: +(((boq && boq.costItems) || {})[s.code]?.unitCost ?? 0) || 0 });
    it.qty += +(s.qty ?? 0) || 0;
  }
  const total = round(Object.values(items).reduce((t, i) => t + i.qty * i.unitCost, 0));
  return { id, name, source: source || ((boq && boq.boq && boq.boq.file) || ''), frozen: false, items, total, n: scope.length };
}

export function bindCost(
  project: CostVersionProject,
  boq: BoqInput | null | undefined,
  version: CostVersion,
): { project: CostVersionProject; changed: CostChangeEntry[] } {
  const row = new Map(((boq && boq.scope) || []).map((s) => [s.id, s])), changed: CostChangeEntry[] = [];
  const activities = project.activities.map((a) => {
    if (!a.gen || !a.gen.rows) return a;
    const cost = round(a.gen.rows.reduce((t, id) => { const s = row.get(id); return t + (s ? (+(s.qty ?? 0) || 0) * ((version.items[s.code] || ({} as CostVersionItem)).unitCost || 0) : 0); }, 0));
    if (cost === a.gen.cost) return a;
    changed.push({ id: a.id, from: a.gen.cost, to: cost });
    return { ...a, gen: { ...a.gen, cost } };
  });
  return { project: { ...project, activities, gen: { ...(project.gen || {}), costVersion: version.id } }, changed };
}

export function compareCost(a: CostVersion, b: CostVersion): { rows: CompareCostRow[]; delta: number } {
  const codes = [...new Set([...Object.keys(a.items), ...Object.keys(b.items)])].sort();
  const nc = codes.length;
  const aP = new Uint8Array(nc), aQ = new Float64Array(nc), aU = new Float64Array(nc);
  const bP = new Uint8Array(nc), bQ = new Float64Array(nc), bU = new Float64Array(nc);
  for (let c = 0; c < nc; c++) {
    const ia = a.items[codes[c]], ib = b.items[codes[c]];
    if (ia) { aP[c] = 1; aQ[c] = ia.qty; aU[c] = ia.unitCost; }
    if (ib) { bP[c] = 1; bQ[c] = ib.qty; bU[c] = ib.unitCost; }
  }
  const w = wasmGenCostCompare(aP, aQ, aU, bP, bQ, bU, a.total, b.total);
  if (w) {
    const states: CompareCostRow['state'][] = ['same', 'changed', 'new', 'gone'];
    const rows: CompareCostRow[] = codes.map((code, c) => ({
      code,
      a: Number.isFinite(w[c * 4]) ? w[c * 4] : null,
      b: Number.isFinite(w[c * 4 + 1]) ? w[c * 4 + 1] : null,
      change: w[c * 4 + 2],
      state: states[w[c * 4 + 3] | 0],
    }));
    return { rows, delta: w[nc * 4] };
  }
  const val = (v: CostVersion, c: string): number | null => (v.items[c] ? round(v.items[c].qty * v.items[c].unitCost) : null);
  const rows: CompareCostRow[] = codes.map((code) => {
    const x = val(a, code), y = val(b, code);
    return { code, a: x, b: y, change: round((y || 0) - (x || 0)), state: x == null ? 'new' : y == null ? 'gone' : x === y ? 'same' : 'changed' };
  });
  return { rows, delta: round(b.total - a.total) };
}

export function snapshot(
  project: CostVersionProject,
  cpm: CostVersionCpm,
  boq: BoqInput | null | undefined,
  { id, name, at = '' }: { id?: string; name?: string; at?: string } = {},
): CostSnapshot {
  const v = costVersion(boq, { id, name, source: 'snapshot' }), S: Record<string, number> = {}, F: Record<string, number> = {};
  for (const x of project.activities) {
    const s = cpm.S ? cpm.S[x.id] : cpm.ES[x.id];
    if (s != null) { S[x.id] = s; F[x.id] = cpm.F ? cpm.F[x.id] : cpm.EF[x.id]; }
  }
  return { ...v, frozen: true, at, dates: { S, F } };
}
