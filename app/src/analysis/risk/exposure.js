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

// Exposure export (F30): { md, csv } for the whole-works LD position of one run. Both open with a
// placeholder warning while the LD rate or cap is not set in Project setup. money = { ldRate, ldCap };
// meta = { project, rev, seed, iterations, ldDate, fmt(t) → finish label }.
export function exposureExport(res, ldDay, capDays, money, meta) {
  const days = ldDays(res, 0, ldDay);
  if (!days) return null;
  const S = ldSummary(days, capDays), m = money || {};
  const placeholder = m.ldRate == null || m.ldCap == null;
  const warn = 'PLACEHOLDER RATES: the LD rate or cap is not confirmed in Project setup; money figures are indicative only.';
  const money$ = d => { if (m.ldRate == null) return 'no rate set'; const v = d * m.ldRate; return String(m.ldCap != null ? Math.min(v, m.ldCap) : v); };
  const head = `${meta.project} · ${meta.rev} · seed ${meta.seed} · ${meta.iterations} iterations · LD date ${meta.ldDate}`;
  const md = [
    ...(placeholder ? [`> **${warn}**`, ''] : []),
    `# LD exposure`, '', head, '',
    '| Point | LD days | Exposure |', '|---|---:|---:|',
    ...[['P50', S.p50], ['P80', S.p80], ['P90', S.p90]].map(([p, d]) => `| ${p} | ${d} | ${money$(d)} |`),
    '', `Share of iterations owing LD: ${(S.pLd * 100).toFixed(1)}%`,
    S.cap ? `LD cap: ${S.cap} days, reached in ${S.capHits} of ${S.n} iterations` : 'LD cap: none set',
    `LD rate: ${m.ldRate ?? 'not set'} · LD cap (money): ${m.ldCap ?? 'not set'}`,
    '', 'LD is shown apart and is never netted into cost contingency.',
  ].join('\n');
  const csv = [
    ...(placeholder ? ['# ' + warn] : []), '# ' + head,
    'iteration,finish,LD-days,exposure',
    ...days.map((d, i) => `${i + 1},${meta.fmt ? meta.fmt(res.finish[0][i]) : res.finish[0][i]},${d},${money$(d)}`),
  ].join('\n');
  return { md, csv, placeholder, summary: S };
}

// Money exposure per iteration (F30): LD money (days × rate, capped in days and in money) for the whole
// works (k = 0) or one sectional milestone (k = its tracked index), plus vessel standby (weather downtime
// wd × day rate). A missing rate gives null for that part ('No rate set'), never zero; any total built from
// a placeholder (unconfirmed) rate keeps placeholder = true.
// o = { ldDay, k, capDays, ldRate, ldCap, dayRate, confirmed: { ldRate, ldCap, dayRate } }
export function exposureMoney(res, o = {}) {
  const days = ldDays(res, o.k || 0, o.ldDay);
  const capD = o.capDays > 0 ? o.capDays : Infinity, capM = o.ldCap != null ? +o.ldCap : Infinity;
  const ld = days && o.ldRate != null ? days.map(d => Math.min(Math.min(d, capD) * o.ldRate, capM)) : null;
  const down = res.weather ? res.weather.down : null;
  const standby = down && o.dayRate != null ? Array.from(down, d => d * o.dayRate) : null;
  const total = ld || standby ? res.finish[0].map((_, i) => (ld ? ld[i] : 0) + (standby ? standby[i] : 0)) : null;
  const P = a => { if (!a) return null; const s = Array.from(a).sort((x, y) => x - y); return { p50: pct(s, 0.5), p80: pct(s, 0.8), p90: pct(s, 0.9) }; };
  const c = o.confirmed || {}, used = [ld && 'ldRate', ld && o.ldCap != null && 'ldCap', standby && 'dayRate'].filter(Boolean);
  return { ld, standby, total, ldP: P(ld), standbyP: P(standby), totalP: P(total), noLdRate: !!days && o.ldRate == null, noDayRate: !!down && o.dayRate == null, placeholder: used.some(k => !c[k]) };
}
