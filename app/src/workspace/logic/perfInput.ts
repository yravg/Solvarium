// F34 Performance Input: the period-scoped progress table, its rules, Apply and the performance archive. Pure (no React, no App, no storage).
//
// Data kept on the project (api.setExt('F34', ...), saved with every version):
//   plan     { [actId]: { vol, unit, productivity } }   planned volume per activity (a Spider import brings `a.spider.volPlan` / `a.spider.dph`)
//   input    { periodEnd 'yyyy-mm-dd', volMode 'cum' | 'period', ids: [added to the input], rows: { [actId]: entry, [actId|r|resource | actId|c|team | actId|m|material]: sub entry } }   the table being filled
//   archive  [ { id, start, finish, fromVer, toVer, rows: [fact] } ]   one entry per applied period, read-only
// entry  = { volDone, volRem, pct, durSpentH, durRemainH, qtyActual, resHours, workload, matConsumed, matFixed, actStart, actFinish }  (yellow cells; '' = empty)
// sub entry = { resHours, workload } of an assignment / team row, { matConsumed, matFixed } of a material row (the activity row then sums its sub rows)
// fact   = { id, name, kind, volDone (cumulative), volPeriod, pct, status, remainH, spentH, resHours, workload, qtyActual, matCost, matFixed, actualCost, flags, assign?, mats? }
//
// Rules (Spider's, as the screen's help states them):
//   Duration activity    progress comes from VOLUME done (or an actual finish): Dur. h Spent and Workload are ignored and flagged by name (AT-064).
//   Productivity activity remaining duration comes from VOLUME remaining: Dur. h Remain is ignored and flagged.
//   % rule               100 % Complete, 0 % NotStart (unless an actual start is given), else Active.
//   Without a planned volume the physical % is typed (or follows Dur. h Remain / an actual finish).
// Day grid: durations are whole working days; hours = days x the calendar's hours per day. Derived remaining = round(dur x (1 - pct)) (the same rule as
// the progress rounds, analysis/reports/portfolio.js applyProposals); an explicit Dur. h Remain or a volume remaining rounds UP to whole days.
import { dayOf, isoOf } from './projectProps.ts';
import { activityBac } from '../../analysis/gantt/progress.ts';
import { readAssignments, num as numOf } from './resModel.js';
import { normalizeMaterials, membersOf } from './materials.js';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const r2 = (v: number) => Math.round(v * 100) / 100;
export const hpdOf = (project: any, a: any) => { const c = project.calendars && (project.calendars[a.cal] || project.calendars[project.defaultCal]); return (c && c.hoursPerDay) || 8; };

// ---------------------------------------------------------------- the record on the project
export const emptyInput = (periodEnd?: any) => ({ periodEnd: periodEnd || '', volMode: 'cum', ids: [], rows: {} });
const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** Actual period properties (Spider help 509): change the start and finish of one archived period. Rows stay as they are. -> { archive } or { error: 'dates' | 'order' | 'exists' | 'unknown' } */
export function editPeriod(archive: any[], id: any, patch: any) {
  const per = archive.find(x => x.id === id); if (!per) return { error: 'unknown' };
  const start = patch.start === undefined ? per.start : patch.start, finish = patch.finish === undefined ? per.finish : patch.finish;
  if (![start, finish].every(d => ISO.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d)) return { error: 'dates' };
  if (finish < start) return { error: 'order' };
  if (archive.some(x => x.id !== id && x.start === start && x.finish === finish)) return { error: 'exists' };
  return { archive: archive.map(x => (x.id === id ? { ...x, start, finish } : x)) };
}

// Actual period pages (Spider help 409-412): Materials, Cost components, Material sets (rows keyed by code), References (keyed by target) and Notes (text), kept on the
// archived period. ASSUMED: they are notes of what was used in the period; no calculation reads them (the window says so).
const NL = String.fromCharCode(10);
const PAGE_KEY: Record<string, [string, string[]]> = { mats: ['code', ['qty', 'cost']], costs: ['code', ['amount']], sets: ['code', ['qty']], refs: ['target', []] };
function cleanPage(page: string, list: any) {
  const [key, nums] = PAGE_KEY[page], out: any[] = [];
  for (const r of Array.isArray(list) ? list : []) {
    const k = String((r && r[key]) == null ? '' : r[key]).trim(); if (!k) return { error: key };
    const row: Record<string, any> = { [key]: k };
    if (page === 'refs') row.note = String(r.note || '');
    for (const n of nums) { const v = r[n] === '' || r[n] == null ? 0 : Number(r[n]); if (!Number.isFinite(v) || v < 0) return { error: n }; row[n] = v; }
    out.push(row);
  }
  return { rows: out };
}
/** patch = { mats, costs, sets, refs, notes } (only the pages given); ids = the picked periods. mode 'replace' (Replace all) swaps a page, 'add' (Add new) adds the rows whose key the
 *  period does not have yet and a note it does not contain. All or nothing. -> { archive } or { error: 'unknown' | 'code' | 'target' | 'qty' | 'cost' | 'amount' } */
