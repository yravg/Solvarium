// RS-FLD.8 golden cases of the assignment and team fields (spiderFields/assign.js) for engine-rs/golden/fields-assign.json (gen-engine-golden.mjs):
// each case is assignInput(...) of a synthetic or demo project and the rows assignRows gives on it. Synthetic only, never client data.
import * as E from '../src/engine/engine.js';
import * as SP from '../src/io/spider.js';
import { asgTree } from '../src/analysis/gantt/asgTree.js';
import { readAssignments } from '../src/workspace/logic/resModel.js';
import { assignInput, assignRows } from '../src/workspace/logic/spiderFields/assign.js';
import { build, act, link } from './spider-synth.mjs';

// the catalog's helpers (tableEngine.js): remaining days and hours per day
const rem = (a) => (a.status === 'Complete' ? 0 : a.status === 'Active' ? (a.remain != null ? a.remain : a.dur) : a.dur);
const hpdOf = (p, a) => ((p.calendars || {})[a.cal || p.defaultCal] || {}).hoursPerDay || 8;
const H = { rem, hpdOf };
// the Gantt rows of every activity, plus a team row per F51 team of the activity (the Gantt shows one only under team assignments)
const treeRows = (p, A, a) => [...asgTree(p, a.id, A), ...Object.keys(((((p.ext || {}).F51 || {}).teams || {})[a.id]) || {}).map(t => ({ key: a.id + '|t:' + t, kind: 'team', code: t, number: null, prod: null }))];
const one = (label, p, { acts = p.activities, qs, h = H } = {}) => {
  const A = readAssignments(p), input = assignInput(p, A, acts, h, qs || acts.map(a => treeRows(p, A, a)));
  return { label, input: JSON.parse(JSON.stringify(input)), rows: assignRows(input) };
};

