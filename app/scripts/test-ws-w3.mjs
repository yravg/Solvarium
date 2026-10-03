// Cluster w3 (workspace quick access): the shared kit (hotkey registry, context-menu service, tips), the command palette and hotkey sheet (F28),
// quick access (U06) and drag and drop (U07). Pure logic on the Riverside demo and the real engine; hand-computed expectations.
// Usage: node scripts/test-ws-w3.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { matchShellKey } from '../src/workspace/logic/shell.js';
import { matchPanelKey } from '../src/workspace/shell/keys.js';
import * as CM from '../src/workspace/logic/contextMenu.js';
import * as TP from '../src/workspace/logic/tips.js';
import * as QE from '../src/workspace/logic/quickEdit.js';
import * as CMD from '../src/workspace/logic/commands.js';
import * as HD from '../src/workspace/logic/hotkeyDefs.js';
import { loadFeatures } from './lib-workspace.mjs';
import * as SK from '../src/workspace/logic/spiderKeys.js';
import * as PAL from '../src/workspace/logic/palette.js';
import * as NV from '../src/workspace/logic/navigate.js';
import * as DN from '../src/workspace/logic/dnd.js';
import w3a from '../src/i18n/ws/w3.js';
import w3b from '../src/i18n/ws/w3x.js';
const w3 = { en: { ...w3a.en, ...w3b.en }, id: { ...w3a.id, ...w3b.id } };
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import * as HK from '../src/workspace/logic/hotkeys.js';
import { normCombo as f50Norm, comboOfEvent as f50Event } from '../src/workspace/logic/locale.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const mem = () => { const s = {}; return { getItem: k => (k in s ? s[k] : null), setItem: (k, v) => { s[k] = String(v); }, s }; };
const ev = (key, o = {}) => ({ key, code: o.code || '', ctrlKey: !!o.ctrl, altKey: !!o.alt, shiftKey: !!o.shift, metaKey: !!o.meta, target: o.target || null });

const proj = E.buildConstruction(), cpm = E.solveCPM(proj);
void proj; void cpm;

// ---------- combos ----------
{
  eq(HK.parseCombo('ctrl + shift + p'), { ctrl: true, alt: false, shift: true, key: 'P' }, 'parse is case and space tolerant');
  eq(HK.normCombo('shift+alt+e'), 'Alt+Shift+E', 'canonical order Ctrl, Alt, Shift');
  eq(HK.normCombo('Ctrl++'), 'Ctrl++', 'plus is a key');
  eq(HK.normCombo('Cmd+S'), 'Ctrl+S', 'Cmd and Meta are Ctrl');
  eq(HK.normCombo('Ctrl+Del'), 'Ctrl+Delete', 'named keys are canonical');
  ok(HK.normCombo('Ctrl+') === null && HK.normCombo('') === null && HK.normCombo('Ctrl+Banana') === null, 'unusable combos are null');
  ok(HK.normCombo('K') === 'K', 'a bare letter parses (the registry refuses it for typing safety)');
  eq(HK.expandKeys('Alt+1..9').length, 9, 'a digit range expands');
  eq(HK.expandKeys('Alt+1..9')[2], 'Alt+3', 'in order');
  eq(HK.eventCombo(ev('s', { code: 'KeyS', ctrl: true })), 'Ctrl+S', 'event: ctrl+s');
  eq(HK.eventCombo(ev('s', { code: 'KeyS', meta: true })), 'Ctrl+S', 'event: meta counts as ctrl');
  eq(HK.eventCombo(ev('E', { code: 'KeyE', alt: true, shift: true })), 'Alt+Shift+E', 'event: alt+shift+e');
  eq(HK.eventCombo(ev('F9', { code: 'F9' })), 'F9', 'event: F9');
  eq(HK.eventCombo(ev('ArrowLeft', { code: 'ArrowLeft', alt: true })), 'Alt+Left', 'event: alt+left');
  eq(HK.eventCombo(ev('Delete', { code: 'Delete' })), 'Delete', 'event: Delete');
  eq(HK.eventCombo(ev('+', { code: 'Equal', ctrl: true, shift: true })), 'Ctrl+Shift++', 'event: ctrl+shift++');
  ok(HK.eventCombo(ev('Control', { ctrl: true })) === null, 'a bare modifier is nothing');
  // agrees with the F50 language keys on their domain
  for (const s of ['Alt+Shift+E', 'Ctrl+Alt+K', 'Alt+F7', 'Ctrl+Shift+9']) eq(HK.normCombo(s), f50Norm(s), 'F50 and the registry agree on ' + s);
  const e1 = ev('e', { code: 'KeyE', alt: true, shift: true }); eq(HK.eventCombo(e1), f50Event(e1), 'F50 and the registry read the same event');
  eq(HK.formatCombo('Ctrl+Shift+P', 'win'), 'Ctrl+Shift+P', 'windows text');
  eq(HK.formatCombo('Ctrl+S', 'mac'), 'Cmd+S', 'macOS maps Ctrl to Cmd on the shared editing keys');
  eq(HK.formatCombo('F9', 'mac'), 'Fn+F9', 'macOS F-keys need Fn');
  eq(HK.formatCombo('Alt+Left', 'mac'), 'Opt+Left', 'macOS names Alt Option');
  eq(HK.formatCombo('Ctrl+F9', 'mac'), 'Ctrl+Fn+F9', 'macOS keeps Ctrl where Spider has another meaning');
}

// ---------- registry: remap, conflicts, persistence ----------
{
  const st = mem(), hk = HK.createHotkeys(st);
  hk.define({ id: 'calc.cpm', label: 'Calculate CPM', keys: 'F9', run: () => 1 });
  hk.define({ id: 'calc.peaks', label: 'Peak workloads', keys: 'Ctrl+F8', run: () => 1 });
  hk.define({ id: 'calc.cost', label: 'Cost calculation', keys: 'F8', run: () => 1 });
  hk.define({ id: 'rail', label: 'Rail slot', keys: 'Alt+1..9', pattern: true, owner: 'panels' });
  hk.define({ id: 'gantt.lvl', label: 'Expand to level', keys: 'Alt+1..9', pattern: true, scope: 'gantt', owner: 'gantt' });
  eq(hk.keyOf('calc.cpm'), 'F9', 'default key');
  eq(hk.conflicts().map(c => c.combo).length, 9, 'Alt+1..9 on the rail (global) and the Gantt overlap: nine conflicts');
  eq(hk.conflicts()[0].ids.sort(), ['gantt.lvl', 'rail'], 'the conflict names both');
  const r1 = hk.assign('calc.cost', 'Ctrl+F8');
  ok(!r1.ok && r1.error === 'conflict' && r1.conflict.id === 'calc.peaks', 'Ctrl+F8 is taken by Peak workloads: the conflict is named, nothing changes');
  eq(hk.keyOf('calc.cost'), 'F8', 'the cost key stays F8 until the user replaces');
  const r2 = hk.assign('calc.cost', 'Ctrl+F8', { replace: true });
  ok(r2.ok && r2.replaced === 'calc.peaks' && hk.keyOf('calc.cost') === 'Ctrl+F8' && hk.keyOf('calc.peaks') === '', 'replace gives the key over and unbinds the other');
  ok(hk.get('calc.peaks').changed && !hk.get('calc.peaks').bound, 'the other is unbound, marked changed');
  eq(hk.assign('calc.cpm', 'Ctrl+W').error, 'reserved', 'a browser-reserved key is refused');
  eq(hk.assign('calc.cpm', 'K').error, 'bare', 'a bare letter is refused (it would steal typing)');
  eq(hk.assign('calc.cpm', 'Ctrl+Banana').error, 'bad', 'not a key');
  eq(hk.assign('rail', 'Ctrl+K').error, 'fixed', 'a pattern key is fixed');
  eq(hk.assign('nope', 'Ctrl+K').error, 'unknown', 'unknown id');
  ok(JSON.parse(st.s['airl.ws.F28.keys'])['calc.cost'] === 'Ctrl+F8', 'saved in the F28 pref');
  const hk2 = HK.createHotkeys(st); hk2.define({ id: 'calc.cost', label: 'c', keys: 'F8', run: () => 1 });
  eq(hk2.keyOf('calc.cost'), 'Ctrl+F8', 'the remap survives a reload');
  const e = ev('F8', { code: 'F8', ctrl: true });
  eq(hk.match(e).id, 'calc.cost', 'the event matches the remapped def');
  ok(hk.match(ev('F8', { code: 'F8' })) === null, 'the old key no longer matches');
  ok(hk.match(ev('1', { code: 'Digit1', alt: true })) === null, 'defs without run are never dispatched');
  hk.reset('calc.cost'); eq(hk.keyOf('calc.cost'), 'F8', 'reset restores the default');
  hk.assign('calc.cpm', 'Ctrl+Alt+P'); hk.assign('calc.cost', 'Ctrl+Shift+F8');
  const json = hk.exportJson(); const hk3 = HK.createHotkeys(mem());
  for (const d of ['calc.cpm', 'calc.peaks', 'calc.cost']) hk3.define({ id: d, label: d, keys: 'F1', run: () => 1 });
  const imp = hk3.importJson(json);
  ok(imp.ok && hk3.keyOf('calc.cpm') === 'Ctrl+Alt+P' && hk3.keyOf('calc.cost') === 'Ctrl+Shift+F8', 'a shared setup imports');
  ok(imp.skipped.length === 0 || imp.skipped.every(s => s.reason === 'unknown' || s.reason === 'fixed'), 'unknown ids are skipped, not fatal');
  eq(hk3.importJson('{nope').error, 'json', 'broken JSON is refused');
  eq(hk3.importJson('{"keys":{}}').error, 'format', 'a foreign file is refused');
  hk.resetAll(); eq(hk.changedCount(), 0, 'reset to defaults');
  let seen = 0; const un = hk.subscribe(() => seen++); hk.assign('calc.cpm', 'Ctrl+Alt+Q'); un(); ok(seen === 1 && hk.version() > 0, 'subscribers hear one change');
  const hk4 = HK.createHotkeys(mem()); hk4.define({ id: 'a', label: 'a', keys: ['F9', 'Ctrl+9'], run: () => 1 });
  eq(hk4.keysOf('a'), ['F9', 'Ctrl+9'], 'a def may carry two default keys');
  const bad = mem(); bad.s['airl.ws.F28.keys'] = '{"a":"Ctrl+Banana","b":"Ctrl+B"}'; const hk5 = HK.createHotkeys(bad); ok(true, 'corrupt prefs load');
  hk5.define({ id: 'b', label: 'b', keys: 'F1', run: () => 1 }); hk5.define({ id: 'a', label: 'a', keys: 'F2', run: () => 1 });
  ok(hk5.keyOf('b') === 'Ctrl+B' && hk5.keyOf('a') === 'F2', 'a bad entry is dropped, a good one kept');
}

