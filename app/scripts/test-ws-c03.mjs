// Cluster c03 (Gantt, diagrams, signals): the pure logic of F06 F07 F22 F39 F52 F53 F55 F72, hand-computed expectations,
// scheduling numbers cross-checked against the engine and the Spider minute CPM (never typed in). Node only; the windows are in test-ws-c03-ui.mjs.
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import fs from 'node:fs';
import { createStore, reviveProject, serializeProject } from '../src/projects/store.js';
import { earnedSeries, beamOf, linkFilter, fitNameWidth, asgRows, paneAxis, paletteOf, PALETTE_DEFAULT, isHammock, dcmaCounts, statusLine } from '../src/workspace/logic/ganttPanes.js';
import { reviewModel, reviewSettings, thresholdCritical, consistency, fnltExample, dragSamples, dayGridNet } from '../src/workspace/logic/floatReview.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const near = (a, b, m, tol = 1e-6) => { assert.ok(Math.abs(a - b) <= tol, m + ' (' + a + ' vs ' + b + ')'); n++; };
const START = '2024-07-15';
const riverside = () => E.buildConstruction();
// project.ext data survives Save version and a reload (the store serialises the whole project)
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const store = createStore({ E, storage: mem(), fetchText: async (nm) => fs.readFileSync('public/uploads/' + nm, 'utf8') });
const demoProj = await store.createProject({ from_template: 'demo-j30' });
async function versionKeeps(key, value) {
  const base = (await store.loadVersion(demoProj.cutoffs[0].id)).project;
  const edited = { ...base, ext: { ...(base.ext || {}), [key]: value } };
  const v = await store.saveVersion(demoProj.cutoffs[0].id, { project: edited, startDate: '2025-01-06' });
  const back = (await store.loadVersion(v.id)).project;
  eq(back.ext[key], value, key + ' ext survives Save version and reload');
  const again = await store.saveVersion(v.id, {});
  eq((await store.loadVersion(again.id)).project.ext[key], value, key + ' ext is cloned forward by the next Save version');
}

