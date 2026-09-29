// Three-point uncertainty (F25): range validation, most-likely fallback and template expansion.
// Pure functions, no React; the Risk inputs screen and the tests share them.
export { checkOmlp as checkRange } from './sample.js';

// Most likely for an activity: remaining duration once it has started, else planned duration.
export const mostLikely = a => (a.status === 'Active' ? (a.remain ?? a.dur) : a.dur) || 0;

// Fill a missing or blank ML from the activity; a missing O or P collapses to ML (deterministic side).
export function withFallback(range, a) {
  const num = v => (v === '' || v == null || !Number.isFinite(+v) ? null : +v);
  const ml = num(range && range.ml) ?? mostLikely(a);
  return { ...range, o: num(range && range.o) ?? ml, ml, p: num(range && range.p) ?? ml, dist: (range && range.dist) || 'tri' };
}

// Uncertainty coverage (T-46-10): how many live activities (not complete, not LOE, duration > 0) carry O/ML/P,
// overall and on the critical path. critical: Set of ids (solveCPM().critical) or null.
// → { total, ranged, det, crit: [{ id, ranged }] in ES order when es is given }
export function coverage(project, inputs, critical, es) {
  const live = (project ? project.activities : []).filter(a => a.status !== 'Complete' && a.kind !== 'LOE' && mostLikely(a) > 0);
  const has = a => !!(inputs && inputs[a.id]);
  const ranged = live.filter(has).length;
  const crit = critical ? live.filter(a => critical.has(a.id)).map(a => ({ id: a.id, ranged: has(a) })) : [];
  if (es) crit.sort((x, y) => (es[x.id] ?? 0) - (es[y.id] ?? 0));
  return { total: live.length, ranged, det: live.length - ranged, crit };
}

// Starter templates (percent of ML). Round illustrative spreads, not calibrated benchmarks; 'custom' takes typed values.
export const TEMPLATES = [
  { id: 'marine', lo: 0.9, hi: 1.5 },
  { id: 'civil', lo: 0.9, hi: 1.3 },
  { id: 'mep', lo: 0.95, hi: 1.2 },
  { id: 'procure', lo: 0.95, hi: 1.4 },
  { id: 'custom', lo: 0.9, hi: 1.4 },
];

// Merge a template proposal into the inputs. Existing ranges are kept unless overwrite is on.
// → { next, applied: [ids written], kept: [ids left alone] }; `inputs` itself is never mutated (Undo keeps it).
export function applyTemplate(inputs, proposal, overwrite = false) {
  const next = { ...inputs }, applied = [], kept = [];
  for (const [id, r] of Object.entries(proposal || {})) {
    if (inputs[id] && !overwrite) { kept.push(id); continue; }
    next[id] = { ...r }; applied.push(id);
  }
  return { next, applied, kept };
}

// Percent template → days: O = ML × lo, P = ML × hi (0.1 d). Skips complete, LOE and short activities.
export function expandTemplate(project, { lo = 0.9, hi = 1.4, minDur = 3, filter, basis = 'template' } = {}) {
  const out = {};
  for (const a of project.activities) {
    if (a.status === 'Complete' || a.kind === 'LOE' || (a.dur || 0) < minDur) continue;
    if (filter && !filter(a)) continue;
    const ml = mostLikely(a);
    out[a.id] = { o: Math.round(ml * lo * 10) / 10, ml, p: Math.round(ml * hi * 10) / 10, dist: 'tri', basis };
  }
  return out;
}
