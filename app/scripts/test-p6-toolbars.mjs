import { readFileSync } from 'node:fs';
// P6-style toolbars of the All toolbars mode: the 20 bars, their order, button order and default visibility equal the catalogue (fixture), every command has
// its own colour icon, every enabled button runs a real action, a disabled one says why, a shown shortcut is really bound, the old test ids stay.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { styleBars, styleOf, tbOn, allToolbars } from '../src/workspace/logic/styleBars.js';
import { P6_BARS } from '../src/workspace/logic/p6Toolbars.js';
import { P6_ICONS, p6IconOf } from '../src/workspace/logic/p6Icons.js';
import { AREAS } from '../src/analysis/context.js';
import { CALC } from '../src/workspace/logic/menuBar.js';
import { buildCommands } from '../src/workspace/logic/commands.js';
import { readRibbon, setRibbon } from '../src/workspace/logic/ribbonPref.js';
import { loadFeatures } from './lib-workspace.mjs';
import { TABLES, tr, loadTable } from '../src/i18n/index.js';
await loadTable('id'); // the Indonesian table loads on demand (bundle plan step 2)
import '../src/i18n/ws/register.js';

const fix = JSON.parse(fs.readFileSync(new URL('./fixtures/p6-toolbars.json', import.meta.url), 'utf8'));
const features = new Map((await loadFeatures()).map(f => [f.d.id, f.d]));
const ctx = { t: tr, features, nameOf: (id) => (features.get(id) || { name: id }).name, role: 'admin', tab: 'gantt', sub: {}, focusKey: 'x', fillCell: true };
const all = styleBars('plan', ctx, {}, true), p6 = all.filter(b => b.style === 'p6');
const items = p6.flatMap(b => b.c.items), rp = { off: [] };
const en = (b) => b.c.label;

// the 20 bars, same captions, same order, same buttons in the same order, the same ones on by default
assert.equal(p6.length, 20, '20 toolbars');
assert.deepEqual(p6.map(en), fix.toolbars.map(t => t.toolbar), 'P6 order and captions');
fix.toolbars.forEach((t, i) => {
  assert.deepEqual(p6[i].c.items.map(x => x.label), t.commands.map(c => c.label), t.toolbar + ': button order');
  assert.deepEqual(p6[i].c.items.map(x => tbOn(rp, p6[i].id, x)), t.commands.map(c => c.default_visible), t.toolbar + ': default visibility');
});
assert.equal(items.length, 187, '187 commands');
assert.equal(P6_BARS.length, 20);
// the coloured twins of the stroke glyphs (shell/glyphs.jsx COLOUR): every one draws and no shape argument is missing
const twins = Object.keys(P6_ICONS).filter(k => k.startsWith('g-'));
assert.equal(twins.length, 31, '31 coloured glyph twins');
for (const k of twins) assert.ok(/<(path|rect|circle)/.test(P6_ICONS[k]) && !/undefined|NaN/.test(P6_ICONS[k]), k + ' draws cleanly');
const glyphSrc = readFileSync(new URL('../src/workspace/shell/glyphs.jsx', import.meta.url), 'utf8');
const colourBlock = glyphSrc.slice(glyphSrc.indexOf('const COLOUR'), glyphSrc.indexOf('};', glyphSrc.indexOf('const COLOUR')));
for (const [, id] of colourBlock.matchAll(/: '([a-z0-9-]+)'/g)) assert.ok(P6_ICONS[id], 'COLOUR target ' + id + ' exists');

