// Browser proof for the phone shell slice 1 (workspace/phone/, port of Clausarium F313; owner D1-D5 04-Dec-2026). Pure rules: test-phone-shell.mjs.
// Contract: reads UI_URL (default http://localhost:33033/); one clean profile per viewport; prints PASS / FAIL per check, exit 1 on any FAIL.
// Server convention (as test-nav-ia-ui): SOLV_API_URL=http://127.0.0.1:9 npx vite --port <free port> ; UI_URL=http://localhost:<port>/ node scripts/test-phone-shell-ui.mjs
// "Failed to load resource" console lines are the absent API of that convention and are counted apart, not as errors. SHOTS=<dir> saves screenshots.
import { seedReturningPlanner } from './lib/returning-planner.ts';
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033/';
const SHOTS = process.env.SHOTS || '';
const PANELS_KEY = 'airl.ws.panels.v1:local';
const T = (id) => `[data-testid="${id}"]`;
let pass = 0, fail = 0;
const check = (c, name, seen) => { console.log(`${c ? 'PASS' : 'FAIL'} ${name}${seen !== undefined ? ' - ' + seen : ''}`); if (c) pass++; else fail++; };

const box = (pg, sel) => pg.evaluate((s) => {
  const e = document.querySelector(s); if (!e) return null;
  const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
  return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom), shown: cs.display !== 'none' && r.width > 0 && r.height > 0 };
}, sel);
const shown = async (pg, sel) => !!(await box(pg, sel))?.shown;
const marks = (pg) => pg.evaluate(() => ({ ...document.documentElement.dataset }));
const fits = (pg) => pg.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
const panels = (pg) => pg.evaluate((k) => localStorage.getItem(k), PANELS_KEY);
const settle = async (pg, ms = 400) => { await pg.waitForTimeout(ms); await pg.waitForFunction(() => !document.querySelector('[data-testid="tab-loading"]'), null, { timeout: 15000 }).catch(() => {}); };

async function open(browser, w, h, hash) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 1024, hasTouch: w < 1024 });
  const pg = await ctx.newPage();
  const errs = [], net = [];
  pg.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  pg.on('console', (m) => { if (m.type() !== 'error') return; if (/^Failed to load resource/.test(m.text())) net.push(m.text()); else errs.push('console: ' + m.text().slice(0, 200)); });
  await seedReturningPlanner(pg);
  await pg.goto(BASE + hash, { waitUntil: 'load' });
  await pg.waitForSelector(T('ws-host'), { timeout: 30000 });
  await settle(pg, 1500);
  return { ctx, pg, errs, net };
}

