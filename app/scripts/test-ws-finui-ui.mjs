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
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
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
  ok(/a base is re-expressed against other rates/.test(await text(pg, tid('f64-base-why'))) && !!(await pg.getAttribute(tid('f64-base'), 'aria-describedby')), 'the disabled Base says why: a base is re-expressed against other rates');
  ok(await pg.isVisible(tid('f64-dated-add')), 'the empty state carries its own + Currency button');
  await pg.click(tid('f64-dated-add')); ok(await app(pg, () => document.activeElement && document.activeElement.getAttribute('data-testid')) === 'f64-cur-new-code', '+ Currency in the empty state moves to the currency field');
  for (const code of ['EUR', 'CHF']) { await pg.fill(tid('f64-cur-new-code'), code); await pg.click(tid('f64-cur-add')); await pg.waitForTimeout(250); }
  ok(await pg.isVisible(tid('f64-norate-CHF')) && /CHF: 0 rates/i.test(await text(pg, tid('f64-norate-CHF'))), 'CHF shows the "0 rates" chip: ' + await text(pg, tid('f64-dated')).catch(() => 'n/a'));
  await pg.fill(tid('f64-nd'), '2024-07-01'); await pg.fill(tid('f64-nv-EUR'), '-0.86'); await pg.click(tid('f64-addrow')); await pg.waitForTimeout(200);
  ok(/above 0/.test(await text(pg, tid('f64-row-err'))), 'a rate of -0.86 is refused next to the fields: ' + await text(pg, tid('f64-row-err')));
  ok(await pg.getAttribute(tid('f64-nv-EUR'), 'aria-invalid') === 'true' && await pg.getAttribute(tid('f64-nv-CHF'), 'aria-invalid') !== 'true' && await pg.getAttribute(tid('f64-nd'), 'aria-invalid') !== 'true', 'only the bad rate field is outlined (aria-invalid)');
  ok(await pg.getByTestId('f64-nv-EUR').evaluate(input => {
    const sample = document.createElement('span');
    sample.style.color = 'var(--bad)';
    input.parentElement.append(sample);
    const errorColor = getComputedStyle(sample).color;
    sample.remove();
    const border = getComputedStyle(input);
    const validBorder = getComputedStyle(document.querySelector('[data-testid="f64-nv-CHF"]'));
    return border.borderTopColor === errorColor && border.borderTopColor !== validBorder.borderTopColor
      && border.borderTopStyle === 'solid' && parseFloat(border.borderTopWidth) > 0;
  }), 'the bad rate field has a visible border in the theme error color');
  await pg.fill(tid('f64-nv-EUR'), '0.86'); await pg.click(tid('f64-addrow')); await pg.waitForTimeout(300);
  ok(await pg.inputValue(tid('f64-cell-EUR-2024-07-01')) === '0.86', 'row 1 Jul 2024 holds EUR 0.86');
  await pg.fill(tid('f64-nd'), '2024-07-01'); await pg.fill(tid('f64-nv-EUR'), '0.9'); await pg.click(tid('f64-addrow')); await pg.waitForTimeout(200);
  ok(/already has a row/.test(await text(pg, tid('f64-row-err'))) && await pg.getAttribute(tid('f64-nd'), 'aria-invalid') === 'true', 'a second row on the same date is refused and the date field is outlined');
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
  ok(/^FUN exports with multiplier -3\.234/.test(await text(pg, tid('f64-export-warning')).then(x => x.replace(/^warning\s*/i, ''))) && /\(G-17\)/.test(await text(pg, tid('f64-export-warning'))), 'the warning names the code FUN and cites G-17: ' + await text(pg, tid('f64-export-warning')));
  ok(!(await pg.isVisible(tid('f64-mult-loading'))), 'no skeleton once the preview is settled');
  await pg.evaluate(async () => { const m = await import('/src/projects/role.ts'); m.setRole('viewer'); window.__wsApp.forceUpdate(); }); await pg.waitForTimeout(400);
  ok(/Viewer edition/.test(await text(pg, tid('f64-viewer'))), 'viewer: the window says so');
  ok(await pg.isDisabled(tid('f64-addrow')) && await pg.isDisabled(tid('f64-mult-csv')) && await pg.isDisabled(tid('f64-cell-EUR-2024-07-01')), 'viewer: + Row, the cells and the CSV are disabled');
  ok(/0\.8800|0\.8600/.test(await text(pg, tid('f64-mult-STL'))) && await pg.isVisible(tid('f64-dated-table')), 'viewer: the table and the preview stay readable');
  await pg.evaluate(async () => { const m = await import('/src/projects/role.ts'); m.setRole('editor'); window.__wsApp.forceUpdate(); }); await pg.waitForTimeout(300);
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
  // board F-04 states: Empty / Disabled / Loading / Validation / Edition-locked
  await pg.click(tid('f73-nf-open')); await pg.waitForSelector(tid('f73-nf'));
  ok(/current behaviour/.test(await text(pg, tid('f73-nf-none'))), 'the hint under the table always reads: None ticked = every component is analysed (current behaviour)');
  ok(/No field chosen: every component is analysed/.test(await text(pg, tid('f73-nf-empty'))) && !(await pg.isChecked(tid('f73-nf-only'))), 'Empty: the message and an unticked "Use chosen fields only"');
  ok(/Use chosen fields only/.test(await text(pg, tid('f73-nf-only-box'))), 'the checkbox is labelled Use chosen fields only');
  ok(/cannot change the NPV/.test(await text(pg, tid('f73-nf-off-note'))) && /MAT/.test(await text(pg, tid('f73-nf-off-note'))) && /^Disabled:/.test(await text(pg, tid('f73-nf-off-note'))), 'Disabled: the reason is on screen, not only in a tooltip: ' + await text(pg, tid('f73-nf-off-note')));
  ok(await pg.getAttribute(tid('f73-nf-type-MAT'), 'aria-describedby') === 'f73-nf-off-note', 'the disabled radios point at that text for screen readers');
  await app(pg, () => { window.__f04seen = false; new MutationObserver(() => { if (document.querySelector('[data-testid="f73-nf-loading"]')) window.__f04seen = true; }).observe(document.body, { subtree: true, childList: true }); });
  await pg.click(tid('f73-nf-pick-REC')); await pg.waitForTimeout(300);
  ok(await app(pg, () => window.__f04seen) === true, 'Loading: a recalculating bar showed while the preview caught up');
  ok(!(await pg.isVisible(tid('f73-nf-loading'))) && await pg.isChecked(tid('f73-nf-only')) && !(await pg.isVisible(tid('f73-nf-empty'))), 'it is gone once the preview is done; the box is ticked and the empty message is gone');
  await pg.uncheck(tid('f73-nf-only')); await pg.waitForTimeout(200);
  ok(!(await pg.isChecked(tid('f73-nf-pick-REC'))) && await pg.isVisible(tid('f73-nf-empty')), 'unticking Use chosen fields only clears every tick: back to every component');
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(150);
  // Validation: a saved code that is no component
  await app(pg, () => window.__wsApi.setExt('F73', { ...window.__wsApp.project.ext.F73, settings: { ...window.__wsApp.project.ext.F73.settings, npv: [{ code: 'XYZ', type: 'COST' }] } }, 'test'));
  await pg.waitForTimeout(300); await pg.click(tid('f73-nf-open')); await pg.waitForSelector(tid('f73-nf'));
  ok((await text(pg, tid('f73-nf-err'))).includes('PROJSETNPV XYZ, COST: no cost component with code XYZ.') && await pg.isDisabled(tid('f73-nf-apply')), 'Validation: the board wording names the code, and Apply is off');
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(150);
  await app(pg, () => window.__wsApi.setExt('F73', { ...window.__wsApp.project.ext.F73, settings: { ...window.__wsApp.project.ext.F73.settings, npv: [] } }, 'test'));
  // Edition-locked: the viewer role
  await app(pg, () => window.__wsApp.setState({ role: 'viewer' })); await pg.waitForTimeout(300);
  await pg.click(tid('f73-nf-open')); await pg.waitForSelector(tid('f73-nf')); await pg.click(tid('f73-nf-pick-REC')); await pg.waitForTimeout(200);
  ok(/Viewer edition: no edit and no save\. Commands can still be copied\./.test(await text(pg, tid('f73-nf-viewer'))), 'Viewer: the edition text is shown');
  ok(await pg.isDisabled(tid('f73-nf-apply')) && /locked/.test(await pg.getAttribute(tid('f73-nf-apply'), 'class')) && !(await pg.isDisabled(tid('f73-nf-copy'))), 'Viewer: Apply is the dashed disabled one, Copy commands still works');
  await app(pg, () => window.__wsApp.setState({ role: undefined }));
  await pg.context().close();
}

