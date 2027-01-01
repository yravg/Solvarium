// Workspace quick access (cluster w3: F28 command palette + hotkeys, U06 quick access, U07 drag and drop, U08 multi-project, U09 presets,
// U12 discoverability): pure logic in node. Hand-computed expectations; scheduling numbers cross-checked against the engine's CPM.
// Run: npm run test:ws-w3
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import * as K from '../src/workspace/logic/keys.js';
import * as S from '../src/workspace/logic/selectionOps.js';
import * as H from '../src/workspace/logic/history.ts';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createQuick, FOCUS_KEY, CHROME_KEY } from '../src/workspace/logic/quick.js';
import * as C from '../src/workspace/logic/commands.js';
import '../src/i18n/ws/registerLate.ts'; // the late shell strings the app loads right after start (bundle plan step 2): command reasons read them
import { defineFeature } from '../src/workspace/registry.js';
import ws from '../src/i18n/ws/w3.ts';
import '../src/i18n/ws/w3reg.ts'; // the w3 strings are a lazy table: register them like the app does

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const memStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; }, _m: m }; };
globalThis.localStorage = memStore();

// a small project on the construction demo's calendars and resources:  A(2) -> B(3) -> C(4),  A -> D(1)
const p0 = E.buildConstruction();
const act = (id, name, dur, preds, wbs, req = {}) => ({ id, name, dur, preds: preds.map(x => ({ id: x, type: 'FS', lag: 0 })), req, crash: null, cal: 'wd5', wbs });
const P = { ...p0, activities: [act('A', 'Alpha', 2, [], 'Ph1'), act('B', 'Bravo', 3, ['A'], 'Ph1', { LAB: 3 }), act('C', 'Charlie', 4, ['B'], 'Ph2'), act('D', 'Delta', 1, ['A'], 'Ph2', { LAB: 2 })] };
const wd = (p) => E.solveCPM(p).makespanWd;
eq(wd(P), 9, 'base: A2 + B3 + C4 = 9 working days');

// ---------- keys ----------
{
  eq(K.canon('ctrl+shift+p'), 'Ctrl+Shift+P', 'canon: case and order');
  eq(K.canon('Shift+Ctrl+K'), 'Ctrl+Shift+K', 'canon: modifier order is Ctrl, Alt, Shift');
  eq(K.canon('f9'), 'F9', 'canon: function key');
  eq(K.canon('Ctrl++'), 'Ctrl+Plus', 'canon: Ctrl and plus');
  eq(K.canon('Shift+/'), '?', 'canon: Shift+/ is the question mark');
  eq(K.canon('Delete'), 'Del', 'canon: Delete is Del');
  eq(K.canon('Ctrl'), '', 'a bare modifier is not a combo');
  eq(K.canon(''), '', 'empty');
  eq(K.canon('Option+Cmd+a'), 'Ctrl+Alt+A', 'canon: Cmd is Ctrl, Option is Alt');
  eq(K.fromEvent({ key: 'P', ctrlKey: true, shiftKey: true }), 'Ctrl+Shift+P', 'event: Ctrl+Shift+P');
  eq(K.fromEvent({ key: '?', shiftKey: true }), '?', 'event: ? carries its own shift');
  eq(K.fromEvent({ key: 'F9' }), 'F9', 'event: F9');
  eq(K.fromEvent({ key: '¡', altKey: true, code: 'Digit1' }), 'Alt+1', 'event: Alt+digit reads the physical key');
  eq(K.fromEvent({ key: 's', metaKey: true }, 'mac'), 'Ctrl+S', 'event: Cmd is Ctrl on a Mac');
  eq(K.fromEvent({ key: 's', metaKey: true }, 'win'), 'Meta+S', 'event: Meta stays Meta elsewhere');
  eq(K.fromEvent({ key: 'Control', ctrlKey: true }), '', 'event: a lone modifier press is nothing');
  eq(K.fromEvent({ key: '+', ctrlKey: true, shiftKey: true }), 'Ctrl+Plus', 'event: Ctrl+Shift++ is Ctrl+Plus');
  eq(K.fromEvent({ key: 'Escape' }), 'Esc', 'event: Esc');
  eq(K.fromEvent({ key: 'ArrowLeft', altKey: true }), 'Alt+Left', 'event: Alt+Left');
  eq(K.fromEvent({ key: 'Backspace', altKey: true }), 'Alt+BkSp', 'event: Alt+Backspace');
  eq(K.fromEvent({ key: 'E', altKey: true, shiftKey: true, code: 'KeyE' }), 'Alt+Shift+E', 'event: Alt+Shift+E');
  eq(K.formatCombo('Ctrl+Plus'), 'Ctrl++', 'format: plus');
  eq(K.formatCombo('Ctrl+Alt+S', 'mac'), 'Cmd+Opt+S', 'format: Mac names');
  ok(K.sameCombo('shift+ctrl+p', 'Ctrl+Shift+P'), 'sameCombo');
  ok(K.isTypingTarget({ tagName: 'INPUT', type: 'text' }) && !K.isTypingTarget({ tagName: 'INPUT', type: 'checkbox' }) && !K.isTypingTarget({ tagName: 'BUTTON' }) && K.isTypingTarget({ tagName: 'DIV', isContentEditable: true }), 'typing targets');
  ok(K.worksWhileTyping('F9') && K.worksWhileTyping('Ctrl+S') && !K.worksWhileTyping('Ctrl+C') && !K.worksWhileTyping('Del'), 'in a text field only F-keys, Ctrl+S, the palette and Esc still work');
  ok(K.isShellKey('F2') && K.isShellKey('Ctrl+Alt+3') && !K.isShellKey('F9'), 'the window host keys are known');
  ok(K.isBrowserKey('Ctrl+W') && !K.isBrowserKey('Ctrl+K'), 'browser-reserved keys');

  // user keymap
  const st = memStore(), km = K.createKeymap(st, 'ann');
  eq(km.custom('peaks'), null, 'no remap yet');
  km.set('peaks', 'ctrl+alt+p'); eq(km.custom('peaks'), ['Ctrl+Alt+P'], 'a remap is stored canonical');
  const km2 = K.createKeymap(st, 'ann'); eq(km2.custom('peaks'), ['Ctrl+Alt+P'], 'a remap survives a reload (per user)');
  eq(K.createKeymap(st, 'bob').count(), 0, 'another user has none');
  const dump = km.exportJson(); ok(JSON.parse(dump).v === 1, 'export is versioned JSON');
  km.reset('peaks'); eq(km.custom('peaks'), null, 'reset one');
  ok(km.importJson(dump).ok && km.custom('peaks')[0] === 'Ctrl+Alt+P', 'import restores');
  ok(!km.importJson('nope').ok && !km.importJson('{"v":2}').ok, 'import refuses non-keymaps');
  km.reset(); eq(km.count(), 0, 'reset all');
  ok(km.importJson(JSON.stringify({ v: 1, keys: { 'bad id!': ['F1'], good: ['f5', 'x+y+', ''] } })).count === 1 && JSON.stringify(km.custom('good')) === '["F5"]', 'import drops bad ids and bad combos');
}

