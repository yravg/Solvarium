// Schedule layers (SPG-06..12, 14 / F48, F49): float, ALAP ghost, FLEX, compared schedule, constraints, driving links.
// Everything reads the one CPM object the Validation tab scores (state/scenarios.js); nothing here recomputes CPM
// except the compared revision, which is a different project. `cpm` = E.solveCPM result: S F ES EF LS LF TF critical.
import * as E from '../../engine/engine.js';
import { drivingPreds, longestPath } from '../forensics/windows.ts';
import {
  wasmGanttFreeFloats,
  wasmGanttResourceDeps,
  wasmGanttSplitGaps,
} from '../../engine/analysisWasmBridge.ts';

const calOf: any = (p: any = undefined, a: any = undefined) => p.calendars[(a && a.cal) || p.defaultCal] || p.calendars[p.defaultCal];
/** Working days between day a and day b on a's successor calendar (b >= a), negative when b < a. */
export function wdBetween(cal: any = undefined, a: any = undefined, b: any = undefined) { return b >= a ? E.wdBefore(cal, b) - E.wdBefore(cal, a) : -(E.wdBefore(cal, a) - E.wdBefore(cal, b)); }

/**
 * Free float per link type (Spider §1.9), in working days of the successor's calendar, minimum over successors.
 * FS: succ.S - pred.F  SS: succ.S - pred.S  FF: succ.F - pred.F  SF: succ.F - pred.S, less the lag. Last activity: FF = TF.
 * → { [id]: workingDays }
 */