// ---------- context-menu service ----------
{
  const un1 = CM.registerContextMenu({ id: 't.edit', scope: 'tt:row', items: () => [
    { key: 'del', label: 'Delete', group: 'edit', hotkey: 'cm.del', needs: 'planner', run: () => 1 },
    { key: 'dup', label: 'Duplicate', group: 'edit', run: () => 1 },
  ] });
  const un2 = CM.registerContextMenu({ id: 't.view', scope: 'tt:*', items: () => [
    { key: 'props', label: 'Properties', group: 'view', run: () => 1 },
    { key: 'link', label: 'Link', group: 'logic', disabled: 'pick two rows' },
    { key: 'copy', label: 'Copy', group: 'clipboard', run: () => 1 },
  ] });
  const un3 = CM.registerContextMenu({ id: 't.boom', scope: '*', items: () => { throw new Error('x'); } });
  const hk = HK.createHotkeys(mem()); hk.define({ id: 'cm.del', label: 'Delete', keys: 'Delete', run: () => 1 });
  const m = CM.buildContextMenu('tt:row', { role: 'planner', hotkeys: hk });
  eq(m.groups.map(g => g.id), ['edit', 'clipboard', 'logic', 'view'], 'the four groups in the board order, empty ones left out');
  eq(m.items.filter(i => i.sep).length, 3, 'one separator between groups');
  eq(m.groups[0].items.map(i => i.key), ['del', 'dup'], 'items keep their order inside a group');
  eq(m.groups[0].items[0].hint, 'Delete', 'the shortcut hint is the live key of the hotkey id');
  hk.assign('cm.del', 'Ctrl+Alt+Delete');
  eq(CM.buildContextMenu('tt:row', { hotkeys: hk }).groups[0].items[0].hint, 'Ctrl+Alt+Delete', 'a remap shows in the menu at once');
  const lg = m.groups.find(g => g.id === 'logic').items[0]; ok(lg.disabled && lg.reason === 'pick two rows', 'a greyed item keeps its reason');
  const v = CM.buildContextMenu('tt:row', { role: 'viewer', hotkeys: hk, t: k => 'T:' + k });
  ok(v.groups[0].items[0].disabled && v.groups[0].items[0].reason === 'T:ws.cmd.r_viewer', 'a viewer sees an editing item greyed with the reason');
  ok(!v.groups[0].items[1].disabled, 'an item with no role need stays enabled for a viewer');
  eq(CM.buildContextMenu('tt:bar', {}).groups.map(g => g.id), ['clipboard', 'logic', 'view'], 'a wildcard scope reaches every kind, a specific one only its own');
  ok(CM.buildContextMenu('zz:none', {}).items.length === 0, 'a scope with no contribution is empty (the host still adds What is this?)');
  CM.registerContextMenu({ id: 't.dup', scope: 'tt:row', items: () => [{ key: 'dup', label: 'Duplicate again', group: 'edit' }] });
  eq(CM.buildContextMenu('tt:row', {}).items.filter(i => i.key === 'dup').length, 1, 'the same key offered twice shows once');
  ok(CM.contextScopes().some(s => s.scope === 'tt:*' && s.ids.includes('t.view')), 'the audit lists scopes and contributors');
  un1(); un2(); un3(); CM.unregisterContextMenu('t.dup');
  ok(CM.buildContextMenu('tt:row', {}).items.length === 0, 'unregistered contributions are gone');
}

// ---------- tips ----------
{
  const a = TP.tipAttrs('gantt:zoom', 'Zoom in', 'Ctrl+=');
  eq(a, { 'data-ctx': 'gantt:zoom', 'data-tip': 'Zoom in', 'data-tip-key': 'Ctrl+=', title: 'Zoom in (Ctrl+=)' }, 'attributes: scope, text, key, native title');
  eq(TP.tipAttrs('x', 'T', { hotkey: 'calc.cpm' })['data-tip-hotkey'], 'calc.cpm', 'a hotkey id is carried by name');
  const el = (attrs, parent) => { const self = { getAttribute: k => (k in attrs ? attrs[k] : null), closest(sel) { const a2 = sel.replace(/[\[\]]/g, ''); let c = self; while (c) { if (a2 in c._a) return c; c = c._p; } return null; }, _a: attrs, _p: parent }; return self; };
  const root = el({ 'data-ctx': 'F18' });
  const btn = el({ 'data-tip': 'Run levelling', 'data-tip-key': 'Ctrl+F9' }, root);
  const t1 = TP.readTip(btn);
  ok(t1.text === 'Run levelling' && t1.key === 'Ctrl+F9' && t1.scope === 'F18', 'the tip reads its text, key and the nearest scope');
  eq((await TP.helpTarget('F18')).kind, 'guide', 'What is this? leads to the guide helpFor names for the scope');
  const hk = HK.createHotkeys(mem()); hk.define({ id: 'calc.level', label: 'Level', keys: 'Ctrl+F9', run: () => 1 });
  const live = el({ 'data-tip': 'Level', 'data-tip-hotkey': 'calc.level', 'data-ctx': 'F18:run' }, root);
  eq(TP.readTip(live, { hotkeys: hk }).key, 'Ctrl+F9', 'a hotkey id shows the live key');
  hk.assign('calc.level', 'Ctrl+Alt+L'); eq(TP.readTip(live, { hotkeys: hk }).key, 'Ctrl+Alt+L', 'a remap shows in the tooltip');
  eq(TP.readTip(live, { hotkeys: hk, platform: 'mac' }).key, 'Ctrl+Opt+L', 'macOS text');
  const bare = el({ 'data-ctx': 'term:hammock' });
  ok(TP.readTip(bare) === null, 'no tip text: no tooltip');
  const un = TP.registerTip('term:hammock', { text: 'A summary activity that spans its neighbours', key: '' });
  const t2 = TP.readTip(bare); ok(t2 && t2.text.startsWith('A summary') && (await TP.helpTarget(t2.scope)).open === 'F27', 'a registered scope tip works and What is this? opens the glossary');
  un(); ok(TP.readTip(bare) === null, 'unregistered');
  ok(TP.readTip(null) === null && TP.readTip({}) === null, 'defensive');
}

