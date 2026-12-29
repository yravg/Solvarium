// XLG-179..182 (board 64): risk to each CD, LD exposure against the cap, a disputed term both ways, EoT notice / time bars, payment milestones
// that hang on a CD. Pure: JSON in, JSON out, ISO dates, CALENDAR days, money in the contract currency (whole units).
//
// pDates(samples, required, pValues?)  -> { n, p: { 50: iso, 80: iso, 90: iso }, meet (share of iterations finishing on or before required) }
//   samples = iteration finishes in days since 1970-01-01 (any order); P-values by Acumen's rule (analysis/risk/acumen.js acumenPValue, rounded to the day).
// ldExposure(rows, ld)  -> { rows: [{ key, required, forecast, p80, days, usd, p80Days, p80Usd }], total, p80Total, cap, capStatus, rateStatus, p80OfCap }
//   rows = [{ key, required, forecast, p80 }]; LD days = max(0, date - required); cap = pct % of the contract price.
// disputeReadings(contract, id, { forecast, p80 })  -> { id, key, readings: [{ party, days, book, required, late, ld, p80Late }], stakeDays, stakeUsd }
// eotTracker(eot, dataDate)  -> [{ id, first, label, notifyDue, notified, noticeDue, noticed, status ('in time' | 'late' | 'barred' | 'open'), lateDays }]
//   notify within notifyDays, EoT notice within noticeDays of the event's first day (calendar days); a notice after its due date is time-barred.
// paymentShifts(contract, registerRows)  -> [{ id, label, amount, plan, forecast, delta }]: last handover of the phase (planned / actual or forecast) + offset.

import { acumenPValue } from '../risk/acumen.ts';
import { cdRegister } from './cdRegister.ts';
import { daysBetween } from './cdRules.ts';
import { isoAddDays } from '../../util/dates.ts';
import { wasmCdRiskPdates, wasmCdRiskLdExposure, wasmCdRiskEotTracker } from '../../engine/analysisWasmBridge.ts';

export type CdRiskDate = any;

export interface CdLdInputRow {
  key: string;
  required: CdRiskDate;
  forecast?: CdRiskDate;
  p80?: CdRiskDate;
}

export interface CdLdTerms {
  rate: number;
  status?: string;
  cap?: { pct: number; of: number; status?: string } | null;
}

export interface CdDisputeDef {
  id: string;
  ntp: string;
  cd: string;
  platform?: string;
  code?: string;
  raised?: string;
  letter?: string;
  status?: string;
  readings?: Array<{ party: string; days: number; book?: boolean; note?: string }>;
}

export interface CdRiskContract {
  ld?: CdLdTerms | unknown;
  disputes?: CdDisputeDef[];
  cds?: Record<string, { planned?: string } | undefined>;
  payments?: Array<{ id: string; label: string; amount: number; phase: string; offset: number }>;
}

export interface EotTrackerInput {
  notifyDays?: number;
  noticeDays?: number;
  events?: Array<{ id: string; first: CdRiskDate; label: string; notified?: CdRiskDate; noticed?: CdRiskDate }>;
}

const DAY = 86400000;
const isoOfDay = (d: number): string => new Date(d * DAY).toISOString().slice(0, 10);
const dayOf = (iso: string): number => Math.round(Date.parse(iso + 'T00:00:00Z') / DAY);

export function pDates(samples: number[], required: CdRiskDate, pValues: number[] = [50, 80, 90]): { n: number; p: Record<number, CdRiskDate>; meet: number } {
  if (!Array.isArray(samples) || !samples.length || !samples.every(Number.isInteger)) throw new Error('pDates: samples must be a non-empty list of whole days');
  const req = dayOf(String(required));
  const wr = wasmCdRiskPdates(Float64Array.from(samples), req, Float64Array.from(pValues));
  if (wr) {
    const p: Record<number, CdRiskDate> = {};
    for (let i = 0; i < pValues.length; i++) p[pValues[i]] = isoOfDay(wr[2 + i]);
    return { n: wr[0], p, meet: wr[1] };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    n: sorted.length,
    p: Object.fromEntries(pValues.map((v) => [v, isoOfDay(Math.round(acumenPValue(sorted, v) as number))])),
    meet: sorted.filter((d) => d <= req).length / sorted.length,
  };
}

