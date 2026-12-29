// Intelligent Scheduling S7 (docs/roadmap/intelligent-scheduling.md; PRD rev B SOLIS-070, 8.7; board IS13). Pure. Levels a date range for a subset of
// resources (each with its own limit) and a subset of tasks, by delay (a Start-no-earlier-than constraint after the overloaded day) or by stretch
// (the task's rate goes down and its duration up, so its work stays: dur' = ceil(dur x u / u')). A delayed task waits until a unit frees (the earliest
// finish of another task holding the resource that day). Every step re-solves the CPM with the engine
// (engine.js is not changed), so links always hold. Deterministic: the first overloaded working day, then the candidate with the most total float,
// then the latest start, then the last id.
//   usage(project, cpm, rid, t) -> units of resource rid in use on day t (working days of each task's calendar)
//   peaks(project, cpm, limits, from, to) -> { rid: peak units in [from, to) }
//   levelRange(project, { from, to, limits: { rid: max }, ids: [id] | null, mode: 'delay' | 'stretch', maxSteps }) ->
//     { ok, project, cpm, delayed: [{ id, from, to }], stretched: [{ id, dur, dur2, units, units2 }], before, after, unresolved: [{ rid, t }], steps }
// ASSUMED: "frozen" = never picked by the leveller: tasks outside the range (start before `from` or at / after `to`), outside the task subset, or with
// two constraints already; their dates still follow the logic of a task the leveller moved. A stretch that would need fewer than 1 unit delays instead.
import { solveCPM } from '../../engine/engine.js';
import { wasmGenLevelRangePeaks } from '../../engine/analysisWasmBridge.ts';

const S = (cpm: any = undefined, id: any = undefined) => (cpm.S && cpm.S[id] != null ? cpm.S[id] : cpm.ES[id]), F = (cpm: any = undefined, id: any = undefined) => (cpm.F && cpm.F[id] != null ? cpm.F[id] : cpm.EF[id]);
const works = (project: any = undefined, a: any = undefined, t: any = undefined) => { const c = project.calendars[a.cal || project.defaultCal]; return !c || !c.isWork || !!c.isWork[t]; };

export function usage(project: any = undefined, cpm: any = undefined, rid: any = undefined, t: any = undefined): any {
  let u = 0;
  for (const a of project.activities) { const n = +((a.req || {})[rid]) || 0; if (n && S(cpm, a.id) <= t && t < F(cpm, a.id) && works(project, a, t)) u += n; }
  return u;
}

export function peaks(project: any = undefined, cpm: any = undefined, limits: any = undefined, from: any = undefined, to: any = undefined): any {
  const rids = Object.keys(limits);
  const acts = project.activities || [];
  if (rids.length && to > from && acts.length) {
    const na = acts.length, nr = rids.length;
    const actS = new Int32Array(na), actF = new Int32Array(na), actCal = new Uint32Array(na);
    const calKeys: string[] = [];
    const calIdx = new Map<string, number>();
    const calList: Uint8Array[] = [];
    for (let i = 0; i < na; i++) {
      const a = acts[i];
      actS[i] = S(cpm, a.id) | 0;
      actF[i] = F(cpm, a.id) | 0;
      const ck = a.cal || project.defaultCal;
      const c = project.calendars && project.calendars[ck];
      if (c && c.isWork) {
        let ci = calIdx.get(ck);
        if (ci == null) {
          ci = calKeys.length; calKeys.push(ck); calIdx.set(ck, ci);
          const arr = new Uint8Array(c.isWork.length);
          for (let d = 0; d < c.isWork.length; d++) arr[d] = c.isWork[d] ? 1 : 0;
          calList.push(arr);
        }
        actCal[i] = ci;
      } else {
        actCal[i] = 0xffffffff;
      }
    }
    const calOff = new Uint32Array(calList.length + 1);
    let totW = 0;
    for (let i = 0; i < calList.length; i++) { calOff[i] = totW; totW += calList[i].length; }
    calOff[calList.length] = totW;
    const calWork = new Uint8Array(totW);
    for (let i = 0; i < calList.length; i++) calWork.set(calList[i], calOff[i]);
    const reqFlat = new Float64Array(na * nr);
    const limArr = new Float64Array(nr);
    for (let r = 0; r < nr; r++) limArr[r] = +limits[rids[r]] || 0;
    for (let i = 0; i < na; i++) {
      const rq = acts[i].req || {};
      for (let r = 0; r < nr; r++) reqFlat[i * nr + r] = +rq[rids[r]] || 0;
    }
    const w = wasmGenLevelRangePeaks(from | 0, to | 0, actS, actF, actCal, calOff, calWork, nr, reqFlat, limArr, new Uint8Array(0));
    if (w) {
      const out: Record<string, number> = {};
      for (let r = 0; r < nr; r++) out[rids[r]] = w[r];
      return out;
    }
  }
  const out: Record<string, any> = {};
  for (const rid of rids) { let m = 0; for (let t = from; t < to; t++) m = Math.max(m, usage(project, cpm, rid, t)); out[rid] = m; }
  return out;
}