// one icon per command: hand-written shapes on the 24 grid, no bitmap, no resource name
for (const [k, svg] of Object.entries(P6_ICONS)) {
  assert.ok(svg.length > 20 && !/<image|data:|href|16X16|imglib/i.test(svg), 'icon ' + k + ' is plain vector');
  assert.ok(svg.match(/<[a-z]+[^>]*>/g).every(t => /^<(path|rect|circle)\b[^<]*\/>$/.test(t)), 'icon ' + k + ' uses shapes only');
  assert.ok(/(fill|stroke)="#/.test(svg), 'icon ' + k + ' has colour');
}
items.forEach(i => assert.ok(P6_ICONS[i.icon.replace(/^p6:/, '')], 'icon for ' + i.label));
const shown = new Set(p6.flatMap(b => b.c.items.filter(i => !i.disabled).map(i => i.icon)));
assert.ok(shown.size > 100, 'not one icon for all: ' + shown.size);
assert.equal(p6IconOf({ key: 'calc:cpm' }), 'p6:' + items.find(i => i.label === 'Schedule ...').icon.replace(/^p6:/, ''), 'an existing button with the same meaning draws the same icon');
assert.equal(p6IconOf({ spec: 'calc:cpm', key: 'sp:schedule:calculate' }), p6IconOf({ key: 'calc:cpm' }), 'other style bars too');
assert.equal(p6IconOf({ key: 'nothing' }), undefined);

// every enabled button runs a real action; a disabled one says why and has no action to run
const src = fs.readFileSync(new URL('../src/workspace/shell/barActions.js', import.meta.url), 'utf8');
const cmds = new Map(buildCommands({ app: { state: {} }, features: [], views: [], role: 'admin' }).map(c => [c.id, c]));
const TABS = ['projects', 'dash', 'data', 'gantt', 'sim', 'timecost', 'assurance', 'forensics', 'drag', 'valid', 'risk', 'agent', 'models', 'how', 'reports', 'planlab'];
const real = (a, m) => {
  assert.ok(src.includes("case '" + a.do + "'"), m + ': runAct knows ' + a.do);
  if (a.do === 'open') assert.ok(features.has(a.id), m + ': feature ' + a.id);
  if (a.do === 'cmd') assert.ok(cmds.get(a.id) && cmds.get(a.id).run, m + ': command ' + a.id);
  if (a.do === 'tab') assert.ok(TABS.includes(a.tab), m + ': tab ' + a.tab);
  if (a.do === 'sub') assert.ok(AREAS[a.tab].subs.some(s => s.key === a.sub), m + ': sub ' + a.sub);
  if (a.do === 'calc') assert.ok(CALC.some(c => c[0] === a.cmd), m + ': calc ' + a.cmd);
  if (a.do === 'gantt-view') assert.ok(['act', 'tl', 'res', 'mat'].includes(a.view), m);
};
const on = items.filter(i => !i.disabled), off = items.filter(i => i.disabled);
on.forEach(i => real(i.act, i.label));
off.forEach(i => { assert.ok(i.reason, i.label + ': says why'); assert.ok(!i.act, i.label + ': no action behind a disabled button'); });
all.filter(b => b.style !== 'p6').flatMap(b => b.c.items).forEach(i => { if (!i.disabled) real(i.act, i.label); });
assert.ok(on.length > 110, 'mapped: ' + on.length);

// a shortcut shows only where Solvarium binds that key to the same command
for (const i of items.filter(x => x.hint)) {
  const id = i.act.do === 'calc' ? i.act.cmd : i.act.id, c = cmds.get(id);
  assert.ok(c && c.keys.includes(i.hint), i.label + ': ' + i.hint + ' is bound');
  assert.ok(i.tip.includes(i.hint), i.label + ': shortcut in the tooltip');
}
assert.deepEqual(items.filter(x => x.hint).map(x => x.hint).sort(), ['Ctrl+A', 'Ctrl+F', 'Ctrl+O', 'Ctrl+P', 'Ctrl+Z', 'F3', 'F9'], 'the seven shared keys');

// ids stay unique, nothing of the old set is lost, labels are translated rows
const bars = all.flatMap(b => b.c.items);
assert.equal(new Set(bars.map(i => i.testid)).size, bars.length, 'test ids unique');
assert.equal(new Set(bars.map(i => i.key)).size, bars.length, 'keys unique');
const ids = new Set(bars.map(i => i.testid));
assert.deepEqual(fix.oldTestids.filter(x => !ids.has(x)), [], 'every old P6 button test id stays');
const keys = new Set([...p6.map(b => b.c.labelKey), ...items.map(i => i.labelKey)]);
for (const k of keys) { assert.equal(typeof TABLES.en[k], 'string', 'en row ' + k); assert.equal(typeof TABLES.id[k], 'string', 'id row ' + k); }
assert.ok(TABLES.en['ws.rb.p6_na'], 'the not available message');

// Add or remove buttons: flipping a default-off button shows it, flipping a default-on one hides it, Reset empties the list
const dark = p6[0].c.items.find(i => i.dOff), lit = p6[0].c.items.find(i => !i.dOff), k = (i) => p6[0].id + '|' + i.key;
assert.equal(tbOn({ off: [k(dark)] }, p6[0].id, dark), true); assert.equal(tbOn({ off: [k(lit)] }, p6[0].id, lit), false);
const mem = { v: null, getItem() { return this.v; }, setItem(_, x) { this.v = x; } };
const many = Array.from({ length: 187 }, (_, n) => 'p6.x|' + n);
setRibbon({ off: many }, mem);
assert.equal(readRibbon(mem).off.length, 187, 'every button can be flipped');

// All toolbars: the 20 first, the Solvarium toolbars after; a command a lit P6 button runs leaves them, a dark P6 button leaves it where it was, an empty bar goes
const rest = [{ id: 'edit', gid: 'schedule', c: { id: 'edit', label: 'Edit', items: [{ key: 'cmd:insert-row' }, { key: 'cmd:link-selected' }, { key: 'undo', special: 'undo' }] } }, { id: 'x.y', gid: 'plan', c: { id: 'y', label: 'Only', items: [{ key: 'tab:projects' }, { key: 'cmd:link-selected' }] } }];
const out = allToolbars(p6, rest, { off: [] });
assert.deepEqual(out.slice(0, 20).map(en), fix.toolbars.map(t => t.toolbar), 'the 20 first');
assert.equal(out.length, 21, 'an empty toolbar leaves');
assert.deepEqual(out[20].c.items.map(i => i.key), ['cmd:link-selected', 'undo'], 'only what P6 does not show stays');
assert.notEqual(out[20].c.label, 'Edit', 'a Solvarium toolbar never reads as a P6 one');

// the group tabs: Maintain off shows the bars of the open group, default-off buttons stay off
const sched = styleBars('schedule', ctx, {}, false);
assert.ok(sched.length && sched.every(b => b.gid === 'schedule') && sched.some(b => b.c.label === 'Edit'), 'group mode');
assert.equal(styleOf({ id: 'edit' }), 'airl', 'the Solvarium Edit toolbar is its own family');
console.log('p6 toolbars ok:', p6.length, 'toolbars,', items.length, 'commands,', on.length, 'mapped,', off.length, 'disabled,', new Set(Object.values(P6_ICONS)).size, 'icons');
