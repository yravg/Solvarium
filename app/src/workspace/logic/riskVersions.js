// F60: the three versions as saved project versions (CODE_opt / CODE_exp / CODE_pes), binding a version to a scenario row, and factor-driven
// generation of the optimistic / pessimistic values. Pure functions over the projects-store row shape ({ id, code, cutoffs: [{ id, label, cutoff_date }] }).
import { expandTemplate } from '../../analysis/risk/uncertainty.js';
import { setDur, WHICH, onlyIn, variantProject, syncActuals } from './riskScenarios.js';
import { applyNorms } from './normBooks.js';

export const SUFFIX = { opt: '_opt', exp: '_exp', pes: '_pes' };
const DAY = 864e5;
const addDay = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);

/** The labels and data dates of the three versions to save: dates are the first free days after the project's latest version (one day apart). */
export function scenarioVersionPlan(cutoffs, code) {
  const used = new Set(cutoffs.map(c => c.cutoff_date)), latest = cutoffs.reduce((m, c) => (c.cutoff_date > m ? c.cutoff_date : m), '0000-00-00');
  let d = latest;
  return WHICH.map((which) => {
    do d = addDay(d, 1); while (used.has(d));
    used.add(d);
    return { which, label: String(code || 'SCN') + SUFFIX[which], cutoff_date: d };
  });
}

/** Tie one of the three rows to a saved version. A version of another project is refused: the three versions must share one set of activities. */
export function bindVersion(rows, openProjectId, which, cutoffId) {
  if (!WHICH.includes(which)) return { ok: false, error: 'which' };
  const owner = rows.find(p => (p.cutoffs || []).some(c => c.id === cutoffId));
  if (!owner) return { ok: false, error: 'unknown' };
  if (owner.id !== openProjectId) return { ok: false, error: 'otherProject', project: owner.code };
  return { ok: true, versions: { [which]: cutoffId } };
}

/** Fill the optimistic and pessimistic durations from factors of the most likely duration (uncertainty.js template: activities under minDur stay as they are). */
export function generateFromFactors(project, { lo = 0.9, hi = 1.4, minDur = 3 } = {}) {
  const tpl = expandTemplate(project, { lo, hi, minDur });
  let p = project, n = 0;
  for (const [id, r] of Object.entries(tpl)) { p = setDur(setDur(p, 'opt', id, r.o), 'pes', id, r.p); n++; }
  return { project: p, n };
}

// ---------------------------------------------------------------- generate from books (SP-13-05)
const work = (a) => a.kind !== 'LOE' && a.status !== 'Complete' && (a.dur || 0) > 0;
const mult = (r) => (r && +r.mult > 0 ? +r.mult : 1);

/**
 * Opt / ML / Pess norm books produce the three versions. rows = { opt, exp, pes }: each { book?: a productivity book, mult?: duration multiplier }.
 *  - exp (most likely): the book, when given, is applied to the open version (productivity from the norms, duration recomputed from the volume: F48 applyNorms).
 *  - opt / pes: the norm-driven durations of the ML result (with their own book applied first, when given) times the multiplier, rounded to the day grid, at
 *    least 1 for work; without a book every non-finished activity is scaled. Activities the book gives no norm for keep the ML duration.
 * -> { project (ML changes + the opt / pes overrides in ext.F60), changed: { opt: [ids], pes: [ids] }, mlChanged: [ids], problems: [{ which, code, detail }] }
 */
export function generateFromBooks(project, rows = {}) {
  const problems = [];
  let ml = project, mlChanged = [];
  const mb = rows.exp && rows.exp.book;
  if (mb) {
    const r = applyNorms(project, mb);
    if (r.problems.length) problems.push(...r.problems.map(x => ({ which: 'exp', ...x })));
    else { ml = r.project; mlChanged = r.durations.filter(d => !d.skipped && d.after !== d.before).map(d => d.act); }
  }
  let p = ml;
  const changed = { opt: [], pes: [] };
  for (const w of ['opt', 'pes']) {
    const r = rows[w] || {};
    let base = ml, driven = null;
    if (r.book) {
      const a = applyNorms(ml, r.book);
      if (a.problems.length) { problems.push(...a.problems.map(x => ({ which: w, ...x }))); continue; }
      base = a.project; driven = new Set(a.durations.filter(d => !d.skipped).map(d => d.act));
    }
    const bd = new Map(base.activities.map(a => [a.id, a.dur]));
    for (const a of ml.activities) {
      if (!work(a) || (driven && !driven.has(a.id))) continue;
      const after = Math.max(1, Math.round(bd.get(a.id) * mult(r)));
      if (after !== a.dur) { p = setDur(p, w, a.id, after); changed[w].push(a.id); }
    }
  }
  return { project: p, changed, mlChanged, problems };
}

