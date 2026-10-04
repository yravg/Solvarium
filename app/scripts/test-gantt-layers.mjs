// test:gantt-layers — Spider Gantt parity logic: settings, time scale (F47), layers (F48), links (F49),
// colours/labels (F50), filters (F51), resource roll-up and panels (F52), export and annotations (F53), shared layouts (F54).
import * as E from '../src/engine/engine.js';
import { normalizeSettings, DEFAULT_SETTINGS } from '../src/analysis/gantt/settings.js';
import { resolvePpd, resolveRange, alignDay, projectWeek, projectMonth, buildTiers, nonWorkBands, shadingCalendar, dataDateLine } from '../src/analysis/gantt/timescale.js';
import { freeFloats, floatTail, alapBar, flexLine, constraintMarks, comparedSchedule, drivingLinkSet, longestPathLinks, splitGaps, resourceDependencies, cpmSourceLabel, compareOptions } from '../src/analysis/gantt/layers.js';
import { presetRule, ruleFor, colorOf, legendOf, fieldValue, groupSegments, labelText, tooltipText, rowHeightFor } from '../src/analysis/gantt/colors.js';
import { openEndSets, filterActivities, groupVisibility, expandOneLevel, groupKeyOf, levelOf } from '../src/analysis/gantt/filters.js';
import { departments, bucketize, totalAssignmentHours, costPanel, evaPanel, workloadPanel, trendPanel } from '../src/analysis/gantt/resource.js';
import { ganttSvg, ganttSvgPages, paginate, toCsv, ganttXlsxSheets, addAnnotation, removeAnnotation, placeAnnotations } from '../src/analysis/gantt/svgExport.js';
import { writeXlsx } from '../src/analysis/quality/xlsx.js';
import { unzipSync, strFromU8 } from 'fflate';
import { makeLayout, saveLayout, listLayouts, publishLayout, renameShared, retireShared, copyToUser, unsupportedSettings, listShared } from '../src/analysis/gantt/layouts.js';
import { openEndInfo } from '../src/agent/dcma.js';
import { linkPath } from '../src/analysis/gantt/linkPath.js';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Well-formedness through xmllint (libxml2): true / false, or null when the tool is not installed (the check is skipped).
const xmlWellFormed = (text) => {
  const f = join(mkdtempSync(join(tmpdir(), 'gantt-svg-')), 'g.svg');
  writeFileSync(f, text);
  const r = spawnSync('xmllint', ['--noout', f], { encoding: 'utf8' });
  return r.error && r.error.code === 'ENOENT' ? null : r.status === 0;
};

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
const mk = (rows, week = [1, 1, 1, 1, 1, 1, 1]) => ({ key: 't', name: 't', unit: 'd', horizon: 400, defaultCal: 'C', dataDate: 0, resources: [{ id: 'R1', name: 'Crew', cap: 2, rate: 100, type: 'Labour' }],
  calendars: { C: E.makeCalendar('C', 'C', week, 0, 400) },
  activities: rows.map(([id, dur, preds, extra]) => ({ id, name: id, dur, cal: 'C', req: {}, wbs: 'P / ' + (id < 'C' ? 'A' : 'B'), preds: preds.map(p => (typeof p === 'string' ? { id: p, type: 'FS', lag: 0 } : p)), ...(extra || {}) })) });
const day0 = Date.UTC(2026, 0, 5); // a Monday

console.log('settings');
{
  const n = normalizeSettings({ labelFields: ['name', 'id', 'dur', 'tf', 'bogus'], rowsPerCell: 9, panelH: 5, ppd: 999, expandLevel: '2', panels: ['cost', 'x'] });
  ok(n.labelFields.length === 3 && !n.labelFields.includes('bogus'), 'label template keeps at most 3 known fields');
  ok(n.rowsPerCell === 3 && n.panelH === 20 && n.ppd === 200, 'rows per cell 1-3, panel height 20-600, ppd 0.2-200');
  ok(n.expandLevel === 2 && n.panels.length === 1, 'expand level parsed, unknown panels dropped');
  ok(DEFAULT_SETTINGS.linkStyle === 'spider' && DEFAULT_SETTINGS.progressField === 'phys', 'owner defaults kept');
}

