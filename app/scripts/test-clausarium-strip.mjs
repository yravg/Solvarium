import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_VIEW_TABS,
  DEFAULT_VIEW_TAB,
  VIEW_TAB_DOCK_MODE,
  normalizeTab,
  ensureTab,
  closeTab,
  closeOtherTabs,
  closeTabsToRight,
  filterPickerViews,
  activateViewTab,
} from '../src/workspace/logic/viewTabs.js';
import {
  projectKindOf,
  groupSwitcherProjects,
  buildNewTabUrl,
  openUrlInNewTab,
} from '../src/workspace/logic/projectSwitcher.js';
import {
  TAB_STATE_KEY,
  readTabState,
  resolveBootTarget,
  createTabIsolationStore,
} from '../src/workspace/logic/tabIsolation.js';
import { compareTargetForProject } from '../src/workspace/logic/compareVersion.js';
import { CATALOG } from '../src/projects/store.js';

function memStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    dump: () => Object.fromEntries(m.entries()),
  };
}

test('viewTabs: ensureTab dedupes and evicts oldest non-active at MAX_VIEW_TABS', () => {
  let list = [{ ...DEFAULT_VIEW_TAB }];
  list = ensureTab(list, 'gantt', 'gantt');
  assert.equal(list.length, 1);

  for (let i = 1; i <= MAX_VIEW_TABS + 3; i++) {
    list = ensureTab(list, { id: 'F' + (100 + i), label: 'Screen ' + i }, 'gantt');
  }
  assert.equal(list.length, MAX_VIEW_TABS);
  assert.ok(list.some(t => t.id === 'gantt'), 'active tab is preserved during eviction');
  assert.ok(list.some(t => t.id === 'F' + (100 + MAX_VIEW_TABS + 3)), 'newest tab is kept');
  assert.ok(!list.some(t => t.id === 'F101'), 'oldest inactive tab was evicted');
});

test('viewTabs: closeTab enforces last-tab guard and activates right then left neighbor', () => {
  const single = closeTab([DEFAULT_VIEW_TAB], 'gantt', 'gantt');
  assert.equal(single.tabs.length, 1);
  assert.equal(single.activeId, 'gantt');

  const three = ['gantt', 'risk', 'F217'].map(normalizeTab);
  const r1 = closeTab(three, 'risk', 'risk');
  assert.deepEqual(r1.tabs.map(t => t.id), ['gantt', 'F217']);
  assert.equal(r1.activeId, 'F217');

  const r2 = closeTab(r1.tabs, 'F217', 'F217');
  assert.deepEqual(r2.tabs.map(t => t.id), ['gantt']);
  assert.equal(r2.activeId, 'gantt');
});

test('viewTabs: closeOtherTabs, closeTabsToRight, and filterPickerViews', () => {
  const four = ['gantt', 'data', 'risk', 'F217'].map(normalizeTab);
  const others = closeOtherTabs(four, 'risk');
  assert.deepEqual(others.tabs.map(t => t.id), ['risk']);
  assert.equal(others.activeId, 'risk');

  const right = closeTabsToRight(four, 'F217', 'data');
  assert.deepEqual(right.tabs.map(t => t.id), ['gantt', 'data']);
  assert.equal(right.activeId, 'data');

  const aiOnly = filterPickerViews('chat', 'ai', ['F217']);
  assert.equal(aiOnly.length, 1);
  assert.equal(aiOnly[0].id, 'F217');
  assert.equal(aiOnly[0].open, true);
});

