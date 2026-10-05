// Monte Carlo benchmark (F45): compares a run of mc.js with the export of a reference tool, Spider Project (main)
// or Primavera Risk Analysis (additional), on P50 / P80 / P90 finish, probability of the contract and LD dates,
// the finish S-curve, criticality index and tornado rank, and times a 5,000-activity run. Nothing here changes the run or the project. The reference file is data the user
// supplies: CSV or JSON with one row per activity, P-dates as ISO, dd/mm/yyyy or an engine finish day index.
import { percentiles, ssiTornado, wdAt } from './sensitivity.js';
import { simulate } from './mc.js';

export const TOOLS = { spider: 'Spider Project', pra: 'Primavera Risk Analysis' };
// A check passes inside its band, warns inside the band but past WARN_AT of it, and fails outside it.
export const TOLERANCE = { finishWd: 1, probPts: 2, curvePts: 2, ciPts: 3, rank: 1, topRank: 10 };
// Tornado rank is only compared like with like. SchedMate ranks activities on SSI (criticality × σ activity ÷ σ project)
// or on criticality index; a reference states which it used (`# rank basis: ssi | criticality`). Any other basis
// (correlation, cruciality) or none stated leaves the rank rows unscored, and the screen says why.
export const RANK_BASES = ['ssi', 'criticality'];
export const WARN_AT = 0.75;

