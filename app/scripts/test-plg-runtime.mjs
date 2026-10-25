// PLG-003: runtime descriptors x:<key>:<window> in workspace/registry.js. An installed extension window shows in the command palette (F28),
// the Project Window (U01) and the hotkey sheet / shortcut overlay; uninstall removes it (and closes its window); the F / U descriptors stay
// untouched.   node scripts/test-plg-runtime.mjs
import { registerRuntime, unregister, runtimeFeatures, onRuntimeChange, defineFeature, RUNTIME_ID_RE } from '../src/workspace/registry.js';
import { wsWindowActions, wsInitial } from '../src/state/wsWindows.js';
import { buildCommands, overlayColumns } from '../src/workspace/logic/commands.js';
import { buildEntries, searchEntries } from '../src/workspace/logic/projectWindow.js';
import { CATALOG } from '../src/workspace/catalog.js';
import { openRegistry, memoryBackend } from '../src/plugins/localRegistry.js';
import { bootExtensions } from '../src/plugins/boot.js';
import { descriptorsOf, recordOf, frameDoc, frameGuard, FRAME_CSP, FRAME_SANDBOX } from '../src/plugins/runtime.js';
import { writeSolx } from '../src/plugins/solx.js';
import { loadFeatures } from './lib-workspace.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const throws = (fn, re, m) => { try { fn(); ok(false, m + ' (did not throw)'); } catch (e) { ok(re.test(e.message), m + ' | ' + e.message); } };
const tick = () => new Promise(r => setTimeout(r, 0));
const memStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; };
globalThis.localStorage = memStore();
const enc = (s) => new TextEncoder().encode(s);

const FEATURES = (await loadFeatures()).map(x => x.d);
const snap = (list) => JSON.stringify(list.map(f => [f.id, f.name, f.category, f.hotkey, f.minRole, f.state]));
const takenHotkey = (FEATURES.find(f => f.id === 'F09') || {}).hotkey; // a built-in screen's key (Alt+T)

// ---------- registerRuntime / unregister ----------
{
  throws(() => registerRuntime({ id: 'F03', name: 'Calendars', load: () => null }), /x:<key>:<window>/, 'an F id cannot register at run time');
  throws(() => registerRuntime({ id: 'x:acme.a:Board', name: 'A', load: () => null }), /x:<key>:<window>/, 'window id must be lower case');
  throws(() => registerRuntime({ id: 'x:acme.a:board', name: '', load: () => null }), /name/, 'name required');
  throws(() => registerRuntime({ id: 'x:acme.a:board', name: 'A' }), /load/, 'load or open required');
  throws(() => defineFeature({ id: 'x:acme.a:board', name: 'A', category: 'plan', load: () => null }), /Fnn/, 'defineFeature still refuses an x: id (F-series contract unchanged)');
  ok(RUNTIME_ID_RE.test('x:acme.lookahead:board') && !RUNTIME_ID_RE.test('x:acme:board:x'), 'runtime id pattern');
  const evs = []; const off = onRuntimeChange(e => evs.push(e.type + ' ' + e.id));
  const d = registerRuntime({ id: 'x:acme.a:board', name: 'A', load: () => null });
  ok(d.runtime === true && d.category === 'workspace' && Object.isFrozen(d) && d.minRole === 'viewer', 'defaults filled, frozen, flagged runtime');
  registerRuntime({ id: 'x:acme.a:board', name: 'A2', load: () => null });
  ok(runtimeFeatures().length === 1 && runtimeFeatures()[0].name === 'A2', 'same id replaces');
  ok(unregister('x:acme.a:board') && !unregister('x:acme.a:board') && runtimeFeatures().length === 0, 'unregister once');
  off();
  ok(evs.join('|') === 'register x:acme.a:board|update x:acme.a:board|unregister x:acme.a:board', 'change events | ' + evs.join('|'));
}

// ---------- a stub app with the wsWindows mixin and the real F / U list ----------
const app = { state: { ws: wsInitial(), tab: 'gantt', editRev: 0, datasetKey: 'construction', selection: null, role: 'planner' }, project: { name: 'Riverside', activities: [] },
  setState(p, cb) { Object.assign(this.state, typeof p === 'function' ? p(this.state) : p); if (cb) cb(); }, toastUndo: () => {} };
