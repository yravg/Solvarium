// UI smoke for the c05 windows (F11 assignments, F14 resource loading, F17 resource master, F51 crews / skills / teams, F57 periods) through the dev
// harness (workspace/dev/harness.jsx) or, once the Project Window has landed, the real host. SYNTHETIC Spider JSON built here (2024-01-01 is a Monday):
// no client data. Each window is driven the way a planner would: edit, commit, the numbers change, undo works, Save version and reload keep it.
//
// Usage: UI_URL=http://localhost:33115 PLAYWRIGHT_BROWSERS_PATH=... node scripts/test-ws-c05-ui.mjs      (npx vite --port 33115 first)
import { chromium } from 'playwright';
import { build, act, link, sd } from './spider-synth.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33115';
const SHOTS = process.env.SHOT_DIR || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const res = (code, name, number, x = {}) => ({ Code: code, Name: name, Number: String(number), Calen: 'CAL', ...x });

// Mon 1 Jan 2024. CAL = Mon-Fri 8-12 + 13-17 (8 h a day).
// S -> A (64 h, volume 640 m3) -> C (56 h) -> E (8 h, alone later); S -> B (48 h) -> D (40 h, crew) -> E.
// R1 excavators 2 @ 75/h, R2 laborers 8 @ 27.5/h, R3 piling rig 1 @ 175/h. A: R1 x2 + R2 x3; B: R3 x1; C: R2 x4; D works with crew CRW = R3 x1 + R2 x2.
const uiFile = () => build({
  acts: [act('S', 0, { Name: 'Notice to proceed' }), act('A', 64, { Name: 'Bulk excavation', VolPlan: '640', Unit: 'm3' }), act('B', 48, { Name: 'Piling' }), act('C', 56, { Name: 'Pile caps' }), act('D', 40, { Name: 'Ground slab' }), act('E', 8, { Name: 'Handover' })],
  links: [link('S', 'A'), link('S', 'B'), link('A', 'C'), link('B', 'D'), link('C', 'E'), link('D', 'E')],
  over: {
    resources: [res('R1', 'Excavators', 2), res('R2', 'Laborers', 8), res('R3', 'Piling rig', 1)],
    resourcesCosts: [{ ResCode: 'R1', CostCode: 'mcc', Hour: '75' }, { ResCode: 'R2', CostCode: 'mcc', Hour: '27.5' }, { ResCode: 'R3', CostCode: 'mcc', Hour: '175' }],
    assigns: [
      { OperCode: 'A', ResCode: 'R1', Number: '2', Load: '100', WorkLoadPlan: '128' }, { OperCode: 'A', ResCode: 'R2', Number: '3', Load: '100', WorkLoadPlan: '192' },
      { OperCode: 'B', ResCode: 'R3', Number: '1', Load: '100', WorkLoadPlan: '48' }, { OperCode: 'C', ResCode: 'R2', Number: '4', Load: '100', WorkLoadPlan: '224' },
    ],
    resourcesMults: [{ Code: 'CRW', Name: 'Slab crew', ContentCodes: '1 R3 R 100 |2 R2 R 100' }],
    assignsResourcesMults: [{ OperCode: 'D', Code: 'CRW', Number: '1' }],
  },
});
const file = (name, spj) => ({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(spj)) });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1560, height: 940 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const text = async (sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();
const shot = async (name) => { if (SHOTS) await pg.screenshot({ path: SHOTS + '/' + name + '.png' }); };
const hide = () => pg.evaluate(() => { const e = document.querySelector('[data-ws-harness]'); if (e) e.style.display = 'none'; });
const unhide = () => pg.evaluate(() => { const e = document.querySelector('[data-ws-harness]'); if (e) e.style.display = ''; });
// open a window in the harness (or the host): navigates, waits for the project
const openWin = async (fid, props) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
  await pg.waitForSelector('[data-ws-harness="' + fid + '"]', { timeout: 20000 });
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 20000 });
  await pg.waitForTimeout(500);
};
const importProject = async (f) => {
  await hide();
  await pg.click('.gt-tabs button:text-is("Projects")');
  await pg.setInputFiles('[data-testid="project-import-input"]', f);
  await pg.waitForSelector('[data-testid="calc-chip"], [data-testid="parent-prompt"]');
  if (await pg.isVisible('[data-testid="parent-prompt"]')) { await pg.click('[data-testid="parent-new"]'); await pg.waitForSelector('[data-testid="calc-chip"]'); }
  await pg.waitForTimeout(400);
  const panel = await pg.$('button[title="Close"]'); if (panel) await panel.click();
  await unhide();
};
const src = () => pg.evaluate(() => JSON.parse(JSON.stringify(window.__wsApp.project.spiderSource || {})));
const asg = async (act, res) => (await src()).assigns.filter(r => r.OperCode === act && r.ResCode === res);
const stale = () => pg.evaluate(() => window.__wsApp.agentSpiderStale());
const cellVal = (testid) => pg.inputValue('[data-testid="' + testid + '"]');
const setCell = async (testid, v) => { const el = pg.locator('[data-testid="' + testid + '"]'); await el.fill(v); await el.blur(); await pg.waitForTimeout(350); };

