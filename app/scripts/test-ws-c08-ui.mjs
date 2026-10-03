// UI smoke of cluster c08 (F05 F31 F34 F36 F46 F54 F62 F67) in the workspace dev harness (dev server, UI_URL; the harness mounts the real App and one
// feature window with the real api). Drives the real behaviour: edit -> commit -> numbers change -> undo works -> Save version keeps it.
//
// Usage: npx vite --port 33118 & UI_URL=http://localhost:33118 PLAYWRIGHT_BROWSERS_PATH=<pw> node scripts/test-ws-c08-ui.mjs   (SHOTS=<dir> saves a screenshot per window)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33118';
const SHOTS = process.env.SHOTS || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const errors = [];
async function page() {
  const ctx = await browser.newContext({ viewport: { width: 1560, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
  return pg;
}
const open = async (pg, fid, props) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
  await pg.waitForSelector('[data-ws-harness] .c4', { timeout: 30000 });
  await pg.waitForTimeout(400);
};
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();
const app = (pg, fn, arg) => pg.evaluate(fn, arg);
const shot = async (pg, name) => { if (SHOTS) await pg.screenshot({ path: SHOTS + '/' + name + '.png' }); };
// edit an activity field through the contract (api.commit) like a window would
const setDur = (pg, id, d) => app(pg, ([id, d]) => { const a = window.__wsApi, p = a.project(); return a.commit({ ...p, activities: p.activities.map(x => (x.id === id ? { ...x, dur: d } : x)) }, 'Duration ' + id + ' -> ' + d).ok; }, [id, d]);
const durOf = (pg, id) => app(pg, (id) => window.__wsApp.project.activities.find(x => x.id === id).dur, id);

// ---------------------------------------------------------------- F31 undo list and logbook
console.log('F31 undo list and logbook');
{
  const pg = await page();
  await open(pg, 'F31');
  const d4 = await durOf(pg, 'A4');
  ok(await pg.isDisabled('[data-testid="f31-undo"]'), 'nothing to undo on a fresh project');
  await setDur(pg, 'A4', d4 + 2);
  await app(pg, () => window.__wsApp.runLevel(false));
  await setDur(pg, 'A5', 9);
  await pg.waitForSelector('[data-testid="f31-row-3"]');
  ok((await text(pg, '[data-testid="f31-count"]')).startsWith('3 steps'), 'three steps held: edit, calculation, edit');
  ok((await text(pg, '[data-testid="f31-row-2"]')).includes('Level') && (await text(pg, '[data-testid="f31-row-2"]')).includes('Calc'), 'the calculation is one labelled step');
  await pg.click('[data-testid="f31-row-2"]');
  ok(await pg.isVisible('[data-testid="f31-banner"]'), 'clicking a row shows the revert banner');
  await pg.click('[data-testid="f31-revert"]');
  ok((await durOf(pg, 'A4')) === d4 + 2 && (await durOf(pg, 'A5')) !== 9, 'revert restores the state before the calculation step (A4 edit kept, A5 edit undone)');
  ok(!(await pg.isDisabled('[data-testid="f31-redo"]')), 'redo is available after a revert');
  await pg.click('[data-testid="f31-redo"]'); await pg.click('[data-testid="f31-redo"]');
  ok((await durOf(pg, 'A5')) === 9, 'redo twice returns to the last state');
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(150);
  ok((await durOf(pg, 'A5')) !== 9, 'Ctrl+Z undoes the newest step');
  await pg.keyboard.press('Control+y'); await pg.waitForTimeout(150);
  ok((await durOf(pg, 'A5')) === 9, 'Ctrl+Y redoes it');
  await pg.keyboard.press('Alt+Backspace'); await pg.waitForTimeout(150);
  ok((await durOf(pg, 'A5')) !== 9, 'Alt+Backspace undoes too');
  await shot(pg, 'F31');
  await pg.click('[data-testid="tab-log"]');
  await pg.waitForSelector('[data-testid="f31-log-row"]');
  const logText = await text(pg, '[data-testid="f31-log"]');
  ok(logText.includes('A4') && logText.includes('duration') && logText.includes(String(d4 + 2)), 'logbook shows A4 duration before / after with user and time');
  await pg.fill('[data-testid="f31-depth"]', '1'); await pg.press('[data-testid="f31-depth"]', 'Enter'); await pg.waitForTimeout(300);
  ok((await pg.locator('[data-testid="f31-log-row"]').count()) === 1, 'depth N limits the logbook rows');
  await pg.click('[data-testid="f31-audit"]');
  ok(await pg.isVisible('[data-testid="audit-log"]'), 'the audit log opens read-only from the logbook');
  await shot(pg, 'F31-audit');
  await pg.close();
}

console.log(errors.length ? 'console errors:\n' + errors.join('\n') : 'no console errors');
if (errors.length) fails++;
await browser.close();
console.log(fails ? '\nFAILED: ' + fails : '\nall checks passed');
process.exit(fails ? 1 : 0);
