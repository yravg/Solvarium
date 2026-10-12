// F53 why-trace on funding / material limit delays (W-64, RCS-015). Hand calculation: scripts/test-ws-c04.mjs "F18 limits" (A 60, B 50, C 30 of a 100 a week limit,
// Monday 2024-01-01: B waits one week). Usage: npm run test:ws-whytrace
import * as SP from '../src/io/spider.js';
import { build, act, iso } from './spider-synth.mjs';
import { makeApi } from '../src/workspace/api.js';
import { workspaceActions } from '../src/state/workspace.js';
import { loadKit } from './agent-harness.mjs';
import { startLevel } from '../src/workspace/logic/levelRun.js';
import { explainWhy, delayReasons, reasonText } from '../src/workspace/logic/whyTrace.js';
import * as C from '../src/workspace/logic/costModel.js';
import * as M from '../src/workspace/logic/materials.js';

const kit = await loadKit();
const headless = (project, o) => {
  const app = kit.makeApp(project, o);
  for (const [k, f] of Object.entries(workspaceActions)) app[k] = f.bind(app);
  app.snapUndo = function (label) { this._undo = { label, project: this.project, baseline: this.baseline, leveled: this.leveled, before: this.span(this.curSchedule()) }; };
  return { app, api: makeApi(app) };
};
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));

const FDP = () => {
  const p = SP.spiderToProject(build({ acts: [act('A', 8), act('B', 8), act('C', 8)], links: [] })).project;
  let cm = C.seedModel(p); for (const [a, v] of [['A', 60], ['B', 50], ['C', 30]]) cm = C.addEntry(cm, { kind: 'activity', comp: 'FX', obj: a, fix: v }).model;
  let mm = M.emptyMaterials(); mm = M.addMaterial(mm, { code: 'CEM', name: 'Cement' }).model;
  for (const [a, q] of [['A', 60], ['B', 50], ['C', 30]]) mm = M.addEntry(mm, { mat: mm.materials[0].id, kind: 'activity', obj: a, mode: 'fixed', qty: q }).model;
  return { ...p, ext: { ...(p.ext || {}), F32: cm, F59: mm } };
};
const LW = [{ from: '2024-01-01', to: '2024-01-08', cap: 100 }, { from: '2024-01-08', to: '2024-01-15', cap: 100 }];
const lvl = (limits) => { const h = headless(FDP(), { custom: true }); startLevel(h.api, { method: 'standard', limits }, {}); return { h, run: h.app.spiderRunOf(h.app.leveled) }; };

console.log('F53 why-trace: a funding limit delay');
const { h, run } = lvl([{ id: 'fund', kind: 'funding', cumulative: false, periods: LW }]);
const rows = run.rows, args = { project: h.app.project, cpm: h.app.baseline, plan: h.app.leveled, spiderRows: rows };
eq(rows.get('B').delay.kind, 'limit', 'B waits on the limit (A 60 + B 50 > 100 in week 1)');
const dr = delayReasons(args);
eq([dr.byId.get('B').kind, dr.byId.get('B').resource, dr.counts.limit, dr.counts.total], ['limit', 'fund', 1, 3], 'delay reason of B names the limit; counts add up');
eq(['A', 'C'].map(x => dr.byId.get(x).kind), ['', ''], 'A and C start at the project start: no reason');
ok(/limit/.test(reasonText(dr.byId.get('B'))) && /fund/.test(reasonText(dr.byId.get('B'))), 'the column text names the limit: ' + reasonText(dr.byId.get('B')));
const m = explainWhy({ ...args, id: 'B', field: 'start', spiderRow: rows.get('B') });
eq(m.reason, 'limit', 'the trace reason of B is the limit');
eq([m.resource.limit, m.resource.resource, m.resource.delayH], [true, 'fund', 168], 'the trace names the limit and the 7 d (168 h) wait');
eq([iso(m.resource.period.from).slice(0, 10), iso(m.resource.period.to).slice(0, 10)], ['2024-01-01', '2024-01-08'], 'and the period it was waiting through (Mon 1 Jan to Mon 8 Jan)');
eq([m.formula.resource, m.formula.start > m.formula.precedence], [m.S, true], 'the formula line is start = max(precedence, resource free) = start, not start = precedence');
const mA = explainWhy({ ...args, id: 'A', field: 'start', spiderRow: rows.get('A') });
eq([mA.reason, mA.resource], ['', null], 'A: no reason, no resource');

console.log('F53 why-trace: no limits = the same as before');
const off = lvl([]), dro = delayReasons({ project: off.h.app.project, cpm: off.h.app.baseline, plan: off.h.app.leveled, spiderRows: off.run.rows });
eq([dro.counts.limit, [...dro.byId.values()].some(r => r.kind === 'limit')], [0, false], 'no limit reason without limits');

console.log(fails ? `\ntest-ws-whytrace: ${fails} FAILED` : '\ntest-ws-whytrace: all passed');
process.exit(fails ? 1 : 0);
