// RS-FLD.3: the attribute fields of Spider's "Other" / "Primary" groups (help idh_operganttcolumns). Pure.
//   fields(project, ctx, F, h) -> catalog fields (tableEngine.js catalog('activities')); h = { cpm, done, rem, hpdOf, YN } of the catalog.
// A stored attribute reads the Spider file the project came from (the reduced source, else the carry ext.F13j that keeps every other column)
// or its SchedMate / P6 equivalent; a derived one is computed. Evidence: the owner's 47 Spider exports (scripts/test-fld-attrs.mjs).
// Left out on purpose: Level and SumVol (phase fields: no activity row of any export has them), f_MessagesNew (SchedMate's chat keeps no
// read marks), f_Model and f_Materials (filled by an IFC import, which SchedMate has not); a Spider file that has them still shows them (fieldSource 'file').
// RS-FLD.6 (Rust port): attrsInput gathers what the rules read (file cells, the schedule, the results of the helpers below), attrsRows applies
// the rules. attrsRows is the reference: engine-rs solvarium-fields attrs.rs is the same rules, engineApi.fieldsAttrs runs one or the other
// once per project and schedule, every cell reads that batch.
import * as E from '../../../engine/engine.js';
import { engineApi } from '../../../engine/engineApi.js';
import { spiderAnalysis } from '../../../analysis/parity/api.ts';
import { findOutOfSequence } from '../../../analysis/quality/integrity.ts';
import { isoOfDay } from '../../../util/dates.ts';
import { readCentres } from '../resMaster.js';
import { num } from '../resModel.js';
import { stagePiecesDays } from '../interruptions.js';
import { fieldValue as lobValue, setupOf } from '../lob.js';
import { dphOf } from '../activityProps.ts';

