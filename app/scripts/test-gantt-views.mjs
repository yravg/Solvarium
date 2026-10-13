// Gantt views boards G-01..G-06 (solvarium-ui-mock-gantt-views.html): pure logic, no browser. Usage: node scripts/test-gantt-views.mjs
//   G-01 view chips stay under 1700 px (quick.css)      G-02 interruption drawing model     G-03 legend colours vs Spider
//   G-04 ACWP pane + readout                            G-05 2D zone editing math           G-06 phase comment counts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PANELS, PANE_H, normalizeSettings } from '../src/analysis/gantt/settings.js';
import { ZONE_MIN, fitRect, moveRect, resizeRect, nudgeRect, overlaps, snapTo } from '../src/workspace/logic/zoneEdit.js';
import { phaseInfo, oldServerRefusal, targetOf } from '../src/workspace/logic/collab.js';
import { acwpPanel, PALETTE_KEYS, PALETTE_DEFAULT, spiderPresetOf, compareHex, paletteLayers, paperContrast, LOW_CONTRAST, canApplySpider, spiderKnown, applySpider } from '../src/workspace/logic/ganttPanes.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const here = dirname(fileURLToPath(import.meta.url)), read = (f) => readFileSync(join(here, '../src', f), 'utf8');

console.log('G-01 view chips');
{
  const css = read('workspace/quick/quick.css');
  ok(!/gantt-mode-tl"\], \.wq-strip \.gt-toolbar\.tool \.seg \[data-testid="gantt-mode-mat"\] \{ display: none/.test(css), 'quick.css no longer hides the Timeline and Materials chips under 1700 px');
  ok(/max-width: 1699px\) \{ \.wq-strip \[data-testid="gantt-modes"\] button:not\(\.on\) \.lbl \{ display: none/.test(css), 'under 1700 px only the active chip keeps its label');
  const tab = read('views/GanttTab.jsx');
  ok(/aria-label=\{mc\.label\} aria-pressed=\{!!mc\.on\} disabled=\{!!mc\.off\}/.test(tab), 'every chip is a named button with aria-pressed; a chip that is off says why in its title');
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
  const g = read('state/ganttView.js'), v = read('views/GanttTab.jsx');
  ok(/acwp: \(\) => acwpPanel/.test(g) && /gantt-panel-readout/.test(v) && /strokeDasharray=\{q\.dash/.test(v), 'the Gantt draws the pane, the readout and the dash styles');
}

console.log('G-03 legend colours vs Spider');
{
  const sp0 = spiderPresetOf({});
  eq(PALETTE_KEYS.filter(k => sp0[k]), ['hammock'], 'only the hammock Spider hex (#B08CD8) is known; the other seven are not captured (not invented)');
  eq(compareHex(PALETTE_DEFAULT.hammock, sp0.hammock), 'match', 'hammock default matches Spider');
  eq([compareHex('#aabbcc', '#AABBCC'), compareHex('#aabbcc', '#112233'), compareHex('#aabbcc', '')], ['match', 'differs', 'none'], 'compare is case-blind: match | differs | none');
  const sp = spiderPresetOf({ F07: { spiderPreset: { normal: '#112233', critical: 'bad', root: '#abcdef' } } });
  eq([sp.normal, sp.critical, sp.root], ['#112233', '', '#ABCDEF'], 'typed hex validated (bad ignored) and upper-cased');
  eq(Object.values(paletteLayers({})), PALETTE_KEYS.map(() => 'default'), 'no project colours: every element is on the default layer');
  eq(paletteLayers({ F07: { palette: { critical: '#000000' } } }).critical, 'project', 'a project colour wins its layer');
  ok(!canApplySpider(sp0) && spiderKnown(sp0) === 1, 'Apply is blocked until all eight Spider hex are captured');
  const full = Object.fromEntries(PALETTE_KEYS.map((k, i) => [k, '#0' + (i + 1) + '0A0B']));
  ok(canApplySpider(full), 'all eight captured: Apply allowed');
  eq(applySpider(null, sp0), null, 'applySpider returns null when a value is missing (nothing written)');
  const f = applySpider({ spiderPreset: full, keep: 1 }, full);
  eq([Object.keys(f.palette).length, f.keep, f.palette.normal], [8, 1, '#010A0B'], 'applySpider writes all eight colours and keeps the rest of the F07 record');
  ok(paperContrast('#FBF7EE') < LOW_CONTRAST && paperContrast('#14332C') > 10, 'contrast on the paper: paper on paper is low, the dark phase bar is high');
  ok(PALETTE_KEYS.filter(k => paperContrast(PALETTE_DEFAULT[k]) < LOW_CONTRAST).length >= 1, 'at least one default colour is flagged low (baseline sand), so the badge has a real case');
  const w = read('workspace/windows/F07Window.jsx');
  ok(/f07-spider-apply/.test(w) && /f07-cmp-/.test(w) && /f07-low-/.test(w), 'F07 window carries Spider hex, Compare badge, low badge and Apply');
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
  const w = read('workspace/windows/F72Window.jsx');
  ok(/f72-select/.test(w) && /f72-handle-/.test(w) && /f72-zone-undo/.test(w) && /f72-snap/.test(w) && /onZoneKey/.test(w), 'F72 2D tab carries the Select and edit tool, handles, snap, undo and keyboard');
  ok(/const editOk = !viewer && !!plan/.test(w) && /\{editOk && !draw && sz/.test(w), 'a viewer, or a project without a calculated plan, gets no handles and read-only X / Y / W / H');
}

console.log('G-06 phase comments');
{
  eq(phaseInfo({ all: ['drl', 'drc', 'pnd', 'trn'] }), { n: 4, ids: 'drl, drc, pnd, trn' }, 'a phase names its activities');
  eq(phaseInfo({ all: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }), { n: 7, ids: 'a, b, c, d, e, f, ...' }, 'a long phase lists the first six and says there are more');
  eq(phaseInfo(undefined), null, 'no phase, no line');
  eq(targetOf('phase', 'DRN'), 'phase:DRN', 'the thread of a phase is the target phase:<WBS code>');
  ok(oldServerRefusal('phase', 400, 'The target is schedule, activity:<id> or thread:<id>.'), 'an older server refusal of a phase target is recognised');
  ok(!oldServerRefusal('phase', 400, 'The target is schedule, activity:<id>, phase:<code> or thread:<id>.') && !oldServerRefusal('activity', 400, 'The target is schedule, activity:<id> or thread:<id>.') && !oldServerRefusal('phase', 500, 'The target is x'), 'a current server, another target kind or another status is a plain error');
  const w = read('workspace/windows/F74Team.jsx');
  ok(/disabled=\{k === 'phase' && !phases\.length\}/.test(w) && /f74-com-foot/.test(w) && /oldServerRefusal/.test(w), 'Team: phase option off without a WBS, footer, older-server sentence');
}

console.log(n + ' checks');
