// Spider Mode keys and prompts (PRD SM-005, SM-007; decisions S5, S6). Run: npm run test:spidermode-keys
// Each clash key the repo knows behaves as S6 in Spider Mode, nothing changes in Solvarium or P6 mode, reserved keys keep their alternates
// and show them in the menus, and Alt+F asks "Cancel previous filter?" when a filter is in force.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as SK from '../src/workspace/spidermode/keys.js';
import { composeBar, solvariumItems } from '../src/workspace/spidermode/bar.ts';
import * as M from '../src/workspace/logic/modes.js';
import * as P from '../src/workspace/logic/panels.js';
import { SPIDER_ROWS, buildCommands } from '../src/workspace/logic/commands.js';
import { isBrowserKey, SHELL_KEYS } from '../src/workspace/logic/keys.js';
import { buildMenuBar } from '../src/workspace/logic/menuBar.ts';
import { loadFeatures } from './lib-workspace.mjs';
import WS from '../src/i18n/ws/index.ts';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const mem = () => { const s = new Map(); return { getItem: (k) => (s.has(k) ? s.get(k) : null), setItem: (k, v) => s.set(k, String(v)), removeItem: (k) => s.delete(k) }; };
const store = P.createPanels(mem(), 'keys-user');
M.bindModeStore(() => store);

// key events as the browser sends them (code picks the letter / digit under Alt)
const ev = (combo, target = null) => {
  const parts = combo.split('+'), k = parts.pop();
  const code = /^[A-Z]$/.test(k) ? 'Key' + k : /^[0-9]$/.test(k) ? 'Digit' + k : k;
  return { key: k.length === 1 ? k.toLowerCase() : k, code, ctrlKey: parts.includes('Ctrl'), altKey: parts.includes('Alt'), shiftKey: parts.includes('Shift'), metaKey: false, target };
};
const run = (combo, target) => SK.spiderKey(ev(combo, target));

// ---- Solvarium and P6 mode are unchanged
for (const mode of ['solvarium', 'p6']) {
  M.setMode(mode);
  ok(Object.keys(SK.SPIDER_KEYS).every(k => run(k) === null && !SK.spiderOwnsEvent(ev(k))), mode + ' mode: no Spider key is taken');
}

// ---- Spider Mode: the S6 clash keys
M.setMode('spider');
eq(run('Alt+I'), 'filter-invert', 'Alt+I: Spider wins (Filter > Invert) over the Context inspector');
eq(run('F2'), 'edit-cell', 'F2: Spider wins (edit the cell) over the Project Window');
eq(run('Alt+R'), 'formulas', 'Alt+R: Spider wins (Formulas) over User fields and formulas');
eq(run('Ctrl+D'), 'duplicate', 'Ctrl+D: Spider wins (Duplicate) over Fill');
eq(run('Ctrl+Alt+I'), null, 'Ctrl+Alt+I: left to Solvarium, where it is already Invert filter');
eq(run('Alt+X'), 'close-project', 'Alt+X = Close project (S6)');
eq([1, 5, 9].map(d => run('Shift+Alt+' + d)), ['wbs-level-sel-1', 'wbs-level-sel-5', 'wbs-level-sel-9'], 'Shift+Alt+1..9: level N of the selected phase (the Spider scheme keys)');
eq(run('Alt+F'), 'filter', 'Alt+F: Filter, behind the prompt');
ok(SK.spiderOwnsEvent(ev('Alt+I')) && !SK.spiderOwnsEvent(ev('Ctrl+S')), 'spiderOwnsEvent names exactly the keys the bar runs');
const input = { tagName: 'INPUT', type: 'text' };
ok(['Alt+I', 'F2', 'Ctrl+D', 'Alt+X'].every(k => run(k, input) === null), 'never while a text field has the focus');
ok(run('Alt+I', { tagName: 'INPUT', type: 'checkbox' }) === 'filter-invert', 'a checkbox is not typing');

// every command exists, the evidence row says Spider owns that key
const cmds = new Map(buildCommands({ app: null, features: [], views: [], role: 'planner' }).map(c => [c.id, c]));
ok(Object.values(SK.SPIDER_KEYS).every(id => cmds.has(id) && typeof cmds.get(id).run === 'function'), 'every Spider key runs a registry command (enabled check and reason through runAct cmd)');
for (const [k, id] of [['Alt+I', 'filter-invert'], ['F2', 'edit-cell'], ['Alt+R', 'formulas'], ['Ctrl+D', 'duplicate'], ['Alt+F', 'filter']]) ok(SPIDER_ROWS.some(r => r.keys.includes(k) && r.cmds.includes(id)), k + ' -> ' + id + ' is on the Spider 17.6 sheet');

