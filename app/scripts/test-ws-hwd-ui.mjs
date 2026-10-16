// Wave D UI smoke in the workspace dev harness (dev server, UI_URL): print setup opens and persists, portfolio properties edit, distribute makes sub-projects.
// Usage: UI_URL=http://localhost:33104 node scripts/test-ws-hwd-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33104';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const errors = [];
const page = async () => {
  const ctx = await browser.newContext({ viewport: { width: 1560, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  return pg;
};
const open = async (pg, fid) => { await pg.goto(BASE + '/ws-harness.html?f=' + fid); await pg.waitForSelector('[data-ws-harness] .c11, [data-ws-harness] .c4, [data-ws-harness] .c7', { timeout: 30000 }); await pg.waitForTimeout(500); };

try {
  console.log('print setup');
  let pg = await page(); await open(pg, 'F47');
  await pg.getByRole('tab', { name: 'Print preview' }).click(); await pg.waitForSelector('[data-testid="hwd-pm-title"]', { timeout: 15000 });
  ok(true, 'the print setup opens with the Wave D fields');
  await pg.fill('[data-testid="hwd-pm-title"]', 'Hwd smoke title'); await pg.waitForTimeout(400);
  await pg.fill('[data-testid="f47-name"]', 'Hwd smoke setup'); await pg.click('[data-testid="f47-save-cur"]'); await pg.waitForTimeout(400);
  ok(await pg.evaluate(() => JSON.stringify(window.__wsApi.ext('F47')).includes('Hwd smoke title')), 'the setup with its title is saved as a stored template');
  await pg.context().close();

  console.log('portfolio properties and distribute');
  pg = await page(); await open(pg, 'F75');
  await pg.click('[data-testid="f75-demo"]'); await pg.waitForSelector('[data-testid="f75-row-depot"]');
  await pg.click('[data-testid="f75-tab-props"]');
  await pg.fill('[data-testid="f75-pp-rate"]', '7'); await pg.click('[data-testid="f75-pp-apply"]'); await pg.waitForTimeout(300);
  ok(await pg.evaluate(() => JSON.stringify(window.__wsApi.ext('F75').prog.props || {}).includes('7')), 'a portfolio property is stored in the programme');
  const before = await pg.evaluate(() => window.__wsApi.ext('F75').prog.members.length);
  await pg.click('[data-testid="f75-tab-commands"]');
  await pg.waitForSelector('[data-testid="f75-gw-phases"]');
  const ticks = pg.locator('[data-testid^="f75-gw-tick-"]:not([disabled])');
  const nt = await ticks.count();
  if (nt) { await ticks.first().check(); await pg.click('[data-testid="f75-cmd-distribute"]'); await pg.waitForTimeout(600); }
  const after = await pg.evaluate(() => window.__wsApi.ext('F75').prog.members.length);
  ok(nt > 0 && after > before, 'distribute adds sub-projects (' + before + ' -> ' + after + ', ' + nt + ' phases offered)');
  await pg.context().close();

  console.log('export options (step 7)');
  pg = await page(); await open(pg, 'F12');
  await pg.click('[data-testid="f12-fmt-xer"]'); await pg.waitForSelector('[data-testid="f12-xer-cost"]', { timeout: 15000 });
  ok(true, 'XER shows Use cost center as total cost');
  await pg.click('[data-testid="f12-fmt-csv"]'); await pg.waitForSelector('[data-testid="f12-fl-codes"]', { timeout: 15000 });
  ok(await pg.locator('[data-testid="f12-fl-names"]').isChecked() && !(await pg.locator('[data-testid="f12-fl-codes"]').isChecked()), 'CSV First Lines: Names on, Codes off by default');
  await pg.selectOption('[data-testid="f12-scope"]', 'table');
  ok(await pg.locator('[data-testid="f12-assign-level"]').count() === 1, 'Assignment Level appears for a table export');
  await pg.context().close();
} catch (e) { console.log('  FAIL crashed: ' + (e.stack || e)); fails++; }
ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exit(fails ? 1 : 0);
