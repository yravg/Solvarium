import assert from 'node:assert/strict';
import '../src/i18n/ws/w3reg.js';
import { expandAncestorsPatch, revealActivity } from '../src/workspace/logic/appOps.js';
import { findMatches, findMatchDetails } from '../src/workspace/logic/selectionOps.js';
import { buildCommands, searchPalette } from '../src/workspace/logic/commands.js';
import { anchoredZoomScroll, revealScrollPos, dataDateScrollPos } from '../src/workspace/logic/motion.js';
import { runAct } from '../src/workspace/shell/barActions.js';

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('PASS  ' + name);
  } catch (e) {
    failed++;
    console.error('FAIL  ' + name + ': ' + e.message);
  }
}

const P = {
  name: 'OFFSHORE-DEMO',
  defaultCal: 'C6D',
  calendars: { C6D: { name: '6-day offshore' }, C7D: { name: '7-day marine' } },
  dataDate: 420,
  activities: [
    { id: 'DEMO-ENG-1000', name: 'Jacket Engineering', dur: 30, wbs: 'DEMO / Engineering / Structural', codes: ['ENG', 'STR'], cal: 'C6D', notes: 'Approved IFC rev 2', preds: [] },
    { id: 'DEMO-FAB-1040', name: 'Topside Fabrication', dur: 45, wbs: 'DEMO / Fabrication / Yard', codes: ['FAB'], cal: 'C6D', notes: 'Yard bay 4', preds: [] },
    { id: 'DEMO-PLF-1080', name: 'Platform Offshore Lift', dur: 12, wbs: 'DEMO / Offshore / Installation', codes: ['TNI', 'HLV'], cal: 'C7D', notes: 'Heavy lift vessel window', preds: [] },
  ],
  resources: [],
};

test('A1/A4: expandAncestorsPatch expands collapsed WBS chain and clears shallow expandLevel', () => {
  const g0 = { structure: 'wbs', collapsed: { DEMO: true, 'DEMO / Offshore': true, 'DEMO / Fabrication': true }, expandLevel: 1, summariesOnly: true };
  const patch = expandAncestorsPatch(P, g0, 'DEMO-PLF-1080');
  assert.ok(patch);
  assert.equal(patch.collapsed.DEMO, false);
  assert.equal(patch.collapsed['DEMO / Offshore'], false);
  assert.equal(patch.collapsed['DEMO / Offshore / Installation'], false);
  assert.equal(patch.collapsed['DEMO / Fabrication'], true);
  assert.equal(patch.expandLevel, null);
  assert.equal(patch.summariesOnly, false);
  assert.equal(expandAncestorsPatch(P, patch, 'DEMO-PLF-1080'), null);
});

test('A1/A4: expandAncestorsPatch clears focus filter when target is excluded and exits timeline/non-act view', () => {
  const g0 = { structure: 'wbs', collapsed: {}, focus: { ids: ['DEMO-ENG-1000'], label: 'Dur = 30d' }, view: 'res', timeline: true };
  const patch = expandAncestorsPatch(P, g0, 'DEMO-PLF-1080');
  assert.ok(patch);
  assert.equal(patch.focus, null);
  assert.equal(patch.view, 'act');
  assert.equal(patch.timeline, false);
  const gIncluded = { structure: 'wbs', collapsed: {}, focus: { ids: ['DEMO-PLF-1080'], label: 'Dur = 12d' }, view: 'act', timeline: false };
  assert.equal(expandAncestorsPatch(P, gIncluded, 'DEMO-PLF-1080'), null);
});

test('A1/A4: revealActivity sets selection, tab, expanded gantt, and gtReveal seq', () => {
  const app = {
    project: P,
    state: { tab: 'data', selection: null, gantt: { structure: 'wbs', collapsed: { 'DEMO / Offshore': true } } },
    setState(p) { this.state = { ...this.state, ...(typeof p === 'function' ? p(this.state) : p) }; },
  };
  revealActivity(app, 'DEMO-PLF-1080', { tab: 'gantt', keepFocus: true });
  assert.equal(app.state.tab, 'gantt');
  assert.equal(app.state.selection, 'DEMO-PLF-1080');
  assert.equal(app.state.gantt.collapsed['DEMO / Offshore'], false);
  assert.equal(app.state.gtReveal.id, 'DEMO-PLF-1080');
  assert.equal(app.state.gtReveal.keepFocus, true);
  assert.equal(app.state.gtReveal.flash, true);
  const seq1 = app.state.gtReveal.seq;
  revealActivity(app, 'DEMO-PLF-1080', { tab: 'gantt' });
  assert.ok(app.state.gtReveal.seq > seq1);
});

