// F60: the three versions as saved project versions (CODE_opt / CODE_exp / CODE_pes), binding a version to a scenario row, and factor-driven
// generation of the optimistic / pessimistic values. Pure functions over the projects-store row shape ({ id, code, cutoffs: [{ id, label, cutoff_date }] }).
import { expandTemplate } from '../../analysis/risk/uncertainty.ts';
import { setDur, setRate, setVol, setDayCost, WHICH, onlyIn, variantProject, syncActuals } from './riskScenarios.ts';
import { applyNorms, applyUnitCosts, durationFromVolume } from './normBooks.ts';
import * as RM from './resModel.js';
import { isoAddDays as addDay } from '../../util/dates.ts'; // CODE-17

export const SUFFIX = { opt: '_opt', exp: '_exp', pes: '_pes' };
const DAY = 864e5;

/** The labels and data dates of the three versions to save: dates are the first free days after the project's latest version (one day apart). */
export function scenarioVersionPlan(cutoffs?: any, code?: any) {
  const used = new Set(cutoffs.map((c?: any) => c.cutoff_date)), latest = cutoffs.reduce((m?: any, c?: any) => (c.cutoff_date > m ? c.cutoff_date : m), '0000-00-00');
  let d = latest;
  return WHICH.map((which?: any) => {
    do d = addDay(d, 1); while (used.has(d));
    used.add(d);
    return { which, label: String(code || 'SCN') + (SUFFIX as Record<string, any>)[which], cutoff_date: d };
  });
}

/** Tie one of the three rows to a saved version. A version of another project is refused: the three versions must share one set of activities. */
export function bindVersion(rows?: any, openProjectId?: any, which?: any, cutoffId?: any) {
  if (!WHICH.includes(which)) return { ok: false, error: 'which' };
  const owner = rows.find((p?: any) => (p.cutoffs || []).some((c?: any) => c.id === cutoffId));
  if (!owner) return { ok: false, error: 'unknown' };
  if (owner.id !== openProjectId) return { ok: false, error: 'otherProject', project: owner.code };
  return { ok: true, versions: { [which]: cutoffId } };
}

/** Fill the optimistic and pessimistic durations from factors of the most likely duration (uncertainty.js template: activities under minDur stay as they are). */
export function generateFromFactors(project?: any, { lo = 0.9, hi = 1.4, minDur = 3 }: any = {}) {
  const tpl = expandTemplate(project, { lo, hi, minDur });
  let p = project, n = 0;
  for (const [id, r] of (Object.entries(tpl) as [string, any][])) { p = setDur(setDur(p, 'opt', id, r.o), 'pes', id, r.p); n++; }
  return { project: p, n };
}

// ---------------------------------------------------------------- generate from books (SP-13-05)
const work = (a?: any) => a.kind !== 'LOE' && a.status !== 'Complete' && (a.dur || 0) > 0;
const fac = (x?: any) => (+x > 0 ? +x : 1);
const rateMap = (p?: any) => new Map((p.resources || []).map((r?: any) => [r.id, +r.rate || 0]));
const dropRate = (p?: any, q?: any) => { const m = rateMap(p); return (q.resources || []).filter((r?: any) => (+r.rate || 0) !== m.get(r.id)).map((r?: any) => r.id); };
const withDur = (p?: any, id?: any, dur?: any) => ({ ...p, activities: p.activities.map((a?: any) => (a.id === id ? { ...a, dur } : a)) });
// a book of any applicable kind: productivity -> norms, unit cost -> rates (applyNorms / applyUnitCosts refuse the other kinds with 'not_applicable')
const rowBooks = (r?: any) => (r && (Array.isArray(r.books) ? r.books.filter(Boolean) : r.book ? [r.book] : [])) || [];
const useBook = (project?: any, book?: any) => (book.kind === 'unitcost' ? applyUnitCosts(project, book) : applyNorms(project, book));