/** One activity before -> after in the three versions (the board's "A7 piling 9 -> 7 wd"): [{ which, before (open version), after }]. */
export function bookPreview(project, rows, actId) {
  const g = generateFromBooks(project, rows), before = (project.activities.find(a => a.id === actId) || {}).dur;
  return ['opt', 'exp', 'pes'].map(which => {
    const a = variantProject(g.project, which).activities.find(x => x.id === actId);
    return { which, before, after: a ? a.dur : null };
  });
}

/** The activity whose duration moves most between the versions: the default row of the preview. */
export function previewActivity(project, rows) {
  const g = generateFromBooks(project, rows);
  const o = new Map(variantProject(g.project, 'opt').activities.map(a => [a.id, a.dur])), q = new Map(variantProject(g.project, 'pes').activities.map(a => [a.id, a.dur]));
  let best = null, bv = -1;
  for (const a of g.project.activities) { const v = Math.abs((o.get(a.id) ?? a.dur) - a.dur) + Math.abs((q.get(a.id) ?? a.dur) - a.dur); if (v > bv) { bv = v; best = a.id; } }
  return best;
}

// ---------------------------------------------------------------- synchronize into new versions (SP-09-06)
const upd = (label, base) => { const m = new RegExp('^' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?: Update (\\d+))?$').exec(label); return m ? (m[1] ? +m[1] : 1) : 0; };
/** Labels and data dates of the new Opt / Pess versions: "CODE_opt Update N", N one above the highest existing one; each scenario takes its own free data date. */
export function syncVersionsPlan(cutoffs, code) {
  const used = new Set(cutoffs.map(c => c.cutoff_date)), latest = cutoffs.reduce((m, c) => (c.cutoff_date > m ? c.cutoff_date : m), '');
  let d = latest || new Date().toISOString().slice(0, 10);
  return ['opt', 'pes'].map((which) => {
    const base = String(code || 'SCN') + SUFFIX[which], n = cutoffs.reduce((m, c) => Math.max(m, upd(c.label, base)), 0) + 1;
    do d = addDay(d, 1); while (used.has(d));
    used.add(d);
    return { which, label: base + ' Update ' + n, cutoff_date: d };
  });
}

/**
 * Copy the data date and the actuals of `source` (a saved version of the project) into the Opt and Pess versions as new projects; the open version is not changed.
 * -> { versions: { opt: { project, report }, pes: { project, report } }, rows: [{ item, what, value (from the source), was?, versions }], untouched: [text] }
 * `rows` is the "copied from the source, to which versions" table; `untouched` names what stays scenario-specific (durations, activities that exist in one version only).
 */
export function syncVersions(source, project) {
  const versions = {}, by = {};
  for (const w of ['opt', 'pes']) {
    const r = syncActuals(source, variantProject(project, w));
    versions[w] = { project: r.project, report: r.report };
    for (const c of r.report.copied) (by[c.id] = by[c.id] || {})[w] = c.fields;
  }
  const rows = [];
  const dd = versions.opt.report.dataDate;
  rows.push({ item: 'dataDate', what: 'dataDate', value: String(dd.to), was: String(dd.from), versions: ['opt', 'pes'] });
  const src = new Map(source.activities.map(a => [a.id, a]));
  for (const [id, per] of Object.entries(by)) {
    const ws = Object.keys(per), fields = [...new Set(Object.values(per).flat())], s = src.get(id);
    rows.push({ item: id, what: fields.join(', '), value: fields.map(k => String(s[k])).join(' / '), versions: ws });
  }
  const untouched = [];
  const ml = new Map(project.activities.map(a => [a.id, a.dur]));
  for (const w of ['opt', 'pes']) {
    const diff = variantProject(project, w).activities.filter(a => ml.has(a.id) && ml.get(a.id) !== a.dur).map(a => a.id + ' ' + a.dur);
    if (diff.length) untouched.push(w + ': ' + diff.join(', '));
  }
  for (const o of onlyIn(project)) untouched.push(o.id + ' (' + o.in.join(', ') + ' only)');
  return { versions, rows, untouched };
}

// ---------------------------------------------------------------- goal summary (SP-01-08)
/** The team works to the optimistic plan; the buffers between the plans: time ML - OPT, risk range PES - ML, cost ML - OPT. null when a version cannot be evaluated. */
export function goalSummary(three, code) {
  if (!three || !['opt', 'exp', 'pes'].every(w => three[w] && three[w].ok)) return null;
  const { opt, exp, pes } = three;
  return { optLabel: String(code || 'SCN') + SUFFIX.opt, optWd: opt.wd, time: { wd: exp.wd - opt.wd }, range: { wd: pes.wd - exp.wd }, cost: { amount: exp.cost - opt.cost, ml: exp.cost, opt: opt.cost } };
}
