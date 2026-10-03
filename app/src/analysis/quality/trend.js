// PRD US-Q01: score trend over the saved versions of the open project. Each version is scored exactly as the portfolio
// scores it (reports/portfolio.js scoreVersion: the Validation checks' health score), so this line and the portfolio's
// trend column agree. Versions that do not solve are skipped, not drawn as zero.
import { scoreVersion, DEFAULT_START } from '../reports/portfolio.js';

/** revs: [{ key, label, cutoff, project, startDate }] oldest first (useRevisions). → [{ key, label, cutoff, score }] */
export function scoreTrend(E, revs) {
  const out = [];
  for (const r of revs || []) {
    if (!r || !r.project) continue;
    let sv = null;
    try { sv = scoreVersion(E, r.project, r.startDate || DEFAULT_START); } catch { sv = null; }
    if (sv && sv.ok && sv.score != null) out.push({ key: r.key, label: r.label, cutoff: r.cutoff || null, score: sv.score });
  }
  return out;
}

/** Sparkline geometry for a score series on a 0..100 axis: { points 'x,y …', dots:[{x,y,score,label}], first, last, delta }. */
export function sparkline(series, w = 160, h = 36, pad = 4) {
  if (!series || series.length < 2) return null;
  const n = series.length, X = i => pad + ((w - 2 * pad) * i) / (n - 1), Y = v => h - pad - ((h - 2 * pad) * Math.max(0, Math.min(100, v))) / 100;
  const dots = series.map((p, i) => ({ x: X(i), y: Y(p.score), score: p.score, label: p.label }));
  const first = series[0].score, last = series[n - 1].score;
  return { points: dots.map(d => d.x.toFixed(1) + ',' + d.y.toFixed(1)).join(' '), dots, first, last, delta: Math.round((last - first) * 10) / 10 };
}
