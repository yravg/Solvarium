// Schedule layers (SPG-06..12, 14 / F48, F49): float, ALAP ghost, FLEX, compared schedule, constraints, driving links.
// Everything reads the one CPM object the Validation tab scores (state/scenarios.js); nothing here recomputes CPM
// except the compared revision, which is a different project. `cpm` = E.solveCPM result: S F ES EF LS LF TF critical.
import * as E from '../../engine/engine.js';
import { drivingPreds, longestPath } from '../forensics/windows.js';

const calOf = (p, a) => p.calendars[(a && a.cal) || p.defaultCal] || p.calendars[p.defaultCal];
/** Working days between day a and day b on a's successor calendar (b >= a), negative when b < a. */
export function wdBetween(cal, a, b) { return b >= a ? E.wdBefore(cal, b) - E.wdBefore(cal, a) : -(E.wdBefore(cal, a) - E.wdBefore(cal, b)); }

/**
 * Free float per link type (Spider §1.9), in working days of the successor's calendar, minimum over successors.
 * FS: succ.S - pred.F  SS: succ.S - pred.S  FF: succ.F - pred.F  SF: succ.F - pred.S, less the lag. Last activity: FF = TF.
 * → { [id]: workingDays }
 */
export function freeFloats(project, cpm) {
  const byId = new Map(project.activities.map(a => [a.id, a]));
  const ff = {};
  for (const a of project.activities) {
    for (const l of a.preds || []) {
      const p = byId.get(l.id); if (!p || cpm.ES[a.id] === undefined || cpm.ES[p.id] === undefined) continue;
      const cal = calOf(project, a), lag = l.lag || 0;
      const sS = cpm.ES[a.id], sF = cpm.EF[a.id], pS = cpm.ES[p.id], pF = cpm.EF[p.id];
      let d;
      switch (l.type || 'FS') { case 'SS': d = wdBetween(cal, pS, sS); break; case 'FF': d = wdBetween(cal, pF, sF); break; case 'SF': d = wdBetween(cal, pS, sF); break; default: d = wdBetween(cal, pF, sS); }
      d -= lag;
      ff[p.id] = ff[p.id] === undefined ? d : Math.min(ff[p.id], d);
    }
  }
  for (const a of project.activities) if (ff[a.id] === undefined && cpm.TF && cpm.TF[a.id] !== undefined) ff[a.id] = cpm.TF[a.id];
  return ff;
}

/** Float in working days (of the activity's own calendar `cal`) for the chosen kind: tf = the CPM's own TF, ff = free
 *  float, tff = finish float (late finish - early finish counted in working days; elapsed days when no calendar is given). */
export function floatOf(kind, id, cpm, ff, cal) {
  if (kind === 'ff') return ff ? ff[id] : undefined;
  if (kind === 'tff') return cpm.LF && cpm.EF && cpm.LF[id] !== undefined ? (cal ? wdBetween(cal, cpm.EF[id], cpm.LF[id]) : cpm.LF[id] - cpm.EF[id]) : undefined;
  return cpm.TF ? cpm.TF[id] : undefined;
}

/** A float of `fl` working days drawn as calendar time: the tail runs to the day the work would finish `fl` working days
 *  later (right of F), or starts `|fl|` working days before the start (left of S, negative float). Equal to `fl` on a
 *  calendar where every day works. → elapsed days, signed like fl. */
export function floatSpan(cal, S, F, fl) {
  if (!cal || !fl || !isFinite(fl)) return fl;
  return fl > 0 ? E.advanceWork(cal, F, fl) - F : -(S - E.advanceWork(cal, S, fl));
}

/** Float tail: positive draws right of the bar, negative draws left in red. x/w in px. → { x, w, neg } | null */
export function floatTail(S, F, fl, ppd) {
  if (!fl || !isFinite(fl)) return null;
  const w = Math.abs(fl) * ppd; if (w < 0.5) return null;
  return fl > 0 ? { x: F * ppd, w, neg: false } : { x: S * ppd - w, w, neg: true };
}