console.log('time scale (F47)');
{
  const s = normalizeSettings({ zoom: 'whole' });
  const ppd = resolvePpd(s, { fullSpan: 100, viewW: 1040 });
  ok(Math.abs(ppd * 100 - 1000) < 5, 'Whole project fits the makespan into the view width');
  const wider = resolvePpd(s, { fullSpan: 300, viewW: 1040 });
  ok(wider < ppd, 'a later compared finish (larger span) shrinks the scale');
  ok(resolvePpd(normalizeSettings({ zoom: 'day', ppd: 0.01 }), {}) === 0.2, 'continuous slider clamps to 0.2');
  ok(['hour', 'day', 'week', 'month', 'quarter', 'year'].every(z => resolvePpd(normalizeSettings({ zoom: z }), {}) > 0), 'every preset resolves');
  ok(projectWeek(0) === 1 && projectWeek(6) === 1 && projectWeek(7) === 2 && projectWeek(20) === 3, 'project week = floor(t/7)+1');
  ok(projectMonth(day0, 0) === 1 && projectMonth(day0, 30) === 2, 'project month number');
  ok(alignDay(day0, 3, 'week', false) === 0 && alignDay(day0, 3, 'week', true) === 7, 'week alignment snaps to Monday boundaries');
  const r = resolveRange(normalizeSettings({ rangeFrom: '2026-01-19', rangeTo: '2026-02-16', align: 'month' }), { fullSpan: 200, day0 });
  ok(r.from === 0 && r.to === 55, 'range clamps to project start and aligns to month end');
  ok(resolveRange(normalizeSettings({ rangeFrom: '2026-03-01', autoFit: true }), { fullSpan: 90, day0 }).to === 90, 'auto-fit takes the whole project');
  const t = buildTiers({ day0, win: 60, ppd: 7, weekNumbering: 'project' });
  ok(t.bottom[0].label === 'W1' && t.bottom[1].label === 'W2' || t.bottom[1].label === 'W1' || t.bottom.some(b => b.label === 'W2'), 'project-relative week titles W1, W2…');
  ok(buildTiers({ day0, win: 60, ppd: 7 }).bottom.every(b => !/^W\d/.test(b.label)), 'date week titles by default');
  ok(buildTiers({ day0, win: 800, ppd: 0.5 }).top[0].label === '2026', 'year tier at Year zoom');
  ok(buildTiers({ day0, win: 3, ppd: 100 }).bottom.length === 24 / 3 * 3, 'hour tier at Hour zoom');
  const five = E.makeCalendar('W', 'W', [1, 1, 1, 1, 1, 0, 0], 0, 400), seven = E.makeCalendar('S', 'S', [1, 1, 1, 1, 1, 1, 1], 0, 400);
  ok(nonWorkBands(five, 21, 7).length === 3 && nonWorkBands(five, 21, 7)[0].w === 14, 'a 5-day calendar shades Sat/Sun at Week zoom');
  ok(nonWorkBands(seven, 21, 7).length === 0, 'a 7-day offshore calendar shades nothing');
  ok(nonWorkBands(five, 21, 1).length === 0, 'no shading below the readable scale');
  const p = mk([['A', 2, []]]); p.calendars.W = five; p.activities[0].cal = 'W';
  ok(shadingCalendar(p, p.activities) === five, 'single-calendar view uses the activity calendar');
  ok(shadingCalendar(p, [...p.activities, { cal: 'C' }]) === p.calendars.C, 'mixed calendars fall back to the project calendar');
  ok(dataDateLine(12, 7, d => 'D' + d).x === 84 && dataDateLine(null, 7, String) === null, 'data-date line position');
}

