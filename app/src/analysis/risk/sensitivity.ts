// Read-outs of a simulation result (F27, F28): percentiles, milestone probabilities, cruciality and
// SSI tornados, driving paths with hidden-critical flags, merge bias and the pre-run heuristic.
// Tornados are ranked by cruciality or SSI, never by correlation (F27 acceptance).
import { pct } from './sample.ts';
import { wasmCostTornadoEvents, wasmHistogram } from '../../engine/analysisWasmBridge.ts';

export const PLEVELS: any = [10, 20, 30, 40, 50, 60, 70, 80, 90];

export const wdAt: any = (r: any = undefined, t: any = undefined) => r.wdIdx[Math.max(0, Math.min(t, r.wdIdx.length - 1))];

// Finish percentiles (engine day index, exclusive finish) for tracked activity k.
export function percentiles(r: any = undefined, k: any = 0, arr: any = undefined) {
  const s: any = Array.from(arr || r.finish[k]).sort((a: any = undefined, b: any = undefined) => a - b);
  const out: Record<string, any> = {};
  for (const q of PLEVELS) out[q] = pct(s, q / 100);
  return out;
}

// Share of iterations finishing on or before day index `day` (exclusive finish ≤ day + 1).
export function probBy(r: any = undefined, k: any = undefined, day: any = undefined) {
  if (day == null) return null;
  const a: any = r.finish[k];
  let c: any = 0;
  for (let i: any = 0; i < a.length; i++) if (a[i] <= day + 1) c++;
  return c / a.length;
}

// Percentile rank of the deterministic finish (the "det. · P36" marker).
export function detRank(r: any = undefined, k: any = 0) {
  const d: any = r.det.EF[r.tracked[k]], a = r.finish[k];
  let c: any = 0;
  for (let i: any = 0; i < a.length; i++) if (a[i] <= d) c++;
  return c / a.length;
}

// Histogram of finishes in working days, bins of `w` wd. Returns [{ from, to, n }] with day indices.
export function histogram(r: any = undefined, k: any = 0, bins: any = 24) {
  const xs: any = r.finish[k];
  const wasmRes = wasmHistogram(xs, bins);
  if (wasmRes) return wasmRes;
  let lo: any = Infinity, hi = -Infinity;
  for (const x of xs) { if (x < lo) lo = x; if (x > hi) hi = x; }
  const span: any = Math.max(1, hi - lo + 1), w = Math.max(1, Math.ceil(span / bins));
  const out: any[] = [];
  for (let b: any = lo; b <= hi; b += w) out.push({ from: b, to: b + w - 1, n: 0 });
  for (const x of xs) out[Math.min(out.length - 1, Math.floor((x - lo) / w))].n++;
  return out;
}

// Duration tornado: SSI = criticality index × σ activity ÷ σ project (σ in working days).
export function ssiTornado(r: any = undefined, top: any = 6) {
  const sp: any = r.projSdWd || 0;
  return r.durStats.map((d: any) => {
    const ci: any = r.crit[d.id] || 0;
    return { id: d.id, name: r.names[d.id], ci, sd: d.sd, ssi: sp > 0 ? ci * d.sd / sp : 0 };
  }).sort((a: any = undefined, b: any = undefined) => b.ssi - a.ssi).slice(0, top);
}

// Risk-event tornado: cruciality = share of iterations in which the event fired and a mapped activity was critical.
export function crucialityTornado(r: any = undefined, top: any = 6) {
  return r.events.slice().sort((a: any = undefined, b: any = undefined) => b.cruciality - a.cruciality).slice(0, top);
}

// Cost tornado: Pearson correlation of each activity's sampled duration and each risk event's firing
// with total cost, ranked by |r|. Returns [{ id, name, kind: 'activity' | 'event', r }]; [] without cost.
export function costTornado(r: any = undefined, top: any = 6) {
  if (!r.hasCost) return [];
  const E: any = r.events.length;
  const wasmCorr = E > 0 ? wasmCostTornadoEvents(r.cost, r.firedBits, E) : null;
  const ev: any = wasmCorr
    ? r.events.map((e: any = undefined, k: any = undefined) => ({ id: e.id, name: e.id, kind: 'event', r: wasmCorr[k] }))
    : (() => {
        const n: any = r.iterations, c = r.cost, cm = c.reduce((a: any = undefined, b: any = undefined) => a + b, 0) / n;
        const cs: any = Math.sqrt(c.reduce((a: any = undefined, b: any = undefined) => a + (b - cm) ** 2, 0) / n);
        return r.events.map((e: any = undefined, k: any = undefined) => {
          let f: any = 0, fc = 0;
          for (let i: any = 0; i < n; i++) if (r.firedBits[i * E + k]) { f++; fc += c[i]; }
          const p: any = f / n, sd = Math.sqrt(p * (1 - p));
          return { id: e.id, name: e.id, kind: 'event', r: sd > 0 && cs > 0 ? (fc / n - p * cm) / (sd * cs) : 0 };
        });
      })();
  const acts: any = r.durStats.map((d: any) => ({ id: d.id, name: r.names ? r.names[d.id] : d.id, kind: 'activity', r: d.costCorr || 0 }));
  return [...acts, ...ev].filter(x => x.r !== 0).sort((a: any = undefined, b: any = undefined) => Math.abs(b.r) - Math.abs(a.r)).slice(0, top);
}

