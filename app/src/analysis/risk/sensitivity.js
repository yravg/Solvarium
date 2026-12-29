// Read-outs of a simulation result (F27, F28): percentiles, milestone probabilities, cruciality and
// SSI tornados, driving paths with hidden-critical flags, merge bias and the pre-run heuristic.
// Tornados are ranked by cruciality or SSI, never by correlation (F27 acceptance).
import { pct } from './sample.js';

export const PLEVELS = [10, 20, 30, 40, 50, 60, 70, 80, 90];

export const wdAt = (r, t) => r.wdIdx[Math.max(0, Math.min(t, r.wdIdx.length - 1))];

// Finish percentiles (engine day index, exclusive finish) for tracked activity k.
export function percentiles(r, k = 0, arr) {
  const s = Array.from(arr || r.finish[k]).sort((a, b) => a - b);
  const out = {};
  for (const q of PLEVELS) out[q] = pct(s, q / 100);
  return out;
}

// Share of iterations finishing on or before day index `day` (exclusive finish ≤ day + 1).
export function probBy(r, k, day) {
  if (day == null) return null;
  const a = r.finish[k];
  let c = 0;
  for (let i = 0; i < a.length; i++) if (a[i] <= day + 1) c++;
  return c / a.length;
}

// Percentile rank of the deterministic finish (the "det. · P36" marker).
export function detRank(r, k = 0) {
  const d = r.det.EF[r.tracked[k]], a = r.finish[k];
  let c = 0;
  for (let i = 0; i < a.length; i++) if (a[i] <= d) c++;
  return c / a.length;
}

// Histogram of finishes in working days, bins of `w` wd. Returns [{ from, to, n }] with day indices.
export function histogram(r, k = 0, bins = 24) {
  const xs = r.finish[k];
  let lo = Infinity, hi = -Infinity;
  for (const x of xs) { if (x < lo) lo = x; if (x > hi) hi = x; }
  const span = Math.max(1, hi - lo + 1), w = Math.max(1, Math.ceil(span / bins));
  const out = [];
  for (let b = lo; b <= hi; b += w) out.push({ from: b, to: b + w - 1, n: 0 });
  for (const x of xs) out[Math.min(out.length - 1, Math.floor((x - lo) / w))].n++;
  return out;
}

// Duration tornado: SSI = criticality index × σ activity ÷ σ project (σ in working days).
export function ssiTornado(r, top = 6) {
  const sp = r.projSdWd || 0;
  return r.durStats.map(d => {
    const ci = r.crit[d.id] || 0;
    return { id: d.id, name: r.names[d.id], ci, sd: d.sd, ssi: sp > 0 ? ci * d.sd / sp : 0 };
  }).sort((a, b) => b.ssi - a.ssi).slice(0, top);
}

// Risk-event tornado: cruciality = share of iterations in which the event fired and a mapped activity was critical.
export function crucialityTornado(r, top = 6) {
  return r.events.slice().sort((a, b) => b.cruciality - a.cruciality).slice(0, top);
}

// Cost tornado: Pearson correlation of each activity's sampled duration and each risk event's firing
// with total cost, ranked by |r|. Returns [{ id, name, kind: 'activity' | 'event', r }]; [] without cost.
export function costTornado(r, top = 6) {
  if (!r.hasCost) return [];
  const n = r.iterations, c = r.cost, cm = c.reduce((a, b) => a + b, 0) / n;
  const cs = Math.sqrt(c.reduce((a, b) => a + (b - cm) ** 2, 0) / n);
  const E = r.events.length;
  const ev = r.events.map((e, k) => {
    let f = 0, fc = 0;
    for (let i = 0; i < n; i++) if (r.firedBits[i * E + k]) { f++; fc += c[i]; }
    const p = f / n, sd = Math.sqrt(p * (1 - p));
    return { id: e.id, name: e.id, kind: 'event', r: sd > 0 && cs > 0 ? (fc / n - p * cm) / (sd * cs) : 0 };
  });
  const acts = r.durStats.map(d => ({ id: d.id, name: r.names ? r.names[d.id] : d.id, kind: 'activity', r: d.costCorr || 0 }));
  return [...acts, ...ev].filter(x => x.r !== 0).sort((a, b) => Math.abs(b.r) - Math.abs(a.r)).slice(0, top);
}

