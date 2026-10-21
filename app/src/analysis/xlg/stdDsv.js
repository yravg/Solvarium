// XLG-145..148 DSV profile of the report standard (board 57): section 5 of a diving vessel's DPR. Pure; clock times 'hh:mm' on the report
// day that starts at the cut-off (06:00), minutes as integers, weights in work days to 0.1.
// diveLog(dives, { dayStart, surdMin, minIntervalMin }) -> { dives, perDiver, totals }
//   dives: [{ no, diver, standby, ls, rb, lb, rs (left surface, reached bottom, left bottom, reached surface), depth (m), table: 'in-water'|'SurD-O2', task }]
//   Divers are role IDs ('Diver 03'), never names. bottom = L/B - R/B, in water = R/S - L/S, SurD minutes per SurD dive = surdMin (62).
//   perDiver: dives, in-water min, SurD min, standby count, shortest surface interval (next L/S - last R/S) with a check against minIntervalMin.
//   Times must run L/S <= R/B <= L/B <= R/S, else the dive is listed in `errors`.
// satStatus({ date, bellRuns, teams, rov, maxDays }) -> bell runs today / to date, team days in saturation (warning at maxDays), decompression day.
//   bellRuns: [{ date: ISO, lockOff: 'hh:mm', lockOn }]; teams: [{ team, storedOn: ISO, size, decompFrom: ISO | null, decompDays }]; rov: dives today.
// spoolProgress(lines) -> per sealine and total: new / installed / removal / removed spools, weight (work days), earned, %; gasket checked
//   against the flange class (900# R70, 1500# R71). lines: [{ sl, new, installed, removal, removed, cls, gasket, weight (d), pct, punch }]
// simopsConflicts(dives, others, rules) -> dives in a zone while a unit the zone's rule excludes works there (times as minutes of the day).
// dsvKpis({ log, dives, divesBefore, spools, forecast }) -> the KPI card of the DPR, from the same functions the blocks use.
import { clock, dayNo } from './fieldUtil.js';
import { classRollup } from './stdCore.js';

const off = (t, d0) => { const c = clock(t); return c == null ? NaN : (c - d0 + 1440) % 1440; };
export const GASKET = { '900#': 'R70', '1500#': 'R71' };

export function diveLog(dives, { dayStart = '06:00', surdMin = 62, minIntervalMin = 600 } = {}) {
  const d0 = clock(dayStart), errors = [], rows = [];
  for (const d of dives) {
    const [ls, rb, lb, rs] = [d.ls, d.rb, d.lb, d.rs].map(t => off(t, d0));
    if ([ls, rb, lb, rs].some(Number.isNaN) || !(ls <= rb && rb <= lb && lb <= rs)) { errors.push(d.no); continue; }
    rows.push({ no: d.no, diver: d.diver, standby: d.standby, depth: d.depth, table: d.table, task: d.task || '', ls, rs,
      bottom: lb - rb, inWater: rs - ls, surd: d.table === 'SurD-O2' ? surdMin : 0 });
  }
  const per = new Map();
  const get = (k) => { if (!per.has(k)) per.set(k, { diver: k, dives: 0, inWater: 0, surd: 0, standby: 0, interval: null, last: null }); return per.get(k); };
  for (const r of [...rows].sort((a, b) => a.ls - b.ls)) {
    const p = get(r.diver);
    if (p.last != null) p.interval = p.interval == null ? r.ls - p.last : Math.min(p.interval, r.ls - p.last);
    p.dives++; p.inWater += r.inWater; p.surd += r.surd; p.last = r.rs;
    get(r.standby).standby++;
  }
  const perDiver = [...per.values()].sort((a, b) => (a.diver < b.diver ? -1 : 1))
    .map(({ last, ...p }) => ({ ...p, intervalOk: p.interval == null || p.interval >= minIntervalMin }));
  const sum = (k) => rows.reduce((a, r) => a + r[k], 0);
  return { dives: rows, perDiver, errors, totals: { dives: rows.length, maxDepth: rows.reduce((a, r) => Math.max(a, r.depth), 0), bottom: sum('bottom'),
    inWater: sum('inWater'), inWaterH: Math.round(sum('inWater') / 6) / 10, surdRuns: rows.filter(r => r.surd).length, surd: sum('surd') } };
}

const days = (a, b) => dayNo(b) - dayNo(a);
export function satStatus({ date, bellRuns = [], teams = [], rov = 0, maxDays = 28 }) {
  const today = bellRuns.filter(b => b.date === date), toDate = bellRuns.filter(b => b.date <= date);
  const runMin = (b) => (clock(b.lockOn) - clock(b.lockOff) + 1440) % 1440;
  return {
    bellToday: today.length, bellToDate: toDate.length, bellMinToday: today.reduce((a, b) => a + runMin(b), 0), rov, maxDays,
    teams: teams.map(t => {
      const inSat = t.decompFrom ? days(t.storedOn, t.decompFrom) : days(t.storedOn, date);
      return { team: t.team, size: t.size, days: inSat, warn: inSat >= maxDays,
        decomp: t.decompFrom ? { day: days(t.decompFrom, date) + 1, of: t.decompDays } : null };
    }),
  };
}

export function spoolProgress(lines) {
  const rows = lines.map(l => {
    const w = Math.round(l.weight * 10), earned = Math.floor((w * l.pct + 50) / 100); // tenths of a work day, half up
    return { sl: l.sl, new: l.new, installed: l.installed, removal: l.removal, removed: l.removed, cls: l.cls, gasket: l.gasket,
      gasketOk: GASKET[l.cls] === l.gasket, weight: w / 10, pct: l.pct, earned: earned / 10, punch: l.punch || 0, today: l.today || '' };
  });
  const s = (k) => rows.reduce((a, r) => a + r[k], 0), w = Math.round(s('weight') * 10), e = Math.round(s('earned') * 10);
  return { rows, total: { new: s('new'), installed: s('installed'), removal: s('removal'), removed: s('removed'), weight: w / 10, earned: e / 10,
    pct: w ? Math.floor((e * 1000 * 2 + w) / (2 * w)) / 10 : 0, punch: s('punch') } };
}

/** dives: [{ no, zone, from, to }] (minutes of the report day); others: [{ unit, zone, from, to }]; rules: [{ zone, excludes: [unit], rule }] */
export function simopsConflicts(dives, others, rules) {
  const out = [];
  for (const d of dives) {
    const rule = rules.find(r => r.zone === d.zone);
    if (!rule) continue;
    for (const o of others) if (o.zone === d.zone && rule.excludes.includes(o.unit) && o.from < d.to && d.from < o.to) out.push({ dive: d.no, unit: o.unit, zone: d.zone, rule: rule.rule });
  }
  return out;
}

export function dsvKpis({ log, dives, divesBefore = 0, spools, forecast = null }) {
  const dl = diveLog(dives), sp = spoolProgress(spools).total, cl = classRollup(log).hours;
  return { divesToday: dl.totals.dives, divesToDate: divesBefore + dl.totals.dives, inWaterH: dl.totals.inWaterH, maxDepth: dl.totals.maxDepth,
    installed: sp.installed, new: sp.new, removed: sp.removed, removal: sp.removal, pct: sp.pct, forecast, op: cl.OP, wx: cl.WX, punch: sp.punch };
}
