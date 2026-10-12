// ACT-005 satellite hammock: a hammock marked f_IsSatellite follows its main activity, interruptions included (PRD 8 ACT-005; Spider field
// f_IsSatellite of the Activity table, "Is satellite"). Spider publishes the field name and the sentence "a satellite hammock follows its main
// activity including interruptions", not how the main is named nor the arithmetic. ASSUMED (commented in network.js / spiderRsc.js): the main is
// the one non-hammock activity that supplies every link of the satellite; the satellite keeps its link-driven span and works exactly where the main
// works inside that span (the main's pieces clipped to it) and pauses where the main pauses. No client data: synthetic JSON (scripts/spider-synth.mjs,
// Monday 2024-01-01, CAL = Mon-Fri 08-12 + 13-17), every moment hand-computed.
//
// Usage: node scripts/test-satellite.mjs
import * as NW from '../src/analysis/parity/network.js';
import * as RSC from '../src/analysis/parity/spiderRsc.js';
import * as SP from '../src/io/spider.js';
import * as E from '../src/engine/engine.js';
import { levelledForApp, runSpiderLevel } from '../src/analysis/parity/spiderLevel.js';
import * as IN from '../src/workspace/logic/interruptions.js';
import * as AT from '../src/workspace/logic/activityTypes.js';
import { build, act, link, sd, iso } from './spider-synth.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const t = (name, fn) => { console.log(name); try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };
const span = (r, i) => iso(r.S[i]) + ' > ' + iso(r.F[i]);
const segs = (a) => (a || []).map(([x, y]) => iso(x).slice(5) + '-' + iso(y).slice(11));

// R1 capacity 1. X (16 h, Split) and Y (8 h, fixed on Tuesday) share it, Y is levelled first: X works Mon, pauses Tue, works Wed (Mon 08:00 > Wed 17:00).
// H is a hammock tied to X by SS and FF (lags in hours); `ham` adds fields to it, `extra` more activities / links.
const R1 = [{ Code: 'R1', Name: 'Crane', Number: '1', Calen: 'CAL' }];
const asg = (...codes) => codes.map(c => ({ OperCode: c, ResCode: 'R1', Number: '1', Load: '100' }));
const file = ({ ham = { f_IsSatellite: 'Yes' }, ssLag = 0, acts = [], links = [], assigns = [] } = {}) => build({
  acts: [act('X', 16, { Split: 'Yes' }), act('Y', 8, { StartDir: sd(2024, 1, 2, 8) }), act('H', 0, { DPH: 'Hammock', ...ham }), ...acts],
  links: [link('X', 'H', 'SS', ssLag), link('X', 'H', 'FF'), ...links],
  over: { resources: R1, assigns: [...asg('X', 'Y'), ...assigns], schedmate: { interruptions: { mode: 'allow' } } },
});
const level = (spj) => {
  const net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj), yi = net.tasks.findIndex(q => q.code === 'Y');
  const ix = (c) => net.tasks.findIndex(q => q.code === c);
  return { net, model, xi: ix('X'), hi: ix('H'), r: RSC.solveSpiderRsc(net, model, { priorityValues: net.tasks.map((_, i) => (i === yi ? 0 : 1)) }) };
};

t('the net names the main of a satellite', () => {
  const sat = NW.networkFromSpider(file()), h = sat.tasks.find(q => q.code === 'H');
  ok(h.satellite === true && sat.tasks[h.main].code === 'X', 'f_IsSatellite = Yes, links only from X: main = X');
  const plain = NW.networkFromSpider(file({ ham: { f_IsSatellite: 'No' } })).tasks.find(q => q.code === 'H');
  ok(!plain.satellite && plain.main === undefined, 'f_IsSatellite = No: an ordinary hammock');
  const two = NW.networkFromSpider(file({ links: [link('Y', 'H', 'FF')] }));
  ok(two.tasks.find(q => q.code === 'H').main === undefined, 'links from two activities: no single main');
  ok(two.warnings.some(w => /H/.test(w) && /satellite/i.test(w)), 'and a visible warning names the satellite');
  const onTask = NW.networkFromSpider(file({ ham: { f_IsSatellite: 'Yes', DPH: 'Duration', DurPlan: '8' } }));
  ok(!onTask.tasks.find(q => q.code === 'H').satellite, 'the flag means something on a Hammock only');
});

