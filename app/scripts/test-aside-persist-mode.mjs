import assert from 'node:assert/strict';
import { STORAGE_KEYS } from '../src/ids.js';
import { recordFor } from '../src/projects/remoteStorage.js';
import { normalizeRibbon, readRibbon, setRibbon } from '../src/workspace/logic/ribbonPref.js';
import { migrateV3Frame } from '../src/workspace/logic/v3frame.js';
import { createPanels } from '../src/workspace/logic/panels.js';
import { encodeView, decodeView } from '../src/workspace/logic/viewState.js';
import {
  LAYOUT_PREFS_VERSION,
  snapshotLayoutPrefs,
  normalizeLayoutBundle,
  exportLayoutJson,
  importLayoutJson,
  bindLayoutSync,
  getLayoutSyncState,
} from '../src/workspace/logic/layoutPrefsSync.js';

const mem = () => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
};

const RIBBON_KEYS = ['collapsed', 'edges', 'hidden', 'icons', 'maintain', 'menusHidden', 'off', 'order', 'pins'];

// 1. P1-1: migrateV3Frame & ribbonPref always serialize the exact 9-field schema
{
  const st = mem();
  migrateV3Frame(st);
  const raw = JSON.parse(st.getItem('schedmate.ribbon'));
  assert.deepEqual(Object.keys(raw).sort(), RIBBON_KEYS, 'migrateV3Frame writes full 9-field ribbon object');
  assert.equal(raw.icons, false);
  assert.equal(raw.collapsed, false);
  assert.equal(raw.maintain, null);

  setRibbon({ maintain: true, collapsed: true }, st);
  const after = JSON.parse(st.getItem('schedmate.ribbon'));
  assert.deepEqual(Object.keys(after).sort(), RIBBON_KEYS, 'setRibbon keeps exact 9-field schema');
  assert.equal(after.maintain, true);
  assert.equal(after.collapsed, true);
  assert.equal(readRibbon(st).maintain, true);
  assert.deepEqual(Object.keys(normalizeRibbon(null)).sort(), RIBBON_KEYS);
}

// 2. P1-1 & P2-7: remoteStorage maps layoutPrefs to per-user setting/u.<user>
{
  assert.deepEqual(recordFor(STORAGE_KEYS.layoutPrefs, 'u42'), ['setting', 'u.u42']);
  assert.equal(recordFor(STORAGE_KEYS.layoutPrefs, null), null);
  assert.equal(recordFor(STORAGE_KEYS.layoutPrefs, ''), null);
}

// 3. P1-1 & P2-7: layoutPrefsSync export/import & cross-device remote hydration
{
  const local1 = mem();
  const remote = mem();
  const p1 = createPanels(local1, 'local');
  const unbind1 = bindLayoutSync(remote, { panels: p1, local: local1 });
  assert.equal(getLayoutSyncState().scope, 'account');

  p1.patch('header', { density: 'compact', kpi: 'line', mode: 'p6' });
  setRibbon({ maintain: true }, local1);

  const exported = exportLayoutJson(p1, local1);
  assert.equal(JSON.parse(exported).v, LAYOUT_PREFS_VERSION);
  assert.equal(normalizeLayoutBundle(null), null);
  assert.equal(normalizeLayoutBundle({ v: 99, panels: {} }), null);

  // Fresh browser context (empty local2) bound to same remote storage hydrates prefs
  const local2 = mem();
  const p2 = createPanels(local2, 'local');
  assert.equal(p2.get('header').density, 'comfortable');
  const unbind2 = bindLayoutSync(remote, { panels: p2, local: local2 });
  assert.equal(p2.get('header').density, 'compact', 'density hydrated across fresh device');
  assert.equal(p2.get('header').kpi, 'line', 'kpi hydrated across fresh device');
  assert.equal(p2.get('header').mode, 'p6', 'mode hydrated across fresh device');

  // preserveMode keeps explicit URL hash mode over stored account mode
  const local3 = mem();
  const p3 = createPanels(local3, 'local');
  const unbind3 = bindLayoutSync(remote, { panels: p3, local: local3, preserveMode: 'spider' });
  assert.equal(p3.get('header').mode, 'spider', 'URL hash mode overrides stored mode on boot');
  assert.equal(p3.get('header').density, 'compact', 'other synced prefs still hydrate');

  // Import JSON into clean store
  const local4 = mem();
  const p4 = createPanels(local4, 'local');
  const res = importLayoutJson(exported, { panels: p4, storage: local4 });
  assert.equal(res.ok, true);
  assert.equal(p4.get('header').density, 'compact');
  assert.equal(snapshotLayoutPrefs(p4, local4).panels.header.mode, 'p6');
  assert.equal(importLayoutJson('{bad json', { panels: p4, storage: local4 }).ok, false);

  unbind1(); unbind2(); unbind3();
  const unbindLocal = bindLayoutSync(null, { panels: p4, local: local4 });
  assert.equal(getLayoutSyncState().scope, 'browser');
  unbindLocal();
}

// 4. P2-6: URL hash encodes and decodes mode cleanly
{
  const h = encodeView({ project: 'ASIDET2', version: 'Update 3', tab: 'home', mode: 'p6' });
  assert.ok(h.includes('mode=p6'), 'hash includes mode=p6: ' + h);
  const d = decodeView(h);
  assert.equal(d.mode, 'p6');
  assert.equal(d.project, 'ASIDET2');
  assert.equal(d.version, 'Update 3');
  assert.equal(d.tab, 'home');
  assert.equal(encodeView({ tab: 'gantt' }), '#tab=gantt');
}

console.log('test-aside-persist-mode: all passed');