/**
 * Opt / ML / Pess reference books produce the three versions. rows = { opt, exp, pes }: each
 *   { book?: a productivity or unit-cost book, mult?: duration factor, vol?: volume factor, cost?: resource-rate factor }.
 *  - exp (most likely): the book, when given, is applied to the open version (productivity from the norms with the duration recomputed from the volume: F48
 *    applyNorms; resource rates from a unit-cost book: applyUnitCosts).
 *  - opt / pes, in this order, on the ML result: volume x vol (the duration follows the volume: hours = volume / productivity when every assignment has
 *    one, else the duration scales with the volume - ASSUMED), then the book, then resource rate x cost, then the durations x mult, rounded to the day
 *    grid, at least 1 for work. With a productivity book only the norm-driven (or volume-scaled) activities are scaled by mult; without one every
 *    non-finished activity is. Finished work is history: no factor changes it, and its cost stays at the ML rates
 *    (riskScenarios.evaluate). The cost factor scales the project's dayCost too (ASSUMED, ext.F60 `dayCost`). ASSUMED: a unit-cost book on the exp row edits the open version's rates, which price all its activities (no per-activity actual cost to keep).
 * -> { project (ML changes + the opt / pes overrides in ext.F60), changed: { opt: [ids], pes: [ids] }, rates: { opt, exp, pes: [resource ids] },
 *      mlChanged: [ids], problems: [{ which, code, detail }] }
 */
export function generateFromBooks(project?: any, rows: any = {}) {
  const problems: any[] = [];
  let ml = project, mlChanged: any[] = [];
  // REF-005: a scenario row carries one book (`book`) or a list (`books`: e.g. a productivity book and a unit-cost book); they apply in order
  let mp = ml, mch: any[] = [];
  for (const mb of rowBooks(rows.exp)) {
    const r = useBook(mp, mb);
    if (r.problems.length) { problems.push(...r.problems.map((x?: any) => ({ which: 'exp', ...x }))); mp = null; break; }
    mp = r.project; mch.push(...((r as any).durations || []).filter((d?: any) => !d.skipped && d.after !== d.before).map((d?: any) => d.act));
  }
  if (mp) { ml = mp; mlChanged = mch; } // a refused book leaves the open version as it was, like a single book
  let p = ml;
  const changed = { opt: [], pes: [] }, rates = { opt: [], exp: dropRate(project, ml), pes: [] };
  for (const w of ['opt', 'pes']) {
    const r = rows[w] || {};
    let base = ml;
    const scaled = new Set<any>(), bd = new Map<any, any>(), frac = new Map<any, any>();
    if (fac(r.vol) !== 1) {
      for (const a of ml.activities) {
        const v = work(a) && RM.volumeOf(ml, a.id);
        if (!v || !(v.vol > 0)) continue;
        const nv = Math.round(v.vol * fac(r.vol) * 1e6) / 1e6, set = RM.setVolume(base, a.id, nv, v.unit);
        if (set.error) continue;
        base = set.project; scaled.add(a.id); p = setVol(p, w, a.id, { vol: nv, unit: v.unit });
        const d = durationFromVolume(base, a.id);
        if (d.project) base = d.project; else { base = withDur(base, a.id, Math.max(1, Math.round(a.dur * fac(r.vol)))); frac.set(a.id, a.dur * fac(r.vol)); }
      }
    }
    let driven: any = null, bad = false;
    for (const bo of rowBooks(r)) {
      const a = useBook(base, bo);
      if (a.problems.length) { problems.push(...a.problems.map((x?: any) => ({ which: w, ...x }))); bad = true; break; }
      base = a.project;
      if ((a as any).durations) driven = new Set([...(driven || []), ...(a as any).durations.filter((d?: any) => !d.skipped).map((d?: any) => d.act)]);
    }
    if (bad) continue;
    // no productivity: the volume-scaled duration stays fractional until the duration factor has been applied, then one rounding (a book's own duration wins)
    for (const a of base.activities) bd.set(a.id, frac.has(a.id) && !(driven && driven.has(a.id)) ? frac.get(a.id) : a.dur);
    const cf = fac(r.cost), mr = rateMap(ml);
    for (const res of base.resources || []) {
      // ASSUMED: a rate scaled by the cost factor is rounded to cents; a rate no factor touches (the book's own value, or the ML rate) is kept exactly
      const after = cf === 1 ? +res.rate || 0 : Math.round((+res.rate || 0) * cf * 100) / 100;
      if (after !== mr.get(res.id)) { p = setRate(p, w, res.id, after); (rates as Record<string, any>)[w].push(res.id); }
    }
    // ASSUMED: the cost factor scales the project's indirect day cost like the rates (Spider text: the versions may differ in costs; the rule for the day cost is not stated), cents
    if (cf !== 1 && +ml.dayCost > 0) p = setDayCost(p, w, Math.round(ml.dayCost * cf * 100) / 100);
    for (const a of ml.activities) {
      if (!work(a) || (driven && !driven.has(a.id) && !scaled.has(a.id))) continue;
      const after = Math.max(1, Math.round(bd.get(a.id) * fac(r.mult)));
      if (after !== a.dur) { p = setDur(p, w, a.id, after); (changed as Record<string, any>)[w].push(a.id); }
    }
  }
  return { project: p, changed, rates, mlChanged, problems };
}