// Driving paths grouped over iterations. Remaining = working days from the path's first start to its end;
// det. TF = smallest deterministic float on the path in working days. Hidden critical = TF > 0 and index ≥ 5%.
// hiddenAt: share of iterations from which a path with positive float is flagged hidden critical (default 10%).
export function pathTable(r: any = undefined, top: any = 4, hiddenAt: any = 0.1) {
  const tfWd: any = (id: any) => r.det.TF[id] || 0; // the CPM's TF is working days of the activity's own calendar
  const rows: any = r.paths.map((p: any = undefined, i: any = undefined) => {
    const first: any = p.acts[0], last = p.acts[p.acts.length - 1];
    const tf: any = Math.min(...p.acts.map(tfWd));
    return {
      n: i + 1, acts: p.acts, terminal: last, index: p.index, tf,
      remaining: wdAt(r, r.det.EF[last]) - wdAt(r, r.det.ES[first]),
      hidden: tf > 0 && p.index >= hiddenAt, critical: tf <= 0,
    };
  });
  const rest: any = rows.slice(top);
  return { rows: rows.slice(0, top), other: { count: rest.length, index: rest.reduce((s: any = undefined, x: any = undefined) => s + x.index, 0) } };
}

// Near-critical activities: criticality index between 10% and 90% with positive deterministic float.
export function nearCritical(r: any = undefined, top: any = 8, min: any = 0.1) {
  return Object.entries(r.crit).filter(([id, ci]: any = undefined) => ci >= min && (r.det.TF[id] || 0) > 0)
    .map(([id, ci]: any = undefined) => ({ id, name: r.names[id], ci, tf: r.det.TF[id] }))
    .sort((a: any = undefined, b: any = undefined) => b.ci - a.ci).slice(0, top);
}

// Merge-bias points: merge nodes whose P80 start is later than their deterministic start (working days).
export function mergeBias(r: any = undefined, top: any = 5, minGap: any = 1) {
  return r.merges.map((m: any) => {
    // m.p80 is exact; m.es is thinned to 5,000 quantile points past 5,000 iterations, so its own P80 is only the fallback for an older result
    const p80: any = m.p80 != null && !Number.isNaN(m.p80) ? m.p80 : pct(Array.from(m.es).sort((a: any = undefined, b: any = undefined) => a - b), 0.8), det = r.det.ES[m.id];
    return { id: m.id, name: r.names[m.id], det, p80, gap: wdAt(r, p80) - wdAt(r, det) };
  }).filter((x: any) => x.gap >= Math.max(1, minGap)).sort((a: any = undefined, b: any = undefined) => b.gap - a.gap).slice(0, top);
}

// Convergence: P80 movement over the last 20% of iterations, in working days.
export function convergence(r: any = undefined) {
  const c: any = r.conv;
  if (c.length < 2) return { delta: 0, converged: false, points: c };
  const last: any = c[c.length - 1], ref = c[Math.max(0, Math.floor(c.length * 0.8) - 1)];
  const delta: any = Math.abs(last.p80 - ref.p80);
  return { delta, converged: delta <= 0.5, window: last.n - ref.n, points: c };
}

