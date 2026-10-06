// Time-location chart (F72), rows TLC-008 / TLC-009 / TLC-010 of docs/prds/planlabai.prd.md: driving links between blocks, reference lines and
// windows, the chart as a picture for a download or a report. Pure logic, hand-computed expectations; the window is in test-pl2-tlchart-ui.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as E from '../src/engine/engine.js';
import { setupOf, lobModel, lobScene, lobSvg, lobPrintHtml } from '../src/workspace/logic/lob.js';
import { drivingPreds } from '../src/analysis/forensics/windows.js';
import { LOC_TEMPLATES, locationsBrief, parseLocations, locationsPatch, generateLocations, layoutsOf, snapshotLayout, applyLayout, removeLayout, renameLayout } from '../src/workspace/logic/lobAi.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

const H = 200, wk7 = [1, 1, 1, 1, 1, 1, 1];
const A = (id, dur, preds = []) => ({ id, name: 'Act ' + id, dur, preds, req: {}, cal: 'c' });
// A (10 d) and B (5 d) both precede C: only A drives it. D starts with C (SS). E has no location.
const project = { key: 'x', name: 'x', unit: 'd', horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', 'c', wk7, 0, H) }, resources: [], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '',
  activities: [A('A', 10), A('B', 5), A('C', 10, [{ id: 'A', type: 'FS', lag: 0 }, { id: 'B', type: 'FS', lag: 0 }]), A('D', 4, [{ id: 'C', type: 'SS', lag: 0 }]), A('E', 3, [{ id: 'D', type: 'FS', lag: 0 }])] };
const F72 = { fields: { xs: { values: { A: 0, B: 500, C: 100, D: 300 } }, xf: { values: { A: 100, B: 600, C: 200, D: 400 } } }, xMin: 0, xMax: 1000 };
const cpm = E.solveCPM(project);
const driving = (id) => drivingPreds({ project, cpm }, id);

// ---- TLC-008: the driving links between the blocks
{
  const ext = { F72: { ...F72, drivers: true } }, st = setupOf(ext);
  eq([st.drivers, setupOf({ F72 }).drivers, setupOf({ F72: { drivers: 'yes' } }).drivers], [true, false, false], 'TLC-008 the switch is saved on the chart and is off unless it is exactly true');
  const m = lobModel(project, cpm, st, ext, { driving });
  eq(m.links.map(l => [l.from, l.to, l.type, l.x1, l.t1, l.x2, l.t2]), [['A', 'C', 'FS', 100, 10, 100, 10], ['C', 'D', 'SS', 100, 10, 300, 10]],
    'TLC-008 one link per driving relationship: A finish to C start (B does not drive C), C start to D start; E has no location, so no link');
  eq(lobModel(project, cpm, setupOf({ F72 }), { F72 }, { driving }).links, [], 'TLC-008 no links while the switch is off');
  eq(lobModel(project, cpm, st, ext, {}).links, [], 'TLC-008 no links without the driving relationships of the plan');
  const sc = lobScene(m, { width: 900, height: 560 }), ln = sc.lines.filter(l => l.kind === 'link');
  eq(ln.map(l => l.id), ['link-A-C', 'link-C-D'], 'TLC-008 the scene carries one line per link');
  const seg = (id) => sc.lines.find(l => l.id === 'seg-' + id);
  eq([ln[0].x1, ln[0].y1, ln[0].x2, ln[0].y2], [seg('A').x2, seg('A').y2, seg('C').x1, seg('C').y1], 'TLC-008 the FS link runs from the end of the driver to the start of the driven block');
  eq([ln[1].x1, ln[1].y1, ln[1].x2, ln[1].y2], [seg('C').x1, seg('C').y1, seg('D').x1, seg('D').y1], 'TLC-008 the SS link runs from start to start');
  ok(/data-id="link-A-C"/.test(lobSvg(sc)), 'TLC-008 the links are in the exported picture');
  // a longer B takes over as the driver of C
  const p2 = { ...project, activities: project.activities.map(a => (a.id === 'B' ? { ...a, dur: 20 } : a)) }, c2 = E.solveCPM(p2);
  eq(lobModel(p2, c2, st, ext, { driving: (id) => drivingPreds({ project: p2, cpm: c2 }, id) }).links.map(l => l.from + '>' + l.to), ['B>C', 'C>D'], 'TLC-008 after an edit the links follow the new driver (B, 20 d)');
}

