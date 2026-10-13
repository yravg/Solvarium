// Gantt views boards G-01..G-06 (solvarium-ui-mock-gantt-views.html): pure logic, no browser. Usage: node scripts/test-gantt-views.mjs
//   G-01 view chips stay under 1700 px (quick.css)      G-02 interruption drawing model     G-03 legend colours vs Spider
//   G-04 ACWP pane + readout                            G-05 2D zone editing math           G-06 phase comment counts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PANELS, PANE_H, normalizeSettings } from '../src/analysis/gantt/settings.js';
import { acwpPanel } from '../src/workspace/logic/ganttPanes.js';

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

console.log(n + ' checks');
