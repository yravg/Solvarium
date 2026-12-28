// Review F58 step B: a Monte Carlo iteration levelled by the Spider RSC kernel, for Spider projects only. Call only: the kernel, engine.js and AIRL are
// untouched. Each iteration scales the Spider task durations by sampled / planned remaining working days and levels with solveSpiderLevel (the call
// runSpiderLevel makes), then maps the dates to the day grid the Monte Carlo reads (day index from the project start; F = the day after the finish).
//   spiderSamplerFor(project, startIso, levelOpts)  -> null (not a Spider project) | { ok: false, why: 'size' } (over SPIDER_RSC_MAX) | { ok: true, solve(ov) }
//   solve(ov)  ov = { activityId: remaining wd }  -> { ok, S, F, ES, EF ({ id: day }), critical: [ids] }
// F151: levelOpts is the project's saved Level options (the run on screen); without them the app defaults (levelOptions({})), so an untouched default run is unchanged.
// ASSUMED: critical = zero resource-constrained float (augTF), else zero float of the levelled run.
import { networkFromSpider } from '../parity/network.js';
import { readSpiderResourceModel } from '../parity/spiderRsc.js';
import { solveSpiderLevel, levelOptions, withFileLimits, withDurations } from '../parity/spiderLevel.js';

export const SPIDER_RSC_MAX = 500;
const DAY = 86400000;

export interface SpiderSampleSolveOk {
  ok: true;
  S: Record<string, number>;
  F: Record<string, number>;
  ES: Record<string, number>;
  EF: Record<string, number>;
  critical: string[];
}

export interface SpiderSampleSolveErr {
  ok: false;
  error: string;
}

export type SpiderSampleSolveResult = SpiderSampleSolveOk | SpiderSampleSolveErr;

export type SpiderSamplerResult =
  | null
  | { ok: false; why: 'size' | 'start' }
  | { ok: true; solve: (ov: Record<string, number>) => SpiderSampleSolveResult };

export function spiderSamplerFor(project: any, startIso?: string | null, levelOpts?: Record<string, unknown> | null): SpiderSamplerResult {
  const src = project && project.spiderSource;
  if (!src) return null;
  if (project.activities.length > SPIDER_RSC_MAX) return { ok: false, why: 'size' };
  const net = networkFromSpider(src, { unit: 1000 }), model = readSpiderResourceModel(src), options = withFileLimits(src, net, levelOptions(levelOpts || {}));
  const day0 = Date.parse(String(startIso || '').slice(0, 10));
  if (!Number.isFinite(day0)) return { ok: false, why: 'start' };
  const at = new Map<string, number>(net.tasks.map((t: any, i: number) => [t.code, i]));
  const planned = new Map<string, number>(project.activities.map((a: any) => [a.id, a.status === 'Active' ? (a.remain ?? a.dur) : a.dur]));
  const dayOf = (ms: number): number => (ms - day0) / DAY;
  return {
    ok: true,
    solve(ov: Record<string, number>): SpiderSampleSolveResult {
      const durs: Record<number, number> = {};
      for (const [id, wd] of Object.entries(ov)) {
        const i = at.get(id), base = planned.get(id);
        if (i == null || !(base != null && base > 0)) continue;
        durs[i] = Math.round(net.tasks[i].dur * wd / base);
      }
      const out = solveSpiderLevel(withDurations(net, durs), model, options);
      if (!out.ok) return { ok: false, error: out.error };
      const { res } = out, tf = out.augTF || res.TF, S: Record<string, number> = {}, F: Record<string, number> = {}, critical: string[] = [];
      net.tasks.forEach((t: any, i: number) => {
        S[t.code] = Math.floor(dayOf(res.S[i]));
        F[t.code] = Math.max(S[t.code], Math.ceil(dayOf(res.F[i])));
        if (tf && tf[i] != null && tf[i] <= 0 && t.status !== 'Complete') critical.push(t.code);
      });
      return { ok: true, S, F, ES: S, EF: F, critical };
    },
  };
}
