// Cluster c03 (Gantt, diagrams, signals): the pure logic of F06 F07 F22 F39 F52 F53 F55 F72, hand-computed expectations,
// scheduling numbers cross-checked against the engine and the Spider minute CPM (never typed in). Node only; the windows are in test-ws-c03-ui.mjs.
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import fs from 'node:fs';
import { createStore, reviveProject, serializeProject } from '../src/projects/store.js';
import { markersSvg, signalFor, markerOf, signalFromRule, describeSignal, validateSignal, signalsOf, DEFAULT_SIGNALS, typesOf, typeOf, typeStyle, lineCss, DPH_TYPES, VIEW_OTHER, ICONS } from '../src/workspace/logic/signals.js';
import { indicatorTiles, earnedFraction, plannedFraction } from '../src/workspace/logic/indicators.js';
import { presetRule, colorOf } from '../src/analysis/gantt/colors.js';
import { writeXlsx } from '../src/analysis/quality/xlsx.js';
import { ganttSvg } from '../src/analysis/gantt/svgExport.js';
import { unzipSync, strFromU8 } from 'fflate';
import { collapseCommand, keyCommand, animateRows, isReduced, flipDeltas, changedCells, toastModel, createProgress, zoomAt, scrubDay, stepFor, FLASH_COLOR, FLASH_MS, GHOST_MS, ROW_MS, TOAST_MS, PROGRESS_DELAY_MS } from '../src/workspace/logic/motion.js';
import { planMove, planDuration, planLink, planUnlink, planSetNet, planCreate, planNewAfter, planDelete, drivingPredOf, impact, menuModel, canEditBar, linkTypeFor } from '../src/workspace/logic/ganttEdit.js';
import { planPaste, planFill, planClear, planFilterValue, planNewPhase, planExclude, planEnclose, planAddToPerformance, planCut, cellKeyOf } from '../src/workspace/logic/ganttCmds.js';
import { rowText, textsOfCol, fitWidth } from '../src/workspace/logic/ganttColFit.js';
import { copyRows } from '../src/workspace/logic/bulkEdit.js';
import { readRecord } from '../src/workspace/logic/perfInput.js';
import { scenarioTrendPanel, mcTrendPanel } from '../src/workspace/logic/ganttPanes.js';
import { setDur } from '../src/workspace/logic/riskScenarios.js';
import { earnedSeries, beamOf, linkFilter, fitNameWidth, asgRows, paneAxis, paletteOf, PALETTE_DEFAULT, isHammock, dcmaCounts, statusLine } from '../src/workspace/logic/ganttPanes.js';
import { explainWhy, delayReasons, reasonText, workingIntervals } from '../src/workspace/logic/whyTrace.js';
import { aoaLayout, ranksOf, layeredLayout, neighbourhood, wbsTree, obsTree, proposeLink, sceneSvg, DIAGRAMS, NODE } from '../src/workspace/logic/diagrams.js';
import { fieldCatalog, fieldValue, setupOf, lobModel, segmentsCross, lobScene, lobSvg, zoneStatus, zonesFromPoints, autoPlaceByZone, lobDemo, PALETTE } from '../src/workspace/logic/lob.js';
import { COL_GROUPS, COL_ALT, filterChooser } from '../src/workspace/logic/colChooser.js';
import { SPIDER_COLS, CHOOSABLE_COLS, spiderCell, spiderSortValue } from '../src/analysis/gantt/spiderCols.js';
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
  eq(reviewSettings({ thresholdH: -5, basis: 'zzz', unit: 'd', dragCal: 'nope' }), { thresholdH: 0, basis: 'finish', unit: 'd', dragCal: 'activity', floats: true }, 'F06: bad settings fall back');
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
  eq(ids(menuModel('row', { role: 'planner', cellKey: 'dur' })), ['props', 'why', 'newAfter', 'delete', 'copy', 'paste', 'clear', 'fill', 'filterValue', 'link', 'editCell'], 'F22: row menu: Properties, Why?, New, Delete, Copy, Paste, Clear, Fill, Filter by value, Link, Edit cell');
  eq(ids(menuModel('row', { role: 'planner' })), ['props', 'why', 'newAfter', 'delete', 'copy', 'paste', 'link'], 'F22: a row clicked outside a cell has no cell commands (Clear, Fill, Filter, Edit)');
  eq(ids(menuModel('bar', { role: 'planner', hasPredLinks: true })), ['props', 'why', 'newAfter', 'delete', 'linkFrom', 'linkTo', 'removeLinks', 'setNet', 'copy', 'fill'], 'F22: bar menu adds the link commands, the start constraint and Fill');
  eq(ids(menuModel('column', { columnKey: 'ff', hideable: true })), ['autofit', 'hide', 'fillDown', 'sortAsc', 'sortDesc', 'filterValue', 'columns'], 'F22: column menu: autofit, hide, fill down, sort, filter by value, columns');
  ok(!ids(menuModel('column', { columnKey: 'name', hideable: false })).includes('hide'), 'F22: a column that cannot be hidden has no Hide');
  const area = menuModel('area', { role: 'planner', hasSel: true });
  ok(['reports', 'color', 'filter', 'newHere', 'delete'].every(x => ids(area).includes(x)), 'F22: Gantt-area menu: reports, colour, filter, new, delete');
  ok(['addPerf', 'newPhase', 'exclude', 'enclose', 'payment', 'copy', 'cut', 'paste'].every(x => ids(area).includes(x)), 'F22: Gantt-area menu also: Add to Performance Input, New phase, Exclude, Enclose, Payment schedule, Copy, Cut, Paste');
  ok(!ids(menuModel('area', { role: 'planner', hasSel: false })).some(x => ['addPerf', 'exclude', 'enclose', 'cut', 'delete'].includes(x)), 'F22: without a selected activity the area menu has no command on it');
  eq(area.find(x => x.id === 'reports').sub.map(x => x.id), ['openDiagrams', 'openTrace', 'openFloat', 'openLoB'], 'F22: Reports and diagrams opens F55, F53, F06 and F72');
  const vm = menuModel('bar', { role: 'viewer' });
  ok(vm.find(x => x.id === 'newAfter').disabled === 'viewer' && vm.find(x => x.id === 'props').disabled === undefined && vm.find(x => x.id === 'copy').disabled === undefined, 'F22: a viewer keeps Properties and Copy, create and edit are disabled with the reason');
  ok(menuModel('bar', { role: 'planner' }).every(x => x.disabled === undefined), 'F22: a planner has nothing disabled');
}

