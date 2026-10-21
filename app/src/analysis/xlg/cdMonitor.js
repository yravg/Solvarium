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

import { timeToCd, daysBetween, edate } from './cdRules.js';
import { isoAddDays } from '../../util/dates.js';
import { cdRegister, cdBook, defaultDriver, forecastOf } from './cdRegister.js';

const sourceOf = (c, id) => { const s = (c.sources || []).find((x) => x.id === id); if (!s) throw new Error(`unknown source: ${id}`); return s; };

export function monitorRows(contract, { driver = defaultDriver(contract), forecasts = null } = {}) {
  const drv = sourceOf(contract, driver), dataDate = drv.dataDate || contract.dataDate, eff = new Map(cdBook(contract).map((b) => [b.id, b.effective]));
  const rows = cdRegister(contract, { driver, forecasts }).rows.filter((r) => !r.actual).map((r) => {
    const fc = (contract.sources || []).map((s) => ({ source: s.id, label: s.label, finish: s.id === driver ? forecastOf(contract, r.key, s.id, forecasts) : forecastOf(contract, r.key, s.id) }));
    const t = timeToCd({ start: eff.get(r.ntp), required: r.required, dataDate, progress: ((contract.progress || {})[r.key]) ?? null, forecasts: fc.filter((f) => f.finish) });
    const float = new Map(t.forecasts.map((f) => [f.source, f.float]));
    return { key: r.key, ntp: r.ntp, cd: r.cd, milestone: r.maps ? r.maps.spider : null, required: r.required, start: eff.get(r.ntp),
      forecasts: fc.map((f) => ({ ...f, float: float.has(f.source) ? float.get(f.source) : null })), float: float.has(driver) ? float.get(driver) : null,
      left: t.left, used: t.used, progress: t.progress, band: t.band };
  });
  return { driver, dataDate, rows };
}

export function sourceSpread(rows) {
  return rows.map((r) => {
    const f = r.forecasts.map((x) => x.finish).filter(Boolean).sort();
    return { key: r.key, earliest: f[0] || null, latest: f[f.length - 1] || null, spread: f.length ? daysBetween(f[0], f[f.length - 1]) : null };
  });
}

export function drivingPath(acts, targetId) {
  const by = new Map(acts.map((a) => [a.id, a])), out = [], seen = new Set();
  let a = by.get(targetId);
  if (!a) throw new Error(`unknown activity: ${targetId}`);
  while (a) {
    if (seen.has(a.id)) throw new Error(`logic loop at ${a.id}`);
    seen.add(a.id);
    out.push({ id: a.id, name: a.name, finish: a.finish, tf: a.tf, drag: a.drag ?? null });
    let next = null;
    for (const p of a.preds || []) { const q = by.get(p); if (q && (!next || q.finish > next.finish)) next = q; }
    a = next;
  }
  return out;
}

const inWindow = (iso, from, to) => { const md = iso.slice(5); return from <= to ? md >= from && md <= to : md >= from || md <= to; };

export function interfaces(contract, { driver = defaultDriver(contract), rows = null } = {}) {
  const I = contract.interfaces || {}, out = {};
  if (I.interchange) {
    const x = I.interchange, forecast = (x.forecast || {})[driver] || null;
    out.interchange = { label: x.label, cd: edate(x.ntp, x.months), other: x.other, moor: x.moor, rftDue: x.rftDue, forecast, margin: forecast ? daysBetween(forecast, x.rftDue) : null };
  }
  if (I.storage) {
    const s = I.storage, freeIso = isoAddDays(s.required, s.freeDays), loadOut = (s.loadOut || {})[driver] || null;
    out.storage = { item: s.item, mc: s.mc, required: s.required, freeDays: s.freeDays, freeEnd: freeIso, loadOut, paid: loadOut ? Math.max(0, daysBetween(freeIso, loadOut)) : null };
  }
  if (I.seasonal) {
    const w = I.seasonal, list = rows || cdRegister(contract, { driver }).rows.filter((r) => !r.actual);
    out.seasonal = { from: w.from, to: w.to, clause: w.clause, status: w.status, cds: list.map((r) => ({ key: r.key, required: r.required, inside: inWindow(r.required, w.from, w.to) })) };
  }
  return out;
}
