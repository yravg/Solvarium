// P6BP-302, 303, 306: import a .plf into a Solvarium layout and match the three W7 presets.
// No browser. Usage: node scripts/test-p6bp-10.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { parsePlf, findNode, getPair } from '../src/io/plf.js';
import { layoutFromPlf, layoutPatchFromPlf } from '../src/io/plfLayout.js';
import { p6LayoutPatch } from '../src/workspace/p6bp/layouts.js';
import strings from '../src/i18n/ws/p6bp10.json' with { type: 'json' };

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

eq(Object.keys(strings.en).sort(), Object.keys(strings.id).sort(), 'English and Indonesian have the same ws.p6bp10 keys');

const SYNTH = '(0||(view_name|Synth)((0||TaskView()((0||Columns()((0||task_code(width|80|column_title|Activity ID)())(0||task_name(width|120|column_title|Activity Name)())(0||start_date(width|70|column_title|Start)())(0||end_date(width|60|column_title|Finish)())(0||zzz_field(width|40|column_title|Nope)())))(0||GroupSortBy(show_group_totals|Y|shrink_vertical_bands|N)((0||GroupBys()((0||Item1(table_name|TASK|join_path|PROJWBS|groupby_type|T|sort_type|ASC|show_code_value|V)())))(0||SortBys()((0||Item1(source_field|task_code)())))(0||Levels()((0||Item1(back_color|13696976)())))))(0||Filter(table_name|TASK|filter_name|Normal)())(0||GanttSettings()((0||GanttBars()((0||Remaining Work(start_source_field|restart_date|end_source_field|reend_date)((0||MidRect(shape|1|brush_style|0)())))))))(0||GridSettings()((0||DataStyle(font_name|Arial|size|8|row_height|18)())))))(0||DateRange(start_date|PS|major_date_unit|Q|minor_date_unit|M|ordinal_unit|M|ordinal_start_date|PS)((0||timescale(line_count|2|major_date_unit|Q|minor_date_unit|M)())))(0||Settings(active_tab|tbsGeneral|show_bottom|Y|position_x|10|position_y|20)())(0||TaskTabs(left|1|top|2|width|3|height|4)((0||tbsGeneral(width|40)())(0||tbsTaskRsrc(width|)())))(0||TaskRsrcColumns()((0||rsrc_id(width|100)())))(0||UDFTAB(HIDEEMPTY|N)((0||COLUMNWIDTH(COL0|200)())(0||COLUMNS(Mine|user_field_1)())))(0||SummaryTab()((0||CostColumnWidths(COL0|80)())(0||DateColumnWidths(COL0|60)())))(0||UnknownNode(ghost|1)())(0||Damaged(PREDTASK183Crsrc_id|1)())))';

const doc = parsePlf(SYNTH);
ok(!doc.error, 'synthetic .plf parses');
const layout = layoutFromPlf(doc);
ok(layout.source === doc, 'the parsed doc stays on the layout');
eq(layout.columns.filter(c => c.key).map(c => [c.key, c.width, c.title]), [
  ['id', 80, 'Activity ID'], ['name', 120, 'Activity Name'], ['sd', 70, 'Start'], ['fd', 60, 'Finish'],
], 'four activity columns map to Solvarium keys');
eq(layout.unknownColumns.map(c => c.field), ['zzz_field'], 'a column with no Solvarium key is listed and not invented');
eq(layout.group.bands, ['#D0FFD0'], 'one group band colour');
eq(layout.group.bandPalette, 'pastel', 'that band is the pastel palette');
eq(layout.group.totals, true, 'group totals are on');
eq(layout.group.indent, true, 'bands are not shrunk');
eq([layout.bars[0].name, layout.bars[0].shape, layout.bars[0].pattern], ['Remaining Work', 1, 0], 'the bar keeps its shape and pattern enums');
eq([layout.timescale.lineCount, layout.timescale.start, layout.timescale.major, layout.timescale.minor, layout.timescale.ordinal], [2, 'PS', 'Q', 'M', 'M'], 'timescale lines, start and intervals');
eq([layout.table.font, layout.table.rowHeight], ['Arial', 18], 'table font and row height');
eq(layout.details.tabs.map(t => t.id), ['general', 'resources'], 'TaskTabs map onto Activity Details ids');
eq(layout.details.active, 'general', 'Settings active_tab is General');
eq(layout.details.showBottom, true, 'the bottom panel is shown');
eq(layout.details.grids.resources, [{ field: 'rsrc_id', width: 100, title: '' }], 'the resource grid columns are kept');
eq(layout.details.udf, { hideEmpty: false, columns: [{ title: 'Mine', field: 'user_field_1' }], widths: { COL0: '200' } }, 'UDFTAB hide-empty, columns and widths');
eq(layout.details.summary, { cost: { COL0: '80' }, dates: { COL0: '60' } }, 'SummaryTab column widths');
ok(layout.unmapped.some(u => u.path.endsWith('UnknownNode') && u.key === 'ghost'), 'an unknown node is listed in unmapped');
ok(layout.unmapped.some(u => u.path.endsWith('Damaged') && u.key === 'PREDTASK183Crsrc_id'), 'a damaged key is listed in unmapped');
ok(findNode(layout.source.root, 'UnknownNode') && getPair(findNode(layout.source.root, 'Damaged'), 'PREDTASK183Crsrc_id') === '1', 'unknown node and damaged key stay on the source doc');