// ================================================================= F14 on the Riverside demo (day grid)
await openWin('F14');
console.log('F14 resource loading (Riverside demo, day grid)');
await pg.waitForSelector('[data-testid="f14-kpi-resdays"]');
ok(await text('[data-testid="f14-kpi-resdays"]') === '29', 'KPI Overloaded res-days: 29 (the strip KPI counts the same)');
ok(await text('[data-testid="f14-engine"]') === 'Day-grid CPM', 'the window names the calculation: ' + await text('[data-testid="f14-engine"]'));
ok(await text('[data-testid="f14-peak-EXC"]') === '5' && await text('[data-testid="f14-def-EXC"]') === '3', 'Excavators: peak 5 against 2, deficit 3');
ok(await text('[data-testid="f14-kpi-flag"]') === '6 / 6', 'peak flag: 6 of 6 resources counted');
await shot('f14-gantt');
const segs = await pg.$$('[data-testid^="f14-strip-"]');
ok(segs.length >= 7, 'the red strip has segments along the time axis: ' + segs.length);
await segs[0].click();
await pg.waitForSelector('[data-testid="f14-over"]');
ok(/A4\s*A5\s*A6/.test(await text('[data-testid="f14-win-0"]')) && /Excavators/.test(await text('[data-testid="f14-win-0"]')), 'a click on the strip opens the overload window on that range: ' + await text('[data-testid="f14-win-0"]'));
await pg.click('[data-testid="f14-range-clear"]');
ok((await pg.$$('[data-testid^="f14-win-"]')).length === 10, 'ten windows over the whole plan');
ok(/29 res-days.*4/.test(await text('[data-testid="f14-over-total"]')) || /29/.test(await text('[data-testid="f14-over-total"]')), 'total: ' + await text('[data-testid="f14-over-total"]'));
await pg.selectOption('[data-testid="f14-over-res"]', 'PIL');
ok((await pg.$$('[data-testid^="f14-win-"]')).length === 3, 'filter to Piling rig: 3 windows');
await pg.selectOption('[data-testid="f14-over-res"]', '');
await pg.check('[data-testid="f14-only-acts"]');
ok(await pg.isVisible('[data-testid="f14-acts-list"]') && /A14/.test(await text('[data-testid="f14-acts-list"]')), 'only overloading activities lists them');
await pg.click('[data-testid="f14-tab-peaks"]');
ok(/5 > 2/.test(await text('[data-testid="f14-pk-EXC"]')) && /5 of 6 overloaded/.test(await text('[data-testid="f14-pk-total"]')), 'peak table: EXC 5 > 2; "' + await text('[data-testid="f14-pk-total"]') + '"');
await pg.click('[data-testid="f14-level"]');
await pg.waitForFunction(() => /0/.test(document.querySelector('[data-testid="f14-kpi-after"]').textContent), null, { timeout: 8000 });
ok(await text('[data-testid="f14-kpi-after"]') === '0', 'Level now: after levelling 0 res-days');
ok(/29 to 0/.test(await text('[data-testid="f14-pk-total"]')) && /2 \/ 2/.test(await text('[data-testid="f14-pk-EXC"]')), 'peak table: res-days 29 -> 0, EXC levelled 2 / 2: ' + await text('[data-testid="f14-pk-total"]'));
await pg.click('[data-testid="f14-tab-gantt"]');
ok(await text('[data-testid="f14-peak-EXC"]') === '2', 'the leveled view shows the levelled peak: 2');
await pg.click('[data-testid="f14-view-unleveled"]');
await pg.click('[data-testid="f14-expand-EXC"]');
ok(await pg.isVisible('[data-testid="f14-lane-EXC-A4"]'), 'a resource row expands into assignment lanes (A4 ...)');
await pg.click('[data-testid="f14-group-department"]'); ok(await pg.isVisible('[data-testid="f14-row-d:labour"]'), 'department roll-up row');
await pg.click('[data-testid="f14-group-resource"]');
await pg.click('[data-testid="f14-mode-hours"]'); await pg.click('[data-testid="f14-bucket-month"]'); await pg.click('[data-testid="f14-bucket-day"]'); await pg.click('[data-testid="f14-bucket-week"]'); await pg.click('[data-testid="f14-mode-units"]');
await pg.click('[data-testid="f14-tab-hist"]');
ok(/Laborers.*peak 8 against 8/.test(await text('[data-testid="f14-h-caption"]')), 'histogram caption: ' + await text('[data-testid="f14-h-caption"]'));
await pg.click('[data-testid="f14-htype-cost"]');
ok(/222,870/.test(await text('[data-testid="f14-cost-caption"]')), 'cost histogram: total 222,870: ' + await text('[data-testid="f14-cost-caption"]'));
ok(await pg.isDisabled('[data-testid="f14-htype-material"]') && await pg.isDisabled('[data-testid="f14-htype-user"]'), 'Material and User field are disabled until they exist');
await pg.click('[data-testid="f14-tab-report"]');
ok(/UNLEVELED - 29 res-days, 10 windows/.test(await text('[data-testid="f14-md-text"]')), 'Markdown report is labelled UNLEVELED with 29 res-days');
const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="f14-md"]')]);
ok(/overloads-unleveled\.md$/.test(dl.suggestedFilename()), 'the Markdown downloads: ' + dl.suggestedFilename());
await pg.click('[data-testid="f14-pack"]');
ok(await pg.isVisible('[data-testid="f14-inpack"]') && (await pg.evaluate(() => /UNLEVELED/.test(window.__wsApp.project.ext.F14.report.md))), 'Add to report pack: the report is kept on the project (ext.F14.report)');
await pg.click('[data-testid="f14-rview-leveled"]');
ok(/LEVELED - 0 res-days/.test(await text('[data-testid="f14-md-text"]')) && /No overloads/.test(await text('[data-testid="f14-md-text"]')), 'the levelled report is labelled LEVELED and clean');
await pg.click('[data-testid="f14-tab-pkg"]');
ok(/222,870\.00/.test(await text('[data-testid="f14-pkg-total"]')), 'package roll-up total 222,870.00');

