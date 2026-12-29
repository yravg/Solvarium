// F155 weather windows and downtime (XLG-234, board 15; Rust port engine-rs crate solvarium-xlg, module weather). Pure: no Date, no DOM.
//
// weatherDowntime({ acts, limits, series }) -> { acts: [Act], vessels: [{ id, lost, delay }], finish, finish2, delta, lost }
//   acts   [{ id, vessel?, op?, start, end }]   engine days, end exclusive; op = the limit key (the window passes sequence.js phaseOf)
//   limits [{ op, hs?, wind? }]                 a day is workable for op when Hs <= hs and wind <= wind (a null / missing limit is no limit);
//                                               an act whose op has no limit row is always workable
//   series [{ day, hs?, wind? }]                the daily metocean values the planner pasted (or the demo series); a day not in the series,
//                                               or a null value, is workable (no data = no stop); a repeated day: the last row wins
//   Act = { id, vessel, op, start, end, workable, start2, end2, lost, delay }
//     workable = workable days inside the planned [start, end)
//     per vessel in start order (then input order): start2 = start + carry, the act then needs (end - start) workable days from start2;
//     every unworkable day on the way is lost; end2 = the day after the last workable day it used; delay = end2 - end;
//     carry = the largest delay of the earlier acts of that vessel (the vessel row is chained FS, as the workbook import links it).
//     An act without a vessel carries nothing. A zero-length act moves with its carry and loses nothing.
//   vessels: in order of first appearance; lost = sum of lost days, delay = the largest delay. finish / finish2 = the latest end / end2
//   (0 without acts); delta = finish2 - finish; lost = the sum over every act.
// shortcut: the moved dates are the vessel row chain only; links between vessels follow when the scenario is solved (F155 writes the
//   walked spans as durations and the CPM ripples them), a cross-vessel wait does not feed back into the weather walk.
// Refusals (Error): a non-integer start / end or end < start, a series day that is not an integer, a limit that is not a number >= 0,
//   more than 3,650 lost days on one act.

import { wasmXlgWeatherDowntime } from '../../engine/analysisWasmBridge.ts';

const MAX_LOST = 3650;
const lim = (v: any = undefined, what: any = undefined) => {
  if (v == null) return null;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) throw new Error(`${what} must be a number >= 0`);
  return v;
};

