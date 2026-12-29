import { solveCPM } from '../../engine/engine.js';
import { engineApi } from '../../engine/engineApi.js';
import { wasmBaselineEvm } from '../../engine/analysisWasmBridge.ts';
import { cpmWithCalc } from '../../workspace/logic/calcEngine.js';
import { isoAddDays } from '../../util/dates.ts';
import {
  effectiveActualCost,
  effectivePct,
  normalizeStatus,
  type ProgressActivityRecord,
} from '../progress/progressModel.ts';

export type BaselineSlotKey = 'project' | 'primary' | 'secondary' | 'tertiary';

export interface BaselineActivitySnap {
  id: string;
  name: string;
  wbs: string;
  dur: number;
  remDur: number;
  start: number;
  finish: number;
  cost: number;
  status?: string;
  pct?: number;
  actStart?: number | null;
  actFinish?: number | null;
  actualCost?: number | null;
  asg: Array<Record<string, unknown>>;
}

export interface BaselineSnapshot {
  id: string;
  name: string;
  type: string;
  dataDate: string;
  dataDateDay?: number;
  finishDay: number;
  activityCount: number;
  bcws: number;
  activities: BaselineActivitySnap[];
}

export interface BaselineStoreState {
  list: BaselineSnapshot[];
  slots: Record<BaselineSlotKey, string | null>;
  evmSlot: BaselineSlotKey;
}

export interface BaselineVarianceRow {
  id: string;
  name: string;
  wbs: string;
  blStart: number;
  blFinish: number;
  curStart: number;
  curFinish: number;
  blStartIso: string;
  blFinishIso: string;
  curStartIso: string;
  curFinishIso: string;
  startVarDays: number;
  finishVarDays: number;
  durVarDays: number;
}

export interface SCurveBucket {
  index: number;
  day: number;
  label: string;
  cumPv: number;
  cumEv: number | null;
  cumAc: number | null;
  perPv: number;
  perEv: number | null;
  perAc: number | null;
}

export interface FullBaselineEvm {
  slot: BaselineSlotKey;
  baselineId: string | null;
  baselineName: string;
  bac: number;
  bcws: number;
  bcwp: number;
  acwp: number;
  hasActualCost: boolean;
  sv: number;
  cv: number | null;
  spi: number | null;
  cpi: number | null;
  eac: number | null;
  etc: number | null;
  vac: number | null;
  tcpi: number | null;
  finishVarDays: number;
  byWbs: Array<{
    wbs: string;
    bac: number;
    bcws: number;
    bcwp: number;
    acwp: number;
    sv: number;
    cv: number | null;
    spi: number | null;
    cpi: number | null;
  }>;
  scurve: SCurveBucket[];
}

const SLOTS: readonly BaselineSlotKey[] = ['project', 'primary', 'secondary', 'tertiary'];

