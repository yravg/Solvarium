// Shared bits of the test-e2e-*.mjs flows (T-08-05): one Chromium page on the app, ok() reporting, and an exit
// line that names the flow, so a CI log shows which of import / agent / versions / export broke.
// Env: UI_URL (default http://localhost:33033), SHOT_DIR (a failing flow leaves <flow>-failed.png there).
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { openTab } from './nav-lib.mjs';

export const BASE = process.env.UI_URL || 'http://localhost:33033';
export const tab = openTab;
export const readDownload = async (d) => readFileSync(await d.path(), 'utf8');

/** Download one export-menu format; → { name, text }. */
export async function exportAs(pg, k) {
  await pg.click('[data-testid="export-toggle"]');
  await pg.waitForSelector('[data-testid="export-menu"]');
  let trigger = pg.getByTestId('export-' + k);
  if (k === 'xer') {
    await trigger.click();
    trigger = pg.getByTestId('xer-export-go');
  }
  const [d] = await Promise.all([pg.waitForEvent('download', { timeout: 60000 }), trigger.click()]);
  return { name: d.suggestedFilename(), text: await readDownload(d) };
}

/** DEMO-J30 from the Projects catalog, opened as a saved project with its version picker. */
export async function openDemoProject(pg) {
  await tab(pg, 'Projects');
  await pg.click('[data-testid="catalog-card-DEMO-J30"]');
  await pg.click('button:text-is("Just open")');
  await pg.waitForSelector('[data-testid="version-picker"]');
}

/** Run flow(pg, ok) on a fresh page; prints "<flow>: all passed" or "<flow>: N FAILED" and exits 0 / 1. */
export async function runFlow(flow, fn) {
  let fails = 0;
  const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(() => localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })));
  const pg = await ctx.newPage();
  const errors = [];
  pg.on('pageerror', e => errors.push(e.message));
  console.log('== e2e ' + flow);
  try {
    await pg.goto(new URL('/demo#p=DEMO-RIV&tab=projects', BASE).href);
    await pg.waitForSelector('.gtop');
    await fn(pg, ok);
  } catch (e) { ok(false, flow + ' threw: ' + e.message.split('\n')[0]); }
  ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  if (fails && process.env.SHOT_DIR) await pg.screenshot({ path: process.env.SHOT_DIR + '/' + flow + '-failed.png' }).catch(() => {});
  await browser.close();
  console.log(fails ? '\n' + flow + ': ' + fails + ' FAILED' : '\n' + flow + ': all passed');
  process.exit(fails ? 1 : 0);
}