export function editPages(archive: any[], ids: any[], patch: any, mode = 'replace') {
  if (!ids.length || ids.some(i => !archive.some(x => x.id === i))) return { error: 'unknown' };
  const clean: Record<string, any[]> = {};
  for (const page of Object.keys(PAGE_KEY)) if (patch[page] !== undefined) { const c = cleanPage(page, patch[page]); if (c.error) return { error: c.error }; clean[page] = c.rows!; }
  const notes = patch.notes === undefined ? undefined : String(patch.notes).trim();
  return { archive: archive.map(per => {
    if (!ids.includes(per.id)) return per;
    const next = { ...per };
    for (const page of Object.keys(clean)) {
      const key = PAGE_KEY[page][0], have = per[page] || [];
      next[page] = mode === 'add' ? [...have, ...clean[page].filter(r => !have.some((h: any) => h[key] === r[key]))] : clean[page];
    }
    if (notes !== undefined) next.notes = mode === 'add' && per.notes ? (!notes || per.notes.split(NL).includes(notes) ? per.notes : per.notes + NL + notes) : notes;
    return next;
  }) };
}

export function readRecord(project: any) {
  const r = (project && project.ext && project.ext.F34) || {};
  return {
    plan: r.plan && typeof r.plan === 'object' ? r.plan : {},
    input: { ...emptyInput(''), ...(r.input && typeof r.input === 'object' ? r.input : {}), ids: Array.isArray(r.input && r.input.ids) ? r.input.ids : [], rows: (r.input && r.input.rows) || {} },
    archive: Array.isArray(r.archive) ? r.archive : [],
  };
}
export const withRecord = (project: any, rec: any) => ({ ...project, ext: { ...(project.ext || {}), F34: { plan: rec.plan, input: rec.input, archive: rec.archive } } });

// ---------------------------------------------------------------- what an activity is
export function planOf(a: any, plan: any) {
  const p = (plan && plan[a.id]) || {};
  const sp = a.spider || {};
  const vol = Number.isFinite(+p.vol) && p.vol !== '' && p.vol != null ? +p.vol : (sp.volPlan > 0 ? +sp.volPlan : null);
  return { vol: vol && vol > 0 ? vol : null, unit: p.unit || sp.unit || '', productivity: p.productivity != null ? !!p.productivity : sp.dph === 'Productivity' };
}
export const kindOf = (a: any, plan: any) => (a.dur === 0 ? 'milestone' : planOf(a, plan).productivity ? 'productivity' : 'duration');
export const isWork = (a: any) => a.dur > 0 && a.kind !== 'LOE' && a.kind !== 'WBS';
export const pctNow = (a: any) => (a.p6 && a.p6.phys != null ? clamp(+a.p6.phys, 0, 100) : a.status === 'Complete' ? 100 : a.status === 'Active' && a.dur > 0 ? Math.round((1 - (a.remain ?? a.dur) / a.dur) * 100) : 0);

// ---------------------------------------------------------------- the period
// base = the open version: its data date is the period start; the period ends at the new data date (default +7 days)
export function periodOf({ startDate, startIso, endIso }: any) {
  const ddFrom = dayOf(startIso, startDate), ddTo = dayOf(endIso, startDate);
  return { start: startIso, end: endIso, ddFrom, ddTo, ok: ddFrom != null && ddTo != null && ddTo > ddFrom };
}
// Activities that belong in the table by themselves: planned to work inside the period, or started and not finished.
export function autoIds(project: any, cpm: any, period: any) {
  const out: any[] = [];
  if (!cpm || !cpm.ok) return out;
  for (const a of project.activities) {
    if (!isWork(a) || a.status === 'Complete') continue;
    const s = cpm.S[a.id], f = cpm.F[a.id];
    if (a.status === 'Active' || (s != null && f != null && s < period.ddTo && f > period.ddFrom)) out.push(a.id);
  }
  return out;
}
export const includedIds = (project: any, cpm: any, period: any, input: any) => { const set = new Set([...(input.ids || []), ...autoIds(project, cpm, period)]); return project.activities.filter((a: any) => set.has(a.id)).map((a: any) => a.id); };

