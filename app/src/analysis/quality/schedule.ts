// Normalised read-only view of an engine project + its CPM, shared by every quality check.
// Units: durations and float in working days on each activity's OWN calendar; dates are engine day indices.
import { solveCPM, wdBetween } from '../../engine/engine.js';
import { cpmWithCalc } from '../../workspace/logic/calcEngine.js';
import { solveTimeCpm } from '../parity/timeCpm.js';
import { thresholdCritical } from '../../workspace/logic/critThreshold.js';
import { isComplete } from '../progress/dataDate.ts';

// P6 hard/soft constraint classes (spec s2 point 5). Engine codes: SO = Start On, FO = Finish On,
// SNLT = Start On or Before, FNLT = Finish On or Before, MSO/MFO = Mandatory; SNET/FNET = On or After.
export const HARD = new Set(['SO', 'FO', 'SNLT', 'FNLT', 'MSO', 'MFO']);
export const SOFT = new Set(['SNET', 'FNET', 'ALAP']);
export const CSTR_LABEL: Record<string, any> = {
  SO: 'Start On', FO: 'Finish On', SNLT: 'Start On or Before', FNLT: 'Finish On or Before', MSO: 'Mandatory Start',
  MFO: 'Mandatory Finish', SNET: 'Start On or After', FNET: 'Finish On or After', ALAP: 'As Late As Possible',
};
export const CSTR_ORDER = ['SO', 'FO', 'SNLT', 'FNLT', 'MSO', 'MFO', 'SNET', 'FNET', 'ALAP'];

const signedWd = (cal: any = undefined, a: any = undefined, b: any = undefined) => (b >= a ? wdBetween(cal, a, b) : -wdBetween(cal, b, a));