const lateDays = (date: CdRiskDate, required: CdRiskDate): number | null => (date ? Math.max(0, daysBetween(required, date) as number) : null);

export function ldExposure(rows: CdLdInputRow[], ld: CdLdTerms | unknown) {
  const terms = ld as CdLdTerms;
  const rate = terms.rate;
  if (rows.length) {
    const reqDays = new Float64Array(rows.length);
    const fcDays = new Float64Array(rows.length);
    const p80Days = new Float64Array(rows.length);
    for (let i = 0; i < rows.length; i++) {
      reqDays[i] = dayOf(String(rows[i].required));
      fcDays[i] = rows[i].forecast ? dayOf(String(rows[i].forecast)) : NaN;
      p80Days[i] = rows[i].p80 ? dayOf(String(rows[i].p80)) : NaN;
    }
    const wr = wasmCdRiskLdExposure(reqDays, fcDays, p80Days, rate, !!terms.cap, terms.cap ? terms.cap.pct : 0, terms.cap ? terms.cap.of : 0);
    if (wr) {
      const out = rows.map((r, i) => {
        const o = 4 + i * 4;
        return {
          key: r.key, required: r.required, forecast: r.forecast || null, p80: r.p80 || null,
          days: Number.isNaN(wr[o]) ? null : wr[o], usd: Number.isNaN(wr[o + 1]) ? null : wr[o + 1],
          p80Days: Number.isNaN(wr[o + 2]) ? null : wr[o + 2], p80Usd: Number.isNaN(wr[o + 3]) ? null : wr[o + 3],
        };
      });
      return {
        rows: out, rate, total: wr[0], p80Total: wr[1],
        cap: Number.isNaN(wr[2]) ? null : wr[2],
        capStatus: terms.cap ? terms.cap.status ?? null : null,
        rateStatus: terms.status,
        p80OfCap: Number.isNaN(wr[3]) ? null : wr[3],
      };
    }
  }
  const out = rows.map((r) => {
    const days = lateDays(r.forecast, r.required), p80Days = lateDays(r.p80, r.required);
    return { key: r.key, required: r.required, forecast: r.forecast || null, p80: r.p80 || null, days, usd: days == null ? null : days * rate, p80Days, p80Usd: p80Days == null ? null : p80Days * rate };
  });
  const total = out.reduce((s, r) => s + (r.usd || 0), 0), p80Total = out.reduce((s, r) => s + (r.p80Usd || 0), 0), cap = terms.cap ? Math.round((terms.cap.pct / 100) * terms.cap.of) : null;
  return { rows: out, rate, total, p80Total, cap, capStatus: terms.cap ? terms.cap.status ?? null : null, rateStatus: terms.status, p80OfCap: cap ? p80Total / cap : null };
}

export function disputeReadings(contract: CdRiskContract, id: string, { forecast = null, p80 = null }: { forecast?: CdRiskDate; p80?: CdRiskDate } = {}) {
  const d = (contract.disputes || []).find((x) => x.id === id);
  if (!d) throw new Error(`unknown dispute: ${id}`);
  const key = `${d.ntp}/${d.cd}`, base = (cdRegister(contract) as { rows: Array<{ key: string; required: string }> }).rows.find((r) => r.key === key);
  if (!base) throw new Error(`${id}: unknown CD ${key}`);
  const rate = (contract.ld as CdLdTerms).rate;
  // the reading replaces the days of the disputed item on its platform: the other terms of the CD stay as the book has them
  const book = (d.readings || []).find((x) => x.book);
  if (!book) throw new Error(`${id}: no reading is the book's`);
  const readings = (d.readings || []).map((rd) => {
    const bookDays = book.days, required = isoAddDays(base.required, rd.days - bookDays) as string, late = lateDays(forecast, required);
    return { party: rd.party, days: rd.days, book: !!rd.book, note: rd.note || '', required, late, ld: late == null ? null : late * rate, p80Late: lateDays(p80, required) };
  });
  if (readings.length < 2) throw new Error(`${id}: a dispute needs two readings`);
  const [a, b] = readings, stakeDays = Math.abs(daysBetween(a.required, b.required) as number);
  return { id, key, platform: d.platform, code: d.code, raised: d.raised, letter: d.letter, status: d.status, readings, stakeDays, stakeUsd: stakeDays * rate };
}

