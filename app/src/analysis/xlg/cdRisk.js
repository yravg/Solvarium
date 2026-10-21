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

import { acumenPValue } from '../risk/acumen.js';
import { cdRegister } from './cdRegister.js';
import { daysBetween } from './cdRules.js';
import { isoAddDays } from '../../util/dates.js';

const DAY = 86400000;
const isoOfDay = (d) => new Date(d * DAY).toISOString().slice(0, 10);
const dayOf = (iso) => Math.round(Date.parse(iso + 'T00:00:00Z') / DAY);

export function pDates(samples, required, pValues = [50, 80, 90]) {
  if (!Array.isArray(samples) || !samples.length || !samples.every(Number.isInteger)) throw new Error('pDates: samples must be a non-empty list of whole days');
  const sorted = [...samples].sort((a, b) => a - b), req = dayOf(required);
  return { n: sorted.length, p: Object.fromEntries(pValues.map((v) => [v, isoOfDay(Math.round(acumenPValue(sorted, v)))])), meet: sorted.filter((d) => d <= req).length / sorted.length };
}

const lateDays = (date, required) => (date ? Math.max(0, daysBetween(required, date)) : null);

export function ldExposure(rows, ld) {
  const rate = ld.rate, out = rows.map((r) => {
    const days = lateDays(r.forecast, r.required), p80Days = lateDays(r.p80, r.required);
    return { key: r.key, required: r.required, forecast: r.forecast || null, p80: r.p80 || null, days, usd: days == null ? null : days * rate, p80Days, p80Usd: p80Days == null ? null : p80Days * rate };
  });
  const total = out.reduce((s, r) => s + (r.usd || 0), 0), p80Total = out.reduce((s, r) => s + (r.p80Usd || 0), 0), cap = ld.cap ? Math.round((ld.cap.pct / 100) * ld.cap.of) : null;
  return { rows: out, rate, total, p80Total, cap, capStatus: ld.cap ? ld.cap.status : null, rateStatus: ld.status, p80OfCap: cap ? p80Total / cap : null };
}

export function disputeReadings(contract, id, { forecast = null, p80 = null } = {}) {
  const d = (contract.disputes || []).find((x) => x.id === id);
  if (!d) throw new Error(`unknown dispute: ${id}`);
  const key = `${d.ntp}/${d.cd}`, base = cdRegister(contract).rows.find((r) => r.key === key);
  if (!base) throw new Error(`${id}: unknown CD ${key}`);
  const rate = contract.ld.rate;
  // the reading replaces the days of the disputed item on its platform: the other terms of the CD stay as the book has them
  const book = (d.readings || []).find((x) => x.book);
  if (!book) throw new Error(`${id}: no reading is the book's`);
  const readings = d.readings.map((rd) => {
    const bookDays = book.days, required = isoAddDays(base.required, rd.days - bookDays), late = lateDays(forecast, required);
    return { party: rd.party, days: rd.days, book: !!rd.book, note: rd.note || '', required, late, ld: late == null ? null : late * rate, p80Late: lateDays(p80, required) };
  });
  if (readings.length < 2) throw new Error(`${id}: a dispute needs two readings`);
  const [a, b] = readings, stakeDays = Math.abs(daysBetween(a.required, b.required));
  return { id, key, platform: d.platform, code: d.code, raised: d.raised, letter: d.letter, status: d.status, readings, stakeDays, stakeUsd: stakeDays * rate };
}

export function eotTracker(eot, dataDate) {
  return (eot.events || []).map((e) => {
    const notifyDue = isoAddDays(e.first, eot.notifyDays), noticeDue = isoAddDays(e.first, eot.noticeDays);
    let status, late = 0;
    if (e.noticed) {
      if (e.noticed > noticeDue) { status = 'barred'; late = daysBetween(noticeDue, e.noticed); }
      else if (e.notified && e.notified > notifyDue) { status = 'late'; late = daysBetween(notifyDue, e.notified); }
      else status = 'in time';
    } else if (dataDate > noticeDue) { status = 'barred'; late = daysBetween(noticeDue, dataDate); }
    else status = 'open';
    return { id: e.id, first: e.first, label: e.label, notifyDue, notified: e.notified || null, noticeDue, noticed: e.noticed || null, status, lateDays: late };
  });
}

export function paymentShifts(contract, rows) {
  return (contract.payments || []).map((pm) => {
    const ph = rows.filter((r) => r.phase === pm.phase), max = (xs) => xs.filter(Boolean).sort().pop() || null;
    const planned = max(ph.map((r) => ((contract.cds || {})[r.key] || {}).planned || (r.actual ? null : r.required))), fc = max(ph.map((r) => r.actual || r.forecast));
    const plan = planned && isoAddDays(planned, pm.offset), forecast = fc && isoAddDays(fc, pm.offset);
    return { id: pm.id, label: pm.label, amount: pm.amount, phase: pm.phase, offset: pm.offset, plan, forecast, delta: plan && forecast ? daysBetween(plan, forecast) : null };
  });
}

