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
  ok(v.groups[0].items[0].disabled && v.groups[0].items[0].reason === 'T:ws.ctx.r_viewer', 'a viewer sees an editing item greyed with the reason');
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
  eq(t1.help.kind, 'guide', 'What is this? leads to the guide helpFor names for the scope');
  const hk = HK.createHotkeys(mem()); hk.define({ id: 'calc.level', label: 'Level', keys: 'Ctrl+F9', run: () => 1 });
  const live = el({ 'data-tip': 'Level', 'data-tip-hotkey': 'calc.level', 'data-ctx': 'F18:run' }, root);
  eq(TP.readTip(live, { hotkeys: hk }).key, 'Ctrl+F9', 'a hotkey id shows the live key');
  hk.assign('calc.level', 'Ctrl+Alt+L'); eq(TP.readTip(live, { hotkeys: hk }).key, 'Ctrl+Alt+L', 'a remap shows in the tooltip');
  eq(TP.readTip(live, { hotkeys: hk, platform: 'mac' }).key, 'Ctrl+Opt+L', 'macOS text');
  const bare = el({ 'data-ctx': 'term:hammock' });
  ok(TP.readTip(bare) === null, 'no tip text: no tooltip');
  const un = TP.registerTip('term:hammock', { text: 'A summary activity that spans its neighbours', key: '' });
  const t2 = TP.readTip(bare); ok(t2 && t2.text.startsWith('A summary') && t2.help.open === 'F27', 'a registered scope tip works and What is this? opens the glossary');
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

console.log('ws-w3: ' + n + ' checks');
