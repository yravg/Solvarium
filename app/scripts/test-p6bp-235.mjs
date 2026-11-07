// P6BP-235: a P6 layout sets the Gantt bars and the timescale, applies them, and writes them back.
// No browser. Usage: node scripts/test-p6bp-235.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { parsePlf, getPair, findNode } from '../src/io/plf.js';
import { layoutFromPlf, layoutPatchFromPlf, plfFromLayout, barSettingsFromPlf, timescaleSettingsFromPlf } from '../src/io/plfLayout.js';
import { normalizeSettings, BAR_KINDS, TS_UNITS } from '../src/analysis/gantt/settings.js';
import { buildTiers } from '../src/analysis/gantt/timescale.js';
import { P6_GLOBAL } from '../src/workspace/p6bp/p6Layouts.generated.js';
import { PRESETS, p6LayoutPatch } from '../src/workspace/p6bp/layouts.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

// A synthetic activity layout: two work bars, a milestone bar, and a two-row year / quarter timescale.
const N = (num, label, pairs, children) => '(' + num + '||' + label + '(' + pairs + ')(' + children + '))';
const rect = (label, shape, color) => N('0', label, 'height|8|shape|' + shape + '|color|' + color + '|border_color|0|brush_style|0', '');
const item = (i, field, op, arg) => N('0', 'Item' + i, 'table_name|TASK|source_field|' + field + '|op|' + op + '|arg1|' + arg, '');
const filterList = (id, name, items) => N('0', 'FilterList', '', N('0', '-' + id, 'filter_id|-' + id + '|table_name|TASK|source_field|bool_or|filter_name|' + name, items.map((x, i) => item(i + 1, ...x)).join('')));
const bar = (name, pairs, kids) => N('0', name, pairs, kids.join(''));
const labelKid = N('0', 'task_name', 'position|R', '');
const SYNTH = N('0', '', 'view_name|Bars', [
  N('0', 'TaskView', '', [
    N('0', 'Columns', '', N('0', 'task_code', 'width|80|column_title|Activity ID', '')),
    N('0', 'GanttSettings', '', N('0', 'GanttBars', '', [
      bar('Remaining Work', 'start_source_field|restart_date|end_source_field|reend_date|row_position|1', [
        filterList(2, 'Normal', [['task_type', '=', 'TT_Task']]),
        rect('MidRect', 1, 8454016),
        N('0', 'Labels', '', labelKid),
      ]),
      bar('Critical Remaining Work', 'start_source_field|restart_date|end_source_field|reend_date|row_position|1', [
        filterList(4, 'Critical', [['task_type', '=', 'TT_Task'], ['critical_flag', '=', 'Y']]),
        rect('MidRect', 1, 255),
        N('0', 'Labels', '', labelKid),
      ]),
      bar('Milestone', 'start_source_field|start_date|end_source_field|end_date|row_position|1', [
        filterList(3, 'Milestone', [['task_type', '=', 'TT_Mile']]),
        rect('StartPoint', 4, 0),
        rect('EndPoint', 4, 0),
        N('0', 'Labels', '', labelKid),
      ]),
    ].join(''))),
    N('0', 'GridSettings', '', N('0', 'DataStyle', 'font_name|Arial|size|8|row_height|18', '')),
  ].join('')),
  N('0', 'DateRange', 'start_date|PS|major_date_unit|Y|minor_date_unit|Q|ordinal_unit|M|ordinal_start_date|PS', N('0', 'timescale', 'line_count|2|combined_mode|N|major_date_unit|Y|minor_date_unit|Q', '')),
  N('0', 'Settings', 'active_tab|tbsGeneral|show_bottom|N', ''),
].join(''));

