// F36 Comparison: the current schedule against its baseline, another project, or the previous version. The difference engine is the forensic one
// (analysis/forensics/diff.ts diffRevisions, MIP 3.3): this module picks the two sides, labels each row Added / Deleted / Changed, builds the rows of
// the comparison Gantt, creates the activities that exist only in the compared project, stores the result per comparison kind and lists the finish
// of the CPM plan against the levelled / optimised one. Pure over { label, project, startDate } sides; the store calls are in the window.
//
//   KINDS                       'baseline' | 'project' | 'previous'
//   sideOf(label, project, startDate)
//   pickCompared(kind, ctx)     -> { cid, label, reason } the version to compare with (ctx: rows, active, baseline, otherCode, otherVer)
//   runCompare(cmp, cur, { settings, swap })   diff + status per row + summary
//   ganttRows(cmp, cur)         rows for the two-bar Gantt: current over compared, plus the activities only in the compared project
//   createMissing(curProject, cmpSide)   the compared project's activities (and resources) and reference books (calendars, cost components, materials, sets, centres, user fields) that the current one lacks, flagged, as a new project
//   resultRecord / withResult / dropResult   results kept on the project (ext.F36.results[kind]), deletable per kind
//   planFinishes(o)             CPM against levelled / optimised: finish dates and the difference in days
import { TABLE_CATS } from '../../analysis/forensics/diffTables.ts';
import { diffRevisions, defaultFieldSettings, matchActivities, CATS, CAT_LABEL, CHIPS, FIELDS } from '../../analysis/forensics/diff.ts';
import { prep, finishActivity, finishIso, startIso, dayIso, daysBetweenIso, wdDiff } from '../../analysis/forensics/rev.ts';
import { finishDayOf } from '../../util/finishDay.js';
import { normalizeModel, addComponent } from './costModel.js';
import { normalizeMaterials, addMaterial, sets, centres } from './materials.js';
import { extOf } from './userFields.js';
import { normalizeCentres, addCentre, updateCentre } from './costCentres.ts';

export const KINDS = ['baseline', 'project', 'previous'];
export { CATS, CAT_LABEL, CHIPS, FIELDS, defaultFieldSettings };
export const sideOf = (label?: any, project?: any, startDate?: any) => ({ label, project, startDate });

// ---------------------------------------------------------------- I-08 the category rail
// Every diff category with the rows it holds and the switch that decides whether it is compared at all. A switch is the 'compared' flag of every field of the category (the same
// flag the Comparison setup keeps per field), so it is saved with the project and undone like it. Categories with no field of their own (rollup, relationships, calendars, leads and lags,
// general) are always compared: switchable false. NEW marks the four object-table categories of W-42 (resource periods, overtime, costs, materials).
export const NEW_CATS = TABLE_CATS.map((c?: any) => c[0]);
const isOn = (settings?: any, key?: any) => !settings[key] || settings[key].compared !== false;
export function catRail(changes?: any, settings = defaultFieldSettings()) {
  return CATS.map(([k, label]: any) => {
    const keys = FIELDS.filter((f?: any) => f.cat === k).map((f?: any) => f.key), on = !keys.length || keys.some((x?: any) => isOn(settings, x));
    return { k, label, keys, switchable: keys.length > 0, on, isNew: NEW_CATS.includes(k), n: on ? changes.filter((r?: any) => r.cat === k).length : null };
  });
}
/** the field settings with a whole category compared (on) or not compared at all (off) */
export function setCat(settings?: any, cat?: any, on?: any) {
  const out = { ...settings };
  for (const f of FIELDS) if (f.cat === cat) out[f.key] = { ...(out[f.key] || { shown: true }), compared: !!on };
  return out;
}