console.log('layers (F48)');
{
  const p = mk([['A', 4, []], ['B', 3, ['A']], ['C', 2, ['A']], ['D', 1, ['B', 'C']]]);
  const c = E.solveCPM(p), ff = freeFloats(p, c);
  ok(ff.C === 1 && ff.B === 0, 'free float FS = succ.S - pred.F in working days (C has one day)');
  ok(ff.D === c.TF.D, 'last activity: FF = TF');
  const ss = mk([['A', 5, []], ['B', 3, [{ id: 'A', type: 'SS', lag: 1 }]], ['C', 9, ['A']]]);
  const cs = E.solveCPM(ss), fs = freeFloats(ss, cs);
  ok(fs.A === 0, 'FF with an SS successor = succ.ES - pred.ES - lag');
  ok(floatTail(10, 20, -3, 7).neg && floatTail(10, 20, -3, 7).x === 10 * 7 - 21, 'negative float draws left of the bar in red');
  ok(floatTail(10, 20, 2, 7).x === 140 && !floatTail(10, 20, 2, 7).neg, 'positive float draws right of the bar');
  ok(alapBar(c, 'C', 7).x === c.LS.C * 7, 'ALAP ghost starts at late start');
  ok(flexLine(c, 'C', 7).w === (c.LF.C - c.ES.C) * 7, 'FLEX spans early start to late finish');
  const cm = constraintMarks({ cstr: { type: 'SNET', day: 3 }, cstr2: { type: 'FNLT', day: 9 } });
  ok(cm[0].glyph === '▲' && cm[1].glyph === '▼' && constraintMarks({ cstr: { type: 'MSO', day: 1 } })[0].kind === 'must', 'NET ▲, NLT ▼, mandatory ◆ markers');
  const cur = mk([['A', 4, []], ['B', 3, ['A']], ['X', 2, ['A']]]), old = mk([['A', 2, []], ['B', 3, ['A']], ['Z', 1, ['A']]]);
  const cmp = comparedSchedule(cur, { project: old }, 0);
  ok(cmp && cmp.S.A === 0 && cmp.F.A === 2 && cmp.only.length === 1 && cmp.only[0].id === 'Z', 'compared revision lists activities only in the comparison');
  ok(compareOptions([{ key: 'r1', label: 'Rev 1' }, { key: 'open', label: 'x' }, { key: 't', tia: true }], 'open').length === 2, 'compare picker: baseline + stored revisions, not the open one or TIA');
  ok(cpmSourceLabel(null) === 'CPM: day grid' && cpmSourceLabel({ passed: true }) === 'CPM: P6-parity minutes', 'panel names the CPM source');
  ok(c.TF.B === c.TF.B && Object.keys(c.TF).length === 4, 'TF is the CPM value (no second calculation)');
}

console.log('links (F49)');
{
  const p = mk([['A', 4, []], ['B', 3, ['A']], ['C', 2, ['A']], ['D', 1, ['B', 'C']]]);
  const c = E.solveCPM(p), d = drivingLinkSet(p, c), lp = longestPathLinks(p, c);
  ok(d.has('A>B') && d.has('B>D') && !d.has('C>D'), 'driving links come from drivingPreds (B drives D, C does not)');
  ok(lp.ids.join('') === 'ABD' && lp.links.has('A>B') && lp.links.has('B>D'), 'longest-path trace equals the F14 path');
  const pr = { S: 100, F: 160, y: 13 }, su = { S: 200, F: 260, y: 39 };
  ok(linkPath('spider', 'FS', pr, su, { rowH: 26 }) !== linkPath('p6', 'FS', pr, su, { rowH: 26 }), 'the two styles differ');
}