console.log('— import —');
const doc = parsePlf(SYNTH);
ok(!doc.error, 'the synthetic .plf parses');
const layout = layoutFromPlf(doc);
eq(layout.bars.map(b => b.kind), ['remaining', 'critical', 'milestone'], 'bar kinds come from the fields, not the names');
eq(layout.bars.map(b => b.color), ['#80FF80', '#FF0000', ''], 'the middle colours are read');
eq(layout.bars[2].startColor, '#000000', 'a milestone takes the StartPoint colour');
eq(layout.bars.map(b => b.row), [1, 1, 1], 'row_position is kept');
eq(layout.bars[0].labels, [{ field: 'task_name', position: 'R' }], 'bar labels and their position are kept');
eq(layout.bars[1].filters.map(f => [f.field, f.op, f.arg]), [['task_type', '=', 'TT_Task'], ['critical_flag', '=', 'Y']], 'the bar filter is read from its items');
eq([layout.timescale.lineCount, layout.timescale.major, layout.timescale.minor], [2, 'Y', 'Q'], 'two timescale rows with their units');

console.log('— patch —');
const patch = layoutPatchFromPlf(layout);
eq(patch.gantt.barColors, { normal: '#80FF80', critical: '#FF0000', milestone: '#000000' }, 'the patch carries the bar colours per kind');
eq(patch.gantt.timescale, { major: 'year', minor: 'quarter' }, 'the patch carries the timescale rows');
eq(patch.gantt.showMilestones, true, 'a shown milestone bar switches the milestone layer on');
eq(patch.gantt.showCompared, undefined, 'no baseline bar leaves the compared schedule alone');
eq(patch.gantt.showGroupBars, undefined, 'no summary bar leaves the group bars alone');
eq(barSettingsFromPlf(layout).barColors, patch.gantt.barColors, 'the same bar settings are derived for export');
eq(timescaleSettingsFromPlf(layout), patch.gantt.timescale, 'the same timescale is derived for export');

console.log('— applies —');
const gs = normalizeSettings(patch.gantt);
eq(gs.barColors, { normal: '#80FF80', critical: '#FF0000', milestone: '#000000' }, 'the Gantt settings keep the bar colours');
eq(gs.timescale, { major: 'year', minor: 'quarter' }, 'the Gantt settings keep the timescale');
ok(BAR_KINDS.includes('summary') && TS_UNITS.includes('quarter'), 'the settings name their allowed values');
const day0 = Date.UTC(2024, 0, 1);
const tiers = buildTiers({ day0, win: 400, ppd: 2.6, major: gs.timescale.major, minor: gs.timescale.minor, dayFmt: (ms) => String(new Date(ms).getUTCFullYear()) });
ok(tiers.top.length > 0 && tiers.top.every(t => /^\d{4}$/.test(t.label)), 'the top row shows years from the layout');
ok(tiers.bottom.length > 0 && tiers.bottom.every(t => /^Q[1-4]$/.test(t.label)), 'the second row shows quarters from the layout');
const zoomed = buildTiers({ day0, win: 400, ppd: 2.6, monthName: (m) => String(m) });
ok(zoomed.bottom.some(t => /^Q/.test(t.label)) === false, 'without a layout the zoom picks month rows (not quarters)');

console.log('— export —');
ok(Buffer.from(plfFromLayout(layout)).equals(Buffer.from(SYNTH)), 'export with no change is the same bytes');
const echo = { name: layout.name, gantt: patch.gantt, bottom: patch.bottom, details: patch.details };
ok(Buffer.from(plfFromLayout(layout, echo)).equals(Buffer.from(SYNTH)), 'the imported settings echo back byte-identical');
const recoloured = Buffer.from(plfFromLayout(layout, { gantt: { ...patch.gantt, barColors: { ...patch.gantt.barColors, normal: '#123456' } } })).toString('utf8');
eq(recoloured.replace('color|5649426', 'color|8454016'), SYNTH, 'a changed bar colour moves only that colour');
const retimed = Buffer.from(plfFromLayout(layout, { gantt: { ...patch.gantt, timescale: { ...patch.gantt.timescale, major: 'month' } } })).toString('utf8');
const again = parsePlf(retimed);
eq([getPair(findNode(again.root, 'DateRange/timescale'), 'major_date_unit'), getPair(findNode(again.root, 'DateRange'), 'major_date_unit')], ['M', 'M'], 'a changed timescale moves both copies of major_date_unit');
eq(retimed.replace(/major_date_unit\|M/g, 'major_date_unit|Y'), SYNTH, 'a changed timescale changes nothing else');

