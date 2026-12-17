import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.UI_URL || 'http://127.0.0.1:33046';
const SHOTS = process.env.SHOT_DIR || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? '  PASS  ' : '  FAIL  ') + m); };

const browser = await chromium.launch();
const pageErrors = [];
const consoleErrors = [];

async function openAt(width, height, { chrome = 'classic', theme = 'light', density = 'comfortable' } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null }));
    } catch {}
  });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => pageErrors.push(`${width}x${height} ${chrome} ${theme}: ${e.message}`));
  pg.on('console', m => {
    if (m.type() === 'error' && !/Failed to load resource|502|status of 502/.test(m.text())) {
      consoleErrors.push(`${width}x${height} ${chrome} ${theme}: ${m.text()}`);
    }
  });
  await pg.goto(BASE + '/');
  await pg.waitForSelector('.gtop', { timeout: 30000 });
  await pg.waitForSelector('[data-testid="ws-status"]', { timeout: 30000 });
  if (await pg.locator('[data-testid="hdr-mode"]').isVisible()) {
    await pg.locator('[data-testid="hdr-mode"]').click();
    await pg.waitForSelector('[data-testid="mode-p6"]', { timeout: 5000 });
    await pg.locator('[data-testid="mode-p6"]').click();
    await pg.keyboard.press('Escape');
    await pg.waitForTimeout(200);
  }
  const chromeBtn = pg.locator(`[data-testid="rb-p6-chrome-${chrome}"]`);
  if (await chromeBtn.isVisible()) {
    await chromeBtn.click();
    await pg.waitForTimeout(200);
  }
  await pg.evaluate(({ chrome: ch, theme: th, density: den }) => {
    document.documentElement.dataset.wsMode = 'p6';
    document.documentElement.dataset.p6Chrome = ch;
    document.documentElement.dataset.density = den;
    if (th === 'dark') document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
  }, { chrome, theme, density });
  await pg.waitForTimeout(300);
  return { ctx, pg };
}