test('projectSwitcher: groups Real vs Demo projects cleanly and builds synchronous new-tab URLs', () => {
  const rows = [
    { id: 1, code: 'PRJ-HV', name: 'Harbour Viaduct', cutoffs: [{ id: 10, label: 'Baseline', cutoff_date: '2026-09-01', ver: 1 }, { id: 11, label: 'Update 2', cutoff_date: '2026-10-14', ver: 2 }] },
    { id: 2, code: 'DEMO-RIV', name: 'Riverside Depot', kind: 'demo', cutoffs: [{ id: 20, label: 'Update 1', cutoff_date: '2026-05-04', ver: 1 }] },
  ];
  assert.equal(projectKindOf(rows[0]), 'real');
  assert.equal(projectKindOf(rows[1]), 'demo');

  const grouped = groupSwitcherProjects(rows, CATALOG, { activeProjectId: 1 });
  assert.equal(grouped.real.length, 1);
  assert.equal(grouped.real[0].code, 'PRJ-HV');
  assert.equal(grouped.real[0].active, true);
  assert.equal(grouped.real[0].latestLabel, 'Update 2');
  assert.ok(grouped.demo.some(d => d.code === 'DEMO-RIV'));
  assert.ok(grouped.demo.some(d => d.code === 'DEMO-MEUPREDIO'));
  assert.equal(grouped.demo.filter(d => d.code === 'DEMO-RIV').length, 1, 'deduplicates DEMO-RIV already in projRows');

  const url = buildNewTabUrl('https://solvarium.tail314bf8.ts.net/app#tab=projects', { project: 'PRJ-HV', version: 'Update 2', tab: 'risk', right: 'F217' });
  assert.equal(url, 'https://solvarium.tail314bf8.ts.net/app#p=PRJ-HV&v=Update+2&tab=risk&r=F217');

  const calls = [];
  const ok = openUrlInNewTab(url, { open: (...a) => calls.push(a) });
  assert.equal(ok, true);
  assert.deepEqual(calls, [[url, '_blank', 'noopener']]);
  assert.equal(openUrlInNewTab(url, { open: () => { throw new Error('blocked'); } }), false);
});

test('tabIsolation: deterministic boot precedence (URL > sessionStorage > MRU) and 2-tab non-clobbering', () => {
  const bUrl = resolveBootTarget({ urlView: { project: 'PRJ-B', version: 'Update 2', tab: 'risk' }, tabState: { projectId: 1, projectCode: 'PRJ-A', cutoffId: 10, activeViewId: 'gantt' } });
  assert.equal(bUrl.source, 'url');
  assert.equal(bUrl.projectCode, 'PRJ-B');
  assert.equal(bUrl.versionLabel, 'Update 2');

  const bSess = resolveBootTarget({ urlView: {}, tabState: { projectId: 1, projectCode: 'PRJ-A', cutoffId: 10, versionLabel: 'Baseline', activeViewId: 'data', activeRightWin: 'F217' } });
  assert.equal(bSess.source, 'session');
  assert.equal(bSess.projectId, 1);
  assert.equal(bSess.cutoffId, 10);
  assert.equal(bSess.tab, 'data');
  assert.equal(bSess.right, 'F217');

  const bMru = resolveBootTarget({ urlView: {}, tabState: { projectId: null, projectCode: null } });
  assert.equal(bMru.source, 'mru');

  const ssTab1 = memStorage();
  const ssTab2 = memStorage();
  const tab1 = createTabIsolationStore(ssTab1);
  const tab2 = createTabIsolationStore(ssTab2);

  tab1.setActiveProject({ projectId: 1, projectCode: 'PRJ-HV', cutoffId: 10, versionLabel: 'Baseline' });
  tab1.openView('risk');
  tab1.openView('F217');

  tab2.setActiveProject({ projectId: 2, projectCode: 'DEMO-MEUPREDIO', cutoffId: 20, versionLabel: 'Update 1' });
  tab2.openView('timecost');

  assert.equal(readTabState(ssTab1).projectCode, 'PRJ-HV');
  assert.deepEqual(readTabState(ssTab1).openViewTabs.map(t => t.id), ['gantt', 'risk', 'F217']);
  assert.equal(readTabState(ssTab2).projectCode, 'DEMO-MEUPREDIO');
  assert.deepEqual(readTabState(ssTab2).openViewTabs.map(t => t.id), ['gantt', 'timecost']);

  // Switching project in Tab 1 isolates view tabs per project so Project A tabs never leak into Project B
  tab1.setActiveProject({ projectId: 3, projectCode: 'PRJ-ST', cutoffId: 30, versionLabel: 'Baseline' });
  assert.deepEqual(tab1.get().openViewTabs.map(t => t.id), ['gantt']);
  // Returning to Project A restores its cached view tabs
  tab1.setActiveProject({ projectId: 1, projectCode: 'PRJ-HV', cutoffId: 10, versionLabel: 'Baseline' });
  assert.deepEqual(tab1.get().openViewTabs.map(t => t.id), ['gantt', 'risk', 'F217']);

  // Defensive JSON parsing on corrupt storage
  const bad = memStorage();
  bad.setItem(TAB_STATE_KEY, '{not-json');
  assert.equal(readTabState(bad), null);
});