export function weatherDowntime({ acts = [], limits = [], series = [] }: any) {
  const L = new Map(limits.map((l: any = undefined) => [l.op, { hs: lim(l.hs, `limit ${l.op} hs`), wind: lim(l.wind, `limit ${l.op} wind`) }]));
  const S = new Map();
  for (const s of series) {
    if (!Number.isInteger(s.day)) throw new Error('series day must be an integer');
    S.set(s.day, s);
  }
  const ok = (op: any = undefined, d: any = undefined) => {
    const l: any = L.get(op), s: any = S.get(d);
    if (!l || !s) return true;
    return !(l.hs != null && s.hs != null && s.hs > l.hs) && !(l.wind != null && s.wind != null && s.wind > l.wind);
  };
  for (const a of acts) if (!Number.isInteger(a.start) || !Number.isInteger(a.end) || a.end < a.start) throw new Error(`act ${a.id}: start / end must be integer days, end >= start`);
  if (acts.length > 0) {
    let minDay = Infinity, maxDay = -Infinity;
    for (const d of S.keys()) { if (d < minDay) minDay = d; if (d > maxDay) maxDay = d; }
    const span = S.size ? maxDay - minDay + 1 : 0;
    if (span <= 200000) {
      const n = acts.length;
      const opKeys = [...L.keys()];
      const opIdx = new Map<any, number>(opKeys.map((k, idx) => [k, idx]));
      const limitHs = new Float64Array(opKeys.length);
      const limitWind = new Float64Array(opKeys.length);
      for (let i = 0; i < opKeys.length; i++) {
        const l: any = L.get(opKeys[i]);
        limitHs[i] = l.hs == null ? Number.NaN : l.hs;
        limitWind[i] = l.wind == null ? Number.NaN : l.wind;
      }
      const vesselOrder: any[] = [];
      const vesselIdx = new Map<any, number>();
      const starts = new Int32Array(n), ends = new Int32Array(n), vesselIds = new Int32Array(n), opIds = new Int32Array(n);
      for (let i = 0; i < n; i++) {
        const a = acts[i];
        starts[i] = a.start | 0;
        ends[i] = a.end | 0;
        if (a.vessel == null) {
          vesselIds[i] = -1;
        } else {
          let vi = vesselIdx.get(a.vessel);
          if (vi === undefined) { vi = vesselOrder.length; vesselIdx.set(a.vessel, vi); vesselOrder.push(a.vessel); }
          vesselIds[i] = vi;
        }
        const oi = opIdx.get(a.op);
        opIds[i] = oi === undefined ? -1 : oi;
      }
      const seriesHs = new Float64Array(span);
      const seriesWind = new Float64Array(span);
      seriesHs.fill(Number.NaN);
      seriesWind.fill(Number.NaN);
      if (span > 0) {
        for (const [d, s] of S.entries()) {
          const idx = d - minDay;
          if (s.hs != null) seriesHs[idx] = s.hs;
          if (s.wind != null) seriesWind[idx] = s.wind;
        }
      }
      const raw = wasmXlgWeatherDowntime(
        starts, ends, vesselIds, opIds,
        limitHs, limitWind,
        span > 0 ? minDay | 0 : 0,
        seriesHs, seriesWind,
        vesselOrder.length,
      );
      if (raw) {
        if (raw[0] >= 0) throw new Error(`act ${acts[raw[0]].id}: more than 3,650 lost days`);
        const outActs = new Array(n);
        let finish = 0, finish2 = 0, totalLost = 0;
        for (let i = 0; i < n; i++) {
          const a = acts[i], b = 1 + i * 5;
          const end2 = raw[b + 2], lost = raw[b + 3];
          outActs[i] = {
            id: a.id, vessel: a.vessel ?? null, op: a.op ?? null,
            start: a.start, end: a.end,
            workable: raw[b], start2: raw[b + 1], end2, lost, delay: raw[b + 4],
          };
          if (a.end > finish) finish = a.end;
          if (end2 > finish2) finish2 = end2;
          totalLost += lost;
        }
        const vBase = 1 + n * 5;
        const vessels = vesselOrder.map((id, vi) => ({
          id, lost: raw[vBase + vi * 2], delay: raw[vBase + vi * 2 + 1],
        }));
        return { acts: outActs, vessels, finish, finish2, delta: finish2 - finish, lost: totalLost };
      }
    }
  }
  const out = acts.map((a: any = undefined) => ({ id: a.id, vessel: a.vessel ?? null, op: a.op ?? null, start: a.start, end: a.end, workable: 0, start2: a.start, end2: a.end, lost: 0, delay: 0 }));
  const order = out.map((a: any = undefined, i: any = undefined) => i).sort((x: any, y: any) => out[x].start - out[y].start || x - y);
  const carry = new Map();
  for (const i of order) {
    const a = out[i];
    for (let d = a.start; d < a.end; d++) if (ok(a.op, d)) a.workable++;
    a.start2 = a.start + (a.vessel != null ? carry.get(a.vessel) || 0 : 0);
    let d = a.start2;
    for (let need = a.end - a.start; need > 0; d++) {
      if (ok(a.op, d)) need--;
      else if (++a.lost > MAX_LOST) throw new Error(`act ${a.id}: more than 3,650 lost days`);
    }
    a.end2 = d; a.delay = a.end2 - a.end;
    if (a.vessel != null) carry.set(a.vessel, Math.max(carry.get(a.vessel) || 0, a.delay));
  }
  const vessels: any[] = [];
  for (const a of out) {
    if (a.vessel == null) continue;
    let v = vessels.find((x: any = undefined) => x.id === a.vessel);
    if (!v) vessels.push(v = { id: a.vessel, lost: 0, delay: 0 });
    v.lost += a.lost; v.delay = Math.max(v.delay, a.delay);
  }
  const finish = out.reduce((m: any = undefined, a: any = undefined) => Math.max(m, a.end), 0), finish2 = out.reduce((m: any = undefined, a: any = undefined) => Math.max(m, a.end2), 0);
  return { acts: out, vessels, finish, finish2, delta: finish2 - finish, lost: out.reduce((n: any = undefined, a: any = undefined) => n + a.lost, 0) };
}
