// React DOM replay without a browser. Set SOLV_JSDOM to the installed jsdom package directory.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { loadFeatures } from './lib-workspace.mjs';
import React from 'react';

const require = createRequire(import.meta.url);
const { JSDOM } = require(process.env.SOLV_JSDOM || 'jsdom');
const dom = new JSDOM('<main id="root"></main><button id="outside">Workspace</button>', {
  url: 'https://desk.invalid/', pretendToBeVisual: true,
});
for (const key of ['window', 'document', 'localStorage', 'CustomEvent', 'Event', 'Element', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  globalThis[key] = dom.window[key];
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.innerWidth = 1788;
localStorage.setItem('solv.uiMode.v1', 'new');

const appDir = fileURLToPath(new URL('../', import.meta.url));
const tmp = mkdtempSync(join(appDir, '.pr308-replay-'));
const outfile = join(tmp, 'header.mjs');
try {
  await build({
    stdin: { resolveDir: appDir, contents: `
      export { default as Header } from './src/views/Header.tsx';
      export { getPanels } from './src/workspace/logic/panels.js';
      export { setUiMode } from './src/workspace/logic/uiMode.ts';
      export { setNavMode } from './src/workspace/logic/navMode.ts';
      import './src/workspace/spidermode/Bar.tsx';
      export { readRibbon, setRibbon } from './src/workspace/logic/ribbonPref.js';
      export { loadBarExtras } from './src/workspace/shell/barLazy.ts';
    ` },
    bundle: true, format: 'esm', platform: 'node', jsx: 'automatic', outfile,
    loader: { '.md': 'text', '.css': 'empty', '.svg': 'text', '.png': 'dataurl', '.webp': 'dataurl' },
    external: ['react', 'react/*', 'react-dom', 'react-dom/*'],
    plugins: [{ name: 'vite-node-fixtures', setup(bundle) {
      bundle.onLoad({ filter: /\.(?:[jt]sx?)$/ }, async ({ path }) => {
        const contents = await readFile(path, 'utf8');
        if (path.endsWith('/plugins/sdk/sol.js')) return { contents, loader: 'text' };
        if (!contents.includes('import.meta.glob(')) return;
        return { contents: contents.replace(/import\.meta\.glob(?:<[^>]+>)?\([\s\S]*?\)/g, '({})'), loader: path.split('.').pop() };
      });
    } }],
  });
  const { Header, getPanels, loadBarExtras, readRibbon, setRibbon, setUiMode, setNavMode } = await import(pathToFileURL(outfile));
  const { createRoot } = await import('react-dom/client');
  const { act } = React;
  await loadBarExtras();
  const root = createRoot(document.getElementById('root'));
  const opened = [];
  const app = {
    _wsFeatureList: (await loadFeatures()).map(({ d }) => d),
    state: { tab: 'home', ready: true }, project: { activities: [{ id: 'A1' }], relationships: [] },
    wsRole: () => 'planner', wsFeatureName: id => id, wsProjectKey: () => 'synthetic', wsApi: () => ({ prefs: () => ({ get: (_key, fallback) => fallback }), ext: () => null, role: () => 'planner' }),
    wsLayoutName: () => '', wsOpen(id) { opened.push(id); }, wsClose() {}, projActive: () => null,
    setState(patch) { this.state = { ...this.state, ...(typeof patch === 'function' ? patch(this.state) : patch) }; },
  };
  const tabs = ['home', 'projects', 'gantt', 'data', 'dash', 'reports', 'settings', 'models', 'addins', 'tutorials'];
  const v = { mainTabs: tabs.map(key => ({ key, label: key })), labTabs: [], kpis: [], switchLabel: 'Synthetic schedule' };
  await act(() => getPanels().patch('header', { nav: 'groups', mode: 'solvarium' }));
  const render = async tab => {
    app.state = { ...app.state, tab };
    await act(() => root.render(React.createElement(Header, { app, v, pv: null })));
  };
  const byTest = id => document.querySelector(`[data-testid="${id}"]`);
  const click = id => byTest(id).click();
  const menus = {
    file: 'rb-file-versions', edit: 'rb-cmd-select-all', view: 'rb-f-F03', project: 'rb-f-F182',
    schedule: 'rb-m-calc', resources: 'rb-resource-F17', analysis: 'rb-f-F66', reports: 'rb-f-F47',
    tools: 'rb-f-F183', help: 'rb-new-all',
  };
  const ids = Object.keys(menus);
  const checkMenu = id => {
    assert.equal(byTest('oe-toolbar')?.dataset.activeMenu, id);
    assert.ok(byTest('ribbon')?.contains(byTest(menus[id])), `${app.state.tab}: ${id} full ribbon contains ${menus[id]}`);
  };
  const timed = [];
  const runMenus = async () => {
    for (const id of ids) {
      const start = performance.now();
      await act(() => click(`oe-menu-${id}`));
      timed.push(performance.now() - start);
      checkMenu(id);
      assert.equal(byTest(`oe-dropdown-${id}`), null);
    }
  };
  try {
    if (process.argv.includes('--timing-only')) {
      await render('gantt');
      await runMenus();
      timed.length = 0;
      for (let i = 0; i < 15; i++) await runMenus();
      const sorted = timed.slice().sort((a, b) => a - b);
      console.log(`${timed.length} warm Gantt click-to-commit samples: p50=${sorted[75].toFixed(2)}ms p95=${sorted[142].toFixed(2)}ms`);
    } else {
      await render('home');
      checkMenu('schedule');
      for (const tab of tabs) {
        await render(tab);
        const project = app.project;
        const state = app.state;
        await runMenus();
        await act(() => {
          for (const id of [...ids, ...ids.slice().reverse()]) click(`oe-menu-${id}`);
        });
        checkMenu('file');
        assert.equal(app.state, state, 'Menu switches must not write to application state');
        assert.equal(app.project, project);
      }
      for (const id of ids) {
        await act(() => click(`oe-open-${id}`));
        checkMenu(id);
        assert.ok(byTest(`oe-dropdown-${id}`));
        await act(() => click(`oe-menu-${id}`));
        assert.equal(byTest(`oe-dropdown-${id}`), null);
      }

      await act(() => click('oe-open-file'));
      assert.equal(byTest('oe-item-file-close').disabled, false);
      const previousProject = app.project;
      app.project = null;
      await render('tutorials');
      checkMenu('file');
      assert.equal(byTest('oe-item-file-close').disabled, true, 'Open menu follows the active document');
      app.project = { ...previousProject, activities: [{ id: 'B1' }] };
      await render('data');
      assert.equal(byTest('oe-item-file-close').disabled, false);
      await act(() => click('oe-menu-resources'));
      await act(() => click('rb-resource-F17'));
      assert.equal(opened.at(-1), 'F17');

      await act(() => click('rb-collapse'));
      assert.equal(readRibbon().collapsed, true);
      assert.equal(byTest('ribbon'), null);
      await runMenus();
      assert.equal(readRibbon().collapsed, true);
      await act(() => document.getElementById('outside').dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true })));
      assert.equal(byTest('ribbon'), null);
      assert.equal(readRibbon().peek, false);
      await act(() => click('oe-menu-file'));
      await act(() => document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
      assert.equal(byTest('ribbon'), null);
      await act(() => click('rb-collapse'));
      checkMenu('file');

      await act(() => new Promise(resolve => window.requestAnimationFrame(resolve)));
      let layoutReads = 0;
      const ribbon = byTest('ribbon');
      Object.defineProperties(ribbon, {
        clientWidth: { get: () => { layoutReads++; return 400; } },
        scrollWidth: { get: () => { layoutReads++; return 800; } },
      });
      const frames = new Map();
      let frameId = 0;
      globalThis.requestAnimationFrame = cb => { frames.set(++frameId, cb); return frameId; };
      globalThis.cancelAnimationFrame = id => frames.delete(id);
      ribbon.scrollLeft = 50;
      await act(() => click('oe-menu-schedule'));
      await act(() => click('oe-menu-tools'));
      checkMenu('tools');
      assert.equal(layoutReads, 0, 'Switch commit does not synchronously measure ribbon overflow');
      assert.equal(frames.size, 1, 'Superseded menu frame was cancelled');
      await act(() => { for (const cb of frames.values()) cb(); frames.clear(); });
      assert.equal(ribbon.scrollLeft, 0);
      assert.equal(layoutReads, 2);
      assert.ok(byTest('rb-scroll-right'));
      globalThis.requestAnimationFrame = window.requestAnimationFrame;
      globalThis.cancelAnimationFrame = window.cancelAnimationFrame;

      await act(() => setNavMode('tree'));
      assert.equal(byTest('ribbon'), null);
      await act(() => setNavMode('ribbon'));
      checkMenu('tools');

      await act(() => setRibbon({ collapsed: true, icons: true }));
      await act(() => root.render(null));
      localStorage.setItem('solv.navOptionE.tb.v1', JSON.stringify({
        hiddenIds: [], pinnedFids: [], menuVisibility: { 'schedule/tb:schedule': false },
      }));
      await render('home');
      assert.equal(byTest('ribbon'), null, 'Saved fold survives header remount');
      await act(() => click('oe-menu-schedule'));
      checkMenu('schedule');
      assert.equal(byTest('oe-tb-tb-schedule'), null, 'Saved compact customization leaves the full commands available');
      assert.equal(byTest('ribbon').dataset.mode, 'icons', 'Saved Icons style also survives remount');
      await act(() => setRibbon({ collapsed: false, icons: false }));
      await act(() => getPanels().patch('header', { mode: 'spider' }));
      assert.ok(byTest('sp-menu-btn-project'));
      assert.equal(byTest('option-e-nav'), null);
      await act(() => click('sdpm-toolbar-toggle'));
      checkMenu('schedule');
      assert.equal(localStorage.getItem('solv.sdpmToolbar.v1'), 'split');
      await act(() => root.render(null));
      await render('home');
      checkMenu('schedule');
      await act(() => click('sdpm-toolbar-toggle'));
      assert.ok(byTest('sp-menu-btn-project'));
      assert.equal(localStorage.getItem('solv.sdpmToolbar.v1'), 'existing');

      await render('gantt');
      await act(() => getPanels().patch('header', { mode: 'p6', p6Chrome: 'classic' }));
      assert.ok(byTest('p6-bar'));
      assert.equal(byTest('option-e-nav'), null);
      await act(() => getPanels().patch('header', { mode: 'solvarium' }));
      await render('tutorials');
      await act(() => setUiMode('old'));
      assert.equal(byTest('option-e-nav'), null);
      assert.equal(byTest('ribbon'), null, 'Old UI still omits the ribbon on its focus pages');
      await render('gantt');
      assert.ok(byTest('ribbon'));
      console.log(`${timed.length} individual selections plus 200 batched clicks. Active document, fold, scroll, tree, Classic, SDPM and Old UI assertions passed.`);
    }
  } finally {
    await act(() => root.unmount());
  }
} finally {
  dom.window.close();
  rmSync(tmp, { recursive: true, force: true });
}
