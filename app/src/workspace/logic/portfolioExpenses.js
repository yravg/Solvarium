// F-03 (F78 "Expenses by cost centre"): the cost centres of every programme member side by side. Pure; the window prints what this returns.
//   readMemberCost(E, spec, loader)    one member: its CPM, cost calculation (F32) and cost centres (F58), or a failed row { status:'failed', error }
//   expenses(reads, { basis, period }) the matrix: one row per centre code (components below), one column per member, Portfolio total, Share %, cash flow per period
//   expensesCsv(view)                  the matrix as rows for csvOf (c06kit)
//   readMembers(E, members, loader, o) the members read one by one, yielding between them, so the window can say "Reading 2 of 3 members" (same reads as readMemberCost)
//   expOptsOf(raw)                     F-03 toggles kept on ext.F78, default off = the view above byte for byte: levelled (cash flow follows the F75 plan incl. W-69 shared materials / financing),
//                                      convert (members in another currency converted with the dated F64 rates). levelShifts(prog, facts, reads) -> the per-activity day shifts for `levelled`.
// A failed member stays a column and is left out of every sum. Member dates are the ones each project has today (no programme levelling).
// ASSUMED: centres of different members are matched by centre code; Share % is a centre over the spend centres' total: a spend centre, a non-spend base centre (Financing) and a derived centre that
// only adds spend centres (Total cost = 100 %) have one, a derived centre built on another derived one (Cash flow) has none; a derived row sits right after the last centre it adds (Total cost, Financing, Cash flow);
// F-03 levelled: the baseline of a shift is the member's own solveCPM dates, so in activity mode a shift also carries the difference between that and the merged AIRL plan; money outside an activity (estimates) moves with the member;
// a member without a data date books nothing as Actual; a member with no saved cost data is read with the seeded cost model and the suggested centres plus a derived Total cost.
import { makeCtx, bucketOf, bucketLabel, r2, dayToIso } from './ctx.js';
import { convert, baseCodeOf } from './finance.js';
import { calcModel, normalizeModel } from './costModel.js';
import { normalizeCentres, suggestCentres, addCentre, centreValues, centreOfLine } from './costCentres.js';
import { dayNum, planDates } from './portfolio.js';

export const BASES = ['planned', 'actual', 'total'];
export const PERIODS = ['month', 'quarter'];
const KIND = { month: 'monthly', quarter: 'quarterly' };

/** Centres of a member: its saved F58 centres, else suggested ones with a derived Total cost over the base centres. */
function centresOf(project, cmodel) {
  const saved = normalizeCentres(project.ext && project.ext.F58);
  if (saved.centres.length) return saved;
  const s = suggestCentres(project, cmodel);
  return addCentre(s, { code: 'TOT', name: 'Total cost', short: 'Tot', derived: s.centres.map(c => ({ centre: c.id, sign: 1 })) }).model;
}

export function readMemberCost(E, spec, loader) {
  try {
    const project = loader(spec), cpm = E.solveCPM(project);
    if (!cpm || cpm.ok === false) throw new Error((cpm && cpm.error) || 'the schedule has a logic loop');
    const startIso = spec.start || project.startDate || '2024-07-15', dd = spec.dataDate ? Math.max(0, dayNum(spec.dataDate) - dayNum(startIso)) : 0;
    const p = { ...project, dataDate: dd }, cmodel = normalizeModel(project.ext && project.ext.F32, p), ctx = makeCtx(p, cpm, startIso);
    return { status: 'ok', id: spec.id, name: spec.name || project.name, hasDd: dd > 0, dd, startIso, cur: project.currency || null, S: cpm.S, calc: calcModel(cmodel, ctx), cm: centresOf(project, cmodel) };
  } catch (e) { return { status: 'failed', id: spec.id, name: spec.name, error: String((e && e.message) || e) }; }
}

/** Reads the members one at a time with a tick between them (setTimeout 0 by default); onStep(i, member, doneSoFar) fires before each read. Resolves to the reads, or null once cancelled() is true. */
export async function readMembers(E, members, loader, { onStep, tick = () => new Promise(r => setTimeout(r, 0)), cancelled = () => false } = {}) {
  const out = [];
  for (let i = 0; i < members.length; i++) {
    if (cancelled()) return null;
    if (onStep) onStep(i, members[i], out);
    await tick();
    if (cancelled()) return null;
    out.push(readMemberCost(E, members[i], loader));
  }
  return out;
}

const lineValue = (basis) => (l) => (basis === 'actual' ? l.actual : basis === 'planned' ? l.planned : l.total);
const sum = (a) => a.reduce((s, v) => s + v, 0);

