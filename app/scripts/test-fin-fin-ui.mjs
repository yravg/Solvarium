// UI smoke of the fin-fin finance toggles (F-01, F-03, F-04, T-03) in the workspace dev harness (dev server, UI_URL). Synthetic data only.
// Usage: node node_modules/vite/bin/vite.js --port 33123 --strictPort & UI_URL=http://localhost:33123 node scripts/test-fin-fin-ui.mjs   (ONLY=F-01 limits it)
import { chromium } from 'playwright';

const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const want = (id) => !ONLY || ONLY.includes(id);
const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch(process.env.PW_EXE ? { executablePath: process.env.PW_EXE } : {});
const errors = [];
async function page() {
  const ctx = await browser.newContext({ viewport: { width: 1560, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
  return pg;
}
const open = async (pg, fid, props) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
  await pg.waitForSelector('[data-ws-harness] .c6', { timeout: 30000 });
  await pg.waitForTimeout(400);
};
const text = async (pg, sel) => (await pg.locator(sel).first().evaluate(e => (e.innerText != null ? e.innerText : e.textContent))).replace(/\s+/g, ' ').trim();
const tid = (id) => '[data-testid="' + id + '"]';
const app = (pg, fn, arg) => pg.evaluate(fn, arg);

// ---------------------------------------------------------------- F-01 multipliers in the Spider cost table, CSV on error
console.log('F-01 export options on the Currencies tab');
if (want('F-01')) {
  const pg = await page(); await open(pg, 'F64');
  await pg.click(tid('f64-tab-currencies')); await pg.waitForTimeout(300);
  await app(pg, async () => { // one foreign cost component (EUR, unit cost -1) and a currency with no rate
    const C = await import('/src/workspace/logic/costModel.js'); const a = window.__wsApp; let m = C.normalizeModel((a.project.ext || {}).F32, a.project);
    m = C.addComponent(m, { name: 'Euro funding', code: 'eurf', unitCost: -1, currency: 'EUR' }).model;
    window.__wsApi.setExt('F32', m, 'test');
  });
  await pg.fill(tid('f64-cur-new-code'), 'EUR'); await pg.click(tid('f64-cur-add')); await pg.waitForTimeout(250);
  ok(await pg.isVisible(tid('f64-xo')), 'the export options group is shown');
  ok(!(await pg.isChecked(tid('f64-xo-apply'))) && await pg.getAttribute(tid('f64-xo-err-block'), 'aria-pressed') === 'true', 'defaults: multipliers off, error mode Block export');
  ok(await pg.isDisabled(tid('f64-mult-csv')), 'default: the CSV is blocked while EUR has no rate');
  await pg.click(tid('f64-xo-err-list')); await pg.waitForTimeout(250);
  ok(!(await pg.isDisabled(tid('f64-mult-csv'))) && await pg.isVisible(tid('f64-mult-listed')), 'Write and list the errors: the CSV is enabled and the error is listed: ' + await text(pg, tid('f64-mult-listed')).catch(() => 'n/a'));
  const dl = pg.waitForEvent('download', { timeout: 5000 }).catch(() => null);
  await pg.click(tid('f64-mult-csv')); ok(!!(await dl), 'the CSV download starts');
  await pg.check(tid('f64-xo-apply')); await pg.waitForTimeout(250);
  const saved = await app(pg, () => window.__wsApp.project.ext.F64.exportOpts);
  ok(saved && saved.apply === true && saved.onError === 'list', 'the options are saved on the project: ' + JSON.stringify(saved));
  await pg.focus(tid('f64-xo-apply')); await pg.keyboard.press('Space'); await pg.waitForTimeout(200);
  ok(!(await pg.isChecked(tid('f64-xo-apply'))), 'the checkbox toggles with the keyboard');
  await pg.close();
}

// ---------------------------------------------------------------- F-03 F78 levelled plan and member currencies
console.log('F-03 F78 options');
if (want('F-03')) {
  const pg = await page(); await open(pg, 'F78');
  await app(pg, async () => { const D = await import('/src/workspace/logic/portfolioDemo.js'); const p = D.demoProgramme(); window.__wsApi.setExt('F75', { prog: { ...p, sharedLevelling: true, sharedMaterials: true } }, 'Load demo'); });
  await pg.waitForSelector(tid('f78-table'), { timeout: 10000 });
  ok(await pg.isVisible(tid('f78-opts')) && !(await pg.isChecked(tid('f78-opt-level'))) && !(await pg.isChecked(tid('f78-opt-convert'))), 'both options are shown and default off');
  ok(await pg.isVisible(tid('f78-not-levelled')), 'default: chip Not levelled');
  const before = await text(pg, tid('f78-table'));
  await pg.check(tid('f78-opt-level')); await pg.waitForSelector(tid('f78-levelled'), { timeout: 10000 });
  ok(/shared levelling/.test(await pg.getAttribute(tid('f78-levelled'), 'title')) && /shared materials/.test(await pg.getAttribute(tid('f78-levelled'), 'title')), 'chip Levelled plan names the plan inputs: ' + await pg.getAttribute(tid('f78-levelled'), 'title'));
  ok(before === await text(pg, tid('f78-table')), 'the matrix amounts do not change, only the periods');
  await pg.check(tid('f78-opt-convert')); await pg.waitForTimeout(250);
  ok(/Currencies window/.test(await text(pg, '.c6-body')), 'convert on: the note names the Currencies window');
  const saved = await app(pg, () => window.__wsApp.project.ext.F78);
  ok(saved && saved.levelled === true && saved.convert === true, 'the options are saved on the project: ' + JSON.stringify(saved));
  await pg.focus(tid('f78-opt-level')); await pg.keyboard.press('Space'); await pg.waitForTimeout(250);
  ok(!(await pg.isChecked(tid('f78-opt-level'))) && await pg.isVisible(tid('f78-not-levelled')), 'the checkbox toggles with the keyboard and the chip goes back');
  await pg.close();
}

console.log(errors.length ? 'page errors:\n  ' + errors.join('\n  ') : 'no page errors');
await browser.close();
if (errors.length) fails++;
console.log(fails ? `\n${fails} FAILED` : '\nall fin-fin UI checks passed');
process.exit(fails ? 1 : 0);
