import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import * as E from '../src/engine/engine.js';
import { serializeProject } from '../src/projects/store.ts';
import { PAYLOAD_SCHEMA } from '../src/projects/schema.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(here, '../dist');
assert.ok(fs.existsSync(path.join(DIST, 'index.html')), 'app/dist/index.html must exist (run npm run build first)');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.wasm': 'application/wasm',
};

// In-memory mock org backend supporting /api/auth/me and /api/orgs/:org/records/:kind(/:id)
const remoteRecords = new Map();
const recKey = (kind, id) => `${kind}/${id}`;
const sampleProj = E.datasets.construction();
sampleProj.name = 'ASIDE TEST T2 Riverside copy';
const sampleProjectIndex = {
  seq: 2,
  projects: [
    {
      id: 1,
      code: 'ASIDET2',
      name: 'ASIDE TEST T2 Riverside copy',
      kind: 'project',
      cutoffs: [
        { id: 101, project_id: 1, label: 'Update 3', cutoff_date: '2026-07-15', activity_count: sampleProj.activities.length },
      ],
    },
  ],
};
const sampleVersionPayload = {
  schema: PAYLOAD_SCHEMA,
  project: serializeProject(sampleProj),
  startDate: '2026-07-01',
};
remoteRecords.set(recKey('project', 'index'), {
  kind: 'project',
  id: 'index',
  data: JSON.stringify(sampleProjectIndex),
  updatedAt: '2026-12-16T00:00:00.000Z',
});
remoteRecords.set(recKey('version', '101'), {
  kind: 'version',
  id: '101',
  data: JSON.stringify(sampleVersionPayload),
  updatedAt: '2026-12-16T00:00:00.000Z',
});

