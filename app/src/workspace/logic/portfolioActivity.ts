// W-69: portfolio levelling at ACTIVITY level (opt-in, prog.levelMode === 'activity'). The member projects are merged into one network
// (activity ids `member/id`, resources of the same id one pool with the largest declared capacity, scheduled cross-project links as
// precedence, a member's start date as SNET) and levelled with the AIRL serial scheme. The project priority is the first key of the
// priority list, so it acts as a phase priority between activities of different projects (Spider PRD 6.9). The members are only read.
// Reserves (prog.reserves[pool] = { member, units }): the other members see the pool less the held units, the holder sees all of it, and all of them together
// never pass the pool (a second pool `<id>~rsv` of capacity - units that only the other members' activities also draw on). prog.sharedMaterials /
// prog.sharedFinancing run the F68 / F64 delay-to-fit loop on the merged network (portfolioShared.js): one stock and one funding line for the programme.
// Assumptions (ponytail): the programme grid starts at the earliest member's start date and the defaults of the merged project come from it; link lags are taken as day-grid
// lags; a member with progress (data date) is refused.
import { airl, makeOrder, makeCalendar } from '../../engine/engine.js';
import { dayNum, isoOf } from './portfolio.js';
import { delayToFit } from './constrain.ts';
import { sharedViolation } from './portfolioShared.ts';

export interface MemberDatePlacement {
  offset: number;
  start: string;
  finish: string;
}

export type ActivityLevelResult =
  | { ok: false; error: string }
  | {
      ok: true;
      dates: Record<string, MemberDatePlacement>;
      placements: Array<{ member: string; start: string; finish: string }>;
      over: number;
      overBy: Record<string, number>;
      S: Record<string, number>;
      F: Record<string, number>;
      base: number;
      fit?: { delays: Array<{ act: string; from: number; to: number }>; unresolved: Array<{ text: string; reason: string }>; incomplete: boolean };
    };

const DAY_SHIFT = (c: any, n: number): any => (c && Number.isFinite(c.day) ? { ...c, day: c.day + n } : c);

