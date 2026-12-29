import { resolveEventVias as evVias, resolveEventSpan, computeWindowAttribution } from './windowAttribution.ts';
// F14 · Update window analysis (MIP 3.3): longest path before/after, milestone float erosion
// against typed contract dates, and a concurrency flag from tagged delay events (flag only).
import * as E from '../../engine/engine.js';
import { prep, finishIso, dataDateIso, tfWd, wdDiff, finishActivity, isLOE, isDone } from './rev.ts';
import { matchActivities } from './diff.ts';
import { wasmForensicsWindowsLongestPath } from '../../engine/analysisWasmBridge.ts';

export const MIP_WINDOW = 'MIP 3.3';
export const CONCURRENCY_WORDING = 'Concurrency · flag · for review';
export const CONCURRENCY_NOTE = 'This is a flag, not a finding. It does not state responsibility or apportion days; review it against the event log.';

const calOf = (p: any = undefined, a: any = undefined) => p.calendars[(a && a.cal) || p.defaultCal] || p.calendars[p.defaultCal];
// same rule as the engine's forward pass (impliedStart), rebuilt from its exported helpers
function implied(p: any = undefined, pred: any = undefined, link: any = undefined, succ: any = undefined, c: any = undefined, dSucc: any = undefined) {
  const cp = calOf(p, pred), cs = calOf(p, succ), lag = link.lag || 0;
  switch (link.type || 'FS') {
    case 'SS': return E.advanceWork(cp, c.ES[pred.id], lag);
    case 'FF': return E.minStartForFinish(cs, E.advanceWork(cp, c.EF[pred.id], lag), dSucc);
    case 'SF': return E.minStartForFinish(cs, E.advanceWork(cp, c.ES[pred.id], lag), dSucc);
    default: return E.advanceWork(cp, c.EF[pred.id], lag);
  }
}

// driving predecessors of `id` on remaining work (completed and LOE predecessors never drive)
export function drivingPreds(r0: any = undefined, id: any = undefined): any {
  const r = prep(r0), a = r.byId.get(id), c = r.cpm;
  if (!a || isDone(a) || isLOE(a)) return [];
  const active = a.status === 'Active';
  const st = active ? c.RS[id] : c.ES[id], d = active ? c.REM[id] : a.dur;
  const out: any[] = [];
  for (const l of a.preds || []) {
    const pa = r.byId.get(l.id);
    if (!pa || isDone(pa) || isLOE(pa)) continue;
    if (implied(r.project, pa, l, a, c, d) >= st) out.push(l.id);
  }
  return out;
}

// longest path: from the finish activity back through driving predecessors → [ids], earliest first
export function longestPath(r0: any = undefined, endId: any = undefined): any {
  const r = prep(r0);
  const startId = endId || finishActivity(r);
  const acts = r.project.activities || [];
  const n = acts.length;
  if (n > 0 && startId != null) {
    const idToIdx = new Map<string, number>();
    const skip = new Uint8Array(n), stArr = new Float64Array(n), efArr = new Float64Array(n);
    const c = r.cpm;
    for (let i = 0; i < n; i++) {
      const a = acts[i];
      idToIdx.set(a.id, i);
      skip[i] = isDone(a) || isLOE(a) ? 1 : 0;
      const active = a.status === 'Active';
      stArr[i] = active ? (c.RS[a.id] ?? 0) : (c.ES[a.id] ?? 0);
      efArr[i] = c.EF[a.id] ?? 0;
    }
    const endIdx = idToIdx.get(startId);
    if (endIdx != null) {
      const predOff = new Uint32Array(n + 1);
      const pIdx: number[] = [], pImp: number[] = [];
      for (let i = 0; i < n; i++) {
        predOff[i] = pIdx.length;
        const a = acts[i];
        if (skip[i]) continue;
        const d = a.status === 'Active' ? c.REM[a.id] : a.dur;
        for (const l of a.preds || []) {
          const pi = idToIdx.get(l.id);
          if (pi == null || skip[pi]) continue;
          pIdx.push(pi);
          pImp.push(implied(r.project, acts[pi], l, a, c, d));
        }
      }
      predOff[n] = pIdx.length;
      const w = wasmForensicsWindowsLongestPath(skip, stArr, efArr, predOff, Uint32Array.from(pIdx), Float64Array.from(pImp), endIdx);
      if (w) return Array.from(w, (idx) => acts[idx].id);
    }
  }
  let cur = startId;
  const path: any[] = [], seen = new Set();
  while (cur && !seen.has(cur)) {
    seen.add(cur); path.push(cur);
    const dp = drivingPreds(r, cur);
    cur = dp.sort((x: any, y: any) => (r.cpm.EF[y] - r.cpm.EF[x]))[0] || null;
  }
  return path.reverse();
}

