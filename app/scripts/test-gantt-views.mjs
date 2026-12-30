// Gantt views boards G-01..G-06 (solvarium-ui-mock-gantt-views.html): pure logic, no browser. Usage: node scripts/test-gantt-views.mjs
//   G-01 view chips stay under 1920 px (quick.css)      G-02 interruption drawing model     G-03 legend colours vs Spider
//   G-04 ACWP pane + readout                            G-05 2D zone editing math           G-06 phase comment counts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import * as IN from '../src/workspace/logic/interruptions.js';
import { stageCheck, interruptionsAvailable, interruptGeometry, interruptItems, MERGE_PX, INTR_BUSY_ACTS } from '../src/analysis/gantt/interrupt.ts';
import { PANELS, PANE_H, INTERRUPT_MODES, normalizeSettings } from '../src/analysis/gantt/settings.js';
import { ZONE_MIN, fitRect, moveRect, resizeRect, nudgeRect, overlaps, snapTo } from '../src/workspace/logic/zoneEdit.ts';
import { phaseInfo, oldServerRefusal, targetOf, commentCounts, commentStamp, hereChip } from '../src/workspace/logic/collab.ts';
import shell from '../src/i18n/ws/index.ts';
import pl3cStr from '../src/i18n/ws/pl3c.json' with { type: 'json' };
import { materialsReadable } from '../src/workspace/logic/materials.js';
import { materialActRows, MAT_GREEN } from '../src/analysis/gantt/actSubRows.ts';
import { lockOf } from '../src/workspace/logic/editions.js';
import { acwpPanel, PALETTE_KEYS, PALETTE_DEFAULT, spiderPresetOf, spiderSourceOf, legendSchemeOf, paletteOf, compareHex, paletteLayers, paperContrast, LOW_CONTRAST, canApplySpider, spiderKnown, applySpider, lowContrastKeys, rgbToHex } from '../src/workspace/logic/ganttPanes.js';
import { showBarLabels, labelRowsPerCell, resolvedLabelPos, rowHeightFor } from '../src/analysis/gantt/colors.ts';
import { computePaneSplit, buildActRowCells, buildActRowDiff, buildCompareOnlyRow, buildSpiderGroupSpan, makeGanttSortVal, buildAsgSubRows, buildGanttLowerPanes, buildGanttHeadCols, buildGanttOverlays, buildGanttExportModel, buildGanttSummary, buildGanttIntrModel, buildGanttSpChooser, buildGanttFooters } from '../src/workspace/logic/ganttViewModel.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const here = dirname(fileURLToPath(import.meta.url)), read = (f) => readFileSync(join(here, '../src', f), 'utf8');

