import { isoOfDay } from '../../util/dates.ts';
import { pathChain, levelOf, wbsLabel, sortWbsPaths } from '../gantt/filters.ts';
import { wasmWbsRollups } from '../../engine/analysisWasmBridge.ts';

export interface WbsActivityLike {
  id: string;
  name?: string;
  wbs?: string;
  dur?: number;
  pct?: number;
  pctComplete?: number;
  percentComplete?: number;
  status?: string;
  actualFinish?: number | string | null;
  remain?: number | null;
  remDur?: number | null;
  cost?: number | null;
  fixedCost?: number | null;
  req?: Record<string, number>;
  expenses?: Array<{ budgetCost?: number; budgetedCost?: number; cost?: number }>;
  [key: string]: unknown;
}

export interface WbsProjectLike {
  id?: string | number;
  code?: string;
  name?: string;
  defaultCal?: string;
  calendars?: Record<string, { idxBefore?: number[]; horizon?: number; hoursPerDay?: number }>;
  resources?: Array<{ id: string; rate?: number; [key: string]: unknown }>;
  activities?: WbsActivityLike[];
  wbsOrder?: string[];
  ext?: Record<string, unknown>;
}

export interface WbsCpmLike {
  S?: Record<string, number>;
  F?: Record<string, number>;
  ES?: Record<string, number>;
  EF?: Record<string, number>;
  TF?: Record<string, number>;
  critical?: Set<string> | Record<string, boolean>;
}

export interface WbsRollupMetrics {
  count: number;
  criticalCount: number;
  startDay: number | null;
  finishDay: number | null;
  startISO: string;
  finishISO: string;
  duration: number | null;
  pctComplete: number;
  actCost: number;
  phaseCost: number;
  totalCost: number;
  minTotalFloat: number | null;
}

export interface WbsTreeRollupRow extends WbsRollupMetrics {
  path: string;
  name: string;
  depth: number;
  activityIds: string[];
}

const COLLAPSE_STORAGE_KEY = 'solv.wbsCollapsed.v1';

export function activityPctComplete(act: WbsActivityLike): number {
  const raw: unknown = act.pctComplete ?? act.percentComplete ?? act.pct;
  if (raw != null && raw !== '' && Number.isFinite(Number(raw))) {
    return Math.max(0, Math.min(100, Number(raw)));
  }
  const st = String(act.status || '').toLowerCase();
  if (st === 'complete' || st === 'tk_complete' || act.actualFinish != null) return 100;
  const dur = Math.max(0, Number(act.dur) || 0);
  const remRaw = act.remDur ?? act.remain;
  if (dur > 0 && remRaw != null && Number.isFinite(Number(remRaw))) {
    const done = Math.max(0, dur - Math.max(0, Number(remRaw)));
    return Math.max(0, Math.min(100, (done / dur) * 100));
  }
  return 0;
}

export function activityTotalCost(project: WbsProjectLike | null | undefined, act: WbsActivityLike): number {
  const resources = project?.resources || [];
  let resCost = 0;
  const dur = Math.max(0, Number(act.dur) || 0);
  for (const [rid, qty] of Object.entries(act.req || {})) {
    const q = Number(qty) || 0;
    if (q <= 0) continue;
    const r = resources.find((x) => x.id === rid);
    const rate = Number(r?.rate) || 0;
    if (rate > 0) resCost += q * rate * dur;
  }
  const fixed = Number(act.fixedCost) || 0;
  let expCost = 0;
  for (const e of act.expenses || []) {
    expCost += Number(e.budgetedCost ?? e.budgetCost ?? e.cost ?? 0) || 0;
  }
  const computed = resCost + fixed + expCost;
  if (computed > 0) return computed;
  const direct = Number(act.cost);
  return Number.isFinite(direct) && direct > 0 ? direct : 0;
}

