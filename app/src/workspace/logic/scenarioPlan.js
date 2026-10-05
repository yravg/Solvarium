// The plan a scenario is scored on (FEAT-01, UX-03): one engine choice for the F80 Scenarios window and the chat what-if table, so the
// two never show different finishes for the same scenario. AIRL levelling unless the planner chose CPM in F80 (pref F80.engine); Spider RSC
// only on a schedule with a Spider source. The schedule on screen reuses its levelled plan when that plan is of the chosen engine.
//
//   scenarioEngine(app)                   'airl' | 'cpm' | 'spider' (scenarioOps.planEngine over the F80 pref)
//   planFor(app, raw, { engine, order, p, cpm, level })  { used, cpm, res }: res = the plan of the engine (CPM when levelling fails, `used` says so),
//                                         cpm = the CPM of the same project; p = raw with calendars (default: the open schedule's);
//                                         cpm(p) / level(order, p) / rank(p, rule) = the solvers (the chat passes its schedule API, AGT-001; default app.E / app.levelPlan)
//   PLAN_NAME                             engine -> label for tables and the Excel book
import { planEngine } from './scenarioOps.js';
import { runSpiderLevel, levelledForApp } from '../../analysis/parity/spiderLevel.js';

export const PLAN_NAME = { airl: 'AIRL', cpm: 'CPM', spider: 'Spider RSC' };

export function scenarioEngine(app) {
  let pref = 'airl';
  try { pref = app.wsApi().prefs('F80').get('engine', 'airl'); } catch { /* no workspace (node tests): the default */ }
  return planEngine(pref, !!(app.project && app.project.spiderSource));
}

export function planFor(app, raw, { engine, order, p, cpm: solveCpm, level, rank } = {}) {
  const E = app.E, live = app.project;
  p = p || (raw.calendars ? raw : { ...raw, calendars: live.calendars });
  const cpm = solveCpm ? solveCpm(p) : E.solveCPM(p), onScreen = raw === live && app.leveled && app.leveled.ok ? app.leveled : null;
  let res = cpm, used = 'cpm';
  const lv = (o) => { try { const r = level ? level(o, p) : app.levelPlan ? app.levelPlan(o, p) : E.airl(p, o); return r && r.ok ? r : null; } catch { return null; } }; // a stored order that no longer fits the activities
  if (engine !== 'cpm' && onScreen && (engine === 'spider') === (onScreen.mode === 'spider-rsc')) { res = onScreen; used = engine; }
  else if (engine === 'airl') { const r = (order && order.length && order.length === p.activities.length && lv(order)) || lv(rank ? rank(p, 'LST') : E.makeOrder(p, 'LST')); if (r) { res = r; used = 'airl'; } }
  else if (engine === 'spider') {
    try { // a stored scenario keeps no Spider source: the source of the open schedule follows the edits of the scenario (as restoreScenario does)
      const sp = raw.spiderSource ? p : app.spiderSyncEdit({ ...p, spiderSource: live.spiderSource, spiderFp: live.spiderFp, spiderFpR: live.spiderFpR }), c = app.calcState().level;
      const run = runSpiderLevel(sp, { field: c.field, direction: c.direction, variant: c.variant });
      if (run.ok) { res = levelledForApp(sp, run, { day0: app.startUTC() }); used = 'spider'; }
    } catch { /* the CPM dates stand, and the caller says so */ }
  }
  return { used, cpm, res: res.critical ? res : { ...res, critical: cpm.critical } };
}