console.log('G-01 view chips');
{
  const css = read('workspace/quick/quick.css');
  ok(!/gantt-mode-tl"\], \.wq-strip \.gt-toolbar\.tool \.seg \[data-testid="gantt-mode-mat"\] \{ display: none/.test(css), 'quick.css no longer hides the Timeline and Materials chips under 1700 px');
  ok(/max-width: 1919px\) \{ \.wq-strip \[data-testid="gantt-modes"\] button \.lbl \{ display: none/.test(css), 'under 1920 px every view chip is icon only');
  const tab = read('views/GanttTab.jsx');
  ok(/aria-label=\{mc\.label\} aria-pressed=\{!!mc\.on\} disabled=\{!!mc\.off\}/.test(tab), 'every chip is a named button with aria-pressed; a chip that is off says why in its title');
}

{ // G-01 board states and the material rows of Materials mode
  const t1 = { en: shell.en, id: shell.id };
  for (const k of ['mat_none', 'mat_empty', 'mat_open', 'mat_locked', 'mat_err_t', 'mat_err_b', 'mat_total', 'dd_label']) ok(t1.en['ws.gt.' + k] && t1.id['ws.gt.' + k], 'string ws.gt.' + k + ' in en and id');
  ok(/disabled: this project has no materials yet/.test(t1.en['ws.gt.mat_empty']) && /materials: none yet/.test(t1.en['ws.gt.mat_empty']), 'Empty state text of the board');
  eq([materialsReadable(null), materialsReadable({ materials: [], entries: [] }), materialsReadable({ materials: 'x' }), materialsReadable({ materials: [], entries: {} })], [true, true, false, false], 'Error state: a non-list materials / entries cannot be read, empty and missing can');
  ok(lockOf('F68', 'Materials', { edition: 'lite' }) && !lockOf('F68', 'Materials', { edition: 'pro' }) && !lockOf('F68', 'Materials', { edition: 'open' }), 'Edition-locked state: F68 is locked in Lite and open in Pro and Open');
  const mm = { byAct: new Map([['A', [{ mat: 'M1', code: 'Sand', name: 'Sand', unit: 'pcs', qty: 10000, S: 0, F: 3 }]]]), summary: [{ id: 'M1', code: 'Sand', name: 'Sand', unit: 'pcs', consumption: 10000, supply: 0, min: 0, negFrom: null, negative: false }] };
  const out = materialActRows({ rows: [{ isAct: true, aid: 'A', lvl: 0 }, { isAct: true, aid: 'B', lvl: 0 }], mm, matMode: true, dd: { S: { A: 0, B: 3 }, F: { A: 3, B: 5 } }, ppd: 10, asgH: 20, fmtDate: (d) => 'd' + d });
  const row = out.rows.find(r => r.key === 'mat_A_M1');
  eq([row.dur, row.sd, row.lbl, row.color], ['10,000', 'total', 'Sand 10,000', MAT_GREEN], 'a material row: quantity under DUR, total under START, bar label "Sand 10,000", Material use green');
  eq(out.matNote.pill, 'Materials mode · 1 of 2 activities use material', 'the pill counts the activities that use material');
  const css = read('workspace/quick/quick.css'), tab = read('views/GanttTab.jsx'), gv = read('state/ganttView.js');
  ok(/gantt-modes"\] button:focus-visible \{ outline/.test(css), 'a chip in focus shows a ring');
  ok(/gantt-mat-error/.test(tab) && /gantt-mat-locked/.test(tab) && /gantt-mat-empty/.test(tab) && /gt-mat-qty/.test(tab), 'the tab draws the error box, the locked and empty lines and the quantity cells');
  ok(/paneKeys = matMode/.test(gv), 'Materials mode swaps the lower strip for the material balance pane');
  ok(/lockOf\('F68'/.test(gv) && /materialsReadable/.test(gv), 'the Gantt reads the edition gate and whether the rows are readable');
}

console.log('G-04 ACWP pane');
{
  eq(PANELS.slice(2, 4), ['eva', 'acwp'], 'acwp is a pane kind, listed after EVA');
  eq(normalizeSettings({ panels: ['acwp', 'eva', 'bogus'] }).panels, ['acwp', 'eva'], 'a layout keeps the acwp pane');
  ok(PANE_H.acwp > normalizeSettings({}).panelH, 'the pane is taller than the default (three-line readout)');
  const pv = { name: 'PV', pts: [0, 1, 2, 3, 4, 5].map(t => ({ t, v: t * 100 })) }, ev = { name: 'EV', pts: [0, 1, 2, 3].map(t => ({ t, v: t * 60 })) };
  const proj = (ext, acts) => ({ dataDate: 3, activities: acts || [], ext });
  const per = (finish, c) => ({ finish, rows: [{ actualCost: c }] });
  const eva = { series: [pv, ev], spi: 0.6 };
  // day 0 = 2024-07-15; period 1 closes on day 2 (200), period 2 on day 3 (+ 100): ACWP at the data date (day 3) = 300
  const r = acwpPanel(proj({ F34: { archive: [per('2024-07-17', 200), per('2024-07-18', 100)] } }), '2024-07-15', eva);
  eq(r.series.map(q => q.name), ['AC', 'EV', 'PV'], 'series: ACWP, BCWP (EV), BCWS (PV)');
  eq(r.series.map(q => q.dash || ''), ['', '6 3', '2 3'], 'ACWP solid, BCWP dashed, BCWS dotted');
  eq([r.read.ac, r.read.ev, r.read.pv, r.read.cv, r.read.cpi, r.read.over], [300, 180, 300, -120, 0.6, true], 'readout at the data date: CV = EV - AC, CPI = EV / AC, over budget is a flag');
  const under = acwpPanel(proj({ F34: { archive: [per('2024-07-17', 100)] } }), '2024-07-15', eva);
  eq([under.read.cv, under.read.cpi, under.read.over], [80, 1.8, false], 'under budget: CV positive, no over-budget flag');
  // no archive: the actual cost the P6 import read per activity is one point at the data date
  const imp = acwpPanel(proj({}, [{ id: 'A', actCost: 120 }, { id: 'B', actCost: 30.5 }]), '2024-07-15', eva);
  ok(imp.series[0].point && imp.series[0].pts.length === 1 && imp.series[0].pts[0].t === 3 && imp.series[0].pts[0].v === 150.5, 'imported actual cost is one point at the data date');
  eq(acwpPanel(proj({}), '2024-07-15', eva).note, 'no actual cost', 'no actual cost at all: a note, no series');
  eq(acwpPanel(proj({}), '2024-07-15', { note: 'cost not set up (F42)' }).note, 'cost not set up (F42)', 'no cost plan: the EVA note is passed on');
  eq(acwpPanel(proj({ F34: { archive: 'x' } }), '2024-07-15', eva).note, 'no actual cost', 'a malformed archive draws nothing and does not throw');
  const noEv = acwpPanel(proj({ F34: { archive: [per('2024-07-17', 200)] } }), '2024-07-15', { series: [pv] });
  eq([noEv.read.ev, noEv.read.cv, noEv.read.cpi], [null, null, null], 'no progress yet: CV and CPI are unknown, not zero');
  const g = read('state/ganttView.js'), v = read('views/GanttTab.jsx') + read('views/GanttDiagrams.jsx'); // the pane drawing moved to GanttDiagrams
  ok(/acwp: \(\) => acwpPanel/.test(g) && /gantt-panel-readout/.test(v) && /strokeDasharray=\{q\.dash/.test(v), 'the Gantt draws the pane, the readout and the dash styles');
}

console.log('G-03 legend colours vs Spider');
{
  const sp0 = spiderPresetOf({});
  eq(PALETTE_KEYS.filter(k => sp0[k]), ['hammock'], 'only the hammock Spider hex (#B08CD8) is known; the other seven stay empty (not captured), never invented');
  eq(PALETTE_KEYS.filter(k => spiderSourceOf({})[k] === 'none'), PALETTE_KEYS.filter(k => k !== 'hammock'), 'the seven uncaptured elements say none');
  ok(sp0.hammock === '#B08CD8' && Object.keys(sp0).length === 8, 'every element has a slot, the hammock is the known one');
  eq(compareHex(PALETTE_DEFAULT.hammock, sp0.hammock), 'match', 'hammock default matches Spider');
  eq([compareHex('#aabbcc', '#AABBCC'), compareHex('#aabbcc', '#112233'), compareHex('#aabbcc', '')], ['match', 'differs', 'none'], 'compare is case-blind: match | differs | none');
  const sp = spiderPresetOf({ F07: { spiderPreset: { normal: '#112233', critical: 'bad', root: '#abcdef' } } });
  eq([sp.normal, sp.critical, sp.root], ['#112233', '', '#ABCDEF'], 'typed hex validated (bad stays not captured) and upper-cased');
  eq([spiderSourceOf({ F07: { spiderPreset: { normal: '#112233' } } }).normal, spiderSourceOf({}).hammock], ['typed', 'known'], 'a value says where it comes from: typed | known | none');
  eq(Object.values(paletteLayers({})), PALETTE_KEYS.map(() => 'default'), 'no project colours: every element is on the default layer');
  eq(paletteLayers({ F07: { palette: { critical: '#000000' } } }).critical, 'project', 'a project colour wins its layer');
  ok(!canApplySpider(sp0) && spiderKnown(sp0) === 1, 'Apply is disabled until all eight Spider hex values are known (1 of 8)');
  const full = Object.fromEntries(PALETTE_KEYS.map((k, i) => [k, '#0' + (i + 1) + '0A0B']));
  ok(canApplySpider(full), 'all eight captured: Apply allowed');
  eq(applySpider(null, sp0), null, 'applySpider returns null when a value is missing (nothing written)');
  const f = applySpider({ spiderPreset: full, keep: 1 }, full);
  eq([Object.keys(f.palette).length, f.keep, f.palette.normal], [8, 1, '#010A0B'], 'applySpider writes all eight colours and keeps the rest of the F07 record');
  ok(paperContrast('#FFFFFF') < LOW_CONTRAST && paperContrast('#171717') > 10, 'contrast on the paper: paper on paper is low, the dark phase bar is high');
  eq(lowContrastKeys(PALETTE_DEFAULT), ['hammock', 'baseline', 'actual'], 'the low-contrast elements of the default palette, in table order');
  eq([rgbToHex(47, 83, 71), rgbToHex(0, 0, 0), rgbToHex(255, 255, 255)], ['#2F5347', '#000000', '#FFFFFF'], 'rgbToHex: eyedropper pixel to #RRGGBB');
  // the switch: Solvarium is today's look, Spider-like swaps the base layer (user colours < scheme < project colours)
  eq(legendSchemeOf({}), 'solvarium', 'default scheme is Solvarium'); eq(legendSchemeOf({ F07: { legendScheme: 'junk' } }), 'solvarium', 'an unknown scheme falls back to Solvarium');
  eq(paletteOf({ F07: { legendScheme: 'solvarium' } }), PALETTE_DEFAULT, 'Solvarium scheme: palette byte-identical to today');
  eq(paletteOf({ F07: { legendScheme: 'spider' } }), PALETTE_DEFAULT, 'Spider-like scheme with only the hammock captured: the other seven keep the Solvarium colour');
  eq(paletteOf({ F07: { legendScheme: 'spider', spiderPreset: { normal: '#112233' }, palette: { critical: '#000001' } } }).normal, '#112233', 'a typed Spider-like value is used by the scheme');
  eq(paletteOf({ F07: { legendScheme: 'spider', palette: { critical: '#000001' } } }).critical, '#000001', 'a project colour still wins over the scheme');
  eq(paletteLayers({ F07: { legendScheme: 'spider', spiderPreset: { normal: '#112233' }, palette: { critical: '#000001' } } }).normal, 'scheme', 'layers name the scheme where a Spider value exists');
  eq(paletteLayers({ F07: { legendScheme: 'spider' } }).normal, 'default', 'an uncaptured element stays on its default layer under the Spider-like scheme');
  const w = read('workspace/windows/F07Window.tsx');
  ok(/f07-spider-apply/.test(w) && /f07-cmp-/.test(w) && /f07-low-/.test(w) && /f07-scheme/.test(w) && /f07-spider-reset/.test(w) && /f07-hexin-/.test(w) && /f07-viewer-banner/.test(w) && /f07-spider-image/.test(w), 'F07 window carries Spider hex, Compare badge, low badge, Apply, the scheme switch, the reset, the typed Solvarium hex, the viewer banner and the legend-image helper');
}

console.log('G-05 2D zone editing');
{
  const R = { x: 20, y: 30, w: 30, h: 20 };
  eq(moveRect(R, 10.04, -5.04).rect, { x: 30, y: 25, w: 30, h: 20 }, 'move: Off keeps one decimal');
  eq(moveRect(R, 3, 3, 5).rect, { x: 25, y: 35, w: 30, h: 20 }, 'move: 5 % snap puts the corner on the grid');
  eq(moveRect(R, 500, 500).rect, { x: 70, y: 80, w: 30, h: 20 }, 'move never leaves the plan (X + W and Y + H stay within 100)');
  eq(moveRect(R, -500, -500).rect, { x: 0, y: 0, w: 30, h: 20 }, 'move clamps at the top-left corner');
  eq(resizeRect(R, 'se', 10, 5).rect, { x: 20, y: 30, w: 40, h: 25 }, 'se handle grows width and height, the opposite corner stays');
  eq(resizeRect(R, 'nw', -10, -10).rect, { x: 10, y: 20, w: 40, h: 30 }, 'nw handle moves the top-left corner, the opposite stays');
  eq(resizeRect(R, 'e', 10, 99).rect, { x: 20, y: 30, w: 40, h: 20 }, 'an edge handle changes one dimension only');
  const small = resizeRect(R, 'e', -100, 0);
  eq([small.rect.w, small.rect.x], [ZONE_MIN, 20], 'dragging an edge past the opposite one keeps 2 % and never flips');
  eq(resizeRect(R, 'w', 5, 0, 5).rect, { x: 25, y: 30, w: 25, h: 20 }, 'resize snaps the moved edge, the other stays put');
  const f = fitRect({ x: 10, y: 10, w: 0.5, h: 10 });
  eq([f.rect.w, f.note], [2, 'min'], 'typed width under 2 is kept at 2 with a note');
  eq([fitRect({ x: 95, y: 0, w: 10, h: 10 }).rect.x, fitRect({ x: 95, y: 0, w: 10, h: 10 }).note], [90, 'edge'], 'a zone typed past the right edge is pulled back inside, with a note');
  eq(fitRect({ x: NaN, y: 0, w: 10, h: 10 }).rect.x, 0, 'a non-number never reaches the saved zone');
  eq([snapTo(12.34, 0), snapTo(12.4, 1), snapTo(12.4, 5)], [12.3, 12, 10], 'snap: Off keeps one decimal, 1 %, 5 %');
  eq(nudgeRect(R, 'ArrowRight', {}).rect.x, 21, 'arrow moves one step (1 % when snap is Off)');
  eq(nudgeRect(R, 'ArrowRight', { shift: true }).rect.x, 25, 'Shift = 5 steps');
  eq(nudgeRect(R, 'ArrowDown', {}, 5).rect.y, 35, 'with 5 % snap one step is 5 %');
  eq([nudgeRect(R, 'ArrowRight', { alt: true }).rect.w, nudgeRect(R, 'ArrowDown', { alt: true }).rect.h], [31, 21], 'Alt + arrows resize (right / down grow)');
  eq(nudgeRect(R, 'a', {}), null, 'any other key is ignored');
  const Z = [{ id: 'z1', name: 'One', rect: { x: 0, y: 0, w: 50, h: 50 } }, { id: 'z2', name: 'Two', rect: { x: 40, y: 40, w: 20, h: 20 } }, { id: 'z3', name: 'Three', rect: { x: 70, y: 70, w: 5, h: 5 } }];
  eq(overlaps(Z, 'z2'), [{ id: 'z1', name: 'One', pct: 25 }], 'overlap is listed with the shared area as % of the edited zone; a touching or distant zone is not');
  eq(overlaps(Z, 'nope'), [], 'unknown zone: no overlaps');
  const w = read('workspace/windows/F72Window.tsx');
  ok(/f72-select/.test(w) && /f72-handle-/.test(w) && /f72-zone-undo/.test(w) && /f72-snap/.test(w) && /onZoneKey/.test(w), 'F72 2D tab carries the Select and edit tool, handles, snap, undo and keyboard');
  // board G-05 round 1: states and plan furniture
  ok(/f72-grid/.test(w) && /f72-north/.test(w) && /f72-axis-min/.test(w) && /f72-axis-max/.test(w), 'the plan draws a faint grid, the N marker and the two axis labels');
  ok(/f72-viewer-banner/.test(w) && /f72-nozones-card/.test(w) && /f72-empty-draw/.test(w) && /f72-empty-axis/.test(w) && /f72-empty-import/.test(w), 'viewer banner and the empty card with Draw zone / Zones from axis / Import JSON');
  ok(/f72-edit-off/.test(w) && /disabled=\{!editOk\}/.test(w), 'Select and edit is disabled when there is no plan or the viewer cannot edit');
  ok(/aria-invalid/.test(read('workspace/windows/c03ui.tsx')) && /f72-zone-note/.test(w) && /f72-overlap-/.test(w), 'the typed field is marked invalid, the note and the overlap card are shown');
  const i18n = read('i18n/ws/ugw.json');
  ok(/zone_min/.test(i18n) && /zone_overlap/.test(i18n) && /Allowed; shown so it is not a surprise/.test(i18n) && /viewer_t/.test(i18n) && /Zones can be looked at and scrubbed, not edited/.test(i18n), 'EN texts of the board');
  ok(/Zona tidak boleh keluar/.test(i18n) && /ditampilkan agar tidak mengejutkan/.test(i18n), 'ID texts of the board');
  ok(/const editOk(?:: any)? = !viewer && !!plan/.test(w) && /\{editOk && !draw && sz/.test(w), 'a viewer, or a project without a calculated plan, gets no handles and read-only X / Y / W / H');
}

console.log('G-02 interruption rendering');
{
  eq(INTERRUPT_MODES, ['bar', 'pieces', 'detailed'], 'three modes');
  eq(normalizeSettings({}).interruptions, 'bar', 'the default is One bar: the AIRL look is unchanged');
  eq(normalizeSettings({ interruptions: 'pieces' }).interruptions, 'pieces', 'a layout keeps Pieces');
  eq(normalizeSettings({ interruptions: 'wild' }).interruptions, 'bar', 'an unknown mode falls back to One bar');
  const p0 = E.buildConstruction();
  eq(interruptionsAvailable(p0), { ok: false, reason: 'none' }, 'no stages and nothing may split: the control is off with a reason');
  const split = { ...p0, activities: p0.activities.map(a => (a.id === 'A12' ? { ...a, intr: { split: true } } : a)) };
  eq(interruptionsAvailable(split), { ok: false, reason: 'option' }, 'may split but the project option is off: the control says so');
  eq(interruptionsAvailable(IN.setOptions(split, { mode: 'allow' }).project), { ok: true, reason: null }, 'the option on: the control is live');
  const p = IN.setStages(p0, 'A12', [{ pct: 40, lag: 2 }, { pct: 35, lag: 1 }, { pct: 25, lag: 0 }]).project, A12 = p.activities.find(a => a.id === 'A12');
  ok(interruptionsAvailable(p).ok && stageCheck(A12).ok && stageCheck(p0.activities[0]) === null, 'stages make the control live; an activity without stages has no check');
  const c = E.solveCPM(p), dd = { S: c.S, F: c.F, kind: 'cpm' }, ppd = 20, g = interruptGeometry(p, A12, dd, E, ppd);
  eq(g.stages.map(x => x.pct), [40, 35, 25], 'three stage pieces, in order');
  ok(g.stages[0].s === c.S.A12 && g.stages.every((x, i, a) => x.f > x.s && (!i || x.s >= a[i - 1].f)), 'the pieces start at the activity and do not overlap');
  eq(g.lags.map(x => x.days), [2, 1], 'one lag box per stage lag (days from the table)');
  ok(g.lags.every((l, i) => l.x0 === g.stages[i].f && l.x1 === g.stages[i + 1].s), 'a lag box fills exactly the gap between two pieces');
  eq(g.pauses, [], 'no levelling pause on a plain CPM run');
  ok(!g.bad && !g.merged, 'valid stages at 20 px a day are not merged');
  ok(g.stages[0].workD > 0 && Math.abs(g.stages.reduce((t, x) => t + x.workD, 0) - (A12.intr.workDur)) < 1e-6, 'work days of the stages add up to the activity work');
  const tr = (k, v) => k + (v ? ' ' + JSON.stringify(v) : ''), o = { mode: 'detailed', ppd, yPad: 4, barH: 14, color: '#1F7A5C', id: 'A12', date: d => 'd' + d, t: tr };
  const det = interruptItems(g, o), kinds = (it) => it.map(x => x.kind);
  eq(det.length, 9, 'Detailed: 3 stage pieces, 2 lag boxes with their 2 labels and 2 joining lines, nothing else');
  const pcs = interruptItems(g, { ...o, mode: 'pieces' });
  eq(kinds(pcs), ['join', 'join'], 'Pieces: only the thin line across every pause');
  ok(det.filter(x => x.kind === 'stage').every(x => x.focus && /"k":\d,"n":3,"pct":\d+/.test(x.title)), 'every stage piece is focusable and its tooltip carries the stage, the count and the share');
  ok(det.filter(x => x.kind === 'lag').every(x => /"d":"\d/.test(x.title) && /dashed/.test(x.style) && /repeating-linear-gradient/.test(x.style)) && /"d":\d/.test(det.find(x => x.kind === 'lagLbl').text) && /intr_lag_lbl/.test(det.find(x => x.kind === 'lagLbl').text), 'a lag box is hatched with a dashed edge, named in days by a label under the bar and by its tooltip: not colour only');
  ok(det.filter(x => x.kind === 'lagLbl').every(x => /top:18px/.test(x.style)), 'the lag label sits under the bar (yPad 4 + barH 14), as the board draws it');
  ok(det.filter(x => x.kind === 'stage').some(x => /"k":\d,"n":3,"pct":\d+/.test(x.text) && /intr_stage_lbl/.test(x.text)) && det.filter(x => x.kind === 'stage').every(x => !x.text || /intr_stage_lbl|^S\d$/.test(x.text)), 'a wide stage piece is labelled with its stage and share (S1 40%)');
  const card = det.find(x => x.kind === 'stage').card;
  ok(card.length === 3 && /intr_card1/.test(card[0]) && /intr_card3/.test(card[2]) && det.filter(x => x.kind === 'stage')[2].card.length === 2, 'a stage piece carries the three-line tooltip card (the last stage has no lag line)');
  ok(INTR_BUSY_ACTS === 500, 'a project of 500 activities or more shows the Loading state before it draws');
  const last = det.filter(x => x.kind === 'stage')[2];
  ok(/intr_stage_tip_last/.test(last.title), 'the last stage has no lag sentence');
  // zoomed out: the gaps are under MERGE_PX pixels, the pieces merge into one bar with ticks and a label
  const far = interruptGeometry(p, A12, dd, E, 0.4), mer = interruptItems(far, { ...o, ppd: 0.4 });
  ok(far.merged && MERGE_PX === 3, 'a gap under 3 px merges the pieces');
  eq(kinds(mer).sort(), ['merged', 'tick', 'tick'], 'merged: thin ticks and an "N stages" label, no boxes');
  ok(/"n":3/.test(mer.find(x => x.kind === 'merged').text), 'the label counts the stages');
  eq(kinds(interruptItems(far, { ...o, ppd: 0.4, mode: 'pieces' })), ['tick', 'tick'], 'Pieces zoomed out: ticks only');
  // stages that do not add up: no pattern, a text marker (imported data can be wrong)
  const badP = { ...p, activities: p.activities.map(a => (a.id === 'A12' ? { ...a, intr: { ...a.intr, stages: [{ pct: 40, lag: 2 }, { pct: 35, lag: 1 }, { pct: 20, lag: 0 }] } } : a)) };
  const bg = interruptGeometry(badP, badP.activities.find(a => a.id === 'A12'), dd, E, ppd);
  eq(stageCheck(badP.activities.find(a => a.id === 'A12')), { n: 3, sum: 95, ok: false }, 'stages that add to 95 % fail the check');
  eq([bg.stages.length, bg.lags.length, bg.bad], [0, 0, { n: 3, sum: 95 }], 'no pieces and no lag boxes for a bad table');
  const bi = interruptItems(bg, o);
  ok(bi.length === 1 && bi[0].kind === 'bad' && /sum/.test(bi[0].text) && /intr_bad_title/.test(bi[0].title), 'the marker has text and a tooltip, not only colour');
  const ugg = JSON.parse(read('i18n/ws/ugg.json'));
  ok(/⚠/.test(ugg.en['ws.gt.intr_bad'] || '') && /one bar with a marker/.test(read('i18n/ws/ugg.json')), 'the marker carries the warning sign and the banner says the activity shows as one bar with a marker');
  eq(stageCheck({ intr: { stages: [{ pct: 100, lag: 0 }] } }).ok, false, 'one stage is not a pattern (the importer needs two)');
  // the board's own sample: a 1.5 d lag. The day grid works in whole working days, so the duration and the placement round it (it used to give a fractional duration and hang the page)
  const fr = IN.setStages(p0, 'A12', [{ pct: 40, lag: 2 }, { pct: 35, lag: 1.5 }, { pct: 25, lag: 0 }]).project, frA = fr.activities.find(a => a.id === 'A12');
  ok(Number.isInteger(frA.dur) && frA.intr.stages[1].lag === 1.5, 'a fractional stage lag keeps its value in the table and the duration stays a whole number of days');
  const fc = E.solveCPM(fr), fg = interruptGeometry(fr, frA, { S: fc.S, F: fc.F, kind: 'cpm' }, E, ppd);
  ok(fg.stages.length === 3 && fg.stages.every(x => Number.isInteger(x.s) && Number.isInteger(x.f) && x.f > x.s), 'the stage pieces of a 1.5 d lag land on whole days');
  // levelling pauses of the AIRL run are labelled as pauses and joined with a dotted line
  const air = { ...dd, kind: 'airl', res: { pieces: { A12: [[c.S.A12, c.S.A12 + 2], [c.S.A12 + 4, c.F.A12]] } } };
  const ag = interruptGeometry(p0, p0.activities.find(a => a.id === 'A12'), air, E, ppd);
  eq(ag.pauses, [{ x0: c.S.A12 + 2, x1: c.S.A12 + 4 }], 'a split activity reports its pause');
  const ai = interruptItems(ag, o);
  ok(ai.some(x => x.kind === 'pauseLbl' && /intr_pause/.test(x.text) && /top:18px/.test(x.style)) && ai.some(x => x.kind === 'join' && /dotted/.test(x.style)), 'Detailed: the pause is labelled and joined with a dotted line');
  ok(interruptGeometry(p0, p0.activities[0], dd, E, ppd) === null, 'an ordinary activity has nothing to draw');
  const src = read('state/ganttView.js'), tab = read('views/GanttTab.jsx');
  ok(/gs\.interruptions !== 'bar'/.test(src) && /ig && ig\.bad/.test(src), 'ganttView draws extras only outside One bar');
  ok(/data-testid="gt-intr"/.test(tab) && /aria-pressed=\{c\.on/.test(tab) && /disabled=\{v\.gtIntr\.off\}/.test(tab), 'the control is a group of pressed buttons, disabled with a reason');
  ok(/data-testid="gt-intr-reason"/.test(tab) && /app\.wsOpen\('F69'\)/.test(tab) && /data-testid="gt-intr-loading"/.test(tab) && /setHiStage/.test(tab) && /data-testid="gt-intr-card"/.test(tab), 'the reason is visible text with an F69 link, the Loading state, the stage tooltip card and the row highlight are wired');
}

console.log('G-06 phase comments');
{
  eq(phaseInfo({ all: ['drl', 'drc', 'pnd', 'trn'] }), { n: 4, ids: 'drl, drc, pnd, trn' }, 'a phase names its activities');
  eq(phaseInfo({ all: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }), { n: 7, ids: 'a, b, c, d, e, f, ...' }, 'a long phase lists the first six and says there are more');
  eq(phaseInfo(undefined), null, 'no phase, no line');
  eq([commentStamp('2026-01-09T09:14:33.000Z'), commentStamp('2026-12-10 08:30'), commentStamp(''), commentStamp('garbage')], ['09 Jan 09:14', '10 Dec 08:30', '', 'garbage'], 'a comment time reads dd Mon HH:mm, as on the board');
  eq([hereChip({ name: 'Dewi', focus: 'phase:DRN' }, 'phase:DRN'), hereChip({ name: 'Rangga', focus: 'schedule' }, 'phase:DRN'), hereChip({ name: 'Lia' }, 'schedule'), hereChip({ name: 'Eko', focus: 'schedule' }, 'schedule')],
    ['✓ Dewi · phase DRN', 'Rangga · schedule', 'Lia', '✓ Eko · schedule'], 'a here-now chip names the focus (schedule too) and is ticked when it is the thread on screen');
  eq(targetOf('phase', 'DRN'), 'phase:DRN', 'the thread of a phase is the target phase:<WBS code>');
  ok(oldServerRefusal('phase', 400, 'The target is schedule, activity:<id> or thread:<id>.'), 'an older server refusal of a phase target is recognised');
  ok(!oldServerRefusal('phase', 400, 'The target is schedule, activity:<id>, phase:<code> or thread:<id>.') && !oldServerRefusal('activity', 400, 'The target is schedule, activity:<id> or thread:<id>.') && !oldServerRefusal('phase', 500, 'The target is x'), 'a current server, another target kind or another status is a plain error');
  // the optional count on a Gantt phase row (ASSUMED: replies count, an unknown target counts 0)
  const cc = commentCounts([{ target: 'phase:1.2' }, { target: 'phase:1.2', parentId: 3 }, { target: 'phase:2' }, { target: 'activity:A1' }, { target: 'schedule' }, {}]);
  eq([cc[targetOf('phase', '1.2')], cc[targetOf('phase', '2')], cc[targetOf('phase', '9')] || 0], [2, 1, 0], 'comments are counted per target, replies included');
  eq(commentCounts(null), {}, 'no rows, no counts');
  const gt = read('views/GanttTab.jsx');
  ok(/data-testid="gantt-phase-comments"/.test(gt) && /usePhaseComments/.test(gt), 'a Gantt phase row shows its comment count and opens the thread');
  ok(!!shell.en['ws.f07.phase_comments'] && !!shell.id['ws.f07.phase_comments_hint'], 'the Gantt settings panel reads the phase comment strings from the shell bundle (the F07 window chunk is not loaded then)');
  const w = read('workspace/windows/F74Team.tsx');
  ok(/disabled=\{k === 'phase' && !phases\.length\}/.test(w) && /f74-com-foot/.test(w) && /oldServerRefusal/.test(w), 'Team: phase option off without a WBS, footer, older-server sentence');
  ok(/f74-com-err/.test(w) && /f74-com-sub/.test(w) && /f74-live-note/.test(w) && /post_help/.test(w), 'Team: inline older-server alert, Comments caption, push-dropped note, Post helper');
  ok(['com_sub', 'post_help', 'live_off_note', 'live_on', 'live_off', 'none'].every(k => pl3cStr.en['ws.pl3c.' + k] && pl3cStr.id['ws.pl3c.' + k]), 'the G-06 state texts exist in English and Indonesian');
}

console.log('Labels >60 / Above / gs.highlightOver');
{
  ok(showBarLabels({ labelFields: ['name'] }), 'name-only labels still requested');
  ok(showBarLabels({ labelFields: ['name'] }) === true, 'nAct is not an argument: 69-activity projects keep Name labels');
  ok(!showBarLabels({ labelFields: [] }) && !showBarLabels({}), 'empty labelFields means no labels');
  eq(resolvedLabelPos({ labelPos: 'above', rowsPerCell: 1 }), 'above', 'Above is not rewritten to Beside at 1 row');
  eq(resolvedLabelPos({ labelPos: 'inside' }), 'inside', 'Inside stays Inside');
  eq(resolvedLabelPos({ labelPos: 'beside' }), 'beside', 'Beside stays Beside');
  eq(labelRowsPerCell({ labelPos: 'above', rowsPerCell: 1 }), 2, 'Above at 1 row-per-cell gets a second line of height');
  eq(labelRowsPerCell({ labelPos: 'beside', rowsPerCell: 1 }), 1, 'Beside at 1 row stays 1');
  ok(rowHeightFor(24, 2) > rowHeightFor(24, 1), 'the extra row is taller');
  const gv = read('state/ganttView.js');
  ok(!/nAct <= 60 \|\| gs\.rowsPerCell/.test(gv), 'ganttView no longer hides name-only labels past 60 activities');
  ok(!/labelPos === 'above' && gs\.rowsPerCell < 2/.test(gv), 'ganttView no longer coerces Above to Beside');
  ok(/showBarLabels\(gs\)/.test(gv) && /resolvedLabelPos\(gs\)/.test(gv) && /labelRowsPerCell\(gs\)/.test(gv), 'ganttView uses the shared label helpers');
  const en = JSON.parse(read('i18n/en.json')), id = JSON.parse(read('i18n/id.json'));
  ok(en['gs.highlightOver'] && en['gs.highlightOver'] !== 'gs.highlightOver', 'en gs.highlightOver is a sentence');
  ok(id['gs.highlightOver'] && id['gs.highlightOver'] !== 'gs.highlightOver', 'id gs.highlightOver is a sentence');
  ok(/Highlight overload/.test(en['gs.highlightOver']), 'EN names overloads');
}

console.log('Scale menu on every Gantt');
{
  const tab = read('views/GanttTab.jsx');
  const simple = read('views/simple/SimpleGanttTab.jsx');
  ok(!/gantt-scale"[^\n]*if \(!v\.gtActMode\) return; e\.preventDefault\(\); v\.gtScaleMenuOpen/.test(tab), 'timescale header is not Activity-only');
  ok(/data-testid="gantt-scale"[^\n]*gtScaleMenuOpen/.test(tab), 'timescale header still opens the scale menu');
  ok(/if \(!v\.gtActMode\) \{ e\.preventDefault\(\); v\.gtScaleMenuOpen/.test(tab), 'Resource / Material chart right-click opens the scale menu');
  ok(/gtTlMode[\s\S]{0,500}gtScaleMenuOpen/.test(tab), 'Timeline right-click opens the scale menu');
  ok(/gt-ctx-scale-/.test(tab) && /gs\.zoom/.test(tab), 'Activity chart context menu lists the same zoom chips');
  ok(/smw-gantt-scale-/.test(simple) && /\['hour', 'H'\]/.test(simple) && /fromDD/.test(simple), 'Simple Gantt context menu has Hour…From data date');
}

console.log('Pure ganttViewModel extraction & 800-line headroom');
{
  const gvLines = read('state/ganttView.js').split('\n').length;
  ok(gvLines <= 640, 'state/ganttView.js restores >160 lines of headroom under the 800-line cap (' + gvLines + ' lines)');
  const eW = { id: 40, name: 220, code: 48, dur: 52, sd: 82, fd: 82, tf: 40, chg: 56, rname: 180, cap: 46, peak: 46, over: 52, util: 166, qty: 64, rdur: 52, cost: 72 };
  const split = computePaneSplit({ view: 'act', matx: false, layOn: false, gtView: 'act', eW, spW: 0, mW: null, layDefs: null, tableW0: 520, gt: {}, hostW: 1200 });
  eq([split.two, split.leftCols, split.tableW, split.paneW], [true, 308, 620, 480], 'two-pane Activity split: left = ID+Name+Code (308), total = 620, host cap = 40% of 1200 (480)');
  const tlSplit = computePaneSplit({ view: 'tl', matx: false, layOn: false, gtView: 'tl', eW, spW: 0, mW: null, layDefs: null, tableW0: 520, gt: {}, hostW: 1200 });
  eq([tlSplit.two, tlSplit.tableW, tlSplit.paneW], [false, 520, 520], 'Timeline mode keeps tableW0 without two-pane split');
  const cols = buildGanttHeadCols({ view: 'act', layOn: false, layDefs: null, eW, sdv: null, floatHead: 'TF', spCols: [{ k: 'ff', key: 'sp_ff', label: 'FF', title: 'Free Float', w: 60, num: true }], p6W: null, chgOn: true, matx: false, mW: null });
  eq(cols.map(c => c.k), ['id', 'name', 'code', 'dur', 'sd', 'fd', 'tf', 'sp_ff', 'chg'], 'Activity header columns include reserve and change columns in order');
  eq(cols[0].key, 'hc0', 'header columns receive sequential hc keys');
  const diff = buildActRowDiff({ a: { id: 'A1', dur: 6, codes: ['mech-long', 'CIV'] }, Sv: 2, Fv: 8, isMs: false, placed: true, gs: { showCompared: true, compareKey: 'baseline' }, revCmp: null, showBase: true, p6Classic: false, bl: { S: { A1: 1 }, F: { A1: 6 } }, ppd: 10, chgBase: { byId: { A1: { dur: 5, S: 1, F: 6 } } }, fmtChg: (d) => (d ? (d > 0 ? '+' : '−') + Math.abs(d) + 'd' : null), crash: { cuts: { A1: 1 } } });
  eq([diff.shortCode, diff.changed, diff.change, diff.changeColor, diff.cut], ['CIV', true, '+1d', '#B4451F', 1], 'row diff picks uppercase short code, +1d warning delta and crash cut');
  eq(diff.cmp, { x: 10, w: 50 }, 'baseline ghost bar coordinates computed on ppd');
  const only = buildCompareOnlyRow({ o: { id: 'X9', name: 'Removed', S: 3, F: 6 }, rowH: 24, fsN: 10.5, ppd: 10, yPad: 4, barH: 12, fmtDate: (d) => 'D' + d });
  eq([only.key, only.sd, only.fd, only.aid], ['only_X9', 'D3', 'D5', null], 'compare-only ghost row formats inclusive finish day');
  const exp = buildGanttExportModel({ p: { name: 'Demo' }, fmtDate0: '2027-01-04', calcStamp: 'CPM', headCols: cols.slice(0, 2), gtRows: [{ isAct: true, aid: 'A1', h: 24, id: 'A1', name: 'Excavate', code: 'CIV', dur: '5wd', sd: 'D0', fd: 'D4', tf: '0wd', spCells: [] }], rowOf: (r) => r, layOn: false, rowGeo: new Map([['A1', { bar: { x: 0, w: 50, color: '#C2410C' } }]]), p6W: null, chgOn: false, spCols: [], months: [], t2: [], bands: [], vlines: [{ x: 10, color: '#eee' }], gtLinks: [], ddl: null, dlElapsed: 10, ppd: 8, actLegend: [{ label: 'Critical', swatch: 'background:#C2410C;' }], notes: [], chartW: 400, gtPanels: [] });
  eq([exp.title, exp.rows.length, exp.deadline.x, exp.legend[0].color], ['Demo — 2027-01-04 — CPM', 1, 80, '#C2410C'], 'export model packages title, rows, deadline pixel x and parsed swatch hex');
  const ov = buildGanttOverlays({ gs: { dataDateLine: true, showMarkers: false, annotations: [], curtains: [{ startDay: 2, endDay: 5 }], textAttachments: [{ day: 3, rowIdx: 1, text: 'Note' }], progressSpotlight: false, progressLine: false }, gt: {}, p: { dataDate: 4, activities: [] }, bl: {}, range: { from: 1, to: 20 }, ppd: 10, rowH: 24, day0: 0, tierWin: 20, rowTop: new Map(), lc: { dataDate: '#C2410C', dash: '4 2' }, fmtDate: (d) => 'D' + d });
  eq([ov.ddl.x, ov.gtCurtains[0].x, ov.gtCurtains[0].w, ov.gtTextAttachments[0].x, ov.gtTextAttachments[0].y], [40, 10, 30, 20, 30], 'overlays shift curtains and text attachments by range.from');
  const chooser = buildGanttSpChooser({ dgOk: true, dgLater: false, sdv: null, gs: { reserveCols: ['ff'], dragCal: 'activity' }, p6Item: [], onToggleIn: () => {}, onSet: () => {} });
  ok(chooser && chooser.items.some(i => i.key === 'ff' && i.on) && chooser.dragCals.length === 3, 'day-grid reserve chooser exposes reserve columns and 3 drag calendars');
  const foot = buildGanttFooters({ view: 'act', nAct: 12, tlLaneMode: 'wbs', gtTl: null, sdv: null, spU: 'h', floatHead: 'TF', chgBase: null, showBase: false, matx: false, mgr: null, p: { resources: [] }, gs: { openFilter: 'none', histAvail: false }, dd: { kind: 'cpm', makespan: 10 }, overN: 0, fmtDate: (d) => 'D' + d, md: null, calcStamp: () => 'CPM', openSets: null, gtActsLen: 12, branchText: '' });
  ok(/12/.test(foot.gtFootLeft) && /D9/.test(foot.gtFootRight) && foot.gtCaption.length > 0, 'footers report activity count and inclusive finish date');
  const sum = buildGanttSummary({ p: { name: 'Demo', activities: [] }, sdv: null, spU: 'h', spFmt: null, md: null, spanShown: 10, unit: 'wd', fmtDate0: 'D0', finishText: 'D9', layOn: false, layDefs: null, p6Classic: false, sumW: 100, pal: { root: '#171717' }, sumH: 30, lc: {} });
  eq([sum.name, sum.dur, sum.sd, sum.fd, sum.h], ['Demo', '10wd', 'D0', 'D9', 30], 'project summary bar carries span, dates and height');
  const sortFn = makeGanttSortVal({ gs: { sortKey: 'dur' }, sdv: null, spRc: null, dgOk: false, dgv: null, spU: 'h', spDrag: null, dgDrag: null, fldBy: new Map(), fld: null, dd: { S: { A1: 2 }, F: { A1: 7 } }, bl: { TF: { A1: 3 } } });
  eq(sortFn({ id: 'A1', name: 'Excavate', dur: 5 }), 5, 'sort comparator extracts duration in day-grid mode');
  eq([typeof buildActRowCells, typeof buildSpiderGroupSpan, typeof buildAsgSubRows, typeof buildGanttLowerPanes, typeof buildGanttIntrModel], ['function', 'function', 'function', 'function', 'function'], 'all remaining pure view-model builders exported');
}

console.log(n + ' checks');
