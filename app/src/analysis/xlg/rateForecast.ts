// XLG-224..227 earned rate and the forecast to the contract date (row 15, board 75). Pure; dates are ISO calendar days. The CD side reuses
// cdRules.js timeToCd (float = required - forecast finish, calendar days). Rust twin solvarium-xlg rates.rs.
//
// earnedVsPlanned(days, { planRate, planStart, total }) -> { rows, earned, planned, earnedPct, completePct, rolling7 }
// rateAlarm(rows, p10) -> { states, events }
// forecastFinish({ remaining, dataDate, methods, plan, milestone }) -> { rows, band }
// weeklyReport(days, { from, to }) -> { joints, perDay, prodMin, perProdH, u }
// actualsToDraft(days, { total, remainingDays, target }) -> { target, actualStart, firstDpr, done, pct, remainingDays, dprs }

import { r1, r2 } from './rateProfile.ts';
import { daysBetween, timeToCd } from './cdRules.ts';
import { addDays, dayNo } from './fieldUtil.ts';
import { wasmXlgEarnedVsPlanned, wasmXlgRateAlarm, wasmXlgWeeklyReport } from '../../engine/analysisWasmBridge.ts';

export interface EarnedDayInput {
  date: string;
  dpr: string;
  qty: number;
  prodMin: number;
  flag: string;
}

export interface EarnedRow {
  date: string;
  dpr: string;
  qty: number;
  cum: number;
  planCum: number;
  earnedPct: number;
  prodMin: number;
  avg3: number | null;
  flag: string;
  [k: string]: unknown;
}

export interface ForecastMethodInput {
  id: string;
  rate: number;
  basis?: string | null;
  source: string;
}

export interface ForecastMilestoneInput {
  id: string;
  r14: string;
  required: string;
  start: string;
}

export interface ForecastRow {
  id: string;
  rate: number;
  basis: string | null;
  days: number;
  finish: string;
  vsPlan: number;
  milestone: string;
  source: string;
  margin: number;
}

const mean = (a: number[]): number => a.reduce((s, x) => s + x, 0) / a.length;

export function earnedVsPlanned(days: EarnedDayInput[], { planRate, planStart, total }: { planRate: number; planStart: string; total: number }) {
  if (days.length) {
    const offsets = new Float64Array(days.length);
    const qtys = new Float64Array(days.length);
    for (let i = 0; i < days.length; i++) {
      offsets[i] = daysBetween(planStart, days[i].date) as number;
      qtys[i] = days[i].qty;
    }
    const wr = wasmXlgEarnedVsPlanned(offsets, qtys, planRate, total);
    if (wr) {
      const rows: EarnedRow[] = days.map((d, i) => {
        const b = 5 + i * 4;
        return { date: d.date, dpr: d.dpr, qty: d.qty, cum: wr[b], planCum: wr[b + 1], earnedPct: wr[b + 2], prodMin: d.prodMin, avg3: Number.isNaN(wr[b + 3]) ? null : wr[b + 3], flag: d.flag };
      });
      return { rows, earned: wr[0], planned: wr[1], earnedPct: wr[2], completePct: wr[3], rolling7: wr[4] };
    }
  }
  let cum = 0;
  const rows: EarnedRow[] = days.map((d, i) => {
    cum += d.qty;
    const planCum = planRate * ((daysBetween(planStart, d.date) as number) + 1);
    return { date: d.date, dpr: d.dpr, qty: d.qty, cum, planCum, earnedPct: Math.floor(cum / planCum * 100 + 0.5), prodMin: d.prodMin, avg3: i >= 2 ? r1(mean(days.slice(i - 2, i + 1).map((x) => x.qty))) : null, flag: d.flag };
  });
  const last = rows[rows.length - 1];
  return { rows, earned: last.cum, planned: last.planCum, earnedPct: last.earnedPct, completePct: r1(last.cum / total * 100), rolling7: r1(mean(days.slice(-7).map((x) => x.qty))) };
}