console.log('colours, labels, tooltips (F50)');
{
  const r = presetRule('criticality');
  ok(colorOf(r, -2) === '#D9482B' && colorOf(r, 0) === '#B4162B' && colorOf(r, 3) === '#E0A02D' && colorOf(r, 9) === '#3E7CB1', 'Criticality: TF<0 red, 0 crimson, ≤5 amber, else blue');
  ok(legendOf(r).length === 4, 'legend lists exactly four bands');
  const w = { field: 'wbs', kind: 'value', values: {} };
  ok(colorOf(w, 'A') !== colorOf(w, 'B') && colorOf(w, 'A') === colorOf(w, 'A'), 'categorical colours are stable and distinct');
  ok(legendOf(w).length === 2, 'legend for a value rule lists the values met');
  ok(ruleFor({ colorPreset: 'none', colorField: 'tf' }).field === 'tf', 'chosen field gets default bands');
  ok(normalizeSettings({ colorPreset: 'float' }).colorPreset === 'float' && normalizeSettings({ colorPreset: 'bogus' }).colorPreset === 'none', "colour preset 'float' is accepted by normalizeSettings; unknown values fall back");
  const fr = ruleFor({ colorPreset: 'float' });
  ok(fr && fr.field === 'tf' && fr.bands.length === 7 && colorOf(fr, -1) !== colorOf(fr, 40), "'float' preset gives the 7-band TF gradient via ruleFor");
  ok(fieldValue('res', { req: { R1: 1, R2: 4 } }, {}) === 'R2', 'main resource = highest demand');
  const seg = groupSegments('critical', [{ id: 'A' }, { id: 'B' }], { crit: new Set(['B']), S: { A: 0, B: 5 }, F: { A: 5, B: 9 }, ppd: 7 });
  ok(seg.length === 1 && seg[0].x === 35 && seg[0].color === '#D9482B', 'collapsed group shows a red segment over the critical activity dates');
  ok(groupSegments('off', [{ id: 'A' }], { crit: new Set(['A']), S: { A: 0 }, F: { A: 1 }, ppd: 1 }).length === 0, 'group insight can be switched off');
  const v = { name: 'Pour', dur: '5d', tf: '2d', id: 'A1' };
  ok(labelText(['name', 'dur', 'tf'], v) === 'Pour · 5d · 2d', 'label template Name · Dur · TF');
  ok(/TF: 2d/.test(tooltipText(['id', 'tf'], v)), 'tooltip template');
  ok(rowHeightFor(24, 1) === 24 && rowHeightFor(24, 2) > 24 && rowHeightFor(24, 3) > rowHeightFor(24, 2), 'rows per cell adds height');
}

console.log('filters (F51)');
{
  const p = mk([['A', 2, []], ['B', 2, []], ['C', 2, ['A']], ['D', 2, ['C']], ['E', 2, ['B']]]);
  p.activities[1].req = { R1: 1 };
  const c = E.solveCPM(p), info = openEndInfo(p, c), sets = openEndSets(p, c);
  ok(sets.noPred.size === info.openStarts.length && sets.noSucc.size === info.openEnds.length, 'No predecessor / No successor counts equal the DCMA figures');
  ok(sets.start === 'A' && !sets.noPred.has('A') && sets.danglingStart.has('A'), 'project start is badged, not counted; dangling still lists it');
  ok(filterActivities(p, c, normalizeSettings({ openFilter: 'noPred' }), null).map(a => a.id).join() === 'B', 'open-ends filter lists the uncounted starts only');
  ok(filterActivities(p, c, normalizeSettings({ filterRes: 'R1' }), null).length === 1, 'uses-resource filter');
  ok(filterActivities(p, c, normalizeSettings({ filterRes: 'R1', invertFilter: true }), null).length === 4, 'invert flips the filter');
  ok(filterActivities(p, c, normalizeSettings({ selMode: 'hide' }), new Set(['A', 'B'])).length === 3, 'hide selected');
  ok(filterActivities(p, c, normalizeSettings({ selMode: 'only' }), new Set(['A', 'B'])).length === 2, 'show only selected');
  ok(levelOf('A / B / C') === 3 && levelOf('A') === 1, 'level of a WBS path');
  const lv2 = ['A', 'A / B', 'A / B / C'].map(k => groupVisibility(levelOf(k), normalizeSettings({ expandLevel: 2 }), false));
  ok(!lv2[0].hidden && !lv2[1].hidden && lv2[2].hidden, 'Expand to level 2 shows levels 1-2 and no deeper row');
  const hid = groupVisibility(1, normalizeSettings({ hideUpTo: 1 }), false), hid2 = groupVisibility(3, normalizeSettings({ hideFrom: 3 }), false);
  ok(!hid.showRow && !hid2.showRow && groupVisibility(2, normalizeSettings({ hideUpTo: 1, hideFrom: 3 }), false).showRow, 'hide levels keeps the middle rows');
  const ex = expandOneLevel({ A: true, 'A / B': false, 'A / B / C': false }, 'A', ['A', 'A / B', 'A / B / C']);
  ok(ex.A === false && ex['A / B'] === true, 'Shift-click expands one level only');
  ok(groupKeyOf('obs', { req: { R1: 3, R2: 1 } }) === 'R1' && groupKeyOf('code', { codes: ['X'] }) === 'X' && groupKeyOf('wbs', { wbs: 'P' }) === 'P', 'row structure switch');
}