/** ALAP ghost (late start to late finish) → { x, w } or null. */
export function alapBar(cpm, id, ppd) {
  if (!cpm.LS || cpm.LS[id] === undefined || cpm.LF[id] === undefined) return null;
  return { x: cpm.LS[id] * ppd, w: Math.max(2, (cpm.LF[id] - cpm.LS[id]) * ppd) };
}
/** FLEX line: how far start and finish can shift (ES..LF range) → { x, w } or null. */
export function flexLine(cpm, id, ppd) {
  if (!cpm.ES || cpm.ES[id] === undefined || cpm.LF[id] === undefined) return null;
  return { x: cpm.ES[id] * ppd, w: Math.max(0, (cpm.LF[id] - cpm.ES[id]) * ppd) };
}

/** Constraint markers: NET (>=) as ▲ at the start, NLT (<=) as ▼ at the finish, mandatory as ◆. */
const NET = new Set(['SNET', 'FNET']), NLT = new Set(['SNLT', 'FNLT']);
export function constraintMarks(a) {
  const out = [];
  for (const c of [a.cstr, a.cstr2]) {
    if (!c || !c.type || c.type === 'ALAP') continue;
    const kind = NET.has(c.type) ? 'net' : NLT.has(c.type) ? 'nlt' : 'must';
    const finish = c.type[0] === 'F' || c.type === 'MFO';
    out.push({ kind, type: c.type, day: c.day, finish, glyph: kind === 'net' ? '▲' : kind === 'nlt' ? '▼' : '◆' });
  }
  return out;
}

/** Comparison schedules offered in the picker: the CPM baseline plus stored revisions (useRevisions). */
export function compareOptions(revs, openKey) {
  return [{ key: 'baseline', label: 'CPM baseline' }, ...(revs || []).filter(r => r.key !== openKey && !r.tia).map(r => ({ key: r.key, label: r.label || r.key }))];
}
/**
 * Compare a stored revision with the current project: bars by activity id, and ids only in the comparison.
 * startShift = compared start day index relative to the current start (ISO dates → whole days) aligns the axes.
 * → { S:{id}, F:{id}, only:[{id,name,S,F}] } or null
 */
export function comparedSchedule(current, other, shift = 0) {
  let c; try { c = E.solveCPM(other.project || other); } catch { return null; }
  if (!c || !c.ok) return null;
  const ids = new Set(current.activities.map(a => a.id));
  const S = {}, F = {}, only = [];
  for (const a of (other.project || other).activities) {
    if (c.S[a.id] === undefined) continue;
    S[a.id] = c.S[a.id] + shift; F[a.id] = c.F[a.id] + shift;
    if (!ids.has(a.id)) only.push({ id: a.id, name: a.name, S: S[a.id], F: F[a.id] });
  }
  return { S, F, only };
}

/**
 * Driving links reuse what the engines record (SPG-14): drivingPreds() on the CPM already computed. Never zero-float.
 * → Set of 'pred>succ' keys.
 */
export function drivingLinkSet(project, cpm) {
  const byId = new Map(project.activities.map(a => [a.id, a]));
  const rev = { project, cpm, byId };
  const out = new Set();
  for (const a of project.activities) { try { for (const pid of drivingPreds(rev, a.id)) out.add(pid + '>' + a.id); } catch { /* skip */ } }
  return out;
}
/** GNT-020: the tie-in links of the inserted fragnets (activities tagged `tia` by insertFragnets): exactly one end is fragnet work.
 *  → Set of 'pred>succ' keys, or null when the schedule holds no fragnet. */
