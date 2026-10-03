// Cluster c03 (Gantt, diagrams, signals): the pure logic of F06 F07 F22 F39 F52 F53 F55 F72, hand-computed expectations,
// scheduling numbers cross-checked against the engine and the Spider minute CPM (never typed in). Node only; the windows are in test-ws-c03-ui.mjs.
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import fs from 'node:fs';
import { createStore, reviveProject, serializeProject } from '../src/projects/store.js';
import { collapseCommand, keyCommand, animateRows, isReduced, flipDeltas, changedCells, toastModel, createProgress, zoomAt, scrubDay, stepFor, FLASH_COLOR, FLASH_MS, GHOST_MS, ROW_MS, TOAST_MS, PROGRESS_DELAY_MS } from '../src/workspace/logic/motion.js';
import { planMove, planDuration, planLink, planUnlink, planSetNet, planCreate, planNewAfter, planDelete, drivingPredOf, impact, menuModel, canEditBar, linkTypeFor } from '../src/workspace/logic/ganttEdit.js';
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

// ---------------------------------------------------------------------------------------------------------------- F22
{
  const wk7 = [1, 1, 1, 1, 1, 1, 1], wk5 = [1, 1, 1, 1, 1, 0, 0], H = 80;
  const mk = (week, acts) => ({ key: 'x', name: 'x', unit: 'd', horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', 'c', week, 0, H) }, resources: [], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '', activities: acts });
  const A = (id, dur, preds = [], extra = {}) => ({ id, name: 'Act ' + id, dur, preds, req: {}, cal: 'c', ...extra });
  const L = (id, type = 'FS') => ({ id, type, lag: 0 });
  // continuous calendar, A(3) -> B(5) -> C(2): B starts day 3, ends 8
  const p7 = mk(wk7, [A('A', 3, [], { wbs: 'G1' }), A('B', 5, [L('A')], { wbs: 'G1' }), A('C', 2, [L('B')], { wbs: 'G2' })]);
  const c7 = E.solveCPM(p7);
  eq([c7.ES.B, c7.EF.B, c7.makespan], [3, 8, 10], 'F22: setup: B runs day 3 to 8, project 10 days');
  const mv = planMove(p7, c7, 'B', 3);
  ok(mv.ok && mv.day === 6 && mv.shiftWd === 3 && mv.label === 'Drag B', 'F22: dragging B 3 days right gives a NET at day 6 (+3 wd), the undo entry is "Drag B"');
  eq(mv.edited.activities[1].cstr, { type: 'SNET', day: 6 }, 'F22: the NET is a SNET constraint on B');
  ok(p7.activities[1].cstr === undefined, 'F22: the plan never mutates the project');
  const c7b = E.solveCPM(mv.edited);
  eq([c7b.ES.B, c7b.EF.B, c7b.ES.C, c7b.makespan], [6, 11, 11, 13], 'F22: after the drag B starts day 6, C follows to 11, the project ends 13');
  eq(impact(c7, c7b), { moved: 2, finishWd: 3 }, 'F22: B and C moved, the finish is 3 wd later');
  const back = planMove(mv.edited, c7b, 'B', -3);
  ok(back.ok && back.day === 3 && back.edited.activities[1].cstr.day === 3, 'F22: dragging back moves the existing NET (no second constraint)');
  eq(planMove(p7, c7, 'B', -2).reason, 'earliest', 'F22: dragging left of what the logic allows, with no NET, changes nothing');
  eq(planMove(p7, c7, 'B', 3, { role: 'viewer' }).reason, 'viewer', 'F22: a viewer cannot drag');
  eq(planMove({ ...p7, activities: p7.activities.map(a => (a.id === 'B' ? { ...a, status: 'Complete', actStart: 3, actFinish: 8 } : a)) }, c7, 'B', 3).reason, 'complete', 'F22: a completed activity cannot be dragged');
  ok(canEditBar({ kind: 'LOE', dur: 3 }).reason === 'loe' && canEditBar({ dur: 0 }, 'planner', { duration: true }).reason === 'milestone', 'F22: LOE and milestone (duration) are refused');
  // Mon-Fri: A(4) Mon-Thu, B starts Friday day 4; one day right = Saturday -> Monday day 7, which is +1 working day
  const p5 = mk(wk5, [A('A', 4), A('B', 3, [L('A')])]);
  const c5 = E.solveCPM(p5);
  eq(c5.ES.B, 4, 'F22: setup: B starts on Friday (day 4)');
  const w5 = planMove(p5, c5, 'B', 1);
  ok(w5.ok && w5.day === 7 && w5.shiftWd === 1, 'F22: a drop on a non-working day snaps to the next working start: Friday + 1 day = Monday, +1 wd');
  // a second constraint slot, and refusing a third
  const two = { ...p7, activities: p7.activities.map(a => (a.id === 'B' ? { ...a, cstr: { type: 'FNLT', day: 30 }, cstr2: { type: 'MSO', day: 5 } } : a)) };
  eq(planMove(two, E.solveCPM(two), 'B', 3).reason, 'slots', 'F22: with two other constraints there is no slot for the NET: refused');
  const one = { ...p7, activities: p7.activities.map(a => (a.id === 'B' ? { ...a, cstr: { type: 'FNLT', day: 30 } } : a)) };
  const o1 = planMove(one, E.solveCPM(one), 'B', 3);
  ok(o1.ok && o1.edited.activities[1].cstr.type === 'FNLT' && o1.edited.activities[1].cstr2.type === 'SNET', 'F22: the NET takes the free second slot, the FNLT stays');
  // Alt-drag duration
  const dur = planDuration(p7, c7, 'B', 6);
  ok(dur.ok && dur.dur === 3 && dur.durWas === 5 && dur.edited.activities[1].dur === 3 && dur.label === 'Resize B', 'F22: Alt-drag of the right end to day 6 gives 3 working days');
  eq(planDuration(p7, c7, 'B', 3).dur, 1, 'F22: the duration never goes below 1 wd');
  eq(planDuration(p7, c7, 'B', 8).reason, 'same', 'F22: no change when the end stays where it was');
  const pv = { ...p7, activities: p7.activities.map(a => (a.id === 'B' ? { ...a, vol: 300, volUnit: 'm2' } : a)) };
  const dp = planDuration(pv, E.solveCPM(pv), 'B', 6);
  eq([dp.prod.volume, dp.prod.unit, dp.prod.perH, dp.prod.perHWas], [300, 'm2', 12.5, 7.5], 'F22: productivity preview: 300 m2 / 3 d = 12.5 m2/h (was 7.5)');
  const p5d = planDuration(p5, c5, 'B', 12);
  eq(p5d.dur, 6, 'F22: on a Mon-Fri calendar from Friday day 4 to day 12 is 6 working days (Fri, then Mon-Fri)');
  // links
  eq(linkTypeFor({}) + linkTypeFor({ shift: true }) + linkTypeFor({ ctrl: true }) + linkTypeFor({ alt: true }), 'FSSSFFSF', 'F22: link modifiers: none FS, Shift SS, Ctrl FF, Alt SF');
  const lk = planLink(p7, 'A', 'C', 'FS');
  ok(lk.ok && lk.label === 'Link A → C FS' && lk.edited.activities[2].preds.length === 2 && lk.edited.activities[2].preds[1].id === 'A', 'F22: A -> C is added as an FS predecessor of C');
  const loop = planLink(p7, 'B', 'A', 'FS');
  eq([loop.ok, loop.reason, loop.path], [false, 'loop', ['A', 'B', 'A']], 'F22: B -> A would close a loop; the path is named A -> B -> A');
  const loop2 = planLink(p7, 'C', 'A', 'SS');
  eq(loop2.path, ['A', 'B', 'C', 'A'], 'F22: C -> A names the longer loop A -> B -> C -> A');
  eq(planLink(p7, 'A', 'A').reason, 'self', 'F22: a self link is refused');
  eq(planLink(p7, 'A', 'B', 'FS').reason, 'exists', 'F22: the same link twice is refused');
  const ch = planLink(p7, 'A', 'B', 'SS');
  ok(ch.ok && ch.changed && ch.edited.activities[1].preds.length === 1 && ch.edited.activities[1].preds[0].type === 'SS', 'F22: an existing link with another type is changed, not duplicated');
  eq(planLink(p7, 'A', 'Z').reason, 'missing', 'F22: an unknown activity is refused');
  eq(planLink(p7, 'A', 'C', 'FS', { role: 'viewer' }).reason, 'viewer', 'F22: a viewer cannot link');
  const ul = planUnlink(p7, 'A', 'B');
  ok(ul.ok && ul.edited.activities[1].preds.length === 0, 'F22: unlink removes the predecessor');
  // create at a date
  const cr = planCreate(p5, 5, { wbs: undefined });
  ok(cr.ok && cr.id === 'A3' && cr.day === 7 && cr.edited.activities.length === 3 && cr.edited.activities[2].dur === 1 && cr.edited.activities[2].cstr.type === 'SNET' && cr.edited.activities[2].cstr.day === 7, 'F22: double-click on Saturday creates A3, 1 d, SNET on Monday (day 7)');
  const cg = planCreate(p7, 20, { wbs: 'G1' });
  eq(cg.edited.activities.map(a => a.id), ['A', 'B', 'A4', 'C'], 'F22: the new activity lands at the end of the nearest group (G1: after B)');
  eq(E.solveCPM(cg.edited).ES.A4, 20, 'F22: the created activity starts at the clicked date');
  eq(planCreate(p7, 5, { role: 'viewer' }).reason, 'viewer', 'F22: a viewer cannot create');
  // menu commands
  const na = planNewAfter(p7, 'B');
  ok(na.ok && na.edited.activities.length === 4 && na.edited.activities[2].preds[0].id === 'B', 'F22: "New activity" after B adds an FS successor');
  const dl = planDelete(p7, 'B');
  ok(dl.ok && dl.edited.activities.length === 2 && dl.edited.activities[1].preds[0].id === 'A', 'F22: deleting B bridges C to A');
  eq(planDelete(mk(wk7, [A('A', 1)]), 'A').reason, 'last', 'F22: the last activity cannot be deleted');
  const sn = planSetNet(p7, 'B', 9);
  ok(sn.ok && sn.day === 9 && sn.edited.activities[1].cstr.day === 9, 'F22: "Set start constraint" puts a SNET');
  // driving predecessor
  const pd = mk(wk7, [A('A', 3), A('E', 1), A('B', 5, [L('A')]), A('C', 2, [L('B'), L('E')])]);
  const dpred = drivingPredOf(pd, E.solveCPM(pd), 'C');
  eq([dpred.id, dpred.type, dpred.lag], ['B', 'FS', 0], 'F22: C is driven by B, not by E (E finishes at day 1)');
  ok(drivingPredOf(pd, E.solveCPM(pd), 'A') === null, 'F22: a start activity has no driving predecessor');
  // menus
  const ids = (m) => m.filter(x => !x.sep).map(x => x.id);
  eq(ids(menuModel('row', { role: 'planner' })), ['props', 'newAfter', 'delete', 'copy'], 'F22: row menu: Properties, New, Delete, Copy');
  eq(ids(menuModel('bar', { role: 'planner', hasPredLinks: true })), ['props', 'newAfter', 'delete', 'linkFrom', 'linkTo', 'removeLinks', 'setNet', 'copy'], 'F22: bar menu adds the link commands and the start constraint');
  eq(ids(menuModel('column', { columnKey: 'ff', hideable: true })), ['autofit', 'hide', 'sortAsc', 'sortDesc', 'columns'], 'F22: column menu: autofit, hide, sort, columns');
  ok(!ids(menuModel('column', { columnKey: 'name', hideable: false })).includes('hide'), 'F22: a column that cannot be hidden has no Hide');
  const area = menuModel('area', { role: 'planner', hasSel: true });
  ok(['reports', 'color', 'filter', 'newHere', 'delete'].every(x => ids(area).includes(x)), 'F22: Gantt-area menu: reports, colour, filter, new, delete');
  eq(area.find(x => x.id === 'reports').sub.map(x => x.id), ['openDiagrams', 'openTrace', 'openFloat', 'openLoB'], 'F22: Reports and diagrams opens F55, F53, F06 and F72');
  const vm = menuModel('bar', { role: 'viewer' });
  ok(vm.find(x => x.id === 'newAfter').disabled === 'viewer' && vm.find(x => x.id === 'props').disabled === undefined && vm.find(x => x.id === 'copy').disabled === undefined, 'F22: a viewer keeps Properties and Copy, create and edit are disabled with the reason');
  ok(menuModel('bar', { role: 'planner' }).every(x => x.disabled === undefined), 'F22: a planner has nothing disabled');
}

// ---------------------------------------------------------------------------------------------------------------- F39
{
  const keys = ['A', 'A / B', 'A / B / C', 'A / D', 'E', 'E / F'];
  const o = (extra) => ({ keys, collapsed: {}, selected: [], ...extra });
  eq(collapseCommand('collapse', o({ selected: ['A'] })), { collapsed: { A: true }, expandLevel: null }, 'F39: Ctrl- collapses the selected phase');
  eq(collapseCommand('expand', o({ selected: ['A / B'], collapsed: { A: true, 'A / B': true } })).collapsed, { A: false, 'A / B': false }, 'F39: Ctrl+ expands the selected phase and the ones above it');
  const nx = collapseCommand('expandNext', o({ selected: ['A'], collapsed: { A: true } }));
  eq([nx.collapsed.A, nx.collapsed['A / B'], nx.collapsed['A / D'], nx.collapsed['A / B / C']], [false, true, true, undefined], 'F39: Ctrl+Shift+ opens A one level: its children stay closed');
  eq(collapseCommand('invert', o({ collapsed: { A: true } })).collapsed, { A: false, 'A / B': true, 'A / B / C': true, 'A / D': true, E: true, 'E / F': true }, 'F39: Ctrl* inverts every phase when none is selected');
  eq(collapseCommand('invert', o({ selected: ['E'], collapsed: { 'E / F': true } })).collapsed, { 'E / F': false, E: true }, 'F39: Ctrl* with a selection inverts that phase and its descendants only');
  eq(collapseCommand({ level: 2 }, o({ collapsed: { A: true } })), { collapsed: {}, expandLevel: 2 }, 'F39: Alt+2 expands to level 2 and clears the individual collapses');
  eq(collapseCommand({ level: 2, selected: true }, o({ selected: ['A'] })).collapsed, { A: false, 'A / B': true, 'A / B / C': true, 'A / D': true }, 'F39: Shift+Alt+2 applies level 2 to the selected phase only (E is untouched)');
  eq(collapseCommand({ level: 1 }, o()).expandLevel, 1, 'F39: Alt+1');
  eq(collapseCommand('collapse', o({ selected: ['ZZ'] })).collapsed, {}, 'F39: a phase that does not exist is ignored');
  const k = (e) => keyCommand(e);
  eq(k({ ctrlKey: true, key: '=', code: 'Equal' }), 'expand', 'F39: Ctrl+= is expand');
  eq(k({ ctrlKey: true, key: '+', code: 'Equal', shiftKey: true }), 'expandNext', 'F39: Ctrl+Shift++ is expand next level');
  eq(k({ ctrlKey: true, key: '-', code: 'Minus' }), 'collapse', 'F39: Ctrl+- is collapse');
  eq(k({ ctrlKey: true, key: '*', code: 'Digit8', shiftKey: true }), 'invert', 'F39: Ctrl+* is invert');
  eq(k({ altKey: true, code: 'Digit3', key: 'e' }), { level: 3, selected: false }, 'F39: Alt+3 is level 3');
  eq(k({ altKey: true, shiftKey: true, code: 'Digit9' }), { level: 9, selected: true }, 'F39: Shift+Alt+9 is level 9 for the selection');
  ok(k({ code: 'Digit1' }) === null && k({ ctrlKey: true, key: 'c', code: 'KeyC' }) === null, 'F39: other keys mean nothing');
  // animation rules
  ok(animateRows(120, false) && animateRows(2000, false) && !animateRows(2001, false) && !animateRows(10, true), 'F39: rows animate up to 2,000 rows and never under reduced motion');
  ok(ROW_MS === 120 && FLASH_MS === 800 && GHOST_MS === 600 && FLASH_COLOR === '#FFF3B0' && TOAST_MS === 3000 && PROGRESS_DELAY_MS === 300, 'F39: the stated timings and colour (120 ms, 800 ms, 600 ms, #FFF3B0, 3 s, 300 ms)');
  ok(isReduced('reduce', false) && !isReduced('full', true) && isReduced('auto', true) && !isReduced('auto', false), 'F39: the motion switch beats the system setting; auto follows it');
  eq(flipDeltas({ a: 0, b: 26, c: 52 }, { a: 0, b: 26, c: 26, d: 52 }), [{ key: 'c', dy: 26 }], 'F39: FLIP: only the row that moved slides back (26 px)');
  // change highlight
  const prev = { S: { A: 0, B: 5, C: 9 }, F: { A: 5, B: 9, C: 12 }, tf: { A: 0, B: 3, C: 0 }, dur: { A: 5, B: 4, C: 3 } };
  const cur = { S: { A: 0, B: 8, C: 12 }, F: { A: 5, B: 12, C: 15 }, tf: { A: 0, B: 3, C: 0 }, dur: { A: 5, B: 4, C: 3 } };
  const ch = changedCells(prev, cur);
  eq(ch.cells, { B: { sd: true, fd: true, dur: false, tf: false }, C: { sd: true, fd: true, dur: false, tf: false } }, 'F39: B and C flash, A does not');
  eq(ch.ghosts, { B: { S: 5, F: 9 }, C: { S: 9, F: 12 } }, 'F39: the moved bars leave a ghost at the old place');
  eq(changedCells(prev, prev).n, 0, 'F39: nothing changed, nothing flashes');
  eq(changedCells(prev, { ...prev, tf: { A: 2, B: 3, C: 0 } }).cells, { A: { sd: false, fd: false, dur: false, tf: true } }, 'F39: a float change flashes the float cell but leaves no ghost');
  eq(changedCells(prev, { S: { ...cur.S, N: 3 }, F: { ...cur.F, N: 4 } }).cells.N, undefined, 'F39: a new activity has no previous run to compare with');
  // toasts
  eq(toastModel({ finish: '14-Mar-25', delta: -3 }), { text: 'Finish 14-Mar-25, -3 wd', detail: '', ms: 3000, tone: 'ok' }, 'F39: success toast "Finish 14-Mar-25, -3 wd", 3 s');
  eq(toastModel({ finish: '14-Mar-25', delta: 0 }).text, 'Finish 14-Mar-25', 'F39: no change, no delta');
  eq(toastModel({ finish: '1-Apr-25', delta: 2, unit: 'd' }).text, 'Finish 1-Apr-25, +2 d', 'F39: later finish: +2 d');
  eq(toastModel({ error: 'LAB 12 of 8 on 03-Sep' }), { text: 'LAB 12 of 8 on 03-Sep', ms: 0, tone: 'error' }, 'F39: an error toast stays until dismissed (ms 0)');
  // progress toast: only after 300 ms
  {
    let now = 0, id = 0; const timers = new Map(); const log = [];
    const setT = (f, ms) => { timers.set(++id, { f, at: now + ms }); return id; }, clearT = (i) => timers.delete(i);
    const advance = (ms) => { now += ms; for (const [i, t] of [...timers]) if (t.at <= now) { timers.delete(i); t.f(); } };
    const pr = createProgress({ show: (l, p) => log.push('show ' + l + ' ' + p), hide: () => log.push('hide'), setT, clearT });
    pr.start('Levelling'); advance(200); pr.done(); advance(500);
    eq(log, [], 'F39: a run shorter than 300 ms shows no progress toast');
    pr.start('Levelling'); advance(299);
    ok(!pr.shown(), 'F39: still hidden at 299 ms');
    advance(1); pr.update(38); advance(900); pr.done();
    eq(log, ['show Levelling null', 'show Levelling 38', 'hide'], 'F39: it appears at 300 ms, follows the progress and hides when the run ends');
  }
  // zoom anchored at the pointer
  {
    const z = zoomAt({ ppd: 8, deltaY: -200, pointerX: 300, scrollLeft: 100 });
    near(z.ppd, 8 * Math.exp(0.3), 'F39: wheel up by 200 zooms in by e^0.3', 1e-9);
    near(((z.scrollLeft + 300) / z.ppd) - ((100 + 300) / 8), 0, 'F39: the date under the pointer stays under it', 1e-9);
    eq(zoomAt({ ppd: 190, deltaY: -2000, pointerX: 0, scrollLeft: 0 }).ppd, 200, 'F39: zoom stops at 200 px/day');
    eq(zoomAt({ ppd: 0.3, deltaY: 2000, pointerX: 0, scrollLeft: 0 }).ppd, 0.2, 'F39: zoom stops at 0.2 px/day');
    ok(zoomAt({ ppd: 8, deltaY: 500, pointerX: 400, scrollLeft: 0 }).scrollLeft >= 0, 'F39: the scroll never goes negative');
  }
  eq([scrubDay(0, 10, 100), scrubDay(0.5, 10, 100), scrubDay(1, 10, 100), scrubDay(2, 10, 100)], [10, 55, 100, 100], 'F39: scrub maps 0..1 onto the data date .. finish');
  eq([stepFor(5), stepFor('0'), stepFor(1000), stepFor(2.4)], [5, 1, 365, 2], 'F39: days per second becomes a whole step');
}

await versionKeeps('F06', { thresholdH: 16, basis: 'finish', unit: 'd', dragCal: '24h', floats: false });

console.log('test-ws-c03: ' + n + ' checks passed');