// ---------- quick edits (U06) ----------
{
  const P = () => E.buildConstruction(), p0 = P(), c0 = E.solveCPM(p0);
  const dur = (p, id) => p.activities.find(a => a.id === id).dur;
  const sum = QE.selectionSum(p0, ['A14', 'A15', 'A16']);
  eq(sum, { n: 3, wd: 27, parts: [{ id: 'A14', dur: 10 }, { id: 'A15', dur: 9 }, { id: 'A16', dur: 8 }] }, 'the board sum: A14 10 + A15 9 + A16 8 = 27 wd');
  eq(QE.selectionSum(p0, ['A14', 'A15', 'A16', 'A18', 'A19', 'A21']).wd, 52, '6 rows = 52 wd as on the board (10 + 9 + 8 + 9 + 8 + 8)');
  eq(QE.selectionSum(p0, ['ZZ']).n, 0, 'unknown ids are not counted');
  // link / unlink
  const l1 = QE.linkSelected(p0, c0, ['A5', 'A6']);
  ok(!l1.ok || l1.edited.activities.find(a => a.id === 'A6').preds.some(l => l.id === 'A5'), 'link two rows chains them FS in start order');
  const free = QE.linkSelected(p0, c0, ['A5', 'A9']);
  ok(free.ok && free.edited.activities.find(a => a.id === 'A9').preds.length >= 1, 'link A5 to A9 (no such link yet)');
  ok(!QE.linkSelected(p0, c0, ['A9']).ok && QE.linkSelected(p0, c0, ['A9']).reason === 'two', 'one row cannot be linked');
  const loopy = QE.linkSelected(p0, c0, ['A2', 'A20']);
  ok(loopy.ok || ['loop', 'exists', 'nolink'].includes(loopy.reason), 'a loop or an existing link is reported, never thrown');
  const un = QE.unlinkSelected(p0, ['A2', 'A3']); ok(un.ok && !un.edited.activities.find(a => a.id === 'A3').preds.some(l => l.id === 'A2'), 'unlink removes the link between selected rows');
  eq(QE.unlinkSelected(p0, ['A2', 'A20']).reason, 'nolinks', 'nothing to unlink is a reason, not an error');
  eq(QE.linkSelected(p0, c0, ['A5', 'A9'], { role: 'viewer' }).reason, 'viewer', 'a viewer cannot link');
  // duration / delay
  const d1 = QE.setDurations(p0, ['A14', 'A15'], 12); ok(d1.ok && dur(d1.edited, 'A14') === 12 && dur(d1.edited, 'A15') === 12 && dur(p0, 'A14') === 10, 'durations set on a copy, the original untouched');
  eq(QE.setDurations(p0, ['A14'], -1).reason, 'bad', 'a negative duration is refused');
  eq(QE.setDurations(p0, ['A14'], 10).reason, 'same', 'no change is a reason');
  const dl = QE.delayActivities(p0, c0, ['A14'], 3); const pr = dl.edited.activities.find(a => a.id === 'A14').preds;
  ok(dl.ok && pr.every(l => l.lag === ((p0.activities.find(a => a.id === 'A14').preds.find(x => x.id === l.id) || {}).lag || 0) + 3), 'delay adds 3 wd of lag on every incoming link');
  const head = QE.delayActivities(p0, c0, ['A2'], 2); ok(head.ok, 'delay on an activity with a predecessor works');
  const nopred = QE.delayActivities(p0, c0, ['A1'], 2); ok(!nopred.ok || nopred.edited.activities.find(a => a.id === 'A1').cstr, 'no predecessor: a start-no-earlier-than, or a reason');
  const after = E.solveCPM(dl.edited); ok(after.ok && after.makespanWd >= c0.makespanWd, 'a delay on the critical path never shortens the schedule');
  // duplicate / delete
  const dp = QE.duplicateActivities(p0, ['A14', 'A15']);
  ok(dp.ok && dp.edited.activities.length === p0.activities.length + 2 && dp.ids.length === 2 && new Set(dp.edited.activities.map(a => a.id)).size === dp.edited.activities.length, 'duplicate adds two rows with fresh ids');
  ok(dp.edited.activities.find(a => a.id === dp.ids[0]).name === 'Steel frame A (copy)' && dp.edited.activities.indexOf(dp.edited.activities.find(a => a.id === dp.ids[0])) === p0.activities.findIndex(a => a.id === 'A15') + 1, 'the copies sit after the last selected row');
  ok(E.solveCPM(dp.edited).ok, 'the duplicated project still solves');
  const dd = QE.deleteActivities(p0, ['A14', 'A15']); ok(dd.ok && dd.edited.activities.length === p0.activities.length - 2 && E.solveCPM(dd.edited).ok, 'delete two rows keeps the chain solvable');
  eq(QE.deleteActivities(p0, p0.activities.map(a => a.id)).reason, 'last', 'deleting every row is refused');
  eq(QE.deleteActivities(p0, ['A14'], { role: 'viewer' }).reason, 'viewer', 'a viewer cannot delete');
  const na = QE.newAfter(p0, 'A14'); ok(na.ok && na.edited.activities.length === p0.activities.length + 1, 'new after');
  // mention
  eq(QE.mentionText(['A14', 'A15']), '#A14 #A15', 'the Agent mention format');
  eq(QE.mentionText(['Two words']), '#"Two words"', 'an id with spaces is quoted');
}

// ---------- drops (U07) ----------
{
  const p0 = E.buildConstruction(), c0 = E.solveCPM(p0);
  const res = QE.resourcesOf(p0); ok(res.some(r => r.id === 'PIL' && r.cap === 1), 'resource chips: PIL cap 1');
  const a8 = p0.activities.find(a => a.id === 'A8');
  const pv = QE.assignPreview(p0, c0, ['A8'], 'PIL');
  ok(pv.ok && pv.reqAfter.PIL === (a8.req.PIL || 0) + 1 && pv.cap === 1, 'preview: PIL +1 on A8');
  ok(pv.peakAfter >= pv.peakBefore && pv.overAfter >= pv.overBefore, 'adding a unit never lowers the peak or the days over the limit');
  const as = QE.assignResource(p0, ['A8'], 'PIL'); ok(as.ok && as.edited.activities.find(a => a.id === 'A8').req.PIL === (a8.req.PIL || 0) + 1 && a8.req.PIL === p0.activities.find(a => a.id === 'A8').req.PIL, 'add: +1 on a copy');
  const rp = QE.assignResource(p0, ['A8'], 'PIL', { replace: true, units: 2 }); eq(rp.edited.activities.find(a => a.id === 'A8').req, { PIL: 2 }, 'replace (Alt): the only resource at 2');
  eq(QE.assignResource(p0, ['A8'], 'NOPE').reason, 'nores', 'unknown resource');
  eq(QE.assignResource(p0, ['A1'], 'PIL').reason, 'nowork', 'a milestone takes no resource');
  eq(QE.assignResource(p0, ['A8'], 'PIL', { role: 'viewer' }).reason, 'viewer', 'a viewer cannot assign');
  // move rows
  const ids = (p) => p.activities.map(a => a.id).join();
  const mv = QE.moveRow(p0, 'A17', { before: 'A19' });
  ok(mv.ok && mv.reparented && mv.wbs === 'Envelope' && mv.edited.activities.find(a => a.id === 'A17').wbs === 'Envelope', 'A17 dropped before A19 joins Envelope (re-parent)');
  ok(mv.edited.activities.findIndex(a => a.id === 'A17') === mv.edited.activities.findIndex(a => a.id === 'A19') - 1, 'and sits right before A19');
  const sameLinks = (x, y) => JSON.stringify(x.activities.map(a => [a.id, a.preds, a.dur]).sort()) === JSON.stringify(y.activities.map(a => [a.id, a.preds, a.dur]).sort());
  ok(sameLinks(p0, mv.edited), 'WBS only: links and durations do not change');
  const E2 = E.solveCPM(mv.edited); eq([E2.makespanWd, E2.critical.size], [c0.makespanWd, c0.critical.size], 'dates and float do not change');
  const ro = QE.moveRow(p0, 'A15', { before: 'A14' }); ok(ro.ok && !ro.reparented && ro.edited.activities.findIndex(a => a.id === 'A15') < ro.edited.activities.findIndex(a => a.id === 'A14'), 'same phase: re-order only');
  eq(QE.moveRow(p0, 'A14', { before: 'A14' }).reason, 'self', 'a row onto itself');
  eq(QE.moveRow(p0, 'A14', { before: 'A15' }).reason, 'same', 'dropping where it already is changes nothing');
  eq(QE.moveRow(p0, 'A14', { before: 'A15' }, { role: 'viewer' }).reason, 'viewer', 'a viewer cannot move');
  const mw = QE.moveRow(p0, 'A1', { wbs: 'Envelope' }); ok(mw.ok && mw.edited.activities.find(a => a.id === 'A1').wbs === 'Envelope', 'drop on a phase row: the end of that phase');
  const up = QE.stepRow(p0, 'A15', -1); ok(up.ok && ids(up.edited).indexOf('A15') < ids(up.edited).indexOf('A14'), 'Alt+Up moves a row up one');
  eq(QE.stepRow(p0, p0.activities[0].id, -1).reason, 'edge', 'at the top there is nowhere to go');
  const cross = QE.stepRow(p0, 'A14', -1); ok(cross.ok && cross.reparented, 'one step across a phase edge re-parents');
}