// ---------------------------------------------------------------- context columns: what was there before the period
export function lastFact(archive: any[], id: any) { for (let i = archive.length - 1; i >= 0; i--) { const f = (archive[i].rows || []).find((r: any) => r.id === id); if (f) return f; } return null; }
export function rowBefore(a: any, plan: any, archive: any[]) {
  const f = lastFact(archive, a.id), p = planOf(a, plan), pct = pctNow(a);
  const sum = (k: string) => archive.reduce((t, per) => t + (((per.rows || []).find((r: any) => r.id === a.id) || {})[k] || 0), 0);
  return { pct, volBefore: f && f.volDone != null ? f.volDone : p.vol ? r2(p.vol * pct / 100) : null, spentH: sum('spentH'), matBefore: r2(sum('matCost')), costBefore: r2(sum('actualCost')) };
}
// average cost per resource-hour of an activity's assigned resources (units-weighted); resource.rate is per unit-day
export function rateHour(project: any, a: any) {
  const req = Object.entries<any>(a.req || {}).filter(([, n]) => n > 0); if (!req.length) return 0;
  const byId = new Map<any, any>((project.resources || []).map((r: any) => [r.id, r])), units = req.reduce((t, [, n]) => t + n, 0);
  const perDay = req.reduce((t, [k, n]) => t + n * ((byId.get(k) || {}).rate || 0), 0) / units;
  return perDay / hpdOf(project, a);
}

// ---------------------------------------------------------------- one row: entry -> result
const num = (v: any) => (v === '' || v == null || !Number.isFinite(+v) ? null : +v);
export const FLAG_TEXT: Record<string, string> = {
  durSpentH: 'Dur. h Spent is ignored: a Duration activity takes its progress from volume done and the actual finish.',
  workload: 'Workload Actual is ignored: a Duration activity takes its progress from volume done and the actual finish.',
  volRem: 'Volume Remaining is ignored: a Duration activity takes its progress from Volume Done.',
  durRemainH: 'Dur. h Remain is ignored: a Productivity activity takes its remaining duration from the volume remaining.',
  noVolume: 'No planned volume: type the physical % complete, or give an actual finish.',
  resHours: 'Res-hours Done is ignored: the activity takes the sum of its assignment and team rows.',
  matConsumed: 'Mat. cost Consumed is ignored: the activity takes the sum of its material rows.',
  matFixed: 'Mat. cost Fixed is ignored: the activity takes the sum of its material rows.',
};

