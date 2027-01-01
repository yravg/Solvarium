// Phone slice 2: tables as cards, read-only Gantt list + bars, a window above the Home pane.
// UI_URL (default http://127.0.0.1:34122/). 0 page errors. Phone at 390x844 and 344x882; 600x900 and 1440x900 stay the desktop layout.
import { chromium } from 'playwright';
import { seedReturningPlanner } from './lib/returning-planner.ts';

const BASE = process.env.UI_URL || 'http://127.0.0.1:34122/';
const T = (id) => `[data-testid="${id}"]`;
let pass = 0, fail = 0;
const check = (c, name, seen) => { console.log(`${c ? 'PASS' : 'FAIL'} ${name}${seen !== undefined ? ' - ' + seen : ''}`); if (c) pass++; else fail++; };

const fits = (pg) => pg.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
const settle = async (pg, ms = 400) => { await pg.waitForTimeout(ms); await pg.waitForFunction(() => !document.querySelector('[data-testid="tab-loading"]'), null, { timeout: 15000 }).catch(() => {}); };

async function open(browser, w, h, hash) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 600, hasTouch: w < 600 });
  await seedReturningPlanner(ctx);
  const pg = await ctx.newPage();
  const errs = [], net = [];
  pg.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  pg.on('console', (m) => { if (m.type() !== 'error') return; if (/^Failed to load resource/.test(m.text())) net.push(m.text()); else errs.push('console: ' + m.text().slice(0, 200)); });
  await pg.goto(BASE + hash, { waitUntil: 'load' });
  await pg.waitForSelector(T('ws-host'), { timeout: 30000 });
  await settle(pg, 1500);
  return { ctx, pg, errs, net };
}

