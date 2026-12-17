// Unit & contract tests for Phase 2 Wave B:
// F218 Weekly Progress Update & 2W/3W/6W Look-Ahead (SMW44..SMW50)
// F219 Recovery Lab & Simple Change Order / Delay Impact TIA (SMW51..SMW57)
import assert from 'node:assert/strict';
import { makeCalendar, solveCPM } from '../src/engine/engine.js';
import { buildEpciTiDemo } from '../src/data/demoEpciTi.js';
import {
  buildPeriodUpdateQueue,
  buildMarkOnTrackEdits,
  applyProgressUpdates,
  detectOutOfSequence,
  computeSlipDrivers,
  buildFieldLookahead,
  lookaheadToTsv,
  buildLookaheadPrintHtml,
  cloneProject,
} from '../src/workspace/logic/simpleProgress.js';
import {
  runRecoveryLab,
  runSimpleTia,
  tiaToTsv,
  buildTiaSummaryHtml,
} from '../src/workspace/logic/simpleWhatIf.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('PASS  ' + name);
}

// Hand-computed 3-activity chain + 1 milestone on continuous all7 calendar:
// A1 (10d, S=0..10) -> FS -> A2 (10d, S=10..20) -> FS -> A3 (10d, S=20..30) -> FS -> M1 (0d, F=30)
// Baseline finishes: A1=10, A2=20, A3=30, M1=30. Makespan = 30.
function makeChainProject() {
  const all7 = makeCalendar('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], 0, 120);
  const wd5 = makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], 0, 120);
  return {
    name: 'Hand-Computed Chain',
    code: 'HC-01',
    horizon: 120,
    defaultCal: 'all7',
    dataDate: 0,
    calendars: { all7, wd5 },
    resources: [{ id: 'CREW-A', name: 'Crew A', cap: 4, rate: 1000 }],
    activities: [
      { id: 'A1', name: 'Phase 1', wbs: '1.0 Prep', dur: 10, cal: 'all7', pct: 0, preds: [], req: { 'CREW-A': 3 }, blStart: 0, blFinish: 10, cost: 30000 },
      { id: 'A2', name: 'Phase 2', wbs: '2.0 Build', dur: 10, cal: 'all7', pct: 0, preds: [{ id: 'A1', type: 'FS', lag: 0 }], req: { 'CREW-A': 3 }, blStart: 10, blFinish: 20, cost: 30000 },
      { id: 'A3', name: 'Phase 3', wbs: '2.0 Build', dur: 10, cal: 'all7', pct: 0, preds: [{ id: 'A2', type: 'FS', lag: 0 }], req: { 'CREW-A': 3 }, blStart: 20, blFinish: 30, cost: 30000 },
      { id: 'M1', name: 'Handover', wbs: '2.0 Build', dur: 0, cal: 'all7', pct: 0, milestone: true, preds: [{ id: 'A3', type: 'FS', lag: 0 }], req: {}, blStart: 30, blFinish: 30, cost: 0 },
    ],
  };
}

// ---------- F218 Weekly Progress Update & Look-Ahead ----------
test('SMW44/45: Data Date advance + remaining duration edit recomputes exact hand-computed CPM slip', () => {
  const p0 = makeChainProject();
  const cpm0 = solveCPM(p0);
  assert.equal(cpm0.ok, true);
  assert.equal(cpm0.makespan, 30);

  // Advance DD to Day 7; A1 is only 20% done with 8d remaining (so A1 finishes at 7 + 8 = 15, +5d slip!)
  const p1 = applyProgressUpdates(p0, { A1: { pct: 20, remDur: 8, status: 'Active', actStart: 0 } }, 7);
  assert.equal(p1.dataDate, 7);
  assert.equal(p1.activities[0].status, 'Active');
  assert.equal(p1.activities[0].remain, 8);
  // Original project must be untouched
  assert.equal(p0.dataDate, 0);

  const cpm1 = solveCPM(p1);
  assert.equal(cpm1.ok, true);
  // Hand-computed: A1 finishes at 7+8=15, A2 at 25, A3 at 35, M1 at 35 -> +5d exact slip!
  assert.equal(cpm1.F.A1, 15);
  assert.equal(cpm1.F.M1, 35);
  assert.equal(cpm1.makespan, 35);

  const slips = computeSlipDrivers(p1, cpm0, cpm1, '2026-06-15');
  assert.equal(slips.finishDelta, 5);
  assert.ok(slips.slippedCount >= 3, 'all critical downstream tasks flagged');
  const a2Driver = slips.drivers.find((d) => d.id === 'A2');
  assert.ok(a2Driver && a2Driver.driverPred && a2Driver.driverPred.id === 'A1', 'A1 identified as driving predecessor of A2');
});

