import assert from 'node:assert/strict';
import {
  DEFAULT_PREVIEW_SETTINGS,
  PAPER_SIZES,
  buildPageCss,
  buildPaginatedPreview,
  computePreviewScale,
  estimateRowsPerSheet,
  getPaperDimensions,
  injectPageSetupHtml,
} from '../src/views/analysis/reports/reportPreviewTypes.ts';
import {
  applyInlineCellEdit,
  isDirectEditKey,
  moveGridCoord,
  resolveGridKeyDown,
} from '../src/views/table/gridKeyboard.ts';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log('PASS  ' + name);
}

test('PAPER_SIZES covers A4 through A1 in ISO order', () => {
  assert.deepEqual([...PAPER_SIZES], ['A4', 'A3', 'A2', 'A1']);
  const a4L = getPaperDimensions('A4', 'landscape');
  const a4P = getPaperDimensions('A4', 'portrait');
  const a1L = getPaperDimensions('A1', 'landscape');
  assert.equal(a4L.widthMm, 297);
  assert.equal(a4L.heightMm, 210);
  assert.equal(a4P.widthMm, 210);
  assert.equal(a4P.heightMm, 297);
  assert.equal(a1L.widthMm, 841);
  assert.equal(a1L.heightMm, 594);
  assert.equal(a1L.cssPageRule, '@page { size: A1 landscape; margin: 10mm; }');
});

test('estimateRowsPerSheet scales up from A4 to A1 and portrait exceeds landscape', () => {
  assert.ok(estimateRowsPerSheet('A4', 'landscape') < estimateRowsPerSheet('A3', 'landscape'));
  assert.ok(estimateRowsPerSheet('A3', 'landscape') < estimateRowsPerSheet('A2', 'landscape'));
  assert.ok(estimateRowsPerSheet('A2', 'landscape') < estimateRowsPerSheet('A1', 'landscape'));
  assert.ok(estimateRowsPerSheet('A3', 'portrait') > estimateRowsPerSheet('A3', 'landscape'));
});

test('computePreviewScale fits page and honors manual zoom', () => {
  const fitScale = computePreviewScale('A1', 'landscape', 600, 500, true, 100);
  assert.ok(fitScale > 0.1 && fitScale < 0.35, `expected A1 fit scale in range, got ${fitScale}`);
  const zoom100 = computePreviewScale('A3', 'landscape', 800, 600, false, 100);
  const zoom150 = computePreviewScale('A3', 'landscape', 800, 600, false, 150);
  assert.ok(zoom150 > zoom100, 'manual zoom 150% should exceed 100%');
});

test('injectPageSetupHtml replaces existing @page rule with selected paper & orientation', () => {
  const raw = '<!doctype html><html><head><style>@page{size:A3 landscape;margin:10mm}</style></head><body><h1>Test</h1></body></html>';
  const out = injectPageSetupHtml(raw, { paper: 'A2', orientation: 'portrait', fitToPage: true });
  assert.ok(out.includes('@page { size: A2 portrait; margin: 10mm; }'));
  assert.ok(!out.includes('size:A3 landscape'));
  assert.ok(buildPageCss('A4', 'portrait', true).includes('@page { size: A4 portrait; margin: 10mm; }'));
});

test('buildPaginatedPreview recalculates page counts across A4-A1 and live filters', () => {
  const activities = Array.from({ length: 35 }, (_, i) => ({
    id: `A${String(i + 1).padStart(3, '0')}`,
    name: `Task ${i + 1}`,
    wbs: i < 15 ? 'WBS-1 Civil' : 'WBS-2 MEP',
    dur: i % 7 === 0 ? 0 : 5,
    pct: i < 10 ? 100 : 20,
    blFinish: i * 2 + 4,
    req: { CREW: 1 },
  }));
  const cpm = {
    S: Object.fromEntries(activities.map((a, i) => [a.id, i * 2])),
    F: Object.fromEntries(activities.map((a, i) => [a.id, i * 2 + Math.max(1, a.dur)])),
    TF: Object.fromEntries(activities.map((a, i) => [a.id, i % 5 === 0 ? 0 : 4])),
  };
  const ctx = { projectName: 'Test Plant', startISO: '2026-06-15', activities, cpm };
  const baseHtml = '<!doctype html><html><head><title>R</title></head><body><h1>Summary</h1></body></html>';

  const a4 = buildPaginatedPreview(baseHtml, { ...DEFAULT_PREVIEW_SETTINGS, paper: 'A4', orientation: 'landscape' }, 'Schedule', ctx);
  const a1 = buildPaginatedPreview(baseHtml, { ...DEFAULT_PREVIEW_SETTINGS, paper: 'A1', orientation: 'landscape' }, 'Schedule', ctx);
  assert.ok(a4.pageCount > a1.pageCount, `A4 (${a4.pageCount}) should have more pages than A1 (${a1.pageCount})`);

  const critOnly = buildPaginatedPreview(baseHtml, { ...DEFAULT_PREVIEW_SETTINGS, paper: 'A4', filterMode: 'critical' }, 'Schedule', ctx);
  assert.equal(critOnly.matchedCount, 7);
  assert.equal(critOnly.totalCount, 35);

  const msOnly = buildPaginatedPreview(baseHtml, { ...DEFAULT_PREVIEW_SETTINGS, paper: 'A4', filterMode: 'milestones' }, 'Schedule', ctx);
  assert.equal(msOnly.matchedCount, 5);

  const noBl = buildPaginatedPreview(baseHtml, { ...DEFAULT_PREVIEW_SETTINGS, paper: 'A3', showBaseline: false }, 'Schedule', ctx);
  assert.ok(noBl.pages[0].includes('Baseline OFF'));
  assert.ok(!noBl.pages[0].includes('<th>BL Finish</th>'));
});