for (const k of Object.keys(wsWindowActions)) app[k] = wsWindowActions[k].bind(app);
app.wsSetFeatureList(FEATURES);
const offHost = onRuntimeChange((e) => app.wsRuntimeChanged(e)); // what WindowHost.jsx subscribes

const MANIFEST = {
  key: 'acme.lookahead', name: 'Three-week look-ahead', version: '1.2.0', apps: ['solvarium'], author: { name: 'Acme Planning' }, icon: 'calendar-range', scopes: ['schedule:read'],
  windows: [{ id: 'board', entry: 'board/index.html', placements: [{ at: 'palette', hotkey: 'Ctrl+Alt+L' }] },
    { id: 'clash', entry: 'board/index.html', placements: [{ at: 'palette', hotkey: takenHotkey }] }],
};
const FILES = { 'board/index.html': enc('<!DOCTYPE html><h1>Look-ahead</h1><script>parent.document.title="x"</script>') };
const reg = openRegistry({ backend: memoryBackend() });
const BUILTIN = app.wsFeatures(); // the F / U list as the app shows it (tenant switches applied)
const before = snap(BUILTIN);
const boot = await bootExtensions(app, { registry: reg });
ok(runtimeFeatures().length === 0 && app.wsFeatures().length === BUILTIN.length && BUILTIN.length > 100, 'nothing installed: the feature list is exactly the built-in one');
ok(snap(app.wsFeatures()) === before, 'nothing installed: descriptors byte-identical');

await reg.install(writeSolx(MANIFEST, FILES)); await tick();
const ID = 'x:acme.lookahead:board', CLASH = 'x:acme.lookahead:clash';
{
  const feats = app.wsFeatures();
  ok(feats.some(f => f.id === ID) && feats.some(f => f.id === CLASH), 'install registers one descriptor per window');
  ok(snap(feats.filter(f => !f.runtime)) === before && feats.filter(f => !f.runtime).every((f, i) => f === BUILTIN[i]), 'F / U descriptors untouched (same objects, same order)');
  const d = app.wsFeature(ID);
  ok(d.name === 'Three-week look-ahead: board' && d.hotkey === 'Ctrl+Alt+L' && d.ext.key === 'acme.lookahead' && d.ext.version === '1.2.0' && d.icon === 'calendar-range', 'descriptor carries name, hotkey, ext info, icon');
  ok(app.wsFeature(CLASH).hotkey === null, 'a hotkey of a built-in screen (' + takenHotkey + ') is not taken by the extension');
  ok(app.state.wsRuntimeRev >= 1, 'the app re-renders on a runtime change');
  // palette (F28 / QuickCore build the same list)
  const cmds = buildCommands({ app, features: feats, views: [], role: 'planner' });
  const c = cmds.find(x => x.id === 'open:' + ID);
  ok(c && c.kind === 'feature' && c.label === d.name && c.keys.length === 1 && c.enabled() === null, 'palette: an Open command with its hotkey, enabled');
  ok(c.keywords.includes('acme.lookahead') && c.keywords.includes('extension'), 'palette: found by the key and "extension"');
  // hotkey sheet / shortcut overlay
  const cols = overlayColumns(cmds, null);
  ok(cols.windows.some(r => r.id === 'open:' + ID && r.keys.length === 1), 'hotkey sheet: listed under Windows with its key');
  ok(!Object.values(cols).flat().some(r => r.id === 'open:' + CLASH), 'hotkey sheet: the window without a key is not listed');
  // Project Window
  const entries = buildEntries(CATALOG, feats, 'planner');
  const e = entries.find(x => x.id === ID);
  ok(e && e.described && e.openable && e.category === 'workspace' && e.hotkey === 'Ctrl+Alt+L', 'Project Window: an openable entry in Workspace and settings');
  ok(searchEntries(entries, 'look-ahead')[0].entry.id.startsWith('x:acme.lookahead:'), 'Project Window search finds it first');
  ok(entries.filter(x => !x.id.startsWith('x:')).length === buildEntries(CATALOG, BUILTIN, 'planner').length, 'Project Window: the built-in entries are the same');
  // open the window
  const r = app.wsOpen(ID);
  ok(r.ok && Object.values(app.state.ws.wins).some(w => w.id === ID), 'wsOpen opens the extension window');
  // the frame document
  const doc = frameDoc(recordOf('acme.lookahead'), d.ext.entry);
  ok(doc.startsWith('<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="' + FRAME_CSP + '">') && doc.indexOf('<!DOCTYPE') < 0 && doc.includes('<h1>Look-ahead</h1>'), 'frame: CSP meta first, the package doctype dropped');
  ok(/connect-src 'none'/.test(FRAME_CSP) && /form-action 'none'/.test(FRAME_CSP) && FRAME_SANDBOX === 'allow-scripts', 'frame: no network, no forms, sandbox without allow-same-origin');
  ok(frameDoc(recordOf('acme.lookahead'), 'nope.html') === null, 'frame: a missing entry gives no document');
  let kills = 0; const onLoad = frameGuard(() => kills++);
  onLoad(); ok(kills === 0, 'frame: the first load (the srcdoc) is kept'); onLoad(); ok(kills === 1, 'frame: a second load (self-navigation) kills the frame');
  let k2 = 0, sent = 0; const onLoad2 = frameGuard(() => k2++, () => sent++);
  onLoad2({}); ok(sent === 1 && k2 === 0, 'frame page: the first load delivers the document once (the wrapper runs it in an inner frame)');
  onLoad2({}); ok(k2 === 1 && sent === 1, 'frame page: a second load (the wrapper was replaced) kills the frame');
}