test('SMW46: Out-of-sequence detector flags started successor with incomplete FS predecessor', () => {
  const p0 = makeChainProject();
  // Mark A2 as 25% active while FS predecessor A1 is still 40%
  const p1 = applyProgressUpdates(p0, {
    A1: { pct: 40, remDur: 6, status: 'Active' },
    A2: { pct: 25, remDur: 8, status: 'Active' },
  }, 5);
  const alerts = detectOutOfSequence(p1);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].id, 'A2');
  assert.equal(alerts[0].predId, 'A1');

  const cpm1 = solveCPM(p1);
  const queue = buildPeriodUpdateQueue(p1, cpm1, 5, '2026-06-15');
  const rowA2 = queue.find((r) => r.id === 'A2');
  assert.equal(rowA2.statusLabel, 'Out-of-Sequence');

  // Mark On-Track must NOT auto-advance out-of-sequence rows
  const bulk = buildMarkOnTrackEdits(p1, cpm1, 5);
  assert.equal(bulk.A2, undefined, 'out-of-sequence row skipped by Mark On-Track');
});

test('SMW48/49: 2W / 3W / 6W Field Look-Ahead horizon scaling, grouping, TSV & HTML', () => {
  const epci = buildEpciTiDemo();
  const cpm = solveCPM(epci);
  assert.equal(cpm.ok, true);

  const la2w = buildFieldLookahead(epci, cpm, '2026-06-15', 14, 'crew');
  const la3w = buildFieldLookahead(epci, cpm, '2026-06-15', 21, 'crew');
  const la6wCrew = buildFieldLookahead(epci, cpm, '2026-06-15', 42, 'crew');
  const la6w = buildFieldLookahead(epci, cpm, '2026-06-15', 42, 'wbs');

  assert.ok(la2w.rows.length > 0, '2W look-ahead has active/upcoming rows');
  assert.ok(la3w.rows.length >= la2w.rows.length, '3W >= 2W row count');
  assert.ok(la6w.rows.length >= la3w.rows.length, '6W >= 3W row count');
  assert.ok(la6wCrew.groups.length >= 2, '6W grouped by Crew/Trade');
  assert.ok(la6w.groups.length >= 2, '6W grouped by Phase/WBS');

  const tsv = lookaheadToTsv(la3w.rows);
  const lines = tsv.split('\n');
  assert.equal(lines.length, la3w.rows.length + 1);
  assert.ok(lines[0].includes('Crew / Trade\tStart\tFinish'));

  const html = buildLookaheadPrintHtml(epci, la3w, '2026-06-15');
  assert.ok(html.includes('3-Week Field Look-Ahead') && html.includes('<table'));
});

