// The plan a scenario is scored on (FEAT-01, UX-03): one engine choice for the F80 Scenarios window and the chat what-if table, so the
// two never show different finishes for the same scenario. AIRL levelling unless the planner chose CPM in F80 (pref F80.engine); Spider RSC
// only on a schedule with a Spider source. The schedule on screen reuses its levelled plan when that plan is of the chosen engine.
//
//   scenarioEngine(app)                   'airl' | 'cpm' | 'spider' (scenarioOps.planEngine over the F80 pref)
//   planFor(app, raw, { engine, order, p, cpm, level, later, levelAsync })  { used, cpm, res }: res = the plan of the engine (CPM when levelling
//                                         fails or is still in a worker, `used` says so),
//                                         cpm = the CPM of the same project; p = raw with calendars (default: the open schedule's);
//                                         cpm(p) / level(order, p) / rank(p, rule) = the solvers (the chat passes its schedule API, AGT-001; default app.E / app.levelPlan)
//                                         NFR-003: from BIG activities the AIRL / Spider RSC plan is made off the page. `later(raw, p, engine, start)`
//                                         is the caller's cache: it calls start() (a promise of the plan or null) once and returns the plan when it
//                                         has landed, else null (the CPM stands meanwhile). Without `later` a big plan is levelled here, as before.
//                                         levelAsync(order, p) = the AIRL worker to use (the chat's schedule API); default offPage job levelPlan.
//   planForAsync(app, raw, opts)          the promise of the same { used, cpm, res }, the big plan awaited (the chat what-if table from BIG)
//   PLAN_NAME                             engine -> label for tables and the Excel book
import { planEngine } from './scenarioOps.js';
import { runSpiderLevel, levelledForApp } from '../../analysis/parity/spiderLevel.js';
import { BIG, offPage } from './offPage.js';
import { levelAsync as spiderLevelAsync } from '../../analysis/parity/spiderDragPool.ts';

export type ScenarioEngine = 'airl' | 'cpm' | 'spider';

export interface PlanForOptions {
  engine?: ScenarioEngine | string;
  order?: any;
  p?: any;
  cpm?: (p: any) => any;
  level?: (o: string[], p: any) => any;
  rank?: (p: any, rule: string) => string[];
  later?: (raw: any, p: any, engine: string, start: () => Promise<any>) => any;
  levelAsync?: (o: string[], p: any) => Promise<any>;
}

export interface PlanForResult {
  used: string;
  cpm: any;
  res: any;
}

export const PLAN_NAME: Record<ScenarioEngine, string> = { airl: 'SolvaLevel (AIRL)', cpm: 'SolvaCPM', spider: 'SolvaSpider · RSC' };

export function scenarioEngine(app: any): ScenarioEngine {
  let pref = 'airl';
  try { pref = app.wsApi().prefs('F80').get('engine', 'airl'); } catch { /* no workspace (node tests): the default */ }
  return planEngine(pref, !!(app.project && app.project.spiderSource)) as ScenarioEngine;
}

export function planFor(app: any, raw: any, { engine, order, p, cpm: solveCpm, level, rank, later, levelAsync }: PlanForOptions = {}): PlanForResult {
  const E = app.E, live = app.project;
  p = p || (raw.calendars ? raw : { ...raw, calendars: live.calendars });
  const cpm = solveCpm ? solveCpm(p) : E.solveCPM(p), onScreen = raw === live && app.leveled && app.leveled.ok ? app.leveled : null;
  let res = cpm, used = 'cpm';
  const plain = (o: string[]) => (level ? level(o, p) : app.levelPlan ? app.levelPlan(o, p) : E.airl(p, o));
  const lv = (o: string[]) => { try { const r = plain(o); return r && r.ok ? r : null; } catch { return null; } }; // a stored order that no longer fits the activities
  const fits = order && order.length && order.length === p.activities.length, big = !!later && p.activities.length >= BIG;
  if (engine !== 'cpm' && onScreen && (engine === 'spider') === (onScreen.mode === 'spider-rsc')) { res = onScreen; used = engine || 'airl'; }
  else if (engine === 'airl' && big) { // NFR-003: one worker per plan (offPage job levelPlan, or the caller's schedule API), the page levels nothing
    const o = fits ? order! : rank ? rank(p, 'LST') : E.makeOrder(p, 'LST');
    const r = later!(raw, p, engine, () => (levelAsync ? levelAsync(o, p) : offPage('levelPlan', [p, o], () => plain(o))).then((x: any) => (x && x.ok ? x : null)));
    if (r) { res = r; used = 'airl'; }
  }
  else if (engine === 'airl') { const r = (fits && lv(order!)) || lv(rank ? rank(p, 'LST') : E.makeOrder(p, 'LST')); if (r) { res = r; used = 'airl'; } }
  else if (engine === 'spider') {
    try { // a stored scenario keeps no Spider source: the source of the open schedule follows the edits of the scenario (as restoreScenario does)
      const sp = raw.spiderSource ? p : app.spiderSyncEdit({ ...p, spiderSource: live.spiderSource, spiderFp: live.spiderFp, spiderFpR: live.spiderFpR }), c = app.calcState().level;
      const lo = { field: c.field, direction: c.direction, variant: c.variant };
      if (big) { const r = later!(raw, p, engine, () => spiderLevelAsync(sp, lo).then((run: any) => (run.ok ? levelledForApp(sp, run, { day0: app.startUTC() }) : null))); if (r) { res = r; used = 'spider'; } }
      else { const run = runSpiderLevel(sp, lo); if (run.ok) { res = levelledForApp(sp, run, { day0: app.startUTC() }); used = 'spider'; } }
    } catch { /* the CPM dates stand, and the caller says so */ }
  }
  return { used, cpm, res: res.critical ? res : { ...res, critical: cpm.critical } };
}

/** the plan of planFor with the big (worker) plan awaited: CPM only when the levelling fails */
export async function planForAsync(app: any, raw: any, opts: PlanForOptions = {}): Promise<PlanForResult> {
  let started: Promise<any> | null = null;
  const first = planFor(app, raw, { ...opts, later: (_r, _p, _eng, start) => { started = start(); return null; } });
  if (!started) return first;
  let res: any = null; try { res = await started; } catch { /* CPM stands */ }
  return res ? { used: opts.engine || 'airl', cpm: first.cpm, res: res.critical ? res : { ...res, critical: first.cpm.critical } } : first;
}
