// UI smoke of the T-06 board (F01 Links, Additional, References, Calculated data pages) through the dev harness on the construction demo:
// Links (merged table, pick a link, Remove link with its reason, the lag error text and the footer count), Additional (contract, a node per manual structure,
// work interruption stages with the sum rule), References (rows, Ctrl+Click link, unsafe scheme), Calculated data (two groups, Copy values, solved chip), viewer role.
// Usage: dev server up (node node_modules/vite/bin/vite.js --port 33121), UI_URL=http://localhost:33121 node scripts/test-f01-pages-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 920 }, permissions: ['clipboard-read', 'clipboard-write'] });
await ctx.addInitScript(() => localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })));
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource|ECONNREFUSED|ERR_CONNECTION|ERR_NAME_NOT_RESOLVED/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const T = (sel) => pg.innerText(sel).then(s => s.replace(/\s+/g, ' ').trim());
const app = (fn, arg) => pg.evaluate(fn, arg);
const q = (id) => '[data-testid="' + id + '"]';
const page = async (p) => { await pg.click(q('f01-page-' + p)); await pg.waitForTimeout(200); };
const STRUCT = { structures: [{ code: 'struct_obs1', name: 'Contractors', type: 'OBS', kind: 'manual', nodes: [{ code: 'OBS1', name: 'Contractor A', parent: null }, { code: 'OBS2', name: 'Contractor B', parent: null }] }] };
let info;
const load = async () => {
  await pg.goto(BASE + '/ws-harness.html?f=F01');
  await pg.waitForSelector('[data-ws-harness="F01"] .c01', { timeout: 90000 });
  if (await app(() => window.__wsApp.project.key !== 'construction')) {
    await app(() => window.__wsApp.initDataset('construction', false));
    await pg.waitForFunction(() => window.__wsApp.project.key === 'construction');
    await pg.waitForTimeout(400);
  }
  info = await app(() => {
    const acts = window.__wsApp.project.activities, A = acts.find(x => x.dur > 0 && (x.preds || []).length >= 1);
    return { A: A.id, B: acts.find(x => x.id !== A.id && x.dur > 0).id, nPred: A.preds.length };
  });
  await app((s) => window.__wsApp.wsSetExt('F21', s, 'test structure'), STRUCT);
  await pg.selectOption(q('f01-pick'), info.A);
  await pg.waitForTimeout(400);
};
await load();
const stored = (fn) => app(fn, info.A);

console.log('links');
await page('links');
ok(/^Predecessors · \d+$/i.test(await T(q('f01-preds-hd'))), 'heading: Predecessors · n: ' + await T(q('f01-preds-hd')));
const heads = await pg.$$eval(q('f01-preds') + ' th', ths => ths.map(t => t.textContent.trim()));
ok(['Lag', 'Unit', 'Calendar', 'Condition', '2nd lag'].every(h => heads.includes(h)), 'column heads: ' + heads.join(' | '));
ok(await pg.evaluate((s) => { const e = document.querySelector(s); return e.scrollWidth <= e.clientWidth + 1 || e.clientWidth >= 120; }, '[data-testid="f01-preds"] select'), 'the Type select is wide enough to read');
ok(await pg.isVisible(q('f01-preds')), 'one merged predecessor table');
ok(await pg.isDisabled(q('f01-link-remove')) && /select a link first/i.test(await T(q('f01-link-remove-why'))), 'Remove link is off with its reason');
await pg.click('[data-testid^="f01-link-sel-"] >> nth=0');
ok(!(await pg.isDisabled(q('f01-link-remove'))), 'picking a link enables Remove link');
await pg.fill('[data-testid^="f01-lag-"] >> nth=0', '12x');
ok(/Lag must be a number\. Use a negative number for lead\./.test(await T(q('f01-lag-err'))) && /1 error/.test(await T(q('f01-errors'))) && await pg.isDisabled(q('f01-ok')), 'bad lag: the mock text, footer count, OK off');
await pg.fill('[data-testid^="f01-lag-"] >> nth=0', '-2');
ok(!(await pg.$(q('f01-errors'))) && !(await pg.isDisabled(q('f01-ok'))), 'a negative lag (lead) is valid');
await pg.click(q('f01-link-remove'));
ok((await pg.$$('[data-testid^="f01-link-sel-"]')).length === info.nPred - 1, 'Remove link takes the picked row out');
await load();