const chip = (r: any = undefined, id: any = undefined) => ({ id, name: (r.byId.get(id) || {}).name || id, ef: finishIso(r, id), tf: tfWd(r, id) });

// before/after longest path of one window, chips classed entered / left / renumbered / completed
export function windowPaths(A0: any = undefined, B0: any = undefined): any {
  const A = prep(A0), B = prep(B0), m = matchActivities(A, B);
  const ab = new Map(m.pairs), ba = new Map(m.pairs.map(([x, y]: any = undefined) => [y, x]));
  const pa = longestPath(A), pb = longestPath(B);
  const inA = new Set(pa), inB = new Set(pb);
  const before = pa.map((x: any = undefined) => {
    const y = ab.get(x), b = y && B.byId.get(y);
    return { ...chip(A, x), cls: b && isDone(b) ? 'done' : !y || !inB.has(y) ? 'out' : '', now: y || null, tfNow: y ? tfWd(B, y) : null };
  });
  const after = pb.map((y: any = undefined) => {
    const x = ba.get(y);
    return { ...chip(B, y), was: x && x !== y ? x : null, cls: x && x !== y ? 'ren' : !x || !inA.has(x) ? 'in' : '' };
  });
  const entered = after.filter((c: any = undefined) => c.cls === 'in'), left = before.filter((c: any = undefined) => c.cls === 'out'), done = before.filter((c: any = undefined) => c.cls === 'done'), ren = after.filter((c: any = undefined) => c.cls === 'ren');
  return { mip: MIP_WINDOW, A: A.label, B: B.label, before, after, entered, left, done, ren, volatility: [entered.length + left.length, before.length] };
}

// contract milestones: the EoT register's rows plus milestones flagged in the Data tab
// (activity.contract + activity.contractDate 'YYYY-MM-DD') whose activity the register does not already name
export function contractMilestones(register: any = undefined, project: any = undefined): any {
  const reg = (register && register.milestones) || [], named = new Set(reg.map((ms: any = undefined) => ms.act).filter(Boolean));
  const flagged = ((project && project.activities) || []).filter((a: any = undefined) => a.contract && a.contractDate && !named.has(a.id))
    .map((a: any = undefined) => ({ id: a.id, name: a.name, act: a.id, contract: a.contractDate, fromData: true }));
  return reg.concat(flagged);
}

// float erosion per contract milestone: TF = working days from forecast finish to the typed contract date
export function floatErosion(A0: any = undefined, B0: any = undefined, register: any = undefined): any {
  const A = prep(A0), B = prep(B0), m = matchActivities(A, B), ba = new Map(m.pairs.map(([x, y]: any = undefined) => [y, x]));
  return contractMilestones(register, B.project).filter((ms: any = undefined) => ms.act && ms.contract && B.byId.has(ms.act)).map((ms: any = undefined) => {
    const x = ba.get(ms.act), finA = x ? finishIso(A, x) : null, finB = finishIso(B, ms.act);
    const tfA = finA ? wdDiff(B, finA, ms.contract) : null, tfB = wdDiff(B, finB, ms.contract);
    return { id: ms.id, act: ms.act, name: ms.name, contract: ms.contract, finA, tfA, finB, tfB, erosion: tfA == null || tfB == null ? null : tfB - tfA };
  });
}