export function freeFloats(project: any = undefined, cpm: any = undefined) {
  const acts = project.activities || [];
  const n = acts.length;
  if (n > 0 && cpm && cpm.ES && cpm.EF) {
    const idxMap = new Map<string, number>();
    const esArr = new Float64Array(n);
    const efArr = new Float64Array(n);
    const tfArr = new Float64Array(n);
    const calMap = new Map<any, number>();
    const calList: any[] = [];
    const actCal = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      const a = acts[i];
      idxMap.set(a.id, i);
      esArr[i] = cpm.ES[a.id] !== undefined ? cpm.ES[a.id] : NaN;
      efArr[i] = cpm.EF[a.id] !== undefined ? cpm.EF[a.id] : NaN;
      tfArr[i] = cpm.TF && cpm.TF[a.id] !== undefined ? cpm.TF[a.id] : NaN;
      const cal = calOf(project, a);
      let cid = calMap.get(cal);
      if (cid === undefined) { cid = calList.length; calMap.set(cal, cid); calList.push(cal); }
      actCal[i] = cid;
    }
    const lSucc: number[] = [];
    const lPred: number[] = [];
    const lType: number[] = [];
    const lLag: number[] = [];
    let maxDay = 0;
    let canUseWasm = true;
    for (let i = 0; i < n; i++) {
      const a = acts[i];
      for (const l of a.preds || []) {
        const pi = idxMap.get(l.id);
        if (pi === undefined || Number.isNaN(esArr[i]) || Number.isNaN(esArr[pi])) continue;
        lSucc.push(i);
        lPred.push(pi);
        const tc = l.type === 'SS' ? 1 : l.type === 'FF' ? 2 : l.type === 'SF' ? 3 : 0;
        lType.push(tc);
        lLag.push(l.lag || 0);
        const mx = Math.max(esArr[i], efArr[i], esArr[pi], efArr[pi]);
        if (mx > maxDay) maxDay = Math.ceil(mx);
        if (esArr[i] < 0 || efArr[i] < 0 || esArr[pi] < 0 || efArr[pi] < 0) canUseWasm = false;
      }
    }
    if (canUseWasm && calList.every((c) => c && c.wdBefore && maxDay < c.wdBefore.length)) {
      const calOffsets = new Uint32Array(calList.length + 1);
      let totalLen = 0;
      for (let c = 0; c < calList.length; c++) { totalLen += maxDay + 1; calOffsets[c + 1] = totalLen; }
      const calWd = new Int32Array(totalLen);
      for (let c = 0; c < calList.length; c++) {
        const src = calList[c].wdBefore;
        const off = calOffsets[c];
        for (let d = 0; d <= maxDay; d++) calWd[off + d] = src[d];
      }
      const w = wasmGanttFreeFloats(
        n, esArr, efArr, tfArr, actCal, calOffsets, calWd,
        Uint32Array.from(lSucc), Uint32Array.from(lPred), Uint8Array.from(lType), Float64Array.from(lLag),
      );
      if (w) {
        const ff: Record<string, any> = {};
        for (let i = 0; i < n; i++) if (!Number.isNaN(w[i])) ff[acts[i].id] = w[i];
        return ff;
      }
    }
  }
  const byId: any = new Map(project.activities.map((a: any) => [a.id, a]));
  const ff: Record<string, any> = {};
  for (const a of project.activities) {
    for (const l of a.preds || []) {
      const p: any = byId.get(l.id); if (!p || cpm.ES[a.id] === undefined || cpm.ES[p.id] === undefined) continue;
      const cal: any = calOf(project, a), lag = l.lag || 0;
      const sS: any = cpm.ES[a.id], sF = cpm.EF[a.id], pS = cpm.ES[p.id], pF = cpm.EF[p.id];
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
export function floatOf(kind: any = undefined, id: any = undefined, cpm: any = undefined, ff: any = undefined, cal: any = undefined) {
  if (kind === 'ff') return ff ? ff[id] : undefined;
  if (kind === 'tff') return cpm.LF && cpm.EF && cpm.LF[id] !== undefined ? (cal ? wdBetween(cal, cpm.EF[id], cpm.LF[id]) : cpm.LF[id] - cpm.EF[id]) : undefined;
  return cpm.TF ? cpm.TF[id] : undefined;
}

/** A float of `fl` working days drawn as calendar time: the tail runs to the day the work would finish `fl` working days
 *  later (right of F), or starts `|fl|` working days before the start (left of S, negative float). Equal to `fl` on a
 *  calendar where every day works. → elapsed days, signed like fl. */
export function floatSpan(cal: any = undefined, S: any = undefined, F: any = undefined, fl: any = undefined) {
  if (!cal || !fl || !isFinite(fl)) return fl;
  return fl > 0 ? E.advanceWork(cal, F, fl) - F : -(S - E.advanceWork(cal, S, fl));
}

/** Float tail: positive draws right of the bar, negative draws left in red. x/w in px. → { x, w, neg } | null */
export function floatTail(S: any = undefined, F: any = undefined, fl: any = undefined, ppd: any = undefined) {
  if (!fl || !isFinite(fl)) return null;
  const w: any = Math.abs(fl) * ppd; if (w < 0.5) return null;
  return fl > 0 ? { x: F * ppd, w, neg: false } : { x: S * ppd - w, w, neg: true };
}

/** ALAP ghost (late start to late finish) → { x, w } or null. */
export function alapBar(cpm: any = undefined, id: any = undefined, ppd: any = undefined) {
  if (!cpm.LS || cpm.LS[id] === undefined || cpm.LF[id] === undefined) return null;
  return { x: cpm.LS[id] * ppd, w: Math.max(2, (cpm.LF[id] - cpm.LS[id]) * ppd) };
}
/** FLEX line: how far start and finish can shift (ES..LF range) → { x, w } or null. */
export function flexLine(cpm: any = undefined, id: any = undefined, ppd: any = undefined) {
  if (!cpm.ES || cpm.ES[id] === undefined || cpm.LF[id] === undefined) return null;
  return { x: cpm.ES[id] * ppd, w: Math.max(0, (cpm.LF[id] - cpm.ES[id]) * ppd) };
}

/** Constraint markers: NET (>=) as ▲ at the start, NLT (<=) as ▼ at the finish, mandatory as ◆. */
const NET: any = new Set(['SNET', 'FNET']), NLT = new Set(['SNLT', 'FNLT']);
export function constraintMarks(a: any = undefined) {
  const out: any[] = [];
  for (const c of [a.cstr, a.cstr2]) {
    if (!c || !c.type || c.type === 'ALAP') continue;
    const kind: any = NET.has(c.type) ? 'net' : NLT.has(c.type) ? 'nlt' : 'must';
    const finish: any = c.type[0] === 'F' || c.type === 'MFO';
    out.push({ kind, type: c.type, day: c.day, finish, glyph: kind === 'net' ? '▲' : kind === 'nlt' ? '▼' : '◆' });
  }
  return out;
}

/** Comparison schedules offered in the picker: the CPM baseline plus stored revisions (useRevisions). */
export function compareOptions(revs: any = undefined, openKey: any = undefined) {
  return [{ key: 'baseline', label: 'CPM baseline' }, ...(revs || []).filter((r: any) => r.key !== openKey && !r.tia).map((r: any) => ({ key: r.key, label: r.label || r.key }))];
}
/**
 * Compare a stored revision with the current project: bars by activity id, and ids only in the comparison.
 * startShift = compared start day index relative to the current start (ISO dates → whole days) aligns the axes.
 * → { S:{id}, F:{id}, only:[{id,name,S,F}] } or null
 */
export function comparedSchedule(current: any = undefined, other: any = undefined, shift: any = 0) {
  let c; try { c = E.solveCPM(other.project || other); } catch { return null; }
  if (!c || !c.ok) return null;
  const ids: any = new Set(current.activities.map((a: any) => a.id));
  const S: Record<string, any> = {}, F: any = {}, only = [];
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
export function drivingLinkSet(project: any = undefined, cpm: any = undefined) {
  const byId: any = new Map(project.activities.map((a: any) => [a.id, a]));
  const rev: any = { project, cpm, byId };
  const out: any = new Set();
  for (const a of project.activities) { try { for (const pid of drivingPreds(rev, a.id)) out.add(pid + '>' + a.id); } catch { /* skip */ } }
  return out;
}
/** GNT-020: the tie-in links of the inserted fragnets (activities tagged `tia` by insertFragnets): exactly one end is fragnet work.
 *  → Set of 'pred>succ' keys, or null when the schedule holds no fragnet. */
export function fragnetTieIns(project: any = undefined) {
  const frag: any = new Set(project.activities.filter((a: any) => a.tia).map((a: any) => a.id));
  if (!frag.size) return null;
  const out: any = new Set();
  for (const a of project.activities) for (const l of a.preds || []) if (frag.has(a.id) !== frag.has(l.id)) out.add(l.id + '>' + a.id);
  return out;
}
/** The line style of a tie-in link on the main Gantt (its own colour; the arrow head is marker garrT in GanttTab). */
export const TIE_LINK: Record<string, any> = { stroke: '#C27A0E', op: 0.95, w: 2.2, mk: 'url(#garrT)' };
/** Longest path (the F14 trace) as a set of ids and of 'pred>succ' link keys. */
export function longestPathLinks(project: any = undefined, cpm: any = undefined) {
  const byId: any = new Map(project.activities.map((a: any) => [a.id, a]));
  let ids: any[] = [];
  try { ids = longestPath({ project, cpm, byId }); } catch { ids = []; }
  const links: any = new Set(); for (let i: any = 1; i < ids.length; i++) links.add(ids[i - 1] + '>' + ids[i]);
  return { ids, links };
}

/** Which CPM feeds the layers, named in the panel (F01/F02: whole-day grid until parity passes). */
export const cpmSourceLabel: any = (minuteView: any = undefined) => (minuteView && minuteView.passed ? 'CPM: P6-parity minutes' : 'CPM: day grid');

/** The float cell of a row on the P6 minute view (passed parity): total float or free float, one unit (`md.work`), a dash when the row has none. */
export const minuteFloatText: any = (kind: any = undefined, md: any = undefined, mr: any = undefined) => { const v: any = kind === 'ff' ? mr.FF : mr.TF; return v == null ? '—' : md.work(v, mr); };

/** Non-work runs of `cal` inside an activity's span, at least `minGapH` hours long → [{x0,x1}] in days. 0 = no splitting. */
export function splitGaps(cal: any = undefined, S: any = undefined, F: any = undefined, minGapH: any = undefined) {
  if (!cal || !(minGapH > 0) || F - S < 2) return [];
  if (cal.isWork && cal.week) {
    const isW = cal.isWork instanceof Uint8Array ? cal.isWork : Uint8Array.from(cal.isWork, (v: any) => (v ? 1 : 0));
    const wk = cal.week instanceof Uint8Array ? cal.week : Uint8Array.from(cal.week, (v: any) => (v ? 1 : 0));
    const w = wasmGanttSplitGaps(isW, wk, cal.horizon | 0, cal.day0 | 0, S, F, minGapH);
    if (w) {
      const out: Array<{ x0: number; x1: number }> = [];
      for (let i = 0; i < w.length; i += 2) out.push({ x0: w[i], x1: w[i + 1] });
      return out;
    }
  }
  const out: any[] = []; let start: any = -1;
  const off: any = (t: any) => (t <= cal.horizon ? !cal.isWork[t] : !cal.week[(cal.day0 + t) % 7]);
  for (let t: any = Math.ceil(S); t <= F; t++) {
    const n: any = t < F && off(t);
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
export function resourceDependencies(project: any = undefined, res: any = undefined) {
  if (!res || !res.events) return [];
  const acts = project.activities || [];
  const resources = project.resources || [];
  if (acts.length > 0 && res.events.length > 0) {
    const actIdx = new Map<string, number>();
    const resIdx = new Map<string, number>();
    const resCaps = new Float64Array(resources.length);
    for (let r = 0; r < resources.length; r++) {
      resIdx.set(resources[r].id, r);
      resCaps[r] = Number(resources[r].cap) || 0;
    }
    const resS = new Float64Array(acts.length);
    const resF = new Float64Array(acts.length);
    const reqOffsets = new Uint32Array(acts.length + 1);
    const reqRes: number[] = [];
    const reqQty: number[] = [];
    const calMap = new Map<any, number>();
    const calList: any[] = [];
    const actCal = new Uint32Array(acts.length);
    for (let i = 0; i < acts.length; i++) {
      const a = acts[i];
      actIdx.set(a.id, i);
      resS[i] = res.S && res.S[a.id] !== undefined ? res.S[a.id] : NaN;
      resF[i] = res.F && res.F[a.id] !== undefined ? res.F[a.id] : NaN;
      for (const [k, v] of Object.entries(a.req || {})) {
        const ri = resIdx.get(k);
        if (ri !== undefined && Number(v) > 0) { reqRes.push(ri); reqQty.push(Number(v)); }
      }
      reqOffsets[i + 1] = reqRes.length;
      const cal = project.calendars && (project.calendars[a.cal || project.defaultCal] || project.calendars[project.defaultCal]);
      let cid = calMap.get(cal);
      if (cid === undefined) { cid = calList.length; calMap.set(cal, cid); calList.push(cal); }
      actCal[i] = cid;
    }
    const evAct: number[] = [];
    const evStart: number[] = [];
    const evPrec: number[] = [];
    const evDel: number[] = [];
    for (const ev of res.events) {
      const ai = actIdx.get(ev.id);
      if (ai === undefined) continue;
      evAct.push(ai);
      evStart.push(ev.start | 0);
      evPrec.push(ev.precStart | 0);
      evDel.push(Number(ev.delayed) || 0);
    }
    let stride = 0;
    for (let r = 0; r < resources.length; r++) {
      const u = (res.usage || {})[resources[r].id];
      if (u && u.length > stride) stride = u.length;
    }
    const usageFlat = new Float64Array(resources.length * stride);
    for (let r = 0; r < resources.length; r++) {
      const u = (res.usage || {})[resources[r].id];
      if (!u) continue;
      const off = r * stride;
      for (let t = 0; t < u.length; t++) usageFlat[off + t] = u[t] || 0;
    }
    const calOffsets = new Uint32Array(calList.length + 1);
    let totCal = 0;
    for (let c = 0; c < calList.length; c++) {
      const iw = calList[c] && calList[c].isWork;
      totCal += iw ? iw.length : 0;
      calOffsets[c + 1] = totCal;
    }
    const calIsWork = new Uint8Array(totCal);
    for (let c = 0; c < calList.length; c++) {
      const iw = calList[c] && calList[c].isWork;
      if (!iw) continue;
      const off = calOffsets[c];
      for (let t = 0; t < iw.length; t++) calIsWork[off + t] = iw[t] ? 1 : 0;
    }
    const w = wasmGanttResourceDeps(
      acts.length, resources.length, stride,
      Uint32Array.from(evAct), Int32Array.from(evStart), Int32Array.from(evPrec), Float64Array.from(evDel),
      resS, resF, reqOffsets, Uint32Array.from(reqRes), Float64Array.from(reqQty),
      resCaps, usageFlat, actCal, calOffsets, calIsWork,
    );
    if (w) {
      const out: Array<{ from: string; to: string }> = [];
      for (let i = 0; i < w.length; i += 2) out.push({ from: acts[w[i]].id, to: acts[w[i + 1]].id });
      return out;
    }
  }
  const byId: any = new Map(project.activities.map((a: any) => [a.id, a])), out = [];
  const cap: any = Object.fromEntries((project.resources || []).map((r: any) => [r.id, r.cap]));
  for (const ev of res.events) {
    if (!(ev.delayed > 0)) continue;
    const a: any = byId.get(ev.id); if (!a) continue;
    const cal: any = project.calendars[a.cal || project.defaultCal] || project.calendars[project.defaultCal];
    let t: any = ev.start - 1; while (t > ev.precStart && cal && cal.isWork && !cal.isWork[t]) t--;
    const mine: any = Object.keys(a.req || {}).filter(k => a.req[k] > 0);
    let best: any = null;
    for (const b of project.activities) {
      if (b.id === a.id || res.S[b.id] === undefined) continue;
      const shared: any = mine.filter((k: any) => (b.req || {})[k] > 0); if (!shared.length) continue;
      const bs: any = res.S[b.id], bf = res.F[b.id];
      if (!(bs < ev.start && bf > ev.precStart && bf <= ev.start)) continue; // overlaps the delay window
      if (!shared.some((k: any) => (((res.usage || {})[k] || [])[t] || 0) + (a.req[k] || 0) > (cap[k] || 0) && bs <= t && bf > t)) continue; // the resource was full when it blocked
      if (!best || bf > res.F[best.id]) best = b;
    }
    if (best) out.push({ from: best.id, to: a.id });
  }
  return out;
}