// ---------------------------------------------------------------- assignment, team and material rows under an activity
// Assignment and team rows are the activity's rows of F11 (readAssignments: a resource, or a crew / skill pool of a Spider source = the team); a team
// is costed at its own cost per hour. Material rows are the materials F59 books on the activity (its own entries and those of its assignments, sets expanded).
// ASSUMED (the Spider help shows the rows, not the roll-up): the activity row is the sum of its sub rows, a total typed on the activity row is then ignored and flagged.
export function subRowsOf(project: any) {
  const asg = new Map<any, any[]>(), mat = new Map<any, any[]>();
  for (const [id, list] of readAssignments(project).byAct) asg.set(id, list.map((r: any) => ({ key: r.key, kind: r.kind, code: r.code, name: r.name, hours: r.hours, rate: r.hours > 0 ? r.cost / r.hours : 0 })));
  const m = normalizeMaterials(project.ext && project.ext.F59), byId = new Map<any, any>(m.materials.map((x: any) => [x.id, x]));
  for (const e of m.entries) {
    const id = e.kind === 'activity' ? e.obj : e.kind === 'assignment' ? String(e.obj).split('|')[0] : null;
    if (id == null) continue;
    const list = mat.get(id) || [];
    for (const mid of membersOf(m, e.mat)) { const x = byId.get(mid); if (x && !list.some(r => r.mat === mid)) list.push({ key: id + '|m|' + mid, mat: mid, code: x.code, name: x.name }); }
    mat.set(id, list);
  }
  return { asg, mat };
}
// -> { entry (the activity entry with the sums of its sub rows), assign, mats (what was entered, with cost), flags, errors }
export function rollSubs(a: any, entry: any, subs: any, rows: any) {
  const e: any = { ...(entry || {}) }, errors: any[] = [], flags: any[] = [];
  const read = (r: any, fields: string[]) => {
    const x = rows[r.key]; if (!x) return null;
    const out: Record<string, number> = {}; let any = false;
    for (const f of fields) {
      const v = x[f]; if (v === '' || v == null) continue;
      if (!Number.isFinite(+v)) errors.push({ field: r.key, text: r.name + ': ' + f + ' must be a number' });
      else if (+v < 0) errors.push({ field: r.key, text: r.name + ': ' + f + ' cannot be negative' });
      else { out[f] = +v; any = true; }
    }
    return any ? out : null;
  };
  const assign: any[] = [], mats: any[] = [];
  for (const r of subs.asg.get(a.id) || []) { const v = read(r, ['resHours', 'workload']); if (v) assign.push({ key: r.key, kind: r.kind, code: r.code, name: r.name, resHours: v.resHours || 0, workload: v.workload || 0, cost: r2((v.resHours || 0) * r.rate), hasWl: v.workload != null }); }
  for (const r of subs.mat.get(a.id) || []) { const v = read(r, ['matConsumed', 'matFixed']); if (v) mats.push({ key: r.key, code: r.code, name: r.name, consumed: v.matConsumed || 0, fixed: v.matFixed || 0, cost: r2((v.matConsumed || 0) + (v.matFixed || 0)) }); }
  const take = (field: string) => { if ((numOf as any)(e[field], null) != null) flags.push({ field, text: FLAG_TEXT[field] }); };
  if (assign.length) { take('resHours'); e.resHours = assign.reduce((t, x) => t + x.resHours, 0); if (assign.some(x => x.hasWl)) e.workload = assign.reduce((t, x) => t + x.workload, 0); }
  if (mats.length) { take('matConsumed'); take('matFixed'); e.matConsumed = mats.reduce((t, x) => t + x.consumed, 0); e.matFixed = mats.reduce((t, x) => t + x.fixed, 0); }
  return { entry: e, assign: assign.map(({ hasWl, ...x }) => x), mats, flags, errors };
}
// ctx: { project, plan, archive, mode, ddFrom, ddTo, startDate } ; returns null when the row carries no progress input
export function evaluateRow(a: any, entry: any, ctx: any) {
  const e = entry || {}, p = planOf(a, ctx.plan), kind = kindOf(a, ctx.plan), hpd = hpdOf(ctx.project, a), before = rowBefore(a, ctx.plan, ctx.archive);
  const flags: any[] = [], errors: any[] = [];
  const given = (k: string) => num(e[k]);
  const flag = (field: string) => flags.push({ field, text: FLAG_TEXT[field] });
  // volume
  let V: any = p.vol, volDone: any = null;
  const vd = given('volDone'), vr = given('volRem');
  if (vd != null) volDone = ctx.mode === 'period' ? (before.volBefore || 0) + vd : vd;
  else if (vr != null && V != null) volDone = V - vr;
  if (kind === 'productivity' && vd != null && vr != null) V = volDone + vr; // done + remaining re-estimates the total
  else if (kind === 'duration' && vr != null && vd != null) flag('volRem');
  if (kind === 'duration') { if (given('durSpentH') != null) flag('durSpentH'); if (given('workload') != null) flag('workload'); }
  if (kind === 'productivity' && given('durRemainH') != null) flag('durRemainH');
  if (volDone != null && volDone < 0) errors.push({ field: 'volDone', text: 'Volume cannot be negative' });
  if (V != null && volDone != null && volDone > V * 1.0001) errors.push({ field: 'volDone', text: 'Volume done is above the planned volume' });
  // dates
  const sIso = e.actStart || '', fIso = e.actFinish || '';
  const actStartDay = sIso ? dayOf(sIso, ctx.startDate) : null, actFinishDay = fIso ? dayOf(fIso, ctx.startDate) : null;
  if (sIso && actStartDay == null) errors.push({ field: 'actStart', text: 'Actual start must be a date' });
  if (fIso && actFinishDay == null) errors.push({ field: 'actFinish', text: 'Actual finish must be a date' });
  if (actStartDay != null && actStartDay >= ctx.ddTo) errors.push({ field: 'actStart', text: 'Actual start is after the period end' });
  if (actFinishDay != null && actFinishDay >= ctx.ddTo) errors.push({ field: 'actFinish', text: 'Actual finish is after the period end' });
  if (actStartDay != null && actFinishDay != null && actFinishDay < actStartDay) errors.push({ field: 'actFinish', text: 'Actual finish is before the actual start' });
  // physical % complete
  let pct: number | null = null;
  if (fIso && actFinishDay != null) pct = 100;
  else if (V != null && volDone != null) pct = clamp(volDone / V * 100, 0, 100);
  else if (given('pct') != null) pct = clamp(given('pct')!, 0, 100);
  else if (kind === 'duration' && given('durRemainH') != null && a.dur > 0) pct = clamp((1 - given('durRemainH')! / (a.dur * hpd)) * 100, 0, 100);
  if (V == null && (vd != null || vr != null)) flag('noVolume');
  const factInput = ['resHours', 'matConsumed', 'matFixed', 'qtyActual', 'workload', 'durSpentH'].some(k => given(k) != null);
  if (pct == null && !factInput) return null;
  const status = pct == null ? (a.status || 'NotStart') : pct >= 100 ? 'Complete' : pct <= 0 && actStartDay == null ? 'NotStart' : 'Active';
  // remaining duration, whole working days
  let remain: number | null = null;
  if (status === 'Complete') remain = 0;
  else if (status === 'Active') {
    // ASSUMED: a Productivity activity keeps its planned rate (planned volume / duration), so a re-estimated total does not change the days per unit
    if (kind === 'productivity' && V != null && volDone != null) remain = Math.max(1, Math.ceil(a.dur * (V - volDone) / (p.vol || V) - 1e-9));
    else if (kind !== 'productivity' && given('durRemainH') != null) remain = Math.max(0, Math.ceil(given('durRemainH')! / hpd - 1e-9));
    else if (pct != null) remain = Math.max(1, Math.round(a.dur * (1 - pct / 100)));
    else remain = a.remain ?? a.dur;
  }
  const actStart = status === 'NotStart' ? null : (actStartDay != null ? actStartDay : (a.actStart ?? ctx.ddFrom));
  const actFinish = status === 'Complete' ? (actFinishDay != null ? actFinishDay + 1 : ctx.ddTo) : null; // finish is an exclusive day index
  const matConsumed = given('matConsumed') || 0, matFixed = given('matFixed') || 0, resHours = given('resHours') || 0;
  const matCost = r2(matConsumed + matFixed), actualCost = r2(resHours * rateHour(ctx.project, a) + matCost);
  const pctOut = pct == null ? before.pct : r2(pct);
  const volOut = V != null ? (volDone != null ? r2(volDone) : (pct != null ? r2(V * pct / 100) : before.volBefore)) : null;
  return {
    id: a.id, name: a.name, kind, status, pct: pctOut, remain, remainH: remain == null ? null : r2(remain * hpd), actStart, actFinish, V, volDone: volOut,
    volPeriod: volOut != null && before.volBefore != null ? r2(volOut - before.volBefore) : null,
    spentH: given('durSpentH') || 0, resHours, workload: given('workload') || 0, qtyActual: given('qtyActual') || 0, matCost, matFixed, actualCost, flags, errors, changed: pct != null,
  };
}

