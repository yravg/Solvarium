// W-69 / PRT-001: materials and financing shared across the members of a programme. Two violation finders for constrain.js `delayToFit` (the loop
// F68 / F64 run on one project: find the first broken moment, delay the activity that causes it with SNET, solve again), run on the MERGED network
// of portfolioActivity.js, so the whole programme draws on one stock and one funding line. A member is only read: its materials (ext.F59), cost model
// (ext.F32) and funding (ext.F64) are evaluated on its own activities at the dates the merged plan gives them.
// ASSUMED (the Spider portfolio docs name "levelling of resources, supply and finance" but give no numbers; the PORTFOLIO option is greyed in the probes):
//   - materials with the same code (any letter case, as one project compares them) are one stock; its opening quantity is the largest a member declares (like a resource pool's capacity), deliveries add up;
//   - the funding line is the sum of every member's tranches and periodic limit; expense counts the cost components flagged use-in-scheduling (as F64 does);
//   - when activities of several projects cause the same shortage the one of the lowest-priority project waits first (within a project the latest start); with no funding declared anywhere there is no constraint.
import { makeCtx } from './ctx.js';
import { normalizeMaterials, consumptionEvents, balanceSteps } from './materials.js';
import { normalizeModel, calcModel } from './costModel.js';
import { normalizeFunding, fundingSchedule } from './finance.ts';
import { isMovable } from './constrain.ts';
import { isoOf } from './portfolio.ts';

export interface SharedPart {
  id: string;
  project: {
    activities: Array<{ id: string; [key: string]: unknown }>;
    startDate?: string;
    ext?: { F59?: unknown; F32?: unknown; F64?: unknown; [key: string]: unknown };
    [key: string]: unknown;
  };
  start: number;
  off: number;
  rank: number;
}

export interface SharedViolationFlags {
  materials?: boolean;
  financing?: boolean;
  horizon: number;
}

export interface SharedViolationContext {
  cpm: { S: Record<string, number>; F: Record<string, number> };
  byId: Map<string, unknown>;
}

export interface SharedViolationResult {
  key: string;
  day: number;
  culprit: string | null;
  text: string;
  minShift: number;
  unresolved?: boolean;
  reason?: string;
}

/** the member's own project on days relative to its own start, as the merged schedule places its activities (ids are `member/id`, `off` = days between the programme base and the member start) */
function viewOf(p: SharedPart, cpm: { S: Record<string, number>; F: Record<string, number> }): unknown {
  const S: Record<string, number> = {}, F: Record<string, number> = {};
  for (const a of p.project.activities) { S[a.id] = cpm.S[p.id + '/' + a.id] - p.off; F[a.id] = cpm.F[p.id + '/' + a.id] - p.off; }
  return makeCtx(p.project, { ok: true, S, F, makespan: Math.max(0, ...Object.values(F)) }, p.project.startDate || '2024-07-15');
}