// Driving paths grouped over iterations. Remaining = working days from the path's first start to its end;
// det. TF = smallest deterministic float on the path in working days. Hidden critical = TF > 0 and index ≥ 5%.
// hiddenAt: share of iterations from which a path with positive float is flagged hidden critical (default 10%).
export function pathTable(r, top = 4, hiddenAt = 0.1) {
  const tfWd = id => r.det.TF[id] || 0; // the CPM's TF is working days of the activity's own calendar
  const rows = r.paths.map((p, i) => {
    const first = p.acts[0], last = p.acts[p.acts.length - 1];
    const tf = Math.min(...p.acts.map(tfWd));
    return {
      n: i + 1, acts: p.acts, terminal: last, index: p.index, tf,
      remaining: wdAt(r, r.det.EF[last]) - wdAt(r, r.det.ES[first]),
      hidden: tf > 0 && p.index >= hiddenAt, critical: tf <= 0,
    };
  });
  const rest = rows.slice(top);
  return { rows: rows.slice(0, top), other: { count: rest.length, index: rest.reduce((s, x) => s + x.index, 0) } };
}

// Near-critical activities: criticality index between 10% and 90% with positive deterministic float.
export function nearCritical(r, top = 8, min = 0.1) {
  return Object.entries(r.crit).filter(([id, ci]) => ci >= min && (r.det.TF[id] || 0) > 0)
    .map(([id, ci]) => ({ id, name: r.names[id], ci, tf: r.det.TF[id] }))
    .sort((a, b) => b.ci - a.ci).slice(0, top);
}

// Merge-bias points: merge nodes whose P80 start is later than their deterministic start (working days).
export function mergeBias(r, top = 5, minGap = 1) {
  return r.merges.map(m => {
    // m.p80 is exact; m.es is thinned to 5,000 quantile points past 5,000 iterations, so its own P80 is only the fallback for an older result
    const p80 = m.p80 != null && !Number.isNaN(m.p80) ? m.p80 : pct(Array.from(m.es).sort((a, b) => a - b), 0.8), det = r.det.ES[m.id];
    return { id: m.id, name: r.names[m.id], det, p80, gap: wdAt(r, p80) - wdAt(r, det) };
  }).filter(x => x.gap >= Math.max(1, minGap)).sort((a, b) => b.gap - a.gap).slice(0, top);
}

// Convergence: P80 movement over the last 20% of iterations, in working days.
export function convergence(r) {
  const c = r.conv;
  if (c.length < 2) return { delta: 0, converged: false, points: c };
  const last = c[c.length - 1], ref = c[Math.max(0, Math.floor(c.length * 0.8) - 1)];
  const delta = Math.abs(last.p80 - ref.p80);
  return { delta, converged: delta <= 0.5, window: last.n - ref.n, points: c };
}

// Pre-run criticality heuristic per level-2 WBS chain (never called an index, never from iterations). Score =
// 0.6 × float margin (1 − smallest float in the chain ÷ largest such float) + 0.4 × share of the driving
// (zero-float) path that runs through the chain. WBS levels are split on ' / '; a one-level WBS is its own chain.
export const HEURISTIC_WEIGHTS = { float: 0.6, share: 0.4 };
export const wbsLevel2 = w => { const p = String(w || '').split(' / ').map(x => x.trim()).filter(Boolean); return p.length ? p.slice(0, 2).join(' / ') : 'All activities'; };
export function heuristic(project, cpm) {
  if (!project || !cpm || !cpm.TF) return [];
  const groups = new Map();
  for (const a of project.activities) {
    if (a.status === 'Complete' || a.kind === 'LOE') continue;
    const k = wbsLevel2(a.wbs);
    const g = groups.get(k) || { wbs: k, acts: [], minTF: Infinity, driving: 0 };
    g.acts.push(a.id); g.minTF = Math.min(g.minTF, cpm.TF[a.id] ?? Infinity);
    if ((cpm.TF[a.id] ?? Infinity) <= 0 && a.dur > 0) g.driving++;
    groups.set(k, g);
  }
  const list = [...groups.values()];
  const maxTF = Math.max(1, ...list.map(g => (isFinite(g.minTF) ? g.minTF : 0)));
  const nDriving = list.reduce((n, g) => n + g.driving, 0);
  return list.map(g => {
    const floatScore = isFinite(g.minTF) ? Math.max(0, 1 - g.minTF / maxTF) : 0, share = nDriving ? g.driving / nDriving : 0;
    return { ...g, floatScore, share, score: HEURISTIC_WEIGHTS.float * floatScore + HEURISTIC_WEIGHTS.share * share };
  }).sort((a, b) => b.score - a.score);
}