// ---------------------------------------------------------------- a book per scenario, kept with the project (REF-005)
/** The F60 book rows as saved with the project (ext.F60.books): per scenario { book, costBook (library ids, '' = none), mult, vol, cost }. Defaults = the window's first values. */
export const BOOK_DEFAULTS = Object.freeze({ opt: { book: '', costBook: '', mult: 0.78, vol: 1, cost: 1 }, exp: { book: '', costBook: '', mult: 1 }, pes: { book: '', costBook: '', mult: 1.55, vol: 1, cost: 1 } });
export function booksOf(project?: any) {
  const x = (project && project.ext && project.ext.F60 && project.ext.F60.books) || {};
  return { opt: { ...BOOK_DEFAULTS.opt, ...x.opt }, exp: { ...BOOK_DEFAULTS.exp, ...x.exp }, pes: { ...BOOK_DEFAULTS.pes, ...x.pes } };
}
export const withBooks = (project?: any, rows?: any) => ({ ...project, ext: { ...(project.ext || {}), F60: { ...((project.ext && project.ext.F60) || {}), books: { opt: { ...rows.opt }, exp: { ...rows.exp }, pes: { ...rows.pes } } } } });
/** stored rows + the F48 library -> the rows generateFromBooks takes. A saved id the library no longer has is dropped and named in `missing` (the scenario then runs without that book). */
export function resolveBooks(rows?: any, library?: any) {
  const by = new Map((library || []).map((b?: any) => [b.id, b])), missing: any[] = [], out: Record<string, any> = {};
  for (const w of WHICH_ALL) {
    const r = rows[w] || {}, books: any[] = [];
    for (const id of [r.book, r.costBook]) { if (!id) continue; const b = by.get(id); if (b) books.push(b); else missing.push({ which: w, id }); }
    out[w] = { ...r, books };
  }
  return { rows: out, missing };
}
const WHICH_ALL = ['opt', 'exp', 'pes'];

// ---------------------------------------------------------------- linked scenario projects (proj header Opt / Exp / Pes Code, Ver, Path)
const REF = { opt: 'Opt', exp: 'Exp', pes: 'Pes' };
/**
 * The three linked projects of a Spider project (`project.spiderRefs`, read on import) looked up in the projects store (`rows`, the store row shape).
 * ASSUMED (no Spider source): Code = a stored project's code, Ver = that project's version number (`cutoff.ver`; blank = its latest data date), Path is the folder in
 * Spider and plays no part here. -> [{ which, code, ver, path, status: 'none' | 'missing' | 'missing_ver' | 'found', projectId?, cutoffId?, label? }]
 */
export function linkedScenarios(project?: any, rows?: any) {
  const r = (project && project.spiderRefs) || {};
  return WHICH_ALL.map((which?: any) => {
    const code = r[(REF as Record<string, any>)[which] + 'Code'] || '', ver = String(r[(REF as Record<string, any>)[which] + 'Ver'] || ''), path = r[(REF as Record<string, any>)[which] + 'Path'] || '', base = { which, code, ver, path };
    if (!code) return { ...base, status: 'none' };
    const row = (rows || []).find((p?: any) => p.code === code && !p.archived_at);
    if (!row || !(row.cutoffs || []).length) return { ...base, status: 'missing' };
    const n = /^\d+$/.test(ver) ? +ver : null;
    if (ver && n == null) return { ...base, status: 'missing_ver' }; // a version that is not a number matches nothing; it must not fall back to the latest
    const cut = n != null ? row.cutoffs.find((c?: any) => c.ver === n) : [...row.cutoffs].sort((a?: any, b?: any) => (a.cutoff_date < b.cutoff_date ? 1 : -1))[0];
    return cut ? { ...base, status: 'found', projectId: row.id, cutoffId: cut.id, label: cut.label } : { ...base, status: 'missing_ver' };
  });
}

