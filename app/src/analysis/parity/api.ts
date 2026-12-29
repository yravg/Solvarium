// Public API of the parity area: analysis dates for the open project, for every other area.
//
//   analysisDates(ctx, { unit })  -> {
//     source: 'xer' | 'spider' | 'project' | 'demo' | null,
//     parity: { state: 'passed'|'failed'|'rejected'|'loop'|'unknown', mismatches, reason },
//     unit, net, res,                       // timeCpm network + raw result (moments in UTC ms, units of work)
//     rows: [{ code, name, cal, calName, status, ES, EF, LS, LF, TF, TFh, TFwd, FF, FFh, critical }],
//     finish,                               // latest early finish (ms)
//     byCode: Map(code -> row),
//   }
//   parityFor(xerText, unit)      -> runParity result, cached on the text (last file per unit)
//   spiderAnalysis(project)       -> the full per-activity Spider result of a project that carries a Spider source (project.spiderSource,
//                                    kept by io/spider.js spiderToProject and cloned by every version), null otherwise: see below
//
// Source order: the XER text the project was imported from (full P6 options, parity checkable),
// else the engine project on its day calendars (08:00 + hours per day; parity 'unknown').
// Cached per (project object, source text, unit), so calling it from every render is cheap.
import { networkFromXer, networkFromProject, networkFromSpider } from './network.ts';
import { solveTimeCpm } from './timeCpm.ts';
import { makeSpiderSolver } from './spiderDrag.ts';
import { engineApi } from '../../engine/engineApi.js';
import { spiderDelayReasons } from './spiderDelay.ts';
import { spiderFingerprint, spiderResourceFingerprint } from '../../io/spider.js';
import { runParity } from './parity.ts';
import { RESOLUTIONS } from './units.ts';

const lastParity: any = new Map(); // unit -> { key: text, val }: the last file per resolution
export function parityFor(xerText: any = undefined, unit: any = 60000) {
  if (!xerText) return null;
  const hit: any = lastParity.get(unit);
  if (hit && hit.key === xerText) return hit.val;
  let val;
  try { val = runParity(xerText, { unit }); } catch (e: any) { val = { state: 'rejected', mismatches: null, reason: 'could not read the file: ' + e.message }; }
  lastParity.set(unit, { key: xerText, val });
  return val;
}

const cache: any = new WeakMap();
export function analysisDates(ctx: any = undefined, o: any = {}) {
  const res: any = ctx && ctx.an && ctx.an.parity && ctx.an.parity.units && ctx.an.parity.units.resolution;
  const unit: any = o.unit || RESOLUTIONS[res] || 60000; // Setup · time units, minute by default
  const project: any = ctx && ctx.project;
  const xer: any = ctx && ctx.source && ctx.source.xer;
  const spider: any = ctx && ctx.source && ctx.source.spider; // a Spider export (object or text): Spider's own CPM semantics, no P6 parity to check
  if (ctx && ctx.isDemo && !xer && !spider) return { source: 'demo', parity: { state: 'passed', mismatches: 0 }, unit, net: null, res: null, rows: [] as any[], finish: null, byCode: new Map() };
  if (!project && !xer && !spider) return { source: null, parity: { state: 'unknown', mismatches: null }, unit, net: null, res: null, rows: [] as any[], finish: null, byCode: new Map() };
  const key: any = project || ctx.source;
  const hit: any = cache.get(key);
  if (hit && hit.xer === xer && hit.spider === spider && hit.unit === unit && hit.startDate === ctx.startDate) return hit.out;
  let out;
  if (!xer && spider) {
    const net: any = networkFromSpider(spider, { unit, cpmPools: true });
    out = build('spider', net, solveTimeCpm(net), { state: 'unknown', mismatches: null, reason: 'Spider export: dates are Spider CPM, there is no P6 file to compare against' }, unit);
  } else if (xer) {
    const p: any = parityFor(xer, unit);
    const net: any = p && p.net ? p.net : null;
    out = build('xer', net, p && p.res, { state: p ? p.state : 'unknown', mismatches: p ? p.mismatches : null, reason: p ? p.reason || null : null }, unit);
  } else {
    const net: any = networkFromProject(project, ctx.startDate || '2024-01-01', { unit });
    out = build('project', net, engineApi.p6Cpm(net, {}, solveTimeCpm), { state: 'unknown', mismatches: null, reason: 'no P6 file to compare against' }, unit);
  }
  cache.set(key, { xer, spider, unit, startDate: ctx.startDate, out });
  return out;
}

