// LD and standby exposure from a run (F29, F30). The LD date is always an input from the
// Contract/EoT register (engine day index); nothing here derives it from the schedule.
import { pct } from './sample.js';

// LD-days per iteration: calendar days the tracked finish runs past the LD date (finish day = t − 1).
export function ldDays(res, k, ldDay) {
  if (ldDay == null || !isFinite(ldDay)) return null;
  return res.finish[k].map(t => Math.max(0, t - 1 - ldDay));
}

// P50/P80/P90 LD-days, share of iterations owing LD, cap use at P90 and iterations hitting the cap.
export function ldSummary(days, capDays) {
  if (!days) return { refused: 'no LD date in the Contract/EoT register' };
  const s = days.slice().sort((a, b) => a - b), n = s.length;
  const p = q => pct(s, q);
  const cap = capDays > 0 ? capDays : null;
  return {
    p50: p(0.5), p80: p(0.8), p90: p(0.9), pLd: days.filter(d => d > 0).length / n, none: days.filter(d => d === 0).length / n,
    cap, capUse: cap ? Math.min(1, p(0.9) / cap) : null, capHits: cap ? days.filter(d => d >= cap).length : 0, n,
  };
}

// Histogram in the board's bins: 0, 1–2, 3–4, … 11–12, 13+.
export const LD_BINS = ['0', '1–2', '3–4', '5–6', '7–8', '9–10', '11–12', '13+'];
export function ldHistogram(days) {
  const h = LD_BINS.map(() => 0);
  for (const d of days) h[d === 0 ? 0 : Math.min(7, Math.ceil(d / 2))]++;
  return h;
}

// Weather downtime and standby (wd) at P50/P80/P90, and net of allowance.
export function weatherSummary(res) {
  if (!res || !res.weather) return null;
  const s = a => { const x = a.slice().sort((p, q) => p - q); return { p50: pct(x, 0.5), p80: pct(x, 0.8), p90: pct(x, 0.9) }; };
  return { down: s(res.weather.down), claim: s(res.weather.claim), treatment: res.weather.treatment, acts: res.weather.acts };
}

// Hindcast CSV: month,workable (0–1 or %), 12 rows. Returns { monthly } or { error } naming the problem.
export function parseHindcast(text) {
  const M = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const monthly = Array(12).fill(null);
  for (const l of String(text).replace(/\r/g, '').split('\n')) {
    const [m, v] = l.split(',').map(x => (x || '').trim());
    if (!m || !v) continue;
    const i = /^\d+$/.test(m) ? +m - 1 : M.indexOf(m.slice(0, 3).toLowerCase());
    let w = parseFloat(v); if (v.endsWith('%') || w > 1) w /= 100;
    if (i >= 0 && i < 12 && w >= 0 && w <= 1) monthly[i] = w;
  }
  const miss = monthly.map((w, i) => (w == null ? M[i] : null)).filter(Boolean);
  return miss.length ? { error: `hindcast is missing months: ${miss.join(', ')}` } : { monthly };
}
