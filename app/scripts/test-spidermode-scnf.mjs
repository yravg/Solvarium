// Spider layout files .scnf and Spider Mode Gantt > Layout (SM-010, P6BP-237). Run: npm run test:spidermode-scnf
// (a) synthetic files in Spider's Mode Source shape (no client data); (b) the two .scnf samples saved by Spider, read from
// AIRL_SPMENU_DIR/samples (outside the repo; SKIP when missing).
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { decodeScnf, readScnf, writeScnf, ganttOfSettings, MAX_BYTES } from '../src/io/scnf.js';
import { modeSettings } from '../src/dashboard/panes.js';
import * as L from '../src/workspace/spidermode/layout.js';
import { composeBar } from '../src/workspace/spidermode/bar.js';
import { buildMenuBar } from '../src/workspace/logic/menuBar.js';
import { loadFeatures } from './lib-workspace.mjs';
import WS from '../src/i18n/ws/index.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

// ---- (a) a synthetic .scnf in Spider's shape (the grammar io/spiderModes.js reads from .sprj layouts)
const graph = '<Graph><Source>P CenterCost:cc_total,Name:Total cost,Color:255</Source></Graph>';
const diag = '<Diag><MainObjType>2181038080</MainObjType><MainObjCode>PRJ</MainObjCode><MainObjStructCode>struct_main</MainObjStructCode><MainObjIsMain>1</MainObjIsMain>'
  + '<ObjName>TOTAL COST</ObjName><Style>125845706</Style><Style1>0</Style1><Height>150</Height><DurPlan>1</DurPlan><PFactor>0</PFactor><GraphsNum>1</GraphsNum>' + graph + '</Diag>';
const SRC = '<Version>2</Version><ConfName>Mode 035 - Cost</ConfName><Project><GantAct><Columns2>BSC 49 -1 Name 168 -1 Code 126 -1 DurPlan 60 -1 </Columns2><Filter>F1</Filter>'
  + '<ScaleUnit>12343</ScaleUnit><ScaleBegin>1641240000</ScaleBegin><ScaleEnd>1641830400</ScaleEnd><CurStruct>struct_main</CurStruct><Diags><DiagsNum>1</DiagsNum>' + diag + '</Diags></GantAct></Project>';

const r = readScnf(SRC, 'C:\\x\\cost.scnf');
ok(r.ok, 'a Spider-shaped .scnf reads');
eq(r.name, 'Mode 035 - Cost', 'the name is ConfName');
eq(r.mode.code, '035', 'the code is the Mode number, as for .sprj layouts');
eq(r.mode.gantt.columns.map(c => c.field), ['BSC', 'Name', 'Code', 'DurPlan'], 'the columns in order');
eq(r.mode.gantt.filters, ['F1'], 'the filter code');
eq(r.mode.gantt.scale, { unit: 12343, begin: 1641240000, end: 1641830400 }, 'the scale');
eq(r.mode.panes.length, 1, 'the pane comes along');
eq(r.mode.source, SRC, 'the file text is kept so a save writes it back');
eq(readScnf(SRC.replace(/<ConfName>.*?<\/ConfName>/, '<ConfName></ConfName>'), 'D:/layouts/My view.scnf').name, 'My view', 'no ConfName: the file name');

// encodings
const u8 = new TextEncoder().encode(SRC);
const le = (s, bom) => { const b = new Uint8Array(s.length * 2 + (bom ? 2 : 0)); let o = 0; if (bom) { b[0] = 0xFF; b[1] = 0xFE; o = 2; } for (let i = 0; i < s.length; i++) { b[o + 2 * i] = s.charCodeAt(i) & 255; b[o + 2 * i + 1] = s.charCodeAt(i) >> 8; } return b; };
const be = (s) => { const b = new Uint8Array(s.length * 2 + 2); b[0] = 0xFE; b[1] = 0xFF; for (let i = 0; i < s.length; i++) { b[2 + 2 * i] = s.charCodeAt(i) >> 8; b[3 + 2 * i] = s.charCodeAt(i) & 255; } return b; };
eq(decodeScnf(u8), SRC, 'UTF-8');
eq(decodeScnf(new Uint8Array([0xEF, 0xBB, 0xBF, ...u8])), SRC, 'UTF-8 with BOM');
eq(decodeScnf(le(SRC, true)), SRC, 'UTF-16 LE with BOM');
eq(decodeScnf(le(SRC, false)), SRC, 'UTF-16 LE without BOM');
eq(decodeScnf(be(SRC)), SRC, 'UTF-16 BE with BOM');
eq(decodeScnf(u8.buffer), SRC, 'an ArrayBuffer');