function build(source: any = undefined, net: any = undefined, res: any = undefined, parity: any = undefined, unit: any = undefined) {
  const rows: any = [], byCode = new Map();
  if (net && res && res.ok) {
    const perH: any = 3600000 / unit;
    net.tasks.forEach((t: any = undefined, i: any = undefined) => {
      const cal: any = net.cals[t.cal];
      const tf: any = res.TF[i];
      const row: any = {
        i, code: t.code, name: t.name, type: t.type, cal: t.cal, calName: (net.calMeta[t.cal] || {}).name || t.cal, status: t.status,
        ES: res.ES[i], EF: res.EF[i], LS: res.LS[i], LF: res.LF[i], TF: tf,
        TFh: tf == null ? null : tf / perH, TFwd: tf == null ? null : tf / cal.unitsPerDay(),
        FF: res.FF[i], FFh: res.FF[i] == null ? null : res.FF[i] / perH, critical: !!res.critical[i],
      };
      rows.push(row); byCode.set(t.code, row);
    });
  }
  return { source, parity, unit, net, res, rows, byCode, finish: res && res.ok ? res.finish : null };
}

// ---------------------------------------------------------------------------------------------------------------------------
// spiderAnalysis(project, { unit }) -> null without a Spider source, else
//   { ok, source: 'spider', unit, net, res, finish, stale, warnings,
//     rows: [{ code, name, type, cal, calName, plainCal, ES, EF, LS, LF (UTC wall-clock ms), tf / tfH / tfD, finFloat..., free..., freeBy,
//              flexStart..., flexFin..., super..., superOwn..., critical, critType, numDays, reservNumDays, reservFinNumDays, hammock, milestone,
//              fields (the Spider export names, hours and days), exported (what Spider itself exported for the activity) }],
//     byCode: Map, project: { durPlanH, durPlanD, numDays, ES, EF, LS, LF, reservH, reservD } (obsCont), wbs: [{ code, name, level, summary }] }
// or { ok: false, error } when the logic has a loop. Seconds by default (Spider works to the second), cached per project object and unit.
// `stale` = the day-grid project was edited after the import, so the Spider source no longer describes it (the figures are still those of the file).
// Pure: no state, no storage. The views call it; nothing here changes the day-grid engine.
const spiderCache: any = new WeakMap();
// The F19 record kept on the project (project.ext.F19) -> net.options of the Spider CPM: only the opt-in values that differ from Spider's default are set
// (restoreBroken 'inProgress', direction 'backward' + targetFinish = the F19 target finish (wall clock 'YYYY-MM-DDTHH:mm'), else the project DirTime, unix seconds like CurTime,
// asap 'alap', scope 'afterDate' + scopeDay -> scopeFrom = that day of the project at 00:00, adjust = "Adjust durations" without
// "Cancel adjustment": f_Adjusted activities are stretched / shrunk between their bounds, spiderDrag.js rule 4); none = no key = the old code path.
// ponytail: DirTime is read as unix seconds (the PRD names the field, not its format); a non-numeric value means no target.
// ASSUMED: scope 'afterDate' = the not-started work starts no earlier than that day (the day grid's reading); 'all' and 'afterDataDate' = the default calculation.
export function spiderF19Options(project: any = undefined) {
  const f: any = (project && project.ext && project.ext.F19) || {}, out: any = {};
  // LNK-005 modes (Spider PRD: All / Except in-progress / In-progress only / None). ASSUMED (no probe; MODE11 has no progress): a link is broken only where an actual contradicts the logic, and only the
  // remaining work of an in-progress activity can be moved (Complete keeps its actuals, unstarted work already follows every link), so All = In-progress only and Except in-progress = None.
  if (f.restoreBroken === 'inProgress' || f.restoreBroken === 'all') out.restoreBroken = 'inProgress';
  if (f.fillDelay === false) out.fillDelay = false; // SCH-013: F19 "Fill reason for delay" off
  if (project && project.ext && project.ext.F06 && project.ext.F06.floats === false) out.withoutFloat = true; // SCH-005: F06 "without calculating floats"
  if (f.asap === 'alap') out.asap = 'alap';
  if (f.adjustDurations === true && f.cancelAdjust !== true && f.adjustEngine !== 'airl') out.adjust = true; // adjustEngine 'airl' (L-04): the day grid does it (workspace/logic/dayAdjust.js) // ASSUMED: Cancel adjustment = the durations stored in the source (Spider's export keeps no separate original)
  if (f.direction === 'backward') {
    out.direction = 'backward';
    const own: any = typeof f.targetFinish === 'string' ? Date.parse(f.targetFinish + ':00Z') : NaN;
    const dt: any = project.spiderSource.project && project.spiderSource.project.DirTime, n = dt != null && String(dt).trim() !== '' ? Number(dt) : NaN;
    if (Number.isFinite(own)) out.targetFinish = own;
    else if (Number.isFinite(n)) out.targetFinish = n * 1000;
  }
  const day0: any = Date.parse((project.startDate || '') + 'T00:00:00Z');
  if (f.scope === 'afterDate' && Number.isInteger(f.scopeDay) && f.scopeDay > 0 && Number.isFinite(day0)) out.scopeFrom = day0 + f.scopeDay * 86400000;
  return out;
}
// A completed activity on screen (audit v2, decision 6): no float of any kind (blank, as Spider's own export leaves it, not 0), not a milestone, not critical,
// and its duration is the actual work between its actual dates. res.floats stays as the float set computed it (spiderFloats.js).
const FLOAT_KEYS: any = ['tf', 'finFloat', 'free', 'freeBy', 'flexFin', 'superOwn', 'super', 'flexStart', 'reservNumDays', 'reservFinNumDays'];
function completeRow(row: any = undefined, cal: any = undefined, t: any = undefined, unit: any = undefined, factH: any = undefined) {
  for (const k of FLOAT_KEYS) row[k] = null;
  for (const k of ['tf', 'finFloat', 'free', 'flexStart', 'flexFin', 'super', 'superOwn']) row[k + 'H'] = row[k + 'D'] = null;
  row.milestone = false; row.critical = false;
  const h: any = factH > 0 ? factH : cal && t.actStart != null && t.actEnd != null ? (cal.idx(t.actEnd) - cal.idx(t.actStart)) * unit / 3600000 : null; // DurFact, else the working time between the actual dates
  if (h != null) { row.durH = h; row.durD = h / row.dayH; }
}
export function spiderAnalysis(project: any = undefined, o: any = {}) {
  const src: any = project && project.spiderSource;
  if (!src) return null;
  const unit: any = o.unit || 1000;
  const f19: any = spiderF19Options(project), sig = JSON.stringify(f19);
  const hit: any = spiderCache.get(project);
  if (hit && hit.src === src && hit.unit === unit && hit.sig === sig) return hit.out;
  let out;
  try {
    const net: any = networkFromSpider(src, { unit, cpmPools: true });
    Object.assign(net.options, f19);
    const res: any = f19.adjust ? makeSpiderSolver(net).solve() : solveTimeCpm(net);
    if (!res.ok) out = { ok: false, source: 'spider', unit, error: res.error, loops: res.loops || [] };
    else {
      const rows: any = [], byCode = new Map(), dr = net.options.fillDelay === false ? [] : spiderDelayReasons(net, res);
      const fx: any = engineApi.spiderExportFields(res.floats); // RS-FLD.7: every row's Spider fields in one call
      const factH: any = new Map((project.activities || []).filter((a: any) => a.spider && a.spider.factH > 0).map((a: any) => [a.id, a.spider.factH]));
      net.tasks.forEach((t: any = undefined, i: any = undefined) => {
        const f: any = res.floats[i]; if (!f) return;
        const row: any = {
          ...f, type: t.type, cal: t.cal, plainCal: t.plainCal || t.cal, calName: (net.calMeta[t.cal] || {}).name || t.cal, status: t.status,
          ES: res.ES[i], EF: res.EF[i], LS: res.LS[i], LF: res.LF[i], alapStart: res.alap.LS[i], alapFin: res.alap.LF[i], ...(res.placed ? { placedES: res.placed.ES[i], placedEF: res.placed.EF[i] } : {} as Record<string, any>), fields: { ...fx[i], f_DelayReason: dr[i] ? dr[i].text : '' }, delayReason: dr[i] || null, exported: t.spider || null,
          dayH: (net.calMeta[t.cal] || {}).hoursPerDay || 8, // hours of the activity's mean working day (effective calendar)
          durH: t.dur * unit / 3600000, durD: t.dur * unit / 3600000 / ((net.calMeta[t.plainCal || t.cal] || {}).hoursPerDay || 8), // the duration the CPM schedules (remaining work of a started activity) in hours, and in days of the activity's own calendar (Spider DurPlanD)
        };
        if (t.status === 'Complete') completeRow(row, net.cals[t.plainCal || t.cal], t, unit, factH.get(t.code));
        rows.push(row); byCode.set(t.code, row);
      });
      out = { ok: true, source: 'spider', unit, net, res, finish: res.finish, warnings: net.warnings || [], rows, byCode, project: res.project, wbs: engineApi.spiderWbs(net, res, src), stale: (!!project.spiderFp && project.spiderFp !== spiderFingerprint(project)) || (!!project.spiderFpR && project.spiderFpR !== spiderResourceFingerprint(project)), edits: (src.editLog || []).length, editLog: src.editLog || [] };
    }
  } catch (e: any) { out = { ok: false, source: 'spider', unit, error: (e && e.message) || String(e) }; }
  spiderCache.set(project, { src, unit, sig, out });
  return out;
}

export { networkFromXer, networkFromProject, networkFromSpider, solveTimeCpm, runParity };