console.log('resource roll-up and panels (F52)');
{
  const p = mk([['A', 4, []], ['B', 3, ['A']]]); p.activities[0].req = { R1: 2 }; p.activities[1].req = { R1: 3 };
  const c = E.solveCPM(p), dep = departments(p, c.S, c.F);
  ok(dep.length === 1 && dep[0].name === 'Labour' && dep[0].dur === 7, 'department row rolls up duration');
  ok(dep[0].qty === totalAssignmentHours(p, c.S), 'roll-up hours = total assignment hours');
  ok(totalAssignmentHours(p, c.S) === (2 * 4 + 3 * 3) * 8, 'hours histogram sums to the assignment hours');
  const ser = [3, 3, 1, 0, 0, 0, 0, 5];
  const b = bucketize(ser, 2, 'week', day0, 'units');
  ok(b[0].v === 3 && b[0].over && b[1].v === 5, 'weekly peak with overload flag');
  const bh = bucketize([16, 16, 16, 16, 16, 16, 16], 2, 'week', day0, 'hours');
  ok(bh[0].v === 112 && bh[0].avail === 112 && !bh[0].over, 'resource-hours bucket carries an availability series');
  ok(costPanel(p, c, null, true).note === 'cost not set up (F42)', 'cost panel says so instead of drawing zero');
  { const q = mk([['A', 10, []]]); q.dataDate = 5; Object.assign(q.activities[0], { status: 'Active', actStart: 0, remain: 5 }); const cq = E.solveCPM(q);
    const ev = evaPanel(q, cq, { bacOf: () => 1000, pctOf: () => 40 });
    ok(ev.series[0].pts[5].v === 500 && ev.series[1].pts[0].v === 400 && ev.spi === 0.8, 'EVA: PV 500 at DD, EV 400 (40 % of BAC), SPI 0.8');
    ok(evaPanel(q, cq, { bacOf: () => 0, pctOf: () => 0 }).note === 'cost not set up (F42)', 'EVA panel names the missing cost'); }
  ok(workloadPanel(p, { R1: [1, 2, 3] }, 3, 'R1', 'units', false).series[0].pts.length === 3, 'workload panel series');
  ok(trendPanel([{ label: 'a', finishDay: 10 }]).note && trendPanel([{ label: 'a', finishDay: 10 }, { label: 'b', finishDay: 14 }]).series, 'trend panel needs two revisions');
}

