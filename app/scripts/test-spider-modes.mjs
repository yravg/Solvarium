// test:spider-modes — Spider Modes (layouts.Source) import (PRD DSH-M01..M03): Gantt layouts + pane widget descriptions, unknown bits reported.
// (a) a hand-written synthetic layouts table (no client data); (b) the large Spider sample project (client file, outside the repo):
// AIRL_SPIDER_MODES_FILE (absolute path, .json export or .sprj) or key 'spider-modes-sample' in scripts/fixtures.local.json under AIRL_P6_DIR; SKIPs without it.
// Modes are asserted by Mode number only, never by client names.
import { readFileSync, existsSync } from 'node:fs';
import { importModes } from '../src/io/spiderModes.js';
import { spiderModelExt } from '../src/io/spiderModel.js';
import { clientFixture } from './fixtures.mjs';

let fail = 0, pass = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS  ' : 'FAIL  ') + m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`));

// ---- (a) synthetic Modes, in Spider's own XML shape
const series = (tag, s) => `<${tag}><Source>${s}</Source></${tag}>`;
const diag = (o) => `<Diag><MainObjType>${o.type ?? 2181038080}</MainObjType><MainObjCode>${o.code ?? 'PRJ'}</MainObjCode><MainObjStructCode>struct_main</MainObjStructCode>`
  + `<MainObjIsMain>${o.main ?? 1}</MainObjIsMain><ObjName>${o.name}</ObjName><Style>${o.style ?? 125845642}</Style><Style1>${o.style1 ?? 0}</Style1>`
  + `<Height>${o.height ?? 150}</Height><DurPlan>1</DurPlan><PFactor>0</PFactor><GraphsNum>1</GraphsNum>${o.graphs}</Diag>`;
const src = (diags) => `<Version>2</Version><ConfName></ConfName><Project><GantAct><Columns2>BSC 49 -1 Name 168 -1 Code 126 -1 </Columns2><Filter>F1</Filter>`
  + `<ScaleUnit>4688</ScaleUnit><ScaleBegin>1641240000</ScaleBegin><ScaleEnd>1641830400</ScaleEnd><CurStruct>struct_main</CurStruct>`
  + `<Diags><DiagsNum>${diags.length}</DiagsNum>${diags.join('')}</Diags></GantAct></Project>`;
const cc = (color) => series('Graph', `P CenterCost:cc_total,Name:Total cost,Color:${color}`);
const ROWS = [
  { Code: 'A', Name: 'Mode 001 - Gantt only', Source: src([]) },
  { Code: 'B', Name: 'Mode 035 - Cost histogram', Source: src([
    diag({ name: 'TOTAL COST', style: 125845706, graphs: cc(255) }),
    diag({ name: 'INDIRECT COST', main: 0, code: 'PH-IND', graphs: cc(65280) }),
    diag({ name: 'DIRECT COST', main: 0, code: 'PH-DIR', graphs: cc(16711680) }),
  ]) },
  { Code: 'C', Name: 'Mode 055 - Resources and materials', Source: src([
    diag({ name: 'Labour hours', graphs: series('Graph', 'P CenterRes:LAB,Field:WorkLoadSum,Name:Labour hours,Color:0') + series('SubGraph', 'P Resource:R1,Field:WorkLoadSum,Name:Fitter hours,Color:255') }),
    diag({ name: 'Fitter', style1: 1048576, graphs: series('Graph', 'P Resource:R1,Field:Number,Name:Fitter Quantity,Color:255') }),
    diag({ name: 'Water in and out', type: 2197815296, main: 0, code: 'DEP1', graphs: series('Graph', 'P Material:W,Name:Water in,SpendType:I,Color:65535') + series('Graph', 'P Material:W,Name:Water out,SpendType:E,Color:255') }),
  ]) },
  { Code: 'D', Name: 'Broken layout', Source: '<Version>2</Version><Project><NetAct>' },
];

