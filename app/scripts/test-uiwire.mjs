// parity/fix-uiwire: engine features reach the app. Pure checks (no browser): the F18 PRIOROPER boxes become engine options through
// normalizeRcsOptions -> rcsLevelExtras -> normalizeLevelOptions -> solveSpiderLevel, and every RCS_SUPPORT 'yes' / 'partial' flag has a control in the
// F18 window source. The real-browser walk is test-uiwire-ui.mjs.
// Usage: node scripts/test-uiwire.mjs
import fs from 'node:fs';
import * as NW from '../src/analysis/parity/network.js';
import * as RSC from '../src/analysis/parity/spiderRsc.js';
import { normalizeLevelOptions, solveSpiderLevel } from '../src/analysis/parity/spiderLevel.js';
import { normalizeRcsOptions, rcsLevelExtras, rcsScriptLine, RCS_SUPPORT } from '../src/workspace/logic/calcOptions.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}${JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`}`);
const WK5 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const act = (code, h, x = {}) => ({ Code: code, Name: code, Calen: 'CAL', DPH: 'Duration', DurPlan: String(h), ...x });
const link = (pred, succ) => ({ PredCode: pred, SuccCode: succ, TypeSF: 'Finish-Start', LagType: 'Time', LagUnit: 'Hour', Calen: 'CAL', f_UseInSched: 'Yes' });
const asg = (op) => ({ OperCode: op, ResCode: 'RX', Number: '1', Load: '100' });
// P (4 h) -> A (8 h, Prior 9); B (8 h, no Prior) independent; A and B share RX (1 unit). Field Start: B first; PRIOROPER Y (first): A first; PRIOROPER N: Prior ignored
const spj = () => ({
  weeks: [{ Code: '0', Name: 'Blank week' }, { Code: 'W5', Name: 'Mon-Fri', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', ...Object.fromEntries(WK5.map(d => [d, '8'])) }],
  days: [2, 3, 4, 5, 6].flatMap(n => [['8:00', '12:00'], ['13:00', '17:00']].map(([s, f]) => ({ WeekCode: 'W5', DayNumber: String(n), Start: s, Fin: f }))),
  calendars: [{ Code: 'CAL', Name: 'Mon-Fri', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', Main: 'Main', WeekCode: 'W5', ...Object.fromEntries(WK5.map(d => [d, '8'])) }],
  excepts: [], calendarsExcepts: [], project: { Code: 'SYN', Name: 'Synthetic', CurTime: '1704096000' }, obsCont: [{ Calen: 'CAL', AsapStart: '01/01/24  08:00:00' }],
  activities: [act('P', 4), act('A', 8, { Prior: '9' }), act('B', 8)], links: [link('P', 'A')], resources: [{ Code: 'RX', Name: 'RX', Number: '1', Calen: 'CAL' }], assigns: [asg('A'), asg('B')],
});
const startOf = (rcs, code) => {
  const net = NW.networkFromSpider(spj()), model = RSC.readSpiderResourceModel(spj());
  const o = normalizeLevelOptions({ field: 'start', direction: 'asc', ...rcsLevelExtras(normalizeRcsOptions(rcs)) });
  const r = solveSpiderLevel(net, model, o).res, i = net.tasks.findIndex(t => t.code === code);
  return new Date(r.S[i]).toISOString().slice(0, 16).replace('T', ' ');
};

console.log('PRIOROPER boxes: normalize and extras');
eq([normalizeRcsOptions(null).priorFirst, normalizeRcsOptions(null).ignorePrior], [false, false], 'off by default');
eq([normalizeRcsOptions({ priorFirst: 'yes', ignorePrior: 1 }).priorFirst, normalizeRcsOptions({ priorFirst: 'yes', ignorePrior: 1 }).ignorePrior], [false, false], 'only true switches them on');
eq(rcsLevelExtras(normalizeRcsOptions({})).priorityModel, { effective: false }, 'default model is unchanged (explicit effective:false)');
eq(rcsLevelExtras(normalizeRcsOptions({ priorFirst: true })).priorityModel, { effective: false, first: true }, 'priorFirst sets priorityModel.first');
eq([rcsLevelExtras(normalizeRcsOptions({})).ignorePrior, rcsLevelExtras(normalizeRcsOptions({ ignorePrior: true })).ignorePrior], [false, true], 'ignorePrior is explicit both ways (a run without it clears a saved one)');
eq(rcsLevelExtras(normalizeRcsOptions({ priorFirst: true, ignorePrior: true })).priorityModel.first, undefined, 'ignorePrior beats first: first is not sent');
ok(/PRIOROPER:N/.test(rcsScriptLine({ ignorePrior: true })) && !/PRIOROPER/.test(rcsScriptLine({})), 'script line names PRIOROPER:N only when the Prior column is ignored');

console.log('PRIOROPER boxes: engine effect through the app path');
const dflt = startOf({}, 'A'), first = startOf({ priorFirst: true }, 'A'), ign = startOf({ ignorePrior: true }, 'A'), both = startOf({ priorFirst: true, ignorePrior: true }, 'A');
eq([dflt, first], ['2024-01-02 08:00', '2024-01-01 13:00'], 'default: A waits for B (Tue); priorFirst: A goes first (Mon 13:00)');
eq(both, ign, 'both boxes = ignorePrior alone');
ok(ign !== first, 'ignorePrior changes the plan against priorFirst');

console.log('every RCS_SUPPORT flag that is not "no" has a control in the F18 window');
const win = fs.readFileSync(new URL('../src/workspace/windows/F18Window.jsx', import.meta.url), 'utf8') + fs.readFileSync(new URL('../src/workspace/windows/F18Limits.jsx', import.meta.url), 'utf8') + fs.readFileSync(new URL('../src/workspace/windows/F18Prev.jsx', import.meta.url), 'utf8');
// flag -> the data-testid of its control (an F18 control, F18Limits, or the window that owns the data: link testid in F18Window)
const CONTROL = {
  renewable: 'f18-res-', prior: 'f18-field', eventDriven: 'f18-method', limits: 'f18-limits', materials: 'f18-materials-opt', funding: 'f18-funding-opt', effectivePriority: 'f18-eff-opt', phasePriority: 'f18-phase-opt',
  interruptions: 'f18-no-interrupt', minimizeParallel: 'f18-min-parallel', hammockMin: 'f18-ham-min', teams: 'f18-teams-opt', previousVersion: 'f18-prev-version', priorOper: 'f18-prior-first',
};
// data the leveller honours: the honours table links to the window that edits it (HONOUR_OPEN in F18Window.jsx)
const OPEN = { crews: 'F51', skills: 'F51', resourceCalendars: 'F17', variableLoad: 'F11', relativePriority: 'F01', availability: 'F57', delayReason: 'F44', resourceDeps: 'F44' };
for (const [k, v] of Object.entries(RCS_SUPPORT)) if (v !== 'no') ok(CONTROL[k] ? win.includes(CONTROL[k]) : win.includes(`${k}: '${OPEN[k]}'`), `${k} -> ${CONTROL[k] || OPEN[k] + ' link'}`);
ok([...Object.keys(CONTROL), ...Object.keys(OPEN)].every(k => k in RCS_SUPPORT), 'the tables above name no flag RCS_SUPPORT lacks');
console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