t('levelled: the satellite works where the main works and pauses where the main pauses', () => {
  const l = level(file());
  eq(span(l.r, l.xi), '2024-01-01 08:00 > 2024-01-03 17:00', 'control: X works Mon, pauses Tue for Y, resumes Wed');
  eq(span(l.r, l.hi), '2024-01-01 08:00 > 2024-01-03 17:00', 'H spans X (SS + FF)');
  eq(segs(l.r.pieces[l.hi]), ['01-01 08:00-12:00', '01-01 13:00-17:00', '01-03 08:00-12:00', '01-03 13:00-17:00'], 'H has the pieces of X: Mon and Wed, nothing on Tuesday');
  const ord = level(file({ ham: { f_IsSatellite: 'No' } }));
  ok(!ord.r.pieces[ord.hi], 'an ordinary hammock stays one bar over its span');
});

t('a lag on the satellite: the main\'s pieces are clipped to the satellite span', () => {
  const l = level(file({ ssLag: 10 })); // 10 h after X starts: Mon 8 h + Tue 08-10 -> Tue 10:00
  eq(span(l.r, l.hi), '2024-01-02 10:00 > 2024-01-03 17:00', 'H runs Tue 10:00 to Wed 17:00');
  eq(segs(l.r.pieces[l.hi]), ['01-03 08:00-12:00', '01-03 13:00-17:00'], 'only the part of X that falls inside: Wednesday');
});

t('a main that never pauses gives the satellite no pieces; the spans stay the links\'', () => {
  const spj = build({ acts: [act('X', 16), act('H', 0, { DPH: 'Hammock', f_IsSatellite: 'Yes' })], links: [link('X', 'H', 'SS'), link('X', 'H', 'FF')] });
  const net = NW.networkFromSpider(spj), r = RSC.solveSpiderRsc(net, RSC.readSpiderResourceModel(spj), {}), hi = net.tasks.findIndex(q => q.code === 'H');
  eq(iso(r.S[hi]) + ' > ' + iso(r.F[hi]), '2024-01-01 08:00 > 2024-01-02 17:00', 'H = X');
  ok(!r.pieces[hi], 'no pause, no pieces');
});

t('the satellite books its resource on the main\'s pieces only (RCS-012 booking, resource usage)', () => {
  // H takes R2 (a free crew) under the "quantity" hammock minimum; over a plain span it would book Tuesday as well
  const spj = file({ assigns: [{ OperCode: 'H', ResCode: 'R2', Number: '1', Load: '100' }] });
  const l = level(spj), bk = RSC.hammockBooking(l.net, l.model, l.r, 'quantity');
  eq(bk.find(b => b.code === 'H').hours, 16, 'hammock hours = the 16 working hours of the pieces, not the 24 of the span');
  const ord = level(file({ ham: { f_IsSatellite: 'No' }, assigns: [{ OperCode: 'H', ResCode: 'R2', Number: '1', Load: '100' }] }));
  eq(RSC.hammockBooking(ord.net, ord.model, ord.r, 'quantity').find(b => b.code === 'H').hours, 24, 'control: an ordinary hammock counts its whole span (Tue included)');
});

t('levelled plan for the app: pieces of the satellite feed the Gantt cut', () => {
  const spj = file(), l = level(spj), project = SP.spiderToProject(spj).project, day0 = Date.UTC(2024, 0, 1);
  const run = runSpiderLevel(project, { solved: { ok: true, res: l.r, variants: null, picked: null, optimised: null, augTF: null } });
  const plan = levelledForApp(project, run, { day0 });
  eq(plan.pieces && plan.pieces.H, [[0, 1], [2, 3]], 'H pieces in day indices: Mon and Wed');
  eq(IN.pieceGapsDays(plan, 'H'), [{ x0: 1, x1: 2 }], 'the Gantt cuts Tuesday out of H');
  const a = project.activities.find(x => x.id === 'H');
  ok(a.kind === 'LOE' && a.satellite === true, 'the import carries the flag on the hammock');
  ok(!SP.spiderToProject(file({ ham: { f_IsSatellite: 'No' } })).project.activities.find(x => x.id === 'H').satellite, 'No: no flag');
});

t('imported project: the reduced source keeps f_IsSatellite, so the leveller still gives the satellite its main\'s pieces', () => {
  const src = SP.spiderToProject(file()).project.spiderSource, net = NW.networkFromSpider(src), hi = net.tasks.findIndex(q => q.code === 'H'), xi = net.tasks.findIndex(q => q.code === 'X');
  ok(net.tasks[hi].satellite === true && net.tasks[hi].main === xi, 'the net of the carried source names the main');
  const yi = net.tasks.findIndex(q => q.code === 'Y'), r = RSC.solveSpiderRsc(net, RSC.readSpiderResourceModel(src), { priorityValues: net.tasks.map((_, i) => (i === yi ? 0 : 1)) });
  eq(segs(r.pieces[hi]), ['01-01 08:00-12:00', '01-01 13:00-17:00', '01-03 08:00-12:00', '01-03 13:00-17:00'], 'H has the pieces of X after the import');
});

