// RS-FLD.3: the attribute fields of Spider's "Other" / "Primary" groups (help idh_operganttcolumns). Pure.
//   fields(project, ctx, F, h) -> catalog fields (tableEngine.js catalog('activities')); h = { cpm, done, rem, hpdOf, YN } of the catalog.
// A stored attribute reads the Spider file the project came from (the reduced source, else the carry ext.F13j that keeps every other column)
// or its SchedMate / P6 equivalent; a derived one is computed. Evidence: the owner's 47 Spider exports (scripts/test-fld-attrs.mjs).
// Left out on purpose: Level and SumVol (phase fields: no activity row of any export has them), f_MessagesNew (SchedMate's chat keeps no
// read marks), f_Model and f_Materials (filled by an IFC import, which SchedMate has not); a Spider file that has them still shows them (fieldSource 'file').
import * as E from '../../../engine/engine.js';
import { spiderAnalysis } from '../../../analysis/parity/api.js';
import { findOutOfSequence } from '../../../analysis/quality/integrity.js';
import { isoOfDay } from '../../../util/dates.js';
import { readCentres, centreQuantity } from '../resMaster.js';
import { stagePiecesDays } from '../interruptions.js';
import { fieldValue as lobValue, setupOf } from '../lob.js';
import { dphOf } from '../activityProps.js';

// the Spider cells of every activity: the source row over the carried columns (the carry keys a row 'Code#n')
const rowCache = new WeakMap();
function srcRows(project) {
  let m = rowCache.get(project); if (m) return m;
  m = new Map();
  const ex = ((((project.ext || {}).F13j || {}).extras || {}).activities) || {};
  for (const [k, v] of Object.entries(ex)) if (/#0$/.test(k)) m.set(k.slice(0, -2), { ...v });
  for (const r of (project.spiderSource && project.spiderSource.activities) || []) m.set(String(r.Code), { ...(m.get(String(r.Code)) || {}), ...r });
  rowCache.set(project, m); return m;
}
const memo = new WeakMap(); // per project: what a whole-project pass computes once
const once = (project, key, fn) => { let o = memo.get(project); if (!o) memo.set(project, o = {}); return key in o ? o[key] : (o[key] = fn()); };
// per Spider analysis: activity code -> its FS successors with a positive lag, each with the lag calendar of spiderFloats.js
const lagCache = new WeakMap();
const lagSuccs = (an) => { let m = lagCache.get(an); if (m) return m; m = new Map(); const { tasks, cals } = an.net, o = an.net.options || {};
  for (const l of an.net.links) if (l.type === 'FS' && l.lag > 0) { const k = tasks[l.from].code; (m.get(k) || m.set(k, []).get(k)).push({ to: l.to, lag: l.lag, c: (l.cal && cals[l.cal]) || cals[o.projCal] || cals[tasks[l.from].cal] }); }
  lagCache.set(an, m); return m; };
const minute = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' '); // Spider's wall-clock moments are UTC ms

