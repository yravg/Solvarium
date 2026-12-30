// XLG-175..178 (board 63): time to each open CD per schedule, the driving path into a CD milestone, the interfaces that move a CD. Pure: JSON in,
// JSON out, ISO dates, CALENDAR days to the driver's data date (never to today). Required dates come from cdRegister.js.
//
// monitorRows(contract, { driver?, forecasts? })  -> { driver, dataDate, rows: [{ key, ntp, cd, milestone, required, start (NTP effective), forecasts:
//   [{ source, label, finish, float (required - finish) }], float (driver), left (required - data date), used (0..1+), progress, band }] }
//   one row per open CD (no actual handover); `forecasts` = { [cd key]: iso } from the open schedule wins over the model's driver column.
// sourceSpread(rows)  -> [{ key, earliest, latest, spread }]
// drivingPath(acts, targetId)  -> [{ id, name, finish, tf, drag }] from the target back: each step takes the predecessor that finishes last
//   (the longest path on finish-to-start logic). acts = [{ id, name, finish, tf, drag, preds: [id] }]; a cycle or an unknown target throws.
// interfaces(contract, { driver?, register rows? })  -> { interchange: { cd, rftDue, forecast, margin }, storage: { freeEnd, loadOut, paid },
//   seasonal: [{ key, required, inside }] with the window's clause and status }

import { timeToCd, daysBetween, edate } from './cdRules.ts';
import { DAY_MS, isoAddDays, utcOfIso } from '../../util/dates.ts';
import { cdRegister, cdBook, defaultDriver, forecastOf } from './cdRegister.ts';
import {
  requireAnalysisWasm,
  wasmCdDrivingPath,
  wasmCdSeasonalInside,
  wasmCdSourceSpread,
} from '../../engine/analysisWasmBridge.ts';

export type CdDateVal = any;

export interface CdSourceDef {
  id: string;
  label: string;
  dataDate?: CdDateVal;
}

export interface CdContractInput {
  dataDate?: CdDateVal;
  sources?: CdSourceDef[];
  progress?: Record<string, number | null>;
  interfaces?: {
    interchange?: { label?: string; ntp: string; months: number; other?: string; moor?: string; rftDue: string; forecast?: Record<string, string> };
    storage?: { item?: string; mc?: string; required: string; freeDays: number; loadOut?: Record<string, string> };
    seasonal?: { from: string; to: string; clause?: string; status?: string };
  };
}

export interface CdForecastEntry {
  source: string;
  label: string;
  finish: CdDateVal;
  float: number | null;
}

export interface CdMonitorRow {
  key: string;
  ntp: string;
  cd: string;
  milestone: string | null;
  required: CdDateVal;
  start: CdDateVal;
  forecasts: CdForecastEntry[];
  float: number | null;
  left: number;
  used: number;
  progress: number | null;
  band: string;
}

export interface DrivingPathActivity {
  id: string;
  name?: string;
  finish?: string | number;
  tf?: number;
  drag?: number | null;
  preds?: string[];
}

export interface CdInterfacesResult {
  interchange?: { label?: string; cd: string; other?: string; moor?: string; rftDue: string; forecast: string | null; margin: number | null };
  storage?: { item?: string; mc?: string; required: string; freeDays: number; freeEnd: string; loadOut: string | null; paid: number | null };
  seasonal?: { from: string; to: string; clause?: string; status?: string; cds: Array<{ key: string; required: string; inside: boolean }> };
}

const sourceOf = (c: CdContractInput, id: string): CdSourceDef => {
  const s = (c.sources || []).find((x) => x.id === id);
  if (!s) throw new Error(`unknown source: ${id}`);
  return s;
};