// One colour scale for criticality: 0 % green → 100 % red through amber. Shared by the Gantt colour mode and the
// Risk · Paths views so a percentage looks the same everywhere. t is clamped to 0..1.
const CI_STOPS = [[47, 158, 91], [227, 178, 60], [217, 72, 43]];
export const ciColor = t => {
  const x = Math.min(1, Math.max(0, Number.isFinite(+t) ? +t : 0)) * 2, i = Math.min(1, Math.floor(x)), f = x - i;
  return 'rgb(' + CI_STOPS[i].map((c, k) => Math.round(c + (CI_STOPS[i + 1][k] - c) * f)).join(',') + ')';
};
export const CI_GRADIENT = 'linear-gradient(90deg,' + ciColor(0) + ',' + ciColor(0.5) + ',' + ciColor(1) + ')';
// Tornado bars: colour by magnitude relative to the largest bar of the chart (the same green → red scale).
export const magnitudeColor = (v, max) => ciColor(max > 0 ? Math.abs(v) / max : 0);
export const NEAR_CRITICAL_TOP = 20; // US-PP01: the near-critical table lists the top 20 by criticality index
export const TOP_CHOICES = [10, 15, 20];
export const topOf = n => (TOP_CHOICES.includes(+n) ? +n : TOP_CHOICES[0]);

/**
 * Confidence results record (F48), one plain object per run that panels and exports read:
 *   { schema: 'confidence.v1', seed, iterations, fingerprint,
 *     rows: [{ k, id, name, p: { 10, 50, 80, 90 } (engine day, exclusive finish), cost: { 10, 50, 80, 90 } | null (k = 0 only),
 *              target (day | null), probTarget (0–1 | null), bins: [{ from, to, n }] }],
 *     drivers: { duration: [{ id, name, ci, sd, ssi }], risk: [{ id, cruciality, … }], cost: [{ id, name, kind, r }] } }
 * targets: { [k]: day index of the contract or target date } — a row without one has probTarget null.
 */
export function confidenceResults(r, { targets = {}, bins = 24, top = 10 } = {}) {
  const cost = r.hasCost ? (() => { const s = Array.from(r.cost).sort((a, b) => a - b); return { 10: pct(s, 0.1), 50: pct(s, 0.5), 80: pct(s, 0.8), 90: pct(s, 0.9) }; })() : null;
  const det0 = r.det && r.det.EF && r.tracked && r.tracked.length ? r.det.EF[r.tracked[0]] : null;
  const p0 = r.tracked && r.tracked.length ? percentiles(r, 0) : null;
  const contingencyWd = det0 != null && p0 && Number.isFinite(p0[80]) && r.wdIdx ? Math.max(0, wdAt(r, p0[80]) - wdAt(r, det0)) : null;
  return {
    schema: 'confidence.v1', seed: r.seed, iterations: r.iterations, fingerprint: r.fingerprint || null,
    contingencyP80Wd: contingencyWd,
    rows: r.tracked.map((id, k) => {
      const p = percentiles(r, k), target = targets[k] ?? null;
      return { k, id, name: (r.names && r.names[id]) || id, p: { 10: p[10], 50: p[50], 80: p[80], 90: p[90] }, cost: k === 0 ? cost : null, target, probTarget: probBy(r, k, target), bins: histogram(r, k, bins) };
    }),
    drivers: { duration: ssiTornado(r, top), risk: crucialityTornado(r, top), cost: costTornado(r, top) },
  };
}