// ---- TLC-009: reference lines and windows
{
  const ext = { F72: { ...F72, refs: [{ from: 8, to: 14, x1: 50, x2: 250, caption: 'Scaffold occupation' }, { from: 12, to: 12, caption: 'Possession' }, { from: 'x', to: 3 }, { from: 9, to: 4, x1: 700, x2: 600 }] } };
  const st = setupOf(ext);
  eq(st.refs, [{ from: 8, to: 14, x1: 50, x2: 250, caption: 'Scaffold occupation' }, { from: 12, to: 12, x1: null, x2: null, caption: 'Possession' }, { from: 4, to: 9, x1: 600, x2: 700, caption: '' }],
    'TLC-009 the stored list is forced into shape: a row without a day is dropped, swapped bounds are put in order, no X bounds means the whole axis');
  eq(setupOf({ F72 }).refs, [], 'TLC-009 no reference by default');
  const m = lobModel(project, cpm, st, ext, {}), sc = lobScene(m, { width: 900, height: 560 });
  eq(sc.rects.map(r => r.id), ['ref-0', 'ref-2'], 'TLC-009 a reference with two different days is a window (a rectangle)');
  const r0 = sc.rects[0];
  eq([r0.x, r0.y, r0.w, r0.h].map(v => Math.round(v * 100) / 100), [sc.X(50), sc.Y(8), sc.X(250) - sc.X(50), sc.Y(14) - sc.Y(8)].map(v => Math.round(v * 100) / 100), 'TLC-009 the window spans its days and its locations');
  const l1 = sc.lines.find(l => l.id === 'ref-1');
  eq([l1.kind, l1.x1, l1.x2, l1.y1, l1.y2], ['ref', sc.plot.x, sc.plot.x + sc.plot.w, sc.Y(12), sc.Y(12)], 'TLC-009 a reference on one day is a line across the whole axis');
  ok(sc.texts.some(t => t.s === 'Scaffold occupation') && sc.texts.some(t => t.s === 'Possession'), 'TLC-009 each reference shows its caption');
  const svg = lobSvg(sc);
  ok(/<rect data-id="ref-0"/.test(svg) && /data-id="ref-1"/.test(svg) && svg.includes('Scaffold occupation'), 'TLC-009 windows, lines and captions are in the exported picture');
  ok(svg.indexOf('data-id="ref-0"') < svg.indexOf('data-id="seg-A"'), 'TLC-009 a window is drawn under the blocks');
  // outside the time range nothing is drawn
  const st2 = setupOf({ F72: { ...F72, y: { mode: 'range', from: 0, to: 5 }, refs: [{ from: 8, to: 14 }] } });
  eq(lobScene(lobModel(project, cpm, st2, ext, {}), {}).rects, [], 'TLC-009 a window outside the time range of the chart is not drawn');
}