// ---------- selection edits (hand-computed on P) ----------
{
  const r1 = S.addLink(P, 'C', 'A');
  ok(!r1.ok && r1.reason === 'loop' && r1.project === P, 'a link C -> A would close a loop: refused');
  ok(S.addLink(P, 'A', 'B').reason === 'exists' && S.addLink(P, 'B', 'A').reason === 'exists', 'an existing link in either direction is refused');
  ok(S.addLink(P, 'A', 'A').reason === 'same', 'no self link');
  const r2 = S.addLink(P, 'D', 'C');
  ok(r2.ok && r2.project.activities[2].preds.some(l => l.id === 'D') && wd(r2.project) === 9, 'D -> C: C waits for D too, finish unchanged at 9 wd');
  const lk = S.linkSelected(P, ['D', 'B']);
  ok(lk.changed === 1 && lk.project.activities[1].preds.map(l => l.id).join() === 'A,D', 'link selected chains D -> B');
  eq(wd(lk.project), 10, 'A2 + D1 + B3 + C4 = 10 wd after D -> B');
  ok(S.linkSelected(P, ['B']).changed === 0 && S.linkSelected(P, ['B']).note === 'needs2', 'link needs two activities');
  const lk3 = S.linkSelected(P, ['A', 'D', 'C']);
  ok(lk3.changed === 1 && lk3.skipped.length === 1 && lk3.skipped[0].reason === 'exists', 'A -> D exists (skipped), D -> C added');
  const un = S.unlinkSelected(P, ['A', 'B']);
  ok(un.changed === 1 && un.project.activities[1].preds.length === 0, 'unlink removes the link between two selected activities');
  eq(wd(un.project), 7, 'B no longer waits for A: B3 + C4 = 7 wd');
  ok(S.unlinkSelected(P, ['A', 'C']).note === 'nolinks', 'unlink with no link between');
  ok(S.removeLink(P, 'A', 'D').changed === 1 && S.removeLink(P, 'D', 'A').note === 'nolink', 'removeLink');
  const du = S.setDuration(P, ['B', 'C'], 5);
  ok(du.changed === 2 && du.project.activities[1].dur === 5 && du.project.activities[2].dur === 5, 'set duration on both');
  eq(wd(du.project), 12, 'A2 + B5 + C5 = 12 wd');
  ok(S.setDuration(P, ['B'], 3).note === 'same' && S.setDuration(P, ['B'], -1).note === 'baddur', 'same duration / bad duration');
  const dl = S.delaySelected(P, ['C'], 2);
  ok(dl.changed === 1 && dl.project.activities[2].preds[0].lag === 2, 'delay = extra lag on the incoming link');
  eq(wd(dl.project), 11, 'a 2 wd lag on B -> C: 9 + 2 = 11 wd');
  const da = S.delaySelected(P, ['A'], 2); // origin/main 7a63d431: a start activity carries its delay as a start constraint (SNET at day 2)
  ok(da.changed === 1 && da.project.activities[0].cstr && da.project.activities[0].cstr.type === 'SNET' && da.project.activities[0].cstr.day === 2, 'a start activity has no incoming link: the delay becomes an SNET constraint');
  ok(S.delaySelected(P, ['A'], 0).note === 'baddelay', 'a zero delay changes nothing');
  const as = S.assignResource(P, ['C'], 'EXC', 1);
  ok(as.changed === 1 && as.project.activities[2].req.EXC === 1, 'assign a resource');
  ok(S.assignResource(P, ['C'], 'NOPE', 1).note === 'badres', 'unknown resource');
  // new peak preview: B(LAB 3) and D(LAB 2) overlap on grid day 2 (both start after A): peak 5 of 8
  const cpm = E.solveCPM(P);
  eq(S.peakOf(P, cpm, 'LAB'), { peak: 5, cap: 8 }, 'peak LAB = 3 + 2 on the day B and D run together');
  eq(S.peakOf(S.assignResource(P, ['C'], 'LAB', 4).project, E.solveCPM(S.assignResource(P, ['C'], 'LAB', 4).project), 'LAB').peak, 5, 'C runs after B and D: still 5');
  const ins = S.insertAfter(P, 'B', 'New');
  ok(ins.changed === 1 && ins.project.activities.length === 5 && ins.project.activities[2].id === ins.id && ins.project.activities[2].preds[0].id === 'B', 'insert after B: new row follows B, FS from B');
  const rm = S.removeSelected(P, ['B']);
  ok(rm.changed === 1 && rm.project.activities.map(a => a.id).join() === 'A,C,D' && rm.project.activities[1].preds[0].id === 'A', 'delete B bridges A -> C');
  eq(wd(rm.project), 6, 'A2 + C4 = 6 wd after B is deleted');
  ok(S.removeSelected(P, ['Z']).note === 'none', 'delete of an unknown id');
  const one = { ...P, activities: [P.activities[0]] };
  ok(S.removeSelected(one, ['A']).note === 'last' && S.removeSelected(one, ['A']).changed === 0 && one.activities.length === 1, 'the last activity stays and says so');
  const dp = S.duplicateActivities(P, ['B']);
  ok(dp.ids.length === 1 && dp.project.activities[2].id === dp.ids[0] && dp.project.activities[2].name === 'Bravo (copy)' && dp.project.activities[2].preds[0].id === 'A' && dp.project.activities[2].req.LAB === 3, 'duplicate B: copy after B with the same predecessor and demand');
  const pst = S.pasteRows(rm.project, [P.activities[1]], 'A');
  ok(pst.changed === 1 && pst.project.activities[1].name === 'Bravo' && pst.project.activities[1].preds.map(l => l.id).join() === 'A' && pst.ids.length === 1, 'paste a cut row back after A, predecessor A kept');
  const onto = S.pasteRows(P, [P.activities.find(a => a.id === 'B')], 'C');
  ok(onto.project.activities.find(a => a.id === onto.ids[0]).wbs === 'Ph2', 'paste after a row in another phase takes that phase');
  ok(S.pasteRows(P, [], 'A').note === 'clipempty', 'paste with an empty clipboard');
  eq(S.sumDuration(P, ['B', 'C']), { n: 2, wd: 7 }, 'sum chip: 3 + 4 = 7 wd over 2 rows');
  eq(S.findMatches(P, 'ra'), ['B'], 'find in names: Bravo');
  eq(S.findMatches(P, 'a'), ['A', 'B', 'C', 'D'], 'find "a" hits every name');
  eq(S.findMatches(P, 'c', 'ids'), ['C'], 'find in ids only');
  const rp = S.replaceNames(P, 'ALPHA', 'First');
  ok(rp.changed === 1 && rp.project.activities[0].name === 'First', 'replace is case-insensitive');
  ok(S.replaceNames(P, 'zzz', 'x').note === 'nomatch' && S.replaceNames(P, '', 'x').note === 'empty', 'replace: no match / empty');
  eq(S.parseDateLoose('2024-08-15'), '2024-08-15', 'date ISO');
  eq(S.parseDateLoose('15-Aug-24'), '2024-08-15', 'date d-Mon-yy');
  eq(S.parseDateLoose('15 Aug 2024'), '2024-08-15', 'date d Mon yyyy');
  eq(S.parseDateLoose('15/08/2024'), '2024-08-15', 'date d/m/yyyy');
  ok(S.parseDateLoose('31-Feb-24') === null && S.parseDateLoose('hello') === null, 'bad dates');
  eq(S.dateToDay('2024-07-22', '2024-07-15'), 7, 'a week later is day 7');
  const g1 = S.gotoSearch(P, 'b', cpm, '2024-07-15');
  ok(g1[0].id === 'B' && g1[0].kind === 'id', 'go to: an exact id first');
  ok(S.gotoSearch(P, 'ch', cpm, '2024-07-15')[0].id === 'C', 'go to: name prefix');
  ok(S.gotoSearch(P, 'ph2', cpm, '2024-07-15').map(h => h.id).join() === 'C,D', 'go to: WBS name');
  // day 3 = 2024-07-18: B (2..5) and D (2..3: ends before day 3) -> B only; A and C not running
  eq(S.gotoSearch(P, '2024-07-18', cpm, '2024-07-15').map(h => h.id), ['B'], 'go to a date: the activities running that day');
}

// ---------- history ----------
{
  const h = H.createHistory(5);
  ok(h.push({ kind: 'tab', tab: 'gantt', label: 'Gantt' }) && h.push({ kind: 'act', tab: 'gantt', id: 'A7', label: 'A7' }) && h.push({ kind: 'tab', tab: 'data', label: 'Data' }), 'three steps');
  ok(!h.push({ kind: 'tab', tab: 'data', label: 'Data' }), 'the same step twice is one');
  ok(h.canBack() && !h.canForward(), 'at the end: back yes, forward no');
  eq(h.back().id, 'A7', 'back returns the previous step');
  ok(!h.push({ kind: 'act', tab: 'gantt', id: 'A7', label: 'A7' }), 'the restored step is not recorded again');
  ok(h.canForward() && h.forward().tab === 'data', 'forward returns to the later step');
  h.back(); h.push({ kind: 'tab', tab: 'dash', label: 'Dashboard' });
  ok(!h.canForward() && h.list().length === 3 && h.list()[2].tab === 'dash', 'a new step after back drops the forward steps');
  for (let i = 0; i < 8; i++) h.push({ kind: 'act', tab: 'gantt', id: 'X' + i, label: 'X' });
  ok(h.list().length === 5 && h.list()[4].now, 'the list keeps the last 5');
  eq(h.go(0).id, 'X3', 'go jumps to an entry (the oldest kept)');
}

// ---------- quick store ----------
{
  const q = createQuick(); let calls = 0; const off = q.subscribe(() => calls++);
  q.open('palette'); ok(q.get().open === 'palette' && calls === 1, 'open the palette');
  q.toggle('palette'); ok(q.get().open === null, 'toggle closes it');
  q.open('nonsense'); ok(q.get().open === null, 'unknown overlay ignored');
  q.menu({ x: 5, y: 6, items: [{ key: 'a' }] }); ok(q.get().menu.x === 5, 'context menu opens');
  q.open('goto'); ok(q.get().menu === null && q.get().open === 'goto', 'an overlay closes the context menu');
  q.close(); ok(q.get().open === null, 'close');
  q.focus(); ok(q.get().focusMode === true, 'focus mode on'); q.focus(false); ok(q.get().focusMode === false, 'off');
  q.chromeMin(); ok(q.get().chromeMin === true, 'title bar folded'); q.chromeMin(false); ok(q.get().chromeMin === false, 'title bar shown');
  q.find({ q: 'pil' }); ok(q.get().find.q === 'pil' && q.get().find.scope === 'both', 'find state merges');
  off(); const c0 = calls; q.open('find'); ok(calls === c0, 'unsubscribed');
  const st = memStore(), q1 = createQuick({ persist: true, storage: st });
  q1.focus(); q1.chromeMin();
  eq(st.getItem(FOCUS_KEY), '1', 'focus persists on');
  eq(st.getItem(CHROME_KEY), '1', 'title-bar fold persists on');
  const q2 = createQuick({ persist: true, storage: st });
  ok(q2.get().focusMode && q2.get().chromeMin, 'a new store reads the saved chrome flags');
  q2.focus(false); q2.chromeMin(false);
  eq(st.getItem(FOCUS_KEY), '0', 'focus off persists');
  const css = readFileSync(fileURLToPath(new URL('../src/workspace/quick/quick.css', import.meta.url)), 'utf8');
  ok(!/html\.ws-focus \.gtop,/.test(css), 'focus no longer hides the whole header (the tab row stays)');
  ok(/html\.ws-focus \.gt-row/.test(css), 'focus hides the title row');
  const extras = readFileSync(fileURLToPath(new URL('../src/workspace/quick/Extras.jsx', import.meta.url)), 'utf8');
  ok(!/wq-focus-pill/.test(extras) && /hdr-focus/.test(readFileSync(fileURLToPath(new URL('../src/workspace/ShellChrome.jsx', import.meta.url)), 'utf8')), 'Focus exit is the header button, not an overlay pill');
  ok(/html\.ws-focus \.wq-toprow/.test(css) && /html\.ws-focus \.home-mb,/.test(css) && /html\.ws-focus \.home-body > \.home-side/.test(css), 'focus hides the document row, the Home menu bar and the Home hub side menu');
  const ag = readFileSync(fileURLToPath(new URL('../src/views/AgentTab.tsx', import.meta.url)), 'utf8');
  ok(/fold=\{narrow \|\| focusFold\}/.test(ag) && (ag.match(/fold=\{narrow \|\| focusFold\}/g) || []).length === 2, 'Focus folds both Assist rails so the thread takes the width');
  const agCss = readFileSync(fileURLToPath(new URL('../src/views/agent-page.css', import.meta.url)), 'utf8');
  ok(/\.ag-page \.ag-send \.mention-editor \{[^}]*min-height: 72px/.test(agCss), 'the Assist page composer starts at three lines');
  ok(/html\.ws-focus \.ag-main > \.ag-bar \.ag-acts/.test(agCss) && /html\.ws-focus \.ag-main > \.ag-scen/.test(agCss), 'Focus hides Assist extras; Thread / Network stay');
}

