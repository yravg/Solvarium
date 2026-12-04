// Header workspace-deck collapse (desktop). Reads UI_URL (default http://localhost:33033/).
// SOLV_API_URL=http://127.0.0.1:9 npx vite --port <34100-34199> ; UI_URL=http://127.0.0.1:<port>/ node scripts/test-ws-deck-ui.mjs
import { chromium } from 'playwright';
import { WS_DECK_PARTS, WS_DECK_STORAGE_KEY } from '../src/workspace/logic/wsDeck.js';

const BASE = process.env.UI_URL || 'http://localhost:33033/';
const WIDTHS = [1024, 1280, 1440];
const KEEP = ['hdr-new', 'hdr-engine', 'rb-file', 'hdr-group-home'];
const T = (id) => `[data-testid="${id}"]`;
let pass = 0, fail = 0;
const check = (c, name, seen) => { console.log(`${c ? 'PASS' : 'FAIL'} ${name}${seen ? ' - ' + seen : ''}`); if (c) pass++; else fail++; };

const shownMap = (pg, ids) => pg.evaluate((list) => {
  const out = {};
  for (const id of list) {
    const e = document.querySelector('[data-testid="' + id + '"]');
    if (!e) { out[id] = false; continue; }
    const r = e.getBoundingClientRect();
    out[id] = r.width > 1 && r.height > 1;
  }
  return out;
}, ids);

const overlaps = (pg) => pg.evaluate(() => {
  const bad = [];
  for (const sel of ['.gt-row', '.gt-tabs']) {
    const root = document.querySelector('.gtop[data-nav="groups"] ' + sel);
    if (!root) { bad.push('missing ' + sel); continue; }
    const nodes = [...root.querySelectorAll('[data-testid]')].filter((el) => {
      if (el.closest('[role="menu"], .export-menu, .pop')) return false;
      const r = el.getBoundingClientRect();
      return r.width > 1 && r.height > 1;
    });
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        if (a.contains(b) || b.contains(a)) continue;
        const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
        const ox = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
        const oy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        if (ox > 2 && oy > 2) bad.push((a.getAttribute('data-testid') || '?') + ' x ' + (b.getAttribute('data-testid') || '?'));
      }
    }
  }
  return bad;
});

const fits = (pg) => pg.evaluate(() => {
  const row = document.querySelector('.gtop[data-nav="groups"] .gt-tabs');
  return {
    page: document.documentElement.scrollWidth <= window.innerWidth + 2 && document.body.scrollWidth <= window.innerWidth + 2,
    tabs: !row || row.scrollWidth <= row.clientWidth + 2,
    sw: document.documentElement.scrollWidth,
    iw: window.innerWidth,
    tsw: row ? row.scrollWidth : 0,
  };
});

async function open(browser, width) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ }
  });
  const pg = await ctx.newPage();
  const errs = [];
  pg.on('pageerror', (e) => errs.push(String(e.message).slice(0, 180)));
  await pg.goto(BASE + '#tab=gantt', { waitUntil: 'load' });
  await pg.waitForSelector(T('ws-deck-toggle'), { timeout: 30000 });
  const skip = pg.locator('button:text-is("Skip onboarding")');
  if (await skip.count()) await skip.first().click().catch(() => {});
  await pg.waitForTimeout(400);
  return { ctx, pg, errs };
}

const browser = await chromium.launch();
try {
  for (const w of WIDTHS) {
    const { ctx, pg, errs } = await open(browser, w);
    const tag = w + 'px';
    check(errs.length === 0, tag + ' 0 pageerror', errs.join(' | '));
    const exp = await pg.getAttribute(T('ws-deck-toggle'), 'aria-expanded');
    check(exp === 'true', tag + ' starts expanded', exp);
    const before = await shownMap(pg, WS_DECK_PARTS);
    check(before['hdr-layouts'] && before['ws-fav-star-tab'] && before['rb-menus-btn'] && before['nav-mode'], tag + ' deck controls visible');
    const keepBefore = await shownMap(pg, KEEP);
    check(KEEP.every((id) => keepBefore[id]), tag + ' groups, New and engine stay', JSON.stringify(keepBefore));
    const over0 = await overlaps(pg);
    check(over0.length === 0, tag + ' no overlap expanded', over0.slice(0, 4).join('; '));
    const fit0 = await fits(pg);
    check(fit0.page, tag + ' no page overflow expanded', 'page ' + fit0.sw + '/' + fit0.iw);
    if (w >= 1440) check(fit0.tabs, tag + ' tab row fits expanded', 'tabs ' + fit0.tsw);
    await pg.locator(T('ws-deck-toggle')).focus();
    const focused = await pg.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-testid'));
    check(focused === 'ws-deck-toggle', tag + ' toggle is keyboard reachable', focused);
    await pg.keyboard.press('Enter');
    await pg.waitForTimeout(150);
    check(await pg.getAttribute(T('ws-deck-toggle'), 'aria-expanded') === 'false', tag + ' aria-expanded false after collapse');
    const after = await shownMap(pg, WS_DECK_PARTS);
    const hid = WS_DECK_PARTS.filter((id) => before[id] && after[id]);
    check(hid.length === 0, tag + ' deck controls hidden', hid.join(','));
    const keepAfter = await shownMap(pg, KEEP);
    check(KEEP.every((id) => keepAfter[id]), tag + ' groups, New and engine stay collapsed', JSON.stringify(keepAfter));
    const over1 = await overlaps(pg);
    check(over1.length === 0, tag + ' no overlap collapsed', over1.slice(0, 4).join('; '));
    const fit1 = await fits(pg);
    check(fit1.page && fit1.tabs, tag + ' no overflow collapsed', 'page ' + fit1.sw + '/' + fit1.iw + ' tabs ' + fit1.tsw);
    const narrow = w < 1360;
    const cls = await pg.getAttribute(T('model-readout'), 'class');
    check(narrow ? /is-narrow/.test(cls || '') : !/is-narrow/.test(cls || ''), tag + (narrow ? ' model chip compact' : ' model chip full'), cls);
    const stored = await pg.evaluate((k) => localStorage.getItem(k), WS_DECK_STORAGE_KEY);
    check(stored === '1', tag + ' collapsed stored', stored);
    await pg.reload({ waitUntil: 'load' });
    await pg.waitForSelector(T('ws-deck-toggle'), { timeout: 30000 });
    await pg.waitForTimeout(300);
    check(await pg.getAttribute(T('ws-deck-toggle'), 'aria-expanded') === 'false', tag + ' reload keeps collapsed');
    const kept = await shownMap(pg, ['hdr-layouts', 'ws-fav-star-tab', 'rb-menus-btn']);
    check(!kept['hdr-layouts'] && !kept['ws-fav-star-tab'] && !kept['rb-menus-btn'], tag + ' reload keeps deck hidden');
    check(errs.length === 0, tag + ' 0 pageerror after reload', errs.join(' | '));
    await ctx.close();
  }
} finally {
  await browser.close();
}
console.log((fail ? 'FAIL' : 'PASS') + ' ws-deck-ui ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