export function monitorRows(
  contract: CdContractInput,
  { driver = defaultDriver(contract) as string, forecasts = null }: { driver?: string; forecasts?: Record<string, string> | null } = {},
): { driver: string; dataDate: CdDateVal; rows: CdMonitorRow[] } {
  const drv = sourceOf(contract, driver), dataDate = drv.dataDate || contract.dataDate;
  const eff = new Map((cdBook(contract) as Array<{ id: string; effective: string }>).map((b) => [b.id, b.effective]));
  const regFn = cdRegister as (c: unknown, o?: Record<string, unknown>) => { rows: Array<{ key: string; ntp: string; cd: string; actual?: string | null; maps?: { spider?: string }; required: string }> };
  const fcFn = forecastOf as (c: unknown, k: string, s: string, f?: unknown) => string | null;
  const timeFn = timeToCd as unknown as (o: Record<string, unknown>) => { forecasts: Array<{ source: string; float: number }>; left: number; used: number; progress: number | null; band: string };
  const rows: CdMonitorRow[] = regFn(contract, { driver, forecasts }).rows.filter((r) => !r.actual).map((r) => {
    const fc = (contract.sources || []).map((s) => ({ source: s.id, label: s.label, finish: s.id === driver ? fcFn(contract, r.key, s.id, forecasts) : fcFn(contract, r.key, s.id) }));
    const t = timeFn({ start: eff.get(r.ntp), required: r.required, dataDate, progress: ((contract.progress || {})[r.key]) ?? null, forecasts: fc.filter((f) => f.finish) });
    const float = new Map(t.forecasts.map((f) => [f.source, f.float]));
    return {
      key: r.key, ntp: r.ntp, cd: r.cd, milestone: r.maps ? r.maps.spider ?? null : null, required: r.required, start: eff.get(r.ntp),
      forecasts: fc.map((f) => ({ ...f, float: float.has(f.source) ? float.get(f.source)! : null })), float: float.has(driver) ? float.get(driver)! : null,
      left: t.left, used: t.used, progress: t.progress, band: t.band,
    };
  });
  return { driver, dataDate, rows };
}

const isoToDay = (iso: string): number => Math.round((utcOfIso(iso) as number) / DAY_MS);
const dayToIso = (d: number): string => new Date(d * DAY_MS).toISOString().slice(0, 10);

export function sourceSpread(rows: Array<{ key: string; forecasts: Array<{ finish?: CdDateVal }> }>): Array<{ key: string; earliest: CdDateVal; latest: CdDateVal; spread: number | null }> {
  if (rows.length) {
    const offsets = new Uint32Array(rows.length + 1);
    const flat: number[] = [];
    let ok = true;
    for (let i = 0; i < rows.length; i++) {
      offsets[i] = flat.length;
      for (const x of rows[i].forecasts) {
        if (!x.finish) continue;
        if (typeof x.finish !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(x.finish)) { ok = false; break; }
        flat.push(isoToDay(x.finish));
      }
      if (!ok) break;
    }
    offsets[rows.length] = flat.length;
    if (ok) {
      const wr = requireAnalysisWasm('sourceSpread', wasmCdSourceSpread(offsets, Int32Array.from(flat)), new Int32Array(rows.length * 3).fill(-2147483648));
      return rows.map((r, i) => {
        const mn = wr[i * 3], mx = wr[i * 3 + 1], sp = wr[i * 3 + 2];
        return { key: r.key, earliest: mn === -2147483648 ? null : dayToIso(mn), latest: mx === -2147483648 ? null : dayToIso(mx), spread: sp === -2147483648 ? null : sp };
      });
    }
  }
  return rows.map((r) => {
    const f = r.forecasts.map((x) => x.finish).filter(Boolean).sort();
    return { key: r.key, earliest: f[0] || null, latest: f[f.length - 1] || null, spread: f.length ? (daysBetween(f[0], f[f.length - 1]) as number) : null };
  });
}