// ---------- the command registry ----------
const FEATS = [
  defineFeature({ id: 'U01', name: 'Project Window', category: 'workspace', hotkey: 'F2', load: () => import('../src/workspace/registry.js') }),
  defineFeature({ id: 'F28', name: 'Command palette and hotkeys', category: 'workspace', hotkey: 'Ctrl+K', keywords: ['shortcut'], load: () => import('../src/workspace/registry.js') }),
  defineFeature({ id: 'F03', name: 'Calendars', category: 'plan', hotkey: 'Alt+Shift+K', minRole: 'planner', load: () => import('../src/workspace/registry.js') }),
  defineFeature({ id: 'F49', name: 'Notes', category: 'plan', state: 'gated', gate: { reason: 'needs the notes store' }, load: () => import('../src/workspace/registry.js') }),
];
const calls = [];
const mkApp = (over = {}) => ({
  project: P, baseline: E.solveCPM(P), state: { tab: 'gantt', selection: null, role: 'planner', ws: { wins: {}, groups: [], panels: {} }, gantt: {} }, _undo: null,
  setState(p) { calls.push(['setState', typeof p === 'function' ? 'fn' : p]); }, toastUndo(t) { calls.push(['toast', t]); }, wsRole() { return this.state.role; },
  wsOpen(id, props) { calls.push(['open', id, props]); }, wsFocus() {}, wsLayouts: () => [], wsFeatureName: id => id, wsRecent: () => [], undo() { calls.push(['undo']); },
  projActive: () => null, unit: () => 'wd', span: () => 9, ...over,
});
const app = mkApp();
const VIEWS = [{ key: 'gantt', label: 'Gantt' }, { key: 'data', label: 'Data' }];
const cmds = C.buildCommands({ app, features: FEATS, views: VIEWS, role: 'planner' });
const byId = new Map(cmds.map(c => [c.id, c]));
{
  ok(cmds.filter(c => c.kind === 'cmd').length >= 70, 'the built-in registry has 70+ commands (' + cmds.filter(c => c.kind === 'cmd').length + ')');
  ok(new Set(cmds.map(c => c.id)).size === cmds.length, 'command ids are unique');
  ok(byId.get('cpm').keys[0] === 'F9' && byId.get('level').keys[0] === 'Ctrl+F9' && byId.get('peaks').keys[0] === 'Ctrl+F8' && byId.get('costs').keys[0] === 'F8', 'F9 CPM, Ctrl+F9 level, Ctrl+F8 peaks, F8 costs');
  ok([1, 2, 3, 4, 5, 6, 7, 8, 9].every(i => byId.get('wbs-level-' + i).keys[0] === 'Alt+' + i), 'Alt+1..9 expand to level N');
  ok(byId.get('undo').keys.includes('Ctrl+Z') && byId.get('save-version').keys[0] === 'Ctrl+S', 'Ctrl+Z and Ctrl+S');
  eq(byId.get('open:F03').keys, ['Alt+Shift+K'], 'feature screens carry their hotkey');
  ok(byId.get('open:F28').keys.length === 0 && byId.get('palette').keys[0] === 'Ctrl+K', 'Ctrl+K belongs to the palette command, not twice');
  ok(byId.get('open:U01').keys.length === 0 && byId.get('project-window').keys.includes('F2'), 'F2 belongs to the project-window command');
  eq(K.duplicateBindings(cmds, null).map(d => d.combo), [], 'no default key is bound to two commands');
  // every command has a handler (or the window host owns it) or a "not available" reason
  const cov = C.coverage(cmds);
  ok(cov.missingReason.length === 0, 'every command without a handler has a reason: ' + cov.missingReason.join());
  ok(cov.handled + cov.unavailable === cov.builtins && cov.unavailable === 2 && cov.handled >= 70, 'coverage counts: ' + JSON.stringify({ h: cov.handled, u: cov.unavailable }));
  for (const c of cmds) ok(typeof c.label === 'string' && c.label && !/^ws\./.test(c.label), 'command ' + c.id + ' has a real label, got "' + c.label + '"');

  // the 52 Spider rows (KEY-001): a test walks the key map and fails on an unmapped row
  const rows = C.sheetRows(cmds, null);
  ok(rows.length === 52 && rows.map(r => r.n).join() === Array.from({ length: 52 }, (_, i) => i + 1).join(), '52 rows in 17.6 order');
  for (const r of C.SPIDER_ROWS) {
    const cs = r.cmds.map(id => byId.get(id));
    if (r.native) { ok(r.cmds.length === 0, 'row ' + r.n + ' is native'); continue; }
    ok(cs.every(Boolean), 'row ' + r.n + ': its commands exist (' + r.cmds.join() + ')');
    if (r.status === 'built' && r.n !== 36 && r.n !== 38) {
      const bound = new Set(cs.flatMap(c => c.keys));
      const unbound = r.keys.filter(k => !bound.has(K.canon(k)));
      ok(unbound.length === 0 || (r.n === 11 && unbound.join() === 'Ctrl+F6'), 'row ' + r.n + ' built: its keys are bound, missing ' + unbound.join());
    }
    if (r.status === 'alt') ok(r.alt.every(k => cs.some(c => c.keys.includes(K.canon(k)))), 'row ' + r.n + ' alt: the alternative is bound ' + r.alt.join());
    if (r.status === 'na') ok(cs.every(c => c.status === 'na' && c.reason && !c.run), 'row ' + r.n + ' not available: a reason, no handler');
  }
  ok(rows.filter(r => r.status === 'built').length >= 30 && rows.every(r => r.action && !/^ws\./.test(r.action)), 'sheet rows carry real action names');
  ok(rows.find(r => r.n === 7).reason.includes('Alt+Shift+Enter') && rows.find(r => r.n === 3).alt === 'F3 / Shift+F3', 'alt rows say which key replaces the reserved one');
  ok(rows.find(r => r.n === 22).reason.length > 10, 'a not-available row says why');
  // W-59: F71 scripts (F10 runs the favourite, S-05), F59 materials and F32 formulas exist, so F10, Ctrl+M and Alt+R are not "not available"
  {
    calls.length = 0;
    for (const [id, win] of [['script', 'F71'], ['formulas', 'F32']]) { const c = byId.get(id); ok(c.status === 'built' && !c.reason && c.run, id + ' is a real command'); c.run(app); ok(calls.some(x => x[0] === 'open' && x[1] === win), id + ' opens ' + win); }
    {
      const sc = byId.get('script'), fav = (f) => ({ project: {}, wsApi: () => ({ prefs: () => ({ get: (k, d) => (k === 'fav' ? f : d) }) }) });
      calls.length = 0; sc.run(app);
      ok(calls.some(x => x[0] === 'open' && x[1] === 'F71' && x[2] && x[2].run && x[2].run.fav === true), 'F10 asks F71 to run the favourite');
      ok(sc.enabled(fav('s1')) === null && /favourite/i.test(sc.enabled(fav('')) || ''), 'F10 is off with the reason until a favourite is starred');
    }
    ok(byId.get('materials').status === 'built' && byId.get('materials').owner === 'shell', 'materials (Ctrl+M) is a built command owned by the shell key handler');
    for (const n of [23, 26, 37]) { const r = rows.find(x => x.n === n); ok(r.status === 'built' && !r.reason, 'row ' + n + ' is built'); }
    ok(!JSON.stringify(rows).match(/no scripting engine|no formulas|no materials model/) && !C.platformConflicts().some(x => /scripting engine/.test(x.ours)), 'no sheet text claims the script, formulas or materials are absent');
  }

  // W-60: every Spider hotkey whose target exists is bound and runs it; the rest keep a true reason
  {
    const log = [], gc = { id: 'B', col: 'dur' };
    const gapp = mkApp({
      state: { tab: 'gantt', selection: ['B', 'C'], role: 'planner', ws: { wins: {}, groups: [], panels: {} }, gantt: { invertFilter: false } },
      _gtEd: { commitNewPhase: (o) => log.push(['phase', o]), filterValue: (id, col) => log.push(['fval', id, col]), autofitCol: (k) => log.push(['fit', k]) },
      gtFillReady: () => true, gtFillDown: () => log.push(['fill']), gtSet: (k, v) => log.push(['set', k, v]), showInGantt: (ids, l) => log.push(['show', ids, l]), gtSetColW: null,
    });
    gapp.state.gtFillCell = gc;
    const run = (id) => { log.length = 0; const c = byId.get(id); ok(c && c.run, id + ' has a handler'); ok(C.stateOf(c, gapp).ok, id + ' is enabled with a selection and a clicked cell'); c.run(gapp); return log.slice(); };
    eq(byId.get('new-phase').keys, ['Alt+Ins'], 'Alt+Ins is new phase'); eq(run('new-phase'), [['phase', { id: 'B' }]], 'new phase after the first selected row');
    eq(byId.get('new-phase-below').keys, ['Ctrl+Alt+Ins'], 'Ctrl+Alt+Ins is new phase below'); eq(run('new-phase-below'), [['phase', { id: 'B', below: true }]], 'new phase one level below');
    eq(byId.get('filter-value').keys, ['Alt+V'], 'Alt+V is filter by value'); eq(run('filter-value'), [['fval', 'B', 'dur']], 'filter by the value of the clicked cell');
    eq(byId.get('distribute').keys, ['Alt+D'], 'Alt+D is distribute down'); eq(run('distribute'), [['fill']], 'distribute down is the Gantt fill down');
    eq(byId.get('hide-selected').keys, ['Alt+H'], 'Alt+H is hide selected'); { const h = run('hide-selected'); ok(h.length === 1 && h[0][0] === 'show' && h[0][1].join() === 'A,D' && /2/.test(h[0][2]) && !/^ws./.test(h[0][2]), 'hide selected shows every other activity'); }
    eq(byId.get('filter-invert').keys, ['Ctrl+Alt+I'], 'Alt+I is the inspector (shell); invert filter is Ctrl+Alt+I'); eq(run('filter-invert'), [['set', 'invertFilter', true]], 'invert filter flips the Gantt switch');
    eq(byId.get('autofit').keys, ['Alt+W'], 'Ctrl+W is reserved by the browser; autofit column is Alt+W'); eq(run('autofit'), [['fit', 'dur']], 'autofit the clicked column');
    eq(byId.get('autofit-all').keys, ['Alt+Shift+W'], 'autofit all is Alt+Shift+W'); { const n0 = calls.length; run('autofit-all'); const st = calls.slice(n0).find(x => x[0] === 'setState'); ok(st && st[1] === 'fn', 'autofit all resets the column widths'); }
    // a viewer cannot edit; no clicked cell greys the cell commands with a reason
    const vw = mkApp({ state: { ...gapp.state, role: 'viewer' }, gtFillReady: () => false });
    for (const id of ['new-phase', 'distribute']) ok(!C.stateOf(byId.get(id), vw).ok && C.stateOf(byId.get(id), vw).reason, id + ' greyed with a reason when it cannot run');
    ok(!C.stateOf(byId.get('filter-value'), mkApp({ gtFillReady: () => false })).ok, 'filter by value needs a clicked cell');
    const rows60 = C.sheetRows(cmds, null), row = (n) => rows60.find(r => r.n === n);
    for (const n of [33, 35, 41, 44, 45]) ok(row(n).status === 'built' && !row(n).reason, 'row ' + n + ' is built');
    ok(byId.get('import-text').run && byId.get('import-text').keys[0] === 'F4' && row(5).status === 'built', 'A-04: F4 imports from text now (row 5 built)');
    for (const n of [22, 24, 47]) ok(row(n).status === 'alt' && row(n).alt && row(n).reason, 'row ' + n + ' is an alternative key with its reason');
    // what is left: a true reason, never "no command yet" for a thing that exists
    for (const id of ['exit', 'wbs-level-sel']) { const c = byId.get(id); ok(c.status === 'na' && c.reason && !c.run && !C.stateOf(c, gapp).ok, id + ' stays not available with a reason'); }
    ok(!rows60.some(r => /not available yet|no autofit command|no phase insert command|Filtering by a cell value is not available|Use Show only selected (Alt+S) instead/.test(r.reason)), 'no sheet text denies a command that exists');
    // browser-reserved keys are never bound: Ctrl+W, Ctrl+Shift+W, Ctrl+N stay with the browser and say so
    const bound = new Set(cmds.flatMap(c => c.keys || []));
    for (const k of ['Ctrl+W', 'Ctrl+Shift+W', 'Ctrl+N']) ok(K.isBrowserKey(k) && !bound.has(k), k + ' is reserved by the browser and bound to nothing');
    for (const k of ['Ctrl+W', 'Ctrl+N']) ok(/reserved by the browser/i.test(C.platformConflicts().find(x => x.key === k).ours), k + ' platform text says reserved by the browser');
    ok(/reserved by the browser/i.test(row(22).reason) && /reserved by the browser/i.test(row(24).reason) && /reserved by the browser/i.test(row(3).reason), 'rows 3, 22 and 24 say reserved by the browser');
    eq(K.duplicateBindings(cmds, null).map(d => d.combo), [], 'still no default key bound twice');
    ok(!['Alt+W', 'Alt+Shift+W', 'Ctrl+Alt+I'].some(k => K.isShellKey(k) || K.isBrowserKey(k)), 'the alternative keys are neither shell nor browser keys');
  }

  // palette search
  const s1 = C.searchCommands(cmds, 'level');
  ok(s1.length >= 2 && /level/i.test(s1[0].cmd.label) && s1.some(r => r.cmd.id === 'level'), 'search "level" ranks level commands first');
  ok(C.searchCommands(cmds, 'cpm')[0].cmd.id === 'cpm', 'search "cpm" finds Calculate CPM first');
  ok(C.searchCommands(cmds, 'f9').some(r => r.cmd.id === 'cpm'), 'search by key finds the command');
  ok(C.searchCommands(cmds, 'calendars')[0].cmd.id === 'open:F03', 'search finds a feature screen');
  ok(C.searchCommands(cmds, 'shortcut').some(r => r.cmd.id === 'open:F28'), 'search by keyword');
  ok(C.searchCommands(cmds, 'gantt').some(r => r.cmd.id === 'tab:gantt'), 'search reaches the main tabs');
  eq(C.searchCommands(cmds, ''), [], 'empty query');
  ok(C.searchCommands(cmds, 'zzzzqq').length === 0, 'no match');

  // palette prefixes: '>' commands, ':' windows, '@' activities; no prefix = searchCommands
  {
    const sp = (q) => C.searchPalette(cmds, q, 'win', P).map(r => r.cmd);
    ok(sp('>level').length && sp('>level').every(c => c.kind === 'cmd'), '> lists commands only');
    ok(sp(':calendars').length && sp(':calendars').every(c => c.kind === 'feature') && sp(':calendars')[0].id === 'open:F03', ': lists windows only');
    ok(sp(':').length > 0 && sp(':').every(c => c.kind === 'feature') && sp('>').every(c => c.kind === 'cmd'), 'a bare prefix lists its kind');
    const a0 = P.activities[0], hits = sp('@' + a0.id);
    ok(hits.length && hits[0].id === 'act:' + a0.id && hits.every(c => c.kind === 'activity') && sp('@').length === Math.min(60, P.activities.length), '@ finds activities, the exact id first');
    const before = calls.length; hits[0].run(app);
    ok(calls.slice(before).some(c => c[0] === 'setState'), 'an activity row selects it and goes to the Gantt');
    eq(C.searchPalette(cmds, 'level', 'win', P).map(r => r.cmd.id), C.searchCommands(cmds, 'level').slice(0, 60).map(r => r.cmd.id), 'no prefix: the same as searchCommands');
  }

  // enabled rules and reasons
  ok(C.stateOf(byId.get('cpm'), app).ok, 'CPM is runnable');
  ok(C.stateOf(byId.get('undo'), app).reason === 'Nothing to undo', 'undo greyed with its reason');
  ok(C.stateOf(byId.get('copy'), app).reason.includes('Select'), 'copy needs a selection');
  const viewer = mkApp({ state: { ...app.state, role: 'viewer' } });
  ok(C.stateOf(byId.get('delete-rows'), viewer).reason.includes('Viewer'), 'delete greyed for a viewer with the reason');
  ok(C.stateOf(byId.get('open:F49'), app).reason === 'needs the notes store', 'a gated screen shows its gate');
  const cv = C.buildCommands({ app: viewer, features: FEATS, views: VIEWS, role: 'viewer' });
  ok(C.stateOf(cv.find(c => c.id === 'open:F03'), viewer).reason.includes('planner'), 'a planner screen is greyed for a viewer');
  ok(C.stateOf(byId.get('wbs-level-sel'), app).reason.length > 5 && !C.stateOf(byId.get('wbs-level-sel'), app).ok, 'a not-available command shows its reason');
  ok(C.stateOf(byId.get('project-window'), app).ok, 'a window-host command counts as available');

  // running a command
  byId.get('cpm').run(app); ok(calls.some(c => c[0] === 'setState') && calls.some(c => c[0] === 'toast' && /Schedule calculated|CPM/.test(c[1])), 'F9 sets the CPM view and reports the finish');
  byId.get('costs').run(app); ok(calls.some(c => c[0] === 'setState' && c[1].tab === 'timecost'), 'F8 opens the cost view');
  byId.get('open:F03').run(app); ok(calls.some(c => c[0] === 'open' && c[1] === 'F03'), 'a screen command opens the window');

  // remap changes the effective keys and the conflict check sees it
  const km = K.createKeymap(memStore(), 'u');
  km.set('peaks', 'Ctrl+Alt+P');
  ok(K.effectiveKeys(byId.get('peaks'), km)[0] === 'Ctrl+Alt+P' && K.effectiveKeys(byId.get('cpm'), km)[0] === 'F9', 'a remap replaces only that command');
  const cf = K.conflictsFor('Ctrl+F9', 'peaks', cmds, km);
  ok(cf.commands.length === 1 && cf.commands[0].id === 'level', 'binding Ctrl+F9 to peaks conflicts with level');
  ok(K.conflictsFor('F2', 'peaks', cmds, km).shell.label === 'Project Window', 'F2 is owned by the window host');
  ok(K.conflictsFor('Ctrl+W', 'peaks', cmds, km).browser, 'Ctrl+W is the browser\'s');
  ok(K.conflictsFor('Ctrl+Alt+P', 'peaks', cmds, km).commands.length === 0, 'its own key is no conflict');
  ok(K.conflictsFor('Ctrl', 'peaks', cmds, km).invalid, 'an invalid combo');
  const idx = K.bindingIndex(cmds, km); ok(idx.get('Ctrl+Alt+P')[0].id === 'peaks' && !idx.has('Ctrl+F8'), 'binding index follows the remap');

  // overlay columns and platform table
  const cols = C.overlayColumns(cmds, null);
  ok(C.AREAS.every(a => cols[a].length > 0), 'four areas, each with rows');
  ok(cols.calculate.some(r => r.id === 'cpm' && r.keys[0] === 'F9') && cols.windows.some(r => r.id === 'palette' && r.keys[0] === 'Ctrl+K'), 'overlay lists F9 and Ctrl+K');
  ok(cols.edit.filter(r => /wbs-level/.test(r.id)).length === 1, 'the nine Alt+N rows read as one');
  ok(Object.values(cols).flat().every(r => r.keys.length > 0) && !Object.values(cols).flat().some(r => r.id === 'wbs-level-sel'), 'overlay lists only bound, available keys');
  const pc = C.platformConflicts();
  ok(['F1', 'F3', 'F5', 'F6', 'F7', 'F10', 'F11'].every(k => pc.some(r => r.key === k)), 'the browser-reserved F-keys are in the platform table');
  ok(pc.every(r => r.ours && !/^ws\./.test(r.ours)), 'platform rows are worded');
}