const num = (v: unknown): number => {
  if (v == null || v === '') return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const r2 = (v: number): number => Math.round(v * 100) / 100;

function safeDiv(a: number, b: number): number | null {
  if (!Number.isFinite(a) || !Number.isFinite(b) || b === 0) return null;
  const q = a / b;
  return Number.isFinite(q) ? r2(q) : null;
}

function fmtIso(startIso: string, day: number): string {
  if (!Number.isFinite(day)) return '—';
  try {
    return isoAddDays(startIso || '2026-06-15', Math.round(day));
  } catch {
    return `D${Math.round(day)}`;
  }
}

export function activityBudgetCost(a: ProgressActivityRecord, rates?: Record<string, number>): number {
  const c = num(a.cost || a.fixedCost || a.budgetCost);
  if (c > 0) return c;
  const dur = Math.max(0, num(a.dur));
  if (rates && a.req) {
    const rateSum = Object.entries(a.req).reduce((s, [k, u]) => s + Math.max(0, num(u)) * (rates[k] || 0) * dur, 0);
    if (rateSum > 0) return Math.round(rateSum);
  }
  const units = Object.values(a.req || {}).reduce((s, v) => s + num(v), 0);
  return Math.round(dur * Math.max(1, units) * 100);
}

export function solveLiveDates(project: Record<string, any> | null | undefined): {
  starts: Record<string, number>;
  finishes: Record<string, number>;
} {
  const starts: Record<string, number> = {};
  const finishes: Record<string, number> = {};
  const acts: ProgressActivityRecord[] = (project && Array.isArray(project.activities) ? project.activities : []) as ProgressActivityRecord[];
  let cpm: any = null;
  if (project && project.calendars && Object.keys(project.calendars).length && acts.length) {
    try {
      const res = cpmWithCalc(project, solveCPM);
      if (res && res.ok) cpm = res;
    } catch {
      cpm = null;
    }
  }
  for (const a of acts) {
    const dur = Math.max(0, num(a.dur ?? a.origDur));
    const s = cpm && cpm.S && a.id in cpm.S ? num(cpm.S[a.id]) : num(a.es ?? a.start);
    const f = cpm && cpm.F && a.id in cpm.F ? num(cpm.F[a.id]) : num(a.ef ?? a.finish ?? s + dur);
    starts[a.id] = s;
    finishes[a.id] = f;
  }
  return { starts, finishes };
}

export function nextBaselineId(list: BaselineSnapshot[], requestedId?: string): string {
  if (requestedId) return requestedId;
  const used = new Set(list.map((b) => b.id));
  let maxSeq = -1;
  for (const b of list) {
    const m = /^BL-(\d+)$/.exec(b.id);
    if (m) maxSeq = Math.max(maxSeq, Number(m[1]));
  }
  let seq = maxSeq + 1;
  while (used.has(`BL-${String(seq).padStart(2, '0')}`)) seq++;
  return `BL-${String(seq).padStart(2, '0')}`;
}

export function readF209State(project: Record<string, any> | null | undefined): BaselineStoreState {
  const raw = (project && project.ext && project.ext.F209) || null;
  const list: BaselineSnapshot[] = Array.isArray(raw && raw.list) ? raw.list : [];
  const slots: Record<BaselineSlotKey, string | null> = {
    project: (raw && raw.slots && raw.slots.project) || (list[0] ? list[0].id : null),
    primary: (raw && raw.slots && raw.slots.primary) || null,
    secondary: (raw && raw.slots && raw.slots.secondary) || null,
    tertiary: (raw && raw.slots && raw.slots.tertiary) || null,
  };
  const evmSlot: BaselineSlotKey = SLOTS.includes(raw && raw.evmSlot) ? raw.evmSlot : 'project';
  return { list, slots, evmSlot };
}

export function syncActivityBaselineFields<T extends Record<string, any>>(project: T): T {
  const state = readF209State(project);
  const blId = state.slots.primary || state.slots.project;
  const bl = blId ? state.list.find((x) => x.id === blId) || null : null;
  const acts = Array.isArray(project.activities) ? project.activities : [];
  if (!bl) {
    const cleaned = acts.map((a: Record<string, any>) => {
      if (a.blStart == null && a.blFinish == null && a.blDur == null) return a;
      const copy = { ...a };
      delete copy.blStart;
      delete copy.blFinish;
      delete copy.blDur;
      return copy;
    });
    return { ...project, activities: cleaned };
  }
  const byId = new Map(bl.activities.map((a) => [a.id, a]));
  const synced = acts.map((a: Record<string, any>) => {
    const snap = byId.get(a.id);
    if (!snap) return a;
    return { ...a, blStart: snap.start, blFinish: snap.finish, blDur: snap.dur };
  });
  return { ...project, activities: synced };
}

export function materializeBaselineProject(
  project: Record<string, any> | null | undefined,
  slot?: BaselineSlotKey | null,
): { project: Record<string, any>; baseline: BaselineSnapshot } | null {
  if (!project) return null;
  const state = readF209State(project);
  const chosenSlot: BaselineSlotKey =
    slot && SLOTS.includes(slot) ? slot : state.slots[state.evmSlot] ? state.evmSlot : state.slots.primary ? 'primary' : 'project';
  const blId = state.slots[chosenSlot] || state.slots.primary || state.slots.project;
  const bl = blId ? state.list.find((x) => x.id === blId) || null : null;
  if (!bl) return null;
  const snapMap = new Map(bl.activities.map((a) => [a.id, a]));
  const acts = (project.activities || []).map((a: Record<string, any>) => {
    const snap = snapMap.get(a.id);
    if (!snap) return { ...a, status: 'NotStart', actStart: undefined, actFinish: undefined, remain: undefined };
    const clean: Record<string, any> = {
      ...a,
      dur: snap.dur,
      cost: snap.cost,
      status: 'NotStart',
      cstr: snap.start > 0 ? { type: 'SNET', day: snap.start } : undefined,
      cstr2: undefined,
    };
    delete clean.actStart;
    delete clean.actFinish;
    delete clean.remain;
    delete clean.remDur;
    return clean;
  });
  return {
    baseline: bl,
    project: {
      ...project,
      dataDate: 0,
      activities: acts,
    },
  };
}

export function computeBaselineVarianceRows(
  project: Record<string, any> | null | undefined,
  slot: BaselineSlotKey = 'primary',
  startIso = '2026-06-15',
): { baseline: BaselineSnapshot | null; rows: BaselineVarianceRow[] } {
  if (!project) return { baseline: null, rows: [] };
  const state = readF209State(project);
  const blId = state.slots[slot] || (slot === 'primary' ? state.slots.project : null);
  const bl = blId ? state.list.find((x) => x.id === blId) || null : null;
  if (!bl) return { baseline: null, rows: [] };
  const blMap = new Map(bl.activities.map((a) => [a.id, a]));
  const live = solveLiveDates(project);
  const rows: BaselineVarianceRow[] = [];
  for (const a of (project.activities || []) as ProgressActivityRecord[]) {
    const snap = blMap.get(a.id);
    if (!snap) continue;
    const curStart = live.starts[a.id] ?? 0;
    const curFinish = live.finishes[a.id] ?? curStart + num(a.dur);
    const startVarDays = Math.round(curStart - snap.start);
    const finishVarDays = Math.round(curFinish - snap.finish);
    const durVarDays = Math.round(num(a.dur) - snap.dur);
    rows.push({
      id: a.id,
      name: a.name || a.id,
      wbs: a.wbs || '1.0',
      blStart: snap.start,
      blFinish: snap.finish,
      curStart,
      curFinish,
      blStartIso: fmtIso(startIso, snap.start),
      blFinishIso: fmtIso(startIso, snap.finish),
      curStartIso: fmtIso(startIso, curStart),
      curFinishIso: fmtIso(startIso, curFinish),
      startVarDays,
      finishVarDays,
      durVarDays,
    });
  }
  return { baseline: bl, rows };
}

function archiveTotalsMap(project: Record<string, any>): Map<string, { actualCost: number }> {
  const m = new Map<string, { actualCost: number }>();
  const archive = project && project.ext && project.ext.F34 && Array.isArray(project.ext.F34.archive) ? project.ext.F34.archive : [];
  for (const period of archive) {
    for (const row of period.rows || []) {
      const prev = m.get(row.id) || { actualCost: 0 };
      prev.actualCost += num(row.actualCost);
      m.set(row.id, prev);
    }
  }
  return m;
}

export function computeFullBaselineEvm(
  project: Record<string, any> | null | undefined,
  slotOverride?: BaselineSlotKey,
): FullBaselineEvm {
  const cur = readF209State(project);
  const slot: BaselineSlotKey = slotOverride && SLOTS.includes(slotOverride) ? slotOverride : cur.evmSlot;
  const blId = cur.slots[slot];
  const bl = blId ? cur.list.find((x) => x.id === blId) || null : null;
  const blMap = new Map(((bl && bl.activities) || []).map((a) => [a.id, a]));
  const live = solveLiveDates(project);
  const rates = Object.fromEntries(((project && project.resources) || []).map((r: any) => [r.id, num(r.rate)]));
  const archMap = project ? archiveTotalsMap(project) : new Map();
  const dd = num(project && project.dataDate);

  let bac = 0;
  let bcws = 0;
  let bcwp = 0;
  let acwp = 0;
  let curMaxFinish = 0;
  let maxSpan = Math.max(dd, bl ? bl.finishDay : 0);

  const wbsMap = new Map<string, { wbs: string; bac: number; bcws: number; bcwp: number; acwp: number }>();
  const items: Array<{ start: number; finish: number; bac: number; ev: number; ac: number }> = [];
  const rawActs = ((project && project.activities) || []) as ProgressActivityRecord[];
  const liveActs: ProgressActivityRecord[] = [];
  for (let i = 0; i < rawActs.length; i++) {
    const a = rawActs[i];
    if (a.kind === 'LOE' || a.kind === 'WBS') continue;
    liveActs.push(a);
  }

  const n = liveActs.length;
  const buckets = 8;
  const blFinishNum = bl ? bl.finishDay : Number.NaN;

  // Zero-JSON Rust/WASM fast path
  if (n > 0 && engineApi.enabled()) {
    const starts = new Float64Array(n);
    const finishes = new Float64Array(n);
    const liveFinishes = new Float64Array(n);
    const bacs = new Float64Array(n);
    const pcts = new Float64Array(n);
    const acs = new Float64Array(n);
    const wbsIdx = new Uint32Array(n);
    const wbsNames: string[] = [];
    const wbsIdMap = new Map<string, number>();

    for (let i = 0; i < n; i++) {
      const a = liveActs[i];
      const snap = blMap.get(a.id);
      const aBac = snap ? snap.cost : activityBudgetCost(a, rates);
      const start = snap ? snap.start : live.starts[a.id] ?? num(a.es ?? a.start);
      const finish = snap ? snap.finish : live.finishes[a.id] ?? start + num(a.dur);
      const liveF = live.finishes[a.id] ?? start + num(a.dur);
      const pct = normalizeStatus(a) === 'Complete' ? 100 : effectivePct(a);
      const ac = effectiveActualCost(a, archMap);
      const w = a.wbs || '1.0';
      let wi = wbsIdMap.get(w);
      if (wi === undefined) {
        wi = wbsNames.length;
        wbsNames.push(w);
        wbsIdMap.set(w, wi);
      }
      starts[i] = start;
      finishes[i] = finish;
      liveFinishes[i] = liveF;
      bacs[i] = aBac;
      pcts[i] = pct;
      acs[i] = ac;
      wbsIdx[i] = wi;
    }

    const wRes = wasmBaselineEvm(
      starts,
      finishes,
      liveFinishes,
      bacs,
      pcts,
      acs,
      wbsIdx,
      wbsNames.length,
      dd,
      blFinishNum,
      buckets,
    );
    if (wRes) {
      const opt = (v: number): number | null => (Number.isNaN(v) ? null : v);
      const byWbs: FullBaselineEvm['byWbs'] = new Array(wbsNames.length);
      let off = 14;
      for (let w = 0; w < wbsNames.length; w++) {
        byWbs[w] = {
          wbs: wbsNames[w],
          bac: wRes[off],
          bcws: wRes[off + 1],
          bcwp: wRes[off + 2],
          acwp: wRes[off + 3],
          sv: wRes[off + 4],
          cv: opt(wRes[off + 5]),
          spi: opt(wRes[off + 6]),
          cpi: opt(wRes[off + 7]),
        };
        off += 8;
      }
      const scurve: SCurveBucket[] = new Array(buckets + 1);
      for (let i = 0; i <= buckets; i++) {
        const day = wRes[off];
        scurve[i] = {
          index: i,
          day,
          label: i === 0 ? 'D0' : `D${day}`,
          cumPv: wRes[off + 1],
          cumEv: opt(wRes[off + 2]),
          cumAc: opt(wRes[off + 3]),
          perPv: wRes[off + 4],
          perEv: opt(wRes[off + 5]),
          perAc: opt(wRes[off + 6]),
        };
        off += 7;
      }
      return {
        slot,
        baselineId: bl ? bl.id : null,
        baselineName: bl ? bl.name : 'None',
        bac: wRes[0],
        bcws: wRes[1],
        bcwp: wRes[2],
        acwp: wRes[3],
        hasActualCost: wRes[4] === 1,
        sv: wRes[5],
        cv: opt(wRes[6]),
        spi: opt(wRes[7]),
        cpi: opt(wRes[8]),
        eac: opt(wRes[9]),
        etc: opt(wRes[10]),
        vac: opt(wRes[11]),
        tcpi: opt(wRes[12]),
        finishVarDays: wRes[13],
        byWbs,
        scurve,
      };
    }
  }

  for (const a of liveActs) {
    const snap = blMap.get(a.id);
    const aBac = snap ? snap.cost : activityBudgetCost(a, rates);
    const start = snap ? snap.start : live.starts[a.id] ?? num(a.es ?? a.start);
    const finish = snap ? snap.finish : live.finishes[a.id] ?? start + num(a.dur);
    const liveF = live.finishes[a.id] ?? start + num(a.dur);
    curMaxFinish = Math.max(curMaxFinish, liveF);
    maxSpan = Math.max(maxSpan, finish, liveF);

    const plannedRatio =
      finish <= start ? (dd >= finish ? 1 : 0) : Math.max(0, Math.min(1, (dd - start) / (finish - start)));
    const pv = aBac * plannedRatio;
    const pct = normalizeStatus(a) === 'Complete' ? 100 : effectivePct(a);
    const ev = aBac * (pct / 100);
    const ac = effectiveActualCost(a, archMap);

    bac += aBac;
    bcws += pv;
    bcwp += ev;
    acwp += ac;
    items.push({ start, finish, bac: aBac, ev, ac });

    const w = a.wbs || '1.0';
    const prev = wbsMap.get(w) || { wbs: w, bac: 0, bcws: 0, bcwp: 0, acwp: 0 };
    prev.bac += aBac;
    prev.bcws += pv;
    prev.bcwp += ev;
    prev.acwp += ac;
    wbsMap.set(w, prev);
  }

  const hasActualCost = acwp > 0;
  const sv = r2(bcwp - bcws);
  const cv = hasActualCost ? r2(bcwp - acwp) : null;
  const spi = safeDiv(bcwp, bcws);
  const cpi = hasActualCost ? safeDiv(bcwp, acwp) : null;
  const eac = hasActualCost && cpi && cpi > 0 ? r2(acwp + (bac - bcwp) / cpi) : null;
  const etc = eac != null ? r2(eac - acwp) : null;
  const vac = eac != null ? r2(bac - eac) : null;
  const tcpi = eac != null && eac - acwp !== 0 ? safeDiv(bac - bcwp, eac - acwp) : null;
  const blFinish = bl ? bl.finishDay : curMaxFinish;
  const finishVarDays = Math.round(blFinish - curMaxFinish);

  const span = Math.max(1, Math.ceil(maxSpan));
  const scurve: SCurveBucket[] = [];
  let prevPv = 0;
  let prevEv = 0;
  let prevAc = 0;
  for (let i = 0; i <= buckets; i++) {
    const day = Math.round((span * i) / buckets);
    const cumPv = r2(
      items.reduce((s, it) => {
        const ratio =
          it.finish <= it.start ? (day >= it.finish ? 1 : 0) : Math.max(0, Math.min(1, (day - it.start) / (it.finish - it.start)));
        return s + it.bac * ratio;
      }, 0),
    );
    const pastDd = dd > 0 ? day > dd && i > 0 : day > 0;
    const progressScale = dd > 0 ? Math.max(0, Math.min(1, day / dd)) : day === 0 ? 1 : 0;
    const cumEv = pastDd ? null : r2(bcwp * progressScale);
    const cumAc = pastDd || !hasActualCost ? null : r2(acwp * progressScale);
    const perPv = i === 0 ? cumPv : r2(Math.max(0, cumPv - prevPv));
    const perEv = cumEv == null ? null : i === 0 ? cumEv : r2(Math.max(0, cumEv - prevEv));
    const perAc = cumAc == null ? null : i === 0 ? cumAc : r2(Math.max(0, cumAc - prevAc));
    prevPv = cumPv;
    if (cumEv != null) prevEv = cumEv;
    if (cumAc != null) prevAc = cumAc;
    scurve.push({
      index: i,
      day,
      label: i === 0 ? 'D0' : `D${day}`,
      cumPv,
      cumEv,
      cumAc,
      perPv,
      perEv,
      perAc,
    });
  }

  const byWbs = [...wbsMap.values()].map((r) => ({
    wbs: r.wbs,
    bac: Math.round(r.bac),
    bcws: Math.round(r.bcws),
    bcwp: Math.round(r.bcwp),
    acwp: Math.round(r.acwp),
    sv: r2(r.bcwp - r.bcws),
    cv: r.acwp > 0 ? r2(r.bcwp - r.acwp) : null,
    spi: safeDiv(r.bcwp, r.bcws),
    cpi: r.acwp > 0 ? safeDiv(r.bcwp, r.acwp) : null,
  }));

  return {
    slot,
    baselineId: bl ? bl.id : null,
    baselineName: bl ? bl.name : 'None',
    bac: Math.round(bac),
    bcws: Math.round(bcws),
    bcwp: Math.round(bcwp),
    acwp: Math.round(acwp),
    hasActualCost,
    sv,
    cv,
    spi,
    cpi,
    eac,
    etc,
    vac,
    tcpi,
    finishVarDays,
    byWbs,
    scurve,
  };
}