// per-milestone float trend: working days from each version's forecast finish to the contract date, oldest first.
// null where the milestone's activity is not in that version.
export function floatTrend(revs0: any = undefined, register: any = undefined): any {
  const revs = revs0.map(prep);
  return contractMilestones(register, revs.length ? revs[revs.length - 1].project : null).filter((ms: any = undefined) => ms.act && ms.contract).map((ms: any = undefined) => ({
    id: ms.id, act: ms.act, name: ms.name,
    points: revs.map((r: any = undefined) => ({ label: r.label, tf: r.byId.has(ms.act) ? wdDiff(r, finishIso(r, ms.act), ms.contract) : null })),
  }));
}

// concurrency flag: events of different parties (employer / contractor) that reach the longest path
// before or after, overlapping each other inside the window. A flag for review, never a finding.
export function concurrency(A0: any = undefined, B0: any = undefined, events: any = undefined, paths: any = undefined): any {
  const A = prep(A0), B = prep(B0), p = paths || windowPaths(A, B);
  const from = dataDateIso(A), to = dataDateIso(B);
  const row = computeWindowAttribution([A, B], events).windows[0];
  const hits = windowEvents(A, B, events, p).filter((e: any = undefined) => e.onPath && (e.tag === 'employer' || e.tag === 'contractor'));
  if (!row.concurrencyFlag) return { flag: false, events: hits };
  return { flag: true, wording: CONCURRENCY_WORDING, note: CONCURRENCY_NOTE, events: hits, overlap: [row.overlapFrom, row.overlapTo], from, to };
}

// T-32-04 · delay list of one window: every event whose dates overlap the window, whatever its party tag,
// date order; onPath = its via activity is on the longest path before or after (the concurrency test uses these)
export function windowEvents(A0: any = undefined, B0: any = undefined, events: any = undefined, paths: any = undefined): any {
  const A = prep(A0), B = prep(B0), p = paths || windowPaths(A, B), from = dataDateIso(A), to = dataDateIso(B);
  const path = new Set([...p.before.map((c: any = undefined) => c.id), ...p.before.map((c: any = undefined) => c.now).filter(Boolean), ...p.after.map((c: any = undefined) => c.id)]);
  return (events || []).filter((ev: any = undefined) => { const [s, e] = resolveEventSpan(ev, B) || []; return s && e && s <= to && e >= from; })
    .map((ev: any = undefined) => { const vias = evVias(ev); return { ...ev, via: ev.via || vias[0] || '', onPath: vias.some((v: any = undefined) => path.has(v)) }; })
    .sort((x: any, y: any) => String(x.from || x.date).localeCompare(String(y.from || y.date)) || String(x.id).localeCompare(String(y.id)));
}

// every consecutive window: finish movement of the latest revision's finish activity (wd)
// versions are taken in data-date order (stable), so a version saved out of order still lands in its own window
export function windowList(revs0: any = undefined): any {
  const revs = revs0.map(prep).map((r: any = undefined, i: any = undefined) => [dataDateIso(r), i, r]).sort((x: any, y: any) => x[0].localeCompare(y[0]) || x[1] - y[1]).map((x: any = undefined) => x[2]), last = revs[revs.length - 1], fid = last ? finishActivity(last) : null;
  const out: any[] = [];
  for (let i = 1; i < revs.length; i++) {
    const A = revs[i - 1], B = revs[i], m = matchActivities(A, B), ba = new Map(m.pairs.map(([x, y]: any = undefined) => [y, x]));
    const idB = B.byId.has(fid) ? fid : finishActivity(B), idA = ba.get(idB);
    const fA = idA ? finishIso(A, idA) : null, fB = finishIso(B, idB);
    out.push({ n: i, label: 'W' + i, A, B, finishId: idB, fA, fB, dF: fA && fB ? wdDiff(B, fA, fB) : null, dd: dataDateIso(B) });
  }
  return out;
}