export function drivingPath(acts: DrivingPathActivity[], targetId: string) {
  const by = new Map(acts.map((a, i) => [a.id, i]));
  const targetIdx = by.get(targetId);
  if (targetIdx === undefined) throw new Error(`unknown activity: ${targetId}`);
  const finishes = new Float64Array(acts.length);
  const offsets = new Uint32Array(acts.length + 1);
  const preds: number[] = [];
  let ok = true;
  for (let i = 0; i < acts.length; i++) {
    const f = acts[i].finish;
    if (typeof f === 'number') finishes[i] = f;
    else if (typeof f === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f)) finishes[i] = isoToDay(f);
    else if (f == null || f === '') finishes[i] = -1e15;
    else { ok = false; break; }
    offsets[i] = preds.length;
    for (const p of acts[i].preds || []) {
      const pi = by.get(p);
      if (pi !== undefined) preds.push(pi);
    }
  }
  offsets[acts.length] = preds.length;
  if (ok) {
    const wr = requireAnalysisWasm('drivingPath', wasmCdDrivingPath(finishes, offsets, Uint32Array.from(preds), targetIdx), new Int32Array(0));
    if (wr.length && wr[0] === -1) throw new Error(`logic loop at ${acts[wr[1]].id}`);
    return Array.from(wr, (idx) => {
      const a = acts[idx];
      return { id: a.id, name: a.name, finish: a.finish, tf: a.tf, drag: a.drag ?? null };
    });
  }
  const byAct = new Map(acts.map((a) => [a.id, a])), out: Array<{ id: string; name: string | undefined; finish: string | number | undefined; tf: number | undefined; drag: number | null }> = [], seen = new Set<string>();
  let a: DrivingPathActivity | null | undefined = byAct.get(targetId);
  if (!a) throw new Error(`unknown activity: ${targetId}`);
  while (a) {
    if (seen.has(a.id)) throw new Error(`logic loop at ${a.id}`);
    seen.add(a.id);
    out.push({ id: a.id, name: a.name, finish: a.finish, tf: a.tf, drag: a.drag ?? null });
    let next: DrivingPathActivity | null = null;
    for (const p of a.preds || []) { const q = byAct.get(p); if (q && (!next || (q.finish ?? '') > (next.finish ?? ''))) next = q; }
    a = next;
  }
  return out;
}

const inWindow = (iso: string, from: string, to: string): boolean => { const md = iso.slice(5); return from <= to ? md >= from && md <= to : md >= from || md <= to; };

export function interfaces(
  contract: CdContractInput,
  { driver = defaultDriver(contract) as string, rows = null }: { driver?: string; rows?: Array<{ key: string; required: string }> | null } = {},
): CdInterfacesResult {
  const I = contract.interfaces || {}, out: CdInterfacesResult = {};
  if (I.interchange) {
    const x = I.interchange, forecast = (x.forecast || {})[driver] || null;
    out.interchange = { label: x.label, cd: edate(x.ntp, x.months) as string, other: x.other, moor: x.moor, rftDue: x.rftDue, forecast, margin: forecast ? (daysBetween(forecast, x.rftDue) as number) : null };
  }
  if (I.storage) {
    const s = I.storage, freeIso = isoAddDays(s.required, s.freeDays) as string, loadOut = (s.loadOut || {})[driver] || null;
    out.storage = { item: s.item, mc: s.mc, required: s.required, freeDays: s.freeDays, freeEnd: freeIso, loadOut, paid: loadOut ? Math.max(0, daysBetween(freeIso, loadOut) as number) : null };
  }
  if (I.seasonal) {
    const w = I.seasonal, list = rows || (cdRegister(contract, { driver }) as { rows: Array<{ key: string; required: string; actual?: string | null }> }).rows.filter((r) => !r.actual);
    const mmdd = (s: string): number => Number(s.slice(0, 2)) * 100 + Number(s.slice(3, 5));
    const reqArr = new Uint32Array(list.length);
    for (let i = 0; i < list.length; i++) reqArr[i] = mmdd(list[i].required.slice(5));
    const wr = list.length ? requireAnalysisWasm('interfaces.seasonal', wasmCdSeasonalInside(reqArr, mmdd(w.from), mmdd(w.to)), new Uint8Array(list.length)) : null;
    out.seasonal = {
      from: w.from, to: w.to, clause: w.clause, status: w.status,
      cds: list.map((r, i) => ({ key: r.key, required: r.required, inside: wr ? wr[i] !== 0 : false })),
    };
  }
  return out;
}