test('A1/A4: revealScrollPos centres deep virtualized row and bar within bounds', () => {
  const pos = revealScrollPos({ rowTop: 72000, rowH: 24, viewH: 800, headH: 76, barX: 6400, barW: 120, viewW: 1200, maxChartW: 20000 });
  assert.equal(pos.top, 72000 - Math.round((800 - 76 - 24) / 2));
  assert.equal(pos.left, 6460 - 600);
  const clamped = revealScrollPos({ rowTop: 10, rowH: 24, viewH: 800, headH: 76, barX: 19900, barW: 100, viewW: 1200, maxChartW: 20000 });
  assert.equal(clamped.top, 0);
  assert.equal(clamped.left, 18800);
});

test('A2: findMatchDetails searches across DUR, code, calendar, notes, WBS, and all columns', () => {
  const byDur = findMatchDetails(P, '45', 'dur');
  assert.deepEqual(byDur.map(m => [m.id, m.field]), [['DEMO-FAB-1040', 'dur']]);
  const byCode = findMatchDetails(P, 'HLV', 'code');
  assert.deepEqual(byCode.map(m => [m.id, m.field, m.wbs]), [['DEMO-PLF-1080', 'code', 'DEMO / Offshore / Installation']]);
  const byCal = findMatchDetails(P, 'marine', 'cal');
  assert.deepEqual(byCal.map(m => [m.id, m.field]), [['DEMO-PLF-1080', 'cal']]);
  const byNotes = findMatchDetails(P, 'IFC', 'notes');
  assert.deepEqual(byNotes.map(m => [m.id, m.field]), [['DEMO-ENG-1000', 'notes']]);
  const byAll = findMatchDetails(P, 'vessel', 'all');
  assert.deepEqual(byAll.map(m => [m.id, m.field]), [['DEMO-PLF-1080', 'notes']]);
  assert.deepEqual(findMatches(P, 'DEMO-PLF', 'both'), ['DEMO-PLF-1080']);
});

test('A3: Ctrl+K searchPalette finds activities without @ prefix and reveals them', () => {
  const app = {
    project: P,
    state: { tab: 'gantt', selection: null, gantt: { collapsed: { 'DEMO / Offshore': true } } },
    setState(p) { this.state = { ...this.state, ...(typeof p === 'function' ? p(this.state) : p) }; },
    wsRole: () => 'planner',
  };
  const cmds = buildCommands({ app, features: [], views: [], role: 'planner' });
  const hits = searchPalette(cmds, 'DEMO-PLF', 'win', P);
  assert.ok(hits.length >= 1);
  assert.equal(hits[0].cmd.id, 'act:DEMO-PLF-1080');
  assert.equal(hits[0].cmd.kind, 'activity');
  hits[0].cmd.run(app);
  assert.equal(app.state.selection, 'DEMO-PLF-1080');
  assert.equal(app.state.gantt.collapsed['DEMO / Offshore'], false);
  assert.equal(app.state.gtReveal.id, 'DEMO-PLF-1080');
});

test('A6: Alt+T gantt-dd scrolls to data date without resetting zoom level', () => {
  const app = {
    project: P,
    state: { tab: 'gantt', gantt: { zoom: 'week', ppd: null }, gtScrollDd: 0 },
    setState(p) { this.state = { ...this.state, ...(typeof p === 'function' ? p(this.state) : p) }; },
    gtSet() { throw new Error('must not call gtSet zoom fromDD'); },
  };
  runAct(app, { do: 'gantt-dd' });
  assert.equal(app.state.gantt.zoom, 'week');
  assert.equal(app.state.gtScrollDd, 1);
  const left = dataDateScrollPos({ ddX: 420 * 6, viewW: 1200, maxChartW: 12000 });
  assert.equal(left, 420 * 6 - 180);
});

test('A7: anchoredZoomScroll holds the visible centre date across Week <-> Day zoom', () => {
  const viewW = 1200, weekPpd = 6, dayPpd = 24, startLeft = 5000;
  const centerBefore = (startLeft + viewW / 2) / weekPpd;
  const dayLeft = anchoredZoomScroll({ oldPpd: weekPpd, newPpd: dayPpd, scrollLeft: startLeft, viewW, maxChartW: 50000 });
  const centerAfterDay = (dayLeft + viewW / 2) / dayPpd;
  assert.ok(Math.abs(centerAfterDay - centerBefore) < 0.1, `day center drift ${centerAfterDay} vs ${centerBefore}`);
  const backWeekLeft = anchoredZoomScroll({ oldPpd: dayPpd, newPpd: weekPpd, scrollLeft: dayLeft, viewW, maxChartW: 20000 });
  assert.ok(Math.abs(backWeekLeft - startLeft) <= 1, `round-trip drift ${backWeekLeft} vs ${startLeft}`);
  assert.equal(anchoredZoomScroll({ oldPpd: weekPpd, newPpd: 0.5, scrollLeft: 5000, viewW: 1200, maxChartW: 1000 }), 0);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