console.log('additional');
await page('data');
await pg.fill(q('f01-volume'), '10000');
await page('additional');
await pg.check(q('f01-contract'));
await pg.selectOption(q('f01-ad-node-struct_obs1'), 'OBS1');
ok(await pg.isVisible(q('f01-intr-off')) && await pg.isVisible(q('f01-ad-structs')), 'structures table and the engine support off chip for interruptions');
await pg.click(q('f01-stage-add')); await pg.click(q('f01-stage-add'));
await pg.fill(q('f01-stage-vol-0'), '4000'); await pg.fill(q('f01-stage-vol-1'), '5000');
ok(/add up to the plan volume \(10000\)/.test(await T(q('f01-err-stages'))) && await pg.isDisabled(q('f01-apply')), 'stages short of the plan: the message, Apply off');
await pg.fill(q('f01-stage-vol-1'), '6000');
await pg.fill(q('f01-stage-lag-0'), '2');
ok(!(await pg.$(q('f01-err-stages'))) && !(await pg.isDisabled(q('f01-apply'))), 'stages add up: no error');
await pg.click(q('f01-apply')); await pg.waitForTimeout(500);
ok(await stored((a) => window.__wsApp.project.activities.find(x => x.id === a).contract === true), 'Apply stores the contract flag');
ok(await stored((a) => (window.__wsApp.project.activities.find(x => x.id === a).struct || {}).struct_obs1 === 'OBS1'), 'Apply stores the node');
ok(await stored((a) => JSON.stringify(window.__wsApp.project.activities.find(x => x.id === a).intr.stages.map(s => s.pct))) === '[40,60]', 'Apply stores the stages as % of the plan');

console.log('references');
await page('references');
await pg.click(q('f01-ref-add'));
await pg.fill(q('f01-ref-target-0'), 'docs.example.org/spec.pdf');
await pg.fill(q('f01-ref-note-0'), 'Spec');
ok(await pg.isVisible(q('f01-ref-open-0')), 'a document address shows the open link');
await pg.fill(q('f01-ref-target-0'), 'javascript:alert(1)');
ok(!(await pg.$(q('f01-ref-open-0'))) && /not a link/.test(await T(q('f01-refs'))), 'an unsafe scheme is not a link');
ok(await pg.isDisabled(q('f01-apply')) && /http, https, mailto/.test(await T(q('f01-err-refs'))), 'and it blocks Apply with the reason');
await pg.fill(q('f01-ref-target-0'), 'docs.example.org/spec.pdf');
await pg.click(q('f01-ref-add'));
await pg.selectOption(q('f01-ref-kind-1'), 'activity');
await pg.selectOption(q('f01-ref-target-1'), info.B);
await pg.click(q('f01-apply')); await pg.waitForTimeout(500);
ok(await stored((a) => (window.__wsApp.project.activities.find(x => x.id === a).refs || []).length) === 2, 'Apply stores both references');
await pg.click(q('f01-ref-del-1'));
ok((await pg.$$('[data-testid^="f01-ref-kind-"]')).length === 1, 'the x removes a row');

console.log('calculated data');
await page('calculated');
ok(await pg.isVisible(q('f01-calc-g1')) && await pg.isVisible(q('f01-calc-g2')), 'two groups');
ok(/Dates and float/i.test(await T(q("f01-calc-g1"))) && /Value and risk/i.test(await T(q("f01-calc-g2"))), 'group titles');
ok(await pg.isVisible(q('f01-calc-solved')), 'the solved chip');
await pg.click(q('f01-calc-copy')); await pg.waitForTimeout(300);
const clip = await pg.evaluate(() => navigator.clipboard.readText()).catch(() => '');
ok(clip.split('\n').length > 5 && clip.includes('\t'), 'Copy values puts the tab-separated table on the clipboard');
ok(/Copied/.test(await T(q('f01-calc-copy'))), 'the button says Copied');