// ---------- presets (U09) ----------
{
  const D = await import('../src/workspace/logic/dock.js');
  const Pz = await import('../src/workspace/logic/presets.js');
  const fx = (id, extra = {}) => defineFeature({ id, name: 'Screen ' + id, category: 'plan', load: () => import('../src/workspace/registry.js'), ...extra });
  const feats = ['F01', 'F15', 'F03', 'F21', 'F36', 'F17', 'F14', 'F28'].map(id => fx(id));
  const host = { w: 1400, h: 800 };
  ok(Pz.PRESETS.map(p => p.id).join() === 'planner,scheduler,cost,risk,manager,viewer', 'six presets: planner, scheduler, cost controller, risk analyst, manager, viewer');
  ok(Pz.PRESETS.every(p => p.tab && Array.isArray(p.pins) && Array.isArray(p.windows) && p.windows.every(w => D.ZONES.includes(w.zone))), 'every preset sets a default view, rail items and docked windows in valid zones');
  ok(Pz.PRESETS.find(p => p.id === 'viewer').locked && !Pz.PRESETS.find(p => p.id === 'planner').locked, 'only the viewer preset locks the layout');
  const d1 = Pz.describe(Pz.presetById('planner'), feats, 'planner');
  eq(d1.rail.filter(r => r.ok).map(r => r.id), ['F01', 'F15', 'F03', 'F21', 'F36'], 'preview: the planner rail items that exist');
  eq(d1.skipped, ['F31'], 'preview: F31 is not in this build, so it is skipped and listed');
  eq(Pz.describe(Pz.presetById('scheduler'), feats, 'planner').windows.map(w => w.id + ':' + w.zone + ':' + w.ok), ['F17:left:true', 'F14:bottom:true'], 'preview: scheduler windows and zones');
  const gated = [...feats.filter(f => f.id !== 'F01'), fx('F01', { minRole: 'admin' })];
  ok(Pz.describe(Pz.presetById('planner'), gated, 'planner').rail.find(r => r.id === 'F01').reason === 'role', 'a screen the role may not open is skipped with the reason role');

  // apply to a workspace that has a floating window and an unrelated docked one
  let ws = D.emptyWs();
  ws = D.openWin(ws, feats.find(f => f.id === 'F28'), null, host);        // floating, not in the preset
  ws = D.openWin(ws, { ...feats.find(f => f.id === 'F03'), dock: 'left' }, null, host); // docked, kept
  const plan = Pz.planApply(ws, Pz.presetById('planner'), { features: feats, role: 'planner', host });
  ok(plan.opened.join() === 'F01' && plan.skipped.join() === 'F31', 'planner opens F01 and skips F31: ' + JSON.stringify({ o: plan.opened, s: plan.skipped }));
  const g01 = D.groupOf(plan.ws, 'F01');
  ok(g01.mode === 'dock' && g01.zone === 'right', 'F01 is docked right');
  ok(!!plan.ws.wins.F28 && D.groupOf(plan.ws, 'F28').min === true && plan.minimised.join() === 'F28', 'the floating window the preset does not use is minimised, not closed');
  ok(!!plan.ws.wins.F03 && D.groupOf(plan.ws, 'F03').zone === 'left' && !D.groupOf(plan.ws, 'F03').min, 'a docked window is kept');
  eq(Object.keys(plan.ws.wins).sort(), ['F01', 'F03', 'F28'], 'no window was closed');
  const again = Pz.planApply(plan.ws, Pz.presetById('planner'), { features: feats, role: 'planner', host });
  eq(Object.keys(again.ws.wins).sort(), ['F01', 'F03', 'F28'], 'applying the same preset twice adds no window');
  ok(again.opened.length === 0 && again.pins.join() === 'F01,F15,F03,F21,F36', 'idempotent: nothing new opened, same pins');
  // a window that is open but floating moves to the preset's zone
  let ws2 = D.openWin(D.emptyWs(), feats.find(f => f.id === 'F17'), null, host);
  const p2 = Pz.planApply(ws2, Pz.presetById('scheduler'), { features: feats, role: 'planner', host });
  ok(D.groupOf(p2.ws, 'F17').zone === 'left' && p2.docked.join() === 'F17' && p2.opened.join() === 'F14', 'an open window moves to its zone, the missing one opens');
  ok(p2.tab === 'gantt' && p2.view === 'res', 'scheduler: default view Gantt in resource mode');
  ok(Pz.planApply(D.emptyWs(), Pz.presetById('manager'), { features: feats, role: 'viewer', host }).tab === 'dash', 'manager: dashboard first');
  eq(Pz.planApply(D.emptyWs(), Pz.presetById('viewer'), { features: feats, role: 'viewer', host }).locked, true, 'viewer preset locks the layout');
  ok(Pz.lockedFor('viewer', false) && !Pz.lockedFor('planner', false) && Pz.lockedFor('planner', true), 'a viewer cannot unlock the layout');
  eq([Pz.ROLE_PRESET.viewer, Pz.ROLE_PRESET.planner, Pz.ROLE_PRESET.admin], ['viewer', 'planner', 'planner'], 'role defaults');
  { // the viewer preset auto-applied to a viewer must not persist a lock that outlives the role (windows could not be dragged after sign-in)
    const PO = await import('../src/workspace/logic/presetOps.js');
    const pref = new Map(), mk = (role) => ({ state: { tab: 'gantt', ws: D.emptyWs() }, wsApi: () => ({ prefs: () => ({ get: (k, d) => (pref.has(k) ? pref.get(k) : d), set: (k, v) => pref.set(k, v) }) }),
      wsFeatures: () => feats, wsRole: () => role, wsHostSize: () => host, wsSet() {}, setState() {} });
    PO.applyBuiltin(mk('viewer'), 'viewer');
    ok(pref.get('locked') === false && Pz.lockedFor('viewer', pref.get('locked')) && !Pz.lockedFor('planner', pref.get('locked')), 'viewer lock comes from the role, not a stored pref');
    PO.applyBuiltin(mk('planner'), 'viewer');
    eq(pref.get('locked'), true, 'a planner who picks the Viewer preset keeps its lock');
  }

  // user presets
  const st = memStore(), mine = Pz.createMine(st, 'ann');
  ok(mine.set('My review', { ws: plan.ws, pins: ['F01', 'F99'], tab: 'dash', view: 'res', locked: true, base: 'planner' }) && mine.list().length === 1, 'save the current workspace as a preset');
  const got = mine.get('My review', feats.map(f => f.id));
  ok(got.tab === 'dash' && got.locked && got.base === 'planner' && got.pins.join() === 'F01', 'a stored preset keeps view, lock and only known pins');
  eq(Object.keys(got.ws.wins).sort(), ['F01', 'F03', 'F28'], 'a stored preset restores its windows');
  ok(Pz.createMine(st, 'bob').list().length === 0 && Pz.createMine(st, 'ann').list()[0].wins === 3, 'user presets are per user');
  ok(!mine.set('  ', { ws: plan.ws }) && mine.remove('My review') && mine.list().length === 0, 'a blank name is refused; remove works');
  ok(mine.get('nope', null) === null, 'unknown preset');
}