export function assignGolden() {
  const cases = [];
  // test-spider-fld-assign.mjs's file: A (16 h) crew CRW = 1 G + 2 W at 50 % + pool BUL (picked B2), X of its own; F (8 h) Y in team T1
  const a = (op, rc, n, x = {}) => ({ OperCode: op, ResCode: rc, Number: String(n), Load: '100', LoadPlan: '100', ...x });
  const file = build({
    acts: [act('A', 16, { DPH: 'Productivity', VolPlan: '100', Unit: 'm' }), act('F', 8), act('K', 4), act('Z', 0)], links: [link('A', 'F'), link('F', 'K')],
    over: {
      resources: ['G', 'W', 'B1', 'B2', 'X', 'Y', 'V'].map(c => ({ Code: c, Name: c, Number: '3', Calen: 'CAL' })),
      resourcesMults: [{ Code: 'CRW', Name: 'Crew', ContentCodes: '1 G R 100 |2 W R 50 |1 BUL P 100' }, { Code: 'C2', Name: 'Crew 2', ContentCodes: '1 V R 70 ' }],
      resourcesSkills: [{ Code: 'BUL', Name: 'Bulldozer', ContentCodes: 'R B1 100 |R B2 100' }],
      assignsResourcesMults: [{ OperCode: 'A', Code: 'CRW', Number: '1', NumPlan: '1', NumberMin: '1', Load: '100', LoadMin: '100', Variable: 'No' },
        { OperCode: 'K', Code: 'C2', Number: '1', NumberMin: ' 2.5e0 ', LoadMin: '', Load: '100', Variable: 'Yes' }],
      assignsResourcesSkills: [{ OperCode: 'A', Code: 'BUL', Number: '1', Load: '100', ResMultCode: '1' }],
      assigns: [a('A', 'G', 1, { Prod: '105' }), a('A', 'W', 2), a('A', 'B2', 1), a('A', 'X', 2, { Load: '80', LoadPlan: '80', LoadMin: '60', NumberMin: '1', Variable: 'Yes', Prod: '12' }),
        a('F', 'Y', 1, { TeamCode: 'T1' }), a('K', 'V', 1), a('K', 'X', 0.5, { Load: '40', LoadPlan: '40' })],
      teams: [{ OperCode: 'A', Code: '1', Name: 'Team 1', Fixed: 'No', UnitPercent: 'Unit of volume', f_UseCalen: 'By default' }, { OperCode: 'F', Code: 'T1', Name: 'Team one', Fixed: 'No', UnitPercent: 'Unit of volume', f_UseCalen: 'By default' }],
    },
  });
  const { project } = SP.spiderToProject(file);
  cases.push(one('spider/synthetic', project));
  // F51 / F104 team props: fixed 40 %, units as text, a duration mode, a team of its own unit text and calendar
  const ext = project.ext || {}, F51 = ext.F51 || {}, teams = (F51.teams || {});
  const px = { ...project, ext: { ...ext,
    F104: { props: { team: { 'F|T1': { fixedMode: 'percent', fixedValue: 40 }, 'F|T2': { fixedMode: 'units', fixedValue: '12.5' }, 'F|T3': { fixedMode: 'duration', fixedValue: 3 }, 'F|T4': { fixedMode: 'units', fixedValue: 0 } } } },
    F51: { ...F51, teams: { ...teams, F: { ...(teams.F || {}), T1: { ...((teams.F || {}).T1 || {}), calendar: 'CAL' }, T2: { unitPercent: 'Percent of volume', fixed: true }, T3: {}, T4: { calendar: '' } } } } } };
  cases.push(one('spider/team-props', px));
  // finished: a day-grid Complete status and a Spider FactFin
  cases.push(one('spider/finished', { ...project, activities: project.activities.map(x => (x.id === 'A' ? { ...x, status: 'Complete' } : x.id === 'K' ? { ...x, spider: { ...x.spider, factFin: '01/02/24  17:00:00' } } : x)) }));
  // rows the tree does not give: a crew that is not assigned, a pool with no member, a resource under a crew that lacks it, keys with non-ASCII codes
  {
    const acts = project.activities.filter(x => x.id === 'A');
    const odd = [{ key: 'A|c:NOPE', kind: 'crew', code: 'NOPE', number: 3, prod: null }, { key: 'A|p:ZZ', kind: 'pool', code: 'ZZ', number: 2, prod: null },
      { key: 'A|c:CRW/r:X', kind: 'res', code: 'X', number: 1, prod: 4 }, { key: 'A|c:CRW/r:Wé😀', kind: 'res', code: 'Wé😀', number: 1, prod: null }, { key: 'A|r:G', kind: 'res', code: 'G', number: 0, prod: 0 },
      { key: 'A', kind: 'res', code: 'G', number: 1, prod: null }, { key: 'A|t:1', kind: 'team', code: '1', number: null, prod: null }, { key: 'A|x:1', kind: 'other', code: '1', number: 5, prod: 7 }];
    cases.push(one('spider/odd-rows', project, { acts, qs: [odd] }));
  }
  // a Spider project without the Duration of teams total facts
  cases.push(one('spider/no-helpers', project, { h: null }));
  // a day-grid project: demands, F11 loads / productivity / minimum, a team label, and an activity with nothing
  const wk5 = [0, 1, 1, 1, 1, 1, 0], Hz = 40;
  const dg = { name: 'D', unit: 'd', horizon: Hz, defaultCal: 'c', calendars: { c: { ...E.makeCalendar('c', 'c', wk5, 1, Hz), hoursPerDay: 7.5 } }, resources: [{ id: 'R', name: 'R', cap: 4 }, { id: 'S', name: 'S', cap: 2 }],
    activities: [{ id: 'K', name: 'K', dur: 2, preds: [], req: { R: 3, S: 1 } }, { id: 'L', name: 'L', dur: 3, preds: [{ id: 'K', type: 'FS', lag: 0 }], req: { R: 1.5 }, status: 'Active', remain: 1.25 },
      { id: 'M', name: 'M', dur: 1, preds: [], status: 'Complete', req: { S: 2 } }, { id: 'N', name: 'N', dur: 0, preds: [] }],
    ext: { F11: { v: 1, asg: { 'K|r|R': { load: 50, prod: 7, loadMin: 25, numberMin: 1, team: 'T9' }, 'K|r|S': { variable: true }, 'L|r|R': { load: 120, prod: -1 } } }, F51: { teams: { K: { T9: { name: 'Nine', calendar: 'c' } } } } } };
  cases.push(one('daygrid/demands', dg));
  // the demo projects
  for (const [key, mk] of [['construction', E.buildConstruction], ['j30', E.buildJ30]]) cases.push(one('demo/' + key, mk()));
  return { keys: 'per activity [TeamDur, TeamDurD, [ASSIGN_CODES of assign.js per row]]', cases };
}