const snet = (a: any = undefined, day: any = undefined) => {
  for (const k of ['cstr', 'cstr2']) {
    const c = a[k];
    if (!c || !c.type) return { ...a, [k]: { type: 'SNET', day } };
    if (c.type === 'SNET') return { ...a, [k]: { ...c, day: Math.max(c.day, day) } };
  }
  return null;
};

export function levelRange(project: any = undefined, { from = 0, to, limits = {}, ids = null, mode = 'delay', maxSteps }: any = {}) {
  let p = project, cpm = solveCPM(p);
  if (!cpm.ok) return { ok: false, error: cpm.error || 'the schedule does not solve' };
  const end = to ?? Math.max(...(Object.values(cpm.F || cpm.EF) as number[])), want = ids ? new Set(ids) : null, rids = Object.keys(limits);
  const before = peaks(p, cpm, limits, from, end), delayed = new Map(), stretched = [], unresolved = [], skip = new Set(), start0 = { ...(cpm.S || cpm.ES) };
  const cap = maxSteps || 50 + 20 * p.activities.length;
  let steps = 0;
  while (steps < cap) {
    let hit: any = null;
    for (let t = from; t < end && !hit; t++) for (const rid of rids) { if (skip.has(rid + '@' + t)) continue; const u = usage(p, cpm, rid, t); if (u > limits[rid]) { hit = { rid, t, excess: u - limits[rid] }; break; } }
    if (!hit) break;
    steps++;
    const { rid, t, excess } = hit;
    const holders = p.activities.filter((a: any = undefined) => +((a.req || {})[rid]) > 0 && S(cpm, a.id) <= t && t < F(cpm, a.id) && works(p, a, t));
    const cand = holders.filter((a: any = undefined) => S(cpm, a.id) >= from && S(cpm, a.id) < end && (!want || want.has(a.id)))
      .sort((x: any, y: any) => ((cpm.TF || {})[y.id] ?? 0) - ((cpm.TF || {})[x.id] ?? 0) || S(cpm, y.id) - S(cpm, x.id) || (x.id < y.id ? 1 : -1));
    let next = null, note = null;
    for (const a of cand) {
      const u = +a.req[rid];
      if (mode === 'stretch' && u - excess >= 1) {
        const u2 = u - excess, dur2 = Math.ceil((a.dur * u) / u2 - 1e-9);
        next = p.activities.map((x: any = undefined) => (x.id === a.id ? { ...x, dur: dur2, req: { ...x.req, [rid]: u2 } } : x)); note = { kind: 's', v: { id: a.id, dur: a.dur, dur2, units: u, units2: u2 } }; break;
      }
      // delay until a unit frees: the earliest finish among the other tasks holding the resource that day (at least the next day)
      const free = holders.filter((x: any = undefined) => x !== a).map((x: any = undefined) => F(cpm, x.id)).filter((f: any = undefined) => f > t);
      const b = snet(a, free.length ? Math.min(...free) : t + 1);
      if (b) { next = p.activities.map((x: any = undefined) => (x.id === a.id ? b : x)); note = { kind: 'd', id: a.id }; break; }
    }
    if (!next) { unresolved.push({ rid, t }); skip.add(rid + '@' + t); continue; }
    const q = { ...p, activities: next }, c2 = solveCPM(q);
    if (!c2.ok) { unresolved.push({ rid, t }); skip.add(rid + '@' + t); continue; }
    p = q; cpm = c2;
    if (note && note.kind === 's') stretched.push(note.v); else if (note) delayed.set(note.id, true);
  }
  const s1 = cpm.S || cpm.ES;
  return { ok: true, project: p, cpm, steps, unresolved, before, after: peaks(p, cpm, limits, from, end), stretched,
    delayed: [...delayed.keys()].map((id: any = undefined) => ({ id, from: start0[id], to: s1[id] })) };
}