// ---------- drag and drop (U07) ----------
{
  const N = await import('../src/workspace/logic/dnd.ts');
  const enc = (s) => new TextEncoder().encode(s);
  eq(N.detectFormat('Riverside-update-4.xer', enc('ERMHDR\t8.4\n')).kind, 'XER', 'format: XER by its header');
  eq(N.detectFormat('plan', enc('ERMHDR\t8.4')).kind, 'XER', 'format: XER with no extension');
  eq(N.detectFormat('a.xlsx', new Uint8Array([0x50, 0x4B, 3, 4])).kind, 'XLSX', 'format: Excel by the zip signature');
  eq(N.detectFormat('b.xlsm', enc('x')).kind, 'XLSX', 'format: xlsm by extension');
  eq(N.detectFormat('p.xml', enc('<?xml version="1.0"?><Project xmlns="http://schemas.microsoft.com/project">')).kind, 'MSPXML', 'format: MS Project XML');
  eq(N.detectFormat('p.xml', enc('<?xml version="1.0"?><APIBusinessObjects>')).kind, 'P6XML', 'format: P6 XML');
  eq(N.detectFormat('s.json', enc('{"activities":[]}')).kind, 'SPJ', 'format: Spider JSON');
  eq(N.detectFormat('j301_1.sm', enc('jobs')).kind, 'SM', 'format: PSPLIB .sm');
  ok(N.detectFormat('x.xer', enc('')).label === 'Classic Layout XER', 'the label names the format');

  // rows on P: A(Ph1) B(Ph1) C(Ph2) D(Ph2)
  const ord = (r) => r.project.activities.map(a => a.id + ':' + a.wbs).join(' ');
  eq(ord(N.moveRows(P, ['D'], 'A', 'before')), 'D:Ph1 A:Ph1 B:Ph1 C:Ph2', 'move D before A: it joins phase Ph1');
  eq(ord(N.moveRows(P, ['A'], 'B', 'after')), 'B:Ph1 A:Ph1 C:Ph2 D:Ph2', 'move A after B');
  eq(ord(N.moveRows(P, ['B'], 'C', 'before')), 'A:Ph1 B:Ph2 C:Ph2 D:Ph2', 'move B before C: same order, re-parented to Ph2');
  eq(ord(N.moveRows(P, ['C', 'D'], 'A', 'before')), 'C:Ph1 D:Ph1 A:Ph1 B:Ph1', 'several rows move together, in their own order');
  ok(N.moveRows(P, ['A'], 'A').note === 'self' && N.moveRows(P, ['Z'], 'A').note === 'none' && N.moveRows(P, ['B'], 'A', 'after').note === 'same' && N.moveRows(P, ['A'], 'Z').note === 'missing', 'refusals: onto itself, unknown, nothing changes, no target');
  eq(ord(N.reparentRows(P, ['A'], 'Ph2')), 'B:Ph1 C:Ph2 D:Ph2 A:Ph2', 'drop A on phase Ph2: it goes to the end of that phase');
  eq(ord(N.reparentRows(P, ['C'], 'Ph2')), 'A:Ph1 B:Ph1 D:Ph2 C:Ph2', 'a row dropped on its own phase goes to the phase end');
  ok(N.reparentRows(P, ['D'], 'Ph2').note === 'same', 'already last in the phase: nothing to do');
  eq(ord(N.reparentRows(P, ['A'], 'New phase')), 'B:Ph1 C:Ph2 D:Ph2 A:New phase', 'a new phase name appends the row');
  eq(ord(N.stepRows(P, ['B'], -1)), 'B:Ph1 A:Ph1 C:Ph2 D:Ph2', 'keyboard: B up one row');
  eq(ord(N.stepRows(P, ['B', 'C'], 1)), 'A:Ph1 D:Ph2 B:Ph2 C:Ph2', 'keyboard: B and C down past D; B joins D\'s phase');
  ok(N.stepRows(P, ['A'], -1).note === 'edge' && N.stepRows(P, ['D'], 1).note === 'edge' && N.stepRows(P, [], 1).note === 'none', 'keyboard: the first row cannot go up, the last cannot go down');
  // a re-order never changes the schedule: same CPM
  ok(wd(N.moveRows(P, ['D'], 'A', 'before').project) === 9 && wd(N.reparentRows(P, ['A'], 'Ph2').project) === 9, 'moving rows leaves the finish at 9 wd');
  eq([N.dropRule({ kind: 'res', canEdit: false, target: { id: 'A' } }).reason, N.dropRule({ kind: 'res', canEdit: true, target: { group: true } }).reason, N.dropRule({ kind: 'res', canEdit: true, target: { id: 'M', milestone: true } }).reason, N.dropRule({ kind: 'res', canEdit: true, target: { id: 'A' } }).ok, N.dropRule({ kind: 'rows', canEdit: true, target: { id: 'A' }, sourceIds: ['A'] }).reason, N.dropRule({ kind: 'file', canEdit: true }).ok, N.dropRule({ kind: 'file', canEdit: false }).reason], ['viewer', 'phase', 'milestone', true, 'self', true, 'viewer'], 'the drop rules and their reasons');
  eq([N.halfOf(10, 0, 24), N.halfOf(13, 0, 24)], ['before', 'after'], 'the half of a row decides before / after');
  // bar edge: A14 of the Riverside demo starts on day 57, finishes (exclusive) on day 71 = 10 working days
  const rp = E.buildConstruction(), rc = E.solveCPM(rp);
  eq([rc.ES.A14, rc.EF.A14], [57, 71], 'Riverside A14: days 57 to 71');
  eq([N.durationFromDrag(rp, E, rc, 'A14', 0), N.durationFromDrag(rp, E, rc, 'A14', 7), N.durationFromDrag(rp, E, rc, 'A14', -7), N.durationFromDrag(rp, E, rc, 'A14', -1000), N.durationFromDrag(rp, E, rc, 'A30', 5)], [10, 15, 5, 1, null], 'dragging the finish edge a week is five working days; the minimum is 1; a milestone has no edge');
  const q15 = JSON.parse(JSON.stringify(rp)); q15.activities.find(a => a.id === 'A14').dur = 15;
  eq(E.solveCPM(q15).EF.A14, 71 + 7, 'cross-check: the engine puts a 15 wd A14 finishing exactly 7 days later');
  eq([N.linkTypeFor({}), N.linkTypeFor({ shift: true }), N.linkTypeFor({ alt: true }), N.linkTypeFor({ shift: true, alt: true })], ['FS', 'SS', 'FF', 'SF'], 'link type by modifier');
  eq([N.linkPreview(P, 'C', 'A', 'FS').reason, N.linkPreview(P, 'A', 'B', 'FS').reason, N.linkPreview(P, 'A', 'A', 'FS').reason, N.linkPreview(P, 'D', 'C', 'FS').ok], ['loop', 'exists', 'same', true], 'link preview: loop, existing link, itself, fine');
  ok(N.linkPreview(P, 'D', 'C', 'SS').project.activities[2].preds.some(l => l.id === 'D' && l.type === 'SS'), 'the link carries the chosen type');
}