// Pre-run criticality heuristic per level-2 WBS chain (never called an index, never from iterations). Score =
// 0.6 × float margin (1 − smallest float in the chain ÷ largest such float) + 0.4 × share of the driving
// (zero-float) path that runs through the chain. WBS levels are split on ' / '; a one-level WBS is its own chain.
export const HEURISTIC_WEIGHTS: Record<string, any> = { float: 0.6, share: 0.4 };
export const wbsLevel2: any = (w: any) => { const p: any = String(w || '').split(' / ').map(x => x.trim()).filter(Boolean); return p.length ? p.slice(0, 2).join(' / ') : 'All activities'; };
export function heuristic(project: any = undefined, cpm: any = undefined) {
  if (!project || !cpm || !cpm.TF) return [];
  const groups: any = new Map();
  for (const a of project.activities) {
    if (a.status === 'Complete' || a.kind === 'LOE') continue;
    const k: any = wbsLevel2(a.wbs);
    const g: any = groups.get(k) || { wbs: k, acts: [] as any[], minTF: Infinity, driving: 0 };
    g.acts.push(a.id); g.minTF = Math.min(g.minTF, cpm.TF[a.id] ?? Infinity);
    if ((cpm.TF[a.id] ?? Infinity) <= 0 && a.dur > 0) g.driving++;
    groups.set(k, g);
  }
  const list: any = [...groups.values()];
  const maxTF: any = Math.max(1, ...list.map((g: any) => (isFinite(g.minTF) ? g.minTF : 0)));
  const nDriving: any = list.reduce((n: any = undefined, g: any = undefined) => n + g.driving, 0);
  return list.map((g: any) => {
    const floatScore: any = isFinite(g.minTF) ? Math.max(0, 1 - g.minTF / maxTF) : 0, share = nDriving ? g.driving / nDriving : 0;
    return { ...g, floatScore, share, score: HEURISTIC_WEIGHTS.float * floatScore + HEURISTIC_WEIGHTS.share * share };
  }).sort((a: any = undefined, b: any = undefined) => b.score - a.score);
}

// One colour scale for criticality: 0 % green → 100 % red through amber. Shared by the Gantt colour mode and the
// Risk · Paths views so a percentage looks the same everywhere. t is clamped to 0..1.
const CI_STOPS: any = [[47, 158, 91], [227, 178, 60], [217, 72, 43]];
export const ciColor: any = (t: any) => {
  const x: any = Math.min(1, Math.max(0, Number.isFinite(+t) ? +t : 0)) * 2, i = Math.min(1, Math.floor(x)), f = x - i;
  return 'rgb(' + CI_STOPS[i].map((c: any = undefined, k: any = undefined) => Math.round(c + (CI_STOPS[i + 1][k] - c) * f)).join(',') + ')';
};
export const CI_GRADIENT: any = 'linear-gradient(90deg,' + ciColor(0) + ',' + ciColor(0.5) + ',' + ciColor(1) + ')';
// Tornado bars: colour by magnitude relative to the largest bar of the chart (the same green → red scale).
export const magnitudeColor: any = (v: any = undefined, max: any = undefined) => ciColor(max > 0 ? Math.abs(v) / max : 0);
export const NEAR_CRITICAL_TOP: any = 20; // US-PP01: the near-critical table lists the top 20 by criticality index
export const TOP_CHOICES: any = [10, 15, 20];
export const topOf: any = (n: any) => (TOP_CHOICES.includes(+n) ? +n : TOP_CHOICES[0]);

/**
 * Confidence results record (F48), one plain object per run that panels and exports read:
 *   { schema: 'confidence.v1', seed, iterations, fingerprint,
 *     rows: [{ k, id, name, p: { 10, 50, 80, 90 } (engine day, exclusive finish), cost: { 10, 50, 80, 90 } | null (k = 0 only),
 *              target (day | null), probTarget (0–1 | null), bins: [{ from, to, n }] }],
 *     drivers: { duration: [{ id, name, ci, sd, ssi }], risk: [{ id, cruciality, … }], cost: [{ id, name, kind, r }] } }
 * targets: { [k]: day index of the contract or target date } — a row without one has probTarget null.
 */
export function confidenceResults(r: any = undefined, { targets = {}, bins = 24, top = 10 }: any = {}) {
  const cost: any = r.hasCost ? (() => { const s: any = Array.from(r.cost).sort((a: any = undefined, b: any = undefined) => a - b); return { 10: pct(s, 0.1), 50: pct(s, 0.5), 80: pct(s, 0.8), 90: pct(s, 0.9) }; })() : null;
  const det0: any = r.det && r.det.EF && r.tracked && r.tracked.length ? r.det.EF[r.tracked[0]] : null;
  const p0: any = r.tracked && r.tracked.length ? percentiles(r, 0) : null;
  const contingencyWd: any = det0 != null && p0 && Number.isFinite(p0[80]) && r.wdIdx ? Math.max(0, wdAt(r, p0[80]) - wdAt(r, det0)) : null;
  return {
    schema: 'confidence.v1', seed: r.seed, iterations: r.iterations, fingerprint: r.fingerprint || null,
    contingencyP80Wd: contingencyWd,
    rows: r.tracked.map((id: any = undefined, k: any = undefined) => {
      const p: any = percentiles(r, k), target = targets[k] ?? null;
      return { k, id, name: (r.names && r.names[id]) || id, p: { 10: p[10], 50: p[50], 80: p[80], 90: p[90] }, cost: k === 0 ? cost : null, target, probTarget: probBy(r, k, target), bins: histogram(r, k, bins) };
    }),
    drivers: { duration: ssiTornado(r, top), risk: crucialityTornado(r, top), cost: costTornado(r, top) },
  };
}