const HEAD = {
  id: ['id', 'activity id', 'activity', 'task id'], p50: ['p50', 'p 50', 'p50 finish'], p80: ['p80', 'p 80', 'p80 finish'], p90: ['p90', 'p 90', 'p90 finish'],
  ci: ['criticality', 'criticality index', 'ci', 'critical index'], rank: ['tornado', 'tornado rank', 'rank'],
  date: ['date', 'finish date', 'curve date'], prob: ['probability', 'prob', 'cumulative probability', 'cdf', 'p(<=date)'],
};
const META = { tool: 'tool', iterations: 'iterations', seed: 'seed', activities: 'activities', links: 'links', distributions: 'distributions', calendars: 'calendars', 'rank basis': 'rankBasis' };
const norm = (s) => String(s).trim().toLowerCase().replace(/[_\s]+/g, ' ');
const num = (v) => { const n = parseFloat(String(v).replace(/,/g, '').replace('%', '')); return Number.isFinite(n) ? n : null; };
const splitCsv = (line) => { const out = []; let cur = '', q = false; for (const ch of line) { if (ch === '"') q = !q; else if (ch === ',' && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map(s => s.trim()); };

export function basisOf(s) {
  const t = norm(s || '');
  return !t ? null : /cruciality/.test(t) ? 'cruciality' : /ssi|sensitivity index/.test(t) ? 'ssi' : /critical/.test(t) ? 'criticality' : /correl/.test(t) ? 'correlation' : t;
}
function toolOf(s) { const t = norm(s || ''); return /spider/.test(t) ? 'spider' : /primavera|pra|risk analysis/.test(t) ? 'pra' : null; }

// text: file contents; JSON when it starts with { or [. → { ok, tool, meta, rows: [{ id, p50, p80, p90, ci, rank }], curve } | { ok: false, error }.
// A row that carries only `date` and `probability` is a point of that activity's finish S-curve (cumulative share
// finishing on or before the date), not a result row: curve = { id: [{ date, p (0-1) }] } sorted by date.
export function parseReference(text) {
  const t = String(text || '').replace(/^﻿/, '').trim();
  if (!t) return { ok: false, error: 'empty file' };
  let raw = [], meta = {};
  if (/^[{[]/.test(t)) {
    let j; try { j = JSON.parse(t); } catch { return { ok: false, error: 'not valid JSON' }; }
    raw = Array.isArray(j) ? j : j.rows || j.activities || [];
    meta = Array.isArray(j) ? {} : { ...j.meta, tool: j.tool, ...Object.fromEntries(Object.keys(META).filter(k => j[k] != null && !Array.isArray(j[k])).map(k => [META[k], j[k]])), ...(j.rankBasis != null ? { rankBasis: j.rankBasis } : {}) };
    raw = raw.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [norm(k), v])));
  } else {
    const lines = t.split(/\r?\n/).filter(l => l.trim());
    while (lines.length && /^#/.test(lines[0])) { const m = /^#\s*([\w ]+?)\s*[:=]\s*(.*)$/.exec(lines.shift()); if (m && META[norm(m[1])]) meta[META[norm(m[1])]] = m[2].trim(); }
    if (lines.length < 2) return { ok: false, error: 'no data rows' };
    const cols = splitCsv(lines[0]).map(norm);
    raw = lines.slice(1).map(l => { const c = splitCsv(l); return Object.fromEntries(cols.map((k, i) => [k, c[i]])); });
  }
  const pick = (r, key) => { const k = HEAD[key].find(h => h in r); return k ? r[k] : undefined; };
  if (!raw.length || !raw.some(r => HEAD.id.some(h => h in r))) return { ok: false, error: 'no activity id column' };
  const all = raw.map(r => ({ id: String(pick(r, 'id') ?? '').trim(), p50: pick(r, 'p50') ?? null, p80: pick(r, 'p80') ?? null, p90: pick(r, 'p90') ?? null, ci: num(pick(r, 'ci') ?? ''), rank: num(pick(r, 'rank') ?? ''),
    date: String(pick(r, 'date') ?? '').trim(), prob: String(pick(r, 'prob') ?? '').trim() })).filter(r => r.id);
  if (!all.length) return { ok: false, error: 'no activity id column' };
  const isPoint = (r) => r.date && r.prob && num(r.prob) != null;
  const bare = (r) => !r.p50 && !r.p80 && !r.p90 && r.ci == null && r.rank == null;
  const pts = all.filter(isPoint);
  const big = pts.some(r => !/%/.test(r.prob) && num(r.prob) > 1); // a plain column of 0-100 values is percent, of 0-1 values a share
  const curve = {};
  for (const r of pts) (curve[r.id] = curve[r.id] || []).push({ date: r.date, p: Math.min(1, Math.max(0, /%/.test(r.prob) || big ? num(r.prob) / 100 : num(r.prob))) });
  const rows = all.filter(r => !(isPoint(r) && bare(r))).map(({ date, prob, ...r }) => r);
  if (!rows.length && !pts.length) return { ok: false, error: 'no activity id column' };
  // criticality as a fraction (all values ≤ 1) is read as a share, else as a percentage
  const frac = rows.filter(r => r.ci != null).every(r => r.ci <= 1) && rows.some(r => r.ci != null && r.ci > 0 && r.ci < 1);
  if (frac) rows.forEach(r => { if (r.ci != null) r.ci *= 100; });
  const m2 = Object.fromEntries(Object.entries(meta).filter(([, v]) => v != null && v !== ''));
  for (const k of ['iterations', 'seed', 'activities', 'links', 'distributions', 'calendars']) if (m2[k] != null) m2[k] = num(m2[k]);
  if (m2.rankBasis != null) m2.rankBasis = basisOf(m2.rankBasis);
  return { ok: true, tool: toolOf(m2.tool), meta: m2, rows, curve };
}

const DAY = 86400000;
const ymd = (s) => {
  const str = String(s ?? '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str), y, mo, d;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; } else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(str))) { y = +m[3]; mo = +m[2]; d = +m[1]; } else return null;
  return Date.UTC(y, mo - 1, d);
};
// Reference P-value → engine exclusive finish day index; a plain number is taken as that index.
const dayOf = (v, startDate) => {
  if (v == null || v === '') return null;
  const ms = ymd(v);
  if (ms != null) return Math.round((ms - ymd(startDate)) / DAY) + 1;
  return num(v);
};

const verdict = (delta, tol) => { const a = Math.abs(delta); return a > tol ? 'fail' : a > tol * WARN_AT ? 'warn' : 'pass'; };

// Preconditions: same network, distributions and iterations are hard (a run against another model says nothing);
// a different seed is expected and only informs. A reference that does not state a value is not checked on it.
export function compatibility(res, project, meta = {}) {
  const ours = { activities: project.activities.length, links: project.activities.reduce((s, a) => s + a.preds.length, 0), calendars: Object.keys(project.calendars || {}).length,
    distributions: (res.modelled || []).length, iterations: res.iterations, seed: res.seed };
  const rows = Object.keys(ours).map(k => {
    const ref = meta[k] == null ? null : meta[k];
    const soft = k === 'seed';
    const state = ref == null ? 'n/a' : ref === ours[k] ? 'same' : soft ? 'warn' : 'differs';
    return { key: k, ours: ours[k], ref, state, hard: !soft };
  });
  return { rows, blocked: rows.some(r => r.hard && r.state === 'differs') };
}

// Our cumulative share finishing on or before exclusive finish index t; the reference's, interpolated linearly
// between its points (null outside the range it gives: a curve is never extended).
const ownCdf = (sorted, t) => { let lo = 0, hi = sorted.length; while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] <= t) lo = m + 1; else hi = m; } return lo / sorted.length; };
export function refCdf(points, t) {
  if (!points.length || t < points[0].t || t > points[points.length - 1].t) return null;
  let i = 0; while (i + 1 < points.length && points[i + 1].t <= t) i++;
  const a = points[i], b = points[i + 1];
  return !b || b.t === a.t ? a.p : a.p + (b.p - a.p) * (t - a.t) / (b.t - a.t);
}
const rankTable = (res, basis) => {
  const tor = ssiTornado(res, res.durStats.length + 1);
  const rows = basis === 'criticality' ? tor.slice().sort((a, b) => b.ci - a.ci || b.ssi - a.ssi) : tor;
  return new Map(rows.map((t, i) => [t.id, i + 1]));
};

