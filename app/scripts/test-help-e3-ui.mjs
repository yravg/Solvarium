// UI smoke for help wave E3 on the Riverside (1km road #5 demo) project through the dev harness: overtime objects in the F57 window, books in Data Transfer (F103).
// Usage: UI_URL=http://127.0.0.1:33203 node scripts/test-help-e3-ui.mjs   (dev server up)
import { chromium } from 'playwright';
const BASE = process.env.UI_URL || 'http://127.0.0.1:33203';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1560, height: 940 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const text = async (sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();
const openWin = async (fid) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid);
  await pg.waitForSelector('[data-ws-harness="' + fid + '"]', { timeout: 20000 });
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 20000 });
  await pg.waitForTimeout(500);
};

console.log('F57 overtime objects');
await openWin('F57');
await pg.click('[data-testid="f57-tab-overtime"]');
ok(await pg.isVisible('[data-testid="f57-obj"]'), 'the overtime objects card shows');
ok(!/not yet used/.test(await text('[data-testid="f57-obj"]')), 'no stored-only label: the objects price the cost');
await pg.click('[data-testid="f57-obj-add"]');
await pg.selectOption('[data-testid="f57-obj-calendar"]', 'all7'); await pg.fill('[data-testid="f57-obj-code"]', 'WKND'); await pg.fill('[data-testid="f57-obj-name"]', 'Weekend');
await pg.fill('[data-testid="f57-obj-comps"]', 'RES=50'); await pg.fill('[data-testid="f57-obj-resources"]', 'LAB, CRP');
await pg.click('[data-testid="f57-obj-apply"]'); await pg.waitForTimeout(400);
ok(await pg.isVisible('[data-testid="f57-obj-row-WKND"]'), 'the object is listed');
ok((await pg.evaluate(() => JSON.stringify(window.__wsApp.project.ext.F57.otObjects.map(o => [o.code, o.comps, o.resources])))) === '[["WKND",{"RES":50},["LAB","CRP"]]]', 'it is stored on the project');
await pg.click('[data-testid="f57-obj-add"]');
await pg.selectOption('[data-testid="f57-obj-calendar"]', 'wd5'); await pg.fill('[data-testid="f57-obj-code"]', 'NITE'); await pg.fill('[data-testid="f57-obj-name"]', 'Night');
await pg.fill('[data-testid="f57-obj-comps"]', 'NOPE=5');
await pg.click('[data-testid="f57-obj-apply"]'); await pg.waitForTimeout(300);
ok(/No such cost component/.test(await text('[data-testid="f57-msg"]')), 'an unknown cost component is refused with a visible error');
await pg.fill('[data-testid="f57-obj-comps"]', 'RES=30'); await pg.fill('[data-testid="f57-obj-resources"]', 'LAB');
await pg.click('[data-testid="f57-obj-apply"]'); await pg.waitForTimeout(400);
ok((await pg.evaluate(() => window.__wsApp.project.ext.F57.otObjects.map(o => o.code + ':' + o.resources.join('+')).join(' '))) === 'WKND:CRP NITE:LAB', 'LAB moved to the later object');
await pg.click('[data-testid="f57-obj-sel-WKND"]'); await pg.click('[data-testid="f57-obj-sel-NITE"]');
await pg.fill('[data-testid="f57-obj-gc"]', 'RES'); await pg.fill('[data-testid="f57-obj-gp"]', '75');
await pg.click('[data-testid="f57-obj-group-apply"]'); await pg.waitForTimeout(400);
ok((await pg.evaluate(() => window.__wsApp.project.ext.F57.otObjects.map(o => o.comps.RES).join())) === '75,75', 'group edit sets 75 % on both');
await pg.click('[data-testid="f57-obj-del-NITE"]'); await pg.waitForTimeout(300);
ok(!(await pg.isVisible('[data-testid="f57-obj-row-NITE"]')), 'delete removes the object');
await pg.evaluate(() => window.__wsApp.undo()); await pg.waitForTimeout(300);
ok(await pg.isVisible('[data-testid="f57-obj-row-NITE"]'), 'Undo brings it back');

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
if (fails) { console.log(fails + ' failed'); process.exit(1); }
console.log('help-e3-ui: all passed');