export function fragnetTieIns(project) {
  const frag = new Set(project.activities.filter(a => a.tia).map(a => a.id));
  if (!frag.size) return null;
  const out = new Set();
  for (const a of project.activities) for (const l of a.preds || []) if (frag.has(a.id) !== frag.has(l.id)) out.add(l.id + '>' + a.id);
  return out;
}
/** The line style of a tie-in link on the main Gantt (its own colour; the arrow head is marker garrT in GanttTab). */
export const TIE_LINK = { stroke: '#C27A0E', op: 0.95, w: 2.2, mk: 'url(#garrT)' };
/** Longest path (the F14 trace) as a set of ids and of 'pred>succ' link keys. */
export function longestPathLinks(project, cpm) {
  const byId = new Map(project.activities.map(a => [a.id, a]));
  let ids = [];
  try { ids = longestPath({ project, cpm, byId }); } catch { ids = []; }
  const links = new Set(); for (let i = 1; i < ids.length; i++) links.add(ids[i - 1] + '>' + ids[i]);
  return { ids, links };
}

/** Which CPM feeds the layers, named in the panel (F01/F02: whole-day grid until parity passes). */
export const cpmSourceLabel = (minuteView) => (minuteView && minuteView.passed ? 'CPM: P6-parity minutes' : 'CPM: day grid');

/** The float cell of a row on the P6 minute view (passed parity): total float or free float, one unit (`md.work`), a dash when the row has none. */
export const minuteFloatText = (kind, md, mr) => { const v = kind === 'ff' ? mr.FF : mr.TF; return v == null ? '—' : md.work(v, mr); };

/** Non-work runs of `cal` inside an activity's span, at least `minGapH` hours long → [{x0,x1}] in days. 0 = no splitting. */
export function splitGaps(cal, S, F, minGapH) {
  if (!cal || !(minGapH > 0) || F - S < 2) return [];
  const out = []; let start = -1;
  const off = t => (t <= cal.horizon ? !cal.isWork[t] : !cal.week[(cal.day0 + t) % 7]);
  for (let t = Math.ceil(S); t <= F; t++) {
    const n = t < F && off(t);
    if (n && start < 0) start = t;
    if (!n && start >= 0) { if (start > S && (t - start) * 24 >= minGapH) out.push({ x0: start, x1: t }); start = -1; }
  }
  return out;
}

/**
 * Resource dependencies after levelling (SPG-16): for each activity the levelling engine delayed (event.delayed > 0),
 * the activity that held a shared resource at full capacity on the LAST WORKING DAY before the delayed start (the day
 * before it has no usage when the delay ends after a weekend). Derived from the levelling result (events, S, F, usage),
 * not from guesses: the cause must overlap the delay window, finish by the start, and finish latest. → [{ from, to }] cause → delayed
 */
export function resourceDependencies(project, res) {
  if (!res || !res.events) return [];
  const byId = new Map(project.activities.map(a => [a.id, a])), out = [];
  const cap = Object.fromEntries((project.resources || []).map(r => [r.id, r.cap]));
  for (const ev of res.events) {
    if (!(ev.delayed > 0)) continue;
    const a = byId.get(ev.id); if (!a) continue;
    const cal = project.calendars[a.cal || project.defaultCal] || project.calendars[project.defaultCal];
    let t = ev.start - 1; while (t > ev.precStart && cal && cal.isWork && !cal.isWork[t]) t--;
    const mine = Object.keys(a.req || {}).filter(k => a.req[k] > 0);
    let best = null;
    for (const b of project.activities) {
      if (b.id === a.id || res.S[b.id] === undefined) continue;
      const shared = mine.filter(k => (b.req || {})[k] > 0); if (!shared.length) continue;
      const bs = res.S[b.id], bf = res.F[b.id];
      if (!(bs < ev.start && bf > ev.precStart && bf <= ev.start)) continue; // overlaps the delay window
      if (!shared.some(k => (((res.usage || {})[k] || [])[t] || 0) + (a.req[k] || 0) > (cap[k] || 0) && bs <= t && bf > t)) continue; // the resource was full when it blocked
      if (!best || bf > res.F[best.id]) best = b;
    }
    if (best) out.push({ from: best.id, to: a.id });
  }
  return out;
}
