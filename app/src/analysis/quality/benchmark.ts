// F33 local benchmarking library: nine derived metric values per library revision (no activities, logic,
// dates or names kept), tagged by sector and contractor; a revision is positioned against the set's quartiles.
import { runDcma14 } from './dcma14.ts';
import { compositeOf, DEFAULT_WEIGHTS } from './scorecard.ts';
import { runScheme } from './metrics.ts';

export const STORE_KEY: any = 'schedmate.benchmark.v1';
export const THIN: any = 8;
export const SECTORS: any = ['Commercial', 'Industrial', 'Civils'];
export const CONTRACTORS: any = ['Main contractor', 'D&B', 'Specialist'];

// dir: 'lower' | 'higher' is better. unit 'pct' values are fractions 0–1.
export const BENCH: any = [
  { key: 'logic', name: 'Missing logic', dir: 'lower', unit: 'pct', note: '% of activities' },
  { key: 'hard', name: 'Hard constraints', dir: 'lower', unit: 'pct', note: 'of incomplete' },
  { key: 'neg', name: 'Negative float', dir: 'lower', unit: 'pct', note: 'of incomplete' },
  { key: 'float', name: 'High float', dir: 'lower', unit: 'pct', note: 'TF > 44 wd' },
  { key: 'lags', name: 'Lags', dir: 'lower', unit: 'pct', note: '% of links' },
  { key: 'nonfs', name: 'Non-FS links', dir: 'lower', unit: 'pct', note: '% of links' },
  { key: 'dur', name: 'High duration', dir: 'lower', unit: 'pct', note: '> 44 wd' },
  { key: 'density', name: 'Logic density', dir: 'higher', unit: 'ratio', note: 'links / activity' },
  { key: 'score', name: 'Overall score', dir: 'higher', unit: 'score', note: '0–100' },
];

/** The nine values of one solved schedule (scheduleOf output). Counts ride along for the narrative.
 * scheme (optional, T-26-11) = the active metric set: the overall score is its composite. */
export function benchValues(s: any = undefined, scheme: any = null) {
  const pop: any = s.acts.filter((a: any) => a.incomplete && !a.loe);
  const inc: any = new Set(pop.map((a: any) => a.id));
  const lpop: any = s.links.filter((l: any) => inc.has(l.to));
  const r: any = (xs: any = undefined, f: any = undefined) => (xs.length ? xs.filter(f).length / xs.length : null);
  const cpm: any = !!s.cpm;
  const values: any = {
    logic: r(pop, (a: any) => a.openEnd), hard: r(pop, (a: any) => a.hard),
    neg: cpm ? r(pop, (a: any) => a.tfWd != null && a.tfWd < 0) : null, float: cpm ? r(pop, (a: any) => a.tfWd != null && a.tfWd > 44) : null,
    lags: r(lpop, (l: any) => l.lag > 0), nonfs: r(lpop, (l: any) => l.type !== 'FS'), dur: r(pop, (a: any) => a.task && a.rem > 44),
    density: s.acts.length ? s.links.length / s.acts.length : null,
    score: !cpm ? null : scheme ? runScheme(scheme, s).composite : compositeOf(runDcma14(s).rows, DEFAULT_WEIGHTS),
  };
  const counts: any = { pop: pop.length, links: lpop.length, hard: pop.filter((a: any) => a.hard).length, neg: pop.filter((a: any) => a.tfWd < 0).length, float: pop.filter((a: any) => a.tfWd > 44).length };
  return { values, counts };
}

/** A library entry: derived values only. */
export const entryOf: any = (s: any = undefined, { label, rev, sector, contractor, added, scheme = null }: any) => ({
  id: 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), label, rev, sector: sector || null, contractor: contractor || null,
  added: added || new Date().toISOString().slice(0, 10), values: benchValues(s, scheme).values,
});

