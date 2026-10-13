// Exploratory QA walker (not a CI suite, no assertions): clicks every enabled command of the 11 classic menus (Project, Gantt, Action, Filter, Calculation,
// Risk, Reports, Compare, View, Window, Help) in the ribbon's Menus dropdown, on the demo project and on an imported Spider project, and reports page errors,
// console errors, commands that hang (> ITEM_MS) and uncaught download / dialog behaviour. Destructive commands run too, so the project is re-seeded after each.
// Usage: dev server up, UI_URL=http://localhost:33944 node scripts/qa-walk-menus.mjs [demo|spider] [calc,gantt,...]
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { build, act, link } from './spider-synth.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const MODE = process.argv[2] || 'demo';
const ONLY = (process.argv[3] || '').split(',').filter(Boolean);
const ITEM_MS = +(process.env.ITEM_MS || 8000);
const GROUPS = ['project', 'gantt', 'action', 'filter', 'calc', 'risk', 'reports', 'compare', 'view', 'window', 'help'].filter(g => !ONLY.length || ONLY.includes(g));
const T = (id) => '[data-testid="' + id + '"]';

const spiderFile = () => build({
  acts: [act('S', 0, { Name: 'Notice to proceed' }), act('A', 16, { Name: 'Bulk excavation' }), act('B', 8, { Name: 'Site clearing' }), act('C', 8, { Name: 'Piling works' }), act('D', 24, { Name: 'Foundations' })],
  links: [link('S', 'A'), link('S', 'B'), link('A', 'C'), link('B', 'C'), link('C', 'D')],
  over: { resources: [{ Code: 'R1', Name: 'Crew 1', Number: '1', Calen: 'CAL' }], assigns: [{ OperCode: 'A', ResCode: 'R1', Number: '1', Load: '100' }, { OperCode: 'B', ResCode: 'R1', Number: '1', Load: '100' }] },
});

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
let errors = [];
pg.on('pageerror', e => errors.push('pageerror: ' + e.message.slice(0, 240)));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource|ECONNREFUSED|ERR_CONNECTION|favicon/i.test(m.text())) errors.push('console: ' + m.text().slice(0, 240)); });
pg.on('dialog', d => d.dismiss().catch(() => {}));

async function seed() {
  await pg.goto(BASE); await pg.waitForSelector(T('ws-status'), { timeout: 60000 });
  if (MODE === 'spider') {
    const { openTab } = await import('./nav-lib.mjs');
    await openTab(pg, 'Projects');
    await pg.setInputFiles(T('project-import-input'), { name: 'qa.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(spiderFile())) });
    await pg.waitForSelector(T('calc-chip') + ', ' + T('parent-prompt'), { timeout: 30000 });
    if (await pg.isVisible(T('parent-prompt'))) { await pg.click(T('parent-new')); await pg.waitForSelector(T('calc-chip')); }
  } else {
    await pg.evaluate(() => window.__wsApp.initDataset('construction', false));
    await pg.waitForFunction(() => window.__wsApp.project.key === 'construction');
  }
  await pg.click(T('hdr-group-schedule')).catch(() => {}); await pg.click(T('hdr-item-gantt')).catch(() => {});
  await pg.waitForSelector(T('rb-menus-btn'), { timeout: 30000 });
  await pg.waitForTimeout(400);
}
const openMenu = async (g) => { await pg.click(T('rb-menus-btn')); await pg.hover(T('bar-' + g)); await pg.waitForSelector(T('bar-menu-' + g), { timeout: 3000 }); };
const reset = async () => { await pg.keyboard.press('Escape').catch(() => {}); await pg.keyboard.press('Escape').catch(() => {}); };

await seed();
const report = [];
for (const g of GROUPS) {
  let items = [];
  try { await openMenu(g); items = await pg.$$eval(T('bar-menu-' + g) + ' [data-testid^="bar-item-"]', els => els.map(e => ({ id: e.getAttribute('data-testid'), off: e.getAttribute('aria-disabled') === 'true' || e.disabled === true, txt: (e.innerText || '').trim().split('\n')[0].slice(0, 50) }))); await reset(); }
  catch (e) { report.push({ g, id: '(menu)', problems: ['menu would not open: ' + String(e.message).split('\n')[0]] }); continue; }
  for (const it of items) {
    const r = { g, id: it.id.replace('bar-item-', ''), txt: it.txt, ms: 0, problems: [] };
    if (it.off) { r.skipped = 'disabled'; report.push(r); continue; }
    errors = [];
    const t0 = Date.now();
    try {
      const keyBefore = await pg.evaluate(() => window.__wsApp && window.__wsApp.project && window.__wsApp.project.key);
      await openMenu(g);
      const dl = pg.waitForEvent('download', { timeout: 1500 }).then(d => d.suggestedFilename()).catch(() => null);
      await pg.click(T(it.id), { timeout: 3000 });
      const settled = await Promise.race([pg.evaluate(() => new Promise(res => setTimeout(() => res(true), 700))), new Promise(res => setTimeout(() => res(false), ITEM_MS))]);
      if (!settled) r.problems.push('page unresponsive for ' + ITEM_MS + ' ms');
      const file = await dl; if (file) r.download = file;
      r.windows = await pg.$$eval('[data-testid^="ws-win-"]', els => els.length).catch(() => 0);
      const body = await pg.evaluate(() => document.body.innerText).catch(() => '');
      const bad = [...new Set(body.match(/\bundefined\b|\bNaN\b|\[object Object\]|\bInfinity\b/g) || [])]; if (bad.length) r.problems.push('page shows ' + bad.join(', '));
      const raw = [...new Set(body.match(/\b(?:ws|hdr|gt|rb|app|ui|set|help|nav|proj|common|win|rpt|dlg)\.[a-z0-9_]+(?:\.[a-z0-9_]+)+\b/gi) || [])].slice(0, 5); if (raw.length) r.problems.push('raw i18n key: ' + raw.join(', '));
      const keyAfter = await pg.evaluate(() => window.__wsApp && window.__wsApp.project && window.__wsApp.project.key);
      if (keyAfter !== keyBefore || !(await pg.isVisible(T('rb-menus-btn')))) { r.reseeded = true; await seed(); } // e.g. "Projects home" leaves the Gantt tab, which has the Menus button
    } catch (e) { r.problems.push('could not run: ' + String(e.message).split('\n')[0]); try { await reset(); if (!(await pg.isVisible(T('rb-menus-btn')))) await seed(); } catch { await seed(); } }
    await reset();
    r.ms = Date.now() - t0;
    for (const e of [...new Set(errors)]) r.problems.push(e);
    report.push(r);
    console.log((r.problems.length ? '! ' : '  ') + r.g + '/' + r.id + ' (' + r.txt + ') ' + r.ms + ' ms' + (r.download ? ' [download ' + r.download + ']' : '') + (r.problems.length ? '  ' + r.problems.join(' | ') : ''));
  }
}
writeFileSync(process.env.QA_OUT || `qa-menus-${MODE}.json`, JSON.stringify(report, null, 1));
console.log(`\n${report.filter(r => r.problems.length).length} of ${report.length} commands with findings (${MODE})`);
await browser.close();
