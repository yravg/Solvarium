// UI smoke of the finance and cash boards F-01..F-04 in the workspace dev harness (dev server, UI_URL). Synthetic data only (the engine's own Riverside demo).
// Usage: node node_modules/vite/bin/vite.js --port 34171 --strictPort & UI_URL=http://localhost:34171 node scripts/test-ws-finui-ui.mjs   (ONLY=F-01,F-02 limits it)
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
const addComp = (pg, comps, label) => app(pg, async ([cs, lab]) => {
  const C = await import('/src/workspace/logic/costModel.js'); const a = window.__wsApp; let m = C.normalizeModel(a.project.ext.F32, a.project);
  for (const c of cs) m = C.addComponent(m, c).model;
  window.__wsApi.setExt('F32', m, lab);
}, [comps, label]);

// ---------------------------------------------------------------- F-01 dated rate table and multiplier export (F64 Currencies tab)
console.log('F-01 dated currencies and multiplier export');
if (want('F-01')) {
  const pg = await page(); await open(pg, 'F64');
  await pg.click(tid('f64-tab-currencies')); await pg.waitForTimeout(300);
  ok(await pg.isVisible(tid('f64-dated-empty')), 'no foreign currency: the empty state asks for one');
  ok(await pg.isDisabled(tid('f64-base')), 'Base is disabled until a currency exists');
  for (const code of ['EUR', 'CHF']) { await pg.fill(tid('f64-cur-new-code'), code); await pg.click(tid('f64-cur-add')); await pg.waitForTimeout(250); }
  ok(await pg.isVisible(tid('f64-norate-CHF')) && /CHF: 0 rates/i.test(await text(pg, tid('f64-norate-CHF'))), 'CHF shows the "0 rates" chip: ' + await text(pg, tid('f64-dated')).catch(() => 'n/a'));
  await pg.fill(tid('f64-nd'), '2024-07-01'); await pg.fill(tid('f64-nv-EUR'), '-0.86'); await pg.click(tid('f64-addrow')); await pg.waitForTimeout(200);
  ok(/above 0/.test(await text(pg, tid('f64-msg'))), 'a rate of -0.86 is refused: ' + await text(pg, tid('f64-msg')));
  await pg.fill(tid('f64-nv-EUR'), '0.86'); await pg.click(tid('f64-addrow')); await pg.waitForTimeout(300);
  ok(await pg.inputValue(tid('f64-cell-EUR-2024-07-01')) === '0.86', 'row 1 Jul 2024 holds EUR 0.86');
  await pg.fill(tid('f64-nd'), '2024-07-01'); await pg.fill(tid('f64-nv-EUR'), '0.9'); await pg.click(tid('f64-addrow')); await pg.waitForTimeout(200);
  ok(/already has a row/.test(await text(pg, tid('f64-msg'))), 'a second row on the same date is refused');
  await pg.fill(tid('f64-nd'), '2024-09-01'); await pg.fill(tid('f64-nv-EUR'), '0.88'); await pg.click(tid('f64-addrow')); await pg.waitForTimeout(300);
  ok(await app(pg, () => window.__wsApp.project.ext.F64.currencies[0].rates.length) === 2, 'the saved model has two EUR rates');
  ok((await pg.getAttribute(tid('f64-cell-CHF-2024-09-01'), 'placeholder')) === 'no rate', 'CHF cells say "no rate"');
  await pg.fill(tid('f64-cell-CHF-2024-09-01'), '0.93'); await pg.press(tid('f64-cell-CHF-2024-09-01'), 'Enter'); await pg.waitForTimeout(300);
  ok(await app(pg, () => window.__wsApp.project.ext.F64.currencies[1].rates[0].rate) === 0.93, 'typing in a blank cell writes that currency rate');
  ok(!(await pg.isVisible(tid('f64-norate-CHF'))), 'the CHF chip is gone once it has a rate');
  await addComp(pg, [{ code: 'FUN', name: 'Funding EUR', basis: 'amount', quantity: 1000, unitCost: -3.234, currency: 'EUR', funding: true }, { code: 'STL', name: 'Steel import', basis: 'amount', quantity: 10, unitCost: 1, currency: 'EUR' }], 'EUR components');
  await pg.waitForTimeout(500);
  ok(/-3\.2340/.test(await text(pg, tid('f64-mult-FUN'))) && /Kept/.test(await text(pg, tid('f64-mult-FUN'))), 'FUN keeps its multiplier -3.234 (status Kept)');
  ok(/0\.8600/.test(await text(pg, tid('f64-mult-STL'))) && /Sign x rate/.test(await text(pg, tid('f64-mult-STL'))), 'STL = 1 x the rate in force on the export date (default: the rate date, the project start)');
  ok(/1 kept/.test(await text(pg, tid('f64-mult-kept'))), 'chip: 1 kept');
  await pg.fill(tid('f64-xd'), '2024-10-01'); await pg.waitForTimeout(200);
  ok(/0\.8800/.test(await text(pg, tid('f64-mult-STL'))), 'the export date moves the rate: 1 Oct 2024 uses 0.88');
  ok(!(await pg.isDisabled(tid('f64-mult-csv'))), 'CSV enabled while every row has a rate');
  const dl = pg.waitForEvent('download', { timeout: 5000 }).catch(() => null);
  await pg.click(tid('f64-mult-csv')); const d = await dl;
  ok(!!d, 'Export multipliers CSV downloads' + (d ? ' (' + d.suggestedFilename() + ')' : ''));
  await addComp(pg, [{ code: 'BRG', name: 'Bearings', basis: 'amount', quantity: 1, unitCost: 1, currency: 'USD' }], 'USD component');
  await pg.waitForTimeout(400);
  ok(await pg.isDisabled(tid('f64-mult-csv')) && /BRG/.test(await text(pg, tid('f64-mult-why'))), 'a currency with no rate blocks the CSV and the reason names BRG');
  ok(/error/.test(await text(pg, tid('f64-mult-err'))), 'chip: 1 error');
  await pg.click(tid('f64-view-pills')); await pg.waitForTimeout(200);
  ok(await pg.isVisible(tid('f64-rate-EUR-2024-07-01')) && !(await pg.isVisible(tid('f64-dated-table')).catch(() => false)), 'the pill editor stays as the second view');
  await pg.context().close();
}