// ---------- multi-project workspace (U08) ----------
{
  const T = await import('../src/workspace/logic/docTabs.js');
  const SB = await import('../src/workspace/logic/sideBySide.ts');
  const rows = [{ id: 1, code: 'RIV', name: 'Riverside', cutoffs: [{ id: 11, label: 'Update 1', cutoff_date: '2024-07-15' }, { id: 12, label: 'Update 3', cutoff_date: '2024-07-29' }] }, { id: 2, code: 'CASA', name: 'House A', cutoffs: [{ id: 21, label: 's1', cutoff_date: '2024-05-01' }] }];
  const st = memStore(), tabs = T.createDocTabs(st, 'ann', 3);
  tabs.add(T.tabFromRow(rows[0], rows[0].cutoffs[1])); tabs.add(T.tabFromRow(rows[0], rows[0].cutoffs[0])); tabs.add(T.tabFromRow(rows[1], rows[1].cutoffs[0]));
  eq(tabs.list().map(t => t.cid), [11, 21], 'one tab per project: switching versions updates the project tab in place');
  ok(tabs.list()[0].code === 'RIV' && tabs.list()[0].label === 'Update 1' && tabs.list()[0].date === '2024-07-15', 'a tab carries code, version label and data date');
  tabs.add(T.tabFromRow(rows[0], rows[0].cutoffs[1]));
  eq(tabs.list().length, 2, 'opening another version of an open project adds no tab');
  ok(tabs.toggleBaseline(12) === true && tabs.get(12).baseline && tabs.baselineOf(1) === 12 && tabs.baselineOf(1, 12) === null, 'pin a baseline: one per project');
  tabs.add(T.tabFromRow(rows[0], rows[0].cutoffs[0]));
  ok(tabs.baselineOf(1, 11) === 12 && !tabs.get(11).baseline && tabs.baselineOf(2) === null, 'pinned baseline stays on the project across version switches');
  tabs.add(T.tabFromRow(rows[0], rows[0].cutoffs[1]));
  tabs.toggleBaseline(12); ok(!tabs.get(12).baseline, 'toggling again unpins');
  tabs.add({ pid: 3, cid: 31, code: 'X', name: 'X', label: 'v', date: '' });
  tabs.add({ pid: 4, cid: 41, code: 'Y', name: 'Y', label: 'v', date: '' });
  eq(tabs.list().length, 3, 'a full bar drops the oldest tab (' + tabs.list().map(t => t.cid).join() + ')');
  const t2 = T.createDocTabs(st, 'ann', 3); eq(t2.list().map(t => t.cid), tabs.list().map(t => t.cid), 'tabs survive a reload, per user');
  ok(T.createDocTabs(st, 'bob').list().length === 0, 'another user has none');
  tabs.closeOthers(31); eq(tabs.list().map(t => t.cid), [31], 'close others');
  tabs.add(T.tabFromRow(rows[0], rows[0].cutoffs[0])); tabs.add(T.tabFromRow(rows[1], rows[1].cutoffs[0]));
  eq([T.neighbour(tabs.list(), 11), T.neighbour(tabs.list(), 21), T.neighbour([{ cid: 5 }], 5), T.neighbour(tabs.list(), 99)], [21, 11, null, null], 'the tab to open after a close: right, else left, else none');
  ok(T.compareTarget(tabs, 11) === 31 && T.compareTarget(tabs, 99) === null, 'compare target: the first other open tab when no baseline is pinned and no rows given');
  ok(T.compareTarget(tabs, 11, rows) === 12, 'compare target prefers another version of the same project when rows are given');
  tabs.add(T.tabFromRow(rows[0], rows[0].cutoffs[1]));
  tabs.toggleBaseline(12); tabs.add(T.tabFromRow(rows[0], rows[0].cutoffs[0]));
  ok(T.compareTarget(tabs, 11, rows) === 12, 'and the pinned baseline of the project above all');
  tabs.remove(31);
  tabs.prune([{ ...rows[0], cutoffs: [{ id: 11, label: 'Update 1 (renamed)', cutoff_date: '2024-07-16' }] }]);
  eq(tabs.list().map(t => t.cid), [11], 'prune drops a project that no longer exists');
  ok(tabs.get(11).label === 'Update 1 (renamed)' && tabs.get(11).date === '2024-07-16', 'prune refreshes the label and data date from the store');
  let n = 0; const off = tabs.subscribe(() => n++); tabs.setCalc(11, 'spider'); tabs.setCalc(11, 'spider'); ok(n === 1 && tabs.get(11).calc === 'spider', 'subscribers hear a change once'); off();

  // side by side: the current version A14 + 3 wd against the baseline, cross-checked with the engine
  const baseP = E.buildConstruction(), curP = JSON.parse(JSON.stringify(baseP));
  curP.activities.find(a => a.id === 'A14').dur += 3;
  const sBase = { label: 'Update 1', project: baseP, startDate: '2024-07-15' }, sCur = { label: 'Update 3', project: curP, startDate: '2024-07-15' };
  const cmp = SB.compare(sBase, sCur);
  const c0 = E.solveCPM(baseP), c1 = E.solveCPM(curP);
  eq(cmp.finish.wd, c1.makespanWd - c0.makespanWd, 'finish delta in working days equals the engine\'s makespan difference (' + (c1.makespanWd - c0.makespanWd) + ')');
  eq([...cmp.moved.keys()].sort(), baseP.activities.filter(a => c0.EF[a.id] !== c1.EF[a.id] || c0.ES[a.id] !== c1.ES[a.id]).map(a => a.id).sort(), 'the moved markers are exactly the activities whose CPM dates changed');
  ok(!cmp.moved.has('A1') && !cmp.moved.has('A12') && cmp.moved.has('A14') && cmp.moved.has('A30'), 'A1 and A12 did not move; A14 and the handover did');
  ok(cmp.moved.get('A14').ds === 0 && cmp.moved.get('A14').df > 0, 'A14 starts where it did and finishes later');
  ok(cmp.diffCount > 0 && cmp.A.n === 30 && cmp.B.n === 30 && cmp.A.label === 'Update 1' && cmp.B.dataDate, 'the change count and both pane headers');
  const same = SB.compare(sBase, sBase);
  ok(same.moved.size === 0 && same.finish.wd === 0 && same.diffCount === 0 && same.added.length === 0, 'a version against itself: no marker, no change');
  ok(cmp.axis.from === '2024-07-15' && cmp.axis.days > 100, 'the shared time axis starts at the project start');
  const bb = SB.barBox(cmp.axis, '2024-07-15', '2024-07-15'), bm = SB.barBox(cmp.axis, '2024-07-15', '2024-07-15', true);
  ok(bb.left === 0 && bb.width > 0 && bm.width === 0, 'a one-day bar has width, a milestone none');
  eq([SB.deltaText(6), SB.deltaText(-3), SB.deltaText(0), SB.deltaText(null)], ['+6 wd', '-3 wd', '0 wd', ''], 'delta text');
  const removed = SB.compare(sBase, { label: 'x', project: { ...curP, activities: curP.activities.filter(a => a.id !== 'A11').map(a => ({ ...a, preds: a.preds.filter(l => l.id !== 'A11') })) }, startDate: '2024-07-15' });
  eq(removed.removed, ['A11'], 'an activity only in the baseline is listed as removed');
}