// the Spider cells of every activity: the source row over the carried columns (the carry keys a row 'Code#n')
const rowCache = new WeakMap();
function srcRows(project?: any) {
  let m = rowCache.get(project); if (m) return m;
  m = new Map<any, any>();
  const ex = ((((project.ext || {}).F13j || {}).extras || {}).activities) || {};
  for (const [k, v] of (Object.entries(ex) as [string, any][])) if (/#0$/.test(k)) m.set(k.slice(0, -2), { ...v });
  for (const r of (project.spiderSource && project.spiderSource.activities) || []) m.set(String(r.Code), { ...(m.get(String(r.Code)) || {}), ...r });
  rowCache.set(project, m); return m;
}
const memo = new WeakMap(); // per project: what a whole-project pass computes once
const once = (project?: any, key?: any, fn?: any) => { let o = memo.get(project); if (!o) memo.set(project, o = {}); return key in o ? o[key] : (o[key] = fn()); };
// the Spider codes a cell is read from
const CELLS = ['Type', 'f_UniId', 'ObjCode', 'f_CodeIdent', 'Folder', 'f_FontColor', 'f_RowColor', 'f_Error', 'f_SpecType', 'f_AutoMileStone', 'f_TakeInSched', 'f_UseFormula',
  'f_Aggregated', 'f_UsePercProdAssign', 'f_PercProdAssign', 'f_InterruptCode', 'f_InterruptNotLongDur', 'f_SplitDatesText', 'LocStart', 'LocFin', 'f_PortBoundBeg', 'f_PortBoundEnd',
  'f_BrokenLink2', 'f_NotedStart', 'f_CompStatus', 'f_CompStatusCompared', 'CalcDif'];
/** the field keys in the order of a row of attrsRows */
export const ATTR_KEYS = ['spType', 'uniId', 'objCode', 'codeIdent', 'folder', 'fontColor', 'rowColor', 'error', 'specType', 'autoMs', 'takeInSched', 'useFormula', 'aggregated',
  'usePercProd', 'percProd', 'intrCode', 'intrDur', 'splitDates', 'locStart', 'locFin', 'portBeg', 'portEnd', 'brokenLink', 'brokenLink2', 'notedStart', 'compStatus', 'compStatus2',
  'calcDif', 'finSuperAlap', 'resCentQuan', 'resCentHour'];

/** what the rules of attrsRows read, JSON only (undefined values drop out, which the rules read as JavaScript's undefined); acts = the activities to compute */
export function attrsInput(project?: any, ctx?: any, h?: any, acts = project.activities || []) {
  const { cpm, done, rem, hpdOf } = h, ext = project.ext || {}, rows = srcRows(project), src = project.spiderSource;
  const members = once(project, 'centre', () => { const cs = readCentres(project); return cs.length ? [...new Set(cs.flatMap((c?: any) => c.members))] : null; });
  const lob = ext.F72 ? setupOf(ext) : null, loc = (a?: any, k?: any) => { const v = lobValue(project, a, (lob as Record<string, any>)[k], ext); return v == null ? '' : String(v); };
  const started = (a?: any) => !!((a.preds || []).length && (a.actStart != null || (a.status || 'NotStart') !== 'NotStart'));
  const bl = once(project, 'bl', () => (project.activities || []).some((a?: any) => a.blStart != null || a.blFinish != null)), cmp = ctx.compared && ctx.compared.S ? ctx.compared : null;
  // Spider minute calendars (timeCpm.js WorkCalendar) and day-grid calendars (engine.js) by key, sent once
  const cals: Record<string, any> = {}, dcals: Record<string, any> = {}, wcal = (an?: any, k?: any) => { const c = an.net.cals[k]; if (c && !(k in cals)) cals[k] = { starts: c.starts, ends: c.ends, cum: c.cum, unit: c.unit }; return c ? k : undefined; };
  let lagMap: any = null; // activity code -> its FS successors with a positive lag: [late start of the successor, lag, lag calendar key]
  const lagsOf = (an?: any, code?: any) => {
    if (!lagMap) { lagMap = new Map<any, any>(); const { tasks, cals: wc } = an.net, o = an.net.options || {};
      for (const l of an.net.links) if (l.type === 'FS' && l.lag > 0) { const k = tasks[l.from].code, ck = l.cal && wc[l.cal] ? l.cal : wc[o.projCal] ? o.projCal : tasks[l.from].cal;
        (lagMap.get(k) || lagMap.set(k, []).get(k)).push([an.res.LS[l.to], l.lag, wcal(an, ck)]); } }
    return lagMap.get(code); };
  const out = acts.map((a?: any) => {
    const r = rows.get(String(a.id)), cells: Record<string, any> = {};
    if (r) for (const c of CELLS) if (r[c] != null && String(r[c]) !== '') cells[c] = String(r[c]);
    const s = cpm.S ? cpm.S[a.id] : null, pc = s == null ? null : stagePiecesDays(project, a, s, E);
    const x = { id: a.id, cells, p6: a.p6 && a.p6.taskId != null ? String(a.p6.taskId) : undefined, refs: (a.refs || []).map((q?: any) => [q.kind, q.target]), sw: a.sw ? a.sw.mode : undefined,
      chunk: a.intr ? a.intr.minChunk : undefined, stages: pc ? pc.map((p?: any) => [p.s, p.f]) : undefined, loc: lob ? [loc(a, 'xStart'), loc(a, 'xFinish')] : undefined,
      started: started(a), S: cpm.S ? cpm.S[a.id] : undefined, F: cpm.F ? cpm.F[a.id] : null, dur: a.dur };
    if (bl) { (x as any).bS = a.blStart; (x as any).bF = a.blFinish; }
    if (cmp) { (x as any).cS = cmp.S[a.id]; (x as any).cF = cmp.F[a.id]; }
    if (members) { (x as any).req = a.req; (x as any).load = a.load; (x as any).work = done(a) + rem(a); (x as any).hpd = hpdOf(project, a); }
    const sp = ctx.sp && dphOf(a) !== 'Milestone' ? ctx.sp(a.id) : null; // Spider writes no Finish [Latest] for a milestone (17 of 17 in the exports)
    if (sp) {
      (x as any).sp = { EF: sp.EF, super: sp.super, superD: sp.superD };
      if (sp.EF != null && sp.super != null && src) { const an = spiderAnalysis(project); if (an && an.net) { (x as any).sp.cal = wcal(an, sp.plainCal); if (sp.super === 0) (x as any).sp.lags = lagsOf(an, a.id); } }
      else { const k = a.cal || project.defaultCal, c = (project.calendars || {})[k]; if (c) { (x as any).cal = k; if (!(k in dcals)) dcals[k] = { workList: Array.from(c.workList), first: Array.from(c.firstIdxAtOrAfter), horizon: c.horizon }; } }
    }
    return x;
  });
  const anyStarted = !src && out.some((x?: any) => x.started);
  return {
    day0: ctx.day0 || 0, spider: !!src, baseline: bl, compared: !!cmp, hasS: !!cpm.S, members,
    broken: src && Array.isArray(src.links) ? src.links.map((l?: any) => [String(l.SuccCode), l.f_BrokenLink]) : undefined,
    outOfSeq: !src || !Array.isArray(src.links) ? (src || anyStarted ? once(project, 'oos', () => findOutOfSequence(project).map((q?: any) => q.to)) : []) : undefined, // a not-started day grid skips the pass (100,000 rows: one frame)
    viol: (cpm.violations || []).map((v?: any) => [v.id, v.msg, v.type]), pay: ((ext.F73 && ext.F73.generated) || []).map((q?: any) => [q.id, q.kind]),
    notices: (((ext.F74 || {}).org || {}).notices || []).map((n?: any) => [n.activity, n.status]), cals, dcals, acts: out,
  };
}

const minute = (ms?: any) => new Date(ms).toISOString().slice(0, 16).replace('T', ' '); // Spider's wall-clock moments are UTC ms
const bisectRight = (xs?: any, x?: any) => { let lo = 0, hi = xs.length; while (lo < hi) { const m = (lo + hi) >> 1; if (xs[m] <= x) lo = m + 1; else hi = m; } return lo; };
const bisectLeft = (xs?: any, x?: any) => { let lo = 0, hi = xs.length; while (lo < hi) { const m = (lo + hi) >> 1; if (xs[m] < x) lo = m + 1; else hi = m; } return lo; };
// timeCpm.js WorkCalendar over its arrays: add(t, n, asStart) and the two snaps
function workCal({ starts, ends, cum, unit }: any) {
  const idx = (t?: any) => { const i = bisectRight(starts, t) - 1; if (i < 0) return 0; if (t >= ends[i]) return cum[i] + Math.floor((ends[i] - starts[i]) / unit); return cum[i] + Math.floor((t - starts[i]) / unit); };
  const startAt = (m?: any) => { let i = bisectRight(cum, m) - 1; if (i < 0) return starts[0]; const span = Math.floor((ends[i] - starts[i]) / unit);
    if (m - cum[i] >= span) { i++; return i < starts.length ? starts[i] : ends[i - 1] + (m - cum[i - 1] - span) * unit; } return starts[i] + (m - cum[i]) * unit; };
  const finishAt = (m?: any) => { if (m <= 0) return starts[0]; const i = bisectLeft(cum, m) - 1; return starts[i] + (m - cum[i]) * unit; };
  return { add: (t?: any, n?: any) => finishAt(idx(t) + n), snapStart: (t?: any) => startAt(idx(t)), snapFinish: (t?: any) => finishAt(idx(t)) };
}

/** the field values of every activity of attrsInput(...): one row per activity, values in ATTR_KEYS order */
export function attrsRows(inp?: any) {
  const iso = (d?: any) => (d == null ? '' : isoOfDay(inp.day0, d));
  const join = (xs?: any) => xs.join('; ');
  const brokenIn = new Set(inp.broken ? inp.broken.filter(([, b]: any) => String(b) === 'Yes').map(([c]: any) => c) : inp.outOfSeq);
  const pay = new Map(inp.pay.map(([id, k]: any) => [id, k === 'advance' ? 'Advance' : 'Payment'])), noted = new Set(inp.notices.filter(([, s]: any) => s === 'sent').map(([id]: any) => id));
  const cals = new Map<any, any>(), wc = (k?: any) => { if (!cals.has(k)) cals.set(k, workCal(inp.cals[k])); return cals.get(k); };
  return inp.acts.map((a?: any) => {
    const cell = (code?: any) => a.cells[code] || '', yn = (b?: any) => (b ? 'Yes' : 'No');
    // ASSUMED: a flag the file does not write takes the value every export writes on every activity row (1179 of 1179)
    const flag = (code?: any, def?: any, model: any = null) => model || cell(code) || def;
    // Comparison status: the activity against the baseline (P6 baseline dates) or the compared schedule (ctx.compared). Spider keeps the status of
    // its last comparison on the row (activities added since are blank); without a baseline here the file's status shows.
    // ASSUMED wording beyond the two the exports show ('Differs in baseline', 'Absent in compared'): 'Absent in baseline', 'Differs in compared'; same = blank.
    const status = (has?: any, s?: any, f?: any, kind?: any, code?: any) => {
      if (!has) return cell(code);
      if (s == null && f == null) return 'Absent in ' + kind;
      return inp.hasS && (a.S !== s || a.F !== f) ? 'Differs in ' + kind : '';
    };
    // Finish [Latest]: the early finish moved by the super reserve in the activity's own calendar (Spider minute CPM; day grid: whole working days)
    const superFin = () => {
      const r = a.sp; if (!r) return '';
      if (r.EF != null && r.super != null && inp.spider) { if (r.cal == null) return ''; const c = wc(r.cal);
        // no super float and a lagged FS successor sets the finish: Spider writes LS(succ) - lag as the next working start (X1: 11/17 08:00, not 11/16 17:00). ASSUMED from that one export case
        if (r.super === 0) for (const [ls, lag, lc] of r.lags || []) { const m = wc(lc).add(ls, -lag); if (c.snapFinish(m) === r.EF) return minute(c.snapStart(m)); }
        return minute(c.add(r.EF, r.super)); }
      const f = a.F, cal = a.cal != null ? inp.dcals[a.cal] : null;
      if (f == null || r.superD == null || !cal) return '';
      const g = E.addWork({ workList: cal.workList, firstIdxAtOrAfter: cal.first, horizon: cal.horizon }, f, Math.round(r.superD));
      return iso(a.dur > 0 ? g - 1 : g);
    };
    // Resource centre [Quantity] / [Workload] of the standard row: ASSUMED one centre made of the members of every centre (a per-centre column is rcq.<id>).
    // Quantity = resMaster.js centreQuantity without windows: the sum of number x load / 100 over the members assigned
    const m = inp.members, req = a.req || {}, load = a.load || {};
    const quantity = () => m.map((r?: any) => num(req[r]) * (load[r] ?? 100) / 100).filter((v?: any) => v > 0).reduce((s?: any, v?: any) => s + v, 0);
    const workload = () => a.work * a.hpd * m.reduce((s?: any, r?: any) => s + (+req[r] || 0) * (load[r] ?? 100) / 100, 0);
    return [
      cell('Type'), cell('f_UniId') || a.p6 || '', cell('ObjCode'), cell('f_CodeIdent'),
      join(a.refs.filter(([k]: any) => k === 'document').map(([, t]: any) => t)) || cell('Folder'), cell('f_FontColor'), cell('f_RowColor'),
      join(inp.viol.filter(([id]: any) => id === a.id).map(([, msg, type]: any) => msg || type)) || cell('f_Error'), pay.get(a.id) || cell('f_SpecType'),
      flag('f_AutoMileStone', 'No'), flag('f_TakeInSched', 'Yes'), flag('f_UseFormula', 'Yes', a.sw ? (a.sw === 'formula' ? 'Yes' : 'No') : null),
      flag('f_Aggregated', 'No'), flag('f_UsePercProdAssign', 'No'), cell('f_PercProdAssign'), cell('f_InterruptCode'),
      cell('f_InterruptNotLongDur') || (a.chunk > 0 ? String(a.chunk) : ''),
      (a.stages ? a.stages.map(([s, f]: any) => iso(s) + ' - ' + iso(f - 1)).join('; ') : '') || cell('f_SplitDatesText'),
      (a.loc ? a.loc[0] : '') || cell('LocStart'), (a.loc ? a.loc[1] : '') || cell('LocFin'), cell('f_PortBoundBeg'), cell('f_PortBoundEnd'),
      // f_BrokenLink: Yes when a preceding link of the file is broken (15 of 15 Yes rows of the exports, no other); a day-grid project: the
      // out-of-sequence progress of integrity.js (ASSUMED: Spider also checks volume lags, which the day grid has not)
      !inp.spider && !a.started ? 'No' : yn(brokenIn.has(String(a.id))),
      flag('f_BrokenLink2', 'No'), flag('f_NotedStart', 'No', noted.has(a.id) ? 'Yes' : null),
      status(inp.baseline, a.bS, a.bF, 'baseline', 'f_CompStatus'), status(inp.compared, a.cS, a.cF, 'compared', 'f_CompStatusCompared'),
      flag('CalcDif', 'No'), superFin(), m ? quantity() : null, m ? workload() : null,
    ];
  });
}

// rows in blocks of activities, each block one engineApi call: a 100,000-activity window formats in one frame (test-ws-c01), the rest when scrolled to
const BLOCK = 64, batch = new WeakMap(); // per project: activity -> its row on the schedule on screen
function rowOf(project?: any, ctx?: any, h?: any, a?: any) {
  let hit = batch.get(project);
  if (!hit || hit.cpm !== ctx.cpm || hit.compared !== ctx.compared || hit.sp !== ctx.sp || hit.day0 !== ctx.day0) batch.set(project, hit = { cpm: ctx.cpm, compared: ctx.compared, sp: ctx.sp, day0: ctx.day0, rows: new WeakMap() });
  let r = hit.rows.get(a); if (r) return r;
  const acts = project.activities || [], i = acts.indexOf(a);
  if (i < 0) return attrsRows(attrsInput(project, ctx, h, [a]))[0]; // an activity outside the project: on its own
  const from = i - (i % BLOCK), block = acts.slice(from, from + BLOCK), rows = engineApi.fieldsAttrs(attrsInput(project, ctx, h, block), attrsRows);
  block.forEach((x?: any, k?: any) => hit.rows.set(x, rows[k]));
  return rows[i - from];
}

export function fields(project?: any, ctx?: any, F?: any, h?: any) {
  const at = ATTR_KEYS.reduce((o?: any, k?: any, i?: any) => ((o[k] = i), o), {});
  const val = (a?: any, k?: any) => rowOf(project, ctx, h, a)[at[k]];
  const txt = (key?: any, name?: any, code?: any, group = 'other', w = 90) => F(key, name, code, group, 'text', { w, get: (a?: any) => val(a, key) });
  const flag = (key?: any, name?: any, code?: any) => F(key, name, code, 'other', 'enum', { w: 64, options: h.YN, get: (a?: any) => val(a, key) });
  return [
    txt('spType', 'Type', 'Type', 'primary'),
    F('uniId', 'Identifier', 'f_UniId', 'other', 'text', { w: 70, get: (a?: any) => val(a, 'uniId') }), // P6 task_id, MSP UID
    txt('objCode', 'Project code', 'ObjCode'), txt('codeIdent', 'Code in the original project', 'f_CodeIdent'),
    txt('folder', 'References (URL)', 'Folder', 'other', 140),
    txt('fontColor', 'Text color', 'f_FontColor'), txt('rowColor', 'Background color', 'f_RowColor'),
    txt('error', 'Error', 'f_Error', 'other', 160),
    txt('specType', 'Special type', 'f_SpecType'),
    flag('autoMs', 'Perform automatically', 'f_AutoMileStone'), flag('takeInSched', 'Consider in scheduling', 'f_TakeInSched'),
    flag('useFormula', 'Use formula for switch condition', 'f_UseFormula'),
    flag('aggregated', 'Aggregated', 'f_Aggregated'), flag('usePercProd', 'Use percentage change of assignment productivity', 'f_UsePercProdAssign'),
    txt('percProd', 'Percentage change of assignment productivity', 'f_PercProdAssign'), txt('intrCode', 'Work interruption code', 'f_InterruptCode'),
    F('intrDur', 'Restrict performance interruptions [Duration]', 'f_InterruptNotLongDur', 'other', 'text', { w: 70, get: (a?: any) => val(a, 'intrDur') }),
    txt('splitDates', 'Interruptions', 'f_SplitDatesText', 'other', 200),
    txt('locStart', 'Start location', 'LocStart'), txt('locFin', 'Finish location', 'LocFin'),
    txt('portBeg', 'Portfolio restriction on the start', 'f_PortBoundBeg'), txt('portEnd', 'Portfolio restriction on the finish', 'f_PortBoundEnd'),
    flag('brokenLink', 'Preceding link is broken', 'f_BrokenLink'),
    flag('brokenLink2', 'Preceding link was broken', 'f_BrokenLink2'),
    flag('notedStart', 'Notification sent', 'f_NotedStart'),
    F('compStatus', 'Comparison status [Baseline]', 'f_CompStatus', 'other', 'text', { w: 130, get: (a?: any) => val(a, 'compStatus') }),
    F('compStatus2', 'Comparison status [Compared]', 'f_CompStatusCompared', 'other', 'text', { w: 130, get: (a?: any) => val(a, 'compStatus2') }),
    flag('calcDif', 'Calculate variance trends', 'CalcDif'),
    F('finSuperAlap', 'Finish [Latest]', 'FinSuperAlap', 'primary', 'isodate', { w: 120, get: (a?: any) => val(a, 'finSuperAlap') }),
    F('resCentQuan', 'Resource center [Quantity]', 'ResCentQuan', 'other', 'number', { w: 80, get: (a?: any) => val(a, 'resCentQuan') }),
    F('resCentHour', 'Resource center [Workload]', 'ResCentHour', 'other', 'number', { w: 80, get: (a?: any) => val(a, 'resCentHour') }),
  ];
}