// ---------- disable, update, uninstall ----------
{
  await reg.setEnabled('acme.lookahead', false); await tick();
  ok(!app.wsFeature(ID) && !Object.values(app.state.ws.wins).some(w => w.id === ID), 'disable removes the descriptors and closes the open window');
  await reg.setEnabled('acme.lookahead', true); await tick();
  ok(!!app.wsFeature(ID), 'enable brings them back');
  await reg.install(writeSolx({ ...MANIFEST, version: '1.3.0', windows: [MANIFEST.windows[0]] }, FILES)); await tick();
  ok(app.wsFeature(ID).ext.version === '1.3.0' && !app.wsFeature(CLASH), 'update: new version, a dropped window leaves');
  ok(Object.values(app.state.ws.wins).some(w => w.id === ID) || app.wsOpen(ID).ok, 'the window is open');
  await reg.install(writeSolx({ ...MANIFEST, version: '1.4.0', windows: [MANIFEST.windows[0]] }, FILES)); await tick();
  ok(app.wsFeature(ID).ext.version === '1.4.0' && Object.values(app.state.ws.wins).some(w => w.id === ID), 'update: a window that survives stays open');
  await reg.install(writeSolx({ ...MANIFEST, key: 'acme.second', windows: [{ id: 'main', entry: 'board/index.html', placements: [{ at: 'palette', hotkey: 'Ctrl+Alt+L' }] }] }, FILES)); await tick();
  ok(app.wsFeature('x:acme.second:main') && app.wsFeature('x:acme.second:main').hotkey === null && app.wsFeature(ID).hotkey === 'Ctrl+Alt+L', 'a hotkey another extension holds is not taken twice');
  await reg.uninstall('acme.second'); await tick();
  await reg.uninstall('acme.lookahead'); await tick();
  const feats = app.wsFeatures();
  ok(!feats.some(f => f.runtime) && snap(feats) === before, 'uninstall removes every window; the list is the built-in one again');
  ok(!Object.values(app.state.ws.wins).some(w => w.id === ID), 'uninstall closes the open window');
  ok(!buildCommands({ app, features: feats, views: [], role: 'planner' }).some(c => c.id === 'open:' + ID), 'palette no longer lists it');
  ok(!app.wsOpen(ID).ok, 'opening it now is refused (unknown feature)');
  ok(recordOf('acme.lookahead') === null, 'the record is dropped from memory');
}

// ---------- boot with records already installed; a disabled one stays out ----------
{
  boot.off(); offHost();
  const reg2 = openRegistry({ backend: memoryBackend() });
  await reg2.install(writeSolx(MANIFEST, FILES));
  await reg2.install(writeSolx({ ...MANIFEST, key: 'acme.other', windows: [{ id: 'main', entry: 'board/index.html' }] }, FILES));
  await reg2.setEnabled('acme.other', false);
  const b2 = await bootExtensions(app, { registry: reg2 });
  ok(app.wsFeature(ID) && !app.wsFeature('x:acme.other:main'), 'boot registers the enabled records only');
  ok(descriptorsOf({ manifest: { ...MANIFEST, windows: [{ id: 'one', entry: 'a.html' }] } })[0].name === MANIFEST.name, 'a single window is named after the extension');
  b2.off();
  for (const f of runtimeFeatures()) unregister(f.id);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
