// P6BP-304, 305, 303: export a .plf, the layout menu prompt, and Activity Details columns.
// No browser. Usage: node scripts/test-p6bp-11.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parsePlf, writePlf, getPair } from '../src/io/plf.js';
import { layoutFromPlf, layoutPatchFromPlf, plfFromLayout, applyActivityDetails } from '../src/io/plfLayout.js';
import { layoutOpenDecision } from '../src/workspace/logic/layoutPresets.js';
import strings from '../src/i18n/ws/p6bp11.json' with { type: 'json' };

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

eq(Object.keys(strings.en).sort(), Object.keys(strings.id).sort(), 'English and Indonesian have the same ws.p6bp11 keys');
eq(strings.en['ws.p6bp11.prompt'], 'Would you like to save the changes to this layout?', 'the P6 prompt is the English sentence');
eq(strings.id['ws.p6bp11.prompt'], strings.en['ws.p6bp11.prompt'], 'the P6 prompt stays English in Indonesian');

const SYNTH = '(0||(view_name|Synth)((0||TaskView()((0||Columns()((0||task_code(width|80|column_title|Activity ID)())(0||task_name(width|120|column_title|Activity Name)())))(0||GroupSortBy(show_group_totals|Y)((0||SortBys()((0||Item1(source_field|task_code|sort_type|ASC)())))(0||Levels()((0||Item1(back_color|13696976)())))))))(0||Settings(active_tab|tbsGeneral|show_bottom|Y)())(0||TaskTabs()((0||tbsGeneral(width|40)())))(0||TaskRsrcColumns()((0||rsrc_id(width|100|column_title|)())))(0||UDFTAB(HIDEEMPTY|N)((0||COLUMNWIDTH(COL0|200)())(0||COLUMNS(Mine|user_field_1)())))(0||SummaryTab()((0||CostColumnWidths(COL0|80)())(0||DateColumnWidths(COL0|60)())))(0||UnknownNode(ghost|1)())))';

ok(writePlf(parsePlf(SYNTH)) === SYNTH, 'the synthetic layout round-trips before export');
const layout = layoutFromPlf(parsePlf(SYNTH));
ok(Buffer.from(plfFromLayout(layout)).equals(Buffer.from(SYNTH)), 'export with no change is the same bytes');

const echoed = { name: layout.name, gantt: layoutPatchFromPlf(layout).gantt, bottom: layoutPatchFromPlf(layout).bottom, details: layoutPatchFromPlf(layout).details };
ok(Buffer.from(plfFromLayout(layout, echoed)).equals(Buffer.from(SYNTH)), 'export of the imported state with no edit is the same bytes');

const widened = Buffer.from(plfFromLayout(layout, { gantt: { colW: { id: 99 } } })).toString('utf8');
eq(widened.replace('task_code(width|99|', 'task_code(width|80|'), SYNTH, 'changing one width changes only that width');

const patch = layoutPatchFromPlf(layout);
eq(patch.details.udf, { hideEmpty: false, columns: [{ title: 'Mine', field: 'user_field_1' }], widths: { COL0: '200' } }, 'the patch carries UDF hide-empty, columns and widths');
eq(patch.details.grids.resources, [{ field: 'rsrc_id', width: 100, title: '' }], 'the patch carries the resource grid column and width');
eq(patch.details.summary, { cost: { COL0: '80' }, dates: { COL0: '60' } }, 'the patch carries Summary column widths');

const touched = Buffer.from(plfFromLayout(layout, {
  details: {
    udf: { hideEmpty: true, widths: { COL0: '240' }, columns: patch.details.udf.columns },
    grids: { resources: [{ field: 'rsrc_id', width: 111, title: '' }] },
    summary: { cost: { COL0: '90' }, dates: patch.details.summary.dates },
  },
})).toString('utf8');
const restored = touched
  .replace('HIDEEMPTY|Y', 'HIDEEMPTY|N')
  .replace('COL0|240', 'COL0|200')
  .replace('rsrc_id(width|111|', 'rsrc_id(width|100|')
  .replace('CostColumnWidths(COL0|90)', 'CostColumnWidths(COL0|80)');
eq(restored, SYNTH, 'UDF, grid and summary edits change only those keys');

const fresh = plfFromLayout(null, {
  name: 'Plain',
  gantt: { layCols: ['id'], colW: { id: 80 } },
  bottom: { open: true, tab: 'general', display: ['general'] },
  details: patch.details,
});
ok(fresh[fresh.length - 2] === 13 && fresh[fresh.length - 1] === 10, 'a layout with no source ends in CRLF');
const again = parsePlf(fresh);
ok(!again.error && again.root.label === 'ViewSettings', 'a layout with no source re-parses as ViewSettings');
eq(getPair(again.root, 'view_type'), 'VP_ACT', 'the new root is an activity layout');
eq(getPair(again.root, 'app_name'), 'ORIONVDBENGINE', 'app_name matches the corpus');
eq(getPair(again.root, 'product_id'), 'orion', 'product_id matches the corpus');
const freshLayout = layoutFromPlf(again);
eq(freshLayout.details.udf.hideEmpty, false, 'the new file keeps the UDF block');
eq(freshLayout.details.grids.resources[0].width, 100, 'the new file keeps the resource column width');