t('day grid: a satellite follows the planned stage pauses of its main on the Gantt', () => {
  const p0 = E.buildConstruction();
  const p1 = IN.setStages(p0, 'A12', [{ pct: 50, lag: 2 }, { pct: 50, lag: 0 }]).project;
  const ham = (id, satellite, preds) => ({ id, name: id, dur: 0, kind: 'LOE', req: {}, preds, ...(satellite ? { satellite: true } : {}) });
  const both = [{ id: 'A12', type: 'SS' }, { id: 'A12', type: 'FF' }];
  const p = { ...p1, activities: [...p1.activities, ham('SAT', true, both), ham('ORD', false, both), ham('MIX', true, [{ id: 'A12', type: 'SS' }, { id: 'A13', type: 'FF' }])] };
  const A12 = p.activities.find(x => x.id === 'A12'), c = E.solveCPM(p), dd = { S: c.S, F: c.F, kind: 'cpm' };
  const main = AT.satelliteMain(p, p.activities.find(x => x.id === 'SAT'));
  ok(main && main.id === 'A12', 'satelliteMain: all links from A12');
  ok(AT.satelliteMain(p, p.activities.find(x => x.id === 'ORD')) === null, 'not marked: no main');
  ok(AT.satelliteMain(p, p.activities.find(x => x.id === 'MIX')) === null, 'links from two activities: no main');
  ok(AT.satelliteMain(p, A12) === null, 'a normal activity has no main');
  const own = IN.stageGapsDays(p, A12, c.S.A12, E);
  eq(own.length, 1, 'A12 has one planned pause');
  eq(c.S.SAT + ' ' + c.F.SAT, c.S.A12 + ' ' + c.F.A12, 'the engine spans SAT over A12 (SS + FF)');
  eq(IN.pauseGapsDays(p, A12, dd, E), own, 'the main\'s own gaps are unchanged');
  eq(IN.pauseGapsDays(p, p.activities.find(x => x.id === 'SAT'), dd, E), own, 'SAT is cut like A12');
  eq(IN.pauseGapsDays(p, p.activities.find(x => x.id === 'ORD'), dd, E), [], 'an ordinary hammock is one bar');
  // a satellite that starts inside the second piece shows no pause; one that ends inside the pause is clipped to its own end
  const late = { ...dd, S: { ...c.S, SAT: own[0].x1 } };
  eq(IN.pauseGapsDays(p, p.activities.find(x => x.id === 'SAT'), late, E), [], 'starts after the pause: nothing to cut');
  const early = { ...dd, F: { ...c.F, SAT: own[0].x0 + 1 } };
  eq(IN.pauseGapsDays(p, p.activities.find(x => x.id === 'SAT'), early, E), [{ x0: own[0].x0, x1: own[0].x0 + 1 }], 'ends inside the pause: the cut stops at its end');
});

t('F04: the flag is set on a hammock only and the Spider source follows', () => {
  const project = SP.spiderToProject(file({ ham: { f_IsSatellite: 'No' } })).project;
  ok(/hammock/i.test(AT.setFlags(project, 'X', { satellite: true }).error || ''), 'a Duration activity cannot be a satellite');
  const on = AT.setFlags(project, 'H', { satellite: true }).project;
  ok(on.activities.find(x => x.id === 'H').satellite === true, 'H is a satellite');
  eq(on.spiderSource.activities.find(r => r.Code === 'H').f_IsSatellite, 'Yes', 'f_IsSatellite = Yes in the source');
  ok(NW.networkFromSpider(on.spiderSource).tasks.find(q => q.code === 'H').main !== undefined, 'the Spider net now has the main');
  const off = AT.setFlags(on, 'H', { satellite: false }).project;
  eq(off.spiderSource.activities.find(r => r.Code === 'H').f_IsSatellite, 'No', 'cleared: No');
  ok(!off.activities.find(x => x.id === 'H').satellite, 'the flag is gone');
  const asTask = AT.setType(on, 'H', 'Duration').project;
  ok(!asTask.activities.find(x => x.id === 'H').satellite && asTask.spiderSource.activities.find(r => r.Code === 'H').f_IsSatellite === 'No', 'turning it into a Duration activity clears the flag');
});

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