// ---- TLC-010: the picture for a download (the click is in test-pl2-tlchart-ui.mjs)
{
  const ext = { F72: { ...F72, drivers: true, refs: [{ from: 8, to: 14, caption: 'Scaffold' }] } };
  const sc = lobScene(lobModel(project, cpm, setupOf(ext), ext, { driving }), { width: 900, height: 560, title: 'x <1> · Time-location' });
  const html = lobPrintHtml(sc, 'x <1> · Time-location');
  ok(/^<!doctype html>/i.test(html) && html.includes(lobSvg(sc)) && /@page\s*\{[^}]*landscape/.test(html) && html.includes('<title>x &lt;1&gt; · Time-location</title>'), 'TLC-010 the print page (PDF route) carries the picture on screen, landscape, with the escaped title');
  ok(/data-id="link-A-C"/.test(html) && /data-id="ref-0"/.test(html), 'TLC-010 links and references are in the PDF page too');
  const win = fs.readFileSync(new URL('../src/workspace/windows/F72Window.jsx', import.meta.url), 'utf8');
  ok(/data-testid="f72-export-png"/.test(win) && /data-testid="f72-export-pdf"/.test(win) && /printHtml\(/.test(win), 'TLC-010 the window offers PNG and PDF beside SVG');
}

// ---- Generate by AI: one-shot templates, the model proposes, the parser keeps only known ids and valid numbers
{
  const names = { xs: 'X start', xf: 'X finish', team: 'Team' };
  ok(LOC_TEMPLATES.length >= 4 && LOC_TEMPLATES.every(x => x.id && x.name && typeof x.prompt === 'string') && LOC_TEMPLATES.some(x => x.id === 'custom' && x.prompt === ''), 'AI several one-shot templates, the custom one carries the planner words only');
  const brief = locationsBrief(project, F72.fields, 'floors', 'levels in metres');
  ok(/JSON only/.test(brief) && brief.includes(LOC_TEMPLATES.find(x => x.id === 'floors').prompt) && /Planner: levels in metres/.test(brief) && /^A \| Act A \|  \| 0 \| 100 \| $/m.test(brief) && /^E \| Act E \|  \|  \|  \| $/m.test(brief), 'AI the brief carries the template, the planner words, every activity with its current xs / xf / team');
  const answer = 'Here you go: {"axis":{"min":0,"max":"50","unit":"m"},"points":[{"x":10,"caption":"Pool"},{"x":"abc"}],"activities":[{"id":"A","xs":0,"xf":10,"team":"Crew 1"},{"id":"E","xs":"40","xf":60},{"id":"ZZ","xs":0,"xf":1},{"id":"B","xs":null,"xf":3}]}';
  const p = parseLocations(answer, project);
  eq(p.rows, [{ id: 'A', xs: 0, xf: 10, team: 'Crew 1' }, { id: 'E', xs: 40, xf: 60, team: '' }], 'AI unknown ids and rows without both numbers are dropped, numeric strings are read');
  eq([p.points, p.axis], [[{ x: 10, caption: 'Pool' }], { min: 0, max: 60, unit: 'm' }], 'AI points without a number are dropped; the axis grows to hold every location');
  eq(parseLocations('no json here', project), { error: 'unreadable' }, 'AI prose is unreadable');
  eq(parseLocations('{"activities":[{"id":"ZZ","xs":0,"xf":1}]}', project), { error: 'empty' }, 'AI an answer with no known activity is empty');
  const patch = locationsPatch(F72, p, names);
  eq([patch.fields.xs.values, patch.fields.xf.values, patch.fields.team.values, patch.fields.team.text, patch.xMin, patch.xMax, patch.points], [{ A: 0, B: 500, C: 100, D: 300, E: 40 }, { A: 10, B: 600, C: 200, D: 400, E: 60 }, { A: 'Crew 1' }, true, 0, 60, [{ x: 10, caption: 'Pool' }]], 'AI the patch merges over the existing values and names the fields');
  const r = await generateLocations(project, F72, 'linear', '', async (sys) => ({ text: /linear/.test(sys) ? answer : '' }), names);
  eq([r.n, r.points, r.patch.xMax], [2, 1, 60], 'AI one call end to end');
  eq(await generateLocations(project, F72, 'linear', '', async () => { throw new Error('HTTP 500'); }, names), { error: 'HTTP 500' }, 'AI a failed call is a message, never a throw');
  const win = fs.readFileSync(new URL('../src/workspace/windows/F72Window.jsx', import.meta.url), 'utf8');
  ok(/data-testid="f72-ai"/.test(win) && /data-testid="f72-ai-go"/.test(win) && /modelChatOf/.test(win) && /LOC_TEMPLATES\.map/.test(win), 'AI the Locations tab offers Generate by AI behind the connected model gate, one pill per template');
}

// ---- saved layouts: the AI run is kept on its own, the manual state too; pick one back, nothing existing is replaced
{
  const p = parseLocations('{"activities":[{"id":"A","xs":0,"xf":10}],"points":[{"x":5,"caption":"P"}]}', project), patch = locationsPatch(F72, p, { xs: 'xs', xf: 'xf', team: 'team' });
  const s1 = snapshotLayout(F72, 'AI one', 'ai', patch), l1 = s1.layouts[0];
  eq([s1.layouts.length, s1.layoutId === l1.id, l1.source, l1.name, l1.setup.xMax, l1.setup.points, l1.setup.fields.xs.values.A, l1.setup.layouts], [1, true, 'ai', 'AI one', 10, [{ x: 5, caption: 'P' }], 0, undefined], 'LAYOUT the AI run is saved with the patch applied, never the list itself');
  const after = { ...F72, ...patch, ...s1 };
  const s2 = snapshotLayout(after, '  Manual two  ', 'odd');
  eq([s2.layouts.map(l => l.name), s2.layouts[1].id === l1.id, s2.layouts[0].source], [['Manual two', 'AI one'], true, 'manual'], 'LAYOUT a manual save goes on top, the earlier one stays');
  const two = { ...after, ...s2, xMax: 999, layoutId: null };
  const ap = applyLayout(two, l1.id);
  eq([ap.layoutId, ap.xMax, ap.fields.xs.values.A, ap.layouts, applyLayout(two, 'nope')], [l1.id, 10, 0, undefined, null], 'LAYOUT applying one restores its setup and names it; an unknown id is null');
  eq(renameLayout(two, l1.id, ' AI renamed ').layouts.map(l => l.name), ['Manual two', 'AI renamed'], 'LAYOUT rename');
  eq(renameLayout(two, l1.id, '  ').layouts.map(l => l.name), ['Manual two', 'AI one'], 'LAYOUT an empty name keeps the old one');
  eq(removeLayout({ ...two, layoutId: l1.id }, l1.id), { layouts: [s2.layouts[0]], layoutId: null }, 'LAYOUT deleting the one on screen leaves the chart as is, unnamed');
  eq(layoutsOf({ layouts: [{ id: 'x' }, null, { id: 'y', setup: {} }, { name: 'By resource', setup: { series: 'res' } }] }).map(l => l.id), ['y', 'By resource'], 'LAYOUT entries without a setup are ignored; the older name-only entries of the side panel read with the name as id');
  eq(applyLayout({ layouts: [{ name: 'By resource', setup: { series: 'res' } }] }, 'By resource').series, 'res', 'LAYOUT an older entry applies');
  const win = fs.readFileSync(new URL('../src/workspace/windows/F72Window.jsx', import.meta.url), 'utf8');
  ok(/data-testid="f72-layout"/.test(win) && /data-testid="f72-layout-save"/.test(win) && /layoutId: null, \.\.\.patch/.test(win) && /snapshotLayout\(latest\(\), t\('ws\.f72\.layout_ai_name'/.test(win), 'LAYOUT the top bar picks and saves layouts; every other edit marks the layout modified; the AI run saves one');
}

console.log('pl2-overlay (time-location chart): ' + n + ' checks passed');