// ---------------------------------------------------------------- apply to a project
// Returns { project (next), period (archive entry), results, errors, flags }. `ids` = the rows in the table. Nothing is changed when errors is not empty.
export function applyInput(project: any, rec: any, { startDate, startIso, endIso, ids, fromVer = null, toVer = null }: any) {
  const per = periodOf({ startDate, startIso, endIso });
  if (!per.ok) return { project, errors: [{ id: '', field: 'periodEnd', text: 'The period end must be after the period start' }], results: [], flags: [], period: null };
  const ctx = { project, plan: rec.plan, archive: rec.archive, mode: rec.input.volMode, ddFrom: per.ddFrom, ddTo: per.ddTo, startDate };
  const byId = new Map<any, any>(project.activities.map((a: any) => [a.id, a]));
  const results: any[] = [], errors: any[] = [], flags: any[] = [];
  const subs = Object.keys(rec.input.rows).some(k => k.includes('|')) ? subRowsOf(project) : null;
  for (const id of ids) {
    const a = byId.get(id); if (!a) continue;
    let entry = rec.input.rows[id], d: any = null;
    if (subs) { d = rollSubs(a, entry, subs, rec.input.rows); entry = d.entry; for (const e of d.errors) errors.push({ id, ...e }); }
    const r: any = evaluateRow(a, entry, ctx); if (!r) continue;
    if (d) {
      r.flags.push(...d.flags);
      if (d.assign.length) { r.assign = d.assign; r.actualCost = r2(d.assign.reduce((t: number, x: any) => t + x.cost, 0) + r.matCost); }
      if (d.mats.length) r.mats = d.mats;
    }
    results.push(r);
    for (const e of r.errors) errors.push({ id, ...e });
    for (const f of r.flags) flags.push({ id, ...f });
  }
  if (errors.length) return { project, errors, results, flags, period: per };
  const res = new Map(results.map(r => [r.id, r]));
  const activities = project.activities.map((a: any) => {
    const r = res.get(a.id); if (!r || !r.changed) return a;
    const next = { ...a, status: r.status, p6: { ...(a.p6 || {}), phys: r.pct } };
    if (r.status === 'NotStart') { delete next.actStart; delete next.actFinish; delete next.remain; }
    else if (r.status === 'Active') { next.actStart = r.actStart; next.remain = r.remain; delete next.actFinish; }
    else { next.actStart = r.actStart; next.actFinish = r.actFinish; next.remain = 0; }
    return next;
  });
  const facts = results.map(r => ({ id: r.id, name: r.name, kind: r.kind, volDone: r.volDone, volPeriod: r.volPeriod, pct: r.pct, status: r.status, remainH: r.remainH, spentH: r.spentH, resHours: r.resHours, workload: r.workload, qtyActual: r.qtyActual, matCost: r.matCost, matFixed: r.matFixed, actualCost: r.actualCost, flags: r.flags.map((f: any) => f.field), ...(r.assign ? { assign: r.assign } : {}), ...(r.mats ? { mats: r.mats } : {}) }));
  const period = { id: (rec.archive.length ? Math.max(...rec.archive.map((p: any) => p.id || 0)) : 0) + 1, start: startIso, finish: endIso, fromVer, toVer, rows: facts };
  const nextRec = { plan: rec.plan, input: { ...emptyInput(''), volMode: rec.input.volMode }, archive: [...rec.archive, period] };
  const next = withRecord({ ...project, activities, dataDate: per.ddTo }, nextRec);
  return { project: next, period, results, errors: [], flags };
}