async function phone(browser, w, h) {
  const tag = `${w}x${h}`;
  const { ctx, pg, errs, net } = await open(browser, w, h, '#tab=home');
  const m = await marks(pg);
  check(m.phone === '1' && m.phoneMenu === '0' && m.phoneSheet === '0', `${tag} html marked phone, drawer and sheet closed`, JSON.stringify(m));
  const tabs = await pg.$$eval('[data-testid^="phone-tab-"]', (bs) => bs.map((b) => { const r = b.getBoundingClientRect(); return { id: b.dataset.testid.slice(10), w: Math.round(r.width), h: Math.round(r.height), b: Math.round(r.bottom) }; }));
  check(tabs.map((t) => t.id).join() === 'home,projects,gantt,dash,agent', `${tag} five bottom tabs`, tabs.map((t) => t.id).join());
  check(tabs.every((t) => t.w >= 44 && t.h >= 44 && Math.abs(t.b - h) <= 1), `${tag} tabs >= 44x44 on the bottom edge`, tabs.map((t) => `${t.w}x${t.h}@${t.b}`).join(' '));
  check(await pg.getAttribute(T('phone-tab-home'), 'aria-current') === 'page', `${tag} Home tab lit on Home`);
  let f = await fits(pg);
  check(f.iw === w && f.sw <= f.iw + 2, `${tag} no sideways scroll on Home`, `scrollWidth ${f.sw}, innerWidth ${f.iw}`);
  const hidden = [];
  for (const s of ['.ws-rail', '.ws-insp', T('ws-status'), '.hdr-mode-box', '.gtop .gt-tabs']) if (await shown(pg, s)) hidden.push(s);
  check(!hidden.length, `${tag} rail, right pane, status bar, P6/Spider mode and groups hidden when closed`, hidden.join(' ') || 'none shown');
  check(!(await shown(pg, '#home-side')), `${tag} Home side menu starts hidden`);
  check(await pg.evaluate(() => !Object.keys(localStorage).some((k) => k.startsWith('solvarium.home.side.v1:'))), `${tag} the phone hide does not save a side menu choice`);

  await pg.click(T('phone-tab-gantt'));
  await settle(pg, 1200);
  await pg.waitForSelector(T('phone-gantt'), { timeout: 15000 }).catch(() => {});
  const rows = await pg.$$eval('[data-testid^="phone-gantt-card-"]', (ds) => ds.filter((d) => { const r = d.getBoundingClientRect(); return r.height >= 20 && r.bottom > 0 && r.top < innerHeight; }).length).catch(() => 0);
  const gs = await box(pg, T('phone-gantt'));
  const split = await shown(pg, T('gantt-scroll'));
  check(rows >= 5 && gs && gs.x >= 0 && gs.r <= w && !split, `${tag} Gantt tab shows the read-only list inside the screen`, `${rows} cards, list x${gs && gs.x} r${gs && gs.r}, split shown ${split}`);
  check(await pg.evaluate(() => /[#&]tab=gantt/.test(location.hash)) && await pg.getAttribute(T('phone-tab-gantt'), 'aria-current') === 'page', `${tag} URL #tab=gantt and Gantt tab lit`);
  f = await fits(pg);
  check(f.sw <= f.iw + 2, `${tag} no sideways scroll on Gantt`, `scrollWidth ${f.sw}, innerWidth ${f.iw}`);
  if (SHOTS) await pg.screenshot({ path: `${SHOTS}/phone-${tag}-gantt.png` });

  const layout0 = await panels(pg);
  await pg.click(T('phone-menu'));
  await pg.waitForTimeout(250);
  let mk = await marks(pg);
  const st = await box(pg, T('ws-status')), rail = await box(pg, '.ws-rail'), tb = await box(pg, T('phone-tabs'));
  check(mk.phoneMenu === '1' && mk.phoneSheet === '0' && await pg.getAttribute(T('phone-menu'), 'aria-expanded') === 'true', `${tag} Menu opens the drawer only`, JSON.stringify(mk));
  check(!!(rail && rail.shown && rail.x >= 0 && rail.b <= h), `${tag} rail inside the screen in the menu`, rail && `x${rail.x} y${rail.y} b${rail.b}`);
  check(!!(st && st.shown && Math.abs(st.b - tb.y) <= 1 && st.w === w), `${tag} status bar full width on the tab bar`, st && `y${st.y} b${st.b}, tab bar y${tb.y}`);
  check(await shown(pg, '.gtop .gt-tabs'), `${tag} header groups reachable in the menu`);
  check(!(await shown(pg, '.ws-insp')), `${tag} right pane closed while the menu is open`);
  f = await fits(pg);
  check(f.sw <= f.iw + 2, `${tag} no sideways scroll with the menu open`, `scrollWidth ${f.sw}`);
  if (SHOTS) await pg.screenshot({ path: `${SHOTS}/phone-${tag}-menu.png` });

  await pg.click(T('phone-sheet'));
  await pg.waitForTimeout(250);
  mk = await marks(pg);
  const ins = await box(pg, '.ws-insp');
  check(mk.phoneMenu === '0' && mk.phoneSheet === '1', `${tag} Panel closes the drawer and opens the sheet (never both)`, JSON.stringify(mk));
  check(!!(ins && ins.shown && ins.x === 0 && ins.w === w && Math.abs(ins.b - tb.y) <= 1), `${tag} right pane as a full-width sheet on the tab bar`, ins && `x${ins.x} w${ins.w} b${ins.b}`);
  check(!(await shown(pg, '.ws-rail')) && !(await shown(pg, T('ws-status'))), `${tag} drawer parts hidden while the sheet is open`);
  if (SHOTS) await pg.screenshot({ path: `${SHOTS}/phone-${tag}-sheet.png` });

  await pg.keyboard.press('Escape');
  await pg.waitForTimeout(150);
  mk = await marks(pg);
  check(mk.phoneMenu === '0' && mk.phoneSheet === '0', `${tag} Escape closes the sheet`, JSON.stringify(mk));
  check(await pg.evaluate(() => document.activeElement && document.activeElement.dataset.testid) === 'phone-sheet', `${tag} focus back on the Panel button`);
  await pg.click(T('phone-menu'));
  await pg.waitForTimeout(150);
  await pg.click(T('phone-scrim'), { position: { x: Math.round(w / 2), y: Math.round(h / 2) } });
  await pg.waitForTimeout(150);
  mk = await marks(pg);
  check(mk.phoneMenu === '0' && mk.phoneSheet === '0', `${tag} scrim tap closes the menu`, JSON.stringify(mk));
  check(await panels(pg) === layout0, `${tag} D5: saved desktop panel layout unchanged after drawer and sheet use`, layout0 ? `${layout0.length} chars` : 'no saved layout');

  await pg.click(T('phone-menu'));
  await pg.waitForTimeout(150);
  await pg.click(T('phone-tab-dash'));
  await settle(pg, 800);
  mk = await marks(pg);
  check(mk.phoneMenu === '0' && await pg.evaluate(() => /[#&]tab=dash/.test(location.hash)), `${tag} a tab tap navigates and closes the menu`, `${JSON.stringify(mk)} ${await pg.evaluate(() => location.hash)}`);
  f = await fits(pg);
  check(f.sw <= f.iw + 2, `${tag} no sideways scroll on Dashboard`, `scrollWidth ${f.sw}`);
  if (w === 390) await keys(pg, tag);
  check(!errs.length, `${tag} 0 page errors and 0 console errors`, errs.slice(0, 3).join(' | ') || `0 (absent-API resource lines apart: ${net.length})`);
  await ctx.close();
}

async function outline(pg) {
  return pg.evaluate(() => {
    const el = document.activeElement;
    const cs = el ? getComputedStyle(el) : null;
    return { id: el && el.dataset.testid || '', style: cs && cs.outlineStyle, width: cs ? parseFloat(cs.outlineWidth) : 0 };
  });
}
async function keys(pg, tag) {
  await pg.locator(T('phone-menu')).focus();
  await pg.keyboard.press('Tab');
  await pg.keyboard.press('Shift+Tab');
  let o = await outline(pg);
  check(o.id === 'phone-menu' && o.style === 'solid' && o.width >= 2, `${tag} Menu button focus visible`, JSON.stringify(o));
  await pg.keyboard.press('Enter');
  await pg.waitForTimeout(200);
  const inside = await pg.evaluate(() => {
    const el = document.activeElement;
    return !!(el && el.closest('.ws-nav, .ws-rail, .gtop, .ws-status, .ph-tabs, .ph-menu'));
  });
  check(inside, `${tag} keyboard focus moves into the menu drawer`);
  await pg.keyboard.press('Tab');
  o = await outline(pg);
  check(o.style === 'solid' && o.width >= 2, `${tag} Menu drawer focus visible`, JSON.stringify(o));
  const after = await pg.evaluate(() => {
    const el = document.activeElement;
    return !!(el && el.closest('.ws-nav, .ws-rail, .gtop, .ws-status, .ph-tabs, .ph-menu'));
  });
  check(after, `${tag} Tab stays inside the menu drawer`);
  await pg.keyboard.press('Escape');
  await pg.waitForTimeout(150);
  let mk = await marks(pg);
  const back = await pg.evaluate(() => document.activeElement && document.activeElement.dataset.testid);
  check(mk.phoneMenu === '0' && back === 'phone-menu', `${tag} Escape closes the menu and focus returns to Menu`, back);

  await pg.locator(T('phone-sheet')).focus();
  await pg.keyboard.press('Tab');
  await pg.keyboard.press('Shift+Tab');
  o = await outline(pg);
  check(o.id === 'phone-sheet' && o.style === 'solid' && o.width >= 2, `${tag} Panel button focus visible`, JSON.stringify(o));
  await pg.keyboard.press('Enter');
  await pg.waitForTimeout(250);
  await pg.keyboard.press('Tab');
  o = await outline(pg);
  check(o.style === 'solid' && o.width >= 2, `${tag} sheet focus visible`, JSON.stringify(o));
  await pg.keyboard.press('Escape');
  await pg.waitForTimeout(150);
  mk = await marks(pg);
  const backS = await pg.evaluate(() => document.activeElement && document.activeElement.dataset.testid);
  check(mk.phoneSheet === '0' && backS === 'phone-sheet', `${tag} Escape closes the sheet and focus returns to Panel`, backS);

  await pg.locator(T('phone-tab-home')).focus();
  await pg.keyboard.press('Tab');
  await pg.keyboard.press('Shift+Tab');
  o = await outline(pg);
  check(o.id === 'phone-tab-home' && o.style === 'solid' && o.width >= 2, `${tag} tab bar focus visible`, JSON.stringify(o));
  await pg.keyboard.press('ArrowRight');
  await pg.locator(T('phone-tab-projects')).focus();
  await pg.keyboard.press('Enter');
  await settle(pg, 400);
  check(await pg.evaluate(() => /[#&]tab=projects/.test(location.hash)), `${tag} Enter on the Projects tab navigates`);
}

async function wide(browser, w, h) {
  const tag = `${w}x${h}`;
  const { ctx, pg, errs } = await open(browser, w, h, '#tab=gantt');
  const m = await marks(pg);
  check(!m.phone && !(await pg.$('.ph-tabs')) && !(await pg.$('.ph-btn')), `${tag} no phone mark, no tab bar, no phone buttons`, JSON.stringify(m));
  const mw = await pg.evaluate(() => getComputedStyle(document.querySelector('.app-root')).minWidth);
  check(mw === '1024px', `${tag} root keeps its 1024 px floor`, mw);
  const row = await box(pg, '.gtop .gt-row'), tabs = await box(pg, '.gtop .gt-tabs'), rb = await box(pg, '.gtop .rb-row'), logo = await box(pg, T('brand-logo')), extras = await box(pg, '.gtop .hdr-right-extras');
  const pad = await pg.evaluate(() => getComputedStyle(document.querySelector('.gtop .gt-row')).paddingLeft);
  check(row && row.y === 0 && row.w === Math.max(w, 1024) && logo?.shown && logo.x === 8 && pad === '8px'
    && extras?.shown && logo.b <= extras.y && extras.x === logo.x && extras.r === row.r - 8
    && row.b - extras.b === 4, `${tag} desktop title row wraps its controls under the logo without phone insets`, JSON.stringify({ row, logo, extras, pad }));
  check(!!(tabs?.shown && tabs.y === row?.b && rb?.shown && rb.y === tabs.b), `${tag} groups and ribbon follow the actual desktop title row without overlap`, JSON.stringify({ tabs, rb }));
  const parts = [];
  for (const s of ['.ws-rail', T('ws-status'), '.hdr-mode-box']) if (!(await shown(pg, s))) parts.push(s);
  check(!parts.length, `${tag} rail, status bar and mode switch shown`, parts.join(' ') || 'all shown');
  if (SHOTS) await pg.screenshot({ path: `${SHOTS}/wide-${tag}-gantt.png` });
  check(!errs.length, `${tag} 0 page errors and 0 console errors`, errs.slice(0, 3).join(' | ') || '0');
  await ctx.close();
}

const browser = await chromium.launch();
try {
  await phone(browser, 390, 844);
  await phone(browser, 344, 740);
  await wide(browser, 600, 900);
  await wide(browser, 1440, 900);
} finally { await browser.close(); }
console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