// ---------- discoverability (U12) ----------
{
  const X = await import('../src/workspace/logic/discover.js');
  ok(X.nextTip([]).id === 'palette' && X.nextTip(['palette']).id === 'overlay' && X.nextTip(X.TIPS.map(t => t.id)) === null, 'tips come one at a time, a dismissed tip is not shown again');
  ok(X.TIPS.filter(t => t.cmd).every(t => byId.has(t.cmd) && byId.get(t.cmd).keys.length), 'every tip that names a shortcut names a registry command that has one');
  eq(X.withShortcut('Level', ['Ctrl+F9']), 'Level (Ctrl+F9)', 'a tooltip gets its shortcut');
  eq(X.withShortcut('Level (Ctrl+F9)', ['Ctrl+F9']), 'Level (Ctrl+F9)', 'adding the shortcut twice changes nothing');
  eq(X.withShortcut('Save', ['Ctrl+S'], 'mac'), 'Save (Cmd+S)', 'Mac tooltip');
  eq(X.withShortcut('Dashboard', []), 'Dashboard', 'no shortcut: unchanged');
  eq(X.withShortcut('', ['F9']), 'F9', 'a bare key tooltip');
  const idx = X.tooltipIndex(cmds, X.TOOLTIP_ALIASES);
  ok(idx.get('calculate cpm') === 'cpm' && idx.get('level airl') === 'level' && idx.get('undo') === 'undo', 'tooltip index: registry labels and the header button names');
  ok(!idx.has('wbs-level-sel'), 'a not-available command gets no shortcut tooltip');
  ok(X.probeEmpty({ resources: [] , ext: {} }).resources === true && X.probeEmpty(P).resources === false, 'empty state: no resources');
  ok(X.probeEmpty(P, { baseline: null }).baseline === true && X.probeEmpty(P, { baseline: {} }).baseline === false, 'empty state: no baseline');
  ok(X.probeEmpty({ ...P, ext: { F60: [1] } }).risks === false && X.probeEmpty(P).risks === true, 'empty state: no risks');
  const guides = [{ id: 'dcma', title: 'DCMA checks', sections: [{ id: 'checks', title: 'The 14 checks', body: 'One line.\nSecond line.\nThird.' }, { id: 'other', title: 'Other', body: 'x' }] }, { id: 'airl-search', title: 'Search', sections: [{ id: 'budget', title: 'Search budget', body: 'Evaluations.' }] }];
  const ht = X.helpTarget({ label: 'Search budget', tab: 'gantt' }, guides, 'airl-search');
  ok(ht.guideId === 'airl-search' && ht.sectionId === 'budget' && ht.snippet === 'Evaluations.', 'F1 on a control opens the section that names it');
  ok(X.helpTarget({ label: 'Quarter', tab: 'gantt' }, guides, 'airl-search').guideId === 'airl-search', 'F1 on an unknown control falls back to the guide of the view');
  ok(X.helpTarget({ label: 'The 14 checks' }, guides, null).snippet === 'One line. Second line.', 'the snippet is the first two lines');
  ok(X.helpTarget({ label: 'zzz' }, guides, null).guideId === null, 'nothing found: no guide');
  const c1 = X.checklistState('planner', { palette: true }, { import: 'x' });
  ok(c1.done === 2 && c1.total === 6, 'planner checklist: 2 of 6');
  ok(X.checklistState('viewer', {}, {}).total === 3 && X.checklistState('nobody', {}, {}).total === 6, 'checklist is role aware, unknown role = planner');
}

// ---------- the shared tooltip + context-menu kit (logic/tips.js) ----------
{
  const T = await import('../src/workspace/logic/tips.js');
  const { tr } = await import('../src/i18n/index.ts');
  const f1 = { id: 'X1', name: 'Resource histogram', hotkey: 'ctrl+shift+h', keywords: ['load', 'peak', 'capacity', 'usage', 'more'] };
  const t1 = T.featureTip(f1, { name: 'Histogram of resource demand', short: 'Histogram' }, 'win');
  ok(t1.keys[0] === 'Ctrl+Shift+H' && t1.shown[0] === 'Ctrl+Shift+H' && t1.viaPalette === false, 'tooltip of a feature: its own hotkey, canonical');
  eq(T.featureTip(f1, { name: 'Histogram of resource demand' }, 'mac').shown, ['Cmd+Shift+H'], 'tooltip on a Mac shows Cmd');
  ok(t1.text === 'Resource histogram: Histogram of resource demand', 'tooltip text: name and the catalog line');
  const t2 = T.featureTip({ id: 'X2', name: 'Notes', keywords: ['memo', 'text', 'jot', 'pad', 'extra'] }, null);
  ok(t2.keys[0] === 'Ctrl+K' && t2.viaPalette === true && t2.text === 'Notes: memo, text, jot, pad', 'a feature with no hotkey is reached with the palette, and says so; keywords stand in for the catalog line');
  eq(T.featureTip({ name: 'Same' }, { name: 'Same' }).text, 'Same', 'no repeated line when the catalog name equals the feature name');
  eq(T.rowTip({ id: 'A14', name: 'Steel frame', dur: 10 }), 'A14 Steel frame, 10 wd', 'row tip: id, name, duration');
  eq(T.rowTip({ id: 'M1', name: 'Done' }), 'M1 Done', 'row tip without a duration');
  eq(T.rowTip(null), '', 'row tip of nothing');
  const elem = (tagName, attrs) => ({ tagName, getAttribute: (k) => (k in attrs ? attrs[k] : null) });
  ok(T.isLabelledContainer(elem('DIV', { role: 'treegrid', 'aria-label': 'Activities and Gantt bars' })), 'a labelled grid is a screen-reader name, not a tooltip: hovering the Gantt must not show it');
  ok(T.isLabelledContainer(elem('NAV', { 'aria-label': 'Left rail' })) && T.isLabelledContainer(elem('DIV', { role: 'toolbar', 'aria-label': 'Tools' })), 'landmarks and toolbars too');
  ok(!T.isLabelledContainer(elem('DIV', { role: 'treegrid', 'aria-label': 'x', 'data-tip': 'Own tip' })) && !T.isLabelledContainer(elem('SECTION', { 'aria-label': 'x', title: 'Own title' })), 'a container that asks for a tip keeps it');
  ok(!T.isLabelledContainer(elem('BUTTON', { 'aria-label': 'Close' })) && !T.isLabelledContainer(elem('DIV', { role: 'button', 'aria-label': 'Open' })) && !T.isLabelledContainer(elem('DIV', { role: 'tab', 'aria-label': 'Tab' })), 'a control keeps its label tip');

  eq([T.stripKeys('Level (Ctrl+F9)'), T.stripKeys('Open  (F2 or Ctrl+Shift+P)'), T.stripKeys('Help (?)'), T.stripKeys('Buka (F2 atau Ctrl+K)'), T.stripKeys('Zoom (in)'), T.stripKeys('Add (Del)'), T.stripKeys('Plan (A) now')],
    ['Level', 'Open', 'Help', 'Buka', 'Zoom (in)', 'Add', 'Plan (A) now'], 'stripKeys removes a trailing key bracket and nothing else');
  const reg = T.createCtxRegistry();
  const mk = (cls) => ({ closest: (s) => (s === '.' + cls ? {} : null) });
  const offA = reg.register('window:X1', [{ key: 'a', label: 'Alpha item', onClick: () => 'ran' }]);
  reg.register('css:.cell', (ctx) => [{ label: 'Cell ' + (ctx.n || 0) }, { nolabel: true }]);
  reg.register('any', [{ label: 'Everywhere' }]);
  reg.register('css:[bad', [{ label: 'Never' }]);
  eq(reg.collect({ featureId: 'X1', el: mk('none') }).map(i => i.label), ['Alpha item', 'Everywhere'], 'window scope + any');
  eq(reg.collect({ featureId: 'X2', el: mk('cell'), n: 3 }).map(i => i.label), ['Cell 3', 'Everywhere'], 'css scope by selector, function items get the context, items with no label are skipped');
  eq(reg.collect({ el: mk('none') }).map(i => i.label), ['Everywhere'], 'no window, no match: only any; a bad selector never throws');
  offA();
  ok(reg.size() === 3 && !reg.collect({ featureId: 'X1' }).some(i => i.label === 'Alpha item'), 'off() removes the group');
  const r2 = T.createCtxRegistry();
  r2.register('any', () => { throw new Error('boom'); });
  eq(r2.collect({}), [], 'a failing provider gives no items, not a crash');

  // the menu model: own items first, then control, window group, and the help item always last
  const calls = [];
  const app = { state: { tab: 'gantt', ws: { groups: [{ gid: 7, keys: ['X1'] }] } }, wsKeyOf: id => id, wsToggleMax: g => calls.push('max' + g), wsDock: (g, z) => calls.push('dock' + g + z), wsDrop: (g, d) => calls.push('drop' + g + d.kind), wsClose: id => calls.push('close' + id), project: P };
  const cmd = { id: 'c1', label: 'Level', run: () => calls.push('run'), needs: [] };
  const reg3 = T.createCtxRegistry();
  reg3.register('window:X1', [{ key: 'own', label: 'Own thing', onClick: () => calls.push('own'), hint: 'F4' }]);
  let helped = null;
  const m = T.contextModel({ app, t: tr, featureId: 'X1', label: 'Histogram', cmd, keys: ['Ctrl+F9'], registry: reg3, help: (c) => { helped = c; } });
  const items = m.filter(x => x.type === 'item');
  ok(m[0].type === 'head' && m[0].title === 'Histogram' && items[0].key === 'own' && items[0].hint === 'F4', 'own items first, under the control name');
  ok(items.some(i => i.key === 'run-cmd' && i.label === 'Run Level' && i.hint === 'Ctrl+F9'), 'a control that is a registry command offers Run with its key');
  ok(['win-max', 'win-dock-left', 'win-dock-right', 'win-dock-bottom', 'win-dock-center', 'win-float', 'win-close'].every(k => items.some(i => i.key === k)), 'a window carries the window actions');
  ok(items[items.length - 1].key === 'what-is-this' && items[items.length - 1].label === 'What is this?', 'What is this? is always the last item');
  items.find(i => i.key === 'own').run(); items.find(i => i.key === 'win-max').run(); items.find(i => i.key === 'win-dock-bottom').run(); items.find(i => i.key === 'win-float').run(); items.find(i => i.key === 'win-close').run(); items.find(i => i.key === 'run-cmd').run();
  eq(calls, ['own', 'max7', 'dock7bottom', 'drop7float', 'closeX1', 'run'], 'the menu items act on the right window group');
  items[items.length - 1].run();
  ok(helped && helped.featureId === 'X1' && helped.tab === 'gantt' && helped.label === 'Histogram', 'What is this? asks for the help of the pointed feature');
  const bare = T.contextModel({ app, t: tr, registry: T.createCtxRegistry() }).filter(x => x.type === 'item');
  ok(bare.length === 1 && bare[0].key === 'what-is-this', 'anywhere else: only What is this?');
  eq(T.contextModel({ app, t: tr, registry: T.createCtxRegistry() }).map(x => x.type), ['head', 'item'], 'the help group has a heading');
  // api.tip is data attributes only
  const { makeApi } = await import('../src/workspace/api.js');
  const api = makeApi({ state: {} });
  eq(api.tip('Export', ['Ctrl+E', 'F4']), { 'data-tip': 'Export', 'data-tip-keys': 'Ctrl+E|F4' }, 'api.tip returns the data attributes');
  eq(api.tip('Plain'), { 'data-tip': 'Plain', 'data-tip-keys': '' }, 'api.tip without keys');
  const off = api.contextMenu('any', [{ label: 'Via api' }]);
  ok(T.getCtxRegistry().collect({}).some(i => i.label === 'Via api'), 'api.contextMenu registers in the shared registry');
  off();
  ok(!T.getCtxRegistry().collect({}).some(i => i.label === 'Via api'), 'and its off() removes it');
  // c10 form: api.contextMenu({ x, y, items }) opens the shared menu now; the scope form still registers
  {
    const { getQuick } = await import('../src/workspace/logic/quick.js');
    const { makeApi } = await import('../src/workspace/api.js');
    const api = makeApi({ state: {}, wsOpen() {} });
    let shown = null;
    const q = getQuick(), keep = q.menu;
    q.menu = (m) => { shown = m; };
    const ran = [];
    ok(api.contextMenu({ x: 3, y: 4, items: [{ id: 'what-is-this', label: 'What is this?', run: () => ran.push('help') }, { label: '' }] }) === true, 'the object form opens a menu');
    q.menu = keep;
    ok(shown && shown.x === 3 && shown.items.length === 1 && shown.items[0].type === 'item' && shown.items[0].key === 'what-is-this', 'items map to the shared model (empty labels dropped)');
    shown.items[0].run(); ok(ran[0] === 'help', 'and run is kept');
    const off2 = api.contextMenu('any', [{ label: 'Via scope form', onClick() {} }]);
    ok(typeof off2 === 'function' && T.getCtxRegistry().collect({}).some(i => i.label === 'Via scope form'), 'the scope form still registers');
    off2();
  }
  // What is this?: the first scope with a page of its own, else the hub
  {
    const hub = { kind: 'window', open: 'F38', props: { section: 'tags' } };
    const fake = (c) => (c === 'F18' ? { kind: 'guide', help: 'airl-search#level' } : c === 'F10' ? { kind: 'window', open: 'F38', props: { section: 'formulas' } } : { ...hub, scope: c });
    ok(T.pickHelp(['', 'c12.x', 'F18', 'gantt'], fake).help === 'airl-search#level', 'skips scopes that only reach the hub');
    ok(T.pickHelp(['F10'], fake).props.section === 'formulas', 'a window page other than the hub tags counts');
    ok(T.pickHelp(['zzz', 'yyy'], fake).scope === 'zzz', 'nothing known: the hub for the first scope');
    ok(T.pickHelp([], fake).kind === 'window', 'no scope at all still answers');
  }
  // strings in both languages
  for (const k of ['ws.cm.here', 'ws.cm.control', 'ws.cm.run', 'ws.cm.window', 'ws.cm.maximise', 'ws.cm.help', 'ws.cm.what']) ok(ws.en[k] && ws.id[k] && ws.en[k] !== ws.id[k], 'both languages: ' + k);
}