export function activityLevel(prog: any, projects: Record<string, any>): any {
  const ms: any[] = prog.members.filter((m: any) => projects[m.id]);
  if (ms.length !== prog.members.length) return { ok: false, error: 'a member has no project to level' };
  if (ms.some(m => (projects[m.id].dataDate | 0) > 0)) return { ok: false, error: 'activity levelling needs members without progress (data date 0)' };
  const start = (m: any): number => dayNum(projects[m.id].startDate || '2024-07-15');
  const base = Math.min(...ms.map(start)), baseM = ms.find(m => start(m) === base), bp = projects[baseM.id];
  const maxOff = Math.max(...ms.map(m => start(m) - base)), H = ms.reduce((s, m) => s + projects[m.id].horizon, 0) + maxOff;
  const calendars: Record<string, any> = {}, resources: Record<string, any> = {}, rank: Record<string, number> = {}, acts: any[] = [];
  for (const m of ms) {
    const p = projects[m.id], off = start(m) - base, id = (a: string): string => m.id + '/' + a;
    const shift = (l?: number[]): number[] => (l || []).map(t => t + off);
    // each member keeps its own calendars (ids `member/id`), moved to the programme grid: weekday of base day 0, exceptions shifted by the member offset
    for (const [cid, c] of Object.entries<any>(p.calendars || {})) calendars[id(cid)] = makeCalendar(id(cid), c.name, c.week, (((c.day0 - off) % 7) + 7) % 7, H, { nonWorkDays: shift(c.exceptions), workDays: shift(c.workExceptions) });
    const lost = p.activities.find((a: any) => !calendars[id(a.cal || p.defaultCal)]);
    if (lost) return { ok: false, error: 'activity ' + m.id + '/' + lost.id + ' uses calendar ' + (lost.cal || p.defaultCal) + ', which its project does not define' };
    rank[m.id] = prog.priority[m.id] == null ? 1e9 : prog.priority[m.id];
    for (const r of p.resources || []) resources[r.id] = resources[r.id] ? { ...resources[r.id], cap: Math.max(resources[r.id].cap, r.cap) } : { ...r };
    for (const a of p.activities) {
      const ex = a.cstr ? DAY_SHIFT(a.cstr, off) : null;
      acts.push({ ...a, id: id(a.id), cal: id(a.cal || p.defaultCal), preds: a.preds.map((q: any) => ({ ...q, id: id(q.id) })), cstr: ex || (off ? { type: 'SNET', day: off } : a.cstr), cstr2: a.cstr2 ? DAY_SHIFT(a.cstr2, off) : a.cstr2, member: m.id });
    }
  }
  for (const [pool, h] of Object.entries<any>(prog.reserves || {})) {
    const r = resources[pool]; if (!r || !(h.member in rank)) continue;
    const room = Math.max(0, r.cap - h.units), big = acts.find(a => a.member !== h.member && a.req && a.req[pool] > room);
    if (big) return { ok: false, error: 'the reserve of ' + h.units + ' ' + pool + ' leaves the other projects only ' + room + ', and ' + big.id + ' needs ' + big.req[pool] + ' (lower the reserve)' };
    const ph = pool + '~rsv'; resources[ph] = { id: ph, name: ph, cap: room, rate: 0, phantom: true };
    for (const a of acts) if (a.member !== h.member && a.req && a.req[pool] > 0) a.req = { ...a.req, [ph]: a.req[pool] };
  }
  const byId = new Map<string, any>(acts.map(a => [a.id, a]));
  for (const l of prog.links.filter((x: any) => x.kind !== 'carried')) {
    const to = byId.get(l.to.member + '/' + l.to.activity); if (to) to.preds.push({ id: l.from.member + '/' + l.from.activity, type: l.type, lag: l.lag | 0 });
  }
  const merged = { ...bp, horizon: H, defaultCal: baseM.id + '/' + bp.defaultCal, calendars, resources: Object.values(resources), activities: acts, startDate: isoOf(base), dataDate: 0 };
  const order: string[] = makeOrder(merged, 'LST'), pos = new Map<string, number>(order.map((id, i) => [id, i]));
  order.sort((a, b) => rank[byId.get(a).member] - rank[byId.get(b).member] || (pos.get(a)! - pos.get(b)!));
  let res: any, fit: { delays: Array<{ act: string; from: number; to: number }>; unresolved: Array<{ text: string; reason: string }>; incomplete: boolean } | null = null;
  if (prog.sharedMaterials || prog.sharedFinancing) {
    const parts = ms.map(m => ({ id: m.id, project: projects[m.id], start: start(m), off: start(m) - base, rank: rank[m.id] }));
    const out = delayToFit({ E: { solveCPM: (p: any) => airl(p, order) }, project: merged, startIso: isoOf(base), violation: sharedViolation(parts, { materials: !!prog.sharedMaterials, financing: !!prog.sharedFinancing, horizon: H }) });
    if (!out.ok) return { ok: false, error: out.error };
    res = out.cpm; fit = { delays: (out.delays || []).map(({ act, from, to }: any) => ({ act, from, to })), unresolved: (out.unresolved || []).map(({ text, reason }: any) => ({ text, reason })), incomplete: !!out.incomplete };
  } else res = airl(merged, order);
  if (!res || res.ok === false) return { ok: false, error: (res && res.error) || 'the merged network has a logic loop' };
  const dates: Record<string, MemberDatePlacement> = {}, placements: Array<{ member: string; start: string; finish: string }> = [];
  for (const m of ms) {
    const mine = acts.filter(a => a.member === m.id), s = Math.min(...mine.map(a => res.S[a.id])), f = Math.max(...mine.map(a => res.F[a.id]));
    dates[m.id] = { offset: s - (start(m) - base), start: isoOf(base + s), finish: isoOf(base + Math.max(s, f - 1)) };
    placements.push({ member: m.id, start: dates[m.id].start, finish: dates[m.id].finish });
  }
  let over = 0;
  const overBy: Record<string, number> = {}; // real pool -> days over its capacity on the merged plan (the F75 pool table shows these, not the whole-member profiles)
  for (const r of merged.resources) { if (r.phantom) continue; const u = res.usage[r.id] || []; overBy[r.id] = 0; for (let t = 0; t < u.length; t++) if (u[t] > r.cap + 1e-9) { over++; overBy[r.id]++; } }
  return { ok: true, dates, placements, over, overBy, S: res.S, F: res.F, base, ...(fit ? { fit } : {}) };
}