// Markdown table of a confidence record (T-48-09): one row per tracked finish with P10–P90 dates, P50/P80 cost
// and the chance of meeting its target. fmt turns an engine day into a date string.
export function confidenceMd(cr: any = undefined, { fmt = (t: any) => String(t), title = 'Confidence results' } = {}) {
  const pc: any = (p: any) => (p == null || !Number.isFinite(p) ? '—' : Math.round(p * 100) + ' %');
  const c: any = (x: any) => (x == null || !Number.isFinite(x) ? '—' : Math.round(x).toLocaleString('en-GB'));
  const fd: any = (t: any) => (t == null || !Number.isFinite(t) ? '—' : fmt(t));
  const cont: any = cr.contingencyP80Wd != null && Number.isFinite(cr.contingencyP80Wd) ? ` · P80 contingency +${cr.contingencyP80Wd} wd` : '';
  const lines: any = [`# ${title}`, '', `${cr.iterations} iterations · seed ${cr.seed}${cr.fingerprint ? ' · #' + cr.fingerprint : ''}${cont}`, '',
    '| Finish | P10 | P50 | P80 | P90 | Cost P50 | Cost P80 | Target | P(meet) |', '|---|---|---|---|---|---|---|---|---|'];
  for (const r of cr.rows) lines.push(`| ${String(r.name).replace(/\|/g, '/')} | ${[10, 50, 80, 90].map(q => fd(r.p[q])).join(' | ')} | ${r.cost ? c(r.cost[50]) : '—'} | ${r.cost ? c(r.cost[80]) : '—'} | ${r.target == null || !Number.isFinite(r.target) ? '—' : fd(r.target + 1)} | ${pc(r.probTarget)} |`);
  return lines.join('\n') + '\n';
}

// Criticality record of a run, schema criticality.v1: per-activity index, driving paths ranked by share with
// deterministic float (wd) and the hidden-critical flag, merge-bias points, mode, iteration count and data date.
export function criticalityResults(r: any = undefined, { mode = 'pre', dataDate = null, hiddenAt = 0.1 } = {}) {
  const paths: any = pathTable(r, Infinity, hiddenAt).rows.map((p: any) => ({ acts: p.acts, share: p.index, tf: p.tf, hidden: p.tf > 0 && p.index >= hiddenAt }));
  return { schema: 'criticality.v1', mode, iterations: r.iterations, seed: r.seed, dataDate, index: { ...r.crit },
    paths, hidden: [...new Set(paths.filter((p: any) => p.hidden).flatMap((p: any) => p.acts))], merges: mergeBias(r, Infinity) };
}

// Why a run no longer matches what is open: 'version' | 'schedule' | 'cost', or null when it still does.
// stamp and now: { cid, sched (schedule signature), cost (cost-input signature) }; a field missing on either side is not compared.
export function staleReason(stamp: any = undefined, now: any = undefined) {
  if (!stamp || !now) return null;
  const diff: any = (k: any) => stamp[k] != null && now[k] != null && stamp[k] !== now[k];
  return diff('cid') ? 'version' : diff('sched') ? 'schedule' : diff('cost') ? 'cost' : null;
}

// Results store per Projects-store version: record kind 'risk-result', one row per mode ('pre' / 'post'),
// not carried into a new version (a run belongs to the schedule it ran on). Rows keep the confidence and
// criticality records and the run stamp, not the per-iteration arrays.
export const RESULT_KIND: any = 'risk-result';
export function resultsStore(store: any = undefined, cid: any = undefined) {
  const rows: any = () => { try { return store.loadRecords(cid, RESULT_KIND); } catch { return []; } };
  return {
    // run: keep a finished run → the stored row
    save(r: any, stamp: any, { targets, dataDate }: any = {}) {
      const mode: any = stamp.mode === 'post' ? 'post' : 'pre';
      return store.saveRecord(cid, RESULT_KIND, { id: mode, at: stamp.at || new Date().toISOString(), stamp: { ...stamp, cid },
        confidence: confidenceResults(r, { targets }), criticality: criticalityResults(r, { mode, dataDate }) });
    },
    // read: the last run of a mode, or null ('No simulation yet')
    read: (mode: any = 'pre') => rows().find((x: any) => x.id === mode) || null,
    // stale check against what is open now → 'version' | 'schedule' | 'cost' | null
    stale(mode: any, now: any) { const row: any = this.read(mode); return row ? staleReason(row.stamp, { cid, ...now }) : null; },
  };
}
