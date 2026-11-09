// P6 Mode wave M5: Tools and Admin (PM-015, PM-016), the prompts (PM-022) and the rest of the P6 keys (PM-020).
// Usage: node scripts/test-p6mode-m5.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MENUS } from '../src/workspace/p6mode/menu.js';
import { ACTIONS } from '../src/workspace/p6mode/actions.js';
import { keyOf } from '../src/workspace/p6mode/mechanics.js';
import { toContextMenuItems } from '../src/workspace/p6mode/menuItems.js';
import { runP6Key, p6OwnsEvent } from '../src/workspace/p6mode/keys.js';
import { setMode } from '../src/workspace/logic/modes.js';
import { promptOf } from '../src/workspace/p6bp/prompts.js';
import { layoutOpenDecision } from '../src/workspace/logic/layoutPresets.js';
import p6bp11 from '../src/i18n/ws/p6bp11.js';

let checks = 0;
const ok = (c, msg) => { assert.ok(c, msg); checks++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; };
const leavesOf = (name) => {
  const out = [];
  const walk = (items, path) => items.forEach(n => (n.kids && n.kids.length ? walk(n.kids, [...path, n.cap]) : out.push({ n, path })));
  walk(MENUS.find(m => m.name === name).items, [name]);
  return out;
};

console.log('--- Tools (PM-015) ---');
const tools = leavesOf('Tools');
const tw = tools.filter(r => ACTIONS[keyOf(r.n, r.path)]);
console.log(`Tools: ${tools.length} leaves, ${tw.length} wired`);
eq(tw.length, 17, 'Tools: 17 of 24 leaves wired');
const tGrey = tools.filter(r => !ACTIONS[keyOf(r.n, r.path)]).map(r => r.n.cap);
eq(tGrey.sort(), ['All Projects', 'Disable Auto-Reorganize', 'Job Services...', 'Open Projects', 'Schedule Comparison', 'Top Down Estimation...', 'Visualizer'].sort(), 'Tools grey rows: no Solvarium equivalent, or a separate P6 program');