/** Library edits (Benchmark library list): the entry already stored for this label + revision, add-or-replace, retag. */
export const sameEntry: any = (lib: any = undefined, label: any = undefined, rev: any = undefined) => lib.find((e: any) => e.label === label && e.rev === rev) || null;
export const addOrReplace: any = (lib: any = undefined, e: any = undefined, replaceId: any = null) => (replaceId ? lib.map((x: any) => (x.id === replaceId ? { ...e, id: replaceId } : x)) : [...lib, e]);
export const retag: any = (lib: any = undefined, id: any = undefined, { sector, contractor }: any = undefined) => lib.map((e: any) => (e.id === id ? { ...e, sector: sector || null, contractor: contractor || null } : e));

/** Linear-interpolated percentile of a sorted array. */
export function pct(sorted: any = undefined, p: any = undefined) {
  if (!sorted.length) return null;
  const i: any = (sorted.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}
export function quartilesOf(entries: any = undefined, key: any = undefined) {
  const xs: any = entries.map((e: any) => e.values[key]).filter((v: any) => v != null && isFinite(v)).sort((a: any = undefined, b: any = undefined) => a - b);
  return { n: xs.length, p25: pct(xs, 0.25), p50: pct(xs, 0.5), p75: pct(xs, 0.75), xs };
}
export const QLABEL: any = ['Top quartile', 'Second quartile', 'Third quartile', 'Bottom quartile'];
/** Quartile index 0 (top, best) … 3 (bottom, worst) for a value, respecting direction. */
export function quartile(q: any = undefined, v: any = undefined, dir: any = undefined) {
  if (v == null || q.n === 0) return null;
  const cuts: any = [q.p25, q.p50, q.p75];
  if (dir === 'lower') return v <= cuts[0] ? 0 : v <= cuts[1] ? 1 : v <= cuts[2] ? 2 : 3;
  return v >= cuts[2] ? 0 : v >= cuts[1] ? 1 : v >= cuts[0] ? 2 : 3;
}
/** Dot position 3–97 % along the bar, better end on the left: share of the set doing better. */
export function position(q: any = undefined, v: any = undefined, dir: any = undefined) {
  if (v == null || !q.n) return null;
  const better: any = q.xs.filter((x: any) => (dir === 'lower' ? x < v : x > v)).length, tie = q.xs.filter((x: any) => x === v).length;
  return Math.max(3, Math.min(97, (100 * (better + tie / 2)) / q.n));
}

export const MIN_SET: any = 5;
/** Plain verdict against the P25–P75 band; null when the value is missing or fewer than MIN_SET projects carry the metric.
 * Density reads below/within/above; the others better/typical/worse by direction. Strict bounds, so a tied set reads 'typical'. */
export function verdict(q: any = undefined, v: any = undefined, m: any = undefined) {
  if (v == null || !isFinite(v) || q.n < MIN_SET) return null;
  const lo: any = v < q.p25, hi = v > q.p75;
  if (m.key === 'density') return lo ? 'below' : hi ? 'above' : 'within';
  const good: any = m.dir === 'lower' ? lo : hi, bad = m.dir === 'lower' ? hi : lo;
  return good ? 'better' : bad ? 'worse' : 'typical';
}

export const inSet: any = (e: any = undefined, { sector, contractor }: any = {}) => (!sector || e.sector === sector) && (!contractor || e.contractor === contractor);

/** Position one revision's values against a comparison set. */
export function positionAll(values: any = undefined, entries: any = undefined) {
  const rows: any = BENCH.map((m: any) => {
    const q: any = quartilesOf(entries, m.key), v = values[m.key];
    return { ...m, v, q, quart: quartile(q, v, m.dir), pos: position(q, v, m.dir), verdict: verdict(q, v, m) };
  });
  const bottom: any = rows.filter((r: any) => r.quart === 3), top = rows.filter((r: any) => r.quart === 0);
  return { rows, bottom, top, n: entries.length, thin: entries.length < THIN, enough: entries.length >= MIN_SET };
}

export const fmtV: any = (m: any = undefined, v: any = undefined) => (v == null ? '—' : m.unit === 'pct' ? (100 * v).toFixed(1) + '%' : m.unit === 'ratio' ? v.toFixed(2) : v.toFixed(1));
export const fmtQ: any = (m: any = undefined, q: any = undefined) => (q.n === 0 ? '—' : m.unit === 'pct' ? [q.p25, q.p50, q.p75].map(x => (100 * x).toFixed(1)).join(' · ') + ' %' : m.unit === 'ratio' ? [q.p25, q.p50, q.p75].map(x => x.toFixed(2)).join(' · ') : [q.p25, q.p50, q.p75].map(x => Math.round(x)).join(' · '));

/** "n of 9 in bottom quartile" narrative lines. */
export function narrative(pos: any = undefined, rev: any = undefined) {
  const nm: any = (r: any) => r.name.toLowerCase();
  const b: any = pos.bottom;
  const lines: any[] = [];
  lines.push(b.length ? `${b.length} of 9 metrics sit in the bottom quartile: ${b.map((r: any) => `${nm(r)} (${fmtV(r, r.v)} vs P75 ${fmtV(r, r.q[r.dir === 'lower' ? 'p75' : 'p25'])})`).join(', ')}.` : 'No metric sits in the bottom quartile.');
  const sc: any = pos.rows.find((r: any) => r.key === 'score');
  const t: any = pos.top.length ? pos.top.map((r: any) => r.name).join(', ') + (pos.top.length === 1 ? ' is' : ' are') + ' top quartile' : 'No metric is top quartile';
  lines.push(sc.v == null || sc.q.n === 0 ? t + '.' : `${t}; the overall score of ${sc.v.toFixed(1)} sits ${sc.v >= sc.q.p50 ? 'above' : 'below'} the set median of ${Math.round(sc.q.p50)}.`);
  return { head: `${b.length} of 9 in bottom quartile`, lines, cite: 'Benchmark · ' + rev, foot: `Quartiles describe position among ${pos.n} past schedules${pos.thin ? ' (a thin set, under ' + THIN + ')' : ''}. They are not contract thresholds and do not pass or fail a submission.` };
}

/** Count of set schedules per overall-score quartile band (top ≥ P75 … bottom < P25). */
export function scoreBands(entries: any = undefined) {
  const q: any = quartilesOf(entries, 'score');
  const n: any = [0, 0, 0, 0];
  for (const v of q.xs) { const b: any = quartile(q, v, 'higher'); if (b != null) n[b]++; }
  return { q, n };
}

// Storage: derived values only, per browser. Every access guarded; a blocked store reads as empty.
export function loadLibrary(storage: any = undefined) {
  try { const t: any = storage && storage.getItem(STORE_KEY); const j: any = t ? JSON.parse(t) : null; return Array.isArray(j && j.entries) ? j.entries : [] as any[]; } catch { return []; }
}
export function saveLibrary(storage: any = undefined, entries: any = undefined) {
  try { storage.setItem(STORE_KEY, JSON.stringify({ format: STORE_KEY, entries })); return true; } catch { return false; }
}

// Library file: labels, tags, dates and the nine values only. Import refuses anything else, so schedule content
// (activities, names, IDs, WBS, resources, durations) can never enter the library through a file.
const ENTRY_KEYS: any = new Set(['id', 'label', 'rev', 'sector', 'contractor', 'added', 'demo', 'tags']);
export const exportLibrary: any = (entries: any) => JSON.stringify({ format: STORE_KEY, entries }, null, 2);
export function importLibrary(text: any = undefined) {
  let j; try { j = JSON.parse(text); } catch { throw new Error('not JSON'); }
  if (!j || j.format !== STORE_KEY) throw new Error('not a benchmark library (format must be ' + STORE_KEY + ')');
  const extra: any = Object.keys(j).filter(k => k !== 'format' && k !== 'entries');
  if (extra.length) throw new Error('unexpected content: ' + extra.join(', '));
  if (!Array.isArray(j.entries)) throw new Error('missing "entries" list');
  const keys: any = new Set(BENCH.map((m: any) => m.key));
  return j.entries.map((e: any = undefined, i: any = undefined) => {
    const at: any = 'entry ' + (i + 1) + ': ';
    if (!e || typeof e !== 'object' || Array.isArray(e)) throw new Error(at + 'not an object');
    const bad: any = Object.keys(e).filter(k => k !== 'values' && !ENTRY_KEYS.has(k));
    if (bad.length) throw new Error(at + 'schedule content is not allowed (' + bad.join(', ') + ')');
    for (const k of ['label', 'rev', 'sector', 'contractor', 'added']) if (e[k] != null && typeof e[k] !== 'string') throw new Error(at + k + ' must be text');
    if (e.tags != null && !(Array.isArray(e.tags) && e.tags.every((t: any) => typeof t === 'string'))) throw new Error(at + 'tags must be a list of text');
    const v: any = e.values;
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error(at + 'missing values');
    const vb: any = Object.keys(v).filter(k => !keys.has(k));
    if (vb.length) throw new Error(at + 'unknown value ' + vb.join(', '));
    for (const k of Object.keys(v)) if (v[k] != null && !(typeof v[k] === 'number' && isFinite(v[k]))) throw new Error(at + k + ' must be a number');
    return { ...e, id: typeof e.id === 'string' && e.id ? e.id : 'i' + i + Date.now().toString(36) };
  });
}

/** Markdown export of a positioning. */
export function benchMarkdown(pos: any = undefined, nar: any = undefined, { rev, name, set }: any = undefined) {
  return [`# Benchmark · ${name} ${rev}`, '', `Comparison set: ${set} · n = ${pos.n}${pos.thin ? ' (thin)' : ''}`, '', '| Metric | Value | P25 · P50 · P75 | Quartile |', '|---|---|---|---|',
    ...pos.rows.map((r: any) => `| ${r.name} | ${fmtV(r, r.v)} | ${fmtQ(r, r.q)} | ${r.quart == null ? '—' : QLABEL[r.quart]} |`), '', `**${nar.head}.** ${nar.lines.join(' ')}`, '', nar.foot, ''].join('\n');
}

// 22 synthetic demo entries (no real projects): 14 commercial · main contractor, 8 others.
const rnd: any = (seed: any) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
export function demoLibrary() {
  const g: any = rnd(42);
  const named: any = [['Warehouse A', 12, '2026-06-03', 'Commercial', 'Main contractor', 84], ['Warehouse B', 9, '2026-06-03', 'Commercial', 'Main contractor', 71], ['Retail unit C', 6, '2026-06-11', 'Commercial', 'Main contractor', 88],
    ['Office block D', 15, '2026-06-20', 'Commercial', 'Main contractor', 66], ['Process plant E', 11, '2026-06-24', 'Industrial', 'D&B', 79], ['Bridge F', 8, '2026-06-28', 'Civils', 'Main contractor', 62],
    ['School G', 10, '2026-07-02', 'Commercial', 'Main contractor', 77], ['Depot H', 5, '2026-07-05', 'Commercial', 'Specialist', 73]];
  const more: any = 'IJKLMNOPQRSTUV'.split('').map((c: any = undefined, i: any = undefined) => [['Clinic', 'Hotel', 'Car park', 'Lab', 'Library', 'Store', 'Gym', 'Hall', 'Plant', 'Viaduct', 'Studio', 'Annex', 'Shed', 'Tower'][i] + ' ' + c, 3 + (i % 9), '2026-07-' + String(8 + i).padStart(2, '0'),
    i < 9 ? 'Commercial' : ['Industrial', 'Civils', 'Industrial', 'Commercial', 'Civils'][i - 9], i < 9 ? 'Main contractor' : ['Specialist', 'D&B', 'Main contractor', 'D&B', 'Specialist'][i - 9], Math.round(60 + g() * 32)]);
  return [...named, ...more].map(([label, rev, added, sector, contractor, score]: any = undefined, i: any = undefined) => ({
    id: 'demo' + i, label: 'Demo · ' + label, rev: 'rev ' + String(rev).padStart(2, '0'), added, sector, contractor, demo: true,
    values: { logic: 0.01 + g() * 0.05, hard: g() * 0.05, neg: i % 11 === 3 ? null : g() * 0.04, float: 0.02 + g() * 0.08, lags: 0.015 + g() * 0.05, nonfs: 0.03 + g() * 0.1, dur: 0.01 + g() * 0.07, density: 1.35 + g() * 0.65, score },
  }));
}