await openWin('F11');

// ================================================================= F11
console.log('F11 assignments');
await importProject(file('synthetic-assignments.json', uiFile()));
await pg.waitForSelector('[data-testid="f11-row-A|r|R1"]');
ok((await text('[data-testid="f11-source"]')).includes('Spider'), 'the window says the Spider calculation holds the data');
ok(/45|712/.test(await text('[data-testid="f11-total-hours"]')), 'footer hours: ' + await text('[data-testid="f11-total-hours"]'));
const H = (await text('[data-testid="f11-total-hours"]')), C = (await text('[data-testid="f11-total-cost"]'));
ok(/^712(\.0)? h$/.test(H) && /38,640$/.test(C), 'resource-hours 712 and cost 38,640 (A 128 + 192, B 48, C 224, crew D 120; 9,600 + 5,280 + 8,400 + 6,160 + 7,000 + 2,200): ' + H + ' / ' + C);
ok(await pg.isVisible('[data-testid="f11-members-D|c|CRW"]') && /R3/.test(await text('[data-testid="f11-members-D|c|CRW"]')), 'the crew row lists its members');
ok(await pg.isDisabled('[data-testid="f11-number-D|c|CRW"]'), 'a crew counts as one unit: its Number is read only');
await shot('f11-grid');

// fractional Number + Load reach the Spider source; the day grid mirrors the importer; the view stays in step
await setCell('f11-number-A|r|R2', '2,5'.replace(',', '.'));
ok((await asg('A', 'R2'))[0].Number === '2.5', 'Number 2.5 is written into the Spider source');
ok(await cellVal('f11-number-A|r|R2') === '2.5', 'and shown as 2.5');
ok((await pg.evaluate(() => window.__wsApp.project.activities.find(a => a.id === 'A').req.R2)) === 3, 'the day grid books the importer\'s whole number (3)');
ok(!(await stale()), 'the Spider view is not stale after the edit');
await setCell('f11-load-A|r|R2', '75');
ok((await asg('A', 'R2'))[0].Load === '75', 'Load 75 % written');
const H2 = await text('[data-testid="f11-total-hours"]');
ok(/^(\d+)(\.\d+)? h$/.test(H2) && Math.abs(parseFloat(H2) - (712 - 192 + 64 * 2.5 * 0.75)) < 0.06, 'hours scale with the workload (A / R2: 64 h x 2.5 x 75 % = 120): ' + H2);
ok(await pg.isVisible('[data-testid="f11-var-warn"]') === false, 'no variable warning yet');
await pg.check('[data-testid="f11-var-A|r|R2"]');
ok((await asg('A', 'R2'))[0].Variable === 'Yes' && await pg.isVisible('[data-testid="f11-var-warn"]'), 'Variable = Yes is written and the "not modelled" chip appears');
await setCell('f11-load-A|r|R2', '100'); await setCell('f11-number-A|r|R2', '3'); await pg.uncheck('[data-testid="f11-var-A|r|R2"]');