// F22 menu commands wired to the F26 / F21 / F34 logic
{
  const wk7 = [1, 1, 1, 1, 1, 1, 1], H = 80;
  const mk = (acts) => ({ key: 'x', name: 'x', unit: 'd', horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', 'c', wk7, 0, H) }, resources: [], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '', activities: acts });
  const A = (id, dur, preds = [], extra = {}) => ({ id, name: 'Act ' + id, dur, preds, req: {}, cal: 'c', ...extra });
  const L = (id) => ({ id, type: 'FS', lag: 0 });
  const p = mk([A('A', 3, [], { wbs: 'G1' }), A('B', 5, [L('A')], { wbs: 'G1' }), A('C', 2, [L('B')], { wbs: 'G2' })]);
  const ctx = { cpm: E.solveCPM(p), unit: 'wd' }, order = ['A', 'B', 'C'];
  eq([cellKeyOf('sd'), cellKeyOf('fd'), cellKeyOf('dur'), cellKeyOf('name'), cellKeyOf('zzz')], ['start', 'finish', 'dur', 'name', null], 'F22: a Gantt column maps to its table field');
  // Paste / Cut
  const clip = copyRows(p, ['A']);
  const ps = planPaste(p, clip, 'B');
  ok(ps.ok && ps.edited.activities.length === 4 && ps.edited.activities[2].name === 'Act A (copy)' && ps.ids.length === 1 && /Paste/.test(ps.label), 'F22: Paste puts the copied activity after B with a new id');
  eq(planPaste(p, clip, 'B', { role: 'viewer' }).reason, 'viewer', 'F22: a viewer cannot paste');
  eq(planPaste(p, null, 'B').reason, 'noclip', 'F22: nothing copied: Paste says so');
  const ct = planCut(p, 'B');
  ok(ct.ok && ct.clip.acts.length === 1 && ct.edited.activities.length === 2 && ct.edited.activities.find(a => a.id === 'C').preds.some(l => l.id === 'A'), 'F22: Cut copies B and deletes it, C is bridged to A');
  // Fill (row: from the row above) and Fill down (column: from this row to the end of its phase)
  const fr = planFill(p, order, 'B', 'dur', { scope: 'row' }, ctx);
  ok(fr.ok && fr.edited.activities[1].dur === 3 && fr.changed === 1 && /Fill/.test(fr.label), 'F22: Fill on B takes the duration of the row above (3 wd)');
  eq(planFill(p, order, 'A', 'dur', { scope: 'row' }, ctx).reason, 'first', 'F22: the first row has nothing above to fill from');
  const fd = planFill(p, order, 'A', 'dur', { scope: 'column' }, ctx);
  ok(fd.ok && fd.edited.activities.map(a => a.dur).join() === '3,3,2' && fd.changed === 1, 'F22: Fill down from A copies 3 wd to B only (C is in another phase)');
  eq(planFill(p, order, 'B', 'tf', { scope: 'row' }, ctx).reason, 'cell', 'F22: a computed column cannot be filled');
  eq(planFill(p, order, 'B', 'dur', { scope: 'row', role: 'viewer' }, ctx).reason, 'viewer', 'F22: a viewer cannot fill');
  // Clear
  const pn = mk([A('A', 3, [], { notes: 'hello' })]);
  const cl = planClear(pn, 'A', 'notes', {}, ctx);
  ok(cl.ok && !cl.edited.activities[0].notes, 'F22: Clear empties the Notes cell');
  eq(planClear(p, 'A', 'dur', {}, ctx).reason, 'cell', 'F22: Clear refuses a cell that cannot be empty (duration)');
  eq(planClear(p, 'A', 'tf', {}, ctx).reason, 'cell', 'F22: Clear refuses a computed cell');
  // Filter by value
  const fv = planFilterValue(p, 'B', 'dur', ctx);
  eq([fv.ids, fv.label], [['B'], 'Dur = 5'], 'F22: Filter by value on B duration 5 keeps B');
  eq(planFilterValue(p, 'A', 'wbs', ctx).ids, ['A', 'B'], 'F22: Filter by value on the WBS cell keeps the phase G1');
  const tm = new Map([['A', '3'], ['B', 'X'], ['C', '2']]);
  eq(planFilterValue(p, 'B', 'dur', ctx, { texts: tm }).ids, ['B'], 'F22: the filter prefers the text the table already holds over a re-derivation');
  const tu = new Map([['A', 'zzz']]);
  eq(planFilterValue(p, 'A', 'dur', ctx, { texts: tu }).ids, ['A'], 'F22: rows the map does not hold fall back to the engine text');
  eq(textsOfCol('dur', p.activities, {}).join(), '3,5,2', 'F22: textsOfCol reads the text every rendered row holds for the column');
  eq(textsOfCol('zzz', p.activities, {}), null, 'F22: a column the table does not hold says so with no texts');
  eq(rowText('dur', p.activities[1], {}), '5', 'F22: rowText reads one row through the same field map');
  eq(fitWidth('Dur', ['3', '5']), 51, 'F22: fitWidth counts the longest text plus the header and the padding');
  eq(fitWidth('', ['x'.repeat(200)]), 700, 'F22: fitWidth clamps at 700 px, the widest the table allows');
  eq(fitWidth('', ['a']), 30, 'F22: two characters plus padding is what fitWidth returns for a short column');
  let expanded = 0;
  const stubs = p.activities.map((a, i) => ({ aid: a.id, a, lvl: i }));
  const lazyDurs = textsOfCol('dur', stubs, {}, { colText: (c, a) => (c === 'dur' ? a.dur + ' d' : undefined), expand: (r) => { expanded++; return r; }, sum: { dur: '100 d', sd: '17/09/2025 08:00', fd: '25/12/2026 17:00' } });
  eq([lazyDurs.join(), expanded], ['3 d,5 d,2 d,100 d', 0], 'F22: lazy stub extraction uses colText + summary row without expanding full rows');
  const longStubs = [{ aid: 'L1', a: { id: 'L1', name: 'Install Topsides Jacket Module' }, lvl: 3 }];
  const lazyNames = textsOfCol('name', longStubs, {}, { colText: (c, a) => (c === 'name' ? a.name : undefined) });
  ok(fitWidth('ACTIVITY', lazyNames) > fitWidth('ACTIVITY', ['Install Topsides Jacket Module']), 'F22: WBS indentation on ACTIVITY column adds indent padding to fitWidth');
  ok(fitWidth('START', textsOfCol('sd', stubs, {}, { colText: () => '17/09/2025 08:00', sum: { sd: '17/09/2025 08:00' } })) >= 128, 'F22: datetime START column fitWidth never shrinks below 16-char date + padding');
  const spLists = { sp: [{ k: 'ff', key: 'sp_ff' }] };
  const spRows = [{ spCells: [{ text: '12 d' }] }];
  eq([textsOfCol('ff', spRows, spLists).join(), textsOfCol('sp_ff', spRows, spLists).join()], ['12 d', '12 d'], 'F22: Spider columns match both bare sortKey and sp_-prefixed column key');
  const bigActs = Array.from({ length: 3782 }, (_, i) => ({ id: 'A' + i, name: 'Act ' + i, dur: (i % 20) + 1, cal: 'wd5', wbs: 'W' + (i % 10), preds: [] }));
  const bigP = { ...p, activities: bigActs };
  const t0 = performance.now();
  const bigFv = planFilterValue(bigP, 'A5', 'dur', { unit: 'wd' });
  const bigMs = performance.now() - t0;
  ok(bigFv.ok && bigFv.ids.length === 189 && bigMs < 500, 'F22: Filter by value on 3,782 activities completes fast (' + Math.round(bigMs) + ' ms) with exact matches');
  const customFv = planFilterValue(bigP, 'A5', null, { unit: 'wd' }, { texts: new Map(bigActs.map(a => [a.id, a.dur === 6 ? '6 d' : 'other'])), label: 'P6 Dur' });
  eq([customFv.ok, customFv.ids.length, customFv.label], [true, 189, 'P6 Dur = 6 d'], 'F22: Filter by value supports non-catalog table columns via precomputed texts');
  // New phase, Exclude, Enclose
  const np = planNewPhase(p, { id: 'B' });
  ok(np.ok && np.edited.activities.length === 4 && np.edited.activities.some(a => a.wbs === 'New phase') && /phase/i.test(np.label), 'F22: New phase after B at the same level gets its first activity');
  eq(planNewPhase(p, { id: 'B', role: 'viewer' }).reason, 'viewer', 'F22: a viewer cannot add a phase');
  const ex = planExclude(p, 'B');
  ok(ex.ok && !ex.edited.activities.find(a => a.id === 'B').wbs, 'F22: Exclude from structure takes B out of its phase');
  eq(planExclude(ex.edited, 'B').reason, 'nophase', 'F22: an activity already outside every phase says so');
  const en = planEnclose(p, 'B');
  eq(en.edited.activities.find(a => a.id === 'B').wbs, 'G1 / New phase', 'F22: Enclose wraps B into a new phase under G1');
  // Add to Performance Input
  const pf = planAddToPerformance(p, 'B');
  ok(pf.ok && readRecord(pf.edited).input.ids.join() === 'B', 'F22: Add to Performance Input lists B in the F34 input');
  eq(planAddToPerformance(pf.edited, 'B').reason, 'already', 'F22: adding it twice says it is already there');
  eq(planAddToPerformance(p, 'B', { role: 'viewer' }).reason, 'viewer', 'F22: a viewer cannot add to the performance input');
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

// ---------------------------------------------------------------------------------------------------------------- F52
{
  const S = signalsOf(null);
  const col = (sig, v) => { const h = signalFor(S[sig], v); return h && h.code; };
  eq([-3, 0, 0.9, 1, 4.99, 5, 40].map(v => col('SIG_TF', v)), ['R', 'R', 'R', 'A', 'A', 'G', 'G'], 'F52: SIG_TF: below 1 red, 1 to 5 amber, 5 and up green (from inclusive, to exclusive)');
  eq([0, 1, 1.9, 2, 3, 4, 4.5, 5].map(v => col('COD_SIG01', v)), [null, 'M', 'M', 'S', 'C', 'I', 'I', null], 'F52: COD_SIG01: 1 M yellow, 2 S green, 3 C red, 4 I blue, nothing outside');
  eq(signalFor(S.COD_SIG01, 1).color, '#D9A400', 'F52: COD_SIG01 value 1 is yellow');
  eq([signalFor(S.SIG_SPI, 0.94).code, signalFor(S.SIG_SPI, 0.8999).code, signalFor(S.SIG_SPI, 1.02).code, signalFor(S.SIG_CPI, 1.02).code], ['A', 'R', 'G', 'G'], 'F52: the screen demo: SPI 0.94 amber, CPI 1.02 green');
  eq([signalFor(S.SIG_SP, 0.62).code, signalFor(S.SIG_BUF, 0.41).code], ['R', 'A'], 'F52: the screen demo: success probability 62 % red, buffer 41 % amber');
  eq(signalFor(S.SIG_COST, 1).code + signalFor(S.SIG_COST, 1.02).code + signalFor(S.SIG_COST, 1.06).code, 'GAR', 'F52: SIG_COST: <= 1 green, up to 1.05 amber, above red');
  ok(signalFor(S.SIG_TF, null) === null && signalFor(S.SIG_TF, '') === null && signalFor(null, 3) === null && signalFor(S.SIG_TF, NaN) === null, 'F52: no value, no signal');
  eq(describeSignal(S.SIG_SPI, c => ({ '#C2410C': 'red', '#E0A02D': 'amber', '#2F6B4F': 'green' }[c])), '< 0.9 R red · 0.9 to 1 A amber · >= 1 G green', 'F52: the tooltip names the thresholds');
  // markers: an icon the target cannot draw falls back to the colour dot
  const mk = markerOf(S.SIG_TF, 0), fb = markerOf({ intervals: [{ from: null, to: null, color: '#112233', icon: 'nonsense', code: 'X' }] }, 5);
  ok(mk.glyph === ICONS.streetlight && !mk.fallback && mk.color === '#C2410C', 'F52: the street-light marker draws a dot in the interval colour');
  ok(fb.fallback === true && fb.glyph === ICONS.dot && fb.color === '#112233', 'F52: an unsupported icon falls back to the colour');
  // the Gantt colour rule becomes a signal with the same colours for every value
  for (const name of ['criticality', 'float']) {
    const rule = presetRule(name), sig = signalFromRule(rule);
    const probes = [-9, -1, -0.0001, -0.00005, 0, 0.0001, 0.5, 1, 4.99, 5, 5.0001, 10, 20, 44, 44.1, 300];
    ok(probes.every(v => (signalFor(sig, v) || {}).color === colorOf(rule, v)), 'F52: the "' + name + '" colour rule as a signal gives the rule\'s colour for ' + probes.length + ' values');
    ok(validateSignal(sig).length === 0, 'F52: ... and it is a valid signal (' + sig.intervals.length + ' intervals)');
  }
  // validation
  ok(validateSignal({ code: 'X', intervals: [] }).length >= 2, 'F52: a one-letter code and no interval are refused');
  ok(validateSignal({ code: 'SIG_A', intervals: [{ from: 0, to: 5, color: '#112233' }, { from: 3, to: 9, color: '#445566' }] }).some(e => /overlap/.test(e)), 'F52: overlapping intervals are refused');
  ok(validateSignal({ code: 'SIG_A', intervals: [{ from: 5, to: 5, color: '#112233' }] }).some(e => /below/.test(e)), 'F52: from must be below to');
  ok(validateSignal({ code: 'SIG_A', intervals: [{ from: 0, to: 5, color: 'red' }] }).some(e => /#rrggbb/.test(e)), 'F52: a colour must be #rrggbb');
  eq(validateSignal(S.SIG_TF), [], 'F52: the default signals are valid');
  ok(DEFAULT_SIGNALS.every(sg => validateSignal(sg).length === 0), 'F52: every default signal validates');
  // a project's own signal overrides or adds by code; an invalid one is ignored
  const mine = { F52: { signals: [{ code: 'SIG_TF', name: 'mine', field: 'tf', intervals: [{ from: null, to: 10, code: 'X', color: '#123456' }] }, { code: 'SIG_NEW', field: 'dur', intervals: [{ from: null, to: null, color: '#654321', code: 'N' }] }, { code: 'b', intervals: [] }] } };
  const sm = signalsOf(mine);
  ok(sm.SIG_TF.name === 'mine' && sm.SIG_NEW && !sm.b && Object.keys(sm).length === DEFAULT_SIGNALS.length + 1, 'F52: ext.F52.signals overrides by code, adds new ones and drops invalid ones');
  // types
  const T0 = typesOf(null);
  eq(Object.keys(T0), DPH_TYPES, 'F52: six DPH types');
  ok(T0.Hammock.line === 'bracket' && T0.Milestone.line === 'diamond' && T0.Switch.line === 'dashdot' && T0.Trigger.line === 'dotted' && T0.Hammock.color === '#B08CD8', 'F52: default styles: hammock bracket purple, milestone diamond, switch dash-dot, trigger dotted');
  const T1 = typesOf({ F52: { types: { Duration: { color: '#0000ff', line: 'dashed', show2d: true, desc: 'x' }, Hammock: { color: 'nope', line: 'zigzag' } } } });
  ok(T1.Duration.color === '#0000FF' && T1.Duration.line === 'dashed' && T1.Duration.show2d === true && T1.Duration.desc === 'x', 'F52: a type style is edited without touching activities');
  ok(T1.Hammock.color === T0.Hammock.color && T1.Hammock.line === 'bracket', 'F52: a bad colour or line form is ignored');
  eq([typeOf({ dur: 3 }), typeOf({ dur: 0 }), typeOf({ kind: 'LOE', dur: 5 }), typeOf({ type: 'Productivity', dur: 5 }), typeOf({ type: 'Zzz', dur: 5 })], ['Duration', 'Milestone', 'Hammock', 'Productivity', 'Duration'], 'F52: the type of an activity');
  eq(typeStyle(T1, { dur: 4 }).color, '#0000FF', 'F52: the style of a Duration activity follows the types table');
  eq(lineCss('solid', '#112233'), 'background:#112233;', 'F52: solid line form');
  ok(/dashed #112233/.test(lineCss('dashed', '#112233')) && /dotted #112233/.test(lineCss('dotted', '#112233')) && /border-bottom:none/.test(lineCss('bracket', '#112233')), 'F52: dashed, dotted and bracket forms');
  // View > Other
  ok(VIEW_OTHER.length === 11, 'F52: View > Other lists eleven entries');
  eq(VIEW_OTHER.filter(e => !e.built).map(e => e.id + ':' + e.story), ['userfields:SP-12-02', 'books:SP-13-01', 'statistic:SP-AA-25', 'areas:SP-AA-25'], 'F52: entries that are not built carry their story id');
  ok(VIEW_OTHER.filter(e => e.built).every(e => e.opens), 'F52: every built entry opens an existing screen');
}
{
  // indicator tiles, hand-computed on a 15 day project: A 10 d (cost 1000) then B 5 d (cost 500), continuous calendar
  const H = 400, wk7 = [1, 1, 1, 1, 1, 1, 1];
  const base = (extra = {}, acts) => ({ key: 'x', name: 'x', unit: 'd', horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', 'c', wk7, 0, H) }, resources: [], dayCost: 1000, deadlineWd: null, penaltyPerDay: 0, currency: '£',
    activities: acts || [{ id: 'A', name: 'A', dur: 10, preds: [], req: {}, cal: 'c', cost: 1000 }, { id: 'B', name: 'B', dur: 5, preds: [{ id: 'A', type: 'FS', lag: 0 }], req: {}, cal: 'c', cost: 500 }], ...extra });
  const tiles = (p, o = {}) => Object.fromEntries(indicatorTiles({ project: p, cpm: E.solveCPM(p), fmtDate: (t) => 'D' + t, ...o }).map(t => [t.key, t]));
  const t0 = tiles(base());
  eq(t0.finish.value, 'D14', 'F52: finish tile shows the finish date (the last working day, UX-04)');
  eq(t0.finish.sub, 'no deadline set', 'F52: no deadline, no margin');
  ok(t0.finish.hit === null, 'F52: ... and no signal colour');
  eq([tiles(base({ deadlineWd: 20 })).finish.hit.code, tiles(base({ deadlineWd: 18 })).finish.hit.code, tiles(base({ deadlineWd: 14 })).finish.hit.code], ['G', 'A', 'R'], 'F52: margin 5 wd green, 3 wd amber, -1 wd red');
  eq(tiles(base({ deadlineWd: 14 })).finish.sub, '1 d past the deadline', 'F52: a missed deadline says so');
  ok(/SIG_FIN: /.test(t0.finish.title) && /< 0 R red/.test(t0.finish.title), 'F52: the tooltip carries the thresholds');
  // cost
  eq([t0.cost.value, t0.cost.sub], ['£2k', 'schedule cost £15k = time-related overhead £15k · idle £0'], 'F52 / AUD2-B5: the cost tile is the BAC 1,000 + 500 = £1,500 like the header; the schedule cost 15 d x £1,000 = £15,000 is the sub line');
  eq([1450, 1200, 2000].map(b => tiles(base({ ext: { F52: { budget: b } } })).cost.hit.code), ['A', 'R', 'G'], 'F52: with a budget the cost tile is coloured: BAC 1500 / 1450 = 1.03 amber, / 1200 = 1.25 red, / 2000 = 0.75 green');
  const un = tiles(base({ dayCost: 0 }, [{ id: 'A', name: 'A', dur: 10, preds: [], req: {}, cal: 'c' }]));
  eq([un.cost.state, un.cost.note, un.spi.note, un.cpi.note], ['unavailable', 'cost not set up', 'cost not set up', 'cost not set up'], 'F52: without any cost the tiles say "cost not set up" instead of drawing zero');
  // SPI and CPI at data date 5: A active, 5.3 days remain -> 47 % earned = 470; PV = 1000 x 5/10 = 500
  // (a 150 day project so the remaining days stay whole: A 100 d cost 1000 active from day 0, B 50 d cost 500, data date 50)
  const act = (remain, extra = {}) => base({ dataDate: 50 }, [{ id: 'A', name: 'A', dur: 100, preds: [], req: {}, cal: 'c', cost: 1000, status: 'Active', actStart: 0, remain, ...extra }, { id: 'B', name: 'B', dur: 50, preds: [{ id: 'A', type: 'FS', lag: 0 }], req: {}, cal: 'c', cost: 500 }]);
  near(earnedFraction({ status: 'Active', dur: 100, remain: 53 }), 0.47, 'F52: earned fraction of an active activity = 1 - remaining / duration', 1e-9);
  near(plannedFraction(0, 100, 50), 0.5, 'F52: planned fraction at day 50 of a 0..100 span', 1e-12);
  const sp = tiles(act(53));
  eq([sp.spi.value, sp.spi.hit.code, sp.spi.sub], ['0.94', 'A', 'EV / PV at the data date'], 'F52: SPI = 470 / 500 = 0.94 amber: earned 47 % of 1000, planned 50 % of 1000 at the data date (the screen demo)');
  eq([tiles(act(60)).spi.value, tiles(act(60)).spi.hit.code, tiles(act(40)).spi.value, tiles(act(40)).spi.hit.code], ['0.80', 'R', '1.20', 'G'], 'F52: SPI 0.80 red, 1.20 green');
  eq(sp.cpi.note, 'no actual cost entered', 'F52: CPI needs an actual cost: none entered, so the tile says so');
  const cp = tiles(act(53, { actCost: 460 }));
  eq([cp.cpi.value, cp.cpi.hit.code], ['1.02', 'G'], 'F52: CPI = 470 / 460 = 1.02 green (the screen demo)');
  eq(tiles(base()).spi.note, 'no progress yet: the data date is the project start', 'F52: no data date, no SPI');
  // success probability from a Monte Carlo result: 100 samples, 62 finish within the deadline day
  const finish = [Array.from({ length: 100 }, (_, i) => (i < 62 ? 14 : 20))];
  const spt = tiles(base({ deadlineWd: 15 }), { risk: { result: { finish } } });
  eq([spt.sp.value, spt.sp.hit.code], ['62%', 'R'], 'F52: success probability 62 % red (the screen demo)');
  eq(tiles(base({ deadlineWd: 15 })).sp.note, 'run a Monte Carlo (Risk tab)', 'F52: no simulation yet: the tile says how to get one');
  eq(tiles(base()).sp.note, 'no deadline set', 'F52: no deadline, no success probability');
  // buffer: 12 wd buffer, baseline finish 10, finish now 15 -> 5 / 12 = 41.7 %
  const bt = tiles(base({ ext: { F52: { buffer: { sizeWd: 12, baseWd: 10 } } } }));
  eq([bt.buffer.value, bt.buffer.hit.code, bt.buffer.sub], ['42%', 'A', '5 of 12 wd consumed'], 'F52: buffer 5 of 12 wd consumed = 42 %, amber');
  eq(tiles(base()).buffer.note, 'no buffer defined', 'F52: no buffer defined, no tile value');
  eq(Object.keys(t0), ['finish', 'cost', 'spi', 'cpi', 'sp', 'buffer'], 'F52: the six tiles in order');
  // the Riverside demo itself: finish, cost; SPI/CPI/SP/buffer honestly unavailable
  const rp = E.buildConstruction(), rt = tiles(rp);
  ok(rt.finish.value === 'D128' && rt.cost.state === 'ok' && rt.spi.state === 'unavailable' && rt.cpi.state === 'unavailable', 'F52: on the demo the finish and cost tiles are real, SPI and CPI say why they are not');
}
{
  // exports: signal colours reach the SVG and the XLSX
  const xl = writeXlsx([{ name: 'Gantt', rows: [['ID', 'SIGNAL'], ['A1', 'G'], ['A2', 'R'], ['A3', '']], fills: { '1,1': '#2f6b4f', '2,1': '#C2410C', '3,1': '#2F6B4F' } }]);
  const z = unzipSync(xl), sty = strFromU8(z['xl/styles.xml']), sh = strFromU8(z['xl/worksheets/sheet1.xml']);
  ok(/rgb="FF2F6B4F"/.test(sty) && /rgb="FFC2410C"/.test(sty), 'F52: the XLSX holds the signal colours as cell fills');
  ok((sty.match(/<fill><patternFill patternType="solid">/g) || []).length === 2, 'F52: equal colours share one fill (2 distinct)');
  ok(/<c r="B2" s="1" t="inlineStr">/.test(sh) && /<c r="B3" s="2" t="inlineStr">/.test(sh) && /<c r="B4" s="1"\/>/.test(sh), 'F52: the cells point at their fill (an empty coloured cell is written too)');
  ok(/styles\+xml/.test(strFromU8(z['[Content_Types].xml'])) && /rIdStyles/.test(strFromU8(z['xl/_rels/workbook.xml.rels'])), 'F52: the styles part is registered');
  const plain = unzipSync(writeXlsx([{ name: 'A', rows: [['x', 1]] }]));
  ok(!plain['xl/styles.xml'] && !/ s="\d/.test(strFromU8(plain['xl/worksheets/sheet1.xml'])), 'F52: a workbook without fills has no styles part, as before');
  const m = { title: 't', cols: [{ label: 'ID', w: 40, just: 'center' }, { label: 'SIGNAL', w: 60, just: 'flex-start' }], rows: [{ kind: 'act', h: 20, cells: ['A1', 'G'], cellColors: [null, '#2F6B4F'] }], top: [], bottom: [], chartW: 100, headH: 46 };
  const svg = ganttSvg(m);
  ok(/<rect x="43" y="\d+(\.\d+)?" width="54" height="16" rx="3" fill="#2F6B4F"\/>/.test(svg), 'F52: the SVG draws the signal cell in its colour');
}

// ---------------------------------------------------------------------------------------------------------------- F53
{
  const H = 400, wk7 = [1, 1, 1, 1, 1, 1, 1], wk5 = [1, 1, 1, 1, 1, 0, 0];
  const mk = (week, acts, extra = {}) => ({ key: 'x', name: 'x', unit: 'd', horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', 'Five day week', week, 0, H) }, resources: [{ id: 'X', name: 'Crane', cap: 1, rate: 10, color: '#3E7CB1' }], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '', activities: acts, ...extra });
  const A = (id, dur, preds = [], extra = {}) => ({ id, name: 'Act ' + id, dur, preds, req: {}, cal: 'c', ...extra });
  const L = (id, type = 'FS', lag = 0) => ({ id, type, lag });
  // resource: A(3) and B(2) both need the one crane; AIRL places A first, B waits until day 3; C follows B
  const pr = mk(wk7, [A('A', 3, [], { req: { X: 1 } }), A('B', 2, [], { req: { X: 1 } }), A('C', 1, [L('B')])]);
  const cp = E.solveCPM(pr), lv = E.airl(pr, ['A', 'B', 'C']);
  eq([lv.S.B, lv.F.B, lv.events.find(e => e.id === 'B').delayed], [3, 5, 3], 'F53: setup: B waits for the crane until day 3');
  const wb = explainWhy({ project: pr, cpm: cp, plan: lv, id: 'B' });
  eq([wb.ok, wb.reason, wb.placedLater, wb.placedLaterWd, wb.early.S, wb.S], [true, 'resource', 3, 3, 0, 3], 'F53: B is resource-delayed by 3 wd against its early start 0');
  eq([wb.resource.resource, wb.resource.cap, wb.resource.used, wb.resource.units, wb.resource.blockers.map(b => b.id), wb.resource.freeFrom, wb.resource.conflictDay], ['X', 1, 1, 1, ['A'], 3, 2], 'F53: the binding resource X (1 of 1 busy on day 2), held by A, free from day 3');
  eq(wb.resource.histogram.filter(h => h.day >= 0 && h.day <= 4).map(h => h.used), [1, 1, 1, 0, 0], 'F53: the usage strip: A holds X on days 0 to 2, free from 3');
  eq(explainWhy({ project: pr, cpm: cp, plan: lv, id: 'C' }).upstream, [{ id: 'A', via: 'resource' }, { id: 'B', via: 'link' }, { id: 'C', via: 'end' }], 'F53: the driving chain of C: A holds the crane for B (resource), B drives C (link)');
  const dr = delayReasons({ project: pr, cpm: cp, plan: lv });
  eq(dr.counts, { resource: 1, limit: 0, link: 1, constraint: 0, empty: 1, total: 3 }, 'F53: reasons: A none (starts at the project start), B resource, C link');
  eq(reasonText(dr.byId.get('B')), 'resource · X ← A +3wd', 'F53: the column text names the resource, the holder and the delay');
  eq(reasonText(dr.byId.get('C')), 'link · B FS', 'F53: link reason names the driving predecessor');
  eq(reasonText(dr.byId.get('A')), '', 'F53: an activity at the project start has no reason');
  // the unlevelled CPM: nothing resource-delayed, links only
  const wc = explainWhy({ project: pr, cpm: cp, plan: cp, id: 'B' });
  eq([wc.reason, wc.resource, wc.levelled], ['', null, false], 'F53: on the plain CPM B starts at the project start: no reason, no resource analysis');
  // constraints: A(4); B SNET 10 (binds), C SNET 4 (equals the precedence date), D SNLT 20 (late only), E MSO 2 (pins earlier than logic)
  const pc = mk(wk7, [A('A', 4), A('B', 2, [L('A')], { cstr: { type: 'SNET', day: 10 } }), A('C', 2, [L('A')], { cstr: { type: 'SNET', day: 4 } }), A('D', 2, [L('A')], { cstr: { type: 'SNLT', day: 20 } }), A('E', 2, [L('A')], { cstr: { type: 'MSO', day: 2 } })]);
  const cc = E.solveCPM(pc);
  const wB = explainWhy({ project: pc, cpm: cc, id: 'B' }), wC = explainWhy({ project: pc, cpm: cc, id: 'C' }), wD = explainWhy({ project: pc, cpm: cc, id: 'D' }), wE = explainWhy({ project: pc, cpm: cc, id: 'E' });
  eq([wB.reason, wB.bindingConstraint.type, wB.bindingConstraint.effect, wB.S, wB.formula.precedence, wB.formula.constraint], ['constraint', 'SNET', 'pushes', 10, 4, 10], 'F53: SNET 10 on B is later than the logic (4): it controls the start');
  eq([wC.reason, wC.bindingConstraint, wC.constraints[0].effect], ['link', null, 'equals'], 'F53: SNET 4 on C equals its precedence date and does not bind: the reason is the link');
  eq([wD.reason, wD.constraints[0].effect, wD.constraints[0].binding], ['link', 'late', false], 'F53: SNLT acts on the late dates only, never as the reason for a start');
  eq([wE.reason, wE.bindingConstraint.effect, wE.S], ['constraint', 'pins-earlier', 2], 'F53: a mandatory start before the logic pins the activity earlier');
  eq(delayReasons({ project: pc, cpm: cc }).counts, { resource: 0, limit: 0, link: 2, constraint: 2, empty: 1, total: 5 }, 'F53: reasons on the constraint project: 2 constraint, 2 link, 1 none');
  eq(reasonText(delayReasons({ project: pc, cpm: cc }).byId.get('B'), (d) => 'D' + d), 'constraint · SNET D10', 'F53: constraint text names type and date');
  // calendar: five-day week, A(7) Monday start, runs Mon-Fri then Mon-Tue; B follows on Wednesday
  const pk = mk(wk5, [A('A', 7), A('B', 3, [L('A')]), A('C', 2, [L('B')]), A('S', 5), A('W', 2, [L('S')])]);
  const ck = E.solveCPM(pk);
  const iv = workingIntervals(pk, ck, 'A');
  eq([iv.runs.map(r => [r.from, r.to, r.days]), iv.gaps, iv.days, iv.hours], [[[0, 5, 5], [7, 9, 2]], [{ from: 5, to: 7 }], 7, 56], 'F53: A (7 wd) has two working intervals, 5 + 2 days, a 2-day weekend gap, 56 working hours');
  eq(workingIntervals(pk, ck, 'B').runs.map(r => [r.from, r.to]), [[9, 12]], 'F53: B (3 wd) fits one run, Wed to Fri');
  eq(workingIntervals(pk, ck, 'C').runs.map(r => [r.from, r.to]), [[14, 16]], 'F53: C: two days, Mon-Tue, after the weekend gap');
  const wW = explainWhy({ project: pk, cpm: ck, id: 'W' });
  eq([wW.S, wW.calendar.precedenceDay, wW.calendar.precedenceWorking, wW.calendar.startWorking, wW.calendar.name, wW.calendar.hoursPerDay, wW.calendar.workingDays], [7, 5, false, true, 'Five day week', 8, 5], 'F53: W is driven to Saturday (day 5, off) and starts on the next working day (day 7)');
  ok(wW.calendar.week.slice(0, 7).join() === 'true,true,true,true,true,false,false', 'F53: the calendar week is reported Mon to Sun');
  eq(wW.driver && [wW.driver.id, wW.driver.type, wW.driver.lag], ['S', 'FS', 0], 'F53: the driving link of W is S FS 0');
  eq(wW.links.map(l => [l.id, l.implied, l.drives]), [['S', 5, true]], 'F53: the link table gives each link its implied start and whether it drives');
  // two links, only the later one drives: D after B (finish 12) and C(finish 16 on the 5-day week, start Mon)
  const pd = mk(wk7, [A('P', 3), A('Q', 6), A('R', 2, [L('P'), { id: 'Q', type: 'SS', lag: 2 }])]);
  const cd = E.solveCPM(pd), wR = explainWhy({ project: pd, cpm: cd, id: 'R' });
  eq(wR.links.map(l => [l.id, l.implied, l.drives]), [['P', 3, true], ['Q', 2, false]], 'F53: R has two links: P FS implies day 3 (drives), Q SS+2 implies day 2');
  // cost: resources build-up vs a stated cost
  const pcost = mk(wk7, [A('A', 4, [], { req: { X: 2 } }), A('B', 4, [], { req: { X: 1 }, cost: 500 }), A('C', 2)]);
  const cco = E.solveCPM(pcost);
  const xa = explainWhy({ project: pcost, cpm: cco, id: 'A', field: 'cost' }).cost, xb = explainWhy({ project: pcost, cpm: cco, id: 'B', field: 'cost' }).cost;
  eq([xa.source, xa.total, xa.lines], ['resources', 80, [{ resource: 'X', name: 'Crane', units: 2, days: 4, rate: 10, amount: 80 }]], 'F53: cost of A = 2 crane x 4 d x 10 = 80 from the resources');
  eq([xb.source, xb.total, xb.fixed], ['fixed', 500, 500], 'F53: a stated activity cost replaces the resource build-up');
  eq(explainWhy({ project: pcost, cpm: cco, id: 'C', field: 'cost' }).cost.source, 'none', 'F53: no resources and no cost: nothing to explain');
  // progress: a complete activity and a started one have no delay reason
  const pp = mk(wk7, [A('A', 4, [], { status: 'Complete', actStart: 0, actFinish: 4 }), A('B', 6, [L('A')], { status: 'Active', actStart: 4, remain: 3 }), A('C', 2, [L('B')])], { dataDate: 6 });
  const cpp = E.solveCPM(pp), rp = delayReasons({ project: pp, cpm: cpp });
  eq([rp.byId.get('A').kind, rp.byId.get('B').kind, rp.byId.get('C').kind], ['', '', 'link'], 'F53: complete and started activities are not delayed; C follows B');
  eq(workingIntervals(pp, cpp, 'A').runs.map(r => [r.from, r.to]), [[0, 4]], 'F53: a completed activity shows its actual interval');
  // Spider RSC rows: their own delay record is the reason
  const rows = new Map([['A', { delay: null }], ['B', { delay: { kind: 'resource', resource: 'LAB', resourceName: 'Labour', blocker: 'A', delayMs: 3 * 86400000 } }], ['C', { delay: { kind: 'logic', driver: { pred: 'B', type: 'FS', lag: 0 } } }]]);
  const rs = delayReasons({ project: pr, cpm: cp, plan: cp, spiderRows: rows });
  eq([rs.byId.get('B').kind, rs.byId.get('B').resource, rs.byId.get('B').wd, rs.byId.get('C').kind, rs.byId.get('C').pred, rs.counts], ['resource', 'LAB', 3, 'link', 'B', { resource: 1, limit: 0, link: 1, constraint: 0, empty: 1, total: 3 }], 'F53: a Spider RSC run supplies its own reason: resource LAB blocked by A, then the logic driver');
  eq(explainWhy({ project: pr, cpm: cp, plan: cp, id: 'B', spiderRow: rows.get('B') }).resource.resource, 'LAB', 'F53: the trace of a Spider-levelled activity names the Spider resource');
  ok(explainWhy({ project: pr, cpm: cp, id: 'nope' }).ok === false, 'F53: an unknown activity is refused, not guessed');
  // the Riverside demo: reasons are consistent with the engine events (delayed > 0 <=> resource)
  const rv = E.buildConstruction(), rcpm = E.solveCPM(rv), rlv = E.airl(rv, E.makeOrder(rv, 'LST'));
  const rr = delayReasons({ project: rv, cpm: rcpm, plan: rlv });
  ok(rlv.events.every(e => (e.delayed > 0) === (rr.byId.get(e.id).kind === 'resource')), 'F53: Riverside: an activity is "resource" exactly when the engine delayed it (' + rr.counts.resource + ' of ' + rr.counts.total + ')');
  ok([...rr.byId.entries()].filter(([, r]) => r.kind === 'resource').every(([id, r]) => r.resource && r.blocker && r.wd > 0), 'F53: Riverside: every resource reason names the resource, the holder and the delay');
  ok(rv.activities.every(a => explainWhy({ project: rv, cpm: rcpm, plan: rlv, id: a.id, field: 'finish' }).ok), 'F53: Riverside: every activity can be explained (finish)');
  ok(rv.activities.every(a => { const w = explainWhy({ project: rv, cpm: rcpm, plan: rlv, id: a.id }); return w.upstream[w.upstream.length - 1].id === a.id; }), 'F53: Riverside: every driving chain ends at the activity itself');
}

// ---------------------------------------------------------------------------------------------------------------- F55
{
  const H = 300, wk7 = [1, 1, 1, 1, 1, 1, 1];
  const mk = (acts, extra = {}) => ({ key: 'x', name: 'Net', unit: 'd', horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', 'c', wk7, 0, H) }, resources: [{ id: 'X', name: 'Crane', cap: 5, rate: 10 }, { id: 'Y', name: 'Crew', cap: 5, rate: 20 }], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '£', activities: acts, ...extra });
  const A = (id, dur, preds = [], extra = {}) => ({ id, name: 'Act ' + id, dur, preds, req: {}, cal: 'c', ...extra });
  const L = (id, type = 'FS', lag = 0) => ({ id, type, lag });
  // ranks: A -> B -> D, A -> C -> D, E alone; a long chain A -> B -> C -> D with A -> D keeps D at rank 3
  const ids = ['A', 'B', 'C', 'D', 'E'], pm = { B: [{ id: 'A' }], C: [{ id: 'A' }], D: [{ id: 'B' }, { id: 'C' }], A: [], E: [] };
  const rk = ranksOf(ids, (i) => pm[i]);
  eq([...ids].map(i => rk.rank.get(i)), [0, 1, 1, 2, 0], 'F55: rank = longest predecessor chain (A0 B1 C1 D2 E0)');
  const pm2 = { A: [], B: [{ id: 'A' }], C: [{ id: 'B' }], D: [{ id: 'C' }, { id: 'A' }] };
  eq(ranksOf(['A', 'B', 'C', 'D'], (i) => pm2[i]).rank.get('D'), 3, 'F55: a shortcut link does not shorten the longest chain (D stays at rank 3)');
  const cyc = ranksOf(['P', 'Q'], (i) => (i === 'P' ? [{ id: 'Q' }] : [{ id: 'P' }]));
  ok(cyc.cyclic === true, 'F55: a loop in the links is reported, not a crash');
  // layered layout: crossing removed by the barycentre sweep; D (pred A) sits above C (pred B)
  const pn = mk([A('A', 2), A('B', 2), A('C', 2, [L('B')]), A('D', 2, [L('A')])]);
  const cn = E.solveCPM(pn), ln = layeredLayout(pn, { cpm: cn, critical: new Set() });
  const nd = Object.fromEntries(ln.nodes.map(n => [n.id, n]));
  eq([nd.A.rank, nd.B.rank, nd.C.rank, nd.D.rank], [0, 0, 1, 1], 'F55: layout ranks');
  eq([nd.A.row, nd.B.row, nd.D.row, nd.C.row], [0, 1, 0, 1], 'F55: ordering inside a rank follows the predecessors: no crossing (D above C)');
  eq([nd.D.x, nd.D.y, nd.C.y, nd.A.x], [NODE.w + NODE.gx, 0, NODE.h + NODE.gy, 0], 'F55: x = rank x (width + gap), y = row x (height + gap)');
  eq([ln.shown, ln.total, ln.ranks], [4, 4, 2], 'F55: the layout reports shown / total / ranks');
  const e1 = ln.edges.find(e => e.from === 'A' && e.to === 'D');
  eq([e1.x1, e1.y1, e1.x2, e1.y2], [NODE.w, NODE.h / 2, NODE.w + NODE.gx, NODE.h / 2], 'F55: an edge leaves the right middle of the predecessor and enters the left middle of the successor');
  ok(/^M172,23 C/.test(e1.d), 'F55: the edge path is a cubic curve starting at the predecessor');
  // critical nodes and links: only a driving link between two critical nodes is red
  const pc = mk([A('A', 3), A('B', 5, [L('A')]), A('C', 1, [L('A')]), A('D', 2, [L('B'), L('C')])]);
  const cc = E.solveCPM(pc), crit = new Set(pc.activities.filter(a => cc.TF[a.id] <= 0).map(a => a.id));
  eq([...crit].sort(), ['A', 'B', 'D'], 'F55: setup: A B D are critical, C has float');
  const lc = layeredLayout(pc, { cpm: cc, critical: crit });
  eq(Object.fromEntries(lc.edges.map(e => [e.from + e.to, e.critical])), { AB: true, AC: false, BD: true, CD: false }, 'F55: critical links are the driving links between critical nodes (A-B, B-D)');
  const lo = layeredLayout(pc, { cpm: cc, critical: crit, criticalOnly: true });
  eq([lo.nodes.map(n => n.id).sort(), lo.edges.length, lo.shown, lo.total], [['A', 'B', 'D'], 2, 3, 4], 'F55: critical only keeps the critical nodes and the links between them');
  eq(lc.scene.boxes.find(b => b.id === 'B').tone + lc.scene.boxes.find(b => b.id === 'C').tone, 'critnormal', 'F55: critical boxes are red-toned');
  // non-FS links carry their type and lag
  const ps = mk([A('A', 3), A('B', 2, [L('A', 'SS', 3)])]);
  const ls = layeredLayout(ps, { cpm: E.solveCPM(ps), critical: new Set() });
  eq([ls.scene.paths[0].label, ls.scene.paths[0].dash], ['SS +3', true], 'F55: an SS +3 link is dashed and labelled');
  // trace of the driving chain
  const lt = layeredLayout(pc, { cpm: cc, critical: crit, trace: ['A', 'B', 'D'] });
  eq([lt.nodes.filter(n => n.traced).map(n => n.id), lt.edges.filter(e => e.traced).map(e => e.from + e.to).sort()], [['A', 'B', 'D'], ['AB', 'BD']], 'F55: the traced chain marks its nodes and the links between them');
  // predecessors / successors of one activity
  const nbp = neighbourhood(pc, cc, 'D', { critical: crit });
  eq([nbp.preds.map(p => p.id + (p.link.driving ? '*' : '')), nbp.succs.length, nbp.scene.boxes.length], [['B*', 'C'], 0, 3], 'F55: D has predecessors B (driving) and C, no successors');
  eq(nbp.notes, ['B → D driving', 'C → D ' + cc.TF.C + ' wd float'], 'F55: the notes say which link drives and the float of the others');
  // Riverside demo
  const rv = E.buildConstruction(), rc = E.solveCPM(rv), rcrit = new Set(rv.activities.filter(a => rc.TF[a.id] <= 0).map(a => a.id));
  const nb12 = neighbourhood(rv, rc, 'A12', { critical: rcrit });
  eq([nb12.preds.map(p => p.id), nb12.succs.map(s => s.id), nb12.notes], [['A9', 'A11'], ['A14'], ['A9 → A12 driving', 'A11 → A12 10 wd float', 'A12 → A14 driving']], 'F55: Riverside A12: predecessors A9 (driving) and A11 (10 wd float), successor A14 (driving)');
  const lr = layeredLayout(rv, { cpm: rc, critical: rcrit }), lcr = layeredLayout(rv, { cpm: rc, critical: rcrit, criticalOnly: true });
  eq([lr.shown, lr.total, lcr.shown, lcr.total, lr.cyclic], [30, 30, rcrit.size, 30, false], 'F55: Riverside layered network: 30 nodes; critical only ' + rcrit.size);
  ok(lr.nodes.every(n => n.rank === 0 ? rv.activities.find(a => a.id === n.id).preds.length === 0 : rv.activities.find(a => a.id === n.id).preds.every(p => lr.nodes.find(q => q.id === p.id).rank < n.rank)), 'F55: Riverside: every node ranks strictly after its predecessors');
  // WBS: nested paths, hand-computed roll-up on a continuous calendar
  const pw = mk([A('A', 4, [], { wbs: 'Civil / Earthworks', req: { X: 1 } }), A('B', 6, [L('A')], { wbs: 'Civil / Earthworks', req: { X: 2 } }), A('C', 3, [L('B')], { wbs: 'Civil / Roads', cost: 500 }), A('D', 5, [], { wbs: 'MEP' }), A('E', 2)]);
  const cw = E.solveCPM(pw), tw = wbsTree(pw, cw, { critical: new Set(['A', 'B', 'C']) });
  const byName = Object.fromEntries(tw.nodes.map(n => [n.path || 'root', n]));
  eq([byName['Civil / Earthworks'].roll.S, byName['Civil / Earthworks'].roll.F, byName['Civil / Earthworks'].roll.wd, byName['Civil / Earthworks'].roll.cost], [0, 10, 10, 4 * 10 + 6 * 2 * 10], 'F55: Earthworks rolls up A + B: days 0 to 10, 10 wd, cost 40 + 120');
  eq([byName.Civil.roll.S, byName.Civil.roll.F, byName.Civil.roll.cost, byName.Civil.roll.nCrit], [0, 13, 160 + 500, 3], 'F55: Civil rolls up its children: finish day 13, cost 160 + the stated 500, 3 critical');
  eq([byName.MEP.roll.wd, byName.MEP.roll.cost, byName['(no WBS)'].roll.wd], [5, 0, 2], 'F55: MEP 5 wd, no cost; an activity with no WBS hangs under "(no WBS)"');
  eq([tw.root.children.map(c => c.name), tw.root.roll.wd], [['Civil', 'MEP', '(no WBS)'], 13], 'F55: root children are the top phases; the project rolls up to 13 wd');
  eq(tw.scene.boxes.length, 6, 'F55: the WBS scene has a box per node (root, 3 phases, 2 sub-phases = 6)');
  const tc = wbsTree(pw, cw, { collapsed: new Set(['wbs:Civil']) });
  eq([tc.scene.boxes.length, tc.scene.boxes.find(b => b.id === 'wbs:Civil').fold], [4, 'closed'], 'F55: collapsing Civil hides its two sub-phases');
  eq(tw.scene.boxes.find(b => b.id === 'wbs:Civil').fold, 'open', 'F55: an expanded node says so');
  const tsel = wbsTree(pw, cw, { selected: 'D' });
  eq(tsel.scene.boxes.filter(b => b.selected).map(b => b.id).sort(), ['wbs:MEP', 'wbs:root'], 'F55: the nodes that contain the selected activity are marked (selection persists)');
  // Riverside WBS against numbers computed here from the CPM
  const rw = wbsTree(rv, rc, { critical: rcrit });
  const rates = Object.fromEntries(rv.resources.map(r => [r.id, r.rate]));
  const costOf = (a) => (a.cost > 0 ? a.cost : Object.entries(a.req || {}).reduce((t, [r, u]) => t + u * rates[r] * a.dur, 0));
  eq(rw.root.children.map(c => c.name), ['Set-up & enabling', 'Groundworks & foundations', 'Superstructure', 'Envelope', 'Internals & MEP', 'Externals & handover'], 'F55: Riverside has the six phases of the demo');
  ok(rw.root.children.every(c => { const mem = rv.activities.filter(a => a.wbs === c.name), S = Math.min(...mem.map(a => rc.S[a.id])), F = Math.max(...mem.map(a => rc.F[a.id])); return c.roll.S === S && c.roll.F === F && c.roll.cost === mem.reduce((t, a) => t + costOf(a), 0) && c.roll.nCrit === mem.filter(a => rcrit.has(a.id)).length; }), 'F55: Riverside: each phase rolls up the CPM dates, the cost and the critical count of its activities');
  eq(Math.round(rw.root.roll.cost), Math.round(rv.activities.reduce((t, a) => t + costOf(a), 0)), 'F55: the root cost is the sum of every activity cost');
  // OBS: default = root + one node per resource; custom structure rolls up the branch
  const od = obsTree(pw, cw, null);
  eq([od.root.name, od.root.children.map(c => c.name)], ['Net team', ['X · Crane', 'Y · Crew']], 'F55: the default OBS is a root and one node per resource');
  eq(od.root.children.map(c => c.roll.cost), [4 * 1 * 10 + 6 * 2 * 10, 0], 'F55: a resource node costs units x duration x rate (X: 40 + 120, Y: 0)');
  const obs = { nodes: [{ id: 'r', name: 'Team', parent: null, person: 'R. Hale', resources: [] }, { id: 'a', name: 'Civil crew', parent: 'r', person: 'T. Mbeki', resources: [] }, { id: 'b', name: 'Cranes', parent: 'a', person: '', resources: ['X'] }, { id: 'c', name: 'Crews', parent: 'r', person: '', resources: ['Y'] }] };
  const oc = obsTree(pw, cw, obs);
  const oa = oc.nodes.find(n => n.id === 'a'), ob = oc.nodes.find(n => n.id === 'b');
  eq([oa.roll.cost, ob.roll.cost, oa.person, oa.ids.sort()], [160, 160, 'T. Mbeki', ['A', 'B']], 'F55: a parent node rolls up its child: Civil crew = the cranes branch, with its responsible person');
  eq([oc.scene.boxes.length, oc.orphans, obsTree(pw, cw, { nodes: obs.nodes.slice(0, 3) }).orphans], [4, [], ['Y']], 'F55: a resource that is in no node is reported as not in the structure');
  const lines = oc.scene.boxes.find(b => b.id === 'a').lines.join(' | ');
  ok(/T\. Mbeki/.test(lines), 'F55: the box shows the responsible person');
  // OBS tree survives a broken structure: parent loop and unknown parent
  const bad = obsTree(pw, cw, { nodes: [{ id: 'r', name: 'R', parent: null, resources: [] }, { id: 'p', name: 'P', parent: 'q', resources: [] }, { id: 'q', name: 'Q', parent: 'p', resources: ['X'] }] });
  ok(bad.root.id === 'r' && bad.scene.boxes.length >= 1, 'F55: a parent loop in the saved OBS does not break the chart');
  // drag-to-link proposal
  const pr = proposeLink(pc, 'C', 'B', 'FS');
  const after = E.solveCPM(pr.edited);
  eq([pr.ok, pr.before.start, pr.after.start, pr.before.tf, pr.after.tf, pr.delta.start], [true, cc.S.B, after.S.B, cc.TF.B, after.TF.B, after.S.B - cc.S.B], 'F55: a link proposal reports the target start and total float before and after from the engine CPM');
  eq([pr.label, pc.activities.find(a => a.id === 'B').preds.length, pr.edited.activities.find(a => a.id === 'B').preds.length], ['Link C → B FS', 1, 2], 'F55: the proposal is an edited copy; the project itself is not touched');
  const lp = proposeLink(pc, 'D', 'A', 'FS');
  eq([lp.ok, lp.reason, lp.path], [false, 'loop', ['A', 'B', 'D', 'A']], 'F55: a link that closes a loop is refused and the loop is named');
  eq([proposeLink(pc, 'A', 'B', 'FS').reason, proposeLink(pc, 'A', 'A', 'FS').reason, proposeLink(pc, 'A', 'ZZ', 'FS').reason, proposeLink(pc, 'C', 'B', 'FS', { role: 'viewer' }).reason], ['exists', 'self', 'missing', 'viewer'], 'F55: existing link, self link, unknown activity and viewer are refused with a reason');
  const chg = proposeLink(pc, 'A', 'B', 'SS');
  eq([chg.ok, chg.changed, chg.edited.activities.find(a => a.id === 'B').preds.find(l => l.id === 'A').type], [true, true, 'SS'], 'F55: drawing another type over an existing link proposes changing it');
  const rp = proposeLink(rv, 'A8', 'A11', 'FS'), rq = E.solveCPM(rp.edited);
  eq([rp.ok, rp.before.tf, rp.after.tf, rp.before.finishWd, rp.after.finishWd], [true, rc.TF.A11, rq.TF.A11, rc.makespanWd, rq.makespanWd], 'F55: Riverside A8 → A11: float ' + rc.TF.A11 + ' → ' + rq.TF.A11 + ' wd, finish unchanged');
  // SVG export of a scene
  const svg = sceneSvg(rw.scene, { title: 'Riverside & co' });
  ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"') && svg.trim().endsWith('</svg>'), 'F55: the export is a standalone SVG document');
  eq((svg.match(/<g data-id=/g) || []).length, rw.scene.boxes.length, 'F55: the SVG holds one group per box of the scene');
  ok(/Set-up &amp; enabling/.test(svg) && !/&\s/.test(svg.replace(/&amp;|&lt;|&gt;|&quot;/g, '')), 'F55: text is XML-escaped');
  ok(/Riverside &amp; co/.test(svg), 'F55: the title is in the file');
  ok(/stroke="#C2410C"/.test(sceneSvg(lc.scene)), 'F55: critical links are red in the file');
  // the menu
  eq(DIAGRAMS.filter(d => !d.sep).map(d => d.id), ['gantt', 'resgantt', 'material', 'wbs', 'obs', 'network', 'timeloc', 'model2d', 'dashboard'], 'F55: View > Diagrams lists the nine entries of the canvas');
  eq(DIAGRAMS.filter(d => !d.sep && !d.built).map(d => d.id + ':' + d.story), ['material:SP-AA-17'], 'F55: only the Material Gantt is gated, with its story');
  ok(DIAGRAMS.filter(d => d.built).every(d => d.opens), 'F55: every built entry says what it opens');
}

// ---------------------------------------------------------------------------------------------------------------- F72
{
  const H = 300, wk7 = [1, 1, 1, 1, 1, 1, 1];
  const mk = (acts, extra = {}) => ({ key: 'x', name: 'Line', unit: 'd', horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', 'c', wk7, 0, H) }, resources: [{ id: 'X', name: 'Crane', cap: 5, rate: 10 }], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '', activities: acts, ...extra });
  const A = (id, dur, preds = [], extra = {}) => ({ id, name: 'Act ' + id, dur, preds, req: {}, cal: 'c', ...extra });
  const L = (id) => ({ id, type: 'FS', lag: 0 });
  // segment crossing
  const sg = (x1, t1, x2, t2) => ({ x1, t1, x2, t2 });
  const c1 = segmentsCross(sg(0, 0, 1000, 10), sg(1000, 0, 0, 10));
  eq([c1.x, c1.t, c1.overlap], [500, 5, false], 'F72: two lines that swap places cross at x 500, day 5');
  eq(segmentsCross(sg(0, 0, 10, 10), sg(10, 10, 20, 0)), null, 'F72: a shared end point is a hand-over, not a clash');
  eq(segmentsCross(sg(0, 0, 10, 10), sg(0, 5, 10, 15)), null, 'F72: parallel lines never meet');
  const ov = segmentsCross(sg(0, 0, 10, 10), sg(5, 5, 15, 15));
  eq([ov.overlap, ov.x, ov.t], [true, 7.5, 7.5], 'F72: collinear overlap is a clash, reported in the middle of the shared part');
  eq(segmentsCross(sg(0, 0, 10, 10), sg(20, 20, 30, 30)), null, 'F72: collinear but apart: nothing');
  eq(segmentsCross(sg(0, 0, 0, 0), sg(0, 0, 5, 5)), null, 'F72: a degenerate segment is ignored');
  // fields
  const pf = mk([A('A', 10, [], { wbs: 'Civil', vol: 40, uf: { lane: 3, crew: 'north' }, req: { X: 1 } }), A('B', 10, [], { wbs: 'Civil' })]);
  const ex = { F72: { fields: { xs: { name: 'X start', values: { A: 100 } }, team: { name: 'Team', text: true, values: { A: 'eq 1' } } } } };
  const cat = fieldCatalog(pf, ex);
  eq([cat.numeric.map(f => f.key), cat.text.map(f => f.key)], [['dur', 'vol', 'seq', 'xs', 'lane'], ['wbs', 'res', 'cal', 'team', 'crew']], 'F72: the catalogue lists built-in, F72 grid and a.uf fields, numeric and text apart');
  eq([fieldValue(pf, pf.activities[0], 'xs', ex), fieldValue(pf, pf.activities[1], 'xs', ex), fieldValue(pf, pf.activities[0], 'lane', ex), fieldValue(pf, pf.activities[1], 'seq', ex), fieldValue(pf, pf.activities[0], 'res', ex), fieldValue(pf, pf.activities[0], 'team', ex)], [100, null, 3, 2, 'X', 'eq 1'], 'F72: field values: own grid, a.uf, order number, first resource');
  // setup normalisation
  const su = setupOf({ F72: { xStart: 'a', xMin: '5', xMax: 'x', y: { mode: 'range', from: 10, to: 5 }, series: 7, seriesStyle: { s1: { color: '#abcdef', line: 'dashed' }, s2: { color: 'red', line: 'zigzag' } }, points: [{ x: 300, caption: 'B' }, { x: 100, caption: 'A' }, { x: 'q' }], deliveries: [{ value: 5, unit: 'm3' }, { value: 'x' }], zones: [{ id: 'z', name: 'Z', rect: { x: -5, y: 50, w: 500, h: 0 }, acts: ['A', 3] }, { name: 'bad' }] } });
  eq([su.xStart, su.xMin, su.xMax, su.y, su.series], ['a', 5, null, { mode: 'whole' }, 'wbs'], 'F72: setup: a bad bound, a bad range and a non-text series are dropped');
  eq([su.seriesStyle, su.points.map(p => p.x), su.deliveries.length, su.zones.length], [{ s1: { color: '#ABCDEF', line: 'dashed' }, s2: {} }, [100, 300], 1, 1], 'F72: setup: style kept only when valid, points sorted, bad rows dropped');
  eq([su.zones[0].rect, su.zones[0].acts], [{ x: 0, y: 50, w: 100, h: 1 }, ['A', '3']], 'F72: a zone rectangle is clamped to the plan');
  eq(setupOf(null).xStart, 'xs', 'F72: no setup gives the defaults');
  // two teams swapping places
  const pt = mk([A('A', 10), A('B', 10), A('C', 10, [{ id: 'B', type: 'FS', lag: 0 }]), A('D', 4)]);
  const ext = { F72: { fields: { xs: { values: { A: 0, B: 1000, C: 1000 } }, xf: { values: { A: 1000, B: 0, C: 2000 } }, team: { text: true, values: { A: 'equipe 1', B: 'equipe 2', C: 'equipe 2' } } }, series: 'team' } };
  const ct = E.solveCPM(pt), st = setupOf(ext);
  const md = lobModel(pt, ct, st, ext, { fmt: (d) => 'D' + d });
  eq([md.segments.length, md.unplaced, md.series.map(s => [s.value, s.color, s.line, s.count])], [3, ['D'], [['equipe 1', PALETTE[0], 'solid', 1], ['equipe 2', PALETTE[1], 'dashed', 2]]], 'F72: three placed activities, D has no X values and is reported; series get a colour and a line form');
  eq(md.clashes.map(c => [c.a, c.b, c.x, c.day]), [['A', 'B', 500, 5]], 'F72: A and B (different teams) cross at x 500 on day 5; B then C is a hand-over of one team');
  eq(md.segments.map(s => s.rate), [100, -100, 100], 'F72: slope = location per working day (A +100, B -100, C +100)');
  eq([md.axis.xmin, md.axis.xmax, md.axis.ymin, md.axis.ymax], [0, 2000, 0, 20], 'F72: the axes follow the data when nothing is set');
  const st2 = setupOf({ F72: { ...ext.F72, xMin: 0, xMax: 3000, y: { mode: 'range', from: 5, to: 15 } } });
  const md2 = lobModel(pt, ct, st2, ext, {});
  eq([md2.axis.xmax, md2.axis.ymin, md2.axis.ymax], [3000, 5, 15], 'F72: X min / max and a Y range override the data');
  eq(lobModel(pt, ct, setupOf({ F72: { ...ext.F72, series: 'wbs' } }), ext, {}).clashes, [], 'F72: segments of one series never clash (one series by WBS)');
  // work front at the scrub date
  const mh = lobModel(pt, ct, st, ext, { day: 5 });
  eq(mh.heads.map(h => [h.id, h.x]), [['A', 500], ['B', 500]], 'F72: at day 5 both fronts are at x 500 (the clash)');
  eq(lobModel(pt, ct, st, ext, { day: 12 }).heads.map(h => h.id), ['C'], 'F72: at day 12 only C is under way (A and B are finished)');
  eq(lobModel(pt, ct, st, ext, { day: 12 }).heads[0].x, 1000 + 100 * 2, 'F72: C front at day 12: x = 1000 + 2 d x 100');
  // the reference render check: three teams, X 0 to 3,000, control points and deliveries
  const dm = lobDemo(), dp = E.solveCPM(dm.project), dsu = setupOf(dm.ext);
  const dl = lobModel(dm.project, dp, dsu, dm.ext, { fmt: (d) => 'D' + d });
  eq([dl.segments.length, dl.series.map(s => s.value), dl.axis.xmin, dl.axis.xmax, dl.unplaced.length], [17, ['equipe 1', 'equipe 2', 'equipe 3'], 0, 3000, 0], 'F72: reference: 17 production activities, three team series, X axis 0 to 3,000');
  eq(dl.series.map(s => s.count), [6, 5, 6], 'F72: reference: 6 + 5 + 6 activities per team');
  const dsc = lobScene(dl, { width: 960, height: 560, title: 'Linear demo' });
  const T = dsc.texts.map(t => t.s);
  ok(T.includes('800 Piscina') && T.includes('1,200 Churrasqueira') && T.includes('2,700 Casa'), 'F72: reference: the control points are captioned 800 Piscina, 1,200 Churrasqueira, 2,700 Casa');
  ok(T.some(s => /^DELIVERIES  2,700 m2 · Casa   1,200 kg · Churrasqueira   800 m3 · Piscina$/.test(s)), 'F72: reference: deliveries 2,700 m2 / 1,200 kg / 800 m3 are drawn as production elements');
  ok(T.includes('0') && T.includes('3,000') && T.includes('1,000'), 'F72: reference: the X axis is labelled 0 ... 1,000 ... 3,000');
  eq([dsc.lines.filter(l => l.kind === 'seg').length, dsc.legend.map(g => g.label), dsc.legend.map(g => g.dash)], [17, ['equipe 1', 'equipe 2', 'equipe 3'], ['', '6 4', '1.5 3.5']], 'F72: reference: 17 segments, a legend of the three teams with solid, dashed and dotted forms');
  eq(dsc.marks.filter(k => k.kind === 'clash').length, dl.clashes.length, 'F72: one clash marker per flagged clash (' + dl.clashes.length + ')');
  ok(dl.clashes.length > 0 && T.some(s => /team clash/.test(s)), 'F72: reference: converging lines of two teams are flagged (' + dl.clashes.length + ')');
  // independent recount of the clashes: two segments cross when their location difference changes sign over their common time
  let cnt = 0;
  const xat = (s, t) => s.x1 + (s.x2 - s.x1) * ((t - s.t1) / (s.t2 - s.t1));
  for (let i = 0; i < dl.segments.length; i++) for (let j = i + 1; j < dl.segments.length; j++) {
    const a = dl.segments[i], b = dl.segments[j]; if (a.series === b.series) continue;
    const lo = Math.max(a.t1, b.t1), hi = Math.min(a.t2, b.t2); if (hi - lo <= 1e-6) continue;
    const d0 = xat(a, lo) - xat(b, lo), d1 = xat(a, hi) - xat(b, hi);
    if ((d0 > 1e-6 && d1 < -1e-6) || (d0 < -1e-6 && d1 > 1e-6)) cnt++;
  }
  eq(dl.clashes.filter(c => !c.overlap).length, cnt, 'F72: the clash count equals an independent recount (sign change of the location gap over the common time)');
  ok(dl.clashes.every(c => { const a = dl.segments.find(s => s.id === c.a), b = dl.segments.find(s => s.id === c.b); return Math.abs(xat(a, c.day) - c.x) < 1e-6 && Math.abs(xat(b, c.day) - c.x) < 1e-6; }), 'F72: every clash point lies on both of its lines');
  const dsc2 = lobScene(lobModel(dm.project, dp, dsu, dm.ext, { day: 30 }), { scrub: 30 });
  ok(dsc2.lines.some(l => l.kind === 'scrub') && dsc2.marks.some(k => k.kind === 'head'), 'F72: the scrub date draws a line and the work fronts');
  const svg = lobSvg(dsc);
  ok(svg.startsWith('<svg xmlns') && svg.trim().endsWith('</svg>') && (svg.match(/data-id="seg-/g) || []).length === 17 && /DELIVERIES/.test(svg) && /Piscina/.test(svg), 'F72: the SVG export holds the 17 segments, the deliveries and the captions');
  ok(/stroke-dasharray="6 4"/.test(svg) && /stroke-dasharray="1.5 3.5"/.test(svg), 'F72: the SVG keeps the dashed and dotted line forms');
  // 2D zones
  const pz = mk([A('A', 10), A('B', 10, [L('A')])], {});
  const cz = E.solveCPM(pz), zone = { id: 'z', name: 'Z', source: 'drawn', acts: ['A', 'B'], rect: { x: 0, y: 0, w: 10, h: 10 } };
  eq([0, 5, 15, 25].map(d => { const z = zoneStatus(zone, pz, cz, d); return z.status + ':' + z.pct; }), ['notstarted:0', 'inprogress:25', 'inprogress:75', 'complete:100'], 'F72: no progress: status follows the plan (0, 25, 75, 100 % at day 0, 5, 15, 25)');
  const pd = mk([A('A', 10, [], { status: 'Active', actStart: 0, remain: 8 })], { dataDate: 6 });
  const cd2 = E.solveCPM(pd), zd = { id: 'z', name: 'Masonry', source: 'imported', acts: ['A'], rect: { x: 0, y: 0, w: 10, h: 10 } };
  const z6 = zoneStatus(zd, pd, cd2, 6), z3 = zoneStatus(zd, pd, cd2, 3), z8 = zoneStatus(zd, pd, cd2, 8);
  eq([z6.status, z6.pct, Math.round(z6.planned * 100), Math.round(z6.actual * 100)], ['delayed', 20, 43, 20], 'F72: at the data date 20 % done against 43 % planned (6 of the 14 days of the planned span): delayed');
  eq([z3.status, Math.round(z3.actual * 100)], ['delayed', 10], 'F72: before the data date the actual share is spread over the actual span (10 % at day 3)');
  eq([z8.status, z8.actual, z8.pct], ['inprogress', null, 57], 'F72: after the data date there is no actual: the plan says 57 % (8 of 14 days)');
  eq(zoneStatus({ ...zone, acts: [] }, pz, cz, 5).status, 'notstarted', 'F72: a zone with no activity mapped has nothing to colour');
  const pc = mk([A('A', 10, [], { status: 'Complete', actStart: 0, actFinish: 10 })], { dataDate: 12 });
  eq(zoneStatus({ ...zone, acts: ['A'] }, pc, E.solveCPM(pc), 12).status, 'complete', 'F72: a finished activity makes its zone complete');
  // zones along the axis and the Riverside demo mapping
  const zs = zonesFromPoints(dm.project, dsu, dm.ext);
  eq([zs.map(z => z.name), zs.reduce((t, z) => t + z.acts.length, 0)], [['Piscina', 'Churrasqueira', 'Casa'], 17], 'F72: one zone per interval between control points; every placed activity falls in exactly one');
  const rvp = E.buildConstruction(), ap = autoPlaceByZone(rvp);
  const named = rvp.activities.filter(a => a.dur > 0 && /(?:zone\s+|\s)[AB]\s*$/.test(a.name));
  eq([Object.keys(ap.xs).length, Object.keys(ap.xf).length], [named.length, named.length], 'F72: Riverside: ' + named.length + ' activities name zone A or B and get a location');
  ok(named.every(a => (/A\s*$/.test(a.name) ? ap.xs[a.id] === 0 && ap.xf[a.id] === 150 : ap.xs[a.id] === 150 && ap.xf[a.id] === 300)), 'F72: Riverside: zone A is 0 to 150, zone B 150 to 300');
}

// F06: the Gantt "Select fields" chooser: groups, Spider alternative names, search, and the negative-float field
{
  ok(CHOOSABLE_COLS.includes('neg') && SPIDER_COLS.neg, 'F06: the negative float (start / finish) is a field of the chooser');
  const neg = { tf: -8, tfH: -8, tfD: -1, finFloat: -16, finFloatH: -16, finFloatD: -2, critical: true };
  eq([spiderCell('neg', neg, { unit: 'h' }).text, spiderCell('neg', neg, { unit: 'd' }).text], ['−8h / −16h', '−1d / −2d'], 'F06: ReservNeg shows the signed start and finish float, hours and days');
  eq(spiderSortValue('neg', neg, { unit: 'h' }), -16, 'F06: ReservNeg sorts by the worse of the two');
  eq(spiderCell('neg', { ...neg, tfH: 8, tfD: 1, finFloatH: 8, finFloatD: 1 }, { unit: 'h' }).color !== spiderCell('neg', neg, { unit: 'h' }).color, true, 'F06: negative float is red, positive is not');
  eq(spiderCell('neg', { hammock: true, tf: 0, tfH: 0, tfD: 0, finFloat: 4, finFloatH: 4, finFloatD: 0.5 }, { unit: 'h' }).text, '— / 4h', 'F06: a hammock has no start negative float (Spider does not write it)');
  ok(CHOOSABLE_COLS.every(k => COL_GROUPS[k]) && COL_GROUPS.tf === 'reserves', 'F06: every chooser field belongs to a group');
  eq([COL_ALT.tf, COL_ALT.tff, COL_ALT.ff, COL_ALT.neg, COL_ALT.drag], ['Reserv / ReservD', 'ReservFin', 'f_FreeReserv', 'ReservNeg', 'f_DRAG'], 'F06: Spider alternative names');
  const items = ['tf', ...CHOOSABLE_COLS].map(k => ({ key: k, label: SPIDER_COLS[k].label, title: k, alt: COL_ALT[k] || '', group: COL_GROUPS[k] }));
  eq(filterChooser(items, {}).length, items.length, 'F06: no filter keeps every field');
  eq(filterChooser(items, { group: 'reserves' }).map(i => i.key), ['tf', 'tff', 'ff', 'sup', 'fxs', 'fxf', 'neg'], 'F06: Group: Reserves');
  eq(filterChooser(items, { query: 'freereserv' }).map(i => i.key), ['ff'], 'F06: search matches the Spider name f_FreeReserv');
  eq(filterChooser(items, { query: 'RES', group: 'reserves' }).map(i => i.key), ['tf', 'tff', 'ff', 'sup', 'neg'], 'F06: search and group combine, case does not matter (the Reserv* names)');
  eq(filterChooser(items, { query: 'zzz' }), [], 'F06: nothing matches');
}

// F07: the two SP-trend panes: 3 scenarios (Duration + Expenses) and Monte Carlo
{
  const wk5 = [1, 1, 1, 1, 1, 0, 0], H = 80;
  const A = (id, dur, preds = []) => ({ id, name: 'Act ' + id, dur, preds, req: { R: 1 }, cal: 'c' });
  const base = { key: 'x', name: 'x', unit: 'd', horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', 'c', wk5, 0, H) }, resources: [{ id: 'R', name: 'R', cap: 1, rate: 100 }], dayCost: 50, deadlineWd: null, penaltyPerDay: 0, currency: '', activities: [A('A', 10), A('B', 10, [{ id: 'A', type: 'FS', lag: 0 }])] };
  const none = scenarioTrendPanel(base);
  ok(none.note === 'no scenarios' && !none.series, 'F07: no optimistic / pessimistic values stored: the pane says there are no scenarios');
  let p = setDur(base, 'opt', 'A', 8); p = setDur(p, 'pes', 'B', 14);
  const sc = scenarioTrendPanel(p);
  eq(sc.series.map(s => s.name), ['Duration', 'Expenses'], 'F07: scenario pane: Duration and Expenses series');
  eq(sc.series[0].pts.map(q => q.label), ['Optimistic', 'Most likely', 'Pessimistic'], 'F07: the three scenarios are the points');
  // wd: opt 18, ML 20, pes 24; cost = own cost (dur x 100) + 50 / wd: opt 1800+900, ML 2000+1000, pes 2400+1200
  eq(sc.series[0].pts.map(q => q.raw), [18, 20, 24], 'F07: scenario durations 18 / 20 / 24 wd (the engine CPM of each version)');
  eq(sc.series[1].pts.map(q => q.raw), [2700, 3000, 3600], 'F07: scenario expenses 2,700 / 3,000 / 3,600');
  eq(sc.series[0].pts.map(q => Math.round(q.v)), [90, 100, 120], 'F07: plotted as % of the most likely version, so duration and cost share one axis');
  eq(sc.series[0].color !== sc.series[1].color && sc.indexed, true, 'F07: two colours, an indexed x axis');
  const mcNone = mcTrendPanel(base);
  ok(mcNone.note === 'no monte carlo' && !mcNone.series, 'F07: no Monte Carlo run on this version: the pane says so');
  const withRuns = { ...base, ext: { F66: { runs: [{ seed: 1, iterations: 1000, p: { 50: 20, 80: 22 }, cost: { 50: 3000, 80: 3300 } }, { seed: 2, iterations: 1000, p: { 50: 21, 80: 23 }, cost: { 50: 3150, 80: 3400 } }] } } };
  const mc = mcTrendPanel(withRuns);
  eq([mc.series.map(s => s.name), mc.series[0].pts.map(q => q.raw), mc.series[1].pts.map(q => q.raw)], [['Duration P50', 'Expenses P50'], [20, 21], [3000, 3150]], 'F07: Monte Carlo pane: P50 duration and expenses of each stored run');
  eq(mc.series[0].pts.map(q => Math.round(q.v)), [100, 105], 'F07: plotted against the first run');
}

// F55: the AON / AOA toggle: the same network drawn with activities on the arrows
{
  const H = 300, wk7 = [1, 1, 1, 1, 1, 1, 1];
  const mk = (acts) => ({ key: 'x', name: 'Net', unit: 'd', horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', 'c', wk7, 0, H) }, resources: [], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '', activities: acts });
  const A = (id, dur, preds = []) => ({ id, name: 'Act ' + id, dur, preds, req: {}, cal: 'c' });
  const L = (id, type = 'FS', lag = 0) => ({ id, type, lag });
  const real = (m) => m.arrows.filter(a => !a.dummy), dum = (m) => m.arrows.filter(a => a.dummy);
  // a chain needs no dummy: 4 events, 3 arrows
  const chain = mk([A('A', 2), A('B', 3, [L('A')]), A('C', 1, [L('B')])]);
  const mc = aoaLayout(chain, { cpm: E.solveCPM(chain) });
  eq([mc.events.length, real(mc).length, dum(mc).length], [4, 3, 0], 'F55 AOA: a chain A-B-C is 4 events and 3 arrows, no dummy');
  eq(real(mc).map(a => a.activity), ['A', 'B', 'C'], 'F55 AOA: one arrow per activity');
  ok(mc.scene.boxes.length === 4 && mc.scene.paths.length === 3 && mc.kind === 'aoa', 'F55 AOA: the scene has the events as boxes and the arrows as paths');
  // a diamond: B and C would share both events, so one gets a dummy
  const dia = mk([A('A', 2), A('B', 3, [L('A')]), A('C', 4, [L('A')]), A('D', 1, [L('B'), L('C')])]);
  const md = aoaLayout(dia, { cpm: E.solveCPM(dia) });
  eq([md.events.length, real(md).length, dum(md).length], [5, 4, 1], 'F55 AOA: a diamond A-(B,C)-D is 4 real arrows and 1 dummy, 5 events');
  ok(md.arrows.every((a, i, all) => all.findIndex(b => b.from === a.from && b.to === a.to && b.dummy === a.dummy) === i), 'F55 AOA: no two arrows of one kind join the same two events');
  // SS and lag links are dummies with their type and lag
  const ss = mk([A('A', 5), A('B', 2, [L('A', 'SS', 3)])]);
  const ms = aoaLayout(ss, { cpm: E.solveCPM(ss) });
  eq(dum(ms).map(d => d.label), ['SS +3'], 'F55 AOA: an SS +3 link is a labelled dummy');
  // an activity with no successor ends at the one end event, one with no predecessor starts at the start event
  const two = mk([A('A', 2), A('B', 3)]);
  const m2 = aoaLayout(two, { cpm: E.solveCPM(two) });
  eq([m2.events.length, real(m2).length, dum(m2).length], [3, 2, 1], 'F55 AOA: two independent activities share the start; the second gets a dummy to the one end event');
  // the logic is preserved: earliest event times equal the engine CPM on FS / SS networks (seeded random networks)
  let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  let checked = 0;
  for (let k = 0; k < 40; k++) {
    const n = 4 + Math.floor(rnd() * 7), acts = [];
    for (let i = 0; i < n; i++) {
      const preds = [];
      for (let j = 0; j < i; j++) if (rnd() < 0.3) preds.push(L('A' + j, rnd() < 0.2 ? 'SS' : 'FS', rnd() < 0.3 ? Math.floor(rnd() * 3) : 0));
      acts.push(A('A' + i, 1 + Math.floor(rnd() * 5), preds));
    }
    const p = mk(acts), cpm = E.solveCPM(p), m = aoaLayout(p, { cpm });
    const t = new Map(m.events.map(e => [e.id, 0])); // longest path over the event graph (arrow weight: duration, dummy lag)
    for (let pass = 0; pass < m.events.length + 2; pass++) for (const a of m.arrows) t.set(a.to, Math.max(t.get(a.to), t.get(a.from) + (a.dummy ? a.lag : a.dur)));
    for (const a of real(m)) { ok(t.get(a.from) === cpm.S[a.activity], 'F55 AOA: random network ' + k + ' activity ' + a.activity + ' starts at day ' + cpm.S[a.activity] + ' (event time ' + t.get(a.from) + ')'); checked++; }
  }
  ok(checked > 150, 'F55 AOA: ' + checked + ' activities of 40 random FS / SS networks start where the engine CPM starts them');
  eq(aoaLayout(mk([A('P', 1, [L('Q')]), A('Q', 1, [L('P')])]), {}).cyclic, true, 'F55 AOA: a loop in the links is reported, not a crash');
  const sel = aoaLayout(chain, { cpm: E.solveCPM(chain), selected: 'B' });
  eq(sel.scene.paths.filter(q => q.traced).map(q => q.id), ['B'], 'F55 AOA: the selected activity arrow is highlighted');
  const rv = E.buildConstruction(), mr = aoaLayout(rv, { cpm: E.solveCPM(rv), critical: new Set() });
  eq(real(mr).length, rv.activities.length, 'F55 AOA: Riverside: one arrow per activity (' + rv.activities.length + '), ' + dum(mr).length + ' dummies, ' + mr.events.length + ' events');
}

// F52: the markers as an SVG file (shapes, not font glyphs)
{
  const sig = { code: 'S', field: 'tf', intervals: [{ from: null, to: 0, code: 'R', color: '#C2410C', icon: 'triangleDown' }, { from: 0, to: 5, code: 'A', color: '#C88A2D', icon: 'diamond' }, { from: 5, to: null, code: 'G', color: '#2F6B4F', icon: 'dot' }] };
  const rows = [{ id: 'A1', name: 'Dig & lay', tf: -2 }, { id: 'A2', name: 'Pour', tf: 3 }, { id: 'A3', name: 'Cure', tf: 9 }, { id: 'A4', name: 'No value', tf: null }].map(r => ({ ...r, m: markerOf(sig, r.tf) }));
  const svg = markersSvg(rows, { title: 'Signals <test>' });
  ok(svg.startsWith('<svg xmlns') && svg.trim().endsWith('</svg>'), 'F52: the marker export is an SVG document');
  eq([(svg.match(/<polygon/g) || []).length, (svg.match(/<circle/g) || []).length], [2 + 0, 1], 'F52: triangle-down and diamond are polygons, the dot a circle (3 markers)');
  ok(svg.includes('fill="#C2410C"') && svg.includes('fill="#C88A2D"') && svg.includes('fill="#2F6B4F"'), 'F52: every marker keeps its colour');
  ok(svg.includes('Dig &amp; lay') && svg.includes('Signals &lt;test&gt;') && !svg.includes('<test>'), 'F52: names and the title are escaped');
  ok(svg.includes('>A4<') && (svg.match(/<(polygon|circle|rect|path)[^>]*data-marker/g) || []).length === 3, 'F52: a row with no marker draws none');
}

console.log('S10 Harbour Viaduct: chainage from and to, a chart that opens drawn');
{
  const { buildSample } = await import('../src/projects/samples.js');
  const { libraryOf } = await import('../src/analysis/tlchart/derive.js');
  const L = await import('../src/workspace/logic/lob.js');
  const h = buildSample('harbour'), worked = h.activities.filter(x => x.dur > 0), zone = worked.filter(x => /^Zone /.test(x.wbs)), res = E.solveCPM(h);
  ok(zone.every(x => x.uf && x.uf.TC_FINISH > x.uf.TC_START) && Math.max(...zone.map(x => x.uf.TC_FINISH)) === 2210, 'S10: zone work carries chainage from and to, 0 to 2210 m');
  ok(h.activities.filter(x => !/^Zone /.test(x.wbs)).every(x => !x.uf), 'S10: site and procurement has no position, it stays off the chart');
  const lib = libraryOf(h.ext);
  ok(lib.charts.length === 1 && lib.charts[0].name === 'Harbour Viaduct, time-chainage' && lib.charts[0].dataSource === 'udf', 'S10: the chart is in the library, read from the UDFs');
  const m = L.lobModel(h, res, L.setupOf(h.ext), h.ext, { fmt: String, critical: res.critical, day: null });
  ok(m.segments.length === zone.length && m.unplaced.length === worked.length - zone.length, 'S10: every positioned activity is drawn, the rest are listed as unplaced');
  ok(buildSample('road').ext === undefined, 'S10: another sample is unchanged');
}

await versionKeeps('F06', { thresholdH: 16, basis: 'finish', unit: 'd', dragCal: '24h', floats: false });
await versionKeeps('F72', { xStart: 'xs', xFinish: 'xf', xMin: 0, xMax: 3000, series: 'team', fields: { xs: { name: 'X start', values: { A1: 10 } } }, points: [{ x: 800, caption: 'Piscina' }], deliveries: [{ value: 2700, unit: 'm2', caption: 'Casa' }], zones: [{ id: 'z1', name: 'Piscina', source: 'drawn', rect: { x: 5, y: 5, w: 20, h: 20 }, acts: ['A1'] }], layouts: [{ name: 'Casa', setup: { series: 'team' } }] });
await versionKeeps('F55', { obs: { nodes: [{ id: 'r', name: 'Team', parent: null, person: 'R. Hale', resources: [] }, { id: 'a', name: 'Civil', parent: 'r', person: 'T. Mbeki', resources: ['LAB'] }] } });
await versionKeeps('F52', { signals: [{ code: 'SIG_01', name: 'mine', field: 'tf', intervals: [{ from: null, to: 5, code: 'R', color: '#C2410C', icon: 'streetlight' }, { from: 5, to: null, code: 'G', color: '#2F6B4F', icon: 'streetlight' }] }], types: { Duration: { color: '#123456', line: 'dashed' } }, budget: 250000, buffer: { sizeWd: 10, baseWd: 60 } });

console.log('test-ws-c03: ' + n + ' checks passed');