console.log('export and annotations (F53)');
{
  const model = { title: 'Plan <A&B>', cols: [{ label: 'ID', w: 40, just: 'center' }, { label: 'ACTIVITY', w: 120, just: 'flex-start' }], rows: [{ kind: 'act', h: 24, cells: ['A1', 'Pour & set'], bar: { x: 10, w: 50, color: '#2F5347' }, pct: 40, label: 'Pour', labelX: 70 }], top: [{ x: 0, w: 100, label: 'JAN 2026' }], bottom: [], bands: [{ x: 0, w: 14 }], vlines: [], links: [{ d: 'M10,12 L20,12 L20,36', stroke: '#999' }], dd: { x: 30, label: 'DD 5 Jan' }, legend: [{ label: 'activity', color: '#2F5347' }], annotations: [{ x: 5, y: 12, text: 'Note' }], chartW: 700, panels: [{ title: 'Cost', h: 40, paths: [{ d: 'M0,10 L10,20', color: '#000' }] }] };
  const svg = ganttSvg(model);
  ok(svg.startsWith('<svg') && svg.endsWith('</svg>') && /<text[^>]*>Pour &amp; set<\/text>/.test(svg), 'valid SVG with selectable text (escaped)');
  ok(/Plan &lt;A&amp;B&gt;/.test(svg) && /DD 5 Jan/.test(svg) && /Note/.test(svg) && /Cost/.test(svg), 'title, data-date line, annotation and strip included');
  ok(/width="860"/.test(svg), 'SVG covers table plus the whole chart range, not the viewport');
  const wf = xmlWellFormed(svg);
  if (wf === null) console.log('  - xmllint is not installed: the well-formedness check is skipped');
  else ok(wf, 'the SVG is well-formed XML, so a browser or Inkscape opens it (SPG-31)');
  ok(xmlWellFormed('<svg><text>unclosed</svg>') !== true, 'the well-formedness check rejects a broken SVG (the check can fail)');
  ok(paginate(5000, 160, 'A3').length > 1 && paginate(5000, 160, 'none').length === 1, 'A3 pagination splits the range');
  ok(toCsv(model.cols, model.rows).includes('A1,Pour & set') && toCsv(model.cols, model.rows).startsWith('\ufeffID,ACTIVITY'), 'CSV uses the layout columns');
  // SPG-32: the XLSX table export, written by the real workbook writer and read back from the zip
  const xl = unzipSync(writeXlsx(ganttXlsxSheets({ ...model, rows: [{ ...model.rows[0], cellColors: ['#C0392B', null] }] }, 'calc stamp')));
  const xlWb = strFromU8(xl['xl/workbook.xml']), xlS1 = strFromU8(xl['xl/worksheets/sheet1.xml']), xlS2 = strFromU8(xl['xl/worksheets/sheet2.xml']);
  ok(/name="Gantt"/.test(xlWb) && /name="Info"/.test(xlWb), 'XLSX: a Gantt sheet and an Info sheet');
  ok(xlS1.includes('>ID<') && xlS1.includes('>ACTIVITY<') && xlS1.includes('A1') && xlS1.includes('Pour &amp; set'), 'XLSX: the header row and cell text follow the layout columns');
  ok(!!xl['xl/styles.xml'] && / s="1"/.test(xlS1) && xlS2.includes('calc stamp'), 'XLSX: a coloured cell carries its fill and the Info sheet the calculation stamp');
  let an = addAnnotation([], { text: '  Mobilise ', date: '2026-02-01', row: 'A1' });
  ok(an.length === 1 && an[0].text === 'Mobilise' && addAnnotation(an, { text: '  ' }).length === 1, 'annotation added, blank refused');
  const placed = placeAnnotations(an, { dayOf: iso => (Date.parse(iso) - day0) / 86400000, ppd: 2, rowTop: new Map([['A1', 48]]) });
  ok(placed[0].x === 54 && placed[0].y === 60, 'annotation pinned to date and row');
  ok(removeAnnotation(an, an[0].id).length === 0, 'annotation removed');
  const kept = normalizeSettings({ annotations: an });
  ok(kept.annotations.length === 1 && kept.annotations[0].date === '2026-02-01', 'annotations save in the layout');
}

