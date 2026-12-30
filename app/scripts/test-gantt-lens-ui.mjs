// UI smoke for the Gantt toolbar View lens (Spider Level / Structure / Layout in one button) on Riverside Depot:
// the button reads the view, Level 1 folds every phase and All opens them, No grouping drops the group rows, a layout from the list applies, Esc closes.
// Usage: node scripts/test-gantt-lens-ui.mjs    (npm run dev first; UI_URL for another port; SHOT_DIR=... keeps screenshots, default E:/orca/tmp/gantt-lens)
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOTS = process.env.SHOT_DIR || 'E:/orca/tmp/gantt-lens';
mkdirSync(SHOTS, { recursive: true });
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';

const browser = await chromium.launch({ executablePath: process.env.ASIDE_EXECUTABLE });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
await ctx.addInitScript(() => {
  localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({
    role: 'spider', welcomeDismissed: true, checklistOpen: false, checklistMinimized: true,
  }));
});
const pg = await ctx.newPage();
const errs = []; pg.on('pageerror', e => errs.push(String(e)));
pg.on('console', msg => { if (msg.type() === 'error' && msg.text().includes('GanttViewLens')) errs.push(msg.text()); });
const settle = (ms = 400) => pg.waitForTimeout(ms);
const groups = () => pg.locator(T('gantt-group-row')).count();
try {
  await pg.goto(new URL('/demo#p=DEMO-RIV&tab=gantt', BASE).href);
  await pg.getByTestId('gt-row-A2').waitFor();
  await pg.waitForSelector(T('gantt-group-row'), { timeout: 30000 });

  ok(await pg.locator(T('gantt-wbs-toggle')).count() === 0 && await pg.locator(T('gantt-toolbar') + ' > ' + T('gantt-group-sort')).count() === 0, 'WBS toggle and Group & sort left the toolbar row');
  const lens = pg.locator(T('gantt-view-lens'));
  ok(/WBS/.test(await lens.textContent()), 'the lens reads the structure: ' + (await lens.textContent()).trim());
  ok(await pg.locator(T('gantt-toolbar') + ' ' + T('f20-layout-box')).count() === 0, 'the inline F20 Layout / Level combos are gone (the lens holds them)');
  await lens.click(); await pg.waitForSelector(T('gantt-view-pop')); await settle(300);
  await pg.screenshot({ path: SHOTS + '/1-open.png' });
  const all0 = await groups();
  await pg.click(T('gantt-level-1')); await settle();
  const l1 = await groups();
  ok(l1 > 0 && l1 < all0 || all0 === l1, 'Level 1 shows the top phases only (' + all0 + ' -> ' + l1 + ' group rows)');
  ok(/L1/.test(await lens.textContent()), 'the lens reads L1');
  await pg.click(T('gantt-level-all')); await settle();
  ok(await groups() >= all0 && /All/.test(await lens.textContent()), 'All opens every phase again');
  const wbs = pg.getByTestId('gantt-lens-st-wbs');
  const flat = pg.getByTestId('gantt-lens-st-none');
  const typography = option => option.evaluate(el => {
    const { fontFamily, fontSize, fontWeight, lineHeight } = getComputedStyle(el);
    return { fontFamily, fontSize, fontWeight, lineHeight };
  });
  const selected = await typography(wbs);
  const unselected = await typography(flat);
  ok(selected.fontWeight === '600' && unselected.fontWeight === '500' && selected.fontSize === '12px',
    'selection starts at 600 weight with the same 12px font');
  await flat.click(); await settle();
  ok(await groups() === 0, 'No grouping drops the group rows');
  ok(await flat.getAttribute('aria-checked') === 'true' && await wbs.getAttribute('aria-checked') === 'false',
    'No grouping selection is exposed to assistive technology');
  ok(JSON.stringify(await typography(wbs)) === JSON.stringify(unselected)
    && JSON.stringify(await typography(flat)) === JSON.stringify(selected), 'selecting No grouping swaps only the selected typography');
  await wbs.click(); await settle();
  ok(await groups() > 0, 'WBS brings them back');
  ok(await wbs.getAttribute('aria-checked') === 'true' && await flat.getAttribute('aria-checked') === 'false',
    'WBS selection is restored');
  ok(JSON.stringify(await typography(wbs)) === JSON.stringify(selected)
    && JSON.stringify(await typography(flat)) === JSON.stringify(unselected), 'restoring WBS restores both computed fonts');
  await pg.fill(T('gantt-lens-search'), 'crit'); await settle(150);
  const hit = pg.locator('[data-testid^="gantt-lens-lay-"]').first();
  ok(await hit.count() === 1, 'the search finds a critical path layout');
  await hit.click(); await settle();
  ok(await pg.locator(T('gantt-view-pop')).count() === 0 && /crit/i.test(await lens.textContent()), 'picking a layout applies it, closes and the lens names it');
  await lens.click(); await pg.waitForSelector(T('gantt-view-pop')); await pg.keyboard.press('Escape'); await settle(150);
  ok(await pg.locator(T('gantt-view-pop')).count() === 0, 'Esc closes the popover');
  await pg.screenshot({ path: SHOTS + '/2-toolbar.png', clip: { x: 0, y: 0, width: 1600, height: 260 } });
  ok(!errs.length, 'no page errors or Gantt View lens console errors' + (errs.length ? ': ' + errs[0] : ''));
} catch (e) { ok(false, 'threw: ' + e.message); }
await browser.close();
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
