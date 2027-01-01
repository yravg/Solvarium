// UI smoke of the import / export / print boards (mock solvarium-ui-mock-import-export-print) through the workspace dev harness. Synthetic data only (the harness demo project).
// I-01 Transfer to results statistics (F47 dialog), I-02 Data distribution (F66 results), I-05 storage targets and I-06 hosted web viewer (need the dev server with SCHEDMATE_TARGETS_FILE and SCHEDMATE_WEB_FILE set to scratch files).
// Usage: UI_URL=http://localhost:33185 node scripts/test-imex-ui.mjs      (npx vite --port 33185 first)
import net from 'node:net';
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33185';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (!c && got !== undefined ? '  → ' + got : '')); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const T = (sel) => '[data-testid="' + sel + '"]';
const text = async (sel) => (await pg.innerText(T(sel))).replace(/\s+/g, ' ').trim();
const openWin = async (fid, props) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 30000 });
  await pg.waitForSelector(T(fid.toLowerCase()), { timeout: 30000 });
};

try {
  console.log('I-01 Transfer to results statistics');
  await openWin('F47', { tab: 'stats', transfer: true });
  await pg.waitForSelector(T('f47-transfer'), { timeout: 20000 });
  ok(await pg.getAttribute(T('f47-transfer'), 'aria-modal') === 'true', 'the dialog is modal');
  ok((await pg.textContent(T('f47-transfer'))).includes('RPT-002') && (await pg.textContent(T('tr-source'))).includes('CPM, F9'), 'the dialog carries the RPT-002 tag and the source reads "Current schedule (CPM, F9)"');
  ok((await pg.textContent(T('tr-empty'))).includes('shows only the new row') && (await pg.textContent(T('tr-foot'))).includes('ASSUMED'), 'empty store: caption under the table; the ASSUMED badge sits in the foot note');
  const label0 = await pg.inputValue(T('tr-label'));
  ok(/CPM/.test(label0), 'the default label names the source', label0);
  ok(!(await pg.isDisabled(T('tr-go'))), 'Transfer is enabled with a CPM calculation');
  ok(/first run/i.test(await text('tr-go')), 'an empty store: the primary button reads "Transfer first run"');
  // window chrome of the board: title bar with grip, minimise, maximise, close; the grip drags
  ok(await pg.isVisible(T('f47-transfer-bar')) && await pg.isVisible(T('f47-transfer-min')) && await pg.isVisible(T('f47-transfer-max')) && await pg.isVisible(T('f47-transfer-x')), 'the dialog has the window title bar with minimise, maximise and close');
  const bx = await pg.locator(T('f47-transfer')).boundingBox(), bar = await pg.locator(T('f47-transfer-bar')).boundingBox();
  await pg.mouse.move(bar.x + 60, bar.y + 10); await pg.mouse.down(); await pg.mouse.move(bar.x + 120, bar.y + 50, { steps: 4 }); await pg.mouse.up();
  const bx2 = await pg.locator(T('f47-transfer')).boundingBox();
  ok(Math.abs(bx2.x - bx.x - 60) < 3 && Math.abs(bx2.y - bx.y - 40) < 3, 'dragging the title bar moves the dialog');
  await pg.click(T('f47-transfer-min'));
  ok(!(await pg.isVisible(T('tr-go'))) && await pg.isVisible(T('f47-transfer-bar')), 'minimise folds the dialog to its title bar');
  await pg.click(T('f47-transfer-min'));
  await pg.click(T('f47-transfer-max'));
  const mx = await pg.locator(T('f47-transfer')).boundingBox();
  ok(mx.width > bx.width + 100, 'maximise widens the dialog');
  await pg.click(T('f47-transfer-max'));
  // Spider profile: what the header shows is what is written (minute finish)
  const spd = await pg.evaluate(() => { const a = window.__wsApp; return a.spiderOn && a.spiderOn() && a.spiderHeadline ? a.spiderHeadline('cpm') : null; });
  if (spd) ok((await text('tr-v-finish')).includes(await pg.evaluate((ms) => { const d = new Date(ms).toISOString(); return d.slice(11, 16); }, spd.finish)) && (await text('tr-v-duration')).startsWith('Duration'), 'Spider profile: the finish readout carries the minute of the Spider CPM');
  else console.log('  skip Spider values: the harness project has no Spider source');
  await pg.fill(T('tr-label'), '');
  ok(await pg.isDisabled(T('tr-go')) && await pg.isVisible(T('tr-label-msg')), 'an empty label is refused with a message and Transfer is off');
  await pg.fill(T('tr-label'), 'Baseline CPM');
  await pg.click(T('tr-go'));
  await pg.waitForSelector(T('f47-transfer'), { state: 'detached', timeout: 10000 });
  ok(await pg.evaluate(() => window.__wsApp.project.ext.F47.stats.map(r => r.label).join()) === 'Baseline CPM', 'the row is kept in the project extension');
  ok(await pg.isVisible(T('f47-stats-store')) && /Baseline CPM/.test(await text('f47-stats-store')), 'the results statistics table shows the row');
  await pg.click(T('f47-transfer-open'));
  await pg.waitForSelector(T('f47-transfer'));
  await pg.fill(T('tr-label'), ' baseline cpm ');
  ok(await pg.isVisible(T('tr-replace')) && await pg.isDisabled(T('tr-go')), 'a duplicate label offers Replace row and blocks a second row');
  await pg.click(T('tr-replace'));
  await pg.waitForSelector(T('f47-transfer'), { state: 'detached', timeout: 10000 });
  ok(await pg.evaluate(() => window.__wsApp.project.ext.F47.stats.length) === 1, 'Replace row keeps one row');
  await pg.click(T('f47-transfer-open'));
  await pg.waitForSelector(T('f47-transfer'));
  await pg.keyboard.press('Escape');
  ok(await pg.locator(T('f47-transfer')).count() === 0, 'Esc closes the dialog');

  // viewer: the board's read-only state (dashed disabled button, the viewer note with its ASSUMED badge), the table stays readable
  await pg.evaluate(() => window.__wsApp.setState({ role: 'viewer' }));
  await pg.click(T('f47-transfer-open'));
  await pg.waitForSelector(T('f47-transfer'));
  ok(await pg.isDisabled(T('tr-go')) && /Viewer role is read-only\. Editor or higher can transfer/.test(await text('tr-blocked')) && (await text('tr-blocked')).includes('ASSUMED') && await pg.getAttribute(T('tr-go'), 'data-ro') === '1', 'viewer: Transfer is disabled (dashed) and the note says Viewer role is read-only, with the ASSUMED badge');
  await pg.keyboard.press('Escape');
  await pg.evaluate(() => window.__wsApp.setState({ role: 'planner' }));

  console.log('I-02 Data distribution');
  await openWin('F66', { tab: 'risks' });
  await pg.click(T('tab-distribution'));
  ok(/No Monte Carlo run for this project/.test(await text('f66-dist-empty')) && await pg.isVisible(T('f66-dist-open-setup')), 'no run: the Distribution tab says so and offers Open Monte Carlo setup');
  ok(/empty/.test(await text('f66-dist-empty')), 'the empty state carries its empty chip');
  await pg.click(T('f66-dist-open-setup'));
  ok(await pg.isVisible(T('f66-iter')), 'the button goes to the Setup tab');
  await pg.click(T('tab-risks'));
  const act = await pg.evaluate(() => { const c = window.__wsApi.cpm(); return window.__wsApp.project.activities.find(a => a.dur > 0 && c.TF[a.id] === 0).id; });
  const set = async (id, v) => { await pg.fill(T(id), String(v)); await pg.press(T(id), 'Enter'); };
  await set('f66-ev-id', 'R1'); await set('f66-ev-type', 'Supply'); await set('f66-ev-acts', act); await set('f66-ev-prob', 60);
  await pg.click(T('f66-ev-add'));
  await pg.waitForSelector(T('f66-ev-R1'));
  await pg.click(T('f66-run'));
  await pg.waitForSelector(T('f66-results'), { timeout: 90000 });
  await pg.click(T('tab-distribution'));   // the distribution has its own tab (mock I-02)
  await pg.waitForSelector(T('f66-dist'), { timeout: 20000 });
  ok(await pg.locator(T('f66-dist-chart') + ' svg').count() === 1 && await pg.locator(T('f66-dist-chart') + ' rect').count() > 3, 'the histogram is drawn');
  ok(await pg.locator(T('f66-dist-chart') + ' polyline').count() === 1 && /P50/.test(await text('f66-dist-chart')), 'the cumulative line and the labelled percentile markers are drawn');
  for (const p of [10, 50, 80, 90]) ok(await pg.isVisible(T('f66-dist-p' + p)), 'row P' + p + ' is shown');
  await pg.uncheck(T('f66-dist-cum'), { force: true });
  ok(await pg.locator(T('f66-dist-chart') + ' polyline').count() === 0, 'the cumulative line switches off');
  await pg.check(T('f66-dist-cum'), { force: true });
  await pg.selectOption(T('f66-dist-bins'), '10');
  ok(await pg.locator(T('f66-dist-chart') + ' rect').count() <= 12, 'fewer bins draw fewer bars');
  const opts = await pg.locator(T('f66-dist-q') + ' option').allTextContents();
  ok(opts.length === 3 && /duration/i.test(opts[1]), 'quantity offers finish, duration and cost', opts.join(' | '));
  await pg.selectOption(T('f66-dist-q'), 'duration');
  ok(/Project duration/.test(await text('f66-dist-cap')) && await pg.locator(T('f66-dist-chart') + ' rect').count() > 3 && await pg.isVisible(T('f66-dist-p50')), 'duration: the histogram, caption and percentile rows are drawn');
  await pg.selectOption(T('f66-dist-q'), 'finish');
  await pg.selectOption(T('f66-dist-q'), 'cost').catch(() => {});
  const q = await pg.inputValue(T('f66-dist-q'));
  ok(/run .* iterations · seed \d+/.test(await text('f66-dist-run')) && /run done/.test(await text('f66-dist-done')), 'the Distribution tab names the run (fingerprint, iterations, seed) with a run done chip', await text('f66-dist-run'));
  ok(q === 'cost' || q === 'finish', 'the quantity selector answers (cost is offered only when the run kept costs)', q);
  const dl = pg.waitForEvent('download', { timeout: 15000 });
  await pg.click(T('f66-dist-png'));
  const file = await dl.catch(() => null);
  ok(!!file && /^mc-distribution-.*\.png$/.test(file.suggestedFilename()), 'Export PNG downloads a picture', file && file.suggestedFilename());

  console.log('I-07 Sample datasets');
  await openWin('F42');
  await pg.click(T('tab-gallery'));
  await pg.waitForSelector(T('f42-gallery'));
  for (const [id, n, name] of [['ctl', 4, /^sample-ctl-m1.json$/], ['sdpm', 1, /^sample-sdpm.json$/], ['finmat', 1, /^sample-finmat.json$/]]) {
    ok(await pg.isVisible(T('f42-sample-dl-' + id)), 'the ' + id + ' card has a Download sample button');
    const names = []; const on = (d) => names.push(d.suggestedFilename()); pg.on('download', on);
    await pg.click(T('f42-sample-dl-' + id)); await pg.waitForTimeout(600); pg.off('download', on);
    ok(names.length === n && name.test(names[0]), id + ': ' + n + ' file(s) downloaded', names.join());
  }
  ok(/stand-in|Stand-in/.test(await text('f42-sample-note-finmat')), 'the FinMat card says it is a stand-in', await text('f42-sample-note-finmat'));

  // I-07 board states: NEW chips, ASSUMED notes, file range, filter + empty state, disabled card, loading, error with Try again
  ok(await pg.isVisible(T('f42-new-ctl')) && await pg.isVisible(T('f42-new-sdpm')) && await pg.isVisible(T('f42-new-finmat')), 'NEW chip on the three new cards');
  ok(!(await pg.isVisible(T('f42-new-u1'))), 'no NEW chip on the Properties card');
  ok(/ASSUMED/.test(await text('f42-sample-note-ctl')) && /ASSUMED/.test(await text('f42-sample-note-sdpm')), 'ASSUMED chip on the Control and SDPM notes');
  ok(await text('f42-sample-file-ctl') === 'sample-ctl-m1…m4.json', 'Control file list as a range', await text('f42-sample-file-ctl'));
  ok(/synthetic/.test(await text('f42-sample-hint')) && /sw001, river, pools, alloc, costs, SDPM are not shipped/.test(await text('f42-sample-hint')), 'banner lists the vendor data not shipped');
  ok(await text('f42-count') === 'all 15', 'counter says all 15', await text('f42-count'));
  ok(await pg.isVisible(T('f42-sample-off-tam')) && await pg.isDisabled(T('f42-sample-off-tam')) && /No sample for this workflow yet/.test(await text('f42-nosample-tam').catch(() => '') + await text('f42-wf-tam')), 'a card without a sample shows a disabled Download sample and the reason');
  await pg.fill(T('f42-filter'), 'river');
  ok(await pg.isVisible(T('f42-empty')) && /No workflow matches "river"\. Clear the filter to see all 15\./.test(await text('f42-empty')), 'empty state names the filter', await text('f42-empty').catch(() => ''));
  await pg.click(T('f42-filter-clear'));
  ok(await text('f42-count') === 'all 15' && (await pg.$$('[data-testid^="f42-wf-"]')).length === 15, 'Clear filter brings back all 15');
  await pg.fill(T('f42-filter'), 'control');
  ok((await pg.$$('[data-testid^="f42-wf-"]')).length === 1 && await text('f42-count') === '1 of 15', 'filter keeps the matching card and counts it', await text('f42-count'));
  await pg.fill(T('f42-filter'), '');
  await pg.evaluate(async () => { const m = await import('/src/workspace/logic/sampleSets.ts'); window.__ctlFiles = m.SAMPLES.ctl.files; m.SAMPLES.ctl.files = (on) => { ['m1', 'm2', 'm3'].forEach(k => on('sample-ctl-' + k + '.json')); throw new Error('boom'); }; });
  const bad = []; const onb = (d) => bad.push(d.suggestedFilename()); pg.on('download', onb);
  await pg.click(T('f42-sample-dl-ctl'));
  await pg.waitForSelector(T('f42-err-ctl'));
  pg.off('download', onb);
  ok(bad.length === 0, 'a failed build downloads nothing');
  ok(/Could not build/.test(await text('f42-err-ctl')) && /workflow id ctl/.test(await text('f42-err-ctl')) && /sample-ctl-m3\.json/.test(await text('f42-err-ctl')) && await pg.isVisible(T('f42-retry-ctl')), 'in-card error names the failing file, the workflow id and Try again', await text('f42-err-ctl'));
  await pg.evaluate(async () => { const m = await import('/src/workspace/logic/sampleSets.ts'); m.SAMPLES.ctl.files = window.__ctlFiles; });
  const okNames = []; const onr = (d) => okNames.push(d.suggestedFilename()); pg.on('download', onr);
  await pg.click(T('f42-retry-ctl')); await pg.waitForTimeout(600); pg.off('download', onr);
  ok(okNames.length === 4 && !(await pg.isVisible(T('f42-err-ctl')).catch(() => false)), 'Try again downloads the four files and clears the error', okNames.join());

  console.log('I-08 F36 comparison: category rail and per-row books');
  await openWin('F36');
  const mk = await pg.evaluate(async () => {
    const a = window.__wsApp;
    await a.whenStorageReady();
    const p = await a.projApi.createProject({ from_template: 'demo-riv', code: 'DEMO-RIV', cutoff_date: '2024-07-15' });
    await a.projLoad(); await a.projOpen((await a.projApi.projects()).find(x => x.id === p.id), p.cutoffs[0].id);
    await new Promise(r => setTimeout(r, 400));
    const api = window.__wsApi, pr = api.project(), { normalizeModel } = await import('/src/workspace/logic/costModel.js');
    const m = normalizeModel(undefined, pr), gone = m.components[0].code; // the compared version must have SAVED its F32 for Create to read it
    api.commit({ ...pr, ext: { ...(pr.ext || {}), F32: m, F58: { centres: [{ id: 'G1', code: 'CC-3', name: 'Site overheads', members: [] }] } } }, 'F32 saved');
    const compared = await a.projNewUpdate(a.projActive().cutoff.id, { cutoff_date: '2024-07-16', label: 'Update 2' });
    if (!compared || Number(compared.ver) !== 2) throw new Error('Expected the comparison fixture to create Update 2');
    const stored = await a.projApi.loadVersion(compared.id);
    if (!stored?.project.ext?.F32?.components.some(x => x.code === gone) ||
        !stored.project.ext.F58?.centres.some(x => x.code === 'CC-3')) {
      throw new Error('Update 2 does not contain both comparison books');
    }
    const p2 = api.project();
    api.commit({ ...p2, activities: p2.activities.map(x => (x.id === 'A4' ? { ...x, dur: x.dur + 4 } : x)), ext: { ...(p2.ext || {}), F23: { baseline: { code: 'DEMO-RIV', version: '2', storage: 'local' } }, F32: { ...m, components: m.components.slice(1) }, F58: { centres: [] } } }, 'A4 +4, one component fewer');
    return { gone };
  });
  await pg.waitForSelector(T('f36-table'), { timeout: 20000 });
  ok(await pg.isVisible(T('f36-rail')), 'the category rail is shown beside the table');
  ok(await pg.locator(T('f36-rail') + ' .imx-catrow').count() >= 10, 'the rail lists every category');
  ok(await pg.isVisible(T('f36-cat-box-costs')) && /NEW/.test(await text('f36-cat-costs')), 'a new category carries the NEW chip');
  ok(await pg.isDisabled(T('f36-cat-box-rollup')), 'an always-compared category has a disabled box');
  await pg.waitForFunction(() => {
    const rows = [...document.querySelectorAll('[data-testid="f36-row-inputs"]')];
    return rows.length === 1 && /^A4$/.test(rows[0].cells[1]?.textContent) &&
      rows[0].cells[3]?.textContent === 'Original duration';
  });
  const n0 = +(await text('f36-cat-n-inputs'));
  ok(n0 >= 1 && /Original duration/.test(await text('f36-table')), 'inputs: the A4 duration change is counted and listed (' + n0 + ')');
  const inputCategory = pg.getByTestId('f36-cat-box-inputs');
  const waitInputs = async (expected) => {
    await pg.waitForFunction(expected => document.querySelector('[data-testid="f36-cat-n-inputs"]')?.textContent === expected, expected, { timeout: 5000 }).catch(async error => {
      console.log('F36 after changing category:', await pg.evaluate(() => ({
        count: document.querySelector('[data-testid="f36-cat-n-inputs"]')?.textContent,
        rows: [...document.querySelectorAll('[data-testid="f36-row-inputs"]')].map(row => row.textContent),
        reason: document.querySelector('[data-testid="f36-reason"], [data-testid="f36-load-error"], [data-testid="f36-diff-error"]')?.textContent,
        checked: document.querySelector('[data-testid="f36-cat-box-inputs"]')?.checked,
        fields: window.__wsApp.project.ext?.F36?.fields?.dur,
        baseline: window.__wsApp.project.ext?.F23?.baseline,
      })));
      throw error;
    });
  };
  await inputCategory.click();
  await waitInputs('—');
  ok(await text('f36-cat-n-inputs') === '—' && !/Original duration/.test(await text('f36-table')), 'unticking a category drops its count and its rows');
  await inputCategory.click();
  await pg.waitForFunction(() => document.querySelector('[data-testid="f36-cat-box-inputs"]')?.checked === true);
  await waitInputs(String(n0));
  ok(+(await text('f36-cat-n-inputs')) === n0 && /Original duration/.test(await text('f36-table')), 'ticking it again restores them');
  await pg.click(T('f36-cat-inputs')); await pg.waitForTimeout(250);
  ok(await pg.getAttribute(T('f36-cat-inputs'), 'aria-pressed') === 'true' && await pg.locator('[data-testid^="f36-row-"]:not([data-testid="f36-row-inputs"])').count() === 0, 'clicking a name narrows the table to that category');
  await pg.click(T('f36-cat-all'));
  await pg.click(T('f36-create-opt')); await pg.waitForSelector(T('f36-book-rows'), { timeout: 10000 });
  ok(await pg.isVisible(T('f36-book-components:' + mk.gone)), 'the create option lists the component only the compared version has');
  ok(await pg.isVisible(T('f36-book-costcentres:CC-3')) && /Cost centre/.test(await text('f36-book-costcentres:CC-3')) && /Site overheads/.test(await text('f36-book-costcentres:CC-3')), 'the create option lists the F58 cost centre only the compared version has');
  await pg.uncheck(T('f36-book-box-components:' + mk.gone), { force: true });
  ok(!(await text('f36-create-n')).includes(mk.gone), 'an unticked row leaves the create summary');
  await pg.check(T('f36-book-box-components:' + mk.gone), { force: true });
  await pg.click(T('f36-create-go')); await pg.waitForSelector(T('f36-ok'), { timeout: 10000 });
  ok(await pg.evaluate((c) => window.__wsApp.project.ext.F32.components.some(x => x.code === c), mk.gone), 'Create adds the ticked row to the open project');
  ok(await pg.evaluate(() => window.__wsApp.project.ext.F58.centres.some(x => x.code === 'CC-3' && x.fromCompare)), 'Create adds the cost centre to F58, flagged');
  // I-08 board texts and states
  ok(/ · .* · /.test(await text('f36-total')), 'the Changes card reads "n added · n deleted · n changed"');
  ok(/not compared at all/.test(await text('f36-shown')), 'the footer says categories with the box cleared are not compared at all');
  ok(!(await pg.isDisabled(T('f36-cat-box-calendars'))), 'the Calendars box can be cleared');
  ok(/Create reference books missing from current/.test(await text('f36-create')) && /Matched by code, case-insensitive\. Existing rows win/.test(await text('f36-create')), 'the create section carries the board title and rule');
  ok(await pg.isVisible(T('f36-create-count')), 'the create title has a count badge');
  await pg.click(T('f36-kind-baseline'));
  await pg.evaluate(() => { const api = window.__wsApi, p = api.project(); api.commit({ ...p, ext: { ...p.ext, F23: { baseline: { code: 'DEMO-RIV', version: '9', storage: 'local' } } } }, 'baseline version gone'); });
  await pg.waitForSelector(T('f36-reason'), { timeout: 10000 });
  ok(/Cannot compare: version "DEMO-RIV v9" no longer exists/.test(await text('f36-reason')) && /Open versions \(F05\)/.test(await text('f36-open-f05')), 'error: names the version that is gone and offers Open versions (F05)');
  await pg.evaluate(() => { const api = window.__wsApi, p = api.project(); api.commit({ ...p, ext: { ...p.ext, F23: {} } }, 'no baseline'); });
  await pg.click(T('f36-kind-previous')); await pg.waitForSelector(T('f36-bl-why'), { timeout: 10000 });
  ok(await pg.isDisabled(T('f36-kind-baseline')) && /No baseline stored\. Use Another project, Previous version/.test(await text('f36-bl-why')), 'disabled with reason: Baseline is off and says what to use instead');

  console.log('I-03 Import from text');
  await openWin('F16');
  await pg.click(T('f16-text-open'));
  await pg.waitForSelector(T('f16-text'));
  ok(await pg.isVisible(T('tx-empty')) && await pg.isDisabled(T('tx-go')), 'empty: asks for text first and Import is off');
  ok(/^Import$/.test((await text('tx-go')).trim()) && /Disabled until at least one line parses\./.test(await text('tx-why')) && /nothing pasted\.$/.test((await text('tx-empty')).trim()), 'A-04 empty state: plain Import, "Disabled until at least one line parses."');
  { const l240 = Array.from({ length: 240 }, (_, i) => 'B' + i + '\tTask ' + i + '\t3').join('\n');
    await pg.evaluate((v) => { const el = document.querySelector('[data-testid="tx-text"]'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }, l240);
    await pg.waitForSelector(T('tx-loading'), { timeout: 5000 }).catch(() => {});
    ok(/Reading 240 lines \.\.\./.test(await text('tx-loading').catch(() => '')) && await pg.locator(T('tx-loading') + ' [role=progressbar]').count() === 1, 'A-04 loading: "Reading 240 lines ..." with a progress bar');
    await pg.waitForSelector(T('tx-counts'), { timeout: 10000 }); await pg.fill(T('tx-text'), ''); }
  const info = await pg.evaluate(() => { const p = window.__wsApp.project; return { res: (p.resources[0] || {}).id, first: p.activities[2].id, n: p.activities.length }; });
  const src = ['Code\tTask\tDur\tStart\tPred\tRes', 'BR-010\tSite mobilisation\t5\t04/01/27\t\t' + info.res, 'BR-020\tBored piling\t12\t11/01/27\tBR-010\t' + info.res, info.first + '\tRenamed by text\t6\t\t\t', 'BR-050\tGirder launching\t6\t31/13/27\tBR-020\t'].join('\n');
  await pg.evaluate(() => { window.__txLoad = ''; new MutationObserver(() => { const e = document.querySelector('[data-testid="tx-loading"]'); if (e) window.__txLoad = e.textContent; }).observe(document.body, { subtree: true, childList: true, characterData: true }); });
  const big = ['Code\tTask\tDur'].concat(Array.from({ length: 12480 }, (_, i) => 'BX-' + (i + 1) + '\tBulk row ' + (i + 1) + '\t3')).join('\n');
  await pg.evaluate((v) => { const el = document.querySelector('[data-testid="tx-text"]'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }, big);   // fill() types 12,000 lines through the textarea and stalls the page
  await pg.waitForSelector(T('tx-counts'), { timeout: 30000 });
  ok(/Reading 12,?48\d lines/.test(await pg.evaluate(() => window.__txLoad)) && await pg.locator(T('tx-loading')).count() === 0, 'a 12,000-line paste shows "Reading N lines ..." until the review is ready', await pg.evaluate(() => window.__txLoad));
  ok(/12,?480/.test(await text('tx-n-rows')), 'the big paste is reviewed in full');
  await pg.fill(T('tx-text'), src);
  await pg.waitForFunction(() => /^5 lines/.test(document.querySelector('[data-testid="tx-size"]').textContent), null, { timeout: 20000 }).catch(() => {});   // the parse runs on the deferred text
  ok(/5 lines/.test(await text('tx-size')) && /6 columns/.test(await text('tx-size')), 'the size chip counts lines and columns');
  await pg.click(T('tx-sep-tab'));   // one page: the Columns and Review sections show as soon as there is text
  ok(await pg.inputValue(T('tx-map-0')) === 'id' && await pg.inputValue(T('tx-map-5')) === 'res', 'the header names pick the fields');
  await pg.selectOption(T('tx-map-0'), 'skip'); await pg.selectOption(T('tx-map-1'), 'skip');
  ok(await pg.isVisible(T('tx-map-err')), 'no Activity ID and no name: the mapping error shows');
  ok(await pg.getAttribute(T('tx-map-0'), 'aria-invalid') === 'true' && /rgb\(194, 87, 58\)/.test(await pg.evaluate((s) => getComputedStyle(document.querySelector(s)).borderColor, T('tx-map-0'))), 'the Skip selects get a red border and aria-invalid');
  const mapErrorUsesErrorFill = await pg.locator(T('tx-map-err')).evaluate(el => {
    const probe = document.createElement('span');
    probe.style.backgroundColor = 'var(--bad-soft)';
    el.appendChild(probe);
    const expected = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return expected !== 'rgba(0, 0, 0, 0)' && getComputedStyle(el).backgroundColor === expected;
  });
  ok(mapErrorUsesErrorFill && await pg.isVisible(T('f16-text') + ' .imx-assumed') && /F4 · F12 import/.test(await text('f16-text')), 'the error uses the themed error fill, the kept note carries the ASSUMED badge, and the title carries the F4 tag');
  await pg.selectOption(T('tx-map-0'), 'id'); await pg.selectOption(T('tx-map-1'), 'name');
  await pg.fill(T('tx-map-name'), 'Excel paste, Bridge'); await pg.click(T('tx-map-save'));
  ok(await pg.evaluate(() => /Excel paste, Bridge/.test(localStorage.getItem('airl.import.textMaps.v1') || '')), 'the mapping is kept in the browser');
  ok(/rows 4/i.test(await text('tx-n-rows')) && /errors 1/i.test(await text('tx-n-errors')) && /3 \/ 0|2 \/ 1/.test(await text('tx-n-split')), 'review counts: 4 rows, 1 error, 2 new + 1 update', await text('tx-n-split'));
  ok(/is not a D-M-Y date/.test(await text('tx-row-4')) && await pg.locator(T('tx-review') + ' tbody tr').first().getAttribute('data-testid') === 'tx-row-4', 'the error row is first and names the bad date');
  await pg.selectOption(T('tx-order'), 'DMY');
  ok(/^Import 3 activities\s*3$/.test((await text('tx-go')).trim()), 'the Import button names the count and carries it as a badge', await text('tx-go'));
  await pg.click(T('tx-mode-update'));
  ok(/^Import 1 activity\s*1$/.test((await text('tx-go')).trim()), 'one row reads "Import 1 activity"', await text('tx-go'));
  await pg.click(T('tx-mode-both'));
  await pg.click(T('tx-go'));
  await pg.waitForSelector(T('f16-text'), { state: 'detached', timeout: 10000 });
  const after = await pg.evaluate((id) => { const p = window.__wsApp.project; return { n: p.activities.length, a: (p.activities.find(a => a.id === 'BR-020') || {}).dur, name: p.activities.find(a => a.id === id).name, links: (p.activities.find(a => a.id === 'BR-020') || { preds: [] }).preds.map(l => l.id).join() }; }, info.first);
  ok(after.n === info.n + 2 && after.a === 12 && after.links === 'BR-010' && after.name === 'Renamed by text', 'Import wrote 2 new rows and 1 update through the commit path', JSON.stringify(after));
  await pg.evaluate(() => window.__wsApp.undo()); await pg.waitForTimeout(400);
  const undone = await pg.evaluate(() => window.__wsApp.project.activities.length);
  ok(undone === info.n, 'one Undo takes the whole import back', undone);
  await pg.click(T('f16-text-open')); await pg.waitForSelector(T('f16-text'));
  await pg.keyboard.press('Escape');
  ok(await pg.locator(T('f16-text')).count() === 0, 'Esc closes the dialog');
  // A-04: the board's sample has no header line: F4 maps id, name, duration by position and says which line cannot be imported
  await pg.click(T('f16-text-open')); await pg.waitForSelector(T('f16-text'));
  await pg.fill(T('tx-text'), '1.7.1\tAbutment A backfill\t6\n1.7.2\tAbutment B backfill\t6\n1.8.1\tSurfacing\tx');
  ok(await pg.inputValue(T('tx-map-0')) === 'id' && await pg.inputValue(T('tx-map-1')) === 'name' && await pg.inputValue(T('tx-map-2')) === 'dur' && !(await pg.isChecked(T('tx-header'))), 'A-04: no header line: id, name, duration by position, header box off');
  ok(/2 of 3 rows ready/.test(await text('tx-ready-of')) && /Row 3 cannot be imported. Fix it or skip the row/.test(await text('tx-bad')) && /Import 2 activities/.test(await text('tx-go')) && !(await pg.isDisabled(T('tx-go'))), 'A-04: readout, the refused row and Import 2 activities: ' + await text('tx-ready-of'));
  await pg.keyboard.press('Escape');

  console.log('I-04 MSP UID key and WBS to code');
  const mspTask = (uid, name, wbs, lvl, sum, pred) => '<Task><UID>' + uid + '</UID><ID>' + uid + '</ID><Name>' + name + '</Name><Type>0</Type><IsNull>0</IsNull><WBS>' + wbs + '</WBS><OutlineNumber>' + wbs + '</OutlineNumber><OutlineLevel>' + lvl + '</OutlineLevel><Summary>' + sum + '</Summary>'
    + (sum ? '' : '<Duration>PT40H0M0S</Duration>') + (pred ? '<PredecessorLink><PredecessorUID>' + pred + '</PredecessorUID><Type>1</Type><LinkLag>0</LinkLag><LagFormat>7</LagFormat></PredecessorLink>' : '') + '</Task>';
  const mspFile = (name, tasks) => ({ name, mimeType: 'text/xml', buffer: Buffer.from('<?xml version="1.0"?><Project xmlns="http://schemas.microsoft.com/project"><SaveVersion>14</SaveVersion><Name>Synth</Name><StartDate>2026-01-05T08:00:00</StartDate><Tasks>' + mspTask(0, 'Synth', '0', 0, 1) + tasks + '</Tasks></Project>') });
  const v1 = mspFile('v1.xml', mspTask(1, 'Civil', '1', 1, 1) + mspTask(2, 'Piling', '1.1', 2, 1) + mspTask(11, 'Pile A', '1.1.1', 3, 0) + mspTask(12, 'Pile B', '1.1.2', 3, 0, 11) + mspTask(13, 'Deck', '1.2', 2, 0, 12) + mspTask(14, 'Parapet', '1.3', 2, 0, 13));
  const v2 = mspFile('v2.xml', mspTask(1, 'Civil', '1', 1, 1) + mspTask(2, 'Piling', '1.1', 2, 1) + mspTask(11, 'Pile A', '1.1.1', 3, 0) + mspTask(15, 'Test pile', '1.1.2', 3, 0, 11) + mspTask(12, 'Pile B revised', '1.1.3', 3, 0, 15) + mspTask(13, 'Deck', '1.2', 2, 0, 12));
  await openWin('F16');
  await pg.setInputFiles(T('f16-drop-input'), v1);
  await pg.waitForSelector(T('f16-msp-card'));
  ok(await pg.isDisabled(T('mm-key-uid')) && await pg.isVisible(T('mm-no-uid')), 'the open demo has no MSP UIDs: the UID key is off and the strip says why');
  ok(await pg.isChecked(T('mm-key-id')), 'the default key is Activity ID (today)');
  await pg.click(T('f16-to-dry')); await pg.click(T('f16-import'));
  await pg.waitForFunction(() => window.__wsApp.project.activities.length === 4, null, { timeout: 15000 });
  ok(await pg.evaluate(() => window.__wsApp.project.activities.map(a => a.id).join()) === '1.1.1,1.1.2,1.2,1.3' && !(await pg.evaluate(() => !!(window.__wsApp.project.ext || {}).F49)), 'first import with the defaults: the file as is, no user field added');
  await pg.click(T('f16-cancel'));
  await pg.setInputFiles(T('f16-drop-input'), v2);
  await pg.waitForSelector(T('f16-msp-card'));
  ok(!(await pg.isDisabled(T('mm-key-uid'))), 'the open schedule now carries UIDs: the UID key is on');
  const n = async (k) => (await text('mm-n-' + k)).match(/^\d+/)[0];
  ok(await n('matched') === '3', 'key Activity ID: 3 matched by id (the wrong tie shows as a conflict)', await text('mm-n-matched'));
  await pg.click(T('mm-key-uid'));
  ok([await n('matched'), await n('new'), await n('absent'), await n('conflicts')].join() === '3,1,1,2', 'key UID: matched 3, new 1, in project not in file 1, conflicts 2');
  ok(/kept at the end/.test(await text('mm-absent-note')), 'the absent activity is kept and flagged');
  ok(/Pile B/.test(await text('mm-name-conflict')) && await pg.isVisible(T('mm-keep-names')), 'the name conflict is named and Keep project names is offered');
  ok(/Pile B revised.*renamed.*1\.1\.2/.test(await text('mm-row-1.1.3')) && /^12\s*1\.1\.3/.test(await text('mm-row-1.1.3')), 'preview: the renamed task (file WBS 1.1.3) keeps the open id 1.1.2', await text('mm-row-1.1.3'));
  await pg.selectOption(T('mm-uid-field'), 'MSP_UID');
  await pg.click(T('mm-wbs-on'));
  ok(/1\.1 Civil › Piling$/.test(await text('mm-row-1.1.1')), 'WBS to code: the preview shows the code value and the level names', await text('mm-row-1.1.1'));
  await pg.selectOption(T('mm-levels'), '1');
  ok(/ 1 Civil$/.test(await text('mm-row-1.1.1')), 'Levels 1 limits the code and the names to the first level', await text('mm-row-1.1.1'));
  await pg.selectOption(T('mm-levels'), '0');
  await pg.click(T('f16-to-dry')); await pg.click(T('f16-import'));
  await pg.waitForFunction(() => window.__wsApp.project.activities.length === 5, null, { timeout: 15000 });
  const got = await pg.evaluate(() => { const p = window.__wsApp.project, a = id => p.activities.find(x => x.id === id), v = p.ext.F49.values; return { ids: p.activities.map(x => x.id).sort().join(), name: a('1.1.2').name, link: a('1.1.2').preds.map(l => l.id).join(), uid: v['1.1.2'].MSP_UID + '/' + v['1.1.2~2'].MSP_UID, st: v['1.3'].MSP_STATUS, code: p.ext.F16.codes['1.1.1']['WBS-MSP'] }; });
  ok(got.ids === '1.1.1,1.1.2,1.1.2~2,1.2,1.3' && got.name === 'Pile B revised' && got.link === '1.1.2~2', 'Import: renumbered to the open ids, links follow, the name follows the file', JSON.stringify(got));
  ok(got.uid === '12/15' && got.st === 'not in file' && got.code === '1.1', 'Import: UID field, the absent activity flagged, the WBS code set filled', JSON.stringify(got));
  await pg.click(T('f16-undo'));
  await pg.waitForFunction(() => window.__wsApp.project.activities.length === 4, null, { timeout: 10000 });
  ok(await pg.evaluate(() => window.__wsApp.project.activities.map(a => a.id).join()) === '1.1.1,1.1.2,1.2,1.3', 'Undo import brings the first import back');

  // I-04 states: UID missing, a UID twice, the viewer lock, the Reading line
  const noUidTask = (name, wbs) => mspTask(7, name, wbs, 2, 0).replace('<UID>7</UID>', '');
  await pg.click(T('f16-cancel'));
  await pg.setInputFiles(T('f16-drop-input'), mspFile('gaps.xml', mspTask(1, 'Civil', '1', 1, 1) + noUidTask('Form', '1.1') + noUidTask('Pour', '1.2') + mspTask(5, 'Cure', '1.3', 2, 0)));
  await pg.waitForSelector(T('f16-msp-card'));
  ok(/UID missing: 2 tasks have no UID/.test(await text('mm-uid-missing')) && /Form/.test(await text('mm-uid-missing')) && await pg.locator(T('mm-uid-twice')).count() === 0, 'I-04 empty state: tasks without a UID are counted and listed');
  await pg.click(T('f16-cancel'));
  await pg.setInputFiles(T('f16-drop-input'), mspFile('twice.xml', mspTask(1, 'Civil', '1', 1, 1) + mspTask(33, 'Pier P1 cap', '1.1', 2, 0) + mspTask(33, 'Pier P2 cap', '1.2', 2, 0)));
  await pg.waitForSelector(T('f16-msp-card'));
  ok(/UID 33 appears twice in the file \(tasks "Pier P1 cap" and "Pier P2 cap"\)/.test(await text('mm-uid-twice')), 'I-04 error state: the repeated UID names both tasks');
  await pg.click(T('mm-key-id'));
  ok(!(await pg.isDisabled(T('mm-import'))), 'a repeated UID does not stop an Activity ID import');
  if (!(await pg.isDisabled(T('mm-key-uid')))) { await pg.click(T('mm-key-uid')); ok(await pg.isDisabled(T('mm-import')), 'I-04 error state: key UID stops the import while a UID repeats'); }
  await pg.click(T('mm-key-id'));
  await pg.evaluate(() => import('/src/projects/role.ts').then(m => m.setRole('viewer')));
  await pg.waitForSelector(T('mm-viewer'), { timeout: 5000 });
  ok(await pg.isDisabled(T('mm-import')) && /Viewer role can preview the mapping, not import/.test(await text('mm-viewer')), 'I-04 role locked: Import is off and the card says a viewer can preview only');
  await pg.evaluate(() => import('/src/projects/role.ts').then(m => m.setRole('owner')));
  ok(await pg.isVisible(T('mm-preview')), 'the preview still shows for a viewer');
  ok(await pg.locator(T('f16-reading')).count() === 0, 'the Reading line is gone once the file is read');

  console.log('I-05 FTP SFTP cloud targets (F67 Targets tab, secrets on the server)');
  const PW = 'pw-Zx9-secret-77', bodies = [];
  pg.on('response', async r => { if (/\/api\/storage-targets/.test(r.url())) { try { bodies.push(await r.text()); } catch { /* none */ } } });
  const fake = net.createServer(s => {
    s.setEncoding('utf8'); s.write('220 Fake FTP\r\n'); let user = '';
    s.on('data', d => d.split('\r\n').filter(Boolean).forEach(line => {
      const [c, ...a] = line.split(' '), arg = a.join(' ');
      if (c === 'USER') { user = arg; s.write('331 pw\r\n'); } else if (c === 'PASS') s.write(user === 'planner' && arg === PW ? '230 in\r\n' : '530 no\r\n');
      else if (c === 'CWD') s.write(arg === '/plans' ? '250 ok\r\n' : '550 none\r\n'); else if (c === 'QUIT') { s.write('221 bye\r\n'); s.end(); } else s.write('502 no\r\n');
    }));
  });
  const fport = await new Promise(r => fake.listen(0, '127.0.0.1', () => r(fake.address().port)));
  await openWin('F67', { tab: 'targets' });
  await pg.waitForSelector(T('f67-tg'), { timeout: 20000 });
  await pg.waitForSelector(T('f67-tg-empty') + ',' + T('f67-tg-noserver'), { timeout: 10000 }).catch(() => {});   // the list is fetched after the tab shows
  ok(await pg.isVisible(T('f67-tg-empty')) && !(await pg.isVisible(T('f67-tg-noserver'))), 'the Targets tab reads the server: an empty list says so');
  ok(/^– empty/.test(await text('f67-tg-empty')) && /Publish \(F65\) can still download files/.test(await text('f67-tg-empty')) && /primary/.test(await pg.getAttribute(T('f67-tg-add'), 'class')), 'I-05: the empty state is the blue box with its chip, the F65 sentence and a primary Add target');
  ok(!(await pg.isVisible(T('f67-noround'))), 'the no-round note does not cover the Targets tab');
  await pg.click(T('f67-tg-add'));
  await pg.click(T('f67-tg-type-ftp'));
  ok(await pg.isVisible(T('f67-tg-ftp-note')), 'plain FTP warns that the password travels unencrypted');
  await pg.fill(T('f67-tg-name'), 'Site office'); await pg.fill(T('f67-tg-host'), '127.0.0.1'); await pg.fill(T('f67-tg-port'), String(fport));
  await pg.fill(T('f67-tg-user'), 'planner'); await pg.fill(T('f67-tg-password'), PW); await pg.fill(T('f67-tg-folder'), '/plans');
  ok(await pg.getAttribute(T('f67-tg-password'), 'type') === 'password', 'the password field is masked');
  await pg.click(T('f67-tg-save'));
  await pg.waitForSelector('[data-testid^="f67-tg-row-"]', { timeout: 10000 });
  ok(await pg.inputValue(T('f67-tg-password')) === '' && /set, leave blank/.test(await pg.getAttribute(T('f67-tg-password'), 'placeholder')), 'after Save the password field is empty and says it is set');
  ok(!(await pg.content()).includes(PW), 'the password is nowhere in the page');
  await pg.click(T('f67-tg-test'));
  await pg.waitForSelector(T('f67-tg-result'), { timeout: 15000 });
  ok(/Signed in/.test(await text('f67-tg-result')) && /folder \/plans found/.test(await text('f67-tg-result')), 'Test connection signs in and finds the folder', await text('f67-tg-result'));
  ok(/✓/.test(await pg.innerText('[data-testid^="f67-tg-last-"]')), 'the list keeps the result as the last test');
  await pg.fill(T('f67-tg-folder'), '/nowhere'); await pg.click(T('f67-tg-test'));
  await pg.waitForFunction(() => /cannot be opened/.test((document.querySelector('[data-testid="f67-tg-result"]') || {}).innerText || ''), null, { timeout: 15000 });
  ok(/Failed/.test(await text('f67-tg-result')), 'an unsaved wrong folder is tested as typed and reported as failed');
  await pg.fill(T('f67-tg-folder'), '/plans');
  await pg.click(T('f67-tg-clear-password'));
  await pg.waitForFunction(() => !document.querySelector('[data-testid="f67-tg-clear-password"]'), null, { timeout: 10000 });
  ok(true, 'Clear removes the stored password (the Clear button goes)');
  await pg.fill(T('f67-tg-password'), 'wrong'); await pg.click(T('f67-tg-test'));
  await pg.waitForFunction(() => /Sign-in refused/.test((document.querySelector('[data-testid="f67-tg-result"]') || {}).innerText || ''), null, { timeout: 15000 });
  ok(!/wrong/.test(await text('f67-tg-result')), 'a refused sign-in does not echo the password');
  await pg.click(T('f67-tg-add')); await pg.click(T('f67-tg-type-sftp'));
  ok(await pg.isVisible(T('f67-tg-sftp-note')) && await pg.isVisible(T('f67-tg-hostkey')), 'SFTP shows the host key field and says what the test covers');
  await pg.click(T('f67-tg-auth-key'));
  ok(await pg.isVisible(T('f67-tg-keyfile')) && await pg.isVisible(T('f67-tg-passphrase')) && !(await pg.isVisible(T('f67-tg-password'))), 'SFTP key sign-in: key file and passphrase instead of a password');
  ok(!(await pg.isVisible(T('f67-tg-keyname'))), 'I-05: no key readout while the key path is empty');
  await pg.fill(T('f67-tg-keyfile'), '/home/ops/.ssh/id_ed25519');
  ok(/^id_ed25519: the path is saved/.test(await text('f67-tg-keyname')), 'I-05: a key path shows its file name and what is (not) stored', await text('f67-tg-keyname'));
  await pg.click(T('f67-tg-type-cloud'));
  ok(await pg.isVisible(T('f67-tg-url')) && await pg.isVisible(T('f67-tg-token')) && !(await pg.isVisible(T('f67-tg-host'))), 'Cloud shows the endpoint URL, bucket and token');
  await pg.fill(T('f67-tg-name'), 'Bad cloud'); await pg.fill(T('f67-tg-url'), 'http://example.org/x'); await pg.click(T('f67-tg-save'));
  await pg.waitForSelector(T('f67-tg-error'), { timeout: 10000 });
  ok(/https|endpoint/i.test(await text('f67-tg-error')), 'a non-https cloud endpoint is refused with a message', await text('f67-tg-error'));
  await pg.click('[data-testid^="f67-tg-row-"]');
  await pg.click(T('f67-tg-delete'));
  ok(/Click again/.test(await text('f67-tg-delete')), 'Delete asks once more');
  await pg.click(T('f67-tg-delete'));
  await pg.waitForSelector(T('f67-tg-empty'), { timeout: 10000 });
  // I-05 board states: the host key with the day it was trusted, a slow test with its skeleton and Cancel test, Free Viewer edition read-only
  const FPK = 'SHA256:' + 'Qk3x'.padEnd(39, 'a') + '9mWc';
  await pg.click(T('f67-tg-add')); await pg.click(T('f67-tg-type-sftp'));
  await pg.fill(T('f67-tg-name'), 'Site office SFTP'); await pg.fill(T('f67-tg-host'), '127.0.0.1'); await pg.fill(T('f67-tg-hostkey'), FPK);
  await pg.click(T('f67-tg-save')); await pg.waitForSelector(T('f67-tg-hostkey-pin'), { timeout: 10000 });
  ok(/SHA256:Qk3x…9mWc \(trusted \d\d\/\d\d\/\d\d\)/.test(await text('f67-tg-hostkey-pin')), 'I-05: the pinned host key shows shortened with the day it was trusted', await text('f67-tg-hostkey-pin'));
  await pg.click(T('f67-tg-delete')); await pg.click(T('f67-tg-delete'));
  await pg.waitForSelector(T('f67-tg-empty'), { timeout: 10000 });
  const slow = net.createServer(() => {}); const sport = await new Promise(r => slow.listen(0, '127.0.0.1', () => r(slow.address().port)));
  await pg.click(T('f67-tg-add')); await pg.click(T('f67-tg-type-ftp'));
  await pg.fill(T('f67-tg-name'), 'Slow'); await pg.fill(T('f67-tg-host'), '127.0.0.1'); await pg.fill(T('f67-tg-port'), String(sport));
  await pg.click(T('f67-tg-test'));
  await pg.waitForSelector(T('f67-tg-skel'), { timeout: 5000 });
  ok(/Connecting to 127\.0\.0\.1/.test(await text('f67-tg-testing')) && /Cancel test/.test(await text('f67-tg-stop')), 'I-05: a running test shows skeleton bars and a Cancel test button');
  await pg.click(T('f67-tg-stop'));
  await pg.waitForFunction(() => !document.querySelector('[data-testid="f67-tg-skel"]'), null, { timeout: 5000 });
  ok(!(await pg.isVisible(T('f67-tg-result'))), 'Cancel test ends the wait without a result');
  slow.close();
  await pg.evaluate(() => localStorage.setItem('airl.edition.v1', JSON.stringify({ edition: 'viewer' })));
  await openWin('F67', { tab: 'targets' });
  await pg.waitForSelector(T('f67-tg-locked'), { timeout: 15000 });
  ok(await pg.isDisabled(T('f67-tg-add')) && /dash/.test(await pg.getAttribute(T('f67-tg-add'), 'class')) && /paid edition/.test(await text('f67-tg-locked')), 'I-05: the Free Viewer edition keeps the tab, Add target is dashed and disabled and the reason is given');
  await pg.evaluate(() => localStorage.removeItem('airl.edition.v1'));
  ok(bodies.length > 5 && !bodies.join('\n').includes(PW), 'no server answer of this run held the password (' + bodies.length + ' answers)');
  fake.close();

  console.log('I-06 hosted web viewer (F67 Web tab publishes, the page signs in and takes entries)');
  await ctx.request.delete(BASE + '/api/web-viewer/smoke-site');   // a clean start when an earlier run stopped half way
  await openWin('F67', { tab: 'web' });
  await pg.click(T('f67-new'));
  await pg.waitForSelector(T('f67-hv-users') + ', ' + T('f67-hv-noserver'), { timeout: 20000 });
  ok(!(await pg.isVisible(T('f67-hv-noserver'))) && await pg.isVisible(T('f67-hv-users')), 'the Web tab offers the hosted viewer when the server layer is there');
  await pg.fill(T('f67-hv-slug'), 'smoke-site');
  ok(/\/view\/smoke-site$/.test(await text('f67-hv-url')), 'the page address is shown');
  await pg.click(T('f67-hv-publish'));
  await pg.waitForSelector(T('f67-hv-error'), { timeout: 10000 });
  ok(/at least one manager/.test(await text('f67-hv-error')), 'Publish without a code says what is missing');
  await pg.click(T('f67-hv-gen-M1'));
  const code = await pg.inputValue(T('f67-hv-code-M1')), user = await pg.inputValue(T('f67-hv-user-M1'));
  ok(code.length === 12 && /^[a-zA-Z2-9]+$/.test(code), 'Generate fills a 12 character code without look-alike characters');
  await pg.click(T('f67-hv-publish'));
  await pg.waitForFunction(() => /waiting/.test((document.querySelector('[data-testid="f67-hv-state-M1"]') || {}).innerText || ''), null, { timeout: 15000 });
  ok(!(await pg.isDisabled(T('f67-hv-fetch'))) && await pg.isVisible(T('f67-hv-open')), 'published: the manager waits, Open page and Take returns are on');
  const mgrActs = await pg.evaluate(() => { const r = window.__wsApp.project.ext.F67.rounds[0], p = window.__wsApp.project; return { phase: r.managers[0].phase, n: p.activities.filter(a => a.dur > 0 && a.status !== 'Complete' && String(a.wbs || '').split(' / ')[0] === r.managers[0].phase).length }; });
  const vctx = await browser.newContext({ viewport: { width: 1100, height: 800 } }), vp = await vctx.newPage();
  const verrors = []; vp.on('pageerror', e => verrors.push(e.message)); vp.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) verrors.push(m.text().slice(0, 160)); });
  await vp.goto(BASE + '/view/smoke-site');
  await vp.waitForSelector('#f-login');
  ok(await vp.isHidden('#v-main'), 'the page opens on the sign-in form, no plan data before sign-in');
  await vp.fill('#u', user); await vp.fill('#pw', 'wrong-password');
  await vp.click('#go'); await vp.waitForSelector('#login-err:not([hidden])', { timeout: 10000 });
  ok(/not right/.test(await vp.innerText('#login-err')), 'a wrong password shows one error that does not say which part failed');
  await vp.fill('#pw', code); await vp.check('#show');
  ok(await vp.getAttribute('#pw', 'type') === 'text', 'Show password reveals the field');
  await vp.click('#go'); await vp.waitForSelector('#v-main:not([hidden])', { timeout: 10000 });
  ok(await vp.isHidden('#v-login'), 'after sign-in the sign-in form is gone');
  ok(await vp.locator('#rows tr').count() === mgrActs.n && mgrActs.n > 0, 'My activities lists exactly the open activities of the manager phase (' + mgrActs.n + ')');
  await vp.locator('#rows .pick').first().click();
  await vp.fill('#e-pct', '40'); await vp.fill('#e-rem', '6'); await vp.fill('#e-note', 'Rebar late <b>1</b> day');
  ok(/Remaining duration/.test(await vp.innerText('label[for=e-rem]')) && /ASSUMED/.test(await vp.innerText('label[for=e-rem]')), 'the entry form has the Remaining duration field, tagged ASSUMED');
  ok(/Submit 1 change$/.test(await vp.innerText('#submit')), 'the submit button counts the changes');
  await vp.click('#draft'); await vp.waitForSelector('#banner:not([hidden])', { timeout: 10000 });
  ok(/Draft saved/.test(await vp.innerText('#banner')), 'Save draft keeps the entry on the server');
  await vp.fill('#e-pct', '140');
  ok(/^Enter 0 to 100\.$/.test((await vp.innerText('#e-pct-err')).replace(/^\W+/, '').trim()) && await vp.getAttribute('#e-pct', 'aria-invalid') === 'true', 'a percent above 100 shows "Enter 0 to 100." under the field at once, field marked invalid');
  await vp.click('#submit');
  ok(await vp.isVisible('#e-pct-err') && !/Submitted/.test(await vp.innerText('#banner')), 'Submit with a percent above 100 is refused before anything is sent');
  await vp.fill('#e-pct', '40'); await vp.click('#submit');
  await vp.waitForFunction(() => /Submitted 1 changes/.test((document.getElementById('banner') || {}).innerText || ''), null, { timeout: 10000 });
  await vp.click('#t-gantt');
  ok(await vp.locator('#gantt rect').count() > 2 && await vp.locator('#kpis .kpi').count() === 4, 'the Gantt and dashboard page draws read-only bars and four KPIs');
  await vp.setViewportSize({ width: 390, height: 800 });
  ok(await vp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'phone width: the page does not scroll sideways');
  await vp.click('#t-act');
  ok((await vp.evaluate(() => document.getElementById('out').getBoundingClientRect().height)) >= 44, 'phone width: the buttons are at least 44 px tall');
  await pg.click(T('f67-hv-fetch'));
  await pg.waitForFunction(() => { const r = window.__wsApp.project.ext.F67.rounds[0]; return r.returns && r.returns.M1; }, null, { timeout: 15000 });
  const ret = await pg.evaluate(() => window.__wsApp.project.ext.F67.rounds[0].returns.M1);
  ok(ret.channel === 'web' && ret.entries.length === 1 && ret.entries[0].pct === 40, 'Take returns stages the entry as an F67 return (percent 40)', JSON.stringify(ret.entries));
  ok((await text('f67-hv-notes')).includes('<b>1</b>'), 'the note shows as plain text, not as markup');
  ok(/remaining duration 6 d/.test(await text('f67-hv-notes')) && ret.entries.length === 1 && !('remDays' in ret.entries[0]), 'the remaining duration reaches the planner as a line and is not staged into the F67 return');
  ok(await vp.evaluate(() => document.body.innerHTML.includes('<b>1</b>') === false), 'the note is not rendered as markup on the page either');
  await vp.locator('#rows .pick').first().click(); await vp.fill('#e-pct', '55');
  await vctx.clearCookies(); await vp.click('#draft');
  await vp.waitForSelector('#v-login:not([hidden])', { timeout: 10000 });
  ok(/Your session ended\. Sign in again; unsent changes are kept in this browser\./.test(await vp.innerText('#session-msg')) && await vp.isHidden('#v-main'), 'Session ended: back on the sign-in form with the board text');
  ok(await vp.evaluate(() => Object.keys(localStorage).some(k => /unsent/.test(k) && /55/.test(localStorage.getItem(k)))), 'the unsent change is kept in this browser');
  await vp.fill('#u', user); await vp.fill('#pw', code); await vp.click('#go'); await vp.waitForSelector('#v-main:not([hidden])', { timeout: 10000 });
  ok(/Submit 1 change$/.test(await vp.innerText('#submit')) && /restored/.test(await vp.innerText('#banner')), 'after signing in again the unsent change is back (counted, banner says so)');
  await vp.click('#out');
  await vp.waitForSelector('#v-login:not([hidden])');
  ok(await vp.evaluate(() => fetch(location.pathname + '/api/data', { credentials: 'same-origin' }).then(r => r.status)) === 401, 'after Sign out the session is gone');
  // board states: view only (dashed disabled Submit + reason under it) and empty (info panel naming the round)
  const rows1 = [{ id: 'X-1', name: 'Wall', planStart: '2027-02-01', planFinish: '2027-02-10', now: 0, status: 'not started' }];
  const put = await ctx.request.put(BASE + '/api/web-viewer/smoke-states', { data: { title: 'States plan', round: { id: 'R-9', dataDate: '2027-10-12' }, rows: { A: rows1, B: [] }, users: [{ user: 'v.view', password: 'view-pass-123', managerId: 'A', name: 'V', access: 'view' }, { user: 'e.empty', password: 'empty-pass-123', managerId: 'B', name: 'E', access: 'enter' }], gantt: [], kpi: { finish: '', pct: 0, criticalLeft: 0, dataDate: '2027-10-12' } } });
  ok(put.ok(), 'states site published');
  await vp.goto(BASE + '/view/smoke-states'); await vp.waitForSelector('#f-login');
  ok(/self-service reset\s*ASSUMED/.test(await vp.innerText('#f-login')), 'the sign-in form tags "no self-service reset" ASSUMED');
  await vp.fill('#u', 'v.view'); await vp.fill('#pw', 'wrong-pass-0'); await vp.click('#go'); await vp.waitForSelector('#login-err:not([hidden])');
  ok(/4 tries left/.test(await vp.innerText('#login-err')) && /ASSUMED/.test(await vp.innerText('#login-err')), 'the wrong-password error counts the tries and carries the ASSUMED tag');
  await vp.fill('#pw', 'view-pass-123'); await vp.click('#go'); await vp.waitForSelector('#v-main:not([hidden])');
  ok(await vp.isDisabled('#submit') && (await vp.getAttribute('#submit', 'class')).split(' ').includes('ro') && /Your access is "view"/.test(await vp.innerText('#view-only')) && /not enter progress/.test(await vp.innerText('#view-only')) && await vp.isDisabled('#e-rem'), 'View only: the form shows, Submit is dashed and disabled, the reason sits under it');
  await vp.click('#out'); await vp.waitForSelector('#v-login:not([hidden])');
  await vp.fill('#u', 'e.empty'); await vp.fill('#pw', 'empty-pass-123'); await vp.click('#go'); await vp.waitForSelector('#v-main:not([hidden])');
  ok(/empty/.test(await vp.innerText('#empty')) && /Nothing is assigned to you in round 12 Oct\. Ask the planner to include you\./.test(await vp.innerText('#empty')) && await vp.isHidden('#tblwrap'), 'Empty: the info panel names the round and the empty table is not drawn');
  await ctx.request.delete(BASE + '/api/web-viewer/smoke-states');
  ok(verrors.length === 0, 'no errors on the viewer page', verrors.join(' | '));
  await pg.click(T('f67-hv-unpublish')); await pg.click(T('f67-hv-unpublish'));
  await pg.waitForFunction(() => /not published/.test((document.querySelector('[data-testid="f67-hv-state-M1"]') || {}).innerText || ''), null, { timeout: 10000 });
  ok(await vp.evaluate(() => fetch(location.pathname).then(r => r.status)) === 404, 'Take down: the page is gone');
  await vctx.close();
  await pg.evaluate(() => localStorage.setItem('airl.edition.v1', JSON.stringify({ edition: 'lite' })));
  await openWin('F67', { tab: 'web' });
  await pg.click(T('f67-new'));
  await pg.waitForSelector(T('f67-hv-locked'), { timeout: 20000 });
  ok(/server feature of a paid edition/.test(await text('f67-hv-locked')) && /offline simulation/.test(await text('f67-hv-locked')) && await pg.locator(T('f67-hv-publish')).count() === 0, 'Lite: the hosted viewer is locked with the board text and no publish button, the Web tab stays');
  await pg.evaluate(() => localStorage.removeItem('airl.edition.v1'));
  console.log('I-09 XER field parity (measured) and IFC 4D binding (F12)');
  await openWin('F12');
  ok(!(await pg.isVisible(T('f12-parity'))), 'the parity table belongs to the XER format: not shown for MS Project XML');
  await pg.click(T('f12-fmt-xer'));
  await pg.waitForSelector(T('f12-parity-table'));
  const pst = await pg.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-testid^="f12-parity-"][data-state]')].map(r => [r.getAttribute('data-testid').slice(11), r.getAttribute('data-state')])));
  ok(Object.keys(pst).length === 20, 'the parity table lists 20 fields', Object.keys(pst).length);
  ok(pst.activity === 'written' && pst.cstr2 === 'written' && pst.rate === 'approximated' && pst.notes === 'written' && pst.sched === 'dropped', 'results are the measured ones (secondary constraint and notes written, rate approximated, scheduling options dropped)', JSON.stringify(pst));
  ok(/written/i.test(await text('f12-parity-sum')) && /dropped/i.test(await text('f12-parity-sum')), 'the summary chip counts the three results');
  ok(/F12 \/ F47/.test(await text('f12-ref')), 'the head carries the F12 / F47 Spider reference chip');
  ok(/Round-trip/.test(await pg.innerText(T('f12-parity-activity'))) && pst.asgcost === 'dropped' && /TASKRSRC: target_cost/.test(await pg.innerText(T('f12-parity-asgcost'))), 'activity row notes the round-trip check; the cost-per-assignment row is measured (dropped)');
  ok(/TASK/.test(await pg.innerText(T('f12-parity-cstr1'))) && /cstr_type/.test(await pg.innerText(T('f12-parity-cstr1'))), 'a row names its P6 table and columns');
  ok(/source XER|imported source/.test(await pg.innerText(T('f12-parity-sched'))), 'a dropped row says it is written back from an imported source');

  // disabled with reason: cut to 1 character with Refuse blocks the export, the button keeps its name and the reason sits under it
  await pg.check(T('f12-xer-cut')); await pg.fill(T('f12-xer-len'), '1'); await pg.selectOption(T('f12-xer-mode'), 'refuse');
  await pg.waitForFunction(() => { const b = document.querySelector('[data-testid="f12-export"]'); return b && b.disabled; }, null, { timeout: 5000 });
  ok(/Export \.xer/.test(await text('f12-export')) && /Fidelity report has \d+ errors?/.test(await text('f12-blocked-why')) && await pg.getAttribute(T('f12-export'), 'aria-describedby') === 'f12-blocked-why', 'blocked export: the button keeps its label, is off, and the reason is shown with it', await text('f12-export'));
  await pg.uncheck(T('f12-xer-cut'));
  ok(!(await pg.isVisible(T('f12-blocked-why'))) && !(await pg.isDisabled(T('f12-export'))), 'fixing the option clears the reason and turns Export back on');
  await pg.click(T('f12-tab-ifc'));
  await pg.waitForSelector(T('f12-ifc-none'));
  ok(/nothing is uploaded, it is read in the browser/.test(await text('f12-ifc-none')), 'empty IFC state says nothing is uploaded');
  ok(await pg.isDisabled(T('f12-ifc-open')) === false, 'IFC tab: Open IFC file is on');
  await pg.setInputFiles(T('f12-ifc-file'), { name: 'bad.ifc', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await pg.waitForSelector(T('f12-ifc-msg'));
  await pg.setInputFiles(T('f12-ifc-file'), { name: 'old.ifc', mimeType: 'text/plain', buffer: Buffer.from("ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC9'));\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;") });
  await pg.waitForFunction(() => /IFC9/.test((document.querySelector('[data-testid="f12-ifc-msg"]') || {}).innerText || ''), null, { timeout: 5000 });
  ok(/Export IFC4 from the modelling tool/.test(await text('f12-ifc-msg')), 'an unsupported schema says to export IFC4 from the modelling tool');
  await pg.setInputFiles(T('f12-ifc-file'), { name: 'bad.ifc', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await pg.waitForFunction(() => /not an IFC/.test((document.querySelector('[data-testid="f12-ifc-msg"]') || {}).innerText || ''), null, { timeout: 5000 });
  const malformedIfc = pg.getByTestId('f12-ifc-msg');
  ok((await malformedIfc.getAttribute('role')) === 'alert' && /not an IFC file.*IFC STEP header or end marker is missing/.test(await malformedIfc.innerText()), 'a file that is not IFC is refused with its missing STEP header or end marker');
  const pick = await pg.evaluate(() => {
    const A = window.__wsApp.project.activities, w = (s) => [...new Set(String(s).toLowerCase().split(/[^a-z0-9]+/).filter(x => x.length >= 3))];
    const ok = A.filter(a => w(a.name).length >= 2 && !A.some(b => b !== a && w(a.name).every(x => w(b.name).includes(x))));
    return { a: ok[0] && ok[0].name, id: ok[0] && ok[0].id, other: A.find(x => x !== ok[0] && x.dur > 0).id };
  });
  ok(pick.a, 'the demo project has an activity with a distinct name to bind by name');
  const ifc = "ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n#1=IFCWALL('g1',$,'" + pick.a.replace(/'/g, "''") + ":1',$);\n#2=IFCWALL('g2',$,'" + pick.a.replace(/'/g, "''") + ":2',$);\n#3=IFCSLAB('g3',$,'Zzqx unmatched deck',$);\nENDSEC;\nEND-ISO-10303-21;";
  await pg.setInputFiles(T('f12-ifc-file'), { name: 'synthetic.ifc', mimeType: 'text/plain', buffer: Buffer.from(ifc) });
  await pg.waitForSelector(T('f12-ifc-table'));
  ok(/IFC4 · 3 elements/.test(await text('f12-ifc-summary')) && /3 unbound/.test(await text('f12-ifc-unbound')), 'IFC4, 3 elements in 2 groups, all unbound', await text('f12-ifc-summary'));
  ok(await pg.locator(T('f12-ifc-table') + ' tbody tr').count() === 2, 'the binding table has one row per element group (two walls share one)');
  await pg.click(T('f12-ifc-auto'));
  await pg.waitForSelector(T('f12-ifc-msg'));
  ok(/1 groups bound by name/.test(await text('f12-ifc-msg')) && /2 bound/.test(await text('f12-ifc-bound')) && /1 unbound/.test(await text('f12-ifc-unbound')), 'Auto-bind binds the group that matches an activity name (2 elements) and leaves the other', await text('f12-ifc-msg'));
  ok(await pg.evaluate((id) => Object.values(window.__wsApp.project.ext.F12.ifc.bind).includes(id), pick.id), 'the binding is kept on the project (ext.F12.ifc), not the file');
  const unb = await pg.evaluate(() => [...document.querySelectorAll('[data-testid^="f12-ifc-row-"]')].findIndex(r => /unbound/i.test(r.innerText)));
  await pg.click(T('f12-ifc-pick-' + unb));
  await pg.selectOption(T('f12-ifc-act'), pick.other);
  await pg.click(T('f12-ifc-bind'));
  await pg.waitForFunction(() => /3 bound/i.test((document.querySelector('[data-testid="f12-ifc-bound"]') || {}).innerText || ''), null, { timeout: 5000 }).catch(() => {});
  ok(/3 bound/i.test(await text('f12-ifc-bound')) && /0 unbound/i.test(await text('f12-ifc-unbound')), 'Bind by hand takes the last group: 3 bound, 0 unbound');
  const end = +(await pg.getAttribute(T('f12-ifc-day'), 'max'));
  await pg.fill(T('f12-ifc-day'), String(end));
  ok(/Done: 3/.test(await text('f12-ifc-n-done')) && /^\d{4}-\d\d-\d\d$/.test(await text('f12-ifc-date')), 'at the last day every bound element is done and the date is shown');
  await pg.fill(T('f12-ifc-day'), '0');
  const c0 = await pg.evaluate(() => ['done', 'progress', 'notstarted'].map(k => +document.querySelector('[data-testid="f12-ifc-n-' + k + '"]').innerText.replace(/\D+/g, '')));
  ok(c0.reduce((a, b) => a + b, 0) === 3 && c0[0] < 3, 'at day 0 the three elements are split by status and not all done', JSON.stringify(c0));
  ok(await pg.locator(T('f12-ifc-tiles') + ' .imx-tile').count() === 2, 'the schematic shows one tile per element group');
  await pg.click(T('f12-ifc-unbind'));
  ok(/1 unbound/.test(await text('f12-ifc-unbound')), 'Unbind releases the selected group');
  await pg.click(T('f12-ifc-clear'));
  await pg.waitForSelector(T('f12-ifc-none'));
  ok(await pg.evaluate(() => !(window.__wsApp.project.ext || {}).F12), 'Forget this model removes the binding from the project');
  await pg.click(T('f12-tab-export'));
  await pg.waitForSelector(T('f12-formats'));
  ok(await pg.isVisible(T('f12-export')), 'back on the Export tab the dialog is unchanged');
} catch (e) {
  console.log('  ✗ ' + (e?.stack || e)); fails++;
}
ok(errors.length === 0, 'no page errors', errors.join(' | '));
await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
