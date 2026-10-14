// UI smoke of the L-11 / T-08 switches (F01 Resources page + F18 Scheduling options harnesses, construction demo = built-in synthetic data):
// Variable load select (off / Spider rule / extend duration / minimum, default off, aria-labelled, saved in ext.F18.varLoad, shared by both windows),
// the engine-off chips that disappear when the switch is on, the Productivity switch (ext.F01.useProduction), the EN and ID labels.
// Usage: UI_URL=http://localhost:33121 node scripts/test-varload-ui.mjs   (dev server first)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 920 } });
await ctx.addInitScript(() => localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })));
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource|ECONNREFUSED|ERR_CONNECTION|ERR_NAME_NOT_RESOLVED/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const app = (fn, arg) => pg.evaluate(fn, arg);
const q = (id) => '[data-testid="' + id + '"]';
const boot = async (f, root) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + f);
  await pg.waitForSelector('[data-ws-harness="' + f + '"] ' + root, { timeout: 90000 });
  await app(() => window.__wsApp.initDataset('construction', false));
  await pg.waitForFunction(() => window.__wsApp.project.key === 'construction'); await pg.waitForTimeout(400);
};

console.log('F01 Resources page');
await boot('F01', '.c01');
const A = await app(() => window.__wsApp.project.activities.find(a => a.dur > 0 && Object.values(a.req || {}).filter(u => u > 0).length >= 2).id);
await pg.selectOption(q('f01-pick'), A); await pg.waitForTimeout(300);
await pg.click(q('f01-page-resources')); await pg.waitForTimeout(200);
ok(await pg.inputValue(q('f01-var-mode')) === 'off', 'Variable load defaults to off');
ok(await pg.getAttribute(q('f01-var-mode'), 'aria-label') === 'Variable load', 'the select has an aria-label');
ok((await pg.$$eval(q('f01-var-mode') + ' option', o => o.map(x => x.value))).join() === 'off,spider,extend,minimum', 'four modes');
ok(/recommended/.test(await pg.innerText(q('f01-var-mode') + ' option[value="spider"]')), 'the recommended value is named in the list');
ok(await pg.isVisible(q('f01-var-off')), 'engine-off chip shows while off');
await pg.selectOption(q('f01-var-mode'), 'spider'); await pg.waitForTimeout(200);
ok(await app(() => { const e = document.querySelector('[data-testid="f01-var-mode"]'), c = document.createElement('canvas').getContext('2d'); c.font = getComputedStyle(e).font; return c.measureText(e.options[e.selectedIndex].text).width + 30 <= e.getBoundingClientRect().width; }), 'the selected option (Spider rule · recommended) is not clipped');
await pg.selectOption(q('f01-var-mode'), 'extend'); await pg.waitForTimeout(300);
ok(await app(() => window.__wsApp.project.ext.F18.varLoad) === 'extend', 'extend is saved in ext.F18.varLoad');
ok(!(await pg.$(q('f01-var-off'))), 'the Variable engine-off chip is gone when the switch is on');
await pg.selectOption(q('f01-var-mode'), 'off'); await pg.waitForTimeout(300);
ok(await pg.isVisible(q('f01-var-off')), 'back to off: the chip returns');

ok(!(await pg.isChecked(q('f01-use-production'))) && await pg.isVisible(q('f01-prod-off')), 'Productivity switch is off by default, with its chip');
ok(!!(await pg.getAttribute(q('f01-use-production'), 'aria-label')), 'the switch has an aria-label');
await pg.click(q('f01-use-production'), { noWaitAfter: true }); await pg.waitForTimeout(600); // the commit re-solves the CPM, the box follows the project
ok(await app(() => window.__wsApp.project.ext.F01.useProduction) === true, 'switch on is saved in ext.F01.useProduction');
ok(!(await pg.$(q('f01-prod-off'))), 'the Production chip is gone when on');
await pg.click(q('f01-use-production'), { noWaitAfter: true }); await pg.waitForTimeout(600);
ok(await app(() => window.__wsApp.project.ext.F01.useProduction) === false && await pg.isVisible(q('f01-prod-off')), 'off again');

console.log('F18 Scheduling options');
await boot('F18', '.c4');
await pg.click(q('f18') + ' ' + q('tab-sched')); await pg.waitForSelector(q('f18-var-load-sel'));
ok(await pg.inputValue(q('f18-var-load-sel')) === 'off', 'F18 select defaults to off');
ok(await pg.getAttribute(q('f18-var-load-sel'), 'aria-label') === 'Variable load', 'F18 select has an aria-label');
ok(/Default off/.test(await pg.innerText(q('f18-var-load'))) && /recommended/.test(await pg.innerText(q('f18-var-load'))), 'helper text names the default and the recommended value');
await pg.selectOption(q('f18-var-load-sel'), 'minimum'); await pg.waitForTimeout(300);
ok(await app(() => window.__wsApp.project.ext.F18.varLoad) === 'minimum', 'a change is saved at once');
await app(() => window.__wsApp.wsSetExt('F18', { ...window.__wsApp.project.ext.F18, varLoad: 'spider' }, 'x')); await pg.waitForTimeout(300);

console.log('language');
await app(async () => { const m = await import('/src/i18n/index.js'); m.setLocale('id'); });
await pg.waitForTimeout(500);
ok(await pg.getAttribute(q('f18-var-load-sel'), 'aria-label') === 'Beban variabel', 'Indonesian label on the F18 select');
ok(/Aturan Spider/.test(await pg.innerText(q('f18-var-load-sel'))), 'Indonesian option names');
await app(async () => { const m = await import('/src/i18n/index.js'); m.setLocale('en'); });

ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? fails + ' check(s) failed' : 'test-varload-ui: all checks passed');
process.exit(fails ? 1 : 0);