console.log('— generated P6 layouts —');
const g420 = P6_GLOBAL.find(x => x.id === 'p6-g420'), g122 = P6_GLOBAL.find(x => x.id === 'p6-g122');
eq([g420.gantt.barColors.normal, g420.gantt.barColors.critical, g420.gantt.timescale], ['#80FF80', '#FF0000', { major: 'quarter', minor: 'month' }], 'Classic Schedule carries its bars and timescale');
eq([g122.gantt.barColors.baseline, g122.gantt.showCompared, g122.gantt.timescale], ['#FFFF00', true, { major: 'quarter', minor: 'month' }], 'Earned Value Analysis carries its baseline bar and timescale');
for (const p of PRESETS) {
  const g = P6_GLOBAL.find(x => x.name === { 'p6-schedule': 'Classic Schedule Layout', 'p6-gantt': 'Gantt Chart', 'p6-wbs': 'Classis WBS Layout' }[p.id]);
  eq([p6LayoutPatch(p.id).gantt.barColors, p6LayoutPatch(p.id).gantt.timescale, p6LayoutPatch(p.id).gantt.showCompared], [g.gantt.barColors, g.gantt.timescale, g.gantt.showCompared], p.id + ' equals its generated bars and timescale');
}

console.log('— corpus —');
const DEFAULT_PLF = 'G:\\My Drive\\(00) yravergework\\devSchedule\\PrimaveraP6\\docs\\p6-layout';
const dir = process.env.AIRL_PLF_DIR || DEFAULT_PLF;
if (!existsSync(dir)) {
  console.log('SKIP  corpus missing (' + dir + '). Set AIRL_PLF_DIR to the p6-layout spec. CI skips this.');
} else {
  const corpus = join(dir, 'corpus');
  const one = (name) => layoutFromPlf(parsePlf(readFileSync(join(corpus, name))));
  const classic = layoutPatchFromPlf(one('VP_ACT_420_Classic-Schedule-Layout.txt'));
  eq(classic.gantt.barColors, { actual: '#0000FF', normal: '#80FF80', critical: '#FF0000', milestone: '#000000', summary: '#000000' }, 'Classic Schedule imports its five bar colours');
  eq(classic.gantt.timescale, { major: 'quarter', minor: 'month' }, 'Classic Schedule imports its two timescale rows');
  eq(classic.gantt.showCompared, false, 'Classic Schedule hides the baseline bar (Primary Baseline hide Y)');
  const ev = layoutPatchFromPlf(one('VP_ACT_122_Earned-Value-Analysis.txt'));
  eq([ev.gantt.barColors.baseline, ev.gantt.showCompared], ['#FFFF00', true], 'Earned Value Analysis shows its yellow baseline');
  eq(ev.gantt.timescale, { major: 'quarter', minor: 'month' }, 'Earned Value Analysis imports its two timescale rows');
  const files = readdirSync(corpus).filter(f => /^VP_ACT_.*\.txt$/.test(f)).sort();
  let good = 0;
  for (const f of files) {
    const raw = readFileSync(join(corpus, f));
    const l = layoutFromPlf(parsePlf(raw));
    const p = layoutPatchFromPlf(l);
    const out = Buffer.from(plfFromLayout(l, { name: l.name, gantt: p.gantt, bottom: p.bottom, details: p.details }));
    if (out.equals(raw)) good++; else console.log('DIFF ' + f);
  }
  ok(files.length > 0 && good === files.length, 'every corpus activity layout round-trips with its bars and timescale (' + good + '/' + files.length + ')');
}

console.log(n + ' checks');