// res: mc.js result (with names, wdIdx); ref: parseReference() output; dates: [{ key, label, iso }] the contract and LD dates
// whose probability is checked → { blocked, compat, checks, counts, ok, unmatched, rank: { ref, state }, curves }.
export function compare(res, project, ref, { startDate, tol = TOLERANCE, dates = [] } = {}) {
  const T = { ...TOLERANCE, ...tol };
  const compat = compatibility(res, project, ref.meta);
  if (compat.blocked) return { tool: ref.tool, blocked: true, compat, checks: [], counts: { pass: 0, warn: 0, fail: 0 }, ok: false, unmatched: [], rank: { ref: null, state: 'n/a' }, curves: [] };
  const checks = [], unmatched = [], name = (id) => (res.names && res.names[id]) || id;
  const add = (c) => checks.push({ result: verdict(c.delta, c.tol), ...c });
  const basis = ref.meta && ref.meta.rankBasis || null;
  const rank = { ref: basis, state: !basis ? 'unstated' : RANK_BASES.includes(basis) ? 'same' : 'unsupported' };
  const rankOf = rank.state === 'same' ? rankTable(res, basis) : new Map();
  for (const r of ref.rows) {
    if (!(r.id in res.crit) && !res.tracked.includes(r.id)) { unmatched.push(r.id); continue; }
    const k = res.tracked.indexOf(r.id);
    if (k >= 0) {
      const P = percentiles(res, k);
      for (const q of [50, 80, 90]) {
        const t = dayOf(r['p' + q], startDate);
        if (t == null) continue;
        const own = P[q];
        add({ kind: 'finish', id: r.id, name: name(r.id), measure: 'P' + q, ours: own, ref: t, delta: wdAt(res, own) - wdAt(res, t), unit: 'wd', tol: T.finishWd });
      }
    }
    if (r.ci != null && r.id in res.crit) { const own = res.crit[r.id] * 100; add({ kind: 'ci', id: r.id, name: name(r.id), measure: 'CI', ours: own, ref: r.ci, delta: own - r.ci, unit: 'pts', tol: T.ciPts }); }
    if (rank.state === 'same' && r.rank != null && r.rank <= T.topRank) {
      const own = rankOf.get(r.id);
      add({ kind: 'rank', id: r.id, name: name(r.id), measure: 'Tornado', ours: own ?? null, ref: r.rank, delta: own == null ? Infinity : own - r.rank, unit: 'place', tol: T.rank, basis });
    }
  }
  const curves = [];
  for (const [id, pts] of Object.entries(ref.curve || {})) {
    const k = res.tracked.indexOf(id);
    if (k < 0) { if (!unmatched.includes(id)) unmatched.push(id); continue; }
    const P = pts.map(x => ({ t: dayOf(x.date, startDate), p: x.p })).filter(x => x.t != null).sort((a, b) => a.t - b.t);
    if (!P.length) continue;
    const own = Array.from(res.finish[k]).sort((a, b) => a - b);
    for (const d of dates) {
      const t = dayOf(d.iso, startDate), rp = t == null ? null : refCdf(P, t);
      if (rp != null) add({ kind: 'prob', id, name: name(id), measure: 'P(≤ ' + d.label + ')', ours: ownCdf(own, t) * 100, ref: rp * 100, delta: (ownCdf(own, t) - rp) * 100, unit: 'pts', tol: T.probPts, date: t });
    }
    const points = []; let gap = 0, at = P[0].t;
    for (let t = P[0].t; t <= P[P.length - 1].t; t++) {
      const o = ownCdf(own, t), r = refCdf(P, t), g = Math.abs(o - r) * 100;
      points.push({ t, ours: o, ref: r });
      if (g > gap) { gap = g; at = t; }
    }
    curves.push({ id, points, gap, at });
    add({ kind: 'curve', id, name: name(id), measure: 'S-curve max gap', ours: gap, ref: 0, delta: gap, unit: 'pts', tol: T.curvePts, date: at });
  }
  const counts = { pass: 0, warn: 0, fail: 0 };
  checks.forEach(c => counts[c.result]++);
  return { tool: ref.tool, blocked: false, compat, checks, counts, ok: checks.length > 0 && counts.fail === 0, unmatched, rank, curves };
}