function parseStartUtc(startISO?: string | number | null): number {
  if (typeof startISO === 'number' && Number.isFinite(startISO)) return startISO;
  const s = String(startISO || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Date.UTC(2026, 5, 15);
}

function isActCritical(id: string, cpm: WbsCpmLike | null | undefined, tf: number | null): boolean {
  if (tf != null) return tf <= 0;
  const crit = cpm?.critical;
  if (!crit) return false;
  if (crit instanceof Set) return crit.has(id);
  return Boolean(crit[id]);
}

export function computeWbsRollup(
  project: WbsProjectLike | null | undefined,
  acts: WbsActivityLike[],
  cpm: WbsCpmLike | null | undefined,
  opts: { startISO?: string | number | null; phaseCost?: number } = {},
): WbsRollupMetrics {
  const S = cpm?.S || cpm?.ES || {};
  const F = cpm?.F || cpm?.EF || {};
  const TF = cpm?.TF || {};
  const day0 = parseStartUtc(opts.startISO);
  let startDay: number | null = null;
  let finishDay: number | null = null;
  let minTotalFloat: number | null = null;
  let criticalCount = 0;
  let actCost = 0;
  let weightSum = 0;
  let weightedPct = 0;
  let unweightedPct = 0;

  for (const a of acts) {
    const s = Number.isFinite(S[a.id]) ? Number(S[a.id]) : null;
    const f = Number.isFinite(F[a.id]) ? Number(F[a.id]) : (s != null ? s + Math.max(0, Number(a.dur) || 0) : null);
    if (s != null && (startDay == null || s < startDay)) startDay = s;
    if (f != null && (finishDay == null || f > finishDay)) finishDay = f;

    const tf = Number.isFinite(TF[a.id]) ? Number(TF[a.id]) : null;
    if (tf != null && (minTotalFloat == null || tf < minTotalFloat)) minTotalFloat = tf;
    if (isActCritical(a.id, cpm, tf)) criticalCount += 1;

    actCost += activityTotalCost(project, a);
    const dur = Math.max(0, Number(a.dur) || 0);
    const pct = activityPctComplete(a);
    unweightedPct += pct;
    if (dur > 0) {
      weightSum += dur;
      weightedPct += dur * pct;
    }
  }

  let duration: number | null = null;
  if (startDay != null && finishDay != null) {
    const cal = project?.calendars && project.defaultCal ? project.calendars[project.defaultCal] : null;
    if (cal?.idxBefore && typeof cal.horizon === 'number') {
      const sIdx = Math.max(0, Math.min(Math.round(startDay), cal.horizon + 1));
      const fIdx = Math.max(0, Math.min(Math.round(finishDay), cal.horizon + 1));
      duration = Math.max(0, (cal.idxBefore[fIdx] ?? 0) - (cal.idxBefore[sIdx] ?? 0));
    } else {
      duration = Math.max(0, Math.round(finishDay - startDay));
    }
  }

  const pctComplete =
    acts.length === 0
      ? 0
      : weightSum > 0
        ? Math.round((weightedPct / weightSum) * 10) / 10
        : Math.round((unweightedPct / acts.length) * 10) / 10;

  const phaseCost = Number(opts.phaseCost) || 0;
  const finishInclusive =
    finishDay != null && startDay != null && finishDay > startDay ? finishDay - 1 : finishDay;

  return {
    count: acts.length,
    criticalCount,
    startDay,
    finishDay,
    startISO: startDay != null ? isoOfDay(day0, Math.round(startDay)) : '—',
    finishISO: finishInclusive != null ? isoOfDay(day0, Math.round(finishInclusive)) : '—',
    duration,
    pctComplete,
    actCost: Math.round(actCost * 100) / 100,
    phaseCost: Math.round(phaseCost * 100) / 100,
    totalCost: Math.round((actCost + phaseCost) * 100) / 100,
    minTotalFloat: minTotalFloat != null ? Math.round(minTotalFloat * 10) / 10 : null,
  };
}

export function computeWbsTreeRollups(
  project: WbsProjectLike | null | undefined,
  cpm: WbsCpmLike | null | undefined,
  startISO?: string | number | null,
): WbsTreeRollupRow[] {
  const acts = project?.activities || [];
  if (!acts.length) return [];
  const order: string[] = [];
  const seen = new Set<string>();
  const bucket = new Map<string, WbsActivityLike[]>();

  for (const a of acts) {
    const rawWbs = String(a.wbs || '').trim() || 'Unassigned';
    const chain = rawWbs === 'Unassigned' ? ['Unassigned'] : pathChain(rawWbs);
    for (const p of chain) {
      if (!seen.has(p)) {
        seen.add(p);
        order.push(p);
      }
      const list = bucket.get(p) || [];
      list.push(a);
      bucket.set(p, list);
    }
  }

  const sortedPaths = sortWbsPaths(project, order) as string[];
  const n = acts.length;
  const bCount = sortedPaths.length;
  const actIdx = new Map<string, number>();
  const resRates = new Map<string, number>();
  for (const r of project?.resources || []) resRates.set(r.id, Number(r.rate) || 0);
  const S = cpm?.S || cpm?.ES || {};
  const F = cpm?.F || cpm?.EF || {};
  const TF = cpm?.TF || {};
  const starts = new Float64Array(n);
  const finishes = new Float64Array(n);
  const tfs = new Float64Array(n);
  const crits = new Uint8Array(n);
  const durs = new Float64Array(n);
  const pcts = new Float64Array(n);
  const costs = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = acts[i];
    actIdx.set(a.id, i);
    const dur = Math.max(0, Number(a.dur) || 0);
    const s = Number.isFinite(S[a.id]) ? Number(S[a.id]) : Number.NaN;
    const f = Number.isFinite(F[a.id]) ? Number(F[a.id]) : (!Number.isNaN(s) ? s + dur : Number.NaN);
    const tf = Number.isFinite(TF[a.id]) ? Number(TF[a.id]) : Number.NaN;
    starts[i] = s;
    finishes[i] = f;
    tfs[i] = tf;
    crits[i] = isActCritical(a.id, cpm, Number.isNaN(tf) ? null : tf) ? 1 : 0;
    durs[i] = dur;
    pcts[i] = activityPctComplete(a);
    let resCost = 0;
    for (const [rid, qty] of Object.entries(a.req || {})) {
      const q = Number(qty) || 0;
      if (q > 0) {
        const rate = resRates.get(rid) || 0;
        if (rate > 0) resCost += q * rate * dur;
      }
    }
    const fixed = Number(a.fixedCost) || 0;
    let expCost = 0;
    for (const e of a.expenses || []) expCost += Number(e.budgetedCost ?? e.budgetCost ?? e.cost ?? 0) || 0;
    const computed = resCost + fixed + expCost;
    const direct = Number(a.cost);
    costs[i] = computed > 0 ? computed : (Number.isFinite(direct) && direct > 0 ? direct : 0);
  }
  const bucketOffsets = new Uint32Array(bCount + 1);
  let totalBucketActs = 0;
  for (let b = 0; b < bCount; b++) {
    bucketOffsets[b] = totalBucketActs;
    totalBucketActs += (bucket.get(sortedPaths[b]) || []).length;
  }
  bucketOffsets[bCount] = totalBucketActs;
  const bucketActs = new Uint32Array(totalBucketActs);
  let cursor = 0;
  for (let b = 0; b < bCount; b++) {
    const list = bucket.get(sortedPaths[b]) || [];
    for (let j = 0; j < list.length; j++) bucketActs[cursor++] = actIdx.get(list[j].id) ?? 0;
  }
  const cal = project?.calendars && project.defaultCal ? project.calendars[project.defaultCal] : null;
  const idxBefore = cal?.idxBefore && typeof cal.horizon === 'number' ? Int32Array.from(cal.idxBefore) : new Int32Array(0);
  const calHorizon = cal?.idxBefore && typeof cal.horizon === 'number' ? cal.horizon : -1;
  const wRaw = wasmWbsRollups(starts, finishes, tfs, crits, durs, pcts, costs, bucketOffsets, bucketActs, idxBefore, calHorizon, new Float64Array(bCount));
  if (wRaw) {
    const day0 = parseStartUtc(startISO);
    return sortedPaths.map((p: string, b: number) => {
      const list = bucket.get(p) || [];
      const o = b * 11;
      const startDay = Number.isNaN(wRaw[o + 2]) ? null : wRaw[o + 2];
      const finishDay = Number.isNaN(wRaw[o + 3]) ? null : wRaw[o + 3];
      const duration = Number.isNaN(wRaw[o + 4]) ? null : wRaw[o + 4];
      const minTotalFloat = Number.isNaN(wRaw[o + 9]) ? null : wRaw[o + 9];
      const finishInclusive = Number.isNaN(wRaw[o + 10]) ? null : wRaw[o + 10];
      return {
        count: Math.round(wRaw[o]),
        criticalCount: Math.round(wRaw[o + 1]),
        startDay,
        finishDay,
        startISO: startDay != null ? isoOfDay(day0, Math.round(startDay)) : '—',
        finishISO: finishInclusive != null ? isoOfDay(day0, Math.round(finishInclusive)) : '—',
        duration,
        pctComplete: wRaw[o + 5],
        actCost: wRaw[o + 6],
        phaseCost: wRaw[o + 7],
        totalCost: wRaw[o + 8],
        minTotalFloat,
        path: p,
        name: p === 'Unassigned' ? 'Unassigned' : wbsLabel(project, p),
        depth: p === 'Unassigned' ? 0 : Math.max(0, levelOf(p) - 1),
        activityIds: list.map((a) => a.id),
      };
    });
  }
  return sortedPaths.map((p: string) => {
    const list = bucket.get(p) || [];
    const r = computeWbsRollup(project, list, cpm, { startISO });
    return {
      ...r,
      path: p,
      name: p === 'Unassigned' ? 'Unassigned' : wbsLabel(project, p),
      depth: p === 'Unassigned' ? 0 : Math.max(0, levelOf(p) - 1),
      activityIds: list.map((a) => a.id),
    };
  });
}

