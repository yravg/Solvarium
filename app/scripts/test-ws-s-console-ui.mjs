// UI smoke of the scripts-console boards (S-01..S-06) in the workspace dev harness (dev server on UI_URL). Synthetic data, no client files.
//
// Usage: node node_modules/vite/bin/vite.js --port 33241 & UI_URL=http://localhost:33241 node scripts/test-ws-s-console-ui.mjs   (SHOTS=<dir> saves a screenshot per board)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOTS = process.env.SHOTS || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const errors = [];
async function page(perms) {
  const ctx = await browser.newContext({ viewport: { width: 1560, height: 1000 }, ...(perms ? { permissions: ['clipboard-read', 'clipboard-write'] } : {}) });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
  return pg;
}
const open = async (pg, fid, props) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
  await pg.waitForSelector('[data-ws-harness] [data-testid]', { timeout: 30000 });
  await pg.waitForTimeout(500);
};
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();
const has = (pg, sel) => pg.isVisible(sel).catch(() => false);
const shot = async (pg, name) => { if (SHOTS) await pg.screenshot({ path: SHOTS + '/' + name + '.png' }); };

console.log('S-01 command palette (F70 Reference)');
{
  const pg = await page(true);
  await open(pg, 'F70');
  const total = await pg.locator('[data-testid^="f70-cmd-"]').count();
  ok(total === 372 && await pg.locator('[data-testid="f70-cmd-PROJDELETEGROUPS-2"]').count() === 1, 'all 372 registry commands are listed (a name Spider lists twice keeps both rows) (' + total + ')');
  ok(/^Showing 372 of 372 commands/.test(await text(pg, '[data-testid="f70-shown"]')), 'count line: ' + await text(pg, '[data-testid="f70-shown"]'));
  await pg.click('[data-testid="f70-grp-RISK"]');
  ok(await pg.locator('[data-testid^="f70-cmd-"]').count() === 24, 'group Risk and probability lists 24 commands');
  await pg.click('[data-testid="f70-grp-all"]');
  await pg.check('[data-testid="f70-st-unsupported"]', { force: true });
  const opts = await pg.locator('[data-testid="f70-reason"] option').allInnerTexts();
  ok(opts.length === 4 && /No script binding yet \(\d+\)/.test(opts[1]) && /Use another screen \(\d+\)/.test(opts[2]), 'reason filter offers the three reasons with counts: ' + opts.join(' | '));
  await pg.selectOption('[data-testid="f70-reason"]', 'screen');
  const n = await pg.locator('[data-testid^="f70-cmd-"]').count();
  ok(n > 0 && n === +(opts[2].match(/\((\d+)\)/)[1]), 'reason "use another screen" shows exactly its count (' + n + ')');
  await pg.selectOption('[data-testid="f70-reason"]', ''); await pg.check('[data-testid="f70-st-all"]', { force: true });
  await pg.fill('[data-testid="f70-search"]', 'PROJDELETEGROUPS'); await pg.click('[data-testid="f70-cmd-PROJDELETEGROUPS"]');
  ok(/PROJDELETEGROUPS\(/.test(await text(pg, '[data-testid="f70-card-sig"]')) && /needs planner/i.test(await text(pg, '[data-testid="f70-card-role"]')), 'command card shows signature and the role it needs: ' + await text(pg, '[data-testid="f70-card-sig"]') + ' / ' + await text(pg, '[data-testid="f70-card-role"]'));
  ok(/writes the project/i.test(await text(pg, '[data-testid="f70-card-effect"]')), 'command card says it writes the project');
  await pg.fill('[data-testid="f70-search"]', 'PROJFOO');
  ok(await has(pg, '[data-testid="f70-empty"]') && /372 commands were searched/.test(await text(pg, '[data-testid="f70-empty"]')), 'empty search: says what was searched');
  await pg.click('[data-testid="f70-clear"]');
  ok(await pg.locator('[data-testid^="f70-cmd-"]').count() === 372, 'Clear search and filters restores the list');
  await pg.fill('[data-testid="f70-search"]', 'PROJCALCRISKMC');
  await pg.click('[data-testid="f70-copy-csv"]'); await pg.waitForTimeout(200);
  const clip = await pg.evaluate(() => navigator.clipboard.readText());
  ok(/^Command,Parameters,Group,Status,Where \/ why\r?\nPROJCALCRISKMC,/.test(clip), 'Copy list (CSV) puts the shown rows on the clipboard');
  await pg.fill('[data-testid="f70-search"]', ''); await pg.click('[data-testid="f70-cmd-PROJDELETEGROUPS"]');
  await pg.evaluate(() => window.__wsApp.setState({ role: 'viewer' })); await pg.waitForTimeout(400);
  ok(await pg.isDisabled('[data-testid="f70-card-insert"]') && await has(pg, '[data-testid="f70-card-locked"]'), 'a viewer reads everything; Insert is off with the reason shown');
  await shot(pg, 'S-01');
  await pg.context().close();
}

await browser.close();
if (errors.length) { console.log('page errors:\n  ' + errors.join('\n  ')); fails++; } else console.log('no page errors');
console.log(fails ? '\nFAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
