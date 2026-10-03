// Problems of the open schedule (logic/problems.js) computed from the App and cached per project, CPM and plan on screen, so the
// rail badge and the Problems tab never recompute on an unrelated render.
import { runHealth } from '../../agent/dcma.js';
import { buildProblems, counts } from '../logic/problems.js';

let memo = null;

export function problemsOf(app) {
  const p = app && app.project;
  if (!p || !app.state || !app.state.ready) return [];
  try {
    const dd = app.displayData(), cpm = app.cpmForView(), key = [p, cpm, app.leveled, dd && dd.kind];
    if (memo && memo.key.every((x, i) => x === key[i])) return memo.rows;
    const findings = runHealth(p, cpm, app.activeScheme ? app.activeScheme() : undefined);
    const rows = buildProblems({ cpm: app.baseline, overloads: dd ? dd.overloads : [], resources: p.resources, findings });
    memo = { key, rows };
    return rows;
  } catch { return []; }
}

export const problemCounts = (app) => counts(problemsOf(app));