// Markdown table of a confidence record (T-48-09): one row per tracked finish with P10–P90 dates, P50/P80 cost
// and the chance of meeting its target. fmt turns an engine day into a date string.
export function confidenceMd(cr, { fmt = t => String(t), title = 'Confidence results' } = {}) {
  const pc = p => (p == null || !Number.isFinite(p) ? '—' : Math.round(p * 100) + ' %');
  const c = x => (x == null || !Number.isFinite(x) ? '—' : Math.round(x).toLocaleString('en-GB'));
  const fd = t => (t == null || !Number.isFinite(t) ? '—' : fmt(t));
  const cont = cr.contingencyP80Wd != null && Number.isFinite(cr.contingencyP80Wd) ? ` · P80 contingency +${cr.contingencyP80Wd} wd` : '';
  const lines = [`# ${title}`, '', `${cr.iterations} iterations · seed ${cr.seed}${cr.fingerprint ? ' · #' + cr.fingerprint : ''}${cont}`, '',
    '| Finish | P10 | P50 | P80 | P90 | Cost P50 | Cost P80 | Target | P(meet) |', '|---|---|---|---|---|---|---|---|---|'];
  for (const r of cr.rows) lines.push(`| ${String(r.name).replace(/\|/g, '/')} | ${[10, 50, 80, 90].map(q => fd(r.p[q])).join(' | ')} | ${r.cost ? c(r.cost[50]) : '—'} | ${r.cost ? c(r.cost[80]) : '—'} | ${r.target == null || !Number.isFinite(r.target) ? '—' : fd(r.target + 1)} | ${pc(r.probTarget)} |`);
  return lines.join('\n') + '\n';
}

// Criticality record of a run, schema criticality.v1: per-activity index, driving paths ranked by share with
// deterministic float (wd) and the hidden-critical flag, merge-bias points, mode, iteration count and data date.
export function criticalityResults(r, { mode = 'pre', dataDate = null, hiddenAt = 0.1 } = {}) {
  const paths = pathTable(r, Infinity, hiddenAt).rows.map(p => ({ acts: p.acts, share: p.index, tf: p.tf, hidden: p.tf > 0 && p.index >= hiddenAt }));
  return { schema: 'criticality.v1', mode, iterations: r.iterations, seed: r.seed, dataDate, index: { ...r.crit },
    paths, hidden: [...new Set(paths.filter(p => p.hidden).flatMap(p => p.acts))], merges: mergeBias(r, Infinity) };
}

// Why a run no longer matches what is open: 'version' | 'schedule' | 'cost', or null when it still does.
// stamp and now: { cid, sched (schedule signature), cost (cost-input signature) }; a field missing on either side is not compared.
export function staleReason(stamp, now) {
  if (!stamp || !now) return null;
  const diff = k => stamp[k] != null && now[k] != null && stamp[k] !== now[k];
  return diff('cid') ? 'version' : diff('sched') ? 'schedule' : diff('cost') ? 'cost' : null;
}

// Results store per Projects-store version: record kind 'risk-result', one row per mode ('pre' / 'post'),
// not carried into a new version (a run belongs to the schedule it ran on). Rows keep the confidence and
// criticality records and the run stamp, not the per-iteration arrays.
export const RESULT_KIND = 'risk-result';
export function resultsStore(store, cid) {
  const rows = () => { try { return store.loadRecords(cid, RESULT_KIND); } catch { return []; } };
  return {
    // run: keep a finished run → the stored row
    save(r, stamp, { targets, dataDate } = {}) {
      const mode = stamp.mode === 'post' ? 'post' : 'pre';
      return store.saveRecord(cid, RESULT_KIND, { id: mode, at: stamp.at || new Date().toISOString(), stamp: { ...stamp, cid },
        confidence: confidenceResults(r, { targets }), criticality: criticalityResults(r, { mode, dataDate }) });
    },
    // read: the last run of a mode, or null ('No simulation yet')
    read: (mode = 'pre') => rows().find(x => x.id === mode) || null,
    // stale check against what is open now → 'version' | 'schedule' | 'cost' | null
    stale(mode, now) { const row = this.read(mode); return row ? staleReason(row.stamp, { cid, ...now }) : null; },
  };
}
