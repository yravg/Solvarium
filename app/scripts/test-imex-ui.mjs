// UI smoke of the import / export / print boards (mock solvarium-ui-mock-import-export-print) through the workspace dev harness. Synthetic data only (the harness demo project).
// I-01 Transfer to results statistics (F47 dialog), I-02 Data distribution (F66 results).
// Usage: UI_URL=http://localhost:33185 node scripts/test-imex-ui.mjs      (npx vite --port 33185 first)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33185';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (!c && got !== undefined ? '  → ' + got : '')); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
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
  const label0 = await pg.inputValue(T('tr-label'));
  ok(/CPM/.test(label0), 'the default label names the source', label0);
  ok(!(await pg.isDisabled(T('tr-go'))), 'Transfer is enabled with a CPM calculation');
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

  console.log('I-02 Data distribution');
  await openWin('F66', { tab: 'risks' });
  const act = await pg.evaluate(() => { const c = window.__wsApi.cpm(); return window.__wsApp.project.activities.find(a => a.dur > 0 && c.TF[a.id] === 0).id; });
  const set = async (id, v) => { await pg.fill(T(id), String(v)); await pg.press(T(id), 'Enter'); };
  await set('f66-ev-id', 'R1'); await set('f66-ev-type', 'Supply'); await set('f66-ev-acts', act); await set('f66-ev-prob', 60);
  await pg.click(T('f66-ev-add'));
  await pg.waitForSelector(T('f66-ev-R1'));
  await pg.click(T('f66-run'));
  await pg.waitForSelector(T('f66-dist'), { timeout: 90000 });
  ok(await pg.locator(T('f66-dist-chart') + ' svg').count() === 1 && await pg.locator(T('f66-dist-chart') + ' rect').count() > 3, 'the histogram is drawn');
  ok(await pg.locator(T('f66-dist-chart') + ' polyline').count() === 1 && /P50/.test(await text('f66-dist-chart')), 'the cumulative line and the labelled percentile markers are drawn');
  for (const p of [10, 50, 80, 90]) ok(await pg.isVisible(T('f66-dist-p' + p)), 'row P' + p + ' is shown');
  await pg.uncheck(T('f66-dist-cum'), { force: true });
  ok(await pg.locator(T('f66-dist-chart') + ' polyline').count() === 0, 'the cumulative line switches off');
  await pg.check(T('f66-dist-cum'), { force: true });
  await pg.selectOption(T('f66-dist-bins'), '10');
  ok(await pg.locator(T('f66-dist-chart') + ' rect').count() <= 12, 'fewer bins draw fewer bars');
  await pg.selectOption(T('f66-dist-q'), 'cost').catch(() => {});
  const q = await pg.inputValue(T('f66-dist-q'));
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
  ok(/stand-in|Stand-in/.test(await text('f42-sample-finmat')), 'the FinMat card says it is a stand-in', await text('f42-sample-finmat'));

  console.log('I-08 F36 comparison: category rail and per-row books');
  await openWin('F36');
  const mk = await pg.evaluate(async () => {
    const a = window.__wsApp, p = await a.projApi.createProject({ from_template: 'demo-riv', code: 'DEMO-RIV', cutoff_date: '2024-07-15' });
    await a.projLoad(); await a.projOpen((await a.projApi.projects()).find(x => x.id === p.id), p.cutoffs[0].id);
    await new Promise(r => setTimeout(r, 400));
    const api = window.__wsApi, pr = api.project(), { normalizeModel } = await import('/src/workspace/logic/costModel.js');
    const m = normalizeModel(undefined, pr), gone = m.components[0].code; // the compared version must have SAVED its F32 for Create to read it
    api.commit({ ...pr, ext: { ...(pr.ext || {}), F32: m } }, 'F32 saved');
    await a.projSaveVersion((a.projActive()).cutoff.id); // Update 2 holds every component
    const p2 = api.project();
    api.commit({ ...p2, activities: p2.activities.map(x => (x.id === 'A4' ? { ...x, dur: x.dur + 4 } : x)), ext: { ...(p2.ext || {}), F23: { baseline: { code: 'DEMO-RIV', version: '2', storage: 'local' } }, F32: { ...m, components: m.components.slice(1) } } }, 'A4 +4, one component fewer');
    return { gone };
  });
  await pg.waitForSelector(T('f36-table'), { timeout: 20000 });
  ok(await pg.isVisible(T('f36-rail')), 'the category rail is shown beside the table');
  ok(await pg.locator(T('f36-rail') + ' .imx-catrow').count() >= 10, 'the rail lists every category');
  ok(await pg.isVisible(T('f36-cat-box-costs')) && /NEW/.test(await text('f36-cat-costs')), 'a new category carries the NEW chip');
  ok(await pg.isDisabled(T('f36-cat-box-rollup')), 'an always-compared category has a disabled box');
  const n0 = +(await text('f36-cat-n-inputs'));
  ok(n0 >= 1 && /Original duration/.test(await text('f36-table')), 'inputs: the A4 duration change is counted and listed (' + n0 + ')');
  await pg.click(T('f36-cat-box-inputs')); await pg.waitForTimeout(400);
  ok(await text('f36-cat-n-inputs') === '—' && !/Original duration/.test(await text('f36-table')), 'unticking a category drops its count and its rows');
  await pg.click(T('f36-cat-box-inputs')); await pg.waitForTimeout(400);
  ok(+(await text('f36-cat-n-inputs')) === n0 && /Original duration/.test(await text('f36-table')), 'ticking it again restores them');
  await pg.click(T('f36-cat-inputs')); await pg.waitForTimeout(250);
  ok(await pg.getAttribute(T('f36-cat-inputs'), 'aria-pressed') === 'true' && await pg.locator('[data-testid^="f36-row-"]:not([data-testid="f36-row-inputs"])').count() === 0, 'clicking a name narrows the table to that category');
  await pg.click(T('f36-cat-all'));
  await pg.click(T('f36-create-opt')); await pg.waitForSelector(T('f36-book-rows'), { timeout: 10000 });
  ok(await pg.isVisible(T('f36-book-components:' + mk.gone)), 'the create option lists the component only the compared version has');
  await pg.uncheck(T('f36-book-box-components:' + mk.gone), { force: true });
  ok(!(await text('f36-create-n')).includes(mk.gone), 'an unticked row leaves the create summary');
  await pg.check(T('f36-book-box-components:' + mk.gone), { force: true });
  await pg.click(T('f36-create-go')); await pg.waitForSelector(T('f36-ok'), { timeout: 10000 });
  ok(await pg.evaluate((c) => window.__wsApp.project.ext.F32.components.some(x => x.code === c), mk.gone), 'Create adds the ticked row to the open project');

  console.log('I-03 Import from text');
  await openWin('F16');
  await pg.click(T('f16-text-open'));
  await pg.waitForSelector(T('f16-text'));
  ok(await pg.isVisible(T('tx-empty')) && await pg.isDisabled(T('tx-next')), 'empty: asks for text first and Next is off');
  const info = await pg.evaluate(() => { const p = window.__wsApp.project; return { res: (p.resources[0] || {}).id, first: p.activities[2].id, n: p.activities.length }; });
  const src = ['Code\tTask\tDur\tStart\tPred\tRes', 'BR-010\tSite mobilisation\t5\t04/01/27\t\t' + info.res, 'BR-020\tBored piling\t12\t11/01/27\tBR-010\t' + info.res, info.first + '\tRenamed by text\t6\t\t\t', 'BR-050\tGirder launching\t6\t31/13/27\tBR-020\t'].join('\n');
  await pg.fill(T('tx-text'), src);
  ok(/5 lines/.test(await text('tx-size')) && /6 columns/.test(await text('tx-size')), 'the size chip counts lines and columns');
  await pg.selectOption(T('tx-sep'), 'tab');
  await pg.click(T('tx-step-2'));
  ok(await pg.inputValue(T('tx-map-0')) === 'id' && await pg.inputValue(T('tx-map-5')) === 'res', 'the header names pick the fields');
  await pg.selectOption(T('tx-map-0'), 'skip'); await pg.selectOption(T('tx-map-1'), 'skip');
  ok(await pg.isVisible(T('tx-map-err')), 'no Activity ID and no name: the mapping error shows');
  await pg.selectOption(T('tx-map-0'), 'id'); await pg.selectOption(T('tx-map-1'), 'name');
  await pg.fill(T('tx-map-name'), 'Excel paste, Bridge'); await pg.click(T('tx-map-save'));
  ok(await pg.evaluate(() => /Excel paste, Bridge/.test(localStorage.getItem('airl.import.textMaps.v1') || '')), 'the mapping is kept in the browser');
  await pg.click(T('tx-step-3'));
  ok(/Rows 4/.test(await text('tx-n-rows')) && /Errors 1/.test(await text('tx-n-errors')) && /3 \/ 0|2 \/ 1/.test(await text('tx-n-split')), 'review counts: 4 rows, 1 error, 2 new + 1 update', await text('tx-n-split'));
  ok(/is not a D-M-Y date/.test(await text('tx-row-4')) && await pg.locator(T('tx-review') + ' tbody tr').first().getAttribute('data-testid') === 'tx-row-4', 'the error row is first and names the bad date');
  await pg.click(T('tx-step-1')); await pg.selectOption(T('tx-order'), 'DMY'); await pg.click(T('tx-step-3'));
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
  ok(/Pile B revised.*renamed.*1\.1\.2/.test(await text('mm-row-1.1.3')), 'preview: the renamed task (file WBS 1.1.3) keeps the open id 1.1.2', await text('mm-row-1.1.3'));
  await pg.selectOption(T('mm-uid-field'), 'MSP_UID');
  await pg.click(T('mm-wbs-on'));
  ok(/1\.1/.test(await text('mm-row-1.1.1')), 'WBS to code: the preview shows the code value');
  await pg.selectOption(T('mm-levels'), '1');
  ok(/ 1$/.test(await text('mm-row-1.1.1')), 'Levels 1 limits the code to the first level');
  await pg.selectOption(T('mm-levels'), '0');
  await pg.click(T('f16-to-dry')); await pg.click(T('f16-import'));
  await pg.waitForFunction(() => window.__wsApp.project.activities.length === 5, null, { timeout: 15000 });
  const got = await pg.evaluate(() => { const p = window.__wsApp.project, a = id => p.activities.find(x => x.id === id), v = p.ext.F49.values; return { ids: p.activities.map(x => x.id).sort().join(), name: a('1.1.2').name, link: a('1.1.2').preds.map(l => l.id).join(), uid: v['1.1.2'].MSP_UID + '/' + v['1.1.2~2'].MSP_UID, st: v['1.3'].MSP_STATUS, code: p.ext.F16.codes['1.1.1']['WBS-MSP'] }; });
  ok(got.ids === '1.1.1,1.1.2,1.1.2~2,1.2,1.3' && got.name === 'Pile B revised' && got.link === '1.1.2~2', 'Import: renumbered to the open ids, links follow, the name follows the file', JSON.stringify(got));
  ok(got.uid === '12/15' && got.st === 'not in file' && got.code === '1.1', 'Import: UID field, the absent activity flagged, the WBS code set filled', JSON.stringify(got));
  await pg.click(T('f16-undo'));
  await pg.waitForFunction(() => window.__wsApp.project.activities.length === 4, null, { timeout: 10000 });
  ok(await pg.evaluate(() => window.__wsApp.project.activities.map(a => a.id).join()) === '1.1.1,1.1.2,1.2,1.3', 'Undo import brings the first import back');
} catch (e) {
  console.log('  ✗ ' + (e && e.message ? e.message.split('\n')[0] : e)); fails++;
}
ok(errors.length === 0, 'no page errors', errors.join(' | '));
await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
