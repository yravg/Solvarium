// T-10-06: the project store picks localStorage by itself when signed out and in the single-file build.
// Both modes: no sign-in prompt, and a project can be opened, versioned, reloaded and reopened in the browser.
// Usage: node scripts/test-store-local-ui.mjs   (dev server on :33033 or UI_URL=...; single file at
// ../airl-engine-singlefile.html or SINGLE_FILE=...; build it with npm run build && node scripts/build-singlefile.mjs)
import { seedReturningPlanner } from './lib/returning-planner.ts';
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';

import { openTab, activeTab } from './nav-lib.mjs';
const BASE = process.env.UI_URL || 'http://localhost:33033';
const SINGLE = process.env.SINGLE_FILE || fileURLToPath(new URL('../../airl-engine-singlefile.html', import.meta.url));
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const tab = (pg, name) => openTab(pg, '' + name + '');
const versions = async (pg) => {
  await pg.getByTestId('version-picker-btn').click();
  const menu = pg.getByTestId('version-menu');
  await menu.waitFor();
  const count = await menu.locator('[data-testid^="ver-row-"]').count();
  await pg.keyboard.press('Escape');
  return count;
};

async function localMode(browser, url, label, offline) {
  console.log('\n== ' + label);
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  if (offline) await ctx.setOffline(true);
  const pg = await ctx.newPage();
  const errors = [], requests = [];
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('request', r => { if (/^https?:/.test(r.url())) requests.push(r.url()); });
  await seedReturningPlanner(pg);
  await pg.goto(url);
  await pg.waitForSelector('.gtop');
  await pg.waitForFunction(() => document.documentElement.dataset.store, null, { timeout: 15000 });
  ok(await pg.evaluate(() => document.documentElement.dataset.store) === 'local', 'store backend chosen: local');
  ok(await pg.locator('[role="dialog"]:has-text("Sign in"), .dialog:has-text("Sign in")').count() === 0, 'no sign-in prompt');
  await tab(pg, 'Projects');
  await pg.click('[data-testid="catalog-card-DEMO-J30"]');
  await pg.click('button:text-is("Just open")');
  await pg.waitForSelector('[data-testid="version-picker"]');
  const n0 = await versions(pg);
  await pg.getByTestId('version-picker-btn').click();
  await pg.getByTestId('picker-new-update').click();
  const updateLabel = 'Storage verification update';
  await pg.getByTestId('new-update-label').fill(updateLabel);
  await pg.getByTestId('new-update-submit').click();
  await pg.getByTestId('version-picker-btn').getByText(updateLabel, { exact: true }).waitFor();
  ok(await versions(pg) === n0 + 1, 'project opened and a new update was saved (' + (n0 + 1) + ' versions)');
  ok(await pg.evaluate(() => Object.keys(localStorage).some(k => /^airl\.projects\.v1\.p\./.test(k))), 'the versions live in this browser (localStorage)');
  await pg.reload();
  await pg.waitForSelector('[data-testid="version-picker"]');
  ok(await versions(pg) === n0 + 1, 'after a reload the last project reopens with its ' + (n0 + 1) + ' versions');
  if (offline) ok(!requests.length, 'no network request' + (requests.length ? ': ' + requests.slice(0, 3).join(' ') : ''));
  ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await ctx.close();
}

const browser = await chromium.launch();
try {
  await localMode(browser, BASE, 'signed out (dev server, ' + BASE + ')', false);
  ok(existsSync(SINGLE), 'single-file build present at ' + SINGLE);
  if (existsSync(SINGLE)) await localMode(browser, pathToFileURL(SINGLE).href, 'single-file build, offline', true);
} finally {
  await browser.close();
}
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