// writing: a Mode read from Spider goes back as it came, under its (new) name
eq(writeScnf({ name: 'Mode 035 - Cost', source: SRC }), SRC, 'Save to file of an unchanged Spider layout writes the same bytes');
const renamed = writeScnf({ name: 'Cost & <cash>', source: SRC });
eq(readScnf(renamed).name, 'Cost & <cash>', 'a renamed copy keeps its name through escaping');
eq(readScnf(renamed).mode.gantt, r.mode.gantt, 'and the same Gantt part');
eq(readScnf(renamed).mode.panes.length, 1, 'and its pane');

// writing from the Gantt settings: the grammar reads back to the same settings
const st = { fieldCols: ['DurPlan', 'Start', 'Fin'], zoom: 'week', rangeFrom: '2024-07-15', rangeTo: '2024-12-31' };
const text = writeScnf({ name: 'Week view', gantt: ganttOfSettings(st) });
ok(/^<Version>2<\/Version><ConfName>Week view<\/ConfName><Project><GantAct><Columns2>Name 100 -1 Code 100 -1 DurPlan 100 -1 Start 100 -1 Fin 100 -1 <\/Columns2>/.test(text), 'Save to file writes the grammar: Version, ConfName, Project > GantAct > Columns2 (field width flag)');
const back = readScnf(text);
ok(back.ok, 'a written file reads back (the grammar accepts it)');
const ms = modeSettings(back.mode);
eq([ms.fieldCols, ms.rangeFrom, ms.rangeTo, ms.zoom], [st.fieldCols, st.rangeFrom, st.rangeTo, st.zoom], 'columns, date range and zoom survive the round trip');
eq(ganttOfSettings({}).columns.map(c => c.field), ['Name', 'Code'], 'no field columns: Name and Code only');
eq(ganttOfSettings({ zoom: 'nope', rangeFrom: 'x' }).scale, { unit: null, begin: null, end: null }, 'unknown zoom and a bad date write empty scale fields');
ok(readScnf(writeScnf({ name: 'Empty', gantt: ganttOfSettings({}) })).ok, 'an empty layout still reads back');

// refusals: an untrusted file never throws
eq(readScnf('<Version>2</Version><Project><NetAct></NetAct></Project>').ok, false, 'no Gantt layout: refused');
ok(/GantAct/.test(readScnf('hello').error), 'the reason names the missing block');
eq(readScnf('x'.repeat(MAX_BYTES + 1)).error, 'too large', 'an oversize file: refused');
eq(readScnf(null).ok, false, 'no text: refused');
let threw = 0; for (let i = 0; i < 300; i++) { try { readScnf(SRC.slice(0, (i * 37) % SRC.length) + '<GantAct>' + SRC.slice((i * 53) % SRC.length)); decodeScnf(new Uint8Array(Array.from({ length: i }, (_, k) => (k * 97 + i) % 256))); } catch { threw++; } }
eq(threw, 0, '300 truncated or spliced files and random bytes: nothing throws');