const dec = (c) => c.kind === 'ci' || c.kind === 'prob' || c.kind === 'curve';
export function benchmarkMd(b, { title = 'Monte Carlo benchmark', reference = '' } = {}) {
  const tool = TOOLS[b.tool] || reference || 'reference tool';
  const out = [`# ${title}`, '', `Reference: ${tool}`, ''];
  out.push('| Check | Solvarium | Reference |', '|---|---|---|', ...b.compat.rows.map(r => `| ${r.key} | ${r.ours} | ${r.ref ?? 'not stated'} · ${r.state} |`), '');
  if (b.blocked) return out.concat('The benchmark did not compare: the network, distributions or iterations differ.').join('\n') + '\n';
  out.push(`Tornado rank basis: ${b.rank && b.rank.state === 'same' ? b.rank.ref + ' (Solvarium and the reference)' : b.rank && b.rank.state === 'unsupported' ? 'reference uses ' + b.rank.ref + ', which Solvarium does not rank on: rank not compared' : 'the reference does not state one: rank not compared'}`, '');
  out.push(`${b.counts.pass} pass · ${b.counts.warn} warn · ${b.counts.fail} fail of ${b.checks.length} checks`, '', '| ID | Activity | Measure | Solvarium | Reference | Delta | Tolerance | Result |', '|---|---|---|---|---|---|---|---|');
  for (const c of b.checks) out.push(`| ${c.id} | ${c.name} | ${c.measure} | ${dec(c) ? c.ours.toFixed(1) : c.ours} | ${dec(c) ? c.ref.toFixed(1) : c.ref} | ${Number.isFinite(c.delta) ? (c.delta > 0 ? '+' : '') + (Math.round(c.delta * 10) / 10) : 'absent'} ${c.unit} | ± ${c.tol} | ${c.result} |`);
  for (const c of b.curves || []) out.push('', `S-curve ${c.id}: max gap ${c.gap.toFixed(1)} pts at exclusive finish day ${c.at}`);
  if (b.unmatched.length) out.push('', 'Reference rows with no matching activity: ' + b.unmatched.join(', '));
  return out.join('\n') + '\n';
}

