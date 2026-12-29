// F18 Portfolio page, "Level now" with the scope "Level together with the portfolio members" (board L-07, Running state). The members are read one per slice (the part that takes
// time: each project is solved), then the plan the Portfolio window shows (portfolio.js planDates) is made from what was read. Nothing is written: F75 recomputes the same plan.
// Cancel keeps what was read so far (the plan of those members). The engines are untouched.
//
//   startPortfolioLevel(E, prog, loader, { onProgress({ pct, projects, acts, done, total }), onDone(run) }, { defer }) -> { cancel() }
//   run = { status:'ok', projects, read, acts, over, mode:'member'|'activity', activityError, delayed, cancelled } | { status:'aborted', error, cancelled }
import { readMember, planDates } from './portfolio.js';

export interface PortfolioLevelProgress {
  pct: number;
  projects: number;
  acts: number;
  done: number;
  total: number;
}

export type PortfolioLevelDone =
  | { status: 'ok'; projects: number; read: number; acts: number; over: number; mode: 'member' | 'activity'; activityError: string | null; delayed: number; cancelled: boolean }
  | { status: 'aborted'; error: unknown; cancelled: boolean };

export interface PortfolioLevelHooks {
  onProgress?: (info: PortfolioLevelProgress) => void;
  onDone?: (run: PortfolioLevelDone) => void;
}

export interface PortfolioLevelOptions {
  defer?: (fn: () => void) => void;
}

export function startPortfolioLevel(E: unknown, prog: { members: Array<{ id: string }> }, loader: unknown, hooks: PortfolioLevelHooks = {}, o: PortfolioLevelOptions = {}): { cancel: () => void } {
  const defer = o.defer || ((f: () => void) => setTimeout(f, 0)), ms = prog.members, n = ms.length, facts: Record<string, { status?: string; project?: { activities?: unknown[] } }> = {};
  let i = 0, acts = 0, off = false;
  const info = (): PortfolioLevelProgress => ({ pct: Math.round((100 * i) / (n + 1)), projects: n, acts, done: i, total: n });
  const end = (cancelled: boolean) => {
    if (off) return; off = true;
    const plan = planDates(prog, facts) as unknown as { ok?: boolean; error?: unknown; shared?: { over: number; activity?: boolean; activityError?: string | null; placements: Array<{ offset: number }> } };
    const read = ms.filter(m => facts[m.id] && facts[m.id].status === 'ok').length;
    const s = plan.ok && plan.shared;
    if (hooks.onDone) hooks.onDone(plan.ok
      ? { status: 'ok', projects: n, read, acts, over: s ? s.over : 0, mode: s && s.activity ? 'activity' : 'member', activityError: (s && s.activityError) || null, delayed: s ? s.placements.filter(q => q.offset > 0).length : 0, cancelled }
      : { status: 'aborted', error: plan.error, cancelled });
  };
  const step = () => {
    if (off) return;
    if (i >= n) return end(false);
    const f = readMember(E, ms[i], loader) as unknown as { status?: string; project?: { activities?: unknown[] } }; facts[ms[i].id] = f; i++;
    if (f.project) acts += (f.project.activities || []).length;
    if (hooks.onProgress) hooks.onProgress(info());
    defer(step);
  };
  if (hooks.onProgress) hooks.onProgress(info());
  defer(step);
  return { cancel: () => end(true) };
}