// ---------------------------------------------------------------- the archive
// Cumulative facts per activity over the periods up to `upTo` (inclusive id), for the drill-down and the EVA actual cost
export function archiveTotals(archive: any[], upTo = Infinity) {
  const out = new Map<any, any>();
  for (const per of archive) {
    if ((per.id || 0) > upTo) break;
    for (const f of per.rows || []) {
      const t = out.get(f.id) || { id: f.id, name: f.name, volDone: 0, pct: 0, resHours: 0, spentH: 0, matCost: 0, matFixed: 0, actualCost: 0, periods: 0 };
      t.volDone = f.volDone != null ? f.volDone : t.volDone; t.pct = f.pct; t.periods++;
      for (const k of ['resHours', 'spentH', 'matCost', 'matFixed', 'actualCost']) t[k] = r2(t[k] + (f[k] || 0));
      out.set(f.id, t);
    }
  }
  return out;
}
// assignments of an activity's period facts: resource hours and cost split pro rata to the assigned units (the day grid keeps no per-assignment actuals)
export function assignmentSplit(project: any, a: any, fact: any) {
  if (fact.assign && fact.assign.length) return fact.assign.map((x: any) => ({ resource: x.code, name: x.name, hours: x.resHours, cost: x.cost }));
  const req = Object.entries<any>(a.req || {}).filter(([, n]) => n > 0); if (!req.length) return [];
  const units = req.reduce((t, [, n]) => t + n, 0), byId = new Map<any, any>((project.resources || []).map((r: any) => [r.id, r])), hpd = hpdOf(project, a);
  return req.map(([k, n]) => ({ resource: k, name: (byId.get(k) || {}).name || k, hours: r2((fact.resHours || 0) * n / units), cost: r2((fact.resHours || 0) * n / units * (((byId.get(k) || {}).rate || 0) / hpd)) }));
}
export { activityBac, dayOf, isoOf };
