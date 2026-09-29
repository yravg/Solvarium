// Weather windows (F50): workability and waiting time from a hindcast series (parseHindcastSeries rows).
// An operation is workable at a step when Hs ≤ alpha × Hs limit and, when both are given, Tp lies in its
// range. Pure and seeded: the same series, limits and seed give the same numbers.
import { makeRng, pct } from './sample.js';

const workable = (r, op) => r.hs <= (op.alpha ?? 1) * op.hs && (r.tp == null || ((op.tpMin == null || r.tp >= op.tpMin) && (op.tpMax == null || r.tp <= op.tpMax)));

// Share of time workable per calendar month (0–1, null for a month with no data).
export function monthlyWorkability(rows, op) {
  const n = Array(12).fill(0), w = Array(12).fill(0);
  for (const r of rows) { const m = new Date(r.t).getUTCMonth(); n[m]++; if (workable(r, op)) w[m]++; }
  return n.map((k, m) => (k ? w[m] / k : null));
}

// Waiting time (hours) before a window of op.hours consecutive workable hours opens, for starts drawn at
// random steps inside `month` (0–11) across every year of the record. Starts with no window before the
// record ends are left out and counted. → { p50, p90, samples, noWindow } in hours, or null without starts.
export function waitingTime(rows, stepH, op, month, { samples = 500, seed = 1 } = {}) {
  const ok = rows.map(r => workable(r, op));
  const need = Math.max(1, Math.ceil(op.hours / stepH));
  const nextWin = new Int32Array(rows.length + 1).fill(-1); // first step ≥ i where a full window starts
  let run = 0;
  for (let i = rows.length - 1; i >= 0; i--) {
    run = ok[i] && (i + 1 >= rows.length || rows[i + 1].t - rows[i].t <= 1.5 * stepH * 3600e3) ? run + 1 : ok[i] ? 1 : 0;
    nextWin[i] = run >= need ? i : nextWin[i + 1];
  }
  const starts = rows.map((r, i) => (new Date(r.t).getUTCMonth() === month ? i : -1)).filter(i => i >= 0);
  if (!starts.length) return null;
  const rng = makeRng(seed), waits = [];
  let noWindow = 0;
  for (let k = 0; k < samples; k++) {
    const i = starts[Math.floor(rng() * starts.length)], j = nextWin[i];
    if (j < 0) noWindow++; else waits.push((rows[j].t - rows[i].t) / 3600e3);
  }
  waits.sort((a, b) => a - b);
  return waits.length ? { p50: pct(waits, 0.5), p90: pct(waits, 0.9), samples: waits.length, noWindow } : { p50: null, p90: null, samples: 0, noWindow };
}