export function fields(project, ctx, F, h) {
  const { cpm, done, rem, hpdOf, YN } = h, ext = project.ext || {};
  const cell = (a, col) => { const r = srcRows(project).get(String(a.id)), v = r ? r[col] : null; return v == null ? '' : String(v); };
  const iso = (d) => (d == null ? '' : isoOfDay(ctx.day0 || 0, d));
  const txt = (key, name, code, group = 'other', model = () => '', w = 90) => F(key, name, code, group, 'text', { w, get: (a) => model(a) || cell(a, code) });
  // ASSUMED: a flag the file does not write takes the value every export writes on every activity row (1179 of 1179)
  const flag = (key, name, code, def, model = () => null) => F(key, name, code, 'other', 'enum', { w: 64, options: YN, get: (a) => model(a) || cell(a, code) || def });
  // f_BrokenLink: Yes when a preceding link of the file is broken (15 of 15 Yes rows of the exports, no other); a day-grid project: the
  // out-of-sequence progress of integrity.js (ASSUMED: Spider also checks volume lags, which the day grid has not)
  const brokenIn = () => once(project, 'broken', () => {
    const src = project.spiderSource;
    if (src && Array.isArray(src.links)) return new Set(src.links.filter(l => String(l.f_BrokenLink) === 'Yes').map(l => String(l.SuccCode)));
    return new Set(findOutOfSequence(project).map(x => x.to));
  });
  // Comparison status: the activity against the baseline (P6 baseline dates) or the compared schedule (ctx.compared). Spider keeps the status of
  // its last comparison on the row (activities added since are blank); without a baseline here the file's status shows.
  // ASSUMED wording beyond the two the exports show ('Differs in baseline', 'Absent in compared'): 'Absent in baseline', 'Differs in compared'; same = blank.
  const fin = (a) => (cpm.F ? cpm.F[a.id] : null);
  const cmpStatus = (a, ref, kind) => {
    if (!ref) return null;
    const s = ref.S[a.id], f = ref.F[a.id];
    if (s == null && f == null) return 'Absent in ' + kind;
    return cpm.S && (cpm.S[a.id] !== s || fin(a) !== f) ? 'Differs in ' + kind : '';
  };
  const baseline = () => once(project, 'bl', () => ((project.activities || []).some(a => a.blStart != null || a.blFinish != null)
    ? { S: Object.fromEntries(project.activities.map(a => [a.id, a.blStart])), F: Object.fromEntries(project.activities.map(a => [a.id, a.blFinish])) } : null));
  const status = (a, ref, kind, code) => { const v = cmpStatus(a, ref, kind); return v == null ? cell(a, code) : v; };
  // Finish [Latest]: the early finish moved by the super reserve in the activity's own calendar (Spider minute CPM; day grid: whole working days)
  const superFin = (a) => {
    const r = ctx.sp && dphOf(a) !== 'Milestone' ? ctx.sp(a.id) : null; if (!r) return ''; // Spider writes none for a milestone (17 of 17 in the exports)
    if (r.EF != null && r.super != null && project.spiderSource) { const an = spiderAnalysis(project), c = an && an.net && an.net.cals[r.plainCal]; if (!c) return '';
      // no super float and a lagged FS successor sets the finish: Spider writes LS(succ) - lag as the next working start (X1: 11/17 08:00, not 11/16 17:00). ASSUMED from that one export case
      if (r.super === 0) for (const l of lagSuccs(an).get(a.id) || []) { const m = l.c.add(an.res.LS[l.to], -l.lag, false); if (c.snapFinish(m) === r.EF) return minute(c.snapStart(m)); }
      return minute(c.add(r.EF, r.super, false)); }
    const f = fin(a), cal = (project.calendars || {})[a.cal || project.defaultCal];
    if (f == null || r.superD == null || !cal) return '';
    const g = E.addWork(cal, f, Math.round(r.superD));
    return iso(a.dur > 0 ? g - 1 : g);
  };
  // the dates of each work stage (F69), on the schedule on screen. ASSUMED format (Spider writes none in the exports): "start - finish" per stage, "; " between
  const stages = (a) => { const s = cpm.S ? cpm.S[a.id] : null, pc = s == null ? null : stagePiecesDays(project, a, s, E); return pc ? pc.map(p => iso(p.s) + ' - ' + iso(p.f - 1)).join('; ') : ''; };
  // Resource centre [Quantity] / [Workload] of the standard row: ASSUMED one centre made of the members of every centre (a per-centre column is rcq.<id>)
  const centre = () => once(project, 'centre', () => { const cs = readCentres(project); return cs.length ? { members: [...new Set(cs.flatMap(c => c.members))], simpleSum: cs.every(c => c.simpleSum) } : null; });
  const workload = (a, c) => (done(a) + rem(a)) * hpdOf(project, a) * c.members.reduce((s, r) => s + (+(a.req || {})[r] || 0) * ((a.load || {})[r] ?? 100) / 100, 0);
  const payKind = () => once(project, 'pay', () => new Map(((ext.F73 && ext.F73.generated) || []).map(r => [r.id, r.kind === 'advance' ? 'Advance' : 'Payment'])));
  const noted = () => once(project, 'noted', () => new Set((((ext.F74 || {}).org || {}).notices || []).filter(n => n.status === 'sent').map(n => n.activity)));
  const lob = ext.F72 ? setupOf(ext) : null, loc = (a, k) => { if (!lob) return ''; const v = lobValue(project, a, lob[k], ext); return v == null ? '' : String(v); };
  const violations = (a) => ((cpm.violations || []).filter(v => v.id === a.id).map(v => v.msg || v.type).join('; '));
  return [
    txt('spType', 'Type', 'Type', 'primary'),
    F('uniId', 'Identifier', 'f_UniId', 'other', 'text', { w: 70, get: (a) => cell(a, 'f_UniId') || (a.p6 && a.p6.taskId != null ? String(a.p6.taskId) : '') }), // P6 task_id, MSP UID
    txt('objCode', 'Project code', 'ObjCode'), txt('codeIdent', 'Code in the original project', 'f_CodeIdent'),
    txt('folder', 'References (URL)', 'Folder', 'other', (a) => (a.refs || []).filter(r => r.kind === 'document').map(r => r.target).join('; '), 140),
    txt('fontColor', 'Text color', 'f_FontColor'), txt('rowColor', 'Background color', 'f_RowColor'),
    txt('error', 'Error', 'f_Error', 'other', violations, 160),
    txt('specType', 'Special type', 'f_SpecType', 'other', (a) => payKind().get(a.id) || ''),
    flag('autoMs', 'Perform automatically', 'f_AutoMileStone', 'No'), flag('takeInSched', 'Consider in scheduling', 'f_TakeInSched', 'Yes'),
    flag('useFormula', 'Use formula for switch condition', 'f_UseFormula', 'Yes', (a) => (a.sw && a.sw.mode ? (a.sw.mode === 'formula' ? 'Yes' : 'No') : null)),
    flag('aggregated', 'Aggregated', 'f_Aggregated', 'No'), flag('usePercProd', 'Use percentage change of assignment productivity', 'f_UsePercProdAssign', 'No'),
    txt('percProd', 'Percentage change of assignment productivity', 'f_PercProdAssign'), txt('intrCode', 'Work interruption code', 'f_InterruptCode'),
    F('intrDur', 'Restrict performance interruptions [Duration]', 'f_InterruptNotLongDur', 'other', 'text', { w: 70, get: (a) => cell(a, 'f_InterruptNotLongDur') || (a.intr && a.intr.minChunk > 0 ? String(a.intr.minChunk) : '') }),
    txt('splitDates', 'Interruptions', 'f_SplitDatesText', 'other', stages, 200),
    txt('locStart', 'Start location', 'LocStart', 'other', (a) => loc(a, 'xStart')), txt('locFin', 'Finish location', 'LocFin', 'other', (a) => loc(a, 'xFinish')),
    txt('portBeg', 'Portfolio restriction on the start', 'f_PortBoundBeg'), txt('portEnd', 'Portfolio restriction on the finish', 'f_PortBoundEnd'),
    // a not-started activity without links skips the whole-project pass (100,000 rows: one frame)
    flag('brokenLink', 'Preceding link is broken', 'f_BrokenLink', 'No', (a) => (!project.spiderSource && !((a.preds || []).length && (a.actStart != null || (a.status || 'NotStart') !== 'NotStart')) ? 'No'
      : brokenIn().has(String(a.id)) ? 'Yes' : 'No')),
    flag('brokenLink2', 'Preceding link was broken', 'f_BrokenLink2', 'No'),
    flag('notedStart', 'Notification sent', 'f_NotedStart', 'No', (a) => (noted().has(a.id) ? 'Yes' : null)),
    F('compStatus', 'Comparison status [Baseline]', 'f_CompStatus', 'other', 'text', { w: 130, get: (a) => status(a, baseline(), 'baseline', 'f_CompStatus') }),
    F('compStatus2', 'Comparison status [Compared]', 'f_CompStatusCompared', 'other', 'text', { w: 130, get: (a) => status(a, ctx.compared && ctx.compared.S ? ctx.compared : null, 'compared', 'f_CompStatusCompared') }),
    flag('calcDif', 'Calculate variance trends', 'CalcDif', 'No'),
    F('finSuperAlap', 'Finish [Latest]', 'FinSuperAlap', 'primary', 'isodate', { w: 120, get: superFin }),
    F('resCentQuan', 'Resource center [Quantity]', 'ResCentQuan', 'other', 'number', { w: 80, get: (a) => { const c = centre(); return c ? centreQuantity(c, a) : null; } }),
    F('resCentHour', 'Resource center [Workload]', 'ResCentHour', 'other', 'number', { w: 80, get: (a) => { const c = centre(); return c ? workload(a, c) : null; } }),
  ];
}