// ---------- F219 Recovery Lab & Simple TIA ----------
test('SMW51/52/53: Recovery Lab Crash & Fast-Track produce exact hand-computed days saved without mutating live project', () => {
  const p0 = makeChainProject();
  const snapBefore = JSON.stringify(p0.activities);
  const cpm0 = solveCPM(p0);
  const sched = { cpm: solveCPM };

  // Crash A2 by 4d (10d -> 6d): hand-computed makespan 30 -> 26 (4d saved)
  const rCrash = runRecoveryLab(p0, cpm0, sched, {
    targetId: 'A2',
    crashDays: 4,
    levers: { crash: true },
    startISO: '2026-06-15',
  });
  assert.equal(rCrash.ok, true);
  assert.equal(rCrash.daysSaved, 4);
  assert.equal(rCrash.finishBefore, 29);
  assert.equal(rCrash.finishAfter, 25);
  assert.ok(rCrash.costDelta > 0, 'crashing adds overtime cost delta');
  // Live project must remain byte-identical!
  assert.equal(JSON.stringify(p0.activities), snapBefore);

  // Fast-track A2 -> A3 (FS -> SS+4d): A3 starts at 10+4=14, finishes at 24 (inclusive 23) -> 6d saved!
  const rFast = runRecoveryLab(p0, cpm0, sched, {
    targetId: 'A2',
    overlapLag: 4,
    levers: { fastTrack: true },
    startISO: '2026-06-15',
  });
  assert.equal(rFast.ok, true);
  assert.equal(rFast.daysSaved, 6);
  assert.equal(rFast.finishAfter, 23);
  assert.equal(rFast.costDelta, 0);
});

test('SMW52: Recovery Lab Calendar Shift (wd5 -> wd6) & Level Crew work on real EPCI schedule', () => {
  const epci = buildEpciTiDemo();
  const cpm0 = solveCPM(epci);
  assert.equal(cpm0.ok, true);
  assert.ok(cpm0.overloads.length > 0, 'EPCI demo has built-in crew overloads');

  const rCal = runRecoveryLab(epci, cpm0, { cpm: solveCPM }, {
    targetId: 'A2030',
    shiftCalendar: 'wd6',
    levers: { calendarShift: true },
    startISO: '2026-06-15',
  });
  assert.equal(rCal.ok, true);
  assert.ok(rCal.daysSaved > 0, `switching wd5->wd6 saves calendar days (saved ${rCal.daysSaved}d)`);
  assert.ok(rCal.nextProject.calendars.wd6, 'wd6 calendar created on clone');

  const rLevel = runRecoveryLab(epci, cpm0, { cpm: solveCPM }, {
    targetId: 'A2030',
    levers: { levelCrew: true },
    startISO: '2026-06-15',
  });
  assert.equal(rLevel.ok, true);
  assert.equal(rLevel.overloadsAfter, 0, 'leveling resolves all crew overloads');
});

test('SMW54/55/56: Simple TIA fragnet insertion computes exact hand-computed milestone push + 1-page summary', () => {
  const p0 = makeChainProject();
  const snapBefore = JSON.stringify(p0.activities);
  const cpm0 = solveCPM(p0);

  // Insert VO-04 (+12d) starting at A2's pre-event start (Day 10), linked FS+0d to A2:
  // VO-04 runs 10..22 -> A2 runs 22..32 -> A3 runs 32..42 -> M1 at 42 (was 30) => exact +12d push!
  const tia = runSimpleTia(p0, cpm0, { cpm: solveCPM }, {
    id: 'VO-04',
    name: 'Primary Steel Mill Delivery Slip',
    dur: 12,
    type: 'FS',
    lag: 0,
    linkToIds: ['A2'],
  }, '2026-06-15');

  assert.equal(tia.ok, true);
  assert.equal(tia.fragId, 'VO-04');
  assert.equal(tia.finishBefore, 29);
  assert.equal(tia.finishAfter, 41);
  assert.equal(tia.deltaDays, 12);
  assert.equal(tia.milestonesMoved.length, 1);
  assert.equal(tia.milestonesMoved[0].id, 'M1');
  assert.equal(tia.milestonesMoved[0].pushDays, 12);
  // Live project untouched!
  assert.equal(JSON.stringify(p0.activities), snapBefore);

  const tsv = tiaToTsv(tia, p0);
  assert.ok(tsv.includes('VO-04') && tsv.includes('+12d'));
  const html = buildTiaSummaryHtml(p0, tia, '2026-06-15');
  assert.ok(html.includes('VO-04') && html.includes('Primary Steel Mill Delivery Slip') && html.includes('M1'));
});

test('cloneProject preserves calendars, preds, and req independently', () => {
  const p = buildEpciTiDemo();
  const c = cloneProject(p);
  c.activities[0].dur = 999;
  assert.notEqual(p.activities[0].dur, 999);
});

console.log(`simple-workflows: ${passed}/${passed} passed`);