/** Per base centre, then derived in dependency order: { [centreId]: Map(bucketKey -> money) } and the bucket start dates. */
function centreSeries(r, basis, kind, from, shiftOf) {
  const by = new Map(r.cm.centres.map(c => [c.id, c])), out = {};
  for (const c of r.cm.centres) if (!c.derived) out[c.id] = new Map();
  for (const l of r.calc.lines) {
    const id = centreOfLine(r.cm.centres, l); if (!id) continue;
    for (const [t, v] of l.daily) {
      if (basis === 'actual' ? t >= r.dd : basis === 'planned' ? t < r.dd : false) continue;
      const b = bucketOf(r.startIso, t + (shiftOf ? shiftOf(l.act) : 0), kind); from.set(b.key, b.from);
      out[id].set(b.key, (out[id].get(b.key) || 0) + v);
    }
  }
  const resolve = (c) => {
    if (out[c.id]) return out[c.id];
    const m = out[c.id] = new Map();
    for (const p of c.derived || []) {
      const src = by.get(p.centre); if (!src) continue;
      for (const [k, v] of resolve(src)) m.set(k, (m.get(k) || 0) + (p.sign || 1) * v);
    }
    return m;
  };
  for (const c of r.cm.centres) resolve(c);
  return out;
}

export const expOptsOf = (raw) => ({ levelled: !!raw && raw.levelled === true, convert: !!raw && raw.convert === true });

/** F-03 levelled: the days a member's activity moves on the plan F75 shows (whole-member offset, or per activity from the activity-level merged schedule incl. shared materials / financing). */
export function levelShifts(prog, facts, reads) {
  const plan = planDates(prog, facts); if (!plan.ok) return { ok: false, error: plan.error };
  const sh = plan.shared || {}, act = sh.activity && sh.S ? sh : null, out = {};
  for (const m of prog.members) {
    const d = plan.dates[m.id], f = facts[m.id], own = (reads.find(r => r.id === m.id) || {}).S; if (!d || !f || f.status !== 'ok' || !own) continue;
    const off = act ? dayNum(f.start) - act.base : 0;
    out[m.id] = (id) => (act && id != null && act.S[m.id + '/' + id] != null && own[id] != null ? act.S[m.id + '/' + id] - off - own[id] : d.offset);
  }
  return { ok: true, shifts: out, activityError: sh.activityError || null, fit: sh.fit || null };
}

/** F-03 convert: one read with every line's money at the dated rate of its day (a hand-entered actual is already spread over its days). 'norate' / 'same' leave the read as it is. */
function convertRead(r, cv) {
  const from = r.cur ? baseCodeOf(null, r.cur) : null;
  if (!from || from === 'BASE' || from === cv.target) return { r, conv: 'same' };
  const memo = new Map(), f = (t) => { if (!memo.has(t)) { const c = convert(1, from, cv.target, dayToIso(r.startIso, t), cv.currencies, cv.base); memo.set(t, c.error ? null : c.amount); } return memo.get(t); };
  if (f(0) == null) return { r, conv: 'norate', from };
  const lines = r.calc.lines.map(l => {
    const daily = (l.daily && l.daily.length ? l.daily : [[0, l.total]]).map(([t, v]) => [t, v * (f(t) ?? f(0))]);
    const actual = sum(daily.filter(([t]) => t < r.dd).map(([, v]) => v)), planned = sum(daily.filter(([t]) => t >= r.dd).map(([, v]) => v));
    return { ...l, daily, actual, planned, total: actual + planned, qty: l.qty };
  });
  return { r: { ...r, calc: { ...r.calc, lines } }, conv: 'converted', from };
}

/** In place: a derived row goes right after the last centre it adds (Total cost after Reserve, Cash flow after Financing); the base centres keep their order. */
function placeDerived(rows) {
  const base = rows.filter(w => !w.derived), out = [...base];
  for (const w of rows.filter(x => x.derived)) {
    let at = Math.max(-1, ...w.def.map(d => out.findIndex(o => o.code === d.code))) + 1;
    while (at < out.length && out[at].derived) at++;
    out.splice(at, 0, w);
  }
  rows.splice(0, rows.length, ...out);
}