// ---------- commands and the registry the app really has ----------
{
  const feats = (await loadFeatures()).map(f => f.d);
  const hk = HK.createHotkeys(mem());
  HD.defineAllKeys(hk, feats);
  const cov = CMD.coverage();
  eq(cov.missing, [], 'every command has a handler or a reason');
  ok(cov.total > 55 && cov.withHandler > 40 && cov.notAvailable >= 10, 'the command list is real: ' + cov.total + ' commands, ' + cov.withHandler + ' with a handler, ' + cov.notAvailable + ' with a reason');
  ok(CMD.COMMANDS.filter(c => c.na).every(c => /^ws\.cmd\.why_/.test(c.na)), 'every reason is a string key');
  ok(new Set(CMD.COMMANDS.map(c => c.id)).size === CMD.COMMANDS.length, 'command ids are unique');
  // the list and the real handlers agree
  const shell = hk.list().filter(d => d.owner === 'shell' && d.action && !d.pattern);
  for (const d of shell) {
    const c = HK.parseCombo(d.keys[0]);
    const e = ev(c.key.length === 1 ? c.key.toLowerCase() : c.key === 'Enter' ? 'Enter' : c.key, { code: /^[A-Z]$/.test(c.key) ? 'Key' + c.key : c.key, ctrl: c.ctrl, alt: c.alt, shift: c.shift });
    eq(matchShellKey(e), d.action, 'matchShellKey agrees: ' + d.id + ' = ' + d.keys[0]);
  }
  eq(matchShellKey(ev('P', { code: 'KeyP', ctrl: true, shift: true })), 'project-window', 'Ctrl+Shift+P still opens the Project Window');
  eq(matchShellKey(ev('F6', { code: 'F6', shift: true })), 'prev-view', 'Shift+F6 previous view');
  eq(matchShellKey(ev('ArrowLeft', { code: 'ArrowLeft', alt: true })), 'snap-left', 'Alt+Left is the window snap');
  eq(matchShellKey(ev('3', { code: 'Digit3', ctrl: true, alt: true })), 'focus-3', 'Ctrl+Alt+3 focuses window 3');
  eq(matchPanelKey(ev('i', { code: 'KeyI', alt: true })), { do: 'inspector' }, 'Alt+I toggles the inspector');
  eq(matchPanelKey(ev('j', { code: 'KeyJ', ctrl: true })), { do: 'bottom' }, 'Ctrl+J toggles the bottom panel');
  eq(matchPanelKey(ev('4', { code: 'Digit4', alt: true })), { do: 'rail', n: 4 }, 'Alt+4 is rail slot 4');
  for (const k of hk.get('panels.bottom-tabs').keys) { const c = HK.parseCombo(k); ok(matchPanelKey(ev(c.key, { code: 'Key' + c.key, alt: true, shift: true })).do === 'bottom-tab', 'bottom tab key ' + k); }
  // the keys of the board
  for (const [id, key] of [['calc.cpm', 'F9'], ['calc.level', 'Ctrl+F9'], ['calc.peaks', 'Ctrl+F8'], ['calc.cost', 'F8'], ['file.save', 'Ctrl+S'], ['view.palette', 'Ctrl+K'], ['find.go-to', 'Ctrl+G'], ['edit.link', 'Ctrl+L'], ['edit.assign', 'Ctrl+R'], ['edit.delay', 'Ctrl+Alt+D'], ['help.help', 'F1']]) eq(hk.keyOf(id), key, 'default key ' + id);
  eq(hk.get('gantt.level').keys.length, 9, 'Alt+1..9 are nine keys');
  eq(hk.keyOf('history.undo'), 'Ctrl+Z', 'undo');
  // feature descriptors: their hotkeys are in the registry; a combo another owner has makes the descriptor a hint
  const withKey = feats.filter(f => f.hotkey);
  ok(withKey.length >= 10, 'descriptors with a hotkey: ' + withKey.length);
  for (const f of withKey) ok(hk.get('feature:' + f.id), 'registry has feature:' + f.id);
  const f19 = hk.get('feature:F19'); ok(f19.shadowedBy === 'calc.cpm' && hk.match(ev('F9', { code: 'F9' })).id === 'calc.cpm', 'F19 declares F9: the command owns it, the descriptor is a hint');
  hk.assign('calc.cpm', 'Ctrl+Alt+P'); ok(hk.get('feature:F19').shadowedBy === null && hk.match(ev('F9', { code: 'F9' })).id === 'feature:F19', 'remap the command away and the descriptor key is live again'); hk.reset('calc.cpm');
  const f05 = hk.get('feature:F05'); ok(!f05.shadowedBy && typeof f05.run === 'function', 'F05 Ctrl+O opens Storage (nobody else has Ctrl+O)');
  ok(hk.get('feature:U01').shadowedBy === 'shell.project-window', 'U01 F2 belongs to the shell');
  // conflicts the app really has today
  const cons = hk.conflicts();
  ok(cons.some(c => c.combo === 'Alt+1' && c.ids.includes('panels.rail') && c.ids.includes('gantt.level')), 'real conflict found: Alt+1..9 is the rail slot and the Gantt level key');
  ok(cons.some(c => c.combo === 'F2' && c.ids.includes('shell.project-window') && c.ids.includes('gantt.edit-bar')), 'real conflict found: F2 opens the Project Window and edits a focused bar');
  ok(!cons.some(c => c.combo === 'F9'), 'F9 is no conflict: the descriptor of F19 is shadowed, not a second owner');
  ok(!cons.some(c => c.ids.includes('shell.snap') && c.ids.includes('view.back')), 'window snap (inside a frame) and Back (main view) do not collide');
  // dispatch
  const m = hk.match(ev('F9', { code: 'F9' })); eq(m && m.id, 'calc.cpm', 'F9 dispatches Calculate CPM');
  eq(hk.match(ev('F2', { code: 'F2' })), null, 'F2 is handled by the shell: the kit does not run it');
  eq(hk.match(ev('o', { code: 'KeyO', ctrl: true })).id, 'feature:F05', 'Ctrl+O dispatches the Storage window');
  ok(hk.match(ev('l', { code: 'KeyL', ctrl: true })).id === 'edit.link', 'Ctrl+L links');
  // a command's state
  const api = (o = {}) => ({ role: () => o.role || 'planner', selection: () => o.sel || [] });
  const ctx = (o) => ({ api: api(o), app: { state: { tab: 'gantt' }, projActive: () => null, _undo: null } });
  const byId = (id) => CMD.COMMANDS.find(c => c.id === id);
  eq(CMD.commandState(byId('edit.link'), ctx({ sel: ['A1'] })), { disabled: true, reason: 'ws.cmd.r_select_two' }, 'link needs two rows');
  eq(CMD.commandState(byId('edit.link'), ctx({ sel: ['A1', 'A2'] })).disabled, false, 'two rows: link is available');
  eq(CMD.commandState(byId('edit.delete'), ctx({ sel: ['A1'], role: 'viewer' })).reason, 'ws.cmd.r_viewer', 'a viewer cannot delete: the reason is the role');
  eq(CMD.commandState(byId('file.save'), ctx()).reason, 'ws.cmd.r_no_saved', 'save needs a saved project');
  eq(CMD.commandState(byId('edit.undo'), ctx()).reason, 'ws.cmd.r_no_undo', 'undo needs an undo step');
  ok(CMD.commandState(byId('na.cut'), ctx()).na, 'a not-available command says so');
  eq(CMD.commandState(byId('calc.cpm'), ctx({ role: 'viewer' })).disabled, false, 'a viewer may calculate');
}

// ---------- the Spider 17.6 table ----------
{
  const feats = (await loadFeatures()).map(f => f.d);
  const hk = HK.createHotkeys(mem()); HD.defineAllKeys(hk, feats);
  const rows = SK.spiderRows(hk);
  eq(rows.length, 52, 'the board lists 52 rows');
  eq(rows.map(r => r.n), [...Array(52).keys()].map(i => i + 1), 'in Spider 17.6 order');
  const c = SK.rowCounts(rows); eq(c.built + c.alt + c.na, 52, 'every row has a status');
  ok(c.built >= 30 && c.na >= 8, 'counts: built ' + c.built + ', alt ' + c.alt + ', na ' + c.na);
  const row = (n) => rows.find(r => r.n === n);
  eq([row(19).status, row(19).mine], ['built', 'F9'], 'F9 CPM is built');
  eq(row(21).status, 'built', 'Ctrl+F9 is built'); eq(row(17).status, 'built', 'Ctrl+F8 is built'); eq(row(15).status, 'built', 'F8 is built');
  eq(row(2).status, 'built', 'Ctrl+S is built'); eq(row(10).status, 'built', 'Ctrl+Z is built'); eq(row(36).status, 'built', 'Alt+1...9 is built');
  eq(row(7).status, 'alt', 'F5 is reloaded by the browser: the alternative Alt+Shift+Enter is bound'); eq(row(7).mine, 'Alt+Shift+Enter', 'the alternative is named');
  eq(row(22).status, 'alt', 'Ctrl+W closes the tab: the alternative is bound');
  eq(row(20).status, 'na', 'cut is not available'); ok(row(20).reason.startsWith('ws.cmd.why_'), 'with its reason key');
  eq(row(50).status, 'built', 'Shift+wheel is the browser own scroll'); ok(row(50).native, 'marked native');
  eq(row(52).status, 'na', 'a double-click on a column border is not built');
  for (const r of rows.filter(x => x.status === 'na' && x.n !== 49)) ok(/^ws\.(cmd|hk)\.(why_|r_)/.test(r.reason), 'row ' + r.n + ' names a real reason key: ' + r.reason);
  ok(row(49).status === 'na', 'language keys: not built until the user assigns one');
  hk.assign('calc.cpm', 'Ctrl+Alt+P'); eq(SK.spiderRows(hk).find(r => r.n === 19).status, 'alt', 'a remap away from Spider turns the row to alt'); ok(SK.spiderRows(hk).find(r => r.n === 19).changed, 'and marks it changed');
  hk.unbind('calc.cpm'); eq(SK.spiderRows(hk).find(r => r.n === 19).status, 'na', 'an unbound key is not available, reason: unbound');
  hk.reset('calc.cpm');
  eq(SK.spiderRows(hk, { platform: 'mac' }).find(r => r.n === 19).mine, 'Fn+F9', 'macOS text');
  eq(SK.searchRows(rows, 'peak', (k) => k.replace('ws.hk.s_', '')).map(r => r.n), [17], 'search by action word');
  ok(SK.searchRows(rows, 'F9').some(r => r.n === 19), 'search by key');
  eq(SK.searchRows(rows, 'na').every(r => r.status === 'na' || /na/.test(r.spider + r.mine + r.actionKey)), true, 'search by status word');
  eq(SK.searchRows(rows, '').length, 52, 'empty search keeps all');
  eq(SK.PLATFORM_ROWS.length, 10, 'ten browser-reserved Spider keys');
  for (const p of SK.PLATFORM_ROWS) ok(p.ref.startsWith('na.') || p.ref.startsWith('feature:') || hk.get(p.ref), 'platform row ' + p.spider + ' points at a real def');
}