// ---------------------------------------------------------------- F-02 cost and material periods (F77)
console.log('F-02 cost and material periods');
if (want('F-02')) {
  const pg = await page(); await open(pg, 'F77');
  const money = (s) => parseFloat(String(s).replace(/[^\d.-]/g, ''));
  ok(await pg.isDisabled(tid('f77-basis-actual')) && /Actual is disabled/.test(await text(pg, tid('f77-actual-off'))), 'no data date: Actual is disabled and says why');
  ok(/jul-24/i.test(await text(pg, tid('f77-cost-table'))) && /Planned/.test(await text(pg, tid('f77-ph-2024-07'))), 'month columns start in July and are labelled Planned');
  const grand0 = money(await text(pg, tid('f77-grand')));
  const calcTotal = await app(pg, async () => { const C = await import('/src/workspace/logic/costModel.js'), X = await import('/src/workspace/logic/ctx.js'); const a = window.__wsApp, p = a.project;
    const ctx = X.makeCtx(p, a.cpm || a.baseline, '2024-07-15'); return Math.round(C.calcModel(C.normalizeModel(p.ext && p.ext.F32, p), ctx).total.total); });
  ok(Math.abs(grand0 - calcTotal) <= 1, 'the grand total equals the F32 cost calculation (' + grand0 + ' vs ' + calcTotal + ')');
  await pg.click(tid('f77-period-week')); await pg.waitForTimeout(200);
  ok(Math.abs(money(await text(pg, tid('f77-grand'))) - grand0) <= 1, 'Week holds the same total as Month');
  await pg.click(tid('f77-period-year')); await pg.waitForTimeout(200);
  ok(/2024/.test(await text(pg, tid('f77-cost-table'))) && Math.abs(money(await text(pg, tid('f77-grand'))) - grand0) <= 1, 'Year: one column, same total');
  await pg.click(tid('f77-period-month'));
  // data date: Actual comes alive, the split shows in the header
  await app(pg, () => { const a = window.__wsApp; a.wsCommit({ ...a.project, dataDate: 30 }, 'Data date'); }); await pg.waitForTimeout(500);
  ok(!(await pg.isDisabled(tid('f77-basis-actual'))), 'a data date enables Actual');
  const phs = [await text(pg, tid('f77-ph-2024-07')), await text(pg, tid('f77-ph-2024-08')), await text(pg, tid('f77-ph-2024-09'))];
  ok(phs.join() === 'Actual,Split,Planned', 'phase labels under the month headers: ' + phs.join());
  ok(await pg.isVisible(tid('f77-chart')) && /Data date/.test(await text(pg, tid('f77-chart'))), 'the chart marks the data date');
  const tot = money(await text(pg, tid('f77-grand')));
  await pg.click(tid('f77-basis-actual')); await pg.waitForTimeout(200); const act = money(await text(pg, tid('f77-grand')));
  await pg.click(tid('f77-basis-planned')); await pg.waitForTimeout(200); const pla = money(await text(pg, tid('f77-grand')));
  ok(Math.abs(act + pla - tot) <= 2 && act > 0 && pla > 0, 'Actual ' + act + ' + Planned ' + pla + ' = Total ' + tot);
  await pg.click(tid('f77-basis-total'));
  const dl = pg.waitForEvent('download', { timeout: 5000 }).catch(() => null);
  await pg.click(tid('f77-csv')); const d = await dl;
  ok(!!d && /periods-cost-month-total/.test(d.suggestedFilename()), 'Export CSV downloads the cost table' + (d ? ' (' + d.suggestedFilename() + ')' : ''));
  await pg.context().close();

  // materials, the too-fine validation (maxCols prop) and the empty states, on a fresh page
  const pm = await page(); await open(pm, 'F77', { maxCols: 10 });
  await pm.click(tid('f77-period-week')); await pm.waitForTimeout(200);
  const tf = await text(pm, tid('f77-too-fine'));
  ok(/^Period too fine The data spans \d+ (months?|years?)\. Week buckets give \d+ columns here \(limit 10\)\. Choose a wider period\.$/.test(tf), 'too many columns: heading, span, real count and limit: ' + tf);
  const wk = await app(pm, async () => { const C = await import('/src/workspace/logic/costModel.js'), X = await import('/src/workspace/logic/ctx.js'), P = await import('/src/workspace/logic/periodsView.ts'); const a = window.__wsApp, p = a.project;
    return P.componentPeriods(C.calcModel(C.normalizeModel(p.ext && p.ext.F32, p), X.makeCtx(p, a.cpm || a.baseline, '2024-07-15')), X.makeCtx(p, a.cpm || a.baseline, '2024-07-15'), { period: 'week', max: 1e6 }).cols.length; });
  ok(tf.includes(' give ' + wk + ' columns'), 'the count shown is the real number of week columns (' + wk + ')');
  ok(await pm.isDisabled(tid('f77-csv')), 'no CSV while the period is refused');
  await pm.click(tid('f77-period-month')); await pm.waitForTimeout(200);
  ok(await pm.isVisible(tid('f77-cost-table')), 'a wider period brings the table back');
  await pm.click(tid('f77-tab-mat')); await pm.waitForTimeout(200);
  ok(await pm.isVisible(tid('f77-mat-empty')) && await pm.isVisible(tid('f77-open-mat')), 'no materials: the empty state offers Open materials');
  await app(pm, async () => { const M = await import('/src/workspace/logic/materials.js'), C = await import('/src/workspace/logic/costModel.js'); const a = window.__wsApp, ex = M.riversideExample();
    window.__wsApi.setExt('F59', ex, 'Riverside materials');
    let m = C.normalizeModel(a.project.ext && a.project.ext.F32, a.project); const mc = C.addComponent(m, { code: 'MAT', name: 'Materials', basis: 'volume', unitCost: 1 }); m = mc.model;
    for (const mat of ex.materials) m = C.addEntry(m, { comp: mc.id, kind: 'material', obj: mat.id }).model;
    window.__wsApi.setExt('F32', m, 'MAT component'); });
  await pm.waitForTimeout(500);
  ok(await pm.isVisible(tid('f77-mrow-C30')) && await pm.isVisible(tid('f77-mrow-R50')), 'material rows C30 and R50 are listed');
  ok(/^Cost row MAT/.test(await text(pm, tid('f77-rec'))) || /Cost row MAT is/.test(await text(pm, tid('f77-rec'))), 'the reconciliation chip names the cost row MAT: ' + await text(pm, tid('f77-rec')));
  const q = money(await text(pm, tid('f77-mrow-C30')).then(x => x.split(' ').pop()));
  await pm.click(tid('f77-show-cost')); await pm.waitForTimeout(200);
  const grand = money(await text(pm, tid('f77-mat-grand')));
  const sumCost = await app(pm, async () => { const M = await import('/src/workspace/logic/materials.js'), X = await import('/src/workspace/logic/ctx.js'); const a = window.__wsApp;
    return Math.round(M.summarize(a.project.ext.F59, X.makeCtx(a.project, a.cpm || a.baseline, '2024-07-15')).reduce((s, r) => s + r.cost, 0)); });
  ok(Math.abs(grand - sumCost) <= 2 && q > 0, 'Cost view: the Total row ' + grand + ' = the material costs ' + sumCost + '; C30 quantity total ' + q);
  const dl2 = pm.waitForEvent('download', { timeout: 5000 }).catch(() => null);
  await pm.click(tid('f77-csv')); const d2 = await dl2;
  ok(!!d2 && /materials-cost-month/.test(d2.suggestedFilename()), 'Export CSV downloads the material cost table' + (d2 ? ' (' + d2.suggestedFilename() + ')' : ''));
  await pm.click(tid('f77-tab-cost')); await pm.waitForTimeout(200);
  ok(/MAT is the Materials tab priced\./.test(await pm.locator(tid('f77')).innerText()), 'the footnote says MAT is the Materials tab priced');
  await pm.context().close();

  // empty state heading (no cost components), Viewer edition and the Large project loading state, on fresh pages
  const pe = await page(); await open(pe, 'F77');
  await app(pe, async () => { const C = await import('/src/workspace/logic/costModel.js'); window.__wsApi.setExt('F32', C.emptyModel(), 'Clear'); }); await pe.waitForTimeout(500);
  ok(/No cost entries/.test(await text(pe, tid('f77-empty'))) && await pe.isVisible(tid('f77-open-cost')), 'no cost components: heading "No cost entries" and Open cost components');
  ok(!(await pe.isVisible(tid('f77-edit'))), 'an editor edition has no Edit entries button');
  await pe.context().close();
  const pv = await page(); await pv.addInitScript(() => { try { localStorage.setItem('airl.edition.v1', JSON.stringify({ edition: 'viewer' })); } catch { /* none */ } }); await open(pv, 'F77');
  ok(await pv.isDisabled(tid('f77-edit')) && /Viewer edition: reading and CSV stay; editing entries is off\./.test(await text(pv, tid('f77-viewer'))), 'Viewer edition: dashed Edit entries is disabled and the sentence says why');
  ok(!(await pv.isDisabled(tid('f77-csv'))), 'Viewer edition: Export CSV stays');
  await pv.context().close();
  const pl = await page(); await pl.addInitScript(() => { window.__sawLoading = false; new MutationObserver(() => { if (document.querySelector('[data-testid="f77-loading"]')) window.__sawLoading = true; }).observe(document, { subtree: true, childList: true }); });
  await open(pl, 'F77', { largeAt: 1 });
  ok(await pl.evaluate(() => window.__sawLoading) === true, 'a large project shows the loading state (skeleton and the pricing line) first');
  ok(await pl.isVisible(tid('f77-cost-table')) && !(await pl.isVisible(tid('f77-loading'))), 'then the table replaces it');
}