// the Solvarium side of each clash: the key it keeps, shown on the Solvarium menu
const feats = (await loadFeatures()).map(x => x.d), features = new Map(feats.map(f => [f.id, f]));
eq(features.get('U04').hotkey, 'Alt+I', 'Solvarium: Alt+I is the Context inspector');
eq(features.get('F49').hotkey, 'Alt+R', 'Solvarium: Alt+R is User fields and formulas');
ok(SHELL_KEYS.some(k => k.combo === 'F2' && k.label === 'Project Window'), 'Solvarium: F2 is the Project Window');
ok(/fillDown', hotkey: 'Ctrl\+D'/.test(read('../src/workspace/logic/ganttEdit.js')), 'Solvarium: Ctrl+D fills on the Gantt');
const solv = solvariumItems((k) => k);
eq(solv.map(i => [i.key, i.hint || '']), [['sp-mode', ''], ['sp-solv-insp', 'Alt+I'], ['sp-solv-pw', 'F2'], ['sp-solv-f49', 'Alt+R'], ['sp-solv-fill', 'Ctrl+D']], 'the Solvarium menu: Mode, then each shadowed command with its Solvarium key');
eq(solv.slice(1).map(i => i.act), [{ do: 'panel', sec: 'insp' }, { do: 'open', id: 'U01' }, { do: 'open', id: 'F49' }, { do: 'fill-down' }], 'and each still runs its command');
ok(solv[1].sep && !solv[2].sep, 'one separator after Mode');

// ---- browser-reserved Spider keys: not taken, the alternate shows in the menus
for (const k of ['F5', 'Ctrl+W', 'Ctrl+Shift+W', 'Ctrl+N', 'Ctrl+F5', 'Ctrl+Shift+I']) eq(run(k), null, k + ': the browser keeps it');
ok(['F5', 'Ctrl+W', 'Ctrl+Shift+W', 'Ctrl+N', 'Ctrl+F5'].every(isBrowserKey), 'the five are on the browser-reserved list');
const altOf = (k) => { const r = SPIDER_ROWS.find(x => x.keys.includes(k)); return r.status === 'alt' ? r.alt[r.keys.indexOf(k)] || r.alt[0] : r.keys.find(x => x !== k); };
for (const k of ['F5', 'Ctrl+W', 'Ctrl+Shift+W', 'Ctrl+N', 'Ctrl+F5']) eq(SK.altHint(k), altOf(k), k + ' shows ' + altOf(k) + ' (the sheet\'s alternate)');
eq(SK.altHint('Ctrl+Shift+I'), '', 'Ctrl+Shift+I has no alternate to show');
eq([SK.altHint('F9'), SK.altHint(''), SK.altHint(undefined)], ['F9', '', undefined], 'other hints stay');
const ctx = { t: (k) => k, features, nameOf: (id) => id, role: 'admin', tab: 'gantt', canUndo: true, canRedo: false, windows: [], panels: {} }, groups = buildMenuBar(ctx);
const maxSolv = groups.find(g => g.id === 'view').items.find(i => i.key === 'max'), maxSp = composeBar(groups, 'gantt-act', ctx).find(g => g.id === 'view').items.find(i => i.key === 'max');
eq([maxSolv.hint, maxSp.hint], ['F5', 'Alt+Shift+Enter'], 'View > Maximise: F5 in the Solvarium menus, its alternate in Spider Mode');
const anyReserved = (items) => items.some(i => ['F5', 'Ctrl+W', 'Ctrl+Shift+W', 'Ctrl+N', 'Ctrl+F5'].includes(i.hint) || (i.sub && anyReserved(i.sub)));
ok(!composeBar(groups, 'gantt-act', ctx).some(g => anyReserved(g.items)), 'no Spider menu shows a key the browser keeps');

// ---- SM-007: "Cancel previous filter?"
eq(WS.en[SK.ASK.filter], 'Cancel previous filter?', "Spider's own prompt text");
ok(WS.id[SK.ASK.filter], 'and its Indonesian text');
eq([SK.filterOn({}), SK.filterOn(null), SK.filterOn({ focus: null, openFilter: 'none', filterRes: '' })], [false, false, false], 'no filter in force');
eq([SK.filterOn({ focus: { ids: ['A1'], label: 'x' } }), SK.filterOn({ focus: { ids: [] } }), SK.filterOn({ focus: ['A1'] }), SK.filterOn({ openFilter: 'open' }), SK.filterOn({ filterRes: 'R1' })], [true, false, false, true, true], 'a focus filter (showInGantt shape), an open filter or a resource filter is in force; junk is not');
ok(!SK.filterOn({ ...{ focus: { ids: ['A1'] }, openFilter: 'open', filterRes: 'R1', invertFilter: true }, ...SK.NO_FILTER }), 'Yes cancels every part of it');
const bar = read('../src/workspace/spidermode/Bar.tsx'), ask = read('../src/workspace/spidermode/Ask.tsx');
ok(/if \(id === 'filter' && filterOn\(appRef\.current\.state\.gantt\)\) \{ setAsk\('filter'\); return; \}/.test(bar), 'Alt+F with a filter in force asks first');
ok(/if \(yes\) app\.setState\(\(?s(?:: any)?\)? => \(\{ gantt: \{ \.\.\.\(s\.gantt \|\| \{\}\), \.\.\.NO_FILTER \} \}\)\);\s*runAct\(app, \{ do: 'cmd', id: 'filter' \}\);/.test(bar), 'Yes cancels the filter, No keeps it; both then open Filter');
ok(/runAct\(appRef\.current, \{ do: 'cmd', id \}\)/.test(bar), 'a Spider key runs through the registry (a command that cannot run says why, S5)');
ok(/role="dialog" aria-modal="true"/.test(ask) && /useDialog\(!!(?:ASK\[what\]|promptKey), \(\) => onAnswer\(false\)\)/.test(ask) && /data-default="true"/.test(ask), 'the prompt is a modal dialog; Esc is No; Yes is the default');
ok(/if \(spiderOwnsEvent\(e\)\) return;/.test(read('../src/workspace/quick/QuickCore.jsx')), 'the Solvarium dispatcher leaves Spider keys to the bar');
for (const k of ['ws.spmode.p_title', 'ws.spmode.yes', 'ws.spmode.no', 'ws.spmode.m_insp', 'ws.spmode.m_pw', 'ws.spmode.m_f49', 'ws.spmode.m_fill']) ok(WS.en[k] && WS.id[k], 'string ' + k + ' in en and id');

M.setMode('solvarium');
console.log('test-spidermode-keys: ' + n + ' checks passed (clash keys from the repo: Alt+I, Ctrl+Alt+I, Ctrl+D, F2, Alt+R, Alt+X + 6 reserved; 3 of the 15 wait for solvarium-gap.md)');