// ---------------------------------------------------------------- which version is compared
// rows = project rows of the store ({ code, cutoffs }); active = { project, cutoff } of the open version or null; baseline = project.ext.F23.baseline ref
export function pickCompared(kind?: any, { rows = [], active = null, baseline = null, otherCode = '', otherVer = '' }: any = {}) {
  const find = (code?: any, ver?: any) => { const p = rows.find((x?: any) => x.code === code); const c = p && p.cutoffs.find((x?: any) => String(x.ver) === String(ver)); return c ? { p, c } : null; };
  if (kind === 'baseline') {
    if (!baseline) return { reason: 'no-baseline' };
    const hit = find(baseline.code || (active && active.project.code), baseline.version);
    if (!hit) return { reason: 'baseline-missing', label: (baseline.code || (active && active.project.code) || '') + ' v' + baseline.version + (baseline.tag != null ? ' · ' + baseline.tagName : '') }; // I-08: the error names what is gone
    const label = hit.p.code + ' ' + hit.c.label;
    return baseline.tag != null ? { cid: hit.c.id, tag: baseline.tag, label: label + ' · ' + baseline.tagName } : { cid: hit.c.id, label }; // WS-006: a tag of that schedule
  }
  if (kind === 'previous') {
    if (!active) return { reason: 'not-stored' };
    const older = active.project.cutoffs.filter((c?: any) => c.ver < active.cutoff.ver).sort((a?: any, b?: any) => b.ver - a.ver)[0];
    return older ? { cid: older.id, label: active.project.code + ' ' + older.label } : { reason: 'no-previous' };
  }
  const hit = otherCode && otherVer ? find(otherCode, otherVer) : null;
  return hit ? { cid: hit.c.id, label: hit.p.code + ' ' + hit.c.label } : { reason: 'pick-project' };
}

// ---------------------------------------------------------------- the comparison
export const statusOf = (r?: any) => (r.field === 'Added' ? 'added' : r.field === 'Deleted' ? 'deleted' : 'changed');
// cmp = the compared side, cur = the current schedule. The change list reads from the first to the second side; swap reverses the direction.
export function runCompare(cmp?: any, cur?: any, { settings = defaultFieldSettings(), swap = false }: any = {}) {
  const [A, B] = swap ? [cur, cmp] : [cmp, cur];
  const Ap = prep(A), Bp = prep(B);
  const d = diffRevisions(Ap, Bp, settings);
  const changes = d.changes.map((r?: any) => ({ ...r, status: statusOf(r) }));
  const fa = finishActivity(Ap), fb = finishActivity(Bp);
  const finA = fa ? finishIso(Ap, fa) : null, finB = fb ? finishIso(Bp, fb) : null;
  const statusCounts = { added: 0, deleted: 0, changed: 0 };
  for (const r of changes) (statusCounts as Record<string, any>)[r.status]++;
  return { ...d, changes, statusCounts, swap, from: A.label, to: B.label, finishFrom: finA, finishTo: finB, finishDeltaWd: finA && finB ? wdDiff(Bp, finA, finB) : null,
    finishDeltaDays: finA && finB ? daysBetweenIso(finA, finB) : null };
}

/** the DELTA of one difference row: a note that already is a signed amount ("+3 wd"), else the numeric difference of "5 d" -> "8 d" / "8" -> "10", else the days between two dates; '' when there is none */
export function deltaOf(r?: any) {
  if (r.note && /^[+\-−]\d/.test(String(r.note).trim())) return String(r.note).trim();
  const num = (v?: any) => { const m = /^\s*(-?\d+(?:\.\d+)?)\s*([a-zA-Z%]*)\s*$/.exec(String(v == null ? '' : v)); return m ? { n: +m[1], u: m[2] } : null; };
  const a = num(r.a), b = num(r.b);
  if (a && b && a.u === b.u) { const d = Math.round((b.n - a.n) * 1e6) / 1e6; return d === 0 ? '' : (d > 0 ? '+' : '−') + Math.abs(d) + (b.u ? ' ' + b.u : ''); }
  const dt = (v?: any) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})(?:\s|$)/.exec(String(v == null ? '' : v)); return m ? Date.UTC(+m[3], +m[2] - 1, +m[1]) : null; };
  const x = dt(r.a), y = dt(r.b);
  if (x != null && y != null) { const d = Math.round((y - x) / 86400000); return d === 0 ? '' : (d > 0 ? '+' : '−') + Math.abs(d) + ' d'; }
  return '';
}

// ---------------------------------------------------------------- the comparison Gantt
// One row per activity of the current schedule that the compared one also holds (matched by code, or by name and WBS for renumbered ones),
// then the activities only in the compared project. Dates are ISO days; `shift` = finish difference in calendar days (current - compared).
export function ganttRows(cmp?: any, cur?: any) {
  const C = prep(cmp), U = prep(cur), m = matchActivities(C, U), rows: any[] = [];
  const span = (r?: any, id?: any) => { const s = startIso(r, id), f = finishIso(r, id); return s && f ? { s, f } : null; };
  for (const [x, y] of m.pairs) {
    const a = U.byId.get(y); if (!a) continue;
    const c = span(C, x), u = span(U, y);
    rows.push({ id: y, name: a.name, cur: u, cmp: c, only: null, shift: u && c ? daysBetweenIso(c.f, u.f) : null, renumbered: x !== y ? x : null });
  }
  for (const id of m.added) { const a = U.byId.get(id); rows.push({ id, name: a.name, cur: span(U, id), cmp: null, only: 'cur', shift: null }); }
  for (const id of m.deleted) { const a = C.byId.get(id); rows.push({ id, name: a.name, cur: null, cmp: span(C, id), only: 'cmp', shift: null }); }
  const order = new Map<any, number>(U.project.activities.map((a?: any, i?: any) => [a.id, i]));
  rows.sort((p?: any, q?: any) => (order.has(p.id) ? (order.get(p.id) as number) : 1e6) - (order.has(q.id) ? (order.get(q.id) as number) : 1e6));
  return rows;
}