export function expenses(reads0, o = {}) {
  let reads = reads0; const convs = {};
  if (o.convert) reads = reads0.map(r => { if (r.status !== 'ok') return r; const c = convertRead(r, o.convert); convs[r.id] = { conv: c.conv, from: c.from || null }; return c.r; });
  const basis = BASES.includes(o.basis) ? o.basis : 'total', period = PERIODS.includes(o.period) ? o.period : 'month', kind = KIND[period], lv = lineValue(basis);
  const okr = reads.filter(r => r.status === 'ok');
  const members = reads.map(r => ({ id: r.id, name: r.name, status: r.status, error: r.error || null, hasDd: r.status === 'ok' ? r.hasDd : false, ...(convs[r.id] || {}) }));
  const blank = { basis, period, members, rows: [], spendTotal: 0, series: null, empty: true, actualOff: okr.length > 0 && !okr.some(r => r.hasDd) };
  if (!okr.length) return blank;

  const rows = [], byCode = new Map();
  const rowOf = (c, r) => {
    let w = byCode.get(c.code);
    if (!w) {
      const by = new Map(r.cm.centres.map(x => [x.id, x])), terms = (c.derived || []).map(p => ({ c: by.get(p.centre), sign: p.sign || 1 })).filter(p => p.c);
      w = { code: c.code, name: c.name, derived: !!c.derived, spend: !c.derived && c.incSpend !== false, cells: {}, total: 0, share: null, comps: [],
        def: terms.map(p => ({ code: p.c.code, name: p.c.name, sign: p.sign })), onSpend: terms.length > 0 && terms.every(p => !p.c.derived && p.c.incSpend !== false && p.sign > 0) };
      byCode.set(c.code, w); rows.push(w);
    }
    return w;
  };
  const compOf = (w, code, name) => { let c = w.comps.find(x => x.code === code); if (!c) { c = { code, name, cells: {}, total: 0 }; w.comps.push(c); } return c; };
  for (const r of okr) {
    const vals = centreValues({ ...r.calc, lines: r.calc.lines.map(l => ({ ...l, total: lv(l) })) }, r.cm);
    const compName = new Map(r.calc.model.components.map(c => [c.id, c]));
    for (const c of r.cm.centres) {
      const w = rowOf(c, r); w.cells[r.id] = vals[c.id].value;
      if (c.derived) continue;
      const mine = new Map();
      for (const l of r.calc.lines) if (centreOfLine(r.cm.centres, l) === c.id) mine.set(l.comp, (mine.get(l.comp) || 0) + lv(l));
      for (const [id, v] of mine) { const k = compName.get(id) || { code: id, name: id }; compOf(w, k.code, k.name).cells[r.id] = v; }
    }
  }
  placeDerived(rows);
  const ids = reads.map(r => r.id), fill = (cells) => { for (const r of reads) cells[r.id] = r.status === 'ok' ? cells[r.id] || 0 : null; return sum(ids.map(i => cells[i] || 0)); };
  for (const w of rows) { w.total = fill(w.cells); for (const c of w.comps) c.total = fill(c.cells); }
  const spendTotal = sum(rows.filter(w => w.spend).map(w => w.total));
  for (const w of rows) if (spendTotal && (w.derived ? w.onSpend : true)) w.share = (w.total / spendTotal) * 100;

  // cash flow per period: the last derived row (Cash flow), else the spend centres
  const target = [...rows].reverse().find(w => w.derived) || null, from = new Map(), per = [];
  for (const r of okr) {
    const s = centreSeries(r, basis, kind, from, o.shifts && o.shifts[r.id]), pick = target ? r.cm.centres.filter(c => c.code === target.code) : r.cm.centres.filter(c => !c.derived && c.incSpend !== false);
    const m = new Map();
    for (const c of pick) for (const [k, v] of s[c.id] || []) m.set(k, (m.get(k) || 0) + v);
    per.push(m);
  }
  const keys = [...new Set(per.flatMap(m => [...m.keys()]))].sort();
  const cols = keys.map(k => ({ key: k, from: from.get(k), label: bucketLabel({ key: k, from: from.get(k) }, kind) }));
  const series = { code: target ? target.code : null, name: target ? target.name : null, cols, values: keys.map(k => sum(per.map(m => m.get(k) || 0))) };
  return { basis, period, members, rows, spendTotal, series, empty: !rows.length, actualOff: blank.actualOff };
}

/** [header, ...one row per centre] for csvOf; a failed member is blank, not zero. */
export function expensesCsv(view) {
  return [['Centre', 'Name', ...view.members.map(m => m.name), 'Portfolio', 'Share %'],
    ...view.rows.map(w => [w.code, w.name, ...view.members.map(m => (w.cells[m.id] == null ? '' : r2(w.cells[m.id]))), r2(w.total), w.share == null ? '' : Math.round(w.share * 10) / 10])];
}