async function auditTabRow(pg, label, { requireBalanced = true } = {}) {
  const res = await pg.evaluate(() => {
    const row = document.querySelector('.gtop .gt-tabs');
    if (!row) return { missing: true };
    const rr = row.getBoundingClientRect();
    const cs = getComputedStyle(row);
    const bt = parseFloat(cs.borderTopWidth) || 0;
    const bb = parseFloat(cs.borderBottomWidth) || 0;
    const items = [...row.querySelectorAll(':scope > *, .hdr-display > *, .hdr-groups > *')].filter(el => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && !el.classList.contains('spacer') && !el.classList.contains('hdr-display') && !el.classList.contains('hdr-groups');
    });
    const list = items.map(el => {
      const r = el.getBoundingClientRect();
      const mTop = +(r.top - rr.top).toFixed(2);
      const mBot = +(rr.bottom - r.bottom).toFixed(2);
      return {
        id: el.getAttribute('data-testid') || el.className,
        top: +r.top.toFixed(2),
        bottom: +r.bottom.toFixed(2),
        h: +r.height.toFixed(2),
        mTop,
        mBot,
        insideBorders: r.top >= rr.top + bt - 0.1 && r.bottom <= rr.bottom - bb + 0.1,
        balanced: Math.abs(mTop - mBot) <= 1.5,
      };
    });
    const layouts = document.querySelector('[data-testid="hdr-layouts"]');
    const lr = layouts ? layouts.getBoundingClientRect() : null;
    return {
      row: { top: +rr.top.toFixed(2), bottom: +rr.bottom.toFixed(2), height: +rr.height.toFixed(2), bt, bb },
      layouts: lr ? { top: +lr.top.toFixed(2), bottom: +lr.bottom.toFixed(2), height: +lr.height.toFixed(2) } : null,
      items: list,
      overflowX: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  ok(!res.missing, `${label}: .gt-tabs exists`);
  if (res.missing) return res;
  const badFit = res.items.filter(i => !i.insideBorders);
  ok(badFit.length === 0, `${label}: all ${res.items.length} tab-row controls fit inside row borders (row ${res.row.top}..${res.row.bottom}, h=${res.row.height}; layouts=${JSON.stringify(res.layouts)})${badFit.length ? ' BAD: ' + JSON.stringify(badFit) : ''}`);
  if (requireBalanced) {
    const badBal = res.items.filter(i => !i.balanced);
    ok(badBal.length === 0, `${label}: balanced vertical margins on all controls${badBal.length ? ' UNBALANCED: ' + JSON.stringify(badBal) : ''}`);
  }
  ok(res.overflowX <= 2, `${label}: horizontal overflow ${res.overflowX}px <= 2px`);
  return res;
}

for (const [w, h] of [[2040, 1000], [1440, 900], [1280, 800]]) {
  const { ctx, pg } = await openAt(w, h, { chrome: 'classic', theme: 'light' });
  await auditTabRow(pg, `Classic light ${w}x${h}`);
  if (SHOTS) {
    const box = await pg.locator('.gtop').boundingBox();
    await pg.screenshot({
      path: `${SHOTS}/after-classic-${w}x${h}.png`,
      clip: { x: 0, y: 0, width: w, height: Math.min(200, Math.ceil((box?.height || 140) + 20)) },
    });
  }
  if (w === 2040) {
    const beforeTxt = (await pg.locator('[data-testid="hdr-layouts-next"]').textContent() || '').trim();
    await pg.locator('[data-testid="hdr-layouts-next"]').click();
    await pg.waitForTimeout(200);
    const afterTxt = (await pg.locator('[data-testid="hdr-layouts-next"]').textContent() || '').trim();
    ok(afterTxt.length > 0 && afterTxt !== beforeTxt, `Classic 2040: hdr-layouts-next cycles layout ("${beforeTxt}" -> "${afterTxt}")`);

    await pg.locator('[data-testid="hdr-layouts-open"]').click();
    await pg.waitForSelector('[data-testid="hdr-layouts-menu"]', { timeout: 5000 });
    const menuVis = await pg.locator('[data-testid="hdr-layouts-menu"]').isVisible();
    ok(menuVis, 'Classic 2040: hdr-layouts-open opens layout dropdown menu');
    await pg.locator('[data-testid="hdr-layouts-open"]').click();
    await pg.waitForTimeout(150);
    ok(!(await pg.locator('[data-testid="hdr-layouts-menu"]').isVisible()), 'Classic 2040: hdr-layouts-open toggles layout dropdown closed');

    await pg.evaluate(() => {
      const el = document.querySelector('[data-testid="hdr-layouts"]');
      if (el) el.style.minHeight = '34px';
    });
    await pg.waitForTimeout(100);
    await auditTabRow(pg, 'Classic 2040 auto-grow tall pill (34px)');
  }
  await ctx.close();
}

{
  const { ctx, pg } = await openAt(1440, 900, { chrome: 'classic', theme: 'dark' });
  await auditTabRow(pg, 'Classic dark 1440x900');
  if (SHOTS) {
    const box = await pg.locator('.gtop').boundingBox();
    await pg.screenshot({
      path: `${SHOTS}/after-classic-dark-1440x900.png`,
      clip: { x: 0, y: 0, width: 1440, height: Math.min(200, Math.ceil((box?.height || 140) + 20)) },
    });
  }
  await ctx.close();
}

{
  const { ctx, pg } = await openAt(1440, 900, { chrome: 'classic', theme: 'light', density: 'compact' });
  await auditTabRow(pg, 'Classic compact 1440x900');
  await ctx.close();
}

{
  const { ctx, pg } = await openAt(1440, 900, { chrome: 'modern', theme: 'light' });
  const res = await pg.evaluate(() => {
    const row = document.querySelector('.gtop .gt-tabs');
    const lay = document.querySelector('[data-testid="hdr-layouts"]');
    const rr = row ? row.getBoundingClientRect() : null;
    const lr = lay ? lay.getBoundingClientRect() : null;
    return { rowH: rr ? +rr.height.toFixed(2) : 0, layH: lr ? +lr.height.toFixed(2) : 0, overflowX: document.documentElement.scrollWidth - window.innerWidth };
  });
  ok(res.rowH >= 28 && res.layH > 0 && res.overflowX <= 2, `Modern light 1440x900 preserved (rowH=${res.rowH}, layH=${res.layH}, overflowX=${res.overflowX})`);
  await ctx.close();
}

ok(pageErrors.length === 0, `0 page errors${pageErrors.length ? ': ' + pageErrors.join(' | ') : ''}`);
ok(consoleErrors.length === 0, `0 console errors${consoleErrors.length ? ': ' + consoleErrors.join(' | ') : ''}`);

await browser.close();
console.log(`\nSummary: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