// ---------------------------------------------------------------------------------------------------------------- F06
{
  const p = riverside(), cpm = E.solveCPM(p);
  const m = reviewModel(p, START, { withDrag: false });
  ok(m.ok && m.source === 'daygrid' && m.rows.length === 30, 'F06: review of the demo is the Spider float set on the day grid');
  ok(m.counts.critical === 15 && cpm.critical.size === 15, 'F06: 15 critical activities at threshold 0 (screen demo data)');
  for (const r of m.rows) near(r.tfD, cpm.TF[r.id], 'F06: Spider TF in days equals the engine TF of ' + r.id);
  for (const r of m.rows) near(r.tfH, cpm.TF[r.id] * 8, 'F06: hours = days x 8 h (' + r.id + ')');
  // threshold in hours: independent count from the engine's TF map
  const cnt = (h) => Object.values(cpm.TF).filter(v => v * 8 <= h + 1e-9).length;
  eq([cnt(0), cnt(8), cnt(80)], [15, 16, 24], 'F06: hand count of TF <= 0 / 8 h / 80 h on the demo');
  for (const h of [0, 8, 80]) ok(reviewModel(p, START, { thresholdH: h, withDrag: false }).counts.critical === cnt(h), 'F06: threshold ' + h + ' h flags ' + cnt(h));
  ok(reviewModel(p, START, { thresholdH: 8, withDrag: false }).rows.filter(r => r.critical && r.id === 'A26').length === 1, 'F06: A26 (TF 1 wd = 8 h) is critical at 8 h');
  // finish basis: LF - EF in hours
  const fin = reviewModel(p, START, { basis: 'finish', withDrag: false });
  ok(fin.rows.every(r => r.floatH === r.finH), 'F06: finish basis reads the finish float');
  // settings are clamped
  eq(reviewSettings({ thresholdH: -5, basis: 'zzz', unit: 'd', dragCal: 'nope' }), { thresholdH: 0, basis: 'start', unit: 'd', dragCal: 'activity', floats: true }, 'F06: bad settings fall back');
  // saved threshold drives the day-grid critical set; none saved = the engine's own set
  ok(thresholdCritical(p, cpm) === null, 'F06: no saved threshold keeps the engine critical set');
  const withT = { ...p, ext: { F06: { thresholdH: 8 } } };
  const set = thresholdCritical(withT, cpm);
  ok(set && set.size === 16 && set.has('A26') && [...cpm.critical].every(id => set.has(id)), 'F06: a saved 8 h threshold widens the set to 16');
}
{
  // worked example: 5-5-5 chain, FNLT on B at day 8 -> makespan 19, TF -4 on A and B, C 0; A and B are target-critical (M), C project-critical (P)
  const x = fnltExample();
  eq([x.makespan, x.makespanWd, x.makespanWithout], [19, 15, 19], 'F06: FNLT example makespan 19 (15 wd), unchanged by the deadline');
  eq(x.rows.map(r => r.tf), [-4, -4, 0], 'F06: TF -4, -4, 0');
  eq(x.rows.map(r => r.tfWithout), [0, 0, 0], 'F06: without the FNLT every activity is on a zero float chain');
  eq(x.rows.map(r => r.type), ['M', 'M', 'P'], 'F06: A and B are target-critical (M), C project-critical (P)');
  // the minute net agrees (FNLT carried as FinDir)
  const m = reviewModel(x.project, '2024-07-01', { withDrag: false });
  eq(m.rows.map(r => Math.round(r.tfD * 100) / 100), [-4, -4, 0], 'F06: the Spider minute CPM gives the same TF in days');
  eq(m.rows.map(r => r.type), ['M', 'M', 'P'], 'F06: the minute model classifies M / M / P too');
  ok(m.rows.every((r, i) => r.critical === (i < 3)), 'F06: all three critical (negative float counts)');
  ok(m.rows[0].neg && m.rows[1].neg && !m.rows[2].neg, 'F06: negative float flagged on A and B');
  ok(m.rows[1].marks.length === 1 && m.rows[1].marks[0].kind === 'nlt', 'F06: B carries the NLT triangle');
}
{
  // DRAG: Fig1 A=3 B=3 C=2 D=0, reverse path -5, calendar drag 3 > duration 2 (engine invariants), and the minute CPM agrees
  const d = dragSamples();
  eq(d.fig1, { A: 3, B: 3, C: 2, D: 0 }, 'F06: Fig1 drag A=3 B=3 C=2 D=0');
  ok(d.reverse.path === -5, 'F06: reverse path drag -5');
  ok(d.calendar.drag === 3 && d.calendar.dur === 2, 'F06: calendar drag 3 > duration 2');
  const m = reviewModel(E.buildDragFig1(), START, {});
  eq(Object.fromEntries(m.rows.map(r => [r.id, Math.round(r.dragD * 1000) / 1000])), { A: 3, B: 3, C: 2, D: 0 }, 'F06: the Spider minute drag equals the day-grid drag on Fig1');
  const noF = reviewModel(E.buildDragFig1(), START, { floats: false });
  eq(noF.rows.map(r => r.dragD), m.rows.map(r => r.dragD), 'F06: "without calculating floats" gives the same drag');
  ok(noF.rows.every(r => r.tfH === null), 'F06: ... and no float columns');
  const cal24 = reviewModel(E.buildDragFig1(), START, { dragCal: '24h' });
  near(cal24.rows[0].dragH, 3 * 24, 'F06: the 24 h drag calendar counts clock hours (finish moves 3 elapsed days = 72 h)')
  near(cal24.rows[0].dragD, 3, 'F06: ... which is 3 days of 24 h');
}
{
  const p = riverside();
  const c = consistency(p, START);
  ok(c.ok && c.agree && c.day.length === 15 && c.setsEqual, 'F06: the two CPMs flag the same 15 activities on the demo');
  const q = { ...p, activities: p.activities.map(a => (a.id === 'A5' ? { ...a, cstr: { type: 'MSO', day: 30 } } : a)) };
  const c2 = consistency(q, START);
  ok(c2.ok && !c2.agree && c2.unmapped.length === 1 && c2.unmapped[0] === 'A5:MSO', 'F06: a constraint the minute net cannot carry is reported, not hidden');
  const net = dayGridNet(p, START);
  ok(net.options.profile === 'spider' && net.tasks.every(t => t.plainCal === t.cal), 'F06: the day grid net runs in the Spider profile');
}