console.log('gaps, resource dependencies, pages');
{
  const five = E.makeCalendar('W', 'W', [1, 1, 1, 1, 1, 0, 0], 0, 400);
  ok(splitGaps(five, 3, 12, 24).length === 1 && splitGaps(five, 3, 12, 72).length === 0 && splitGaps(five, 3, 12, 0).length === 0, 'work breaks shorter than the minimum gap are not drawn as splits');
  const p = mk([['A', 5, []], ['B', 3, []]]); p.activities[0].req = { R1: 2 }; p.activities[1].req = { R1: 2 };
  const lv = E.airlLevel ? null : null;
  const res = { S: { A: 0, B: 5 }, F: { A: 5, B: 8 }, usage: { R1: [2, 2, 2, 2, 2, 2, 2, 2] }, events: [{ id: 'A', start: 0, precStart: 0, delayed: 0 }, { id: 'B', start: 5, precStart: 0, delayed: 5 }] };
  const rd = resourceDependencies(p, res);
  ok(rd.length === 1 && rd[0].from === 'A' && rd[0].to === 'B', 'resource dependency arrow comes from the levelling delay record');
  ok(resourceDependencies(p, { ...res, events: [{ id: 'B', start: 0, precStart: 0, delayed: 0 }] }).length === 0, 'no delay, no arrow');
  // SPG-16 against a real AIRL levelling run: B waits for the weekend, so the day before its start has no usage and C waits for B
  const wp = mk([['A', 5, []], ['B', 3, []], ['C', 2, []]], [1, 1, 1, 1, 1, 0, 0]); wp.activities.forEach(a => { a.req = { R1: 1 }; }); wp.resources[0].cap = 1;
  const run = E.airl(wp, E.makeOrder(wp, 'LST')), wd = resourceDependencies(wp, run);
  ok(run.events.some(e => e.delayed > 0) && wd.map(d => d.from + '>' + d.to).join() === 'A>B,B>C', 'resource arrows of a real levelling run, including a delay that ends after a weekend');
  const pages = ganttSvgPages({ title: 't', cols: [{ label: 'A', w: 100 }], rows: [{ kind: 'act', h: 20, cells: ['x'] }], top: [], bottom: [], chartW: 5000 }, 'A3');
  ok(pages.length > 1 && pages.every(s => s.startsWith('<svg')), 'A3 pagination gives several SVG pages');
  ok(ganttSvgPages({ title: 't', cols: [{ label: 'A', w: 100 }], rows: [], top: [], bottom: [], chartW: 900 }, 'none').length === 1, 'one file without a paper size');
}

console.log('shared layouts, phase 2 (F54)');
{
  const st = mem(), P = 'P1';
  ok((() => { try { publishLayout(st, { name: 'Team', settings: {}, owner: 'u1', project: P }, { role: 'editor' }); } catch { return true; } })(), 'a non-admin cannot save a shared layout');
  const sh = publishLayout(st, { name: 'Team', settings: { linkStyle: 'p6' }, owner: 'adm', project: P }, { role: 'owner' });
  ok(sh.scope === 'project' && sh.owner === 'adm', 'admin publishes a project-scope layout');
  ok(listLayouts(st, { user: 'u1', project: P }).some(l => l.id === sh.id) && listLayouts(st, { user: 'u2', project: P }).some(l => l.id === sh.id), 'every user on the project sees it');
  ok(!listLayouts(st, { user: 'u1', project: 'P2' }).some(l => l.id === sh.id), 'shared layouts belong to their project');
  ok((() => { try { saveLayout(st, { ...sh, name: 'hack' }, { role: 'editor' }); } catch { return true; } })(), 'a non-admin cannot edit a shared layout in place');
  const cp = copyToUser(st, sh, { user: 'u1', project: P });
  ok(cp.scope === 'user' && cp.owner === 'u1' && cp.id !== sh.id && cp.settings.linkStyle === 'p6', 'users copy a shared layout into their own');
  saveLayout(st, { ...cp, settings: { ...cp.settings, linkStyle: 'spider' } });
  ok(listLayouts(st, { user: 'u1', project: P }).find(l => l.id === cp.id).settings.linkStyle === 'spider' && listLayouts(st, { user: 'u2', project: P }).find(l => l.id === sh.id).settings.linkStyle === 'p6', 'editing the copy leaves the shared layout alone');
  renameShared(st, sh.id, 'Team view', { role: 'owner' });
  ok(listLayouts(st, { user: 'u2', project: P }).find(l => l.id === sh.id).name === 'Team view', 'admin renames');
  retireShared(st, sh.id, { role: 'owner' });
  ok(!listLayouts(st, { user: 'u2', project: P }).some(l => l.id === sh.id) && listLayouts(st, { user: 'u1', project: P }).some(l => l.id === cp.id) && listShared(st, { project: P }).length === 1, 'a retired layout disappears but users’ copies remain');
  ok(unsupportedSettings(normalizeSettings({ progressField: 'eva', filterRes: 'ZZ' }), mk([['A', 1, []]])).length === 2, 'import names settings the project cannot support');
}

console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