// ---------------------------------------------------------------- create the missing activities and reference books (one commit = one undo step)
// Activities of the compared project that the current one lacks (not renumbered ones) are added, flagged `fromCompare`, not started; links to
// activities the current project does not have are dropped; resources they use that the current project lacks are added too.
// W-43: the reference books the project holds are filled the same way (see createMissingBooks); nothing existing is overwritten.
export const NO_BOOKS = (): Record<string, string[]> => ({ calendars: [], components: [], materials: [], sets: [], centres: [], costcentres: [], fields: [] });

/** Calendars (day grid, by key), cost components (F32, by code), materials with their sets and material centres (F59, by code) and user fields (F49, by code) the
 *  compared project holds and the current one lacks. Matched case-insensitively; the current project's own row wins; new rows get free ids, the flag, and set /
 *  centre members follow the materials by code. F58 cost centres (by code) take their members along: components and materials by code, resources by id; derived centres by code. ASSUMED: Spider matches reference-book rows by code; the per-user F48 norm books are not project data / not copied. */
export function createMissingBooks(cur?: any, cmp?: any, flag?: any, skip = new Set<any>()) { // skip = row keys 'book:code' the person unticked (I-08), left out
  const books = NO_BOOKS(), lc = (v?: any) => String(v == null ? '' : v).toLowerCase(), ce = cmp.ext || {}, ext = { ...(cur.ext || {}) };
  let calendars = cur.calendars || {};
  for (const [k, c] of (Object.entries(cmp.calendars || {}) as [string, any][])) if (!(k in calendars) && !skip.has('calendars:' + k)) { calendars = { ...calendars, [k]: c }; books.calendars.push(k); }
  if (ce.F32) {
    let m = normalizeModel(ext.F32, cur);
    for (const c of normalizeModel(ce.F32, cmp).components) {
      if (m.components.some((x?: any) => lc(x.code) === lc(c.code)) || skip.has('components:' + c.code)) continue;
      const r = addComponent(m, { ...c, fromCompare: flag }); if (r.ok) { m = r.model; books.components.push(c.code); }
    }
    if (books.components.length) ext.F32 = m;
  }
  if (ce.F59) {
    let m = normalizeMaterials(ext.F59), cm = normalizeMaterials(ce.F59), n0 = 0;
    const idOf = new Map<any, any>(); // compared material id -> current material id
    for (const x of cm.materials) {
      const hit = m.materials.find((y?: any) => lc(y.code) === lc(x.code));
      if (hit) { idOf.set(x.id, hit.id); continue; }
      if (skip.has('materials:' + x.code)) continue;
      const r = addMaterial(m, { ...x, id: undefined, fromCompare: flag }); if (r.ok) { m = r.model; idOf.set(x.id, r.id); books.materials.push(x.code); }
    }
    for (const [key, g] of [['sets', sets], ['centres', centres]]) for (const x of cm[(key as any)]) {
      if (m[(key as any)].some((y?: any) => lc(y.code) === lc(x.code)) || skip.has(key + ':' + x.code)) continue;
      const taken = new Set(key === 'centres' ? m.centres.flatMap((y?: any) => y.members || []) : []); // a material is in at most one centre
      const members = (x.members || []).map((id?: any) => idOf.get(id)).filter((id?: any) => id && !taken.has(id));
      const r = (g as any).add(m, { ...x, id: undefined, members, fromCompare: flag }); if (r.ok) { m = r.model; (books as Record<string, any>)[(key as any)].push(x.code); }
    }
    if (books.materials.length || books.sets.length || books.centres.length) ext.F59 = m;
  }
  if (ce.F58 && (ce.F58.centres || []).length) {
    const cc = normalizeCentres(ce.F58), cur58 = normalizeCentres(ext.F58), made = new Map<any, any>(); // compared centre id -> current centre id
    const comps = ce.F32 ? normalizeModel(ce.F32, cmp).components : [], curComps = ext.F32 ? normalizeModel(ext.F32, cur).components : [];
    const mats = ce.F59 ? normalizeMaterials(ce.F59).materials : [], curMats = ext.F59 ? normalizeMaterials(ext.F59).materials : [], resIds = new Set((cur.resources || []).map((r?: any) => r.id));
    const byCode = (list?: any, code?: any) => list.find((y?: any) => lc(y.code) === lc(code));
    const mapMember = (m?: any) => {
      if (m.type === 'resource') return resIds.has(m.id) ? m : null;
      const hit = byCode(m.type === 'material' ? curMats : curComps, ((m.type === 'material' ? mats : comps).find((y?: any) => y.id === m.id) || {}).code);
      return hit ? { type: m.type, id: hit.id } : null;
    };
    let m = cur58;
    for (const x of cc.centres) {
      const hit = byCode(m.centres, x.code);
      if (hit) { made.set(x.id, hit.id); continue; }
      if (skip.has('costcentres:' + x.code)) continue;
      const taken = new Set(m.centres.flatMap((y?: any) => (y.members || []).map((z?: any) => z.type + ':' + z.id)));
      const members = x.derived ? [] : (x.members || []).map(mapMember).filter((z?: any) => z && !taken.has(z.type + ':' + z.id));
      const r = addCentre(m, { ...x, id: undefined, members, derived: null, fromCompare: flag }); if (r.ok) { m = r.model; made.set(x.id, r.id); books.costcentres.push(x.code); }
    }
    for (const x of cc.centres) if (x.derived && books.costcentres.some((c?: any) => lc(c) === lc(x.code))) { // derived parts point at current centres; a cycle or a missing part leaves it plain
      const parts = x.derived.filter((p?: any) => made.has(p.centre)).map((p?: any) => ({ ...p, centre: made.get(p.centre) })), r = parts.length ? updateCentre(m, made.get(x.id), { derived: parts }) : null;
      if (r && r.ok) m = r.model;
    }
    if (books.costcentres.length) ext.F58 = m;
  }
  if (ce.F49 && Array.isArray(ce.F49.fields)) {
    const f49 = extOf(cur), add = ce.F49.fields.filter((f?: any) => f && f.code && !f49.fields.some((x?: any) => lc(x.code) === lc(f.code)) && !skip.has('fields:' + f.code));
    if (add.length) { ext.F49 = { ...(ext.F49 || {}), ...f49, fields: [...f49.fields, ...add.map((f?: any) => ({ ...f, fromCompare: flag }))] }; books.fields.push(...add.map((f?: any) => f.code)); }
  }
  const any = (Object.values(books) as any[]).some((l?: any) => l.length);
  return { project: any ? { ...cur, calendars, ext } : cur, books };
}

