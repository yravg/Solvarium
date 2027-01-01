// UI smoke for help wave E1 on the synthetic Bridge #5 demo: overtime and cost periods on a resource each change the cost roll-up
// (F32 grand total). Usage: node scripts/test-help-e1-ui.mjs   (dev server up, UI_URL=http://127.0.0.1:33201)
import { chromium } from 'playwright';
import fs from 'node:fs';
import { openTab } from './nav-lib.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const demo = 'public/uploads/solvarium-demo/corridor_5.json';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
if (!fs.existsSync(demo)) { console.log('SKIP: ' + demo + ' missing'); process.exit(0); }
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 2000, height: 1100 } });
await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
await pg.goto(BASE);
await pg.waitForSelector('.gtop');
await openTab(pg, 'Projects');
await pg.setInputFiles('[data-testid="project-import-input"]', { name: '1km_road_5.json', mimeType: 'application/json', buffer: fs.readFileSync(demo) });
await pg.waitForSelector('[data-testid="calc-chip"], [data-testid="parent-prompt"]');
if (await pg.isVisible('[data-testid="parent-prompt"]')) { await pg.click('[data-testid="parent-new"]'); await pg.waitForSelector('[data-testid="calc-chip"]'); }
await pg.waitForTimeout(600);
const num = (s) => +String(s).replace(/[^0-9.\-]/g, '');
await pg.evaluate(() => window.__wsApp.wsOpen('F32', {}));
await pg.waitForSelector('[data-testid="f32-grand"]', { timeout: 10000 });
const grand = async () => { await pg.waitForTimeout(500); return num(await pg.innerText('[data-testid="f32-grand"]')); };
const c0 = await grand();
ok(c0 === -10667976, 'net cost roll-up preserves the demo’s signed cost components: ' + c0);

console.log('overtime');
await pg.evaluate(() => window.__wsApp.wsOpen('F57', {}));
await pg.waitForSelector('[data-testid="f57-root"]');
const rid = (await pg.locator('[data-testid^="f57-res-"]').first().getAttribute('data-testid')).slice('f57-res-'.length);
await pg.click('[data-testid="f57-res-' + rid + '"]');
await pg.click('[data-testid="f57-tab-overtime"]');
await pg.click('[data-testid="f57-tier-preset"]');
await pg.click('[data-testid="f57-ot-apply"]'); await pg.waitForTimeout(400);
const c1 = await grand();
ok(c1 > c0, 'overtime on ' + rid + ' raises the cost: ' + c0 + ' -> ' + c1);

console.log('resource cost period');
await pg.click('[data-testid="f57-tab-avail"]');
await pg.click('[data-testid="f57-p-add"]');
await pg.fill('[data-testid="f57-p-start-0"]', '2000-01-01'); await pg.fill('[data-testid="f57-p-finish-0"]', '2099-12-31');
await pg.fill('[data-testid="f57-p-cost-0"]', '1000');
await pg.click('[data-testid="f57-p-apply"]'); await pg.waitForTimeout(400);
const c2 = await grand();
ok(Math.abs(c2 - c1) > 1, 'a resource cost period changes the cost: ' + c1 + ' -> ' + c2);

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors[0] : ''));
await browser.close();
console.log(fails ? fails + ' failed' : 'help-e1-ui: all passed');
process.exit(fails ? 1 : 0);