export function wbsStorageScope(project: WbsProjectLike | null | undefined): string {
  if (!project) return 'default';
  return String(project.id || project.code || project.name || 'default').slice(0, 80);
}

export function readWbsCollapsed(
  scopeKey: string,
  storage?: Pick<Storage, 'getItem'> | null,
): Record<string, boolean> {
  const st = storage !== undefined ? storage : (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!st) return {};
  try {
    const raw = st.getItem(COLLAPSE_STORAGE_KEY);
    if (!raw) return {};
    const all = JSON.parse(raw) as Record<string, Record<string, boolean>>;
    const entry = all && typeof all === 'object' ? all[scopeKey] : null;
    if (!entry || typeof entry !== 'object') return {};
    const out: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(entry)) {
      if (v) out[k] = true;
    }
    return out;
  } catch {
    return {};
  }
}

export function writeWbsCollapsed(
  scopeKey: string,
  collapsed: Record<string, boolean>,
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null,
): void {
  const st = storage !== undefined ? storage : (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!st) return;
  try {
    let all: Record<string, Record<string, boolean>> = {};
    const prev = st.getItem(COLLAPSE_STORAGE_KEY);
    if (prev) {
      const parsed = JSON.parse(prev);
      if (parsed && typeof parsed === 'object') all = parsed as Record<string, Record<string, boolean>>;
    }
    const clean: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(collapsed || {})) {
      if (v) clean[k] = true;
    }
    all[scopeKey] = clean;
    st.setItem(COLLAPSE_STORAGE_KEY, JSON.stringify(all));
  } catch {
    return;
  }
}
