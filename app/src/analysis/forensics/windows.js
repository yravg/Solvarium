// F14 · Update window analysis (MIP 3.3): longest path before/after, milestone float erosion
// against typed contract dates, and a concurrency flag from tagged delay events (flag only).
import * as E from '../../engine/engine.js';
import { prep, finishIso, dataDateIso, tfWd, wdDiff, finishActivity, isLOE, isDone } from './rev.js';
import { matchActivities } from './diff.js';

export const MIP_WINDOW = 'MIP 3.3';
export const CONCURRENCY_WORDING = 'Concurrency · flag · for review';
export const CONCURRENCY_NOTE = 'This is a flag, not a finding. It does not state responsibility or apportion days; review it against the event log.';

const calOf = (p, a) => p.calendars[(a && a.cal) || p.defaultCal] || p.calendars[p.defaultCal];
// same rule as the engine's forward pass (impliedStart), rebuilt from its exported helpers
function implied(p, pred, link, succ, c, dSucc) {
  const cp = calOf(p, pred), cs = calOf(p, succ), lag = link.lag || 0;
  switch (link.type || 'FS') {
    case 'SS': return E.advanceWork(cp, c.ES[pred.id], lag);
    case 'FF': return E.minStartForFinish(cs, E.advanceWork(cp, c.EF[pred.id], lag), dSucc);
    case 'SF': return E.minStartForFinish(cs, E.advanceWork(cp, c.ES[pred.id], lag), dSucc);
    default: return E.advanceWork(cp, c.EF[pred.id], lag);
  }
}

// driving predecessors of `id` on remaining work (completed and LOE predecessors never drive)
export function drivingPreds(r0, id) {
  const r = prep(r0), a = r.byId.get(id), c = r.cpm;
  if (!a || isDone(a) || isLOE(a)) return [];
  const active = a.status === 'Active';
  const st = active ? c.RS[id] : c.ES[id], d = active ? c.REM[id] : a.dur;
  const out = [];
  for (const l of a.preds || []) {
    const pa = r.byId.get(l.id);
    if (!pa || isDone(pa) || isLOE(pa)) continue;
    if (implied(r.project, pa, l, a, c, d) >= st) out.push(l.id);
  }
  return out;
}

// longest path: from the finish activity back through driving predecessors → [ids], earliest first
export function longestPath(r0, endId) {
  const r = prep(r0);
  let cur = endId || finishActivity(r);
  const path = [], seen = new Set();
  while (cur && !seen.has(cur)) {
    seen.add(cur); path.push(cur);
    const dp = drivingPreds(r, cur);
    // several drivers: follow the one that finishes latest (ties → first listed)
    cur = dp.sort((x, y) => (r.cpm.EF[y] - r.cpm.EF[x]))[0] || null;
  }
  return path.reverse();
}

const chip = (r, id) => ({ id, name: (r.byId.get(id) || {}).name || id, ef: finishIso(r, id), tf: tfWd(r, id) });

// before/after longest path of one window, chips classed entered / left / renumbered / completed
export function windowPaths(A0, B0) {
  const A = prep(A0), B = prep(B0), m = matchActivities(A, B);
  const ab = new Map(m.pairs), ba = new Map(m.pairs.map(([x, y]) => [y, x]));
  const pa = longestPath(A), pb = longestPath(B);
  const inA = new Set(pa), inB = new Set(pb);
  const before = pa.map(x => {
    const y = ab.get(x), b = y && B.byId.get(y);
    return { ...chip(A, x), cls: b && isDone(b) ? 'done' : !y || !inB.has(y) ? 'out' : '', now: y || null, tfNow: y ? tfWd(B, y) : null };
  });
  const after = pb.map(y => {
    const x = ba.get(y);
    return { ...chip(B, y), was: x && x !== y ? x : null, cls: x && x !== y ? 'ren' : !x || !inA.has(x) ? 'in' : '' };
  });
  const entered = after.filter(c => c.cls === 'in'), left = before.filter(c => c.cls === 'out'), done = before.filter(c => c.cls === 'done'), ren = after.filter(c => c.cls === 'ren');
  return { mip: MIP_WINDOW, A: A.label, B: B.label, before, after, entered, left, done, ren, volatility: [entered.length + left.length, before.length] };
}

// contract milestones: the EoT register's rows plus milestones flagged in the Data tab
// (activity.contract + activity.contractDate 'YYYY-MM-DD') whose activity the register does not already name
export function contractMilestones(register, project) {
  const reg = (register && register.milestones) || [], named = new Set(reg.map(ms => ms.act).filter(Boolean));
  const flagged = ((project && project.activities) || []).filter(a => a.contract && a.contractDate && !named.has(a.id))
    .map(a => ({ id: a.id, name: a.name, act: a.id, contract: a.contractDate, fromData: true }));
  return reg.concat(flagged);
}