// ---------------------------------------------------------------- F-04 NPV cash-flow fields dialog (F73)
console.log('F-04 NPV type list');
if (want('F-04')) {
  const pg = await page(); await open(pg, 'F73');
  const num = async (id) => parseFloat((await text(pg, tid(id))).replace(/[^\d.-]/g, ''));
  const allNpv = await num('f73-val-npv');
  ok(/all components/.test(await text(pg, tid('f73-nf-state'))), 'before: the chip says all components');
  await pg.click(tid('f73-nf-open')); await pg.waitForSelector(tid('f73-nf'));
  ok(await pg.getAttribute(tid('f73-nf'), 'role') === 'dialog', 'the dialog has role=dialog');
  ok(await pg.isChecked(tid('f73-nf-type-COST')) && !(await pg.isDisabled(tid('f73-nf-type-COST'))), 'COST is the one applied type');
  ok(await pg.isDisabled(tid('f73-nf-type-COMMON')) && /Not applied/.test(await text(pg, tid('f73-nf-types'))), 'the other types are greyed and say Not applied');
  ok(/No field chosen/.test(await text(pg, tid('f73-nf-cmds'))), 'no tick: the commands box says every component is analysed');
  await pg.click(tid('f73-nf-pick-REC')); await pg.waitForTimeout(150);
  ok((await text(pg, tid('f73-nf-cmds'))) === 'PROJSETNPV (REC, COST);', 'ticking REC writes PROJSETNPV (REC, COST);');
  const chosen = await num('f73-nf-pv-chosen'), all = await num('f73-nf-pv-all');
  ok(Math.abs(all - allNpv) <= 1 && chosen !== all, 'preview: all components = the window NPV (' + all + '), REC alone differs (' + chosen + ')');
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(150);
  ok(!(await pg.isVisible(tid('f73-nf'))) && await app(pg, () => { const e = window.__wsApp.project.ext && window.__wsApp.project.ext.F73; return !e || !e.settings.npv || e.settings.npv.length === 0; }), 'Escape closes the dialog and saves nothing');
  await pg.click(tid('f73-nf-open')); await pg.click(tid('f73-nf-pick-REC')); await pg.click(tid('f73-nf-apply')); await pg.waitForTimeout(400);
  ok(!(await pg.isVisible(tid('f73-nf'))), 'Apply closes the dialog');
  ok(await app(pg, () => JSON.stringify(window.__wsApp.project.ext.F73.settings.npv)) === '[{"code":"REC","type":"COST"}]', 'Apply writes settings.npv = REC / COST');
  ok(Math.abs((await num('f73-val-npv')) - chosen) <= 1 && /Fields chosen: 1/.test(await text(pg, tid('f73-nf-state'))), 'the window NPV now equals the REC-only preview; the chip says Fields chosen: 1');
  await pg.click(tid('f73-nf-open')); await pg.click(tid('f73-nf-pick-REC')); await pg.click(tid('f73-nf-apply')); await pg.waitForTimeout(400);
  ok(Math.abs((await num('f73-val-npv')) - allNpv) <= 1, 'unticking everything restores the all-components NPV');
  await pg.context().close();
}

console.log(errors.length ? 'page errors:\n  ' + errors.join('\n  ') : 'no page errors');
if (errors.length) fails++;
await browser.close();
console.log(fails ? fails + ' check(s) FAILED' : 'test-ws-finui-ui: all checks passed');
process.exit(fails ? 1 : 0);