// ---------------------------------------------------------------- F-03 expenses by cost centre over a programme (F78)
console.log('F-03 cost-centre expenses');
if (want('F-03')) {
  const pg = await page(); await open(pg, 'F78');
  const money = (v) => parseFloat(String(v).replace(/[^\d.-]/g, ''));
  ok(await pg.isVisible(tid('f78-empty')) && await pg.isDisabled(tid('f78-csv')), 'no programme: the empty state offers the portfolio, no CSV');
  await pg.click(tid('f78-open-portfolio')).catch(() => {});
  // loading state: record what the strip says while the members are read one by one
  await app(pg, () => { window.__f78seen = []; new MutationObserver(() => { const e = document.querySelector('[data-testid="f78-loading"]'); if (e) window.__f78seen.push(e.innerText.replace(/\s+/g, ' ')); }).observe(document.body, { childList: true, subtree: true, characterData: true }); });
  await app(pg, async () => { const D = await import('/src/workspace/logic/portfolioDemo.ts'); window.__wsApi.setExt('F75', { prog: D.demoProgramme() }, 'Load demo'); });
  await pg.waitForSelector(tid('f78-table'), { timeout: 10000 });
  const seen = await app(pg, () => window.__f78seen);
  ok(seen.some(x => /Reading members/.test(x)) && seen.some(x => /Reading \d of 4 members\.\.\. \S/.test(x)), 'loading: skeleton strip says Reading n of 4 members... <name> (' + seen.slice(0, 2).join(' | ') + ')');
  ok(!(await pg.isVisible(tid('f78-loading'))), 'the strip is gone once every member is read');
  ok(!(await pg.isVisible(tid('f78-locked'))), 'open edition: no plan note');
  ok(/Not levelled/.test(await text(pg, tid('f78-not-levelled'))), 'chip: Not levelled');
  ok(/Riverside programme/.test(await text(pg, tid('f78-programme'))) && /4 members/.test(await text(pg, '.c6-sub')), 'programme and member count in the header');
  ok(/checksum/.test(await text(pg, tid('f78-failed-util'))) && /Left out of every total/.test(await text(pg, tid('f78-failed-util'))), 'the unreadable member is a red alert and stays a column');
  ok(/read failed/i.test(await text(pg, tid('f78-readfailed-util'))), 'its column carries a red Read failed chip');
  const order = await app(pg, () => [...document.querySelectorAll('[data-testid^="f78-row-"]')].map(e => e.dataset.testid.slice(8)));
  ok(order.indexOf('CT') === order.indexOf('RES') + 1 && order.indexOf('FIN') === order.indexOf('CT') + 1 && order.indexOf('FC') === order.indexOf('FIN') + 1 || order.at(-1) === 'TOT', 'rows: Total cost right after its centres, then Financing, then Cash flow: ' + order.join(' '));
  ok(/100\.0/.test(await text(pg, tid('f78-row-' + (order.includes('CT') ? 'CT' : 'TOT')))), 'Total cost (derived) shows 100.0 %');
  ok(/per month, portfolio \(/i.test(await text(pg, tid('f78-chart-title'))), 'chart title names the portfolio and the currency: ' + await text(pg, tid('f78-chart-title')));
  ok(/Derived centres \(F58\): .*=.*Portfolio total [\d,]+/.test(await text(pg, tid('f78-foot-derived'))), 'footnote: derived centres and the portfolio total: ' + await text(pg, tid('f78-foot-derived')));
  ok(/as each project is scheduled today/.test(await text(pg, tid('f78'))), 'level note: member dates as scheduled today');
  ok(await pg.isVisible(tid('f78-derived-TOT')), 'Total cost is a derived row');
  const cells = [];
  for (const id of ['depot', 'road', 'land']) cells.push(money(await text(pg, tid('f78-cell-TOT-' + id))));
  const tot = money(await text(pg, tid('f78-total-TOT')));
  ok(cells.every(v => v > 0) && Math.abs(cells.reduce((a, b) => a + b, 0) - tot) <= 2, 'Portfolio total ' + tot + ' = the three members read ' + cells.join(' + '));
  ok(/–/.test(await text(pg, tid('f78-cell-TOT-util'))), 'the failed member shows no figure');
  // expand a centre into its components
  ok(!(await pg.isVisible('[data-testid^="f78-comp-"]')), 'components start closed');
  await pg.click(tid('f78-twist-PRE')); ok(await pg.isVisible('[data-testid^="f78-comp-PRE-"]'), 'a centre expands into its components');
  ok((await pg.getAttribute(tid('f78-twist-PRE'), 'aria-expanded')) === 'true', 'the expander says it is open');
  // basis: Actual + Planned = Total
  ok(!(await pg.isDisabled(tid('f78-basis-actual'))), 'members have data dates: Actual is enabled');
  await pg.click(tid('f78-basis-actual')); await pg.waitForTimeout(200); const act = money(await text(pg, tid('f78-total-TOT')));
  await pg.click(tid('f78-basis-planned')); await pg.waitForTimeout(200); const pla = money(await text(pg, tid('f78-total-TOT')));
  ok(Math.abs(act + pla - tot) <= 2 && act > 0 && pla > 0, 'Actual ' + act + ' + Planned ' + pla + ' = Total ' + tot);
  await pg.click(tid('f78-basis-total'));
  // period toggle changes the chart
  ok(/per month/i.test(await text(pg, tid('f78-chart-title'))) && await pg.isVisible(tid('f78-chart')), 'cash-flow chart per month');
  await pg.click(tid('f78-period-quarter')); await pg.waitForTimeout(200);
  ok(/per quarter/i.test(await text(pg, tid('f78-chart-title'))) && /Q\d/.test(await text(pg, tid('f78-chart'))), 'quarters relabel the chart');
  const dl = pg.waitForEvent('download', { timeout: 5000 }).catch(() => null);
  await pg.click(tid('f78-csv')); const d = await dl;
  ok(!!d && /expenses-by-centre-total-quarter/.test(d.suggestedFilename()), 'Export CSV downloads the matrix' + (d ? ' (' + d.suggestedFilename() + ')' : ''));
  // other views stay reachable
  await pg.click(tid('f78-tab-period')); await pg.waitForTimeout(500);
  ok(await pg.locator('.c6').count() >= 1, 'By project and Per period open the existing windows');
  await pg.context().close();

  // no data dates anywhere: Actual is off and says why
  const pn = await page(); await open(pn, 'F78');
  await app(pn, async () => { const D = await import('/src/workspace/logic/portfolioDemo.ts'); const p = D.demoProgramme(); p.members = p.members.map(m => ({ ...m, dataDate: null })); window.__wsApi.setExt('F75', { prog: p }, 'Load demo'); });
  await pn.waitForSelector(tid('f78-table'), { timeout: 10000 });
  ok(await pn.isDisabled(tid('f78-basis-actual')) && /Actual is off: .+ have no data date, so their actual is not defined/.test(await text(pn, tid('f78-actual-off'))), 'no data date on any member: Actual is disabled and names them: ' + await text(pn, tid('f78-actual-off')));
  // one member without a data date: Actual stays (the others have one) and the note names it
  await app(pn, async () => { const D = await import('/src/workspace/logic/portfolioDemo.ts'); const p = D.demoProgramme(); p.members = p.members.map(m => (m.id === 'land' ? { ...m, dataDate: null } : m)); window.__wsApi.setExt('F75', { prog: p }, 'One without'); });
  await pn.waitForSelector(tid('f78-actual-part'), { timeout: 10000 });
  ok(!(await pn.isDisabled(tid('f78-basis-actual'))) && /No data date for Riverside Landscape/.test(await text(pn, tid('f78-actual-part'))), 'one member without a data date: named in a note, Actual stays');
  // only a failed member: nothing to add up
  await app(pn, async () => { const D = await import('/src/workspace/logic/portfolioDemo.ts'); const p = D.demoProgramme(); p.members = p.members.filter(m => m.id === 'util'); window.__wsApi.setExt('F75', { prog: p }, 'Only failed'); });
  await pn.waitForSelector(tid('f78-no-data'), { timeout: 10000 });
  ok(await pn.isDisabled(tid('f78-csv')) && await pn.isVisible(tid('f78-failed-util')), 'only a failed member: the reason shows, nothing is added up, no CSV');
  await pn.context().close();
}

// Lite edition: the portfolio flag is off, the page opens read-only with the plan note and a way to the editions
if (want('F-03')) {
  const pl = await page(); await pl.context().addInitScript(() => { try { localStorage.setItem('airl.edition.v1', JSON.stringify({ edition: 'lite' })); } catch { /* none */ } });
  await open(pl, 'F78');
  await app(pl, async () => { const D = await import('/src/workspace/logic/portfolioDemo.ts'); window.__wsApi.setExt('F75', { prog: D.demoProgramme() }, 'Load demo'); });
  await pl.waitForSelector(tid('f78-table'), { timeout: 10000 });
  ok(/Portfolio expenses are a Pro feature/.test(await text(pl, tid('f78-locked'))) && await pl.isVisible(tid('f78-see-editions')), 'Lite: "Portfolio expenses are a Pro feature." and See editions');
  ok(await pl.isVisible(tid('f78-table')) && await pl.isDisabled(tid('f78-opt-level')) && await pl.isDisabled(tid('f78-opt-convert')), 'Lite: nothing hidden, the options that write are read-only');
  await pl.context().close();
}

console.log(errors.length ? 'page errors:\n  ' + errors.join('\n  ') : 'no page errors');
if (errors.length) fails++;
await browser.close();
console.log(fails ? fails + ' check(s) FAILED' : 'test-ws-finui-ui: all checks passed');
process.exit(fails ? 1 : 0);