async function phone(browser, w, h) {
  const tag = `${w}x${h}`;
  const { ctx, pg, errs, net } = await open(browser, w, h, '#tab=home');
  await pg.click(T('home-recent-table')).catch(() => {});
  await pg.waitForTimeout(300);
  const home = await pg.evaluate(() => {
    const table = document.querySelector('.home-tb[data-ph-cards]');
    const tr = table && table.querySelector('tbody tr');
    const primary = tr && tr.querySelector('td[data-ph-primary]');
    const rest = tr && tr.querySelector('td:not([data-ph-primary])');
    if (!tr) return null;
    const cs = getComputedStyle(tr);
    return { display: cs.display, title: (primary && primary.innerText || '').slice(0, 40), label: rest && rest.dataset.phLabel, before: rest && getComputedStyle(rest, '::before').content };
  });
  check(!!(home && home.display === 'flex' && home.title && home.label && home.before && home.before !== 'none'), `${tag} Home table rows are cards`, JSON.stringify(home));

  await pg.click(T('phone-tab-projects'));
  await settle(pg, 800);
  const proj = await pg.evaluate(() => {
    const table = document.querySelector('.yr-files__table[data-ph-cards], .nav-table[data-ph-cards]');
    const tr = table && table.querySelector('tbody tr');
    const primary = tr && tr.querySelector('td[data-ph-primary]');
    if (!tr) return null;
    return { display: getComputedStyle(tr).display, title: (primary && primary.innerText || '').slice(0, 40) };
  });
  check(!!(proj && proj.display === 'flex' && proj.title), `${tag} Projects list rows are cards`, JSON.stringify(proj));

  await pg.click(T('phone-tab-dash'));
  await settle(pg, 800);
  const dash = await pg.evaluate(() => {
    const row = document.querySelector('.dsh-tr');
    if (!row) return null;
    const r = row.getBoundingClientRect(), name = row.querySelector('.n');
    return { h: Math.round(r.height), w: Math.round(r.width), weight: name ? getComputedStyle(name).fontWeight : '', radius: getComputedStyle(row).borderTopLeftRadius };
  });
  check(!!(dash && dash.h >= 44 && dash.w <= w && (dash.weight === '700' || dash.weight === 'bold') && parseFloat(dash.radius) > 0), `${tag} Dashboard rows are cards`, JSON.stringify(dash));

  await pg.click(T('phone-tab-gantt'));
  await settle(pg, 1200);
  await pg.waitForSelector(T('phone-gantt'), { timeout: 15000 }).catch(() => {});
  const gantt = await pg.evaluate((wantHex) => {
    const list = document.querySelector('[data-testid="phone-gantt"]');
    const scroll = document.querySelector('[data-testid="gantt-scroll"]');
    const cards = [...document.querySelectorAll('[data-testid^="phone-gantt-card-"]')];
    const crit = document.querySelector('.ph-gantt-bar[data-critical="1"]');
    const norm = document.querySelector('.ph-gantt-bar[data-critical="0"]');
    const drag = [...document.querySelectorAll('.gt-bar, [data-bar]')].some((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
    const toRgb = (hex) => { const h = hex.replace('#', ''); return `rgb(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)})`; };
    const bar = crit && crit.getBoundingClientRect();
    return {
      cards: cards.length, readonly: list && list.getAttribute('aria-readonly'),
      split: scroll && getComputedStyle(scroll).display,
      crit: crit && getComputedStyle(crit).backgroundColor, want: toRgb(wantHex),
      norm: norm && getComputedStyle(norm).backgroundColor,
      drag, barW: bar ? Math.round(bar.width) : 0,
      dates: cards[0] ? cards[0].innerText.replace(/\s+/g, ' ').slice(0, 80) : '',
    };
  }, '#E8636F');
  check(gantt.cards >= 5 && gantt.readonly === 'true' && gantt.split === 'none' && !gantt.drag, `${tag} Gantt is a read-only list, split hidden, no drag`, JSON.stringify({ cards: gantt.cards, split: gantt.split, drag: gantt.drag }));
  check(gantt.crit === gantt.want && gantt.norm && gantt.norm !== gantt.crit && gantt.barW > 0, `${tag} critical bar uses the critical colour and has width`, JSON.stringify(gantt));
  check(/Start|Mulai/.test(gantt.dates) && /Finish|Selesai/.test(gantt.dates), `${tag} a card shows the name's dates`, gantt.dates);
  let f = await fits(pg);
  check(f.sw <= f.iw + 2, `${tag} no sideways scroll on the Gantt list`, `scrollWidth ${f.sw}`);

  await pg.click(T('phone-tab-home'));
  await settle(pg, 600);
  await pg.evaluate(() => window.__wsApp && window.__wsApp.wsOpen('F204'));
  await pg.waitForSelector(T('f204'), { timeout: 15000 }).catch(() => {});
  const win = await pg.evaluate(() => {
    const body = document.querySelector('[data-testid="f204"]');
    const frame = body && body.closest('.ws-win');
    const btn = frame && frame.querySelector('[data-testid^="ws-close-"]');
    if (!btn) return { missing: true };
    const r = btn.getBoundingClientRect();
    const x = Math.round(r.x + r.width / 2), y = Math.round(r.y + r.height / 2);
    const top = document.elementFromPoint(x, y);
    const id = top && (top.getAttribute('data-testid') || (top.closest('[data-testid]') && top.closest('[data-testid]').getAttribute('data-testid')));
    const wr = frame.getBoundingClientRect();
    return { id, x, y, winW: Math.round(wr.width), winH: Math.round(wr.height), btnW: Math.round(r.width), btnH: Math.round(r.height) };
  });
  check(!!(win.id && win.id.startsWith('ws-close') && win.winW >= w - 2 && win.btnW > 0 && win.y > 0 && win.y < h - 56), `${tag} F204 is full width and its close button is on top`, JSON.stringify(win));
  if (win.id) await pg.click(T(win.id));
  await pg.waitForTimeout(300);
  check(!(await pg.$(T('f204'))), `${tag} F204 close button closes the window`);
  f = await fits(pg);
  check(f.sw <= f.iw + 2, `${tag} no sideways scroll on Home`, `scrollWidth ${f.sw}`);
  check(!errs.length, `${tag} 0 page errors`, errs.slice(0, 3).join(' | ') || `0 (absent-API lines: ${net.length})`);
  await ctx.close();
}

async function wide(browser, w, h) {
  const tag = `${w}x${h}`;
  const { ctx, pg, errs } = await open(browser, w, h, '#tab=gantt');
  const m = await pg.evaluate(() => document.documentElement.dataset.phone || '');
  const boxes = await pg.evaluate(() => {
    const one = (sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
    return { header: one('.gtop .gt-row'), groups: one('.gtop .gt-tabs'), ribbon: one('.gtop .rb-row'), grid: one('[data-testid="gantt-scroll"] [data-gt-table]'), chart: one('[data-testid="gantt-scale"]'), list: !!document.querySelector('[data-testid="phone-gantt"]') };
  });
  check(!m && !boxes.list, `${tag} no phone mark and no phone list`, m || 'desktop');
  const side = boxes.header && boxes.groups && boxes.ribbon && boxes.grid && boxes.chart
    && boxes.header.y === 0 && boxes.header.w === Math.max(w, 1024)
    && Math.abs(boxes.groups.y - boxes.header.h) <= 1
    && Math.abs(boxes.ribbon.y - (boxes.groups.y + boxes.groups.h)) <= 1
    && boxes.grid.y >= boxes.ribbon.y + boxes.ribbon.h
    && boxes.chart.x >= boxes.grid.x + boxes.grid.w - 4
    && Math.abs(boxes.chart.y - boxes.grid.y) <= 2
    && boxes.grid.w > 80 && boxes.chart.w > 80;
  check(side, `${tag} header, grid and chart keep the desktop split`, JSON.stringify(boxes));
  const table = await pg.evaluate(() => {
    const tr = document.querySelector('.home-tb tbody tr, .yr-files__table tbody tr');
    return tr ? getComputedStyle(tr).display : 'none';
  });
  check(table !== 'flex', `${tag} a data table is not a card`, table);
  check(!errs.length, `${tag} 0 page errors`, errs.slice(0, 3).join(' | ') || '0');
  await ctx.close();
}

const browser = await chromium.launch();
try {
  await phone(browser, 390, 844);
  await phone(browser, 344, 882);
  await wide(browser, 600, 900);
  await wide(browser, 1440, 900);
} finally { await browser.close(); }
console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