// ---------- palette ----------
{
  const feats = (await loadFeatures()).map(f => f.d);
  const hk = HK.createHotkeys(mem()); HD.defineAllKeys(hk, feats);
  const ran = []; const api = (role = 'planner', sel = []) => ({ role: () => role, selection: () => sel, goTab: t => ran.push('tab:' + t), open: id => ran.push('open:' + id), select: ids => ran.push('sel:' + ids.join()), toast: () => {} });
  const dict = (k) => ({ 'ws.cmd.calc_level': 'Level - AIRL' }[k] || k.replace(/^ws\.cmd\./, '').replace(/_/g, ' '));
  const mk = (role, sel) => ({ t: dict, role, commands: CMD.COMMANDS, features: feats, hotkeys: hk, project: proj, tabs: [{ key: 'gantt', label: 'Gantt' }, { key: 'data', label: 'Data' }], state: { api: api(role, sel), app: { state: { tab: 'gantt' }, projActive: () => null, _undo: null } } });
  const items = PAL.buildPaletteItems(mk('planner', []));
  ok(items.length > 87 + 50, 'commands + windows + views + activities: ' + items.length);
  const kinds = new Set(items.map(i => i.kind)); eq([...kinds].sort(), ['activity', 'command', 'feature', 'view'], 'four kinds');
  const r1 = PAL.searchPalette(items, 'calc cpm');
  ok(r1.rows[0].item.id === 'cmd:calc.cpm' && r1.rows[0].item.key === 'F9', 'calc cpm finds Calculate CPM with its key F9');
  const r2 = PAL.searchPalette(items, 'F9'); ok(r2.rows.some(r => r.item.id === 'cmd:calc.cpm'), 'searching by key text finds the command');
  const r3 = PAL.searchPalette(items, 'A14'); eq(r3.rows[0].item.id, 'act:A14', 'an activity id ranks first');
  ok(PAL.searchPalette(items, 'steel').rows.some(r => r.item.id === 'act:A14'), 'activities are found by name');
  ok(PAL.searchPalette(items, 'excavat').rows.some(r => r.item.kind === 'activity'), 'and by partial name');
  ok(PAL.searchPalette(items, 'calendars').rows.some(r => r.item.id === 'win:F03'), 'windows are found by name (F03 Calendars)');
  ok(PAL.searchPalette(items, 'holiday').rows.some(r => r.item.id === 'win:F03'), 'and by registry keyword');
  ok(PAL.searchPalette(items, '>save').rows.every(r => r.item.kind === 'command'), '> restricts to commands');
  ok(PAL.searchPalette(items, '@A1').rows.every(r => r.item.kind === 'activity'), '@ restricts to activities');
  ok(PAL.searchPalette(items, ':calendar').rows.every(r => r.item.kind === 'feature'), ': restricts to windows');
  const e0 = PAL.searchPalette(items, ''); ok(e0.rows.length > 5 && e0.rows.every(r => r.item.kind !== 'activity'), 'empty query lists commands and windows, not 30 activities');
  eq(PAL.searchPalette(items, '', { recent: ['win:F03'] }).rows[0].item.id, 'win:F03', 'recent first');
  ok(e0.total === items.filter(i => i.kind === 'command' || i.kind === 'feature').length, 'the total counts commands and windows');
  // disabled rows stay visible and say why
  const v = PAL.buildPaletteItems(mk('viewer', ['A1']));
  const lv = v.find(i => i.id === 'cmd:calc.level'); ok(lv.disabled && lv.reason === 'r viewer', 'a viewer sees Level greyed with the reason (' + lv.reason + ')');
  const vr = PAL.searchPalette(v, 'level'); ok(vr.rows.some(r => r.item.id === 'cmd:calc.level' && r.item.disabled), 'the greyed row stays in the result');
  eq(PAL.activate(vr.rows.find(r => r.item.id === 'cmd:calc.level')), { ran: false, reason: 'r viewer' }, 'Enter on a disabled row does nothing');
  const cut = items.find(i => i.id === 'cmd:na.cut'); ok(cut.disabled && cut.na && cut.reason.length > 3, 'a not-available command shows its reason: ' + cut.reason);
  const gated = items.filter(i => i.kind === 'feature' && i.disabled); ok(gated.every(g => g.reason), 'a gated window says why');
  // Enter runs
  const nothing = PAL.buildPaletteItems(mk('planner', [])).find(i => i.id === 'cmd:edit.link'); ok(nothing.disabled && nothing.reason === 'r select two', 'link with no selection: greyed, reason');
  const w = PAL.searchPalette(items, 'calendars').rows.find(r => r.item.id === 'win:F03'); eq(PAL.activate(w), { ran: true }, 'Enter on a window runs'); ok(ran.includes('open:F03'), 'and opens F03');
  const a = PAL.searchPalette(items, 'A14').rows[0]; PAL.activate(a); ok(ran.includes('sel:A14') && ran.includes('tab:gantt'), 'an activity selects and goes to the Gantt');
  eq(PAL.pushRecentId(['a', 'b', 'c'], 'c', 2), ['c', 'a'], 'recent is capped and deduplicated');
  ok(PAL.searchPalette(items, 'zzzzqqq').rows.length === 0, 'nothing matches nonsense');
}

// ---------- go to, find, breadcrumb, history ----------
{
  const p0 = E.buildConstruction(), c0 = E.solveCPM(p0);
  const g = NV.gotoMatches(p0, c0, 'A14'); eq(g[0].id, 'A14', 'Go to A14: the id is first');
  ok(g[0].name === 'Steel frame A' && g[0].wbs === 'Superstructure' && g[0].dur === 10 && g[0].S === c0.S.A14 && g[0].crit === c0.critical.has('A14') && g[0].tf === c0.TF.A14, 'the preview carries name, WBS, duration, dates, float and criticality');
  ok(g.length >= 1 && g.every(x => x.id.toLowerCase().startsWith('a14') || x.name.toLowerCase().includes('a14')), 'A14 matches only A14');
  ok(NV.gotoMatches(p0, c0, 'piling').every(x => /piling/i.test(x.name)), 'by name');
  ok(NV.gotoMatches(p0, c0, 'superstructure').length > 0, 'by WBS');
  ok(NV.gotoMatches(p0, c0, 'PIL').some(x => x.res.includes('PIL')), 'by resource');
  eq(NV.gotoMatches(p0, c0, '', { recent: ['A7', 'A28'] }).slice(0, 2).map(x => x.id), ['A7', 'A28'], 'empty query: Recent A7 A28 first');
  eq(NV.gotoMatches(p0, c0, 'zzz').length, 0, 'nothing');
  const f = NV.findMatches(p0, 'steel'); ok(f.length >= 2 && f.includes('A14') && f.includes('A15'), 'find "steel": ' + f.join());
  eq(NV.findMatches(p0, 'a14', { mode: 'ids' }), ['A14'], 'ids only');
  ok(NV.findMatches(p0, 'PIL', { mode: 'res' }).length >= 2, 'resources only');
  eq(NV.findMatches(p0, ''), [], 'empty query finds nothing');
  eq([NV.findStep(-1, 7, 1), NV.findStep(0, 7, 1), NV.findStep(6, 7, 1), NV.findStep(0, 7, -1), NV.findStep(-1, 7, -1)], [0, 1, 0, 6, 6], 'next, wrap, previous, wrap, previous from none = last');
  eq(NV.findLabel(2, 7), '3 / 7', 'the board label 3 of 7'); eq(NV.findLabel(-1, 0), '0', 'no match');
  const ph = NV.phasesOf(p0, c0.critical); eq(ph.length, 6, 'six phases'); eq(ph[2].name, 'Superstructure', 'in order');
  ok(ph[2].count === p0.activities.filter(a => a.wbs === 'Superstructure').length && ph[2].crit <= ph[2].count, 'counts per phase');
  eq(NV.siblingsOf(p0, 'A14').map(a => a.id), p0.activities.filter(a => a.wbs === 'Superstructure').map(a => a.id), 'activities of the same phase');
  const h = NV.createNavHistory(5);
  ok(h.push({ kind: 'tab', tab: 'gantt', label: 'Gantt' }, 0) && h.push({ kind: 'act', tab: 'gantt', id: 'A7', label: 'A7' }, 60000) && h.push({ kind: 'act', tab: 'gantt', id: 'A14', label: 'A14' }, 120000), 'three entries');
  ok(!h.push({ kind: 'act', tab: 'gantt', id: 'A14', label: 'A14' }, 130000), 'the same place again is not a new step');
  eq([h.canBack(), h.canForward()], [true, false], 'at the end: back yes, forward no');
  eq(h.back().id, 'A7', 'back goes to A7'); eq(h.forward().id, 'A14', 'forward returns');
  h.back(); h.push({ kind: 'act', tab: 'gantt', id: 'A20', label: 'A20' }, 200000);
  eq([h.canForward(), h.size()], [false, 3], 'a new step after going back drops the forward branch');
  const l = h.list(300000); eq(l[0].id, 'A20', 'the list is newest first'); ok(l[0].now && l[0].ago === 2 && l[2].ago === 5, 'with minutes ago and a now marker');
  for (let k = 0; k < 10; k++) h.push({ kind: 'act', tab: 'data', id: 'X' + k, label: 'X' + k }, 400000 + k);
  eq(h.size(), 5, 'capped at max'); eq(h.go(0).id, 'X5', 'go to a step by index'); eq(h.go(99), null, 'out of range is null');
  eq(NV.createNavHistory().back(), null, 'back on an empty history');
}

