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

// ---------------------------------------------------------------- F-04 F73 NPV field types behind "Apply all field types"
console.log('F-04 F73 field types');
if (want('F-04')) {
  const pg = await page(); await open(pg, 'F73');
  await app(pg, async () => { // the project source, one material (100 x 10) on the first activity
    const M = await import('/src/workspace/logic/materials.js'); const a = window.__wsApp; let mm = M.emptyMaterials();
    mm = M.addMaterial(mm, { code: 'CEM', name: 'Cement', price: 10 }).model; mm = M.addEntry(mm, { mat: 'M1', kind: 'activity', obj: a.project.activities[0].id, mode: 'fixed', qty: 100 }).model;
    window.__wsApi.setExt('F59', mm, 'test'); window.__wsApi.setExt('F73', { src: 'project' }, 'test');
  });
  await pg.waitForTimeout(500);
  const num = async (id) => parseFloat((await text(pg, tid(id))).replace(/[^\d.-]/g, ''));
  const allNpv = await num('f73-val-npv');
  await pg.click(tid('f73-nf-open')); await pg.waitForSelector(tid('f73-nf'));
  ok(await pg.isVisible(tid('f73-nf-all')) && !(await pg.isChecked(tid('f73-nf-all'))) && /Recommended/.test(await text(pg, tid('f73-nf-all-box'))), 'the toggle is shown, default off, helper text names the recommended value');
  ok(await pg.isDisabled(tid('f73-nf-type-MAT')) && /Not applied/.test(await text(pg, tid('f73-nf-types'))), 'off: the other types are greyed and Not applied, as before');
  ok(!(await pg.isVisible(tid('f73-nf-pick-MAT-CEM'))), 'off: no material field in the list');
  await pg.focus(tid('f73-nf-all')); await pg.keyboard.press('Space'); await pg.waitForTimeout(200);
  ok(await pg.isChecked(tid('f73-nf-all')) && !(await pg.isDisabled(tid('f73-nf-type-MAT'))) && !/Not applied/.test(await text(pg, tid('f73-nf-types'))), 'the keyboard turns it on: every type is selectable and Applied');
  await pg.check(tid('f73-nf-type-COSTCENT')); await pg.waitForTimeout(150);
  ok(await pg.isVisible(tid('f73-nf-notype')) && /COSTCENT/.test(await text(pg, tid('f73-nf-notype'))), 'a type with no field in the project says so instead of an empty table');
  await pg.check(tid('f73-nf-type-MAT')); await pg.waitForSelector(tid('f73-nf-pick-MAT-CEM'));
  await pg.check(tid('f73-nf-pick-MAT-CEM')); await pg.waitForTimeout(200);
  ok((await text(pg, tid('f73-nf-cmds'))) === 'PROJSETNPV (CEM, MAT);', 'ticking CEM under MAT writes PROJSETNPV (CEM, MAT);');
  ok(Math.abs((await num('f73-nf-pv-chosen')) - -1000) <= 1, 'preview: the cement field is 100 x 10 = -1000 (' + await text(pg, tid('f73-nf-pv-chosen')) + ')');
  await pg.click(tid('f73-nf-apply')); await pg.waitForTimeout(400);
  const saved = await app(pg, () => window.__wsApp.project.ext.F73.settings);
  ok(saved.applyTypes === true && JSON.stringify(saved.npv) === '[{"code":"CEM","type":"MAT"}]', 'Apply saves the switch and the list on the project: ' + JSON.stringify({ a: saved.applyTypes, n: saved.npv }));
  ok(Math.abs((await num('f73-val-npv')) - -1000) <= 1, 'the window NPV is the cement field alone');
  await pg.click(tid('f73-nf-open')); await pg.uncheck(tid('f73-nf-all')); await pg.click(tid('f73-nf-apply')); await pg.waitForTimeout(400);
  const off = await app(pg, () => window.__wsApp.project.ext.F73.settings);
  ok(off.applyTypes !== true && Math.abs((await num('f73-val-npv')) - allNpv) <= 1, 'switch off and Apply: the window is back to the all-components NPV');
  await pg.close();
}

// ---------------------------------------------------------------- T-03 F09 per-activity investment columns
console.log('T-03 F09 per-activity columns');
if (want('T-03')) {
  const pg = await page(); await open(pg, 'F09').catch(async () => { await pg.waitForSelector('[data-ws-harness="F09"] .c01', { timeout: 60000 }); });
  await app(pg, () => { for (const k of Object.keys(localStorage)) if (k.startsWith('airl.ws.F09')) localStorage.removeItem(k); });
  await pg.goto(BASE + '/ws-harness.html?f=F09'); await pg.waitForSelector('[data-ws-harness="F09"] .c01', { timeout: 60000 });
  const [A, B] = await app(pg, () => window.__wsApp.project.activities.slice(0, 2).map(a => a.id));
  await app(pg, (b) => window.__wsApi.setExt('F73', { src: 'project', settings: { period: 'month', useDiscount: false }, generated: [{ id: b, label: 'Final payment', amount: 5000000, due: '2030-01-15', kind: 'final', source: 'manual' }] }, 'test'), B);
  await pg.waitForTimeout(500);
  await pg.click(tid('f09-chooser-open')); await pg.waitForSelector(tid('f09-chooser'));
  ok(await pg.isVisible(tid('f09-invest')) && !(await pg.isChecked(tid('f09-invest'))) && /Recommended/.test(await text(pg, tid('f09-chooser'))), 'the toggle is shown, default off, helper text names the recommended value');
  await pg.click(tid('f09-group-btn-investment'));
  ok(!(await pg.$(tid('f09-pick-actNpv'))), 'off: the Investment group has no per-activity columns');
  await pg.focus(tid('f09-invest')); await pg.keyboard.press('Space'); await pg.waitForTimeout(300);
  ok(await pg.isChecked(tid('f09-invest')) && await pg.isVisible(tid('f09-pick-actNpv')) && await pg.isVisible(tid('f09-pick-actIrr')) && await pg.isVisible(tid('f09-pick-actMirr')), 'the keyboard turns it on: NPV, IRR, MIRR of the activity can be picked');
  for (const k of ['actNpv', 'actIrr', 'actMirr']) await pg.check(tid('f09-pick-' + k));
  await pg.click(tid('f09-chooser-close')); await pg.waitForTimeout(400);
  const cell = (id, col) => tid('f09-cell-' + id + '-' + col);
  const va = await text(pg, cell(A, 'actNpv')), vb = await text(pg, cell(B, 'actNpv'));
  ok(/\d/.test(vb) && va === '', 'the activity with a payment shows its NPV (' + vb + '), one with no amounts is blank');
  ok((await text(pg, cell(B, 'actIrr'))) !== '' && (await text(pg, cell(A, 'actIrr'))) === '', 'IRR exists only where the flows change sign (the activity with the payment)');
  ok(await app(pg, () => Object.keys(localStorage).some(k => /F09/.test(k) && /"invest":true/.test(localStorage.getItem(k)))), 'the toggle is saved with the table preferences');
  await pg.close();
}

console.log(errors.length ? 'page errors:\n  ' + errors.join('\n  ') : 'no page errors');
await browser.close();
if (errors.length) fails++;
console.log(fails ? `\n${fails} FAILED` : '\nall fin-fin UI checks passed');
process.exit(fails ? 1 : 0);