test('compareVersion: picks pinned baseline else oldest other cutoff of active project', () => {
  const proj = { id: 1, cutoffs: [{ id: 10, cutoff_date: '2026-09-01', ver: 1 }, { id: 11, cutoff_date: '2026-10-01', ver: 2 }, { id: 12, cutoff_date: '2026-11-01', ver: 3 }] };
  assert.equal(compareTargetForProject(proj, 12, 11), 11);
  assert.equal(compareTargetForProject(proj, 12, null), 10);
  assert.equal(compareTargetForProject({ id: 2, cutoffs: [{ id: 20, cutoff_date: '2026-09-01', ver: 1 }] }, 20), null);
});

test('viewTabs: activateViewTab docks win tabs (e.g. F17) in center instead of floating, and minimizes center dock on tab switch', () => {
  const ss = memStorage();
  const store = createTabIsolationStore(ss);
  const calls = [];
  const app = {
    state: {
      tab: 'gantt',
      ws: {
        groups: [{ gid: 'g1', mode: 'dock', zone: 'center', min: false, keys: ['F17'], active: 'F17' }],
        wins: { F17: { key: 'F17', id: 'F17' } },
      },
    },
    wsOpen: (...a) => calls.push(['wsOpen', ...a]),
    wsMin: (...a) => calls.push(['wsMin', ...a]),
    setState: (p) => calls.push(['setState', p]),
  };

  activateViewTab({ id: 'F17', code: 'F17', label: 'Resource master table', kind: 'win', target: 'F17' }, { store, app });
  assert.equal(store.get().activeViewId, 'F17');
  assert.deepEqual(calls, [['wsOpen', 'F17', undefined, VIEW_TAB_DOCK_MODE]]);
  assert.notEqual(calls[0][3], 'float', 'default vtab click must never request float mode');
  assert.notEqual(calls[0][3], undefined, 'default vtab click must pass an explicit dock mode');

  calls.length = 0;
  activateViewTab(DEFAULT_VIEW_TAB, { store, app });
  assert.equal(store.get().activeViewId, 'gantt');
  assert.deepEqual(calls, [
    ['wsMin', 'g1', true],
    ['setState', { tab: 'gantt', tour: -1 }],
  ]);

  // Source guard: ViewTabs.jsx default click routes through activateViewTab, while context menu keeps explicit float
  const src = fs.readFileSync(new URL('../src/workspace/quick/ViewTabs.jsx', import.meta.url), 'utf8');
  assert.ok(!src.includes('wsOpen(t.target)'), 'ViewTabs.jsx must not call bare wsOpen(t.target) on click');
  assert.ok(src.includes('activateViewTab(t, { store, app })'), 'ViewTabs.jsx delegates click activation to activateViewTab');
  assert.ok(src.includes("app.wsOpen(t.target, undefined, 'float')"), 'ViewTabs.jsx preserves explicit context-menu float option');

  // Same rule for direct URL boot: viewUrl.js must pass an explicit dock mode too
  const vuSrc = fs.readFileSync(new URL('../src/state/viewUrl.js', import.meta.url), 'utf8');
  assert.ok(vuSrc.includes('VIEW_TAB_DOCK_MODE'), 'viewUrl.js imports the shared dock mode constant');
  assert.ok(/this\.wsOpen\(view\.right,[^;]*VIEW_TAB_DOCK_MODE\)/.test(vuSrc), 'viewUrl.js must not call bare wsOpen without an explicit dock mode');
});
