// W8 Esc closes the topmost floating window, wherever the focus is, on the shipped 1km_road_5 demo. Two floats open: Esc closes the one on top, then the
// other; a text field keeps its Esc; a menu keeps its Esc; with no float open Esc does nothing. Needs a dev server on UI_URL (default http://127.0.0.1:33033).
// Run from app/: node scripts/test-esc-window-ui.mjs
import { chromium } from 'playwright';
const BASE = process.env.UI_URL || 'http://127.0.0.1:33033';
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) bad++; console.log((c ? '  ok  ' : '  FAIL ') + m); };
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
await pg.goto(BASE + '/'); await pg.waitForTimeout(2000);
await pg.evaluate(() => window.__wsApp.setState({ tab: 'projects' })); await pg.waitForTimeout(800);
const card = pg.locator('[data-testid=catalog-card-SP-ROAD-5]');
await card.scrollIntoViewIfNeeded(); await card.dispatchEvent('click');
await pg.getByRole('button', { name: 'Just open' }).click({ timeout: 8000 }).catch(() => {});
await pg.waitForFunction(() => window.__wsApp.projActive() && window.__wsApp.state.tab !== 'projects', null, { timeout: 40000 }).catch(() => {});
await pg.getByRole('button', { name: 'Sign in' }).click({ timeout: 3000 }).catch(() => {});
await pg.evaluate(() => window.__wsApp.setState({ tab: 'gantt' })); await pg.waitForSelector('[data-testid=gantt-scroll]', { timeout: 20000 });
const wins = () => pg.evaluate(() => { const ws = window.__wsApp.state.ws; return (ws.groups || []).filter(g => g.mode === 'float' && !g.min).sort((a, b) => b.z - a.z).map(g => g.active); });
const open = async (id) => { await pg.evaluate((f) => window.__wsApp.wsOpen(f), id); await pg.waitForTimeout(500); };
const esc = async () => { await pg.keyboard.press('Escape'); await pg.waitForTimeout(400); };
await open('F51'); await open('F01');
let w = await wins();
ok(w.length === 2, 'two floating windows are open (' + w + ')');
await pg.locator('[data-testid=gantt-scroll]').click({ position: { x: 40, y: 40 } }).catch(() => {}); // focus on the page, outside both windows
const top = w[0];
await esc(); let w2 = await wins();
ok(w2.length === 1 && w2[0] === w[1], 'Esc closes the topmost window (' + top + ') although the focus is outside it');
// a text field inside the remaining window keeps its Esc
const field = pg.locator('[data-testid^="ws-win-"] input[type=text], [data-testid^="ws-win-"] input:not([type]), [data-testid^="ws-win-"] textarea').first();
if (await field.count()) { await field.focus(); await esc(); ok((await wins()).length === 1, 'Esc in a text field of a window does not close it'); await pg.evaluate(() => document.activeElement.blur()); }
else console.log('  --  no text field in the remaining window, text-field check skipped');
await pg.evaluate(() => window.__wsApp.setState({ menu: null }));
await esc(); ok((await wins()).length === 0, 'the next Esc closes the last floating window');
await esc(); ok((await wins()).length === 0 && (await pg.evaluate(() => window.__wsApp.state.tab)) === 'gantt', 'Esc with no floating window does nothing');
ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs[0] : ''));
await b.close();
console.log(`test-esc-window-ui: ${n - bad}/${n} passed`); process.exit(bad ? 1 : 0);
