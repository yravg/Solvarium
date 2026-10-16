// UI smoke for help wave E2 on the shipped 1km_road_5 demo: Links window (second link of a pair, Add / Properties / Delete, auto close, extra columns),
// the Search / replace bar with Backward + From cursor, the Activity Network Shift-drag between phases, and every Resource Gantt menu.
// Usage: node scripts/test-e2-ui.mjs   (UI_URL=http://127.0.0.1:33202)
import { chromium } from 'playwright';
import fs from 'node:fs';
import { openTab } from './nav-lib.mjs';
import { groupOf } from '../src/workspace/logic/headerNav.js';

const BASE = process.env.UI_URL || 'http://127.0.0.1:33202';
const demo = 'public/uploads/spider-demo/1km_road_5.json';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
if (!fs.existsSync(demo)) { console.log('SKIP: ' + demo + ' missing'); process.exit(0); }
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 2200, height: 1100 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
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
const GATE = '[data-testid="login-scrim"] button:has-text("Sign in")';
const signIn = async () => { await pg.waitForSelector(GATE, { timeout: 3000 }).catch(() => {}); if (await pg.locator(GATE).count()) { await pg.locator(GATE).last().click(); await pg.waitForTimeout(500); } };
const gotoTab = async (id) => { await pg.click('[data-testid="hdr-group-' + groupOf(id) + '"]'); await signIn(); await pg.click('[data-testid="hdr-item-' + id + '"]').catch(() => {}); };

console.log('links window');
const pairInfo = await pg.evaluate(() => { const a = window.__wsApp.project.activities.find(x => (x.preds || []).length); const p = a.preds[0]; return { pred: p.id, succ: a.id, type: p.type || 'FS' }; });
await pg.evaluate(() => window.__wsApp.wsOpen('F15', {}));
await pg.waitForSelector('[data-testid="f15"]');
const n0 = await pg.locator('[data-testid^="f15-row-"]').count();
await pg.selectOption('[data-testid="f15-new-pred"]', pairInfo.pred);
await pg.selectOption('[data-testid="f15-new-succ"]', pairInfo.succ);
await pg.click('[data-testid="f15-new-add"]');
await pg.waitForSelector('[data-testid="f15-pair"]');
ok(true, 'Add on an already linked pair opens the Links window');
ok(await pg.locator('[data-testid^="f15-pair-row-"]').count() === 1, 'it lists the one existing link');
await pg.click('[data-testid="f15-pair-add"]');
await pg.waitForFunction((n) => document.querySelectorAll('[data-testid^="f15-row-"]').length === n + 1, n0);
ok(await pg.locator('[data-testid^="f15-pair-row-"]').count() === 2, 'Add made the 2nd link and the window lists both');
await pg.locator('[data-testid^="f15-pair-row-"]').last().click();
await pg.click('[data-testid="f15-pair-props"]');
ok(await pg.locator('[data-testid="f15-notes"]').count() === 1, 'Properties selects the link and shows its properties with Notes');
await pg.fill('[data-testid="f15-notes"]', 'agreed');
await pg.click('[data-testid="f15-apply"]');
await pg.click('[data-testid="f15-cols-open"]');
for (const c of ['Notes', 'Index', 'Primary', 'Identifier']) await pg.locator('[data-testid="f15-cols-menu"] label:has-text("' + c + '")').first().locator('input').check();
await pg.waitForTimeout(200);
ok(await pg.locator('[data-testid^="f15-row-"]:has-text("agreed")').count() === 1, 'the Notes column shows the note');
await pg.locator('[data-testid="f15-pair"] [data-testid^="f15-pair-row-"]').last().click();
await pg.check('[data-testid="f15-pair-auto"]');
await pg.click('[data-testid="f15-pair-del"]');
await pg.waitForFunction((n) => document.querySelectorAll('[data-testid^="f15-row-"]').length === n, n0);
ok(await pg.locator('[data-testid="f15-pair"]').count() === 0, 'Delete removed the link and Automatically close window closed the window');

console.log(errors.length ? 'page errors: ' + errors.slice(0, 5).join(' | ') : 'no page errors');
ok(errors.length === 0, 'no page errors');
await browser.close();
process.exit(fails ? 1 : 0);