export function scheduleOf(project: any = undefined, cpm: any = undefined): any {
  if (!project) return null;
  const cals = project.calendars || {};
  const defCal = cals[project.defaultCal] || Object.values(cals)[0];
  const calOf = (a: any) => cals[a.cal || project.defaultCal] || defCal;
  const DD = project.dataDate | 0;
  const ok = !!(cpm && cpm.ok);
  const critSet = ok && !cpm.spiderView && !cpm.minuteView ? thresholdCritical(project, cpm) || cpm.critical : ok ? cpm.critical : null; // the one saved critical threshold (F23, else F06); the Spider and P6 minute views keep their own flags
  const known = new Set(project.activities.map((a: any = undefined) => a.id));
  const links: any[] = [];
  const nPred: Record<string, any> = {}, nSucc: Record<string, any> = {};
  for (const a of project.activities) for (const p of a.preds || []) {
    if (!known.has(p.id)) continue;
    const sp = p.spider; // a Spider link whose lag is a share / quantity of the reference activity's volume (io/spider.js)
    links.push({ from: p.id, to: a.id, type: p.type || 'FS', lag: p.lag || 0, volume: !!(sp && (sp.lagType === 'Volume' || /volume/i.test(sp.lagUnit || ''))) });
    nPred[a.id] = (nPred[a.id] || 0) + 1; nSucc[p.id] = (nSucc[p.id] || 0) + 1;
  }
  const acts = project.activities.map((a: any = undefined) => {
    const status = a.status || 'NotStart';
    const loe = a.kind === 'LOE';
    const cal = calOf(a);
    const cstr = [a.cstr, a.cstr2].filter((c: any = undefined) => c && c.type);
    const tf = ok && cpm.TF[a.id] != null ? cpm.TF[a.id] : null;
    const es = ok ? cpm.ES[a.id] : null, ls = ok ? cpm.LS[a.id] : null;
    return {
      id: a.id, name: a.name || a.id, wbs: a.wbs || '', wbs1: (a.wbs || '').split(' / ')[0] || '—',
      calId: a.cal || project.defaultCal, calName: (cal && cal.name) || a.cal || '—', cal,
      dur: a.dur, rem: status === 'Complete' ? 0 : status === 'Active' ? (a.remain != null ? a.remain : a.dur) : a.dur,
      status, done: isComplete(a), incomplete: !isComplete(a), loe, ms: !loe && a.dur <= 0, task: !loe && a.dur > 0,
      cstr, hard: cstr.some((c: any = undefined) => HARD.has(c.type)), soft: cstr.some((c: any = undefined) => SOFT.has(c.type)),
      nPred: nPred[a.id] || 0, nSucc: nSucc[a.id] || 0,
      hasRes: Object.values(a.req || {}).some((u: any = undefined) => u > 0),
      aS: a.actStart != null ? a.actStart : null, aF: a.actFinish != null ? a.actFinish : null,
      blS: a.blStart != null ? a.blStart : null, blF: a.blFinish != null ? a.blFinish : null,
      es, ef: ok ? cpm.EF[a.id] : null, ls, lf: ok ? cpm.LF[a.id] : null,
      tf, tfWd: tf == null ? null : cpm.minuteView ? tf : signedWd(cal, es, ls), // the P6 view's float is already working days of the own calendar, from P6's hours
      crit: ok && critSet.has(a.id),
    };
  });
  const byId = new Map(acts.map((a: any = undefined) => [a.id, a]));
  // One open start (lowest id) and one sink (latest finish) are the project's own ends, not open ends.
  const starts = acts.filter((a: any = undefined) => !a.nPred).sort((x: any, y: any) => (x.id < y.id ? -1 : 1));
  const ends = acts.filter((a: any = undefined) => !a.nSucc);
  const sink = ends.length ? ends.reduce((m: any = undefined, a: any = undefined) => ((a.ef || 0) > (m.ef || 0) || ((a.ef || 0) === (m.ef || 0) && a.id > m.id) ? a : m)) : null;
  const startId = starts.length ? starts[0].id : null, sinkId = sink ? sink.id : null;
  for (const a of acts) a.openEnd = (!a.nPred && a.id !== startId) || (!a.nSucc && a.id !== sinkId);
  const makespan = ok ? cpm.makespan : null;
  return {
    project, cpm: ok ? cpm : null, acts, links, byId, DD, defCal, startId, sinkId, makespan,
    finishWd: ok ? wdBetween(defCal, 0, makespan) : null,
    remainWd: ok ? wdBetween(defCal, DD, makespan) : null,
    deadlineWd: project.deadlineWd != null ? project.deadlineWd : null,
    hasBaseline: acts.some((a: any = undefined) => a.blF != null),
    hasResources: (project.resources || []).length > 0,
    hasProgress: DD > 0 || acts.some((a: any = undefined) => a.status !== 'NotStart'),
    hasCost: project.activities.some((a: any = undefined) => (a.cost || 0) > 0),
    hasActualCost: project.activities.some((a: any = undefined) => (a.actCost || 0) > 0), // FEAT-07: P6 actuals read by the import (provenance 'import')
  };
}

// DCMA default population: incomplete normal activities + milestones (LOE / WBS summary out).
export const population = (s: any = undefined) => s.acts.filter((a: any = undefined) => a.incomplete && !a.loe);
// Relationship population for #2-4: links whose successor is incomplete.
export const linkPopulation = (s: any = undefined) => s.links.filter((l: any = undefined) => { const b = s.byId.get(l.to); return b && b.incomplete; });

/** Critical path test: delay the earliest not-started critical activity and re-run CPM. Delay, activity shift and finish shift are all
 * working days of the delayed activity's calendar (`unitCal`), so the three compare in one unit (AUD2-C5). */
export function criticalPathTest(s: any = undefined, delay: any = 10): any {
  if (!s.cpm) return null;
  const pool = s.acts.filter((a: any = undefined) => a.crit && a.dur > 0 && a.status === 'NotStart' && !a.loe)
    .sort((x: any, y: any) => x.es - y.es || x.tf - y.tf || (x.id < y.id ? -1 : 1));
  // A critical activity whose critical successors all hang off its start (SS / SF) is not moved by a later finish: test the earliest one whose finish drives.
  const startDriven = (a: any) => { const out = s.links.filter((l: any = undefined) => l.from === a.id && (s.byId.get(l.to) || {}).crit); return out.length > 0 && out.every((l: any = undefined) => l.type === 'SS' || l.type === 'SF'); };
  const cand = pool.find((a: any = undefined) => !startDriven(a)) || pool[0];
  if (!cand) return { id: null, delay, finishShift: 0, actShift: 0, pass: false };
  const re = cpmWithCalc(s.project, solveCPM, { durOverride: { [cand.id]: cand.dur + delay } }); // with the calculation options of the CPM it is compared with (audit v2 D1)
  if (!re.ok) return { id: cand.id, delay, finishShift: 0, actShift: 0, pass: false, unitCal: cand.calId };
  const finishShift = signedWd(cand.cal, s.makespan, re.makespan);
  const actShift = signedWd(cand.cal, s.cpm.EF[cand.id], re.EF[cand.id]);
  return { id: cand.id, name: cand.name, delay, finishShift, actShift, unitCal: cand.calId, pass: finishShift > 0 && finishShift === actShift };
}