const a = importModes(ROWS);
eq(a.modes.map(m => m.code), ['001', '035', '055'], 'codes are the Mode numbers; the broken layout imports no Mode');
eq(a.report.map(r => [r.code, r.becomes, r.panes]), [['001', 'Gantt layout', 0], ['035', 'Gantt + panes', 3], ['055', 'Gantt + panes', 3], ['broken-layout', 'Gantt layout', 0]], 'every row is in the report (code, becomes, panes)');
ok(/^skipped: /.test(a.report[3].result), 'a Source with no Gantt layout is skipped with the reason: ' + a.report[3].result);
eq(a.report[0].result, 'imported', 'Gantt-only Mode: imported');
const g = a.modes[0].gantt;
eq(g.columns, [{ field: 'BSC', width: 49, flag: -1 }, { field: 'Name', width: 168, flag: -1 }, { field: 'Code', width: 126, flag: -1 }], 'Gantt columns from Columns2 (DSH-M02)');
eq([g.filters, g.sort, g.scale], [['F1'], null, { unit: 4688, begin: 1641240000, end: 1641830400 }], 'Gantt filter, sort, scale');
const m35 = a.modes[1];
eq(m35.panes.map(p => p.title), ['TOTAL COST', 'INDIRECT COST', 'DIRECT COST'], 'Mode 035: 3 panes in order');
eq(m35.panes.map(p => [p.v, p.form, p.query.source, p.query.cumulative]), [[1, 'histogram', 'cost', true], [1, 'histogram', 'cost', false], [1, 'histogram', 'cost', false]], 'Mode 035: cost histograms, Style bit 64 = cumulative on the total pane only');
eq(m35.panes.map(p => p.query.owner), [{ type: 'project', id: 'PRJ' }, { type: 'phase', id: 'PH-IND' }, { type: 'phase', id: 'PH-DIR' }], 'owner: the main WBS root is the project, other nodes are phases');
eq(m35.panes[0].query.split, 'costCentre', 'a lone cost centre series splits by cost centre');
eq(m35.panes[0].options, { height: 150, colors: { 'Total cost': '#ff0000' }, followFilters: true }, 'options: height, colour (Spider BGR 255 = red), followFilters');
eq(m35.panes[0].query.raw.diag.Style, '125845706', 'raw keeps the Diag fields untouched');
eq(m35.panes[0].query.raw.series[0].text, 'P CenterCost:cc_total,Name:Total cost,Color:255', 'raw keeps the series Source text untouched');
ok(m35.unknownBits.every(u => u.field === 'Style' && u.bit === 2), 'Mode 035: only Style bit 2 is unknown (bits on every sample pane are not reported)');
const m55 = a.modes[2], [p1, p2, p3] = m55.panes;
eq([p1.form, p1.query.source, p1.query.measure, p1.query.split, p1.query.ids], ['stacked', 'resource', 'hours', 'component', ['LAB', 'R1']], 'centre + its member series = stacked hours');
eq([p2.form, p2.query.measure], ['histogram', 'units'], 'Field:Number = units');
eq([p3.form, p3.query.source, p3.query.measure, p3.query.owner], ['flow', 'material', 'inout', { type: 'obs', id: 'DEP1' }], 'SpendType income + expense = flow, OBS owner');
ok(m55.unknownBits.some(u => u.pane === p2.id && u.field === 'Style1' && u.bit === 1048576), 'unknown Style1 bit 1048576 is kept and reported with its pane (DSH-M03)');
eq(a.report[2].result, 'imported, bits kept', 'a Mode with unknown bits says "imported, bits kept"');
eq(JSON.stringify(importModes(ROWS)), JSON.stringify(a), 'deterministic twice');
eq(importModes(undefined), { modes: [], report: [] }, 'no layouts table: nothing, no throw');
const junk = importModes([{ Name: 'Mode 9', Source: '<<<' }, null, 7, { Name: 'Mode 9', Source: src([diag({ name: 'x', style: 'x', graphs: series('Graph', 'P Unknown:z,Name:z,Color:x') })]) }]);
eq([junk.report.map(r => r.result.split(':')[0]), junk.modes[0].panes.length, junk.modes[0].unknownBits.map(u => u.field + ' ' + u.bit)], [['skipped', 'imported, bits kept'], 0, ['Style x', 'series Unknown']], 'junk rows do not throw; a pane with no known series is not drawn but reported');
eq(importModes([{ Name: 'Mode 010 - a' }, { Name: 'Mode 010 - b', Source: src([]) }, { Name: 'Mode 010 - c', Source: src([]) }]).report.map(m => m.code), ['010', '010-2', '010-3'], 'a repeated Mode number gets a suffix (codes are unique in the report)');

// wiring: a Spider project with layouts carries ext.SPMODES
const ext = spiderModelExt({ layouts: ROWS }, { activities: [] }).ext;
eq(ext.SPMODES && ext.SPMODES.modes.map(m => m.code), ['001', '035', '055'], 'spiderModelExt puts the Modes on ext.SPMODES');
ok(!('SPMODES' in spiderModelExt({}, { activities: [] }).ext), 'no layouts table: no ext.SPMODES');

// ---- (b) the large Spider sample project
const path = process.env.AIRL_SPIDER_MODES_FILE || clientFixture('spider-modes-sample');
if (!existsSync(path)) console.log('SKIP  large Spider sample not found (set AIRL_SPIDER_MODES_FILE or map spider-modes-sample)');
else {
  let rows;
  if (/\.sprj$/i.test(path)) { const { sprjToSpiderJSON } = await import('../src/io/sprj.js'); rows = sprjToSpiderJSON(new Uint8Array(readFileSync(path))).layouts; }
  else rows = JSON.parse(readFileSync(path, 'utf8').replace(/^﻿/, '')).layouts;
  let r; try { r = importModes(rows); } catch (e) { r = null; }
  ok(!!r, 'sample: no throw');
  if (r) {
    eq([rows.length, r.report.length], [34, 34], 'sample: 34 Modes, every Mode in the report');
    // the research brief said 18; the file holds 15 Modes with <Diag> panes (43 panes), every one of them maps to a known source
eq([r.modes.filter(m => m.panes.length).length, r.modes.reduce((n, m) => n + m.panes.length, 0)], [15, 43], 'sample: 15 Modes with panes, 43 panes, none dropped');
    const m = r.modes.find(x => x.code === '035');
    eq(m && m.panes.length, 3, 'sample: Mode 035 has 3 panes');
    eq(m && m.panes.map(p => p.query.source), ['cost', 'cost', 'cost'], 'sample: Mode 035 panes are cost');
    ok(r.report.every(x => !/^skipped/.test(x.result)), 'sample: no Mode skipped');
    eq(JSON.stringify(importModes(rows)), JSON.stringify(r), 'sample: deterministic twice');
    const bits = {}; for (const x of r.modes) for (const u of x.unknownBits) bits[u.field + ' ' + u.bit] = (bits[u.field + ' ' + u.bit] || 0) + 1;
    console.log('      unknown bits (field bit: panes): ' + JSON.stringify(bits));
    console.log('      forms: ' + JSON.stringify(r.modes.flatMap(x => x.panes.map(p => p.form)).reduce((o, f) => ({ ...o, [f]: (o[f] || 0) + 1 }), {})));
  }
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