test('moveGridCoord handles Arrow keys, Tab/Shift+Tab row wrap, Home/End, and bounds', () => {
  assert.deepEqual(moveGridCoord({ row: 0, col: 0 }, 'ArrowRight', false, 4, 5), { row: 0, col: 1 });
  assert.deepEqual(moveGridCoord({ row: 0, col: 0 }, 'ArrowLeft', false, 4, 5), { row: 0, col: 0 });
  assert.deepEqual(moveGridCoord({ row: 1, col: 2 }, 'ArrowDown', false, 4, 5), { row: 2, col: 2 });
  assert.deepEqual(moveGridCoord({ row: 0, col: 4 }, 'Tab', false, 4, 5), { row: 1, col: 0 });
  assert.deepEqual(moveGridCoord({ row: 1, col: 0 }, 'Tab', true, 4, 5), { row: 0, col: 4 });
  assert.deepEqual(moveGridCoord({ row: 2, col: 3 }, 'Home', false, 4, 5), { row: 2, col: 0 });
  assert.deepEqual(moveGridCoord({ row: 2, col: 1 }, 'End', false, 4, 5), { row: 2, col: 4 });
});

test('resolveGridKeyDown cleanly separates navigation mode from inline edit mode', () => {
  const navBase = { coord: { row: 1, col: 1 }, editing: false, rowCount: 5, colCount: 6, canEdit: true };
  assert.equal(resolveGridKeyDown(navBase, { key: 'Enter' }).type, 'start-edit');
  assert.equal(resolveGridKeyDown(navBase, { key: 'F2' }).type, 'start-edit');
  const direct = resolveGridKeyDown(navBase, { key: '8' });
  assert.deepEqual(direct, { type: 'start-edit', coord: { row: 1, col: 1 }, initialChar: '8' });
  assert.equal(resolveGridKeyDown(navBase, { key: 'k', ctrlKey: true }).type, 'noop');
  assert.equal(isDirectEditKey({ key: 'g', ctrlKey: false, metaKey: false, altKey: false }), true);
  assert.equal(isDirectEditKey({ key: ' ', ctrlKey: false }), false);

  const editBase = { coord: { row: 1, col: 1 }, editing: true, rowCount: 5, colCount: 6, canEdit: true };
  assert.deepEqual(resolveGridKeyDown(editBase, { key: 'Escape' }), { type: 'cancel-edit', coord: { row: 1, col: 1 } });
  assert.deepEqual(resolveGridKeyDown(editBase, { key: 'Enter' }), {
    type: 'commit-edit',
    coord: { row: 1, col: 1 },
    moveNext: { row: 2, col: 1 },
  });
  assert.deepEqual(resolveGridKeyDown(editBase, { key: 'Tab' }), {
    type: 'commit-edit',
    coord: { row: 1, col: 1 },
    moveNext: { row: 1, col: 2 },
  });
  assert.equal(resolveGridKeyDown(editBase, { key: 'ArrowLeft' }).type, 'noop');
  assert.equal(resolveGridKeyDown(editBase, { key: 'g' }).type, 'noop');
});

test('applyInlineCellEdit updates editable columns immutably and validates inputs', () => {
  const project = {
    horizon: 40,
    activities: [
      { id: 'A10', name: 'Excavation', dur: 5, pct: 0, preds: [] },
      { id: 'A20', name: 'Concrete', dur: 8, pct: 25, preds: [{ id: 'A10', type: 'FS', lag: 0 }] },
    ],
  };

  const rName = applyInlineCellEdit(project, 'A10', 'name', 'Grading Site');
  assert.equal(rName.ok, true);
  assert.equal(rName.changed, true);
  assert.equal(rName.project.activities[0].name, 'Grading Site');
  assert.equal(project.activities[0].name, 'Excavation');

  const rDur = applyInlineCellEdit(project, 'A20', 'dur', '12');
  assert.equal(rDur.ok, true);
  assert.equal(rDur.project.activities[1].dur, 12);
  assert.equal(rDur.project.activities[1].remDur, 9);

  const rPct = applyInlineCellEdit(project, 'A10', 'pct', '60%');
  assert.equal(rPct.ok, true);
  assert.equal(rPct.project.activities[0].pct, 60);
  assert.equal(rPct.project.activities[0].status, 'In Progress');
  assert.equal(rPct.project.activities[0].remDur, 2);

  const rAs = applyInlineCellEdit(project, 'A10', 'actualStart', '2026-06-18');
  assert.equal(rAs.ok, true);
  assert.equal(rAs.project.activities[0].actualStart, '2026-06-18');

  const rAf = applyInlineCellEdit(project, 'A10', 'actualFinish', '2026-06-25');
  assert.equal(rAf.ok, true);
  assert.equal(rAf.project.activities[0].pct, 100);
  assert.equal(rAf.project.activities[0].status, 'Complete');

  const rNotes = applyInlineCellEdit(project, 'A10', 'notes', 'ZONE-A');
  assert.equal(rNotes.ok, true);
  assert.equal(rNotes.project.activities[0].notes, 'ZONE-A');
  assert.equal(rNotes.project.activities[0].code, 'ZONE-A');

  assert.equal(applyInlineCellEdit(project, 'A10', 'dur', '-4').ok, false);
  assert.equal(applyInlineCellEdit(project, 'A10', 'name', '   ').ok, false);
  assert.equal(applyInlineCellEdit(project, 'A10', 'actualStart', 'not-a-date').ok, false);
  assert.equal(applyInlineCellEdit(project, 'A10', 'preds', 'A10').ok, false);
  assert.equal(applyInlineCellEdit(project, 'A10', 'preds', 'MISSING').ok, false);
});

console.log(`ALL PASSED (${passed} unit tests)`);