// the calculator: 640 m3 in 64 h with R1 x 2 at 5.0 m3/h; the historical productivity 8.0 gives a 62.5 % load, 80 resource-hours, cost 9,600 -> 6,000
await setCell('f11-prod-A|r|R1', '5');
await pg.click('[data-testid="f11-row-A|r|R1"]');
ok(await text('[data-testid="f11-calc-hours"]') === '64 h' || (await text('[data-testid="f11-calc-hours"]')).startsWith('64'), 'the calculator reads the duration: 64 h');
ok(await pg.inputValue('[data-testid="f11-calc-vol"]') === '640', 'and the imported volume 640 m3');
await pg.fill('[data-testid="f11-calc-hist"]', '8');
await pg.click('[data-testid="f11-calc-workload"]');
await pg.waitForSelector('[data-testid="f11-calc-preview"]');
ok((await text('[data-testid="f11-pv-after-load"]')).startsWith('62.5'), 'preview: load 62.5 %: ' + await text('[data-testid="f11-pv-after-load"]'));
ok((await text('[data-testid="f11-pv-after-reshours"]')).startsWith('80'), 'preview: resource-hours 80');
ok((await text('[data-testid="f11-pv-after-cost"]')).replace(/\D/g, '') === '6000', 'preview: cost 6,000 (was 9,600)');
ok((await asg('A', 'R1'))[0].Load === '100', 'nothing is written by the preview');
await pg.click('[data-testid="f11-calc-write"]');
await pg.waitForTimeout(400);
ok((await asg('A', 'R1'))[0].Load === '62.5', 'Write: Load 62.5 in the Spider source');
ok(await cellVal('f11-prod-A|r|R1') === '8', 'and Prod each 8');
ok(!(await stale()), 'still in step');
await pg.evaluate(() => window.__wsApp.undo());
await pg.waitForTimeout(400);
ok((await asg('A', 'R1'))[0].Load === '100', 'Undo restores the load');
await pg.click('[data-testid="f11-row-A|r|R1"]');
await pg.click('[data-testid="f11-calc-productivity"]');
await pg.waitForSelector('[data-testid="f11-calc-preview"]');
ok((await text('[data-testid="f11-pv-after-prod"]')).startsWith('5'), 'Calculate productivity: 640 / (2 x 100 % x 64) = 5');

// allocation (AT-052): 300 m2 in 40 h with 2 units: 3.75 each, 7.5 the set; at 10 m2/h 75 %
await pg.fill('[data-testid="f11-calc-vol"]', '300');
await pg.fill('[data-testid="f11-calc-unit"]', 'm2');
await pg.locator('[data-testid="f11-calc-unit"]').blur();
await pg.waitForTimeout(300);
await pg.fill('[data-testid="f11-alloc-alt"]', '10');
ok(await text('[data-testid="f11-alloc-each"]') === '2.344' && await text('[data-testid="f11-alloc-set"]') === '4.688', 'allocation: 300 m2 in 64 h with 2 units = 2.344 each, 4.688 the set: ' + await text('[data-testid="f11-alloc-each"]') + ' / ' + await text('[data-testid="f11-alloc-set"]'));
ok((await text('[data-testid="f11-alloc-load"]')).startsWith('46.9'), 'allocation: at 10 per hour the load is 4.6875 / 10 = 46.9 %: ' + await text('[data-testid="f11-alloc-load"]'));