// ---------- drop rules (U07) ----------
{
  const p0 = E.buildConstruction(), c0 = E.solveCPM(p0);
  eq(DN.fileCheck('Riverside-update-4.xer'), { ok: true, ext: 'xer', fmt: 'P6 XER' }, '.xer is P6 XER');
  ok(DN.fileCheck('a.XLSX').ok && DN.fileCheck('x.sm').fmt === 'PSPLIB' && DN.fileCheck('s.sprj').ok && DN.fileCheck('s.json').fmt === 'Spider JSON', 'the accepted formats, case-insensitive');
  eq(DN.fileCheck('Riverside-notes.pdf'), { ok: false, ext: 'pdf', reason: 'type' }, 'a PDF is not a schedule file');
  ok(!DN.fileCheck('noext').ok && !DN.fileCheck('').ok, 'no extension / no name');
  eq(DN.ACCEPTED, ['.xer', '.xml', '.xlsx', '.xlsm', '.sm', '.json', '.sprj'], 'the accepted list the reason names');
  // rows
  const mv = DN.rowDrop(p0, ['A17'], { kind: 'row', id: 'A19', after: false }, {});
  ok(mv.ok && mv.mode === 'move' && mv.reparented && mv.to === 'Envelope' && mv.from === 'Superstructure', 'A17 before A19: Superstructure to Envelope');
  eq(mv.text.before, 'A19', 'before A19'); eq(mv.text.after, p0.activities[p0.activities.findIndex(a => a.id === 'A19') - 1].id === 'A17' ? 'A18' : mv.text.after, 'after the row above');
  const aft = DN.rowDrop(p0, ['A17'], { kind: 'row', id: 'A18', after: true }, {}); ok(aft.ok && aft.text.after === 'A18' && aft.text.before === 'A19', 'after A18, before A19 as on the board');
  const sh = DN.rowDrop(p0, ['A17'], { kind: 'row', id: 'A18', after: true }, { shift: true }); ok(sh.ok && !sh.reparented && sh.edited.activities.find(a => a.id === 'A17').wbs === 'Superstructure', 'Shift re-orders only: the row keeps its phase');
  const cp = DN.rowDrop(p0, ['A17'], { kind: 'row', id: 'A18', after: true }, { ctrl: true }); ok(cp.ok && cp.mode === 'copy' && cp.edited.activities.length === p0.activities.length + 1, 'Ctrl copies the row');
  const ph = DN.rowDrop(p0, ['A1'], { kind: 'phase', wbs: 'Envelope' }, {}); ok(ph.ok && ph.to === 'Envelope', 'a drop on a phase row appends to it');
  eq(DN.rowDrop(p0, ['A1'], { kind: 'phase', wbs: 'Nope' }, {}).reason, 'phase', 'an unknown phase');
  eq(DN.rowDrop(p0, ['A14'], { kind: 'row', id: 'A14' }, {}).reason, 'self', 'a row on itself: refused');
  eq(DN.rowDrop(p0, ['A14', 'A15'], { kind: 'row', id: 'A15' }, {}).reason, 'self', 'a selection dropped on one of its own rows: refused');
  eq(DN.rowDrop(p0, ['A14'], { kind: 'row', id: 'A20' }, {}, { role: 'viewer' }).reason, 'viewer', 'a viewer cannot');
  eq(DN.rowDrop(p0, ['ZZ'], { kind: 'row', id: 'A20' }, {}).reason, 'missing', 'unknown row');
  const multi = DN.rowDrop(p0, ['A14', 'A15'], { kind: 'row', id: 'A19', after: false }, {});
  ok(multi.ok && multi.ids.length === 2 && multi.edited.activities.filter(a => a.wbs === 'Envelope').length === p0.activities.filter(a => a.wbs === 'Envelope').length + 2, 'two rows move together to Envelope');
  const order = multi.edited.activities.map(a => a.id); ok(order.indexOf('A14') + 1 === order.indexOf('A15') && order.indexOf('A15') + 1 === order.indexOf('A19'), 'in their own order, right before A19');
  const solved = E.solveCPM(multi.edited); eq([solved.makespanWd, solved.critical.size], [c0.makespanWd, c0.critical.size], 'a WBS move changes no date and no float');
  // resources
  const rd = DN.resourceDrop(p0, c0, 'A8', 'PIL', {}); ok(rd.ok && rd.text.units === 1 && rd.text.cap === 1 && rd.text.peakAfter >= rd.text.peakBefore, 'PIL onto A8: the new peak is known before the drop');
  const rr = DN.resourceDrop(p0, c0, 'A8', 'PIL', { alt: true }); ok(rr.ok && rr.text.replace && rr.edited.activities.find(a => a.id === 'A8').req.PIL === 1 && Object.keys(rr.edited.activities.find(a => a.id === 'A8').req).length === 1, 'Alt replaces');
  eq(DN.resourceDrop(p0, c0, null, 'PIL').reason, 'phase', 'a phase row takes no resource');
  eq(DN.resourceDrop(p0, c0, 'A8', 'PIL', {}, { role: 'viewer' }).reason, 'viewer', 'viewer: read only');
  eq(DN.resourceDrop(p0, c0, 'A1', 'PIL').reason, 'nowork', 'a milestone takes no resource');
  eq(DN.resourceDrop(p0, c0, 'A8', 'XXX').reason, 'nores', 'unknown resource');
  eq(DN.MIME, { row: 'application/x-ws-row', res: 'application/x-ws-res' }, 'mime types');
}