// ---------------------------------------------------------------------------------------------------------------- F07
{
  const H = 40, wk7 = [1, 1, 1, 1, 1, 1, 1];
  const mk = (acts) => ({ key: 'x', name: 'x', unit: 'd', horizon: H, defaultCal: 'all7', calendars: { all7: E.makeCalendar('all7', '24/7', wk7, 0, H) }, resources: [{ id: 'LAB', name: 'Laborers', cap: 4, rate: 10, color: '#3E7CB1' }, { id: 'EXC', name: 'Excavators', cap: 2, rate: 20, color: '#C88A2D' }], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '', activities: acts });
  const L = (id, type = 'FS', lag = 0) => ({ id, type, lag });
  const A = (id, dur, preds = [], req = {}) => ({ id, name: 'Act ' + id, dur, preds, req, cal: 'all7' });
  // A->B->C->F, A->D, E->C, G->F : hand chains
  const p = mk([A('A', 3), A('B', 5, [L('A')], { LAB: 2, EXC: 1 }), A('C', 2, [L('B'), L('E')]), A('D', 4, [L('A')]), A('E', 1), A('F', 2, [L('C'), L('G')]), A('G', 1)]);
  const key = (b) => [...b].sort().join(' ');
  eq(key(beamOf(p, 'B').links), 'A>B B>C C>F', 'F07: the beam of B is A>B, B>C, C>F (not A>D, E>C, G>F)');
  eq(key(beamOf(p, 'B').ids), 'A B C F', 'F07: the beam of B holds A B C F');
  eq(key(beamOf(p, 'C').links), 'A>B B>C C>F E>C', 'F07: the beam of C also holds its other feeder E>C');
  eq(key(beamOf(p, 'A').links), 'A>B A>D B>C C>F', 'F07: the beam of A holds its two branches');
  const cpm = E.solveCPM(p);
  ok(linkFilter(p, cpm, {}) === null, 'F07: no link filter draws every link');
  eq(key(linkFilter(p, cpm, { drivingOnly: true })), 'A>B A>D B>C C>F', 'F07: driving links: A>B, A>D, B>C, C>F (E>C and G>F finish early, they do not drive)');
  eq(key(linkFilter(p, cpm, { beamOf: 'B', drivingOnly: true })), 'A>B B>C C>F', 'F07: beam of B, driving only');
  eq(fitNameWidth(['abc', 'abcdefghij']), 120, 'F07: a short name keeps the minimum column');
  eq(fitNameWidth(['x'.repeat(30)]), Math.ceil(30 * 6.2 + 30), 'F07: fit = longest name x 6.2 px + 30');
  eq(fitNameWidth(['x'.repeat(200)]), 360, 'F07: fit is capped at 360 px');
  const ar = asgRows(p, p.activities[1], { B: 3 }, { B: 8 }, {});
  eq(ar.map(r => r.rid + ':' + r.units + ':' + r.color), ['LAB:2:#3E7CB1', 'EXC:1:#C88A2D'], 'F07: B has two assignment rows, LAB 2 u then EXC 1 u, in the resource colours');
  ok(asgRows(p, p.activities[0], {}, {}, {}).length === 0, 'F07: an activity without resources has no assignment rows');
  const ax = paneAxis(900, 112);
  eq(ax.map(t => t.label), ['0', '450', '900'], 'F07: pane y-axis 0 / 450 / 900');
  ok(ax[0].y === 106 && ax[2].y === 6, 'F07: 0 sits at the bottom pad, the maximum at the top pad');
  eq(paneAxis(5000, 30).map(t => t.label), ['0', '5000'], 'F07: a low pane has two ticks');
  eq(paletteOf(null), PALETTE_DEFAULT, 'F07: default palette');
  eq(paletteOf({ F07: { palette: { normal: '#1a2b3c', critical: 'red', hammock: '#00ff00' } } }).normal, '#1A2B3C', 'F07: a project colour overrides the default');
  ok(paletteOf({ F07: { palette: { critical: 'red' } } }).critical === PALETTE_DEFAULT.critical, 'F07: a non-hex colour is ignored');
  ok(PALETTE_DEFAULT.hammock === '#B08CD8', 'F07: hammock purple #B08CD8');
  ok(isHammock({ kind: 'LOE' }) && isHammock({ type: 'hammock' }) && !isHammock({ kind: 'x' }), 'F07: hammock and level of effort share the encoding');
  // earned value history from actuals: a complete BAC 1000 over days 0..10, an active BAC 400 at 50 % from day 10, data date 20
  const ep = { dataDate: 20, activities: [{ id: 'X', status: 'Complete', actStart: 0, actFinish: 10 }, { id: 'Y', status: 'Active', actStart: 10, remain: 5 }, { id: 'Z' }] };
  const bac = { X: 1000, Y: 400, Z: 300 }, ev = earnedSeries(ep, a => bac[a.id], a => (a.id === 'Y' ? 50 : 0));
  eq([ev[0].v, ev[5].v, ev[10].v, ev[15].v, ev[20].v], [0, 500, 1000, 1100, 1200], 'F07: earned value 0 / 500 / 1000 / 1100 / 1200 at days 0 / 5 / 10 / 15 / 20 (X linear, Y linear to 200)');
  ok(earnedSeries({ dataDate: 0, activities: [] }, () => 1, () => 0) === null && earnedSeries({ dataDate: 20, activities: [{ id: 'Z' }] }, () => 1, () => 0) === null, 'F07: no progress, no earned value series');
  const dc = dcmaCounts(E.buildConstruction(), E.solveCPM(E.buildConstruction()));
  eq([dc.noPred, dc.noSucc], [0, 0], 'F07: the demo has one project start and one sink, both badged, not counted (DCMA 0 / 0)');
  const dc2 = dcmaCounts(p, cpm);
  eq([dc2.noPred, dc2.noSucc], [2, 1], 'F07: starts A E G minus the project start A = 2; ends D F minus the sink F = 1 (the DCMA exclusions)');
  eq(statusLine({ n: 30, linkBeam: 'A14', drivingOnly: true, counts: { noPred: 1, noSucc: 1 }, tableW: 420, ppd: 8, cursor: '12-Sep-24' }), '30 activities · Links: beam of A14, driving only · no predecessors 1 · no successors 1 · table 420 px · 8 px/day · cursor 12-Sep-24', 'F07: status line');
}

await versionKeeps('F06', { thresholdH: 16, basis: 'finish', unit: 'd', dragCal: '24h', floats: false });

console.log('test-ws-c03: ' + n + ' checks passed');