// ---- the layout table edits (Save to project as current / new / existing)
const proj = { ext: { SPMODES: { modes: [{ ...r.mode }, { code: 'b', name: 'B', gantt: { columns: [] }, panes: [] }], report: [{ code: '035' }] } } };
eq(L.currentModeCode({ layoutId: 'm:035' }), '035', 'the Spider layout in force');
eq([L.currentModeCode({ layoutId: 'u:1' }), L.currentModeCode({}), L.currentModeCode(null)], [null, null, null], 'none for a Solvarium layout or none');
ok(L.unchanged(r.mode, modeSettings(r.mode)), 'just applied: unchanged');
ok(!L.unchanged(r.mode, { ...modeSettings(r.mode), fieldCols: ['X'] }), 'a column changed: changed');
const ow = L.overwriteMode(proj, '035', st);
eq(ow.value.modes[0].gantt, ganttOfSettings(st), 'as current: the Mode takes the Gantt settings now');
eq(ow.value.modes[0].panes.length, 1, 'its panes stay');
ok(!('source' in ow.value.modes[0]), 'its file text goes (it no longer says the same)');
eq(ow.prev, proj.ext.SPMODES, 'undo has the table as it was');
eq(ow.value.report, proj.ext.SPMODES.report, 'the import report stays');
eq(proj.ext.SPMODES.modes[0].source, SRC, 'the project itself is not mutated');
eq(L.overwriteMode(proj, 'zz', st), null, 'an unknown code changes nothing');
eq(L.overwriteMode({}, '035', st), null, 'a project without Spider layouts changes nothing');
const nw = L.addMode(proj, 'B', st);
eq(nw.copied, [{ code: 'b-2', name: 'B' }], 'as new: a clashing code gets a suffix, the name stays');
eq(nw.value.modes.length, 3, 'appended to the table');
eq(L.addMode({}, 'Week view', st).copied, [{ code: 'week-view', name: 'Week view' }], 'the first Spider layout of a project');

// ---- the menu: Gantt > Layout on the Gantt windows only (SM-010)
eq(L.LAYOUT.map(x => x[1]), ['Load from file...', 'Save to file...', 'Save to project as current', 'Save to project as new...', 'Save to project as existing...'], 'Layout: the five Spider commands in order');
const feats = (await loadFeatures()).map(x => x.d), features = new Map(feats.map(f => [f.id, f])), t = (k) => k;
const ctx = { t, features, nameOf: (id) => id, role: 'admin', tab: 'gantt', canUndo: false, canRedo: false, windows: [], panels: {} }, groups = buildMenuBar(ctx);
for (const w of ['gantt-act', 'gantt-res', 'gantt-mat']) {
  const g = composeBar(groups, w, ctx).find(x => x.id === 'gantt'), lay = g.items.at(-1);
  ok(lay.key === 'sp:layout' && lay.sub.map(s => s.act.what).join() === 'load,save-file,save-current,save-new,save-existing' && lay.sub.every(s => !s.disabled), w + ': Gantt ends with Layout, nothing greyed (S5)');
}
ok(!composeBar(groups, 'table', ctx).some(g => g.items.some(i => i.key === 'sp:layout')), 'the Table bar has no Gantt Layout submenu');
const bar = readFileSync(new URL('../src/workspace/spidermode/Bar.jsx', import.meta.url), 'utf8'), run = readFileSync(new URL('../src/workspace/spidermode/layoutRun.js', import.meta.url), 'utf8');
ok(/import\('\.\/layoutRun\.js'\)\.then\(x => x\.runLayout\(app, it\.act\.what\)\)/.test(bar), 'the bar runs a Layout item through layoutRun.js (lazy)');
ok(/setExt\('SPMODES'/.test(run) && !/project\.ext\s*=/.test(run), 'every table write goes through api.setExt (undo, viewer refused)');
ok(/stamp: false/.test(run), 'Save to file writes the bare grammar (no source stamp)');
for (const k of [...new Set(run.match(/'(no_project|scnf_bad|loaded|saved|refused|no_current|no_layouts|not_found|name_prompt|pick_prompt)'/g).map(x => 'ws.spmode.' + x.slice(1, -1)))]) ok(WS.en[k] && WS.id[k], 'string ' + k + ' in en and id');

// ---- (b) the samples Spider saved (outside the repo)
const DIR = process.env.AIRL_SPMENU_DIR || 'E:\\dev\\Spider Project\\docs\\spider-menubar';
const samples = ['sample-layout.scnf', 'sample-layout-desktop.scnf'].map(f => join(DIR, 'samples', f)).filter(existsSync);
if (!samples.length) console.log('SKIP samples: AIRL_SPMENU_DIR/samples not reachable here');
for (const f of samples) {
  const txt = decodeScnf(readFileSync(f)), s = readScnf(txt, f);
  ok(s.ok, 'sample ' + f.replace(/^.*[\\/]/, '') + ' reads' + (s.ok ? '' : ': ' + s.error));
  if (s.ok) eq(writeScnf({ name: s.name, source: s.mode.source }), txt, 'and writes back unchanged');
}

console.log('test-spidermode-scnf: ' + n + ' checks passed');
