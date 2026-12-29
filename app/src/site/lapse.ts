// G36 site canvas C-07: the timelapse of one Explore / Optimize solution. Pure; never solves anything new.
//   solutionLapse(project, levers, sol) -> { project, cpm: { S, F }, last } | null
// The solution is replayed through plain airl(solutionProject(project, levers, sol), sol.order), the same replay F192 scores it with, so the
// canvas shows the schedule the Optimize list shows. `project` is the what-if project the solution was scored on (its calendar and durations feed
// blockPaint); `last` is the last finish day, the end of the slider. The open project is not changed.
import { airl } from '../engine/engine.js';
import { solutionProject } from '../agent/workflow/explore.js';

export function solutionLapse(project: any, levers: Record<string, any> | null | undefined, sol: any) {
  if (!project || !sol || !Array.isArray(sol.order)) return null;
  const sp = solutionProject(project, levers || {}, sol), res: any = airl(sp, sol.order);
  const last = Math.max(0, ...(Object.values(res.F) as number[]).filter(Number.isFinite));
  return { project: sp, cpm: { S: res.S, F: res.F }, last };
}