const prefs = { bag: {}, set(k, v) { this.bag[k] = v; }, get(k, d) { return this.bag[k] === undefined ? d : this.bag[k]; } };
applyActivityDetails(prefs, patch.details);
eq(prefs.get('udfHideEmpty'), false, 'Activity Details stores UDF hide-empty');
eq(prefs.get('udfSelected'), ['Mine'], 'Activity Details stores the UDF columns');
eq(prefs.get('udfWidths'), { COL0: '200' }, 'Activity Details stores the UDF widths');
eq(prefs.get('resources'), ['rsrcName'], 'the resource grid shows the mapped column');
eq(prefs.get('resources:w'), { rsrcName: 100 }, 'the resource grid keeps the column width');
eq(prefs.get('plfSummary').cost.COL0, '80', 'Summary widths are stored');

eq(layoutOpenDecision(true), 'prompt', 'a dirty layout asks before another opens');
eq(layoutOpenDecision(true, 'cancel'), 'keep', 'Cancel keeps the current layout');
eq(layoutOpenDecision(true, 'no'), 'discard', 'No discards the changes');
eq(layoutOpenDecision(true, 'yes'), 'save', 'Yes saves the changes');
eq(layoutOpenDecision(false), 'open', 'a clean layout opens the other one');

let model = { current: 'a-edited', saved: 'a', dirty: true };
function openOther(next, answer) {
  const d = layoutOpenDecision(model.dirty, answer);
  if (d === 'prompt') return { ...model, prompted: true };
  if (d === 'keep') return { ...model, prompted: true };
  if (d === 'discard') return { current: next, saved: model.saved, dirty: false };
  if (d === 'save') return { current: next, saved: model.current, dirty: false };
  return { current: next, saved: model.saved, dirty: false };
}
eq(openOther('b').prompted, true, 'dirty + open other prompts');
eq(openOther('b', 'cancel').current, 'a-edited', 'Cancel keeps the current layout');
eq(openOther('b', 'no'), { current: 'b', saved: 'a', dirty: false }, 'No discards and opens the other');
eq(openOther('b', 'yes'), { current: 'b', saved: 'a-edited', dirty: false }, 'Yes saves the current layout then opens the other');

const menu = readFileSync(new URL('../src/workspace/shell/LayoutPresets.jsx', import.meta.url), 'utf8');
ok(menu.includes('hdr-layout-export') && menu.includes('hdr-layout-save-as') && menu.includes('ws.p6bp11.open'), 'the layout menu has Open Layout, Export and Save Layout As');
ok(menu.includes('hdr-layout-save-prompt') && menu.includes('layoutOpenDecision') && !menu.includes('confirm('), 'the save prompt is a Solvarium dialog');

const DEFAULT_PLF = 'G:\\My Drive\\(00) yravergework\\devSchedule\\PrimaveraP6\\docs\\p6-layout';
const dir = process.env.AIRL_PLF_DIR || DEFAULT_PLF;
const files = [];
if (existsSync(dir)) {
  const corpus = join(dir, 'corpus');
  const live = join(dir, 'samples-live');
  if (existsSync(corpus)) for (const name of readdirSync(corpus)) if (name.startsWith('VP_ACT_') && name.endsWith('.txt')) files.push(join(corpus, name));
  if (existsSync(live)) for (const name of readdirSync(live)) if (/\.(plf|bin)$/i.test(name)) files.push(join(live, name));
}
files.sort();
let good = 0;
for (const p of files) {
  if (!statSync(p).isFile()) continue;
  const raw = readFileSync(p);
  const one = layoutFromPlf(parsePlf(raw));
  if (!one || one.error) { console.log('ERR ' + p); continue; }
  const out = Buffer.from(plfFromLayout(one));
  const back = layoutPatchFromPlf(one);
  const echo = Buffer.from(plfFromLayout(one, { name: one.name, gantt: back.gantt, bottom: back.bottom, details: back.details }));
  if (out.equals(Buffer.from(raw)) && echo.equals(Buffer.from(raw))) good++;
  else console.log('DIFF ' + p.slice(dir.length + 1) + (out.equals(Buffer.from(raw)) ? ' echo' : ' plain'));
}
console.log('export round trip ' + good + '/' + files.length);
if (!files.length) console.log('SKIP  golden corpus: folder missing (' + dir + '). Set AIRL_PLF_DIR to the p6-layout spec. CI skips this.');
else ok(good === files.length, 'export round trip ' + good + '/' + files.length);

console.log(n + ' checks');