// ---------- real registry: no duplicate default binding, every feature hotkey is wired or shared ----------
{
  const fs = await import('node:fs');
  const root = new URL('../src/workspace/', import.meta.url);
  globalThis.localStorage ||= { getItem: () => null, setItem() {}, removeItem() {} };
  const { collectFeatures } = await import(new URL('registry.js', root));
  const mods = {};
  for (const f of fs.readdirSync(new URL('features/', root)).filter(f => /^[FU]\d{2,3}\.(js|ts)$/.test(f))) mods['./features/' + f] = await import(new URL('features/' + f, root));
  const feats = collectFeatures(mods);
  const app = { project: null, state: { tab: 'gantt', ws: { wins: {}, groups: [], panels: {} } }, wsRole: () => 'planner', wsLayouts: () => [], wsRecent: () => [], wsFeatureName: id => id, projActive: () => null };
  const cmds = C.buildCommands({ app, features: feats, views: [{ key: 'gantt', label: 'Gantt' }], role: 'planner' });
  ok(feats.length >= 80, 'the real registry has every screen: ' + feats.length);
  ok(K.duplicateBindings(cmds, null).length === 0, 'no two commands share a default binding in the real registry');
  const bad = feats.filter(f => f.hotkey).filter(f => {
    const c = cmds.find(x => x.id === 'open:' + f.id);
    const builtIn = cmds.some(x => x.covers === f.id && (x.keys || []).length);
    return !c || !(builtIn || (c.keys || []).includes(K.canon(f.hotkey)) || K.canon(c.sharedKey || '') === K.canon(f.hotkey));
  });
  ok(bad.length === 0, 'every feature hotkey is a key of its open command, a covering built-in, or marked shared: ' + bad.map(f => f.id));
  ok(feats.filter(f => cmds.find(x => x.id === 'open:' + f.id)).length === feats.length, 'the palette lists every feature (wave 2 included)');
  // coverage audit, generated from the registry: every feature has a tip text and a help target that exists
  const HF = await import(new URL('logic/helpFor.ts', root)), TP = await import(new URL('logic/tips.js', root)), GD = await import(new URL('../help/guides.ts', root));
  const ids = new Set(feats.map(f => f.id));
  const noTip = feats.filter(f => !TP.featureTip(f, null).text);
  ok(noTip.length === 0, 'every feature has a tooltip text from the registry: ' + noTip.map(f => f.id));
  const badHelp = feats.filter(f => { const h = HF.helpFor(f.id); return h.open ? !ids.has(h.open) : !(h.help && GD.GUIDE_IDS.includes(h.help.split('#')[0])); });
  ok(badHelp.length === 0, 'every feature has a help target that exists (a window of the registry or a guide): ' + badHelp.map(f => f.id));
  const hubOnly = feats.filter(f => { const h = HF.helpFor(f.id); return h.open === 'F38' && h.props && h.props.section === 'tags' && f.id !== 'F38'; }).map(f => f.id);
  console.log('  info: ' + hubOnly.length + ' of ' + feats.length + ' features open the documentation hub (no dedicated section yet)');
}

// ---------- i18n: same keys in both languages, real text ----------
{
  const bad = Object.keys(ws.en).filter(k => k.startsWith('ws.') && (typeof ws.en[k] !== 'string' || !ws.en[k]));
  ok(bad.length === 0, 'no empty English string');
  ok(Object.keys(ws.en).length === Object.keys(ws.id).length, 'ws.en and ws.id carry the same keys');
  ok(ws.id['ws.cmd.cpm'] === 'Hitung CPM', 'Indonesian command label');
}

// ---------- UX-013: a deselect path exists on every surface (Escape, the bar's x, the palette command) ----------
{
  const c = byId.get('clear-selection');
  ok(c && c.status === 'built' && typeof c.run === 'function', 'the registry exposes clear-selection');
  ok((c.keys || []).length === 0, 'clear-selection is unbound: Escape and the bar carry the keys, the palette carries the words');
  eq(c.group, 'edit', 'clear-selection sits in the Edit group next to select-all');
  const emptySel = mkApp({ state: { tab: 'gantt', selection: null, role: 'planner', ws: { wins: {}, groups: [], panels: {} }, gantt: {} } });
  ok(!C.stateOf(c, emptySel).ok && /select/i.test(C.stateOf(c, emptySel).reason || ''), 'greyed with its reason when nothing is selected');
  const selApp = mkApp({ state: { tab: 'gantt', selection: ['B', 'C'], role: 'planner', ws: { wins: {}, groups: [], panels: {} }, gantt: {} } });
  ok(C.stateOf(c, selApp).ok, 'runnable with a selection');
  calls.length = 0;
  c.run(selApp);
  const patch = calls.map(x => x[1]).find(x => x && x.selection !== undefined);
  ok(patch && patch.selection === null, 'running it clears the selection to null (the bar hides)');
  // the words planners type reach it
  ok(C.searchCommands(cmds, 'deselect').some(r => r.cmd.id === 'clear-selection'), 'search "deselect" reaches the command');
  ok(C.searchCommands(cmds, 'select none').some(r => r.cmd.id === 'clear-selection'), 'search "select none" reaches the command');
  // both languages carry the label and the toolbar key
  ok(ws.en['ws.cmd.clear_selection'] === 'Clear selection' && ws.id['ws.cmd.clear_selection'] === 'Bersihkan pilihan', 'command label in both languages');
  ok(ws.en['ws.q.mt_clear'] === 'Clear selection' && ws.id['ws.q.mt_clear'] === 'Bersihkan pilihan', 'toolbar key in both languages');
  // the two fix sites reference the key instead of hardcoding the sentence
  const srcTB = readFileSync(new URL('../src/workspace/quick/MiniToolbar.jsx', import.meta.url), 'utf8');
  ok(/tr\('ws\.q\.mt_clear'\)/.test(srcTB) && /O\.setSel\(app, \[\]\)/.test(srcTB), 'the mini toolbar x clears through i18n + setSel');
  const srcKC = readFileSync(new URL('../src/workspace/quick/QuickCore.jsx', import.meta.url), 'utf8');
  ok(/if \(combo === 'Esc'\)[\s\S]{0,700}O\.setSel\(a, \[\]\)/.test(srcKC), 'Escape clears the selection in the key dispatcher');
}

console.log('test-ws-w3: ' + n + ' checks passed');