export function eotTracker(eot: EotTrackerInput, dataDate: CdRiskDate): Array<{ id: string; first: CdRiskDate; label: string; notifyDue: CdRiskDate; notified: CdRiskDate; noticeDue: CdRiskDate; noticed: CdRiskDate; status: 'in time' | 'late' | 'barred' | 'open'; lateDays: number }> {
  const evs = eot.events || [];
  if (evs.length) {
    const NONE = -2147483648;
    const firstD = new Int32Array(evs.length);
    const notifD = new Int32Array(evs.length);
    const noticD = new Int32Array(evs.length);
    for (let i = 0; i < evs.length; i++) {
      firstD[i] = dayOf(String(evs[i].first));
      notifD[i] = evs[i].notified ? dayOf(String(evs[i].notified)) : NONE;
      noticD[i] = evs[i].noticed ? dayOf(String(evs[i].noticed)) : NONE;
    }
    const wr = wasmCdRiskEotTracker(firstD, notifD, noticD, eot.notifyDays ?? 0, eot.noticeDays ?? 0, dayOf(String(dataDate)));
    if (wr) {
      const ST: Array<'in time' | 'late' | 'barred' | 'open'> = ['in time', 'late', 'barred', 'open'];
      return evs.map((e, i) => {
        const o = i * 4;
        return { id: e.id, first: e.first, label: e.label, notifyDue: isoOfDay(wr[o]), notified: e.notified || null, noticeDue: isoOfDay(wr[o + 1]), noticed: e.noticed || null, status: ST[wr[o + 2]], lateDays: wr[o + 3] };
      });
    }
  }
  return evs.map((e) => {
    const notifyDue = isoAddDays(e.first, eot.notifyDays ?? 0) as string, noticeDue = isoAddDays(e.first, eot.noticeDays ?? 0) as string;
    let status: 'in time' | 'late' | 'barred' | 'open', late = 0;
    if (e.noticed) {
      if (e.noticed > noticeDue) { status = 'barred'; late = daysBetween(noticeDue, e.noticed) as number; }
      else if (e.notified && e.notified > notifyDue) { status = 'late'; late = daysBetween(notifyDue, e.notified) as number; }
      else status = 'in time';
    } else if (dataDate > noticeDue) { status = 'barred'; late = daysBetween(noticeDue, dataDate) as number; }
    else status = 'open';
    return { id: e.id, first: e.first, label: e.label, notifyDue, notified: e.notified || null, noticeDue, noticed: e.noticed || null, status, lateDays: late };
  });
}

export function paymentShifts(
  contract: CdRiskContract,
  rows: Array<{ key: string; phase?: string; actual?: CdRiskDate; required?: CdRiskDate; forecast?: CdRiskDate }>,
): Array<{ id: string; label: string; amount: number; phase: string; offset: number; plan: CdRiskDate; forecast: CdRiskDate; delta: number | null }> {
  return (contract.payments || []).map((pm) => {
    const ph = rows.filter((r) => r.phase === pm.phase), max = (xs: CdRiskDate[]): CdRiskDate => xs.filter(Boolean).sort().pop() || null;
    const planned = max(ph.map((r) => ((contract.cds || {})[r.key] || {}).planned || (r.actual ? null : r.required))), fc = max(ph.map((r) => r.actual || r.forecast));
    const plan = planned ? (isoAddDays(planned, pm.offset) as string) : null, forecast = fc ? (isoAddDays(fc, pm.offset) as string) : null;
    return { id: pm.id, label: pm.label, amount: pm.amount, phase: pm.phase, offset: pm.offset, plan, forecast, delta: plan && forecast ? (daysBetween(plan, forecast) as number) : null };
  });
}