// Schedule / Level run the engine through the app calculation path (barActions 'calc' -> F10Window shellCalc), never engine.js
const calcRun = async (id) => {
  const p = ACTIONS[id]({ project: { activities: [] }, state: {}, wsRole: () => 'planner', wsApi: () => ({}) });
  ok(p && typeof p.then === 'function', `${id} starts the calculation path`);
  const err = await p.then(() => null, e => e);
  ok(err && /F10Window\.jsx/.test(String(err.message || err)), `${id} loads the F10 calculation window (shellCalc)`);
};
await calcRun('mnuToolsScheduling');
await calcRun('mnuToolsResourceLeveling');
await calcRun('p6RecalcCosts');
eq(ACTIONS.mnuToolsScheduling({ state: {} }), null, 'Schedule with no project does nothing');
eq(ACTIONS.mnuToolsScheduling({ project: {}, state: {}, wsRole: () => 'viewer' }), null, 'a viewer cannot schedule (the calc guard)');
eq(ACTIONS.mnuToolsScheduling(null), null, 'Schedule guards a missing app');
const ba = readFileSync(new URL('../src/workspace/shell/barActions.js', import.meta.url), 'utf8');
ok(/case 'calc':[^\n]*\n[^\n]*shellCalc\(app\.wsApi\(\), act\.cmd/.test(ba), "barActions 'calc' goes through F10Window shellCalc");
const toolsSrc = readFileSync(new URL('../src/workspace/p6mode/actionsTools.js', import.meta.url), 'utf8');
ok(!/engine/.test(toolsSrc.replace(/\/\/[^\n]*/g, '')), 'actionsTools never imports the engine');

const opened = [];
const app = { project: { activities: [] }, state: { tab: 'gantt' }, wsOpen: (id) => opened.push(id), setState() {} };
const T = toContextMenuItems(MENUS.find(m => m.name === 'Tools').items, 'A', app, () => {});
const row = (label) => T.find(it => it.label === label);
row('Monitor Thresholds...').run(); eq(opened.pop(), 'F52', 'Monitor Thresholds opens Signals & indicators (F52), as the P6 Tools toolbar does');
row('Schedule Check...').run(); eq(opened.pop(), 'F85', 'Schedule Check... (no P6 id) opens the health checks');
eq(row('Recalculate Resource Costs...').disabled, false, 'Recalculate Resource Costs is wired');
eq(row('Schedule ...').hint, 'F9', 'Schedule shows F9');
eq(row('Level Resources...').hint, 'Shift+F9', 'Level shows Shift+F9');

console.log('--- Admin (PM-016) ---');
const admin = leavesOf('Admin');
eq(admin.filter(r => ACTIONS[keyOf(r.n, r.path)]).length, 3, 'Admin: 3 of 4 wired');
const fin = toContextMenuItems(MENUS.find(m => m.name === 'Admin').items, 'A', app, () => {}).find(it => it.label.startsWith('Financial'));
eq(fin.disabled, true, 'Financial Period Templates stays grey (no calendar editor)');
ok(fin.reason, 'and says why');

console.log('--- Keys (PM-020) ---');
const bag = { header: { mode: 'p6' } };
const { bindModeStore } = await import('../src/workspace/logic/modes.js');
bindModeStore(() => ({ get: (k) => bag[k], patch: (k, p) => { bag[k] = { ...bag[k], ...p }; } }));
setMode('p6');
const ev = (o) => ({ altKey: false, ctrlKey: false, shiftKey: false, metaKey: false, key: '', ...o });
let ran = [];
const keyApp = { state: {}, wsOpen: (id) => ran.push(id) };
for (const [e, name] of [[ev({ key: 'F9' }), 'F9'], [ev({ key: 'F9', shiftKey: true }), 'Shift+F9'], [ev({ key: 'F1', altKey: true }), 'Alt+F1'], [ev({ key: 'F12', shiftKey: true }), 'Shift+F12']]) {
  eq(p6OwnsEvent(e), true, `${name} belongs to P6 in P6 Mode`);
  eq(runP6Key(e, keyApp), true, `${name} is claimed`);
}
eq(ran.length, 0, 'with no project F9 / Shift+F9 run nothing; Alt+F1 / Shift+F12 rows are grey');
setMode('solvarium');
eq(p6OwnsEvent(ev({ key: 'F9' })), false, 'F9 stays Solvarium outside P6 Mode');
eq(p6OwnsEvent(ev({ key: 'F9', ctrlKey: true })), false, 'Ctrl+F9 (Solvarium levelling) is not a P6 key');
const bar = readFileSync(new URL('../src/workspace/p6mode/Bar.jsx', import.meta.url), 'utf8');
ok(/if \(map\[k\] != null\) \{[\s\S]*?return;\n\s*\}\n\s*\}/.test(bar), 'an Alt key that opens no menu (Alt+F1) reaches the P6 keys');

console.log('--- Prompts (PM-022) ---');
eq(promptOf('p6.closeAll').def, 'no', 'Close All: default No');
eq(promptOf('p6.resetToolbars').def, 'no', 'Reset the Toolbars: default No');
eq(p6bp11.en['ws.p6bp11.prompt'], 'Would you like to save the changes to this layout?', 'Open Layout: the P6BP-305 save question is P6\'s text');
eq([layoutOpenDecision(true, 'yes'), layoutOpenDecision(true, 'no'), layoutOpenDecision(true, 'cancel'), layoutOpenDecision(false)], ['save', 'discard', 'keep', 'open'], 'Open Layout: Yes saves, No discards, Cancel keeps, a clean layout opens at once');
const viewSrc = readFileSync(new URL('../src/workspace/p6mode/actionsView.js', import.meta.url), 'utf8');
ok(/dxBarButtonLayoutOpen: act\(\{ do: 'layout-open' \}\)/.test(viewSrc), 'View > Layout > Open runs the layout flow that asks it');

console.log(`\ntest-p6mode-m5: ${checks} checks passed`);