/** Critical path test on the minute-resolution analysis CPM (parity/api analysisDates output), gated on P6 parity:
 * a file whose dates do not reproduce (failed, rejected, loop) is not tested. A project with no P6 file ('unknown')
 * runs on its own calendars. Shifts are working days on the delayed activity's calendar. */
export function minuteCriticalPathTest(ad: any = undefined, delay: any = 10): any {
  const st = ad && ad.parity ? ad.parity.state : 'unknown';
  if (st === 'failed' || st === 'rejected' || st === 'loop') return { gated: true, state: st, id: null, delay, finishShift: 0, actShift: 0, pass: false };
  if (!ad || !ad.net || !ad.res || !ad.res.ok) return null;
  const { net, res } = ad;
  const i = net.tasks.map((t: any = undefined, k: any = undefined) => k)
    .filter((k: any = undefined) => res.critical[k] && net.tasks[k].type === 'task' && net.tasks[k].dur > 0 && (net.tasks[k].status || 'NotStart') === 'NotStart')
    .sort((x: any, y: any) => res.ES[x] - res.ES[y] || res.TF[x] - res.TF[y] || (net.tasks[x].code < net.tasks[y].code ? -1 : 1))[0];
  if (i == null) return { id: null, delay, finishShift: 0, actShift: 0, pass: false, minute: true };
  const t = net.tasks[i], cal = net.cals[t.cal], upd = cal.unitsPerDay();
  const re: any = solveTimeCpm(net, { dur: { [i]: t.dur + delay * upd } });
  if (!re.ok) return { id: t.code, delay, finishShift: 0, actShift: 0, pass: false, minute: true };
  const wd = (a: any = undefined, b: any = undefined) => Math.round(((cal.idx(b) - cal.idx(a)) / upd) * 100) / 100;
  const finishShift = wd((res as any).finish, re.finish), actShift = wd((res as any).EF[i], re.EF[i]);
  return { id: t.code, name: t.name, delay, finishShift, actShift, pass: finishShift > 0 && finishShift === actShift, minute: true };
}

/** CPLI = (critical path length + finish float) / critical path length, against the contract / baseline finish (wd from day 0). */
export function cpli(s: any = undefined, targetWd: any = s.deadlineWd): any {
  if (!s.cpm || targetWd == null || !s.remainWd) return null;
  const ff = targetWd - s.finishWd;
  return { cp: s.remainWd, ff, value: (s.remainWd + ff) / s.remainWd };
}
/** Strict DCMA #13 (AUD2-C2): CPLI against the project baseline finish (latest baseline finish, wd of the project calendar from day 0, as
 *  finishWd), never a deadline; null without a baseline. Shared by the DCMA 14 metric set (metrics.js CP2) and runDcma14. */
export const strictCpli = (s: any = undefined) => (s.hasBaseline ? cpli(s, wdBetween(s.defCal, 0, Math.max(...s.acts.filter((a: any = undefined) => a.blF != null).map((a: any = undefined) => a.blF)))) : null);

// Day index → 'dd/mm/yy' from the engine start date ('YYYY-MM-DD' = day 0).
export function dayFmt(startDate: any = undefined, day: any = undefined, full: any = undefined): any {
  if (day == null || !startDate) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(startDate);
  if (!m) return String(day);
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + day));
  const p = (n: any) => String(n).padStart(2, '0');
  return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + '/' + (full ? d.getUTCFullYear() : String(d.getUTCFullYear()).slice(2));
}