const srv = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  let fp = path.join(DIST, urlPath === '/' ? 'index.html' : urlPath);
  if (!fs.existsSync(fp) || fs.statSync(fp).isDirectory()) fp = path.join(DIST, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
  fs.createReadStream(fp).pipe(res);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${srv.address().port}/`;
const T = (id) => `[data-testid="${id}"]`;

async function installApi(pg, { signedIn }) {
  await pg.route('**/api/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    if (p === '/api/auth/me') {
      if (!signedIn) return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: { id: 'u-aside-1', email: 'aside@test.local', name: 'Aside Tester' },
          orgs: [{ id: 2, name: 'Aside Test Org', role: 'owner' }],
        }),
      });
    }
    if (p.endsWith('/events') || p.includes('/stream')) {
      return route.fulfill({ status: 200, contentType: 'text/event-stream', body: ': ok\n\n' });
    }
    const m = /^\/api\/orgs\/(\d+)\/records\/([a-z]+)(?:\/([^/]+))?$/.exec(p);
    if (m) {
      const [, , kind, id] = m;
      if (req.method() === 'GET' && !id) {
        const list = [...remoteRecords.values()].filter((r) => r.kind === kind);
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(list) });
      }
      if (req.method() === 'GET' && id) {
        const rec = remoteRecords.get(recKey(kind, id));
        if (!rec) return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"Not found."}' });
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rec) });
      }
      if (req.method() === 'PUT' && id) {
        const body = JSON.parse(req.postData() || '{}');
        const rec = { kind, id, data: body.data, updatedAt: new Date().toISOString() };
        remoteRecords.set(recKey(kind, id), rec);
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rec) });
      }
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
}

const browser = await chromium.launch();
const allPageErrors = [];
const allConsoleErrors = [];

async function makeContext({ signedIn, url = BASE }) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => {
    localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false }));
  });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => allPageErrors.push(e.message));
  pg.on('console', (m) => { if (m.type() === 'error' && !/status of 404/.test(m.text())) allConsoleErrors.push(m.text()); });
  await installApi(pg, { signedIn });
  await pg.goto(url);
  await pg.waitForSelector(T('ws-status'), { timeout: 30000 });
  await pg.waitForTimeout(500);
  return { ctx, pg };
}

try {
  // --- TEST 1: Signed-out local mode: truthful chip, 9-field ribbon, draft save-state, mode label + URL hash + toast undo ---
  {
    const { ctx, pg } = await makeContext({ signedIn: false, url: BASE + '?start=blank' });
    const ribbonKeys = await pg.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('solv.ribbon') || '{}')).sort());
    assert.deepEqual(ribbonKeys, ['collapsed', 'edges', 'hidden', 'icons', 'maintain', 'menusHidden', 'off', 'order', 'pins'], 'the active ribbon record has the nine persisted fields on boot');

    // P3-1: blank unsaved project must NOT say "no unsaved changes"
    const dirtyText = (await pg.locator(T('ws-sb-dirty')).innerText()).trim();
    const saveState = await pg.locator(T('ws-sb-dirty')).getAttribute('data-save-state');
    const dataDirty = await pg.locator(T('ws-sb-dirty')).getAttribute('data-dirty');
    assert.equal(saveState, 'draft', 'blank project save-state is draft');
    assert.equal(dataDirty, '0', 'blank project data-dirty stays 0');
    assert.ok(!/no unsaved changes/i.test(dirtyText), 'blank project status bar never contradicts switcher: ' + dirtyText);

    // P1-1: Layout chip truthfully indicates Browser scope when signed out
    const chip = pg.locator(T('ws-layout-chip'));
    assert.equal(await chip.getAttribute('data-sync-scope'), 'browser');
    assert.match(await chip.getAttribute('aria-label'), /Layout: Auto-saved/);

    // P2-7: Layout menu exposes truthful sync status + Export/Import
    await chip.click();
    await pg.waitForSelector(T('ws-layout-menu'));
    assert.match(await pg.locator(T('ws-layout-sync-status')).innerText(), /This browser only/);
    assert.equal(await pg.locator(T('ws-layout-export')).count(), 1);
    assert.equal(await pg.locator(T('ws-layout-import')).count(), 1);
    await pg.keyboard.press('Escape');

    // P2-6: Mode trigger visibly says "Mode: Solvarium", switching updates URL hash & shows toast with Undo
    const modeBtn = pg.locator(T('hdr-mode'));
    assert.match(await modeBtn.innerText(), /Mode:\s*Solvarium/);
    await modeBtn.click();
    await pg.waitForSelector(T('mode-p6'));
    await pg.click(T('mode-p6'));
    await pg.waitForTimeout(250);
    assert.match(await modeBtn.innerText(), /Mode:\s*Classic Layout/);
    assert.ok((await pg.evaluate(() => location.hash)).includes('mode=p6'), 'URL hash updated with mode=p6');
    const toast = pg.locator(T('toast'));
    assert.match(await toast.innerText(), /Switched to Classic Layout mode/);
    assert.equal(await pg.locator(T('toast-undo')).count(), 1);
    await pg.click(T('toast-undo'));
    await pg.waitForTimeout(250);
    assert.match(await modeBtn.innerText(), /Mode:\s*Solvarium/);
    assert.ok(!(await pg.evaluate(() => location.hash)).includes('mode=p6'), 'Undo removed mode=p6 from hash');

    await ctx.close();
  }

  // --- TEST 2: Signed-in cross-context persistence + fresh-device deep-link project restore ---
  {
    const { ctx: ctx1, pg: pg1 } = await makeContext({
      signedIn: true,
      url: BASE + '?start=blank#p=ASIDET2&v=Update+3&tab=home',
    });

    // Fresh-device deep link restores ASIDET2 instead of sticking on "New project" (3 activities)
    await pg1.waitForFunction(
      () => (document.querySelector('[data-testid="switcher-name"]')?.textContent || '').includes('ASIDET2'),
      { timeout: 10000 },
    );
    const sw1 = await pg1.locator(T('switcher-name')).innerText();
    assert.equal(sw1.trim(), 'ASIDET2', 'fresh device restored ASIDET2');
    assert.equal((await pg1.getByTestId('version-picker-btn').innerText()).trim(), 'Update 3', 'fresh device restored Update 3');
    assert.equal(await pg1.locator(T('ws-sb-dirty')).getAttribute('data-save-state'), 'saved');
    assert.match(await pg1.locator(T('ws-sb-dirty')).innerText(), /no unsaved changes/i);

    // Chip truthfully indicates Account scope
    const chip1 = pg1.locator(T('ws-layout-chip'));
    assert.equal(await chip1.getAttribute('data-sync-scope'), 'account');
    assert.match(await chip1.getAttribute('aria-label'), /Account/);

    // Flip density to compact and mode to spider, wait for remote PUT
    await pg1.click(T('hdr-layout'));
    await pg1.waitForSelector(T('hdr-density-compact'));
    await pg1.click(T('hdr-density-compact'));
    await pg1.keyboard.press('Escape');
    await pg1.click(T('hdr-mode'));
    await pg1.waitForSelector(T('mode-spider'));
    await pg1.click(T('mode-spider'));
    await pg1.keyboard.press('Escape');
    await pg1.waitForTimeout(400);

    // Verify server received setting/u.u-aside-1
    assert.ok(remoteRecords.has(recKey('setting', 'u.u-aside-1')), 'account setting record persisted on server');

    // Reload ctx1: settings persist
    await pg1.reload();
    await pg1.waitForSelector(T('ws-status'), { timeout: 30000 });
    await pg1.waitForTimeout(400);
    assert.equal(await pg1.evaluate(() => document.documentElement.dataset.density), 'compact');
    assert.match(await pg1.locator(T('hdr-mode')).innerText(), /Mode:\s*SDPM Layout/);
    await ctx1.close();

    // Open brand new fresh browser context ctx2 (empty localStorage) on same account!
    const { ctx: ctx2, pg: pg2 } = await makeContext({
      signedIn: true,
      url: BASE + '?start=blank#p=ASIDET2&v=Update+3&tab=home',
    });
    await pg2.waitForFunction(() => document.documentElement.dataset.density === 'compact', { timeout: 10000 });
    assert.equal(await pg2.evaluate(() => document.documentElement.dataset.density), 'compact', 'compact density survived fresh browser context');
    assert.match(await pg2.locator(T('hdr-mode')).innerText(), /Mode:\s*SDPM Layout/, 'SDPM mode survived fresh browser context');
    assert.ok((await pg2.locator(T('switcher-name')).innerText()).includes('ASIDET2'), 'ASIDET2 restored in fresh context');
    await ctx2.close();
  }

  assert.equal(allPageErrors.length, 0, '0 pageerrors expected, got: ' + JSON.stringify(allPageErrors));
  assert.equal(allConsoleErrors.length, 0, '0 console errors expected, got: ' + JSON.stringify(allConsoleErrors));
  console.log('test-aside-persist-mode-ui: all passed (0 pageerrors, 0 console errors)');
} finally {
  await browser.close();
  srv.close();
}