/** I-08: one row per reference-book row the compared project holds and the current one lacks, for the per-row choice: { key: 'book:code', book, code, name, also }. 'also' = the sets / centres that travel with a material. */
export function bookRows(cur?: any, cmp?: any) {
  const { books } = createMissingBooks(cur, cmp, {}), ce = cmp.ext || {}, lc = (v?: any) => String(v == null ? '' : v).toLowerCase(), out: any[] = [];
  const row = (book?: any, code?: any, name?: any, also = '') => out.push({ key: book + ':' + code, book, code, name: name || code, also });
  for (const k of books.calendars) row('calendars', k, (cmp.calendars[k] || {}).name);
  if (books.components.length) { const m = normalizeModel(ce.F32, cmp); for (const code of books.components) row('components', code, (m.components.find((c?: any) => lc(c.code) === lc(code)) || {}).name); }
  if (books.materials.length || books.sets.length || books.centres.length) {
    const cm = normalizeMaterials(ce.F59), pick = (list?: any, codes?: any) => list.filter((g?: any) => codes.some((c?: any) => lc(c) === lc(g.code)));
    for (const code of books.materials) {
      const x = cm.materials.find((y?: any) => lc(y.code) === lc(code)) || {}, also = [...pick(cm.sets, books.sets).filter((g?: any) => (g.members || []).includes(x.id)).map((g?: any) => 'set ' + g.code), ...pick(cm.centres, books.centres).filter((g?: any) => (g.members || []).includes(x.id)).map((g?: any) => 'centre ' + g.code)];
      row('materials', code, x.name, also.join(', '));
    }
    for (const code of books.sets) row('sets', code, (cm.sets.find((y?: any) => lc(y.code) === lc(code)) || {}).name);
    for (const code of books.centres) row('centres', code, (cm.centres.find((y?: any) => lc(y.code) === lc(code)) || {}).name);
  }
  for (const code of books.costcentres) row('costcentres', code, (normalizeCentres(ce.F58).centres.find((y?: any) => lc(y.code) === lc(code)) || {}).name);
  for (const code of books.fields) row('fields', code, ((ce.F49.fields || []).find((f?: any) => lc(f.code) === lc(code)) || {}).name);
  return out;
}