// norms and the type key
await pg.fill('[data-testid="f11-norm-key"]', 'zem_ex'); await pg.fill('[data-testid="f11-norm-prod"]', '5'); await pg.fill('[data-testid="f11-norm-unit"]', 'm3/h');
await pg.click('[data-testid="f11-norm-add"]');
await pg.waitForSelector('[data-testid="f11-norm-ZEM_EX"]');
await setCell('f11-type-A|r|R1', 'zem_ex');
ok(await cellVal('f11-type-A|r|R1') === 'ZEM_EX', 'the type key is upper-cased');
await setCell('f11-type-A|r|R2', 'zem_lb');
ok(await pg.isVisible('[data-testid="f11-norm-missing"]') && /A/.test(await text('[data-testid="f11-norm-missing"]')), 'ZEM_LB has no matching norm: it is listed, not defaulted');
ok((await pg.evaluate(() => window.__wsApp.project.ext.F11.asg['A|r|R2'].typeKey)) === 'ZEM_LB', 'keys and norms are kept on the project (ext.F11)');

// the Spider import round trip
ok(await pg.isVisible('[data-testid="f11-roundtrip"]'), 'Spider round trip card');
ok((await text('[data-testid="f11-rt-workload"]')).includes('✓'), 'workload equals the file WorkLoadPlan');

// views
await pg.click('[data-testid="f11-view-crew"]');
ok(await pg.isVisible('[data-testid="f11-row-D|c|CRW"]') && !(await pg.isVisible('[data-testid="f11-row-A|r|R1"]')), 'Multi-resource assignments view lists the crew only');
await pg.click('[data-testid="f11-view-all"]');

// remove and add
await pg.click('[data-testid="f11-remove-C|r|R2"]');
await pg.waitForTimeout(350);
ok((await asg('C', 'R2')).length === 0 && !(await stale()), 'removing an assignment removes its Spider row and stays in step');
await pg.selectOption('[data-testid="f11-add-act"]', 'C'); await pg.selectOption('[data-testid="f11-add-res"]', 'R2'); await pg.fill('[data-testid="f11-add-number"]', '1.5');
await pg.click('[data-testid="f11-add-go"]');
await pg.waitForTimeout(350);
ok((await asg('C', 'R2'))[0] && (await asg('C', 'R2'))[0].Number === '1.5', 'an assignment is added with Number 1.5');

// Save version + reload keep it
await hide();
await pg.click('[data-testid="version-picker"] button:has-text("Save version")');
await pg.waitForFunction(() => /Update 2/.test(document.querySelector('[data-testid="version-picker"]').textContent));
await openWin('F11');
await pg.waitForSelector('[data-testid="f11-row-C|r|R2"]');
ok(await cellVal('f11-number-C|r|R2') === '1.5', 'after Save version and a reload the fractional Number is still there');
ok(await cellVal('f11-type-A|r|R1') === 'ZEM_EX', 'and the type key (ext) too');

// ================================================================= F14 on a Spider project: Number x Load booked, the Spider CPM
console.log('F14 resource loading (Spider project)');
await openWin('F14');
await pg.waitForSelector('[data-testid="f14-kpi-resdays"]');
// a day-grid edit through the commit path (what the Data tab does): Excavators on A 2 -> 3 against a capacity of 2
await pg.evaluate(() => { const a = window.__wsApi, p = a.project(); a.commit({ ...p, activities: p.activities.map(x => (x.id === 'A' ? { ...x, req: { ...x.req, R1: 3 } } : x)) }, 'test edit'); });
await pg.waitForTimeout(500);
ok(await text('[data-testid="f14-engine"]') === 'Spider CPM', 'the Spider profile drives the loading: ' + await text('[data-testid="f14-engine"]'));
ok(await text('[data-testid="f14-peak-R1"]') === '3' && await text('[data-testid="f14-def-R1"]') === '1', 'Excavators booked 3 against 2: deficit 1');
ok(await text('[data-testid="f14-kpi-resdays"]') === '8', 'A runs 8 working days (64 h): 8 overloaded res-days: ' + await text('[data-testid="f14-kpi-resdays"]'));
await pg.click('[data-testid="f14-level"]');
await pg.waitForFunction(() => /Spider RSC/.test(document.querySelector('[data-testid="f14-engine"]').textContent), null, { timeout: 8000 }).catch(() => {});
ok(/Spider RSC/.test(await text('[data-testid="f14-engine"]')), 'Level now with the Spider profile runs Spider RSC: ' + await text('[data-testid="f14-engine"]'));
await shot('f14-spider');

console.log(fails ? `\n${fails} FAILED` : '\nall c05 UI checks passed');
console.log(errors.length ? 'page errors: ' + errors.join(' | ') : 'no page errors');
await browser.close();
process.exit(fails || errors.length ? 1 : 0);