const patch = layoutPatchFromPlf(layout);
eq(patch.gantt.layCols, ['id', 'name', 'sd', 'fd'], 'the patch shows only columns Solvarium can fill');
eq(patch.gantt.layCols.map(k => patch.gantt.colW[k]), [80, 120, 70, 60], 'widths follow the file');
eq(patch.bottom, { open: true, panel: 'p6', tab: 'general', max: false, display: ['general', 'resources'] }, 'Activity Details opens on the imported tabs');

let threw = false, bad;
try { bad = layoutFromPlf(parsePlf(')))')); } catch { threw = true; }
ok(!threw && bad && bad.error, 'a malformed file gives an error object and does not throw');

const menu = readFileSync(new URL('../src/workspace/shell/LayoutPresets.jsx', import.meta.url), 'utf8');
ok(menu.includes('hdr-layout-import') && menu.includes('ws.p6bp10.import') && menu.includes('5 * 1024 * 1024'), 'the layout menu imports a .plf with the 5 MB cap');

function face(p) {
  const g = p.gantt, b = p.bottom || {};
  return {
    columns: g.layCols,
    widths: g.layCols.map(k => g.colW[k]),
    grouping: { structure: g.structure, wbs: g.wbs, sortKey: g.sortKey, sortDir: g.sortDir, groupTotals: g.groupTotals, groupShow: g.groupShow },
    bands: { bandColors: g.bandColors, bandPalette: g.bandPalette },
    bottomOpen: !!b.open,
    bottomTab: b.open ? b.tab : null,
  };
}

const DEFAULT_PLF = 'G:\\My Drive\\(00) yravergework\\devSchedule\\PrimaveraP6\\docs\\p6-layout';
const dir = process.env.AIRL_PLF_DIR || DEFAULT_PLF;
const CORPUS = {
  'VP_ACT_420_Classic-Schedule-Layout.txt': 'p6-schedule',
  'VP_ACT_124_Gantt-Chart.txt': 'p6-gantt',
  'VP_ACT_421_Classis-WBS-Layout.txt': 'p6-wbs',
};
console.log('— golden —');
if (!existsSync(dir)) {
  console.log('SKIP  golden corpus: folder missing (' + dir + '). Set AIRL_PLF_DIR to the p6-layout spec. CI skips this.');
  console.log('imported 0/0');
} else {
  const corpus = join(dir, 'corpus');
  const names = readdirSync(corpus).filter(name => name.startsWith('VP_ACT_') && name.endsWith('.txt')).sort();
  let good = 0, unmapped = 0;
  for (const name of names) {
    let layout;
    try { layout = layoutFromPlf(parsePlf(readFileSync(join(corpus, name)))); }
    catch (e) { console.log('THROW ' + name + ' ' + e.message); continue; }
    if (!layout || layout.error) { console.log('ERR ' + name + ' ' + (layout && layout.error)); continue; }
    good++;
    unmapped += layout.unmapped.length;
    const preset = CORPUS[name];
    if (preset) eq(face(layoutPatchFromPlf(layout)), face(p6LayoutPatch(preset)), name + ' matches preset ' + preset);
  }
  console.log('imported ' + good + '/' + names.length);
  console.log('unmapped ' + unmapped);
  ok(names.length > 0 && good === names.length, 'every corpus activity layout imports');
}

console.log(n + ' checks');