// ---------- synthetic reference ----------
// A reference made from our own run with small fixed offsets, for the demo and the tests. It is NOT an export of
// Spider Project or Primavera Risk Analysis and the UI labels it so. bump: { id: pts } moves one criticality further;
// curveGap: pts the reference S-curve sits above ours (the first tracked activity, one point per calendar day).
const isoOf = (startDate, t) => new Date(ymd(startDate) + (t - 1) * DAY).toISOString().slice(0, 10);
export function syntheticReference(res, project, startDate, { tool = 'spider', bump = {}, p90Days = 1, top = 8, curveGap = 1 } = {}) {
  const rows = new Map();
  const row = (id) => { if (!rows.has(id)) rows.set(id, { id, p50: null, p80: null, p90: null, ci: null, rank: null }); return rows.get(id); };
  res.tracked.forEach((id, k) => { const P = percentiles(res, k), r = row(id); r.p50 = isoOf(startDate, P[50]); r.p80 = isoOf(startDate, P[80]); r.p90 = isoOf(startDate, P[90] + p90Days); });
  ssiTornado(res, top).forEach((t, i) => { const r = row(t.id); r.ci = (res.crit[t.id] || 0) * 100 + (i % 2 ? -0.6 : 0.7) + (bump[t.id] || 0); r.rank = i + 1; });
  const curve = {}, id0 = res.tracked[0];
  if (id0 != null) {
    const s = Array.from(res.finish[0]).sort((a, b) => a - b), pts = [];
    for (let t = s[0]; t <= s[s.length - 1] + 1; t++) pts.push({ date: isoOf(startDate, t), p: Math.min(1, Math.max(0, ownCdf(s, t) + curveGap / 100)) });
    curve[id0] = pts;
  }
  return { ok: true, tool, synthetic: true, curve, meta: { tool: TOOLS[tool], rankBasis: 'ssi', iterations: res.iterations, activities: project.activities.length, links: project.activities.reduce((s, a) => s + a.preds.length, 0), distributions: (res.modelled || []).length }, rows: [...rows.values()] };
}
export function referenceCsv(ref) {
  const head = ['# synthetic reference: made from a Solvarium run for tests and demo, not exported from ' + (TOOLS[ref.tool] || 'a tool'), '# tool: ' + (TOOLS[ref.tool] || ''), ...['iterations', 'activities', 'links', 'distributions'].map(k => `# ${k}: ${ref.meta[k]}`), ...(ref.meta.rankBasis ? ['# rank basis: ' + ref.meta.rankBasis] : [])];
  const pts = Object.entries(ref.curve || {}).flatMap(([id, ps]) => ps.map(x => [id, '', '', '', '', '', x.date, Math.round(x.p * 1000) / 10 + '%'].join(',')));
  const f = (v) => (v == null ? '' : Number.isInteger(v) ? v : Math.round(v * 10) / 10);
  return head.concat('id,p50,p80,p90,criticality,tornado,date,probability', ref.rows.map(r => [r.id, r.p50, r.p80, r.p90, f(r.ci), f(r.rank)].map(v => v ?? '').join(',') + ',,'), pts).join('\n') + '\n';
}

// ---------- run time on a 5,000-activity network ----------
// The network is the open project copied in parallel until it holds `n` activities (as test:montecarlo does).
export function stressProject(P, n = 5000) {
  const acts = [];
  for (let c = 0; acts.length < n; c++) for (const a of P.activities) if (acts.length < n) acts.push({ ...a, id: c + '-' + a.id, preds: a.preds.map(p => ({ ...p, id: c + '-' + p.id })) });
  return { ...P, activities: acts };
}
export const triInputs = (P) => Object.fromEntries(P.activities.filter(a => a.dur >= 3).map(a => [a.id, { o: Math.round(a.dur * 0.9), ml: a.dur, p: Math.round(a.dur * 1.4), dist: 'tri' }]));

// → { activities, links, iterations, seconds, perSecond, budgetS, share, pass, memoryMb }. `run` is injectable for the test.
export function timeRun(P, { n = 5000, iterations = 5000, budgetS = 60, seed = 1, run = simulate, now = () => Date.now() } = {}) {
  const B = stressProject(P, n), t0 = now();
  const r = run(B, { inputs: triInputs(B) }, { iterations, seed });
  const seconds = (now() - t0) / 1000;
  const mem = typeof process !== 'undefined' && process.memoryUsage ? Math.round(process.memoryUsage().heapUsed / 1048576) : null;
  return { ok: !!(r && r.ok), activities: B.activities.length, links: B.activities.reduce((s, a) => s + a.preds.length, 0), iterations: r && r.iterations,
    seconds, perSecond: seconds > 0 ? Math.round(iterations / seconds) : null, budgetS, share: seconds / budgetS, pass: seconds <= budgetS, memoryMb: mem };
}