export function rateAlarm(rows: Array<{ date?: string; avg3?: number | null; [k: string]: unknown }>, p10: number) {
  if (rows.length) {
    const avg3 = new Float64Array(rows.length);
    for (let i = 0; i < rows.length; i++) avg3[i] = rows[i].avg3 == null ? NaN : (rows[i].avg3 as number);
    const wr = wasmXlgRateAlarm(avg3, p10);
    if (wr) {
      const MAP: Array<'' | 'raised' | 'on' | 'cleared'> = ['', 'raised', 'on', 'cleared'];
      const events: Array<{ date: string; kind: 'raised' | 'cleared'; avg3: number }> = [];
      const states: Array<'raised' | 'on' | 'cleared' | ''> = new Array(rows.length);
      for (let i = 0; i < rows.length; i++) {
        const st = MAP[wr[i]] || '';
        states[i] = st;
        if (st === 'raised' || st === 'cleared') events.push({ date: rows[i].date || '', kind: st, avg3: rows[i].avg3 as number });
      }
      return { states, events };
    }
  }
  let on = false;
  const events: Array<{ date: string; kind: 'raised' | 'cleared'; avg3: number }> = [];
  const states: Array<'raised' | 'on' | 'cleared' | ''> = rows.map((r) => {
    if (r.avg3 == null) return '';
    if (!on && r.avg3 < p10) { on = true; events.push({ date: r.date || '', kind: 'raised', avg3: r.avg3 }); return 'raised'; }
    if (on && r.avg3 >= p10) { on = false; events.push({ date: r.date || '', kind: 'cleared', avg3: r.avg3 }); return 'cleared'; }
    return on ? 'on' : '';
  });
  return { states, events };
}

export function forecastFinish({ remaining, dataDate, methods, plan, milestone }: { remaining: number; dataDate: string; methods: ForecastMethodInput[]; plan: string; milestone: ForecastMilestoneInput }) {
  for (const m of methods) if (!(m.rate > 0)) throw new Error(`${m.id}: a forecast needs a rate above 0`);
  const fin = (m: ForecastMethodInput): { days: number; finish: string } => { const days = Math.ceil(remaining / m.rate); return { days, finish: addDays(dataDate, days) as string }; };
  const p = methods.find((m) => m.id === plan);
  if (!p) throw new Error('no plan method: ' + plan);
  const planFinish = fin(p).finish;
  const rows: ForecastRow[] = methods.map((m) => {
    const f = fin(m), vsPlan = daysBetween(planFinish, f.finish) as number, ms = addDays(milestone.r14, vsPlan) as string;
    return { id: m.id, rate: m.rate, basis: m.basis || null, days: f.days, finish: f.finish, vsPlan, milestone: ms, source: m.source, margin: 0 };
  });
  const cd = timeToCd({ start: milestone.start, required: milestone.required, dataDate, forecasts: rows.map((r) => ({ source: r.id, finish: r.milestone })) as never[] }) as { forecasts: Array<{ float: number }> };
  rows.forEach((r, i) => { r.margin = cd.forecasts[i].float; });
  const at = (id: string) => rows.find((r) => r.id === id);
  return { rows, band: at('p90') && at('p10') ? { from: at('p90')!.finish, to: at('p10')!.finish } : null };
}

export function weeklyReport(days: Array<{ date: string; qty: number; prodMin: number }>, { from, to }: { from: string; to: string }) {
  if (days.length) {
    const dayNums = new Int32Array(days.length);
    const qtys = new Float64Array(days.length);
    const prodMins = new Float64Array(days.length);
    for (let i = 0; i < days.length; i++) { dayNums[i] = dayNo(days[i].date); qtys[i] = days[i].qty; prodMins[i] = days[i].prodMin; }
    const wr = wasmXlgWeeklyReport(dayNums, qtys, prodMins, dayNo(from), dayNo(to));
    if (wr) return { joints: wr[0], perDay: wr[1], prodMin: wr[2], perProdH: Number.isNaN(wr[3]) ? null : wr[3], u: wr[4] };
  }
  const w = days.filter((d) => d.date >= from && d.date <= to), n = (daysBetween(from, to) as number) + 1;
  const joints = w.reduce((s, d) => s + d.qty, 0), prodMin = w.reduce((s, d) => s + d.prodMin, 0);
  return { joints, perDay: r1(joints / n), prodMin, perProdH: prodMin ? r2(joints / (prodMin / 60)) : null, u: r2(prodMin / 60 / (24 * n)) };
}

export function actualsToDraft(days: Array<{ date: string; dpr: string; qty: number }>, { total, remainingDays, target }: { total: number; remainingDays: number; target: string }) {
  const first = days.find((d) => d.qty > 0), done = days.reduce((s, d) => s + d.qty, 0);
  return { target, actualStart: first ? first.date : null, firstDpr: first ? first.dpr : null, done, pct: r1(done / total * 100), remainingDays, dprs: days.length };
}