console.log('page tree tags and read-only page');
const tag = (p) => T(q('f01-page-' + p) + ' .tag').catch(() => '');
const nSucc = await app((id) => window.__wsApp.project.activities.filter(a => (a.preds || []).some(l => l.id === id)).length, info.A);
ok(await tag('links') === String(info.nPred + nSucc), 'Links tag = predecessors + successors: ' + await tag('links'));
ok(await tag('references') === '', 'References has no read-only tag');
ok(/read-only/i.test(await tag('calculated')), 'Calculated data keeps its read-only tag');
await page('calculated');
ok(/Read-only page\. Nothing to apply\./.test(await T('.c01-foot .note')) && await pg.isDisabled(q('f01-apply')), 'Calculated data footer: read-only page, Apply dimmed');
ok(await pg.isVisible(q('f01-cm-asapS')) && await pg.isVisible(q('f01-cm-critIndex')), 'ASAP start and Critical index rows present');
ok(/ALAP/.test(await T(q('f01-calc'))), 'late dates are labelled ALAP');
const grp = (k) => pg.evaluate((s) => { const e = document.querySelector(s); return e ? e.closest('[data-testid]').closest('table').closest('[data-testid]').getAttribute('data-testid') : ''; }, q('f01-cm-' + k));
ok(await grp('finFloat') === 'f01-calc-g1' && await grp('critType') === 'f01-calc-g1', 'Finish float and Critical type are in the Dates and float group');
await page('additional');
ok(/node/i.test(await T(q('f01-ad-struct_main') + ' label')) && await pg.isVisible(q('f01-wbs')), 'WBS node select');
ok(/Contract activity/.test(await T(q('f01-contract').replace('"]', '"]') + ' >> xpath=..')), 'Contract activity checkbox label');
ok(/Work interruptions/i.test(await T('[data-testid="f01-ad-structs"] ~ .c01-lbl')), 'Work interruptions heading');
ok(await pg.isVisible(q('f01-mgr-empty')), 'no manager known yet: the select says so');
await app(async (id) => { const ST = await import('/src/workspace/logic/structures.js'); const w = window.__wsApp, p = w.project, n = ST.membership(p, p.activities.find(a => a.id === id)).struct_main; w.wsSetExt('F21', { ...(p.ext.F21 || {}), attrs: { struct_main: { [n.code]: { manager: 'Ayu' }, ZZ: { manager: 'Budi' } } } }, 'test mgr'); }, info.A);
await pg.waitForTimeout(300);
ok((await pg.$$eval(q('f01-mgr') + ' option', os => os.map(o => o.textContent))).includes('Budi'), 'the select lists the managers set in the structures');
await pg.selectOption(q('f01-mgr'), 'Budi');
await pg.click(q('f01-apply')); await pg.waitForTimeout(400);
ok(await app(async (id) => { const ST = await import('/src/workspace/logic/structures.js'); const p = window.__wsApp.project, n = ST.membership(p, p.activities.find(a => a.id === id)).struct_main; return p.ext.F21.attrs.struct_main[n.code].manager; }, info.A) === 'Budi', 'Apply stores the manager on the WBS node');

console.log('viewer role');
await app(() => window.__wsApp.setState({ role: 'viewer' })); await pg.waitForTimeout(400);
ok(/Viewer role./.test(await T(q('f01-viewer'))), 'the viewer notice is shown');
await page('additional');
ok(await pg.isDisabled(q('f01-contract')) && await pg.isDisabled(q('f01-stage-add')), 'Additional is read-only');
await page('references');
ok(await pg.isDisabled(q('f01-ref-add')), 'References is read-only');
await app(() => window.__wsApp.setState({ role: undefined }));

ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? fails + ' check(s) failed' : 'test-f01-pages-ui: all checks passed');
process.exit(fails ? 1 : 0);