/** parts: [{ id, project, start (day number), off, rank }]; returns the `violation(ctx, skip)` delayToFit wants. flags: { materials, financing }, horizon = days of the merged grid */
export function sharedViolation(
  parts: SharedPart[],
  { materials, financing, horizon }: SharedViolationFlags,
): (ctx: SharedViolationContext, skip: Set<string>) => SharedViolationResult | null {
  const info = parts.map(p => {
    const e = p.project.ext || {};
    return {
      ...p,
      mats: normalizeMaterials(e.F59) as { materials: Array<{ id: string; code: string; name: string; opening?: number | string }> },
      cost: normalizeModel(e.F32, p.project) as { components: Array<{ id: string; sched?: boolean; funding?: boolean }> },
      fund: normalizeFunding(e.F64),
    };
  });
  const opening: Record<string, number> = {}; // material code -> largest opening declared
  for (const p of info) for (const m of p.mats.materials) { const k = String(m.code).toLowerCase(); opening[k] = Math.max(opening[k] || 0, +(m.opening || 0) || 0); }
  const funding: Array<{ day: number; amount: number }> = []; // [{ day, amount }] absolute day numbers
  if (financing) for (const p of info) for (const f of fundingSchedule(p.fund, isoOf(p.start), horizon) as Array<{ day: number; amount: number }>) funding.push({ day: p.start + f.day, amount: f.amount });
  funding.sort((a, b) => a.day - b.day);
  const rankOf = new Map(info.map(p => [p.id, p.rank]));
  // the lower-priority project (higher rank number) first, then latest start, then id
  const later = (ctx: SharedViolationContext) => (a: { act?: string | null; m: string }, b: { act?: string | null; m: string }): number =>
    (rankOf.get(b.m) || 0) - (rankOf.get(a.m) || 0) || (ctx.cpm.S[b.act || ''] || 0) - (ctx.cpm.S[a.act || ''] || 0) || ((a.act || '') < (b.act || '') ? -1 : 1);
  const pick = (ctx: SharedViolationContext, list: Array<{ act?: string | null; m: string }>): string | null => {
    const ids = [...new Set(list.sort(later(ctx)).map(x => x.act).filter((x): x is string => Boolean(x)))];
    return ids.find(id => isMovable(ctx.byId.get(id))) || ids[0] || null;
  };

  type ViewEntry = { p: (typeof info)[number]; ctx: unknown };
  const material = (ctx: SharedViolationContext, views: ViewEntry[], skip: Set<string>): SharedViolationResult | null => {
    const ev: Array<{ code: string; name: string; t: number; qty: number; act: string | undefined; m: string }> = [];
    for (const v of views) {
      const byMat = new Map(v.p.mats.materials.map(m => [m.id, m]));
      for (const e of consumptionEvents(v.p.mats, v.ctx) as Array<{ mat: string; t: number; qty: number; act?: string }>) {
        const m = byMat.get(e.mat);
        if (m) ev.push({ code: String(m.code).toLowerCase(), name: m.name, t: v.p.start + e.t, qty: e.qty, act: e.act ? v.p.id + '/' + e.act : undefined, m: v.p.id });
      }
    }
    for (const code of Object.keys(opening).sort()) {
      if (skip.has(code)) continue;
      const mine = ev.filter(e => e.code === code);
      const neg = (balanceSteps(mine, opening[code]) as Array<{ t: number; bal: number }>).find(s => s.bal < -1e-9);
      if (!neg) continue;
      const next = mine.filter(e => e.qty < 0 && e.t > neg.t).map(e => e.t).sort((a, b) => a - b)[0], name = (mine[0] || {}).name || code;
      const base = { key: code, day: neg.t, culprit: pick(ctx, mine.filter(e => e.qty > 0 && e.t <= neg.t)), text: name + ' goes negative' };
      return next == null ? { ...base, unresolved: true, reason: 'no further supply of ' + name + ' after ' + isoOf(neg.t), minShift: 0 } : { ...base, minShift: next - neg.t };
    }
    return null;
  };
  const finance = (ctx: SharedViolationContext, views: ViewEntry[], skip: Set<string>): SharedViolationResult | null => {
    if (skip.has('fund') || !funding.length) return null;
    const by = new Map<number, Array<{ act: string | undefined; amt: number; m: string }>>(); // absolute day -> [{ act, amt, m }]
    for (const v of views) {
      const use = new Set(v.p.cost.components.filter(c => c.sched && !c.funding).map(c => c.id));
      const calc = calcModel(v.p.cost, v.ctx, { materials: v.p.mats }) as { lines: Array<{ comp: string; act?: string; daily: Array<[number, number]> }> };
      for (const ln of calc.lines) {
        if (!use.has(ln.comp)) continue;
        for (const [t, amt] of ln.daily) if (amt > 0) { const d = v.p.start + t; const arr = by.get(d) || []; arr.push({ act: ln.act ? v.p.id + '/' + ln.act : undefined, amt, m: v.p.id }); by.set(d, arr); }
      }
    }
    let cum = 0;
    for (const t of [...by.keys()].sort((a, b) => a - b)) {
      cum += by.get(t)!.reduce((s, x) => s + x.amt, 0);
      const funded = funding.filter(f => f.day <= t).reduce((s, f) => s + f.amount, 0);
      if (cum <= funded + 0.005) continue;
      const culprit = pick(ctx, by.get(t)!), next = funding.find(f => f.day > t), base = { key: 'fund', day: t, culprit, text: 'cumulative expense passes cumulative funding' };
      if (!next) return { ...base, unresolved: true, reason: 'no funding after ' + isoOf(t), minShift: 0 };
      if (!culprit) return { ...base, unresolved: true, reason: 'nothing that can move carries cost on ' + isoOf(t), minShift: 0 };
      return { ...base, minShift: next.day - t };
    }
    return null;
  };
  return (ctx, skip) => {
    const views = info.map(p => ({ p, ctx: viewOf(p, ctx.cpm) }));
    return (materials && material(ctx, views, skip)) || (financing && finance(ctx, views, skip)) || null;
  };
}