// float erosion per contract milestone: TF = working days from forecast finish to the typed contract date
export function floatErosion(A0, B0, register) {
  const A = prep(A0), B = prep(B0), m = matchActivities(A, B), ba = new Map(m.pairs.map(([x, y]) => [y, x]));
  return contractMilestones(register, B.project).filter(ms => ms.act && ms.contract && B.byId.has(ms.act)).map(ms => {
    const x = ba.get(ms.act), finA = x ? finishIso(A, x) : null, finB = finishIso(B, ms.act);
    const tfA = finA ? wdDiff(B, finA, ms.contract) : null, tfB = wdDiff(B, finB, ms.contract);
    return { id: ms.id, act: ms.act, name: ms.name, contract: ms.contract, finA, tfA, finB, tfB, erosion: tfA == null ? null : tfB - tfA };
  });
}

// per-milestone float trend: working days from each version's forecast finish to the contract date, oldest first.
// null where the milestone's activity is not in that version.
export function floatTrend(revs0, register) {
  const revs = revs0.map(prep);
  return contractMilestones(register, revs.length ? revs[revs.length - 1].project : null).filter(ms => ms.act && ms.contract).map(ms => ({
    id: ms.id, act: ms.act, name: ms.name,
    points: revs.map(r => ({ label: r.label, tf: r.byId.has(ms.act) ? wdDiff(r, finishIso(r, ms.act), ms.contract) : null })),
  }));
}

// concurrency flag: events of different parties (employer / contractor) that reach the longest path
// before or after, overlapping each other inside the window. A flag for review, never a finding.
export function concurrency(A0, B0, events, paths) {
  const A = prep(A0), B = prep(B0), p = paths || windowPaths(A, B);
  const from = dataDateIso(A), to = dataDateIso(B);
  const onPath = new Set([...p.before.map(c => c.id), ...p.before.map(c => c.now).filter(Boolean), ...p.after.map(c => c.id)]);
  const hits = (events || []).filter(ev => ev.via && onPath.has(ev.via) && (ev.tag === 'employer' || ev.tag === 'contractor')
    && (ev.from || ev.date) <= to && (ev.to || ev.from || ev.date) >= from);
  const tags = new Set(hits.map(e => e.tag));
  if (tags.size < 2) return { flag: false, events: hits };
  const s = hits.map(e => e.from || e.date).sort().pop(), f = hits.map(e => e.to || e.from || e.date).sort()[0];
  return { flag: true, wording: CONCURRENCY_WORDING, note: CONCURRENCY_NOTE, events: hits, overlap: s <= f ? [s, f] : null, from, to };
}

// T-32-04 · delay list of one window: every event whose dates overlap the window, whatever its party tag,
// date order; onPath = its via activity is on the longest path before or after (the concurrency test uses these)
export function windowEvents(A0, B0, events, paths) {
  const A = prep(A0), B = prep(B0), p = paths || windowPaths(A, B), from = dataDateIso(A), to = dataDateIso(B);
  const path = new Set([...p.before.map(c => c.id), ...p.before.map(c => c.now).filter(Boolean), ...p.after.map(c => c.id)]);
  return (events || []).filter(ev => (ev.from || ev.date) <= to && (ev.to || ev.from || ev.date) >= from)
    .map(ev => ({ ...ev, onPath: !!(ev.via && path.has(ev.via)) }))
    .sort((x, y) => String(x.from || x.date).localeCompare(String(y.from || y.date)) || String(x.id).localeCompare(String(y.id)));
}

// every consecutive window: finish movement of the latest revision's finish activity (wd)
// versions are taken in data-date order (stable), so a version saved out of order still lands in its own window
export function windowList(revs0) {
  const revs = revs0.map(prep).map((r, i) => [dataDateIso(r), i, r]).sort((x, y) => x[0].localeCompare(y[0]) || x[1] - y[1]).map(x => x[2]), last = revs[revs.length - 1], fid = last ? finishActivity(last) : null;
  const out = [];
  for (let i = 1; i < revs.length; i++) {
    const A = revs[i - 1], B = revs[i], m = matchActivities(A, B), ba = new Map(m.pairs.map(([x, y]) => [y, x]));
    const idB = B.byId.has(fid) ? fid : finishActivity(B), idA = ba.get(idB);
    const fA = idA ? finishIso(A, idA) : null, fB = finishIso(B, idB);
    out.push({ n: i, label: 'W' + i, A, B, finishId: idB, fA, fB, dF: fA && fB ? wdDiff(B, fA, fB) : null, dd: dataDateIso(B) });
  }
  return out;
}
