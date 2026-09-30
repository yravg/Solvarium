// Monte Carlo benchmark (F45): compares a run of mc.js with the export of a reference tool, Spider Project (main)
// or Primavera Risk Analysis (additional), on P50 / P80 / P90 finish, criticality index and tornado rank, and
// times a 5,000-activity run. Nothing here changes the run or the project. The reference file is data the user
// supplies: CSV or JSON with one row per activity, P-dates as ISO, dd/mm/yyyy or an engine finish day index.
import { percentiles, ssiTornado, wdAt } from './sensitivity.js';
import { simulate } from './mc.js';

export const TOOLS = { spider: 'Spider Project', pra: 'Primavera Risk Analysis' };
// A check passes inside its band, warns inside the band but past WARN_AT of it, and fails outside it.
export const TOLERANCE = { finishWd: 1, ciPts: 3, rank: 1, topRank: 10 };
export const WARN_AT = 0.75;

const HEAD = {
  id: ['id', 'activity id', 'activity', 'task id'], p50: ['p50', 'p 50', 'p50 finish'], p80: ['p80', 'p 80', 'p80 finish'], p90: ['p90', 'p 90', 'p90 finish'],
  ci: ['criticality', 'criticality index', 'ci', 'critical index'], rank: ['tornado', 'tornado rank', 'rank'],
};
const META = { tool: 'tool', iterations: 'iterations', seed: 'seed', activities: 'activities', links: 'links', distributions: 'distributions', calendars: 'calendars' };
const norm = (s) => String(s).trim().toLowerCase().replace(/[_\s]+/g, ' ');
const num = (v) => { const n = parseFloat(String(v).replace(/,/g, '').replace('%', '')); return Number.isFinite(n) ? n : null; };
const splitCsv = (line) => { const out = []; let cur = '', q = false; for (const ch of line) { if (ch === '"') q = !q; else if (ch === ',' && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map(s => s.trim()); };

function toolOf(s) { const t = norm(s || ''); return /spider/.test(t) ? 'spider' : /primavera|pra|risk analysis/.test(t) ? 'pra' : null; }

// text: file contents; JSON when it starts with { or [. → { ok, tool, meta, rows: [{ id, p50, p80, p90, ci, rank }] } | { ok: false, error }.
export function parseReference(text) {
  const t = String(text || '').replace(/^﻿/, '').trim();
  if (!t) return { ok: false, error: 'empty file' };
  let raw = [], meta = {};
  if (/^[{[]/.test(t)) {
    let j; try { j = JSON.parse(t); } catch { return { ok: false, error: 'not valid JSON' }; }
    raw = Array.isArray(j) ? j : j.rows || j.activities || [];
    meta = Array.isArray(j) ? {} : { ...j.meta, tool: j.tool, ...Object.fromEntries(Object.keys(META).filter(k => j[k] != null && !Array.isArray(j[k])).map(k => [k, j[k]])) };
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
  const rows = raw.map(r => ({ id: String(pick(r, 'id') ?? '').trim(), p50: pick(r, 'p50') ?? null, p80: pick(r, 'p80') ?? null, p90: pick(r, 'p90') ?? null, ci: num(pick(r, 'ci') ?? ''), rank: num(pick(r, 'rank') ?? '') })).filter(r => r.id);
  if (!rows.length) return { ok: false, error: 'no activity id column' };
  // criticality as a fraction (all values ≤ 1) is read as a share, else as a percentage
  const frac = rows.filter(r => r.ci != null).every(r => r.ci <= 1) && rows.some(r => r.ci != null && r.ci > 0 && r.ci < 1);
  if (frac) rows.forEach(r => { if (r.ci != null) r.ci *= 100; });
  const m2 = Object.fromEntries(Object.entries(meta).filter(([, v]) => v != null && v !== ''));
  for (const k of ['iterations', 'seed', 'activities', 'links', 'distributions', 'calendars']) if (m2[k] != null) m2[k] = num(m2[k]);
  return { ok: true, tool: toolOf(m2.tool), meta: m2, rows };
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

// res: mc.js result (with names, wdIdx); ref: parseReference() output; → { blocked, compat, checks, counts, ok, unmatched }.
export function compare(res, project, ref, { startDate, tol = TOLERANCE } = {}) {
  const T = { ...TOLERANCE, ...tol };
  const compat = compatibility(res, project, ref.meta);
  if (compat.blocked) return { tool: ref.tool, blocked: true, compat, checks: [], counts: { pass: 0, warn: 0, fail: 0 }, ok: false, unmatched: [] };
  const checks = [], unmatched = [], name = (id) => (res.names && res.names[id]) || id;
  const add = (c) => checks.push({ result: verdict(c.delta, c.tol), ...c });
  const tor = ssiTornado(res, res.durStats.length + 1), rankOf = new Map(tor.map((t, i) => [t.id, i + 1]));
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
    if (r.rank != null && r.rank <= T.topRank) {
      const own = rankOf.get(r.id);
      add({ kind: 'rank', id: r.id, name: name(r.id), measure: 'Tornado', ours: own ?? null, ref: r.rank, delta: own == null ? Infinity : own - r.rank, unit: 'place', tol: T.rank });
    }
  }
  const counts = { pass: 0, warn: 0, fail: 0 };
  checks.forEach(c => counts[c.result]++);
  return { tool: ref.tool, blocked: false, compat, checks, counts, ok: checks.length > 0 && counts.fail === 0, unmatched };
}

export function benchmarkMd(b, { title = 'Monte Carlo benchmark', reference = '' } = {}) {
  const tool = TOOLS[b.tool] || reference || 'reference tool';
  const out = [`# ${title}`, '', `Reference: ${tool}`, ''];
  out.push('| Check | SchedMate | Reference |', '|---|---|---|', ...b.compat.rows.map(r => `| ${r.key} | ${r.ours} | ${r.ref ?? 'not stated'} · ${r.state} |`), '');
  if (b.blocked) return out.concat('The benchmark did not compare: the network, distributions or iterations differ.').join('\n') + '\n';
  out.push(`${b.counts.pass} pass · ${b.counts.warn} warn · ${b.counts.fail} fail of ${b.checks.length} checks`, '', '| ID | Activity | Measure | SchedMate | Reference | Delta | Tolerance | Result |', '|---|---|---|---|---|---|---|---|');
  for (const c of b.checks) out.push(`| ${c.id} | ${c.name} | ${c.measure} | ${c.kind === 'ci' ? c.ours.toFixed(1) : c.ours} | ${c.kind === 'ci' ? c.ref.toFixed(1) : c.ref} | ${Number.isFinite(c.delta) ? (c.delta > 0 ? '+' : '') + (Math.round(c.delta * 10) / 10) : 'absent'} ${c.unit} | ± ${c.tol} | ${c.result} |`);
  if (b.unmatched.length) out.push('', 'Reference rows with no matching activity: ' + b.unmatched.join(', '));
  return out.join('\n') + '\n';
}

// ---------- synthetic reference ----------
// A reference made from our own run with small fixed offsets, for the demo and the tests. It is NOT an export of
// Spider Project or Primavera Risk Analysis and the UI labels it so. bump: { id: pts } moves one criticality further.
const isoOf = (startDate, t) => new Date(ymd(startDate) + (t - 1) * DAY).toISOString().slice(0, 10);
export function syntheticReference(res, project, startDate, { tool = 'spider', bump = {}, p90Days = 1, top = 8 } = {}) {
  const rows = new Map();
  const row = (id) => { if (!rows.has(id)) rows.set(id, { id, p50: null, p80: null, p90: null, ci: null, rank: null }); return rows.get(id); };
  res.tracked.forEach((id, k) => { const P = percentiles(res, k), r = row(id); r.p50 = isoOf(startDate, P[50]); r.p80 = isoOf(startDate, P[80]); r.p90 = isoOf(startDate, P[90] + p90Days); });
  ssiTornado(res, top).forEach((t, i) => { const r = row(t.id); r.ci = (res.crit[t.id] || 0) * 100 + (i % 2 ? -0.6 : 0.7) + (bump[t.id] || 0); r.rank = i + 1; });
  return { ok: true, tool, synthetic: true, meta: { tool: TOOLS[tool], iterations: res.iterations, activities: project.activities.length, links: project.activities.reduce((s, a) => s + a.preds.length, 0), distributions: (res.modelled || []).length }, rows: [...rows.values()] };
}
export function referenceCsv(ref) {
  const head = ['# synthetic reference: made from a SchedMate run for tests and demo, not exported from ' + (TOOLS[ref.tool] || 'a tool'), '# tool: ' + (TOOLS[ref.tool] || ''), ...['iterations', 'activities', 'links', 'distributions'].map(k => `# ${k}: ${ref.meta[k]}`)];
  const f = (v) => (v == null ? '' : Number.isInteger(v) ? v : Math.round(v * 10) / 10);
  return head.concat('id,p50,p80,p90,criticality,tornado', ref.rows.map(r => [r.id, r.p50, r.p80, r.p90, f(r.ci), f(r.rank)].map(v => v ?? '').join(','))).join('\n') + '\n';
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