/** One activity before -> after in the three versions (the board's "A7 piling 9 -> 7 wd"): [{ which, before (open version), after }]. */
export function bookPreview(project?: any, rows?: any, actId?: any) {
  const g = generateFromBooks(project, rows), before = (project.activities.find((a?: any) => a.id === actId) || {}).dur;
  return ['opt', 'exp', 'pes'].map((which?: any) => {
    const a = variantProject(g.project, which).activities.find((x?: any) => x.id === actId);
    return { which, before, after: a ? a.dur : null };
  });
}

/** The activity whose duration moves most between the versions: the default row of the preview. */
export function previewActivity(project?: any, rows?: any) {
  const g = generateFromBooks(project, rows);
  const o = new Map(variantProject(g.project, 'opt').activities.map((a?: any) => [a.id, a.dur])), q = new Map(variantProject(g.project, 'pes').activities.map((a?: any) => [a.id, a.dur]));
  let best: any = null, bv = -1;
  for (const a of g.project.activities) { const v = Math.abs((o.get(a.id) ?? a.dur) - a.dur) + Math.abs((q.get(a.id) ?? a.dur) - a.dur); if (v > bv) { bv = v; best = a.id; } }
  return best;
}

// ---------------------------------------------------------------- synchronize into new versions (SP-09-06)
const upd = (label?: any, base?: any) => { const m = new RegExp('^' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?: Update (\\d+))?$').exec(label); return m ? (m[1] ? +m[1] : 1) : 0; };
/** Labels and data dates of the new Opt / Pess versions: "CODE_opt Update N", N one above the highest existing one; each scenario takes its own free data date. */
export function syncVersionsPlan(cutoffs?: any, code?: any) {
  const used = new Set(cutoffs.map((c?: any) => c.cutoff_date)), latest = cutoffs.reduce((m?: any, c?: any) => (c.cutoff_date > m ? c.cutoff_date : m), '');
  let d = latest || new Date().toISOString().slice(0, 10);
  return ['opt', 'pes'].map((which?: any) => {
    const base = String(code || 'SCN') + (SUFFIX as Record<string, any>)[which], n = cutoffs.reduce((m?: any, c?: any) => Math.max(m, upd(c.label, base)), 0) + 1;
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
export function syncVersions(source?: any, project?: any) {
  const versions: Record<string, any> = {}, by: Record<string, any> = {};
  for (const w of ['opt', 'pes']) {
    const r = syncActuals(source, variantProject(project, w));
    versions[w] = { project: r.project, report: r.report };
    for (const c of r.report.copied) (by[c.id] = by[c.id] || {})[w] = c.fields;
  }
  const rows: any[] = [];
  const dd = versions.opt.report.dataDate;
  rows.push({ item: 'dataDate', what: 'dataDate', value: String(dd.to), was: String(dd.from), versions: ['opt', 'pes'] });
  const src = new Map(source.activities.map((a?: any) => [a.id, a]));
  for (const [id, per] of (Object.entries(by) as [string, any][])) {
    const ws = Object.keys(per), fields = [...new Set((Object.values(per) as any[]).flat())], s = src.get(id);
    rows.push({ item: id, what: fields.join(', '), value: fields.map((k?: any) => String((s as any)[k])).join(' / '), versions: ws });
  }
  const untouched: any[] = [];
  const ml = new Map(project.activities.map((a?: any) => [a.id, a.dur]));
  for (const w of ['opt', 'pes']) {
    const diff = variantProject(project, w).activities.filter((a?: any) => ml.has(a.id) && ml.get(a.id) !== a.dur).map((a?: any) => a.id + ' ' + a.dur);
    if (diff.length) untouched.push(w + ': ' + diff.join(', '));
  }
  for (const o of onlyIn(project)) untouched.push(o.id + ' (' + o.in.join(', ') + ' only)');
  return { versions, rows, untouched };
}

// ---------------------------------------------------------------- goal summary (SP-01-08)
/** The team works to the optimistic plan; the buffers between the plans: time ML - OPT, risk range PES - ML, cost ML - OPT. null when a version cannot be evaluated. */
export function goalSummary(three?: any, code?: any) {
  if (!three || !['opt', 'exp', 'pes'].every((w?: any) => three[w] && three[w].ok)) return null;
  const { opt, exp, pes } = three;
  return { optLabel: String(code || 'SCN') + SUFFIX.opt, optWd: opt.wd, time: { wd: exp.wd - opt.wd }, range: { wd: pes.wd - exp.wd }, cost: { amount: exp.cost - opt.cost, ml: exp.cost, opt: opt.cost } };
}
