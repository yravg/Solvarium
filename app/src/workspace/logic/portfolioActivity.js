// W-69: portfolio levelling at ACTIVITY level (opt-in, prog.levelMode === 'activity'). The member projects are merged into one network
// (activity ids `member/id`, resources of the same id one pool with the largest declared capacity, scheduled cross-project links as
// precedence, a member's start date as SNET) and levelled with the AIRL serial scheme. The project priority is the first key of the
// priority list, so it acts as a phase priority between activities of different projects (Spider PRD 6.9). The members are only read.
// Reserves (prog.reserves[pool] = { member, units }): the other members see the pool less the held units, the holder sees all of it, and all of them together
// never pass the pool (a second pool `<id>~rsv` of capacity - units that only the other members' activities also draw on). prog.sharedMaterials /
// prog.sharedFinancing run the F68 / F64 delay-to-fit loop on the merged network (portfolioShared.js): one stock and one funding line for the programme.
// Assumptions (ponytail): calendars, horizon basis and weekday come from the earliest-starting member; link lags are taken as day-grid
// lags; a member with progress (data date) is refused.
import { airl, makeOrder, makeCalendar } from '../../engine/engine.js';
import { dayNum, isoOf } from './portfolio.js';
import { delayToFit } from './constrain.js';
import { sharedViolation } from './portfolioShared.js';

const DAY_SHIFT = (c, n) => (c && Number.isFinite(c.day) ? { ...c, day: c.day + n } : c);

export function activityLevel(prog, projects) {
  const ms = prog.members.filter(m => projects[m.id]);
  if (ms.length !== prog.members.length) return { ok: false, error: 'a member has no project to level' };
  if (ms.some(m => (projects[m.id].dataDate | 0) > 0)) return { ok: false, error: 'activity levelling needs members without progress (data date 0)' };
  const start = (m) => dayNum(projects[m.id].startDate || '2024-07-15');
  const base = Math.min(...ms.map(start)), baseM = ms.find(m => start(m) === base), bp = projects[baseM.id];
  const maxOff = Math.max(...ms.map(m => start(m) - base)), H = ms.reduce((s, m) => s + projects[m.id].horizon, 0) + maxOff;
  const calendars = Object.fromEntries(Object.entries(bp.calendars).map(([id, c]) => [id, makeCalendar(id, c.name, c.week, c.day0, H, { nonWorkDays: c.exceptions, workDays: c.workExceptions })]));
  const resources = {}, rank = {}, acts = [];
  for (const m of ms) {
    const p = projects[m.id], off = start(m) - base, id = (a) => m.id + '/' + a;
    rank[m.id] = prog.priority[m.id] == null ? 1e9 : prog.priority[m.id];
    for (const r of p.resources || []) resources[r.id] = resources[r.id] ? { ...resources[r.id], cap: Math.max(resources[r.id].cap, r.cap) } : { ...r };
    for (const a of p.activities) {
      const ex = a.cstr ? DAY_SHIFT(a.cstr, off) : null;
      acts.push({ ...a, id: id(a.id), preds: a.preds.map(q => ({ ...q, id: id(q.id) })), cstr: ex || (off ? { type: 'SNET', day: off } : a.cstr), cstr2: a.cstr2 ? DAY_SHIFT(a.cstr2, off) : a.cstr2, member: m.id });
    }
  }
  for (const [pool, h] of Object.entries(prog.reserves || {})) {
    const r = resources[pool]; if (!r || !(h.member in rank)) continue;
    const ph = pool + '~rsv'; resources[ph] = { id: ph, name: ph, cap: Math.max(0, r.cap - h.units), rate: 0, phantom: true };
    for (const a of acts) if (a.member !== h.member && a.req && a.req[pool] > 0) a.req = { ...a.req, [ph]: a.req[pool] };
  }
  const byId = new Map(acts.map(a => [a.id, a]));
  for (const l of prog.links.filter(x => x.kind !== 'carried')) {
    const to = byId.get(l.to.member + '/' + l.to.activity); if (to) to.preds.push({ id: l.from.member + '/' + l.from.activity, type: l.type, lag: l.lag | 0 });
  }
  const merged = { ...bp, horizon: H, calendars, resources: Object.values(resources), activities: acts, startDate: isoOf(base), dataDate: 0 };
  const order = makeOrder(merged, 'LST'), pos = new Map(order.map((id, i) => [id, i]));
  order.sort((a, b) => rank[byId.get(a).member] - rank[byId.get(b).member] || pos.get(a) - pos.get(b));
  let res, fit = null;
  if (prog.sharedMaterials || prog.sharedFinancing) {
    const parts = ms.map(m => ({ id: m.id, project: projects[m.id], start: start(m), off: start(m) - base, rank: rank[m.id] }));
    const out = delayToFit({ E: { solveCPM: (p) => airl(p, order) }, project: merged, startIso: isoOf(base), violation: sharedViolation(parts, { materials: !!prog.sharedMaterials, financing: !!prog.sharedFinancing, horizon: H }) });
    if (!out.ok) return { ok: false, error: out.error };
    res = out.cpm; fit = { delays: out.delays.map(({ act, from, to }) => ({ act, from, to })), unresolved: out.unresolved.map(({ text, reason }) => ({ text, reason })), incomplete: out.incomplete };
  } else res = airl(merged, order);
  if (!res || res.ok === false) return { ok: false, error: (res && res.error) || 'the merged network has a logic loop' };
  const dates = {}, placements = [];
  for (const m of ms) {
    const mine = acts.filter(a => a.member === m.id), s = Math.min(...mine.map(a => res.S[a.id])), f = Math.max(...mine.map(a => res.F[a.id]));
    dates[m.id] = { offset: s - (start(m) - base), start: isoOf(base + s), finish: isoOf(base + Math.max(s, f - 1)) };
    placements.push({ member: m.id, start: dates[m.id].start, finish: dates[m.id].finish });
  }
  let over = 0;
  for (const r of merged.resources) { if (r.phantom) continue; const u = res.usage[r.id] || []; for (let t = 0; t < u.length; t++) if (u[t] > r.cap + 1e-9) over++; }
  return { ok: true, dates, placements, over, S: res.S, F: res.F, ...(fit ? { fit } : {}) };
}