export function createMissing(curProject?: any, cmpSide?: any, { skip = new Set<any>() }: any = {}) {
  const C = prep(cmpSide), U = prep({ label: 'current', project: curProject, startDate: cmpSide.startDate });
  const flag = { label: cmpSide.label };
  const { project: cur, books } = createMissingBooks(curProject, cmpSide.project, flag, skip);
  const m = matchActivities(C, U), missing = m.deleted;
  if (!missing.length) return { project: cur, created: [], resources: [], books };
  const has = new Set([...cur.activities.map((a?: any) => a.id), ...missing]);
  const resIds = new Set((cur.resources || []).map((r?: any) => r.id)), addRes: any[] = [];
  const cals = cur.calendars || {};
  const made = missing.map((id?: any) => {
    const a = C.byId.get(id);
    const req: Record<string, any> = {};
    for (const [k, n] of (Object.entries(a.req || {}) as [string, any][])) {
      req[k] = n;
      if (!resIds.has(k)) { const r = (C.project.resources || []).find((x?: any) => x.id === k); if (r) { addRes.push({ ...r, fromCompare: flag }); resIds.add(k); } }
    }
    const { status, actStart, actFinish, remain, p6, ...rest } = a;
    return { ...rest, req, preds: (a.preds || []).filter((p?: any) => has.has(p.id)).map((p?: any) => ({ ...p })), cal: cals[a.cal] ? a.cal : cur.defaultCal, fromCompare: flag };
  });
  return { project: { ...cur, resources: [...(cur.resources || []), ...addRes], activities: [...cur.activities, ...made] }, created: missing, resources: addRes.map((r?: any) => r.id), books };
}

// ---------------------------------------------------------------- results kept on the project, one per kind
export const emptyResults = () => ({ results: {}, fields: null, swap: false });
export const readResults = (project?: any) => { const r = (project && project.ext && project.ext.F36) || {}; return { ...emptyResults(), ...r, results: { ...(r.results || {}) } }; };
export function resultRecord(kind?: any, d?: any, extra: any = {}) {
  return { kind, at: extra.at || Date.now(), from: d.from, to: d.to, total: d.total, chips: d.chips, statusCounts: d.statusCounts, finishFrom: d.finishFrom, finishTo: d.finishTo, finishDeltaWd: d.finishDeltaWd, matched: d.matched,
    rows: d.changes.slice(0, 400).map((r?: any) => ({ cat: r.cat, id: r.id, item: r.item, field: r.field, a: r.a, b: r.b, note: r.note, status: r.status, flag: r.flag })), truncated: d.changes.length > 400 };
}
export const withResult = (rec?: any, kind?: any, result?: any) => ({ ...rec, results: { ...rec.results, [kind]: result } });
export const dropResult = (rec?: any, kind?: any) => { const results = { ...rec.results }; delete results[kind]; return { ...rec, results }; };

// ---------------------------------------------------------------- CPM plan against the levelled / optimised plan
// cpm / lev = results with makespan (calendar days) and makespanWd; both finish dates come from day 0 = startDate. The finish is the last working day,
// through engine finishDayOf: the same day the KPI strip, the Gantt and the agent print (UX-04).
export function planFinishes({ cpm, lev, startDate, wd = false, label = 'Levelled' }: any) {
  if (!cpm || !startDate) return null;
  const day = (r?: any) => dayIso({ startDate }, finishDayOf(r.makespan));
  const rows = [{ key: 'cpm', label: 'CPM', finish: day(cpm), days: cpm.makespan, wd: cpm.makespanWd }];
  if (lev && lev.ok !== false && lev.makespan != null) rows.push({ key: 'lev', label, finish: day(lev), days: lev.makespan, wd: lev.makespanWd });
  for (const r of rows) { (r as any).deltaDays = r.days - cpm.makespan; (r as any).deltaWd = r.wd != null && cpm.makespanWd != null ? r.wd - cpm.makespanWd : null; }
  return { rows, unit: wd ? 'wd' : 'd' };
}