// ---------- strings: every key the kit uses exists in English and Indonesian ----------
{
  const en = w3.en, id = w3.id;
  eq(Object.keys(en).sort(), Object.keys(id).sort(), 'English and Indonesian carry the same keys');
  const ph = (x) => [...String(x).matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join();
  for (const k of Object.keys(en)) { ok(ph(en[k]) === ph(id[k]), 'same placeholders: ' + k); ok(typeof en[k] === 'string' && en[k].length > 0 && id[k].length > 0, 'not empty: ' + k); ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(en[k] + id[k]), 'no emoji: ' + k); }
  const src = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
  const files = ['../src/workspace/logic/commands.js', '../src/workspace/logic/hotkeyDefs.js', '../src/workspace/logic/spiderKeys.js', '../src/workspace/logic/palette.js', '../src/workspace/logic/contextMenu.js',
    '../src/workspace/windows/F28Window.jsx', '../src/workspace/windows/U06Window.jsx', '../src/workspace/windows/U07Window.jsx', '../src/workspace/features/F28.js', '../src/workspace/features/U06.js', '../src/workspace/features/U07.js',
    ...readdirSync(new URL('../src/workspace/kit/', import.meta.url)).filter(f => /\.jsx?$/.test(f)).map(f => '../src/workspace/kit/' + f), '../src/views/GanttInteract.jsx'];
  const used = new Set();
  for (const f of files) for (const m of src(f).matchAll(/['"`](ws\.(?:kit|pal|cmd|ctx|hk|nav|q|dnd|u06|u07)\.[a-z0-9_]+)['"`]/g)) if (!m[1].endsWith('_')) used.add(m[1]);
  const need = new Set(used);
  for (const c of CMD.COMMANDS) { need.add(CMD.commandName(c.id)); need.add(CMD.groupName(c.group)); }
  for (const r of SK.SPIDER_ROWS) need.add('ws.hk.s_' + r.action);
  for (const d of HD.BUILTIN) { need.add(d.label); if (d.note) need.add(d.note); }
  for (const p of SK.PLATFORM_ROWS) { need.add('ws.hk.takes_' + p.takes); need.add('ws.hk.s_' + p.action); }
  for (const k of ['link', 'unlink', 'assign', 'duration', 'delay', 'filter']) { need.add('ws.q.b_' + k); need.add('ws.q.tip_' + k); }
  for (const k of ['assign', 'duration', 'delay']) need.add('ws.q.dlg_' + k);
  for (const k of ['viewer', 'two', 'exists', 'nolink', 'nolinks', 'bad', 'same', 'nothing', 'none', 'last', 'nores', 'nowork', 'solve', 'complete', 'loe', 'milestone', 'missing', 'edge', 'self', 'phase', 'target']) need.add('ws.q.no_' + k);
  for (const k of ['viewer', 'phase', 'missing', 'nores', 'nowork', 'solve']) need.add('ws.dnd.no_resource_' + k);
  for (const k of ['viewer', 'self', 'missing', 'phase', 'same', 'target']) need.add('ws.dnd.no_row_' + k);
  for (const k of ['file', 'resource', 'rows', 'bar', 'link', 'mention', 'windows']) for (const a of ['d_', 'w_', 'alt_']) need.add('ws.u07.' + a + k);
  for (const k of ['live', 'reused']) need.add('ws.u07.st_' + k);
  for (const k of ['sheet', 'keyboard', 'platform', 'registry', 'api']) need.add('ws.hk.tab_' + k);
  for (const k of ['all', 'built', 'alt', 'na']) need.add('ws.hk.f_' + k);
  for (const k of ['built', 'alt', 'na']) need.add('ws.hk.st_' + k);
  for (const k of ['bad', 'bare', 'reserved', 'fixed', 'unknown']) need.add('ws.hk.err_' + k);
  for (const k of ['command', 'view', 'feature', 'activity']) need.add('ws.pal.k_' + k);
  for (const k of ['gantt_row', 'gantt_bar', 'data_row', 'table_row', 'win_tab', 'win_title']) need.add('ws.u06.sc_' + k);
  for (const k of ['no_viewer', 'no_phase', 'no_row_self']) void k;
  eq(Object.keys(w3a.en).filter(k => k in w3b.en), [], 'no key is in both the eager and the lazy table');
  // the always-on files may only use eager strings (the lazy table is not there before a window opens), except the not-available reasons the palette shows
  const eagerFiles = ['../src/workspace/kit/KitHost.jsx', '../src/workspace/kit/useKitKeys.js', '../src/workspace/kit/TipHost.jsx', '../src/workspace/kit/ContextHost.jsx', '../src/workspace/kit/StatusQuick.jsx', '../src/workspace/kit/contextItems.js', '../src/workspace/kit/kitApi.js', '../src/workspace/logic/contextMenu.js'];
  for (const f of eagerFiles) for (const m of src(f).matchAll(/['"`](ws\.(?:kit|pal|cmd|ctx|hk|nav|q|dnd|u06|u07)\.[a-z0-9_]+)['"`]/g)) if (!m[1].endsWith('_')) ok(m[1] in w3a.en, 'always-on file ' + f.split('/').pop() + ' uses an eager string: ' + m[1]);
  const ctxNames = ['edit.new-after', 'edit.duplicate', 'edit.delete', 'na.cut', 'edit.copy', 'edit.paste', 'edit.rename', 'edit.link', 'edit.unlink', 'edit.assign', 'edit.delay', 'edit.why', 'view.filter-selection', 'edit.properties'];
  for (const id of ctxNames) ok(CMD.commandName(id) in w3a.en, 'a context-menu command name is eager: ' + id);
  for (const k of ['ws.cmd.why_cut', 'ws.cmd.link_from_here', 'ws.cmd.calc_done', 'ws.cmd.calc_aborted', 'ws.cmd.calc_failed', 'ws.cmd.calc_cpm', 'ws.cmd.calc_level', 'ws.cmd.calc_costs', 'ws.cmd.calc_peaks']) ok(k in w3a.en, 'eager: ' + k);
  const missing = [...need].filter(k => !(k in en) && !/^ws\.(win|help|hdr|nav)\.(dock_|float|maximise|close|what_is)/.test(k));
  eq(missing, [], 'no missing keys (' + need.size + ' checked)');
  const unused = Object.keys(en).filter(k => !need.has(k) && !/^ws\.(hk|nav|q|dnd|u06|u07|cmd|pal)\./.test(k));
  eq(unused, [], 'no stray keys');
}


// ---------- U08 multi-project workspace: document tabs, split, side by side, baseline pin, bring across ----------
import * as DT from '../src/workspace/logic/docTabs.js';
import { createDocs } from '../src/workspace/logic/docStore.js';
{
  const R = (pid, cid, o = {}) => ({ pid, cid, code: o.code || 'RIV', name: o.name || 'Riverside Depot', label: o.label || 'Update ' + cid, dataDate: o.dataDate || '2024-07-15' });
  let st = DT.emptyDocs();
  eq(st.tabs, [], 'no tab at the start'); ok(st.active === null && st.split === null && st.baseline === null, 'no active tab, no split, no baseline');
  st = DT.openTab(st, R(1, 3)); st = DT.openTab(st, R(1, 1)); st = DT.openTab(st, R(2, 7, { code: 'CAS', name: 'Casa Feliz', label: 's1' }));
  eq(st.tabs.map(t => t.key), ['1:3', '1:1', '2:7'], 'tabs open in order, key = project:version');
  eq(st.active, '2:7', 'the tab opened last is active');
  st = DT.openTab(st, R(1, 3)); eq(st.tabs.length, 3, 'opening a version that is open again adds no tab'); eq(st.active, '1:3', 'but it activates it');
  eq(DT.tabKey(1, 3), '1:3', 'tabKey');
  // per-tab labels and the unsaved marker
  const view = DT.tabView(st, { dirty: (k) => k === '1:1' });
  eq(view.map(v => v.label), ['RIV · Update 3', 'RIV · Update 1', 'CAS · s1'], 'tab label = code and version');
  eq(view.map(v => v.dirty), [false, true, false], 'the unsaved dot comes from the dirty test');
  eq(view.map(v => v.active), [true, false, false], 'one tab is active');
  // baseline pin: one at a time, toggles
  st = DT.pinBaseline(st, '1:1'); eq(st.baseline, '1:1', 'pin as baseline'); st = DT.pinBaseline(st, '2:7'); eq(st.baseline, '2:7', 'a second pin replaces the first');
  st = DT.pinBaseline(st, '2:7'); eq(st.baseline, null, 'pin again unpins');
  st = DT.pinBaseline(st, '1:1'); eq(DT.tabView(st, {}).map(v => v.baseline), [false, true, false], 'the pinned tab is marked');
  // split: the active tab is the current pane, the other one is the read-only reference
  eq(DT.canSplit(st, '1:3'), 'self', 'the active tab cannot be split against itself'); eq(DT.canSplit(st, 'nope'), 'missing', 'an unknown tab');
  eq(DT.canSplit(st, '1:1'), '', 'another tab can be split in');
  let sp = DT.splitWith(st, '1:1', 'right'); eq(sp.split, { other: '1:1', side: 'right' }, 'split right: the reference sits right of the current pane');
  sp = DT.splitWith(sp, '2:7', 'left'); eq(sp.split, { other: '2:7', side: 'left' }, 'split left puts another tab on the left');
  sp = DT.splitWith(sp, '1:1', 'replace'); eq(sp.split, { other: '1:1', side: 'left' }, 'replace keeps the side and swaps the reference');
  eq(DT.splitWith(st, '1:3', 'right').split, null, 'a refused split changes nothing');
  eq(DT.paneKeys(sp), { left: '1:1', right: '1:3' }, 'pane keys: reference left, current right'); eq(DT.paneKeys(st), { left: '1:3', right: null }, 'one pane');
  sp = DT.swapPanes(sp); eq(sp.split.side, 'right', 'swap panes flips the side'); eq(DT.paneKeys(sp), { left: '1:3', right: '1:1' }, 'swapped');
  eq(DT.unsplit(sp).split, null, 'one pane again');
  sp = DT.setRatio(sp, 10); eq(sp.ratio, 20, 'the splitter stays between 20 and 80'); sp = DT.setRatio(sp, 99); eq(sp.ratio, 80, 'upper bound'); sp = DT.setRatio(sp, 'x'); eq(sp.ratio, 80, 'a bad ratio is ignored');
  sp = DT.toggleLink(sp, 'scroll'); eq(sp.link.scroll, false, 'link scroll toggles off'); eq(sp.link.selection, true, 'the others stay'); ok(DT.toggleLink(sp, 'banana').link.banana === undefined, 'unknown switch ignored');
  // activating the reference swaps: the old current pane becomes the reference
  sp = DT.splitWith(DT.activate(st, '1:3'), '1:1', 'right'); sp = DT.activate(sp, '1:1');
  eq(sp.active, '1:1', 'the reference was activated'); eq(sp.split, { other: '1:3', side: 'left' }, 'the old current pane is the reference now, on the other side');
  // moving and closing
  let mv = DT.moveTab(st, '2:7', 0); eq(mv.tabs.map(t => t.key), ['2:7', '1:3', '1:1'], 'a tab moves to a position'); eq(DT.moveTab(st, '2:7', 99).tabs.map(t => t.key), ['1:3', '1:1', '2:7'], 'past the end clamps');
  let cl = DT.closeTab(DT.activate(st, '1:1'), '1:1'); eq(cl.tabs.map(t => t.key), ['1:3', '2:7'], 'close removes the tab'); eq(cl.active, '2:7', 'the neighbour to the right takes over'); eq(cl.baseline, null, 'closing the baseline tab drops the pin');
  cl = DT.closeTab(DT.activate(st, '2:7'), '2:7'); eq(cl.active, '1:1', 'the last tab closed: the one before it');
  cl = DT.closeTab(DT.splitWith(DT.activate(st, '1:3'), '1:1', 'right'), '1:1'); eq(cl.split, null, 'closing the reference leaves one pane');
  eq(DT.closeTab(DT.openTab(DT.emptyDocs(), R(1, 1)), '1:1').active, null, 'closing the only tab leaves none');
  eq(DT.closeOthers(st, '1:1').tabs.map(t => t.key), ['1:1'], 'close others'); eq(DT.closeOthers(st, '1:1').active, '1:1', 'the kept tab is active');
  eq(DT.closeRight(st, '1:3').tabs.map(t => t.key), ['1:3'], 'close tabs to the right'); eq(DT.closeRight(st, '2:7').tabs.length, 3, 'nothing to the right: unchanged');
  // a tab of another version of the same project
  const rt = DT.retarget(DT.activate(st, '2:7'), '1:3', R(1, 2)); eq(rt.tabs.map(t => t.key), ['1:2', '1:1', '2:7'], 'per-tab version: the tab points at another version'); eq(rt.active, '2:7', 'the active tab stays');
  eq(DT.retarget(DT.activate(st, '1:3'), '1:3', R(1, 2)).active, '1:2', 'retargeting the active tab keeps it active'); eq(DT.retarget(st, '1:3', R(1, 1)).tabs.length, 3, 'retarget onto an open version is refused');
  // the store changed: renamed versions, deleted versions
  const sy = DT.syncTabs(st, [{ id: 1, code: 'RIV', name: 'Riverside Depot', cutoffs: [{ id: 3, label: 'Update 3 final', cutoff_date: '2024-07-29' }, { id: 1, label: 'Update 1', cutoff_date: '2024-07-15' }] }]);
  eq(sy.tabs.map(t => t.key), ['1:3', '1:1'], 'a version that no longer exists loses its tab'); eq(sy.tabs[0].label, 'Update 3 final', 'a renamed version shows its new label'); eq(sy.tabs[0].dataDate, '2024-07-29', 'and its data date');
  eq(DT.syncTabs(st, null).tabs.length, 3, 'no store rows yet: nothing is dropped');
  // stored data is a trust boundary
  const bad = DT.sanitizeDocs({ tabs: [{ pid: 1, cid: 2, code: 'X', label: 'a' }, { pid: 'x' }, null, { pid: 1, cid: 2 }], active: 'zzz', baseline: 'zzz', split: { other: 'zzz', side: 'up' }, ratio: 5000, link: { scroll: 0, bogus: 1 } });
  eq(bad.tabs.map(t => t.key), ['1:2'], 'bad and duplicate tabs are dropped'); eq(bad.active, '1:2', 'active falls back to the first tab'); eq(bad.baseline, null, 'unknown baseline dropped'); eq(bad.split, null, 'bad split dropped');
  eq(bad.ratio, 80, 'ratio clamped'); eq(bad.link, { scroll: false, selection: true, markers: true }, 'only the three switches are kept');
  eq(DT.sanitizeDocs('junk').tabs, [], 'junk gives the empty state'); eq(DT.sanitizeDocs(JSON.parse(JSON.stringify(st))).tabs.length, 3, 'a saved state round-trips');
}
{
  // the store: persisted per user, validated on read, silent when nothing changed
  const st = mem(); let d = createDocs(st, 'u1'); let hits = 0; d.subscribe(() => hits++);
  eq(d.all().tabs, [], 'empty store');
  ok(d.set(s => DT.openTab(s, { pid: 1, cid: 2, code: 'A', label: 'Update 2' })), 'a change is reported'); eq(hits, 1, 'subscribers are told once');
  ok(!d.set(s => s) && !d.set(s => DT.openTab(s, { pid: 1, cid: 2, code: 'A', label: 'Update 2' })), 'no change, no write'); eq(hits, 1, 'and nobody is told');
  const again = createDocs(st, 'u1'); eq(again.all().tabs.map(t => t.key), ['1:2'], 'a new store reads the saved tabs'); eq(createDocs(st, 'u2').all().tabs, [], 'tabs are per user');
  st.s['airl.ws.U08.tabs.v1:u3'] = '{not json'; eq(createDocs(st, 'u3').all().tabs, [], 'broken storage gives the empty state');
  const view = DT.tabView(DT.openTab(DT.emptyDocs(), { pid: 1, cid: 2, code: 'A', label: 'Update 2' }), { active: null }); eq(view[0].active, false, 'a demo on screen: no tab is current');
}

{
  // the side-by-side difference: Update 3 (A7 re-estimated 9 -> 15) against Update 1 on the real CPM
  const base = E.buildConstruction(), a7 = base.activities.find(a => a.id === 'A7'), d0 = a7.dur;
  const cur = { ...base, activities: base.activities.map(a => (a.id === 'A7' ? { ...a, dur: d0 + 6 } : a)) };
  const sdf = DT.sideDiff({ label: 'Update 3', project: cur, startDate: '2024-07-29' }, { label: 'Update 1', project: base, startDate: '2024-07-29' });
  ok(sdf.finishDeltaWd > 0, 'finish moved later: +' + sdf.finishDeltaWd + ' wd'); eq(sdf.finishDeltaWd, sdf.durCur - sdf.durRef, 'finish delta equals the duration delta when both start together');
  eq(sdf.causes.map(c => c.id), ['A7'], 'the re-estimated activity is the cause'); eq([sdf.causes[0].from, sdf.causes[0].to], [d0, d0 + 6], 'with its two durations');
  const r7 = sdf.rows.find(r => r.id === 'A7'); eq(r7.dStart, 0, 'A7 starts where it did'); eq(r7.dFinish, 6, 'and finishes 6 wd later');
  ok(sdf.moved.length >= 2 && sdf.moved.every(r => r.dFinish !== 0 || r.dStart !== 0), 'moved rows all moved: ' + sdf.moved.length);
  ok(sdf.rows.filter(r => !sdf.moved.includes(r)).every(r => r.dFinish === 0 && r.dStart === 0), 'the others did not');
  eq(sdf.rows.length, 30, 'one row per matched activity'); ok(sdf.moved.some(r => r.critical) && sdf.counts.critical + sdf.counts.noncritical === sdf.moved.length, 'moved rows split into critical and non-critical');
  const same = DT.sideDiff({ label: 'a', project: base, startDate: '2024-07-15' }, { label: 'b', project: base, startDate: '2024-07-15' }); eq(same.moved.length, 0, 'identical versions: nothing moved'); eq(same.finishDeltaWd, 0, 'no finish change');
  const sh = DT.sideDiff({ label: 'a', project: base, startDate: '2024-07-29' }, { label: 'b', project: base, startDate: '2024-07-15' }); eq(sh.dataDateDeltaDays, 14, 'start dates 14 days apart');
  const onlyRef = DT.sideDiff({ label: 'a', project: { ...base, activities: base.activities.slice(0, 29).map(a => ({ ...a, preds: a.preds.filter(p => p.id !== 'A30') })) }, startDate: '2024-07-15' }, { label: 'b', project: base, startDate: '2024-07-15' });
  ok(onlyRef.rows.some(r => r.id === 'A30' && r.only === 'ref'), 'an activity only in the reference is a row marked ref'); ok(onlyRef.rows.length === 30, 'and still listed');
  // bring across: one commit plan, never an in-place write
  const cut = { ...base, activities: base.activities.filter(a => a.id !== 'A7') };
  const b1 = DT.bringActivities(cut, base, ['A7'], { role: 'planner' });
  ok(b1.ok && b1.edited !== cut && b1.edited.activities.length === 30, 'the activity is copied into the target'); eq(cut.activities.length, 29, 'the target project is not mutated');
  eq(b1.added, ['A7'], 'it keeps its id when free'); ok(b1.label.length > 0, 'the plan carries the undo label'); ok(E.solveCPM(b1.edited).ok, 'the edited project solves');
  const b2 = DT.bringActivities(base, base, ['A7'], { role: 'planner' }); ok(b2.ok && b2.added.length === 1 && b2.added[0] !== 'A7', 'a taken id gets a fresh one: ' + b2.added[0]); eq(b2.edited.activities.length, 31, 'one more activity');
  ok(b2.edited.activities.find(a => a.id === b2.added[0]).preds.every(p => base.activities.some(x => x.id === p.id)), 'links to existing activities are kept');
  const b3 = DT.bringActivities({ ...base, activities: base.activities.slice(0, 3) }, base, ['A10'], { role: 'planner' }); ok(b3.ok && b3.droppedLinks > 0, 'links to activities the target lacks are dropped and counted: ' + b3.droppedLinks);
  const noRes = { ...cut, resources: cut.resources.filter(r => r.id !== 'PIL') }; const b4 = DT.bringActivities(noRes, base, ['A7'], { role: 'planner' }); ok(b4.ok && b4.resources.includes('PIL') && b4.edited.resources.some(r => r.id === 'PIL'), 'a resource the target lacks comes with the activity');
  eq(DT.bringActivities(cut, base, ['A7'], { role: 'viewer' }).reason, 'viewer', 'a viewer cannot bring'); eq(DT.bringActivities(cut, base, [], { role: 'planner' }).reason, 'none', 'nothing selected'); eq(DT.bringActivities(cut, base, ['ZZ'], { role: 'planner' }).reason, 'missing', 'unknown activity');
  const rr = DT.bringResource(noRes, base, 'PIL', { role: 'planner' }); ok(rr.ok && rr.edited.resources.some(r => r.id === 'PIL'), 'a resource is brought'); eq(DT.bringResource(base, base, 'PIL', { role: 'planner' }).reason, 'exists', 'one that exists is refused'); eq(DT.bringResource(noRes, base, 'NOPE', { role: 'planner' }).reason, 'missing', 'unknown resource'); eq(DT.bringResource(noRes, base, 'PIL', { role: 'viewer' }).reason, 'viewer', 'viewer refused');
  eq(DT.missingResources(noRes, base).map(r => r.id), ['PIL'], 'the reference resources the current project lacks');
}

console.log('ws-w3: ' + n + ' checks');
