// UI smoke of the T-08 Resources page toolbar (F01 harness, construction demo): pick an assignment, Remove and Calculate on the picked row with their reasons,
// Calculate productivity disabled until the Data page has a volume and a duration, the engine-off chip on Variable, Calculate buttons hidden for a viewer,
// the Production "Derived (read-only)" label, the Materials empty state. Usage: UI_URL=http://localhost:33121 node scripts/test-f01-res-ui.mjs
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
const T = (sel) => pg.innerText(sel).then(s => s.replace(/\s+/g, ' ').trim());
const app = (fn, arg) => pg.evaluate(fn, arg);
const q = (id) => '[data-testid="' + id + '"]';
const page = async (p) => { await pg.click(q('f01-page-' + p)); await pg.waitForTimeout(200); };
await pg.goto(BASE + '/ws-harness.html?f=F01');
await pg.waitForSelector('[data-ws-harness="F01"] .c01', { timeout: 90000 });
await app(() => window.__wsApp.initDataset('construction', false));
await pg.waitForFunction(() => window.__wsApp.project.key === 'construction'); await pg.waitForTimeout(400);
const A = await app(() => window.__wsApp.project.activities.find(a => a.dur > 0 && Object.values(a.req || {}).filter(u => u > 0).length >= 2).id);
await pg.selectOption(q('f01-pick'), A); await pg.waitForTimeout(300);
await page('resources');

console.log('toolbar');
ok(await pg.isDisabled(q('f01-asg-remove')) && await pg.isDisabled(q('f01-calc-workload')) && /Select an assignment first/.test(await T(q('f01-res-why'))), 'nothing picked: Remove and Calculate are off, with the reason');
const rows = await pg.$$eval('[data-testid^="f01-ressel-"]', e => e.map(x => x.getAttribute('data-testid').slice('f01-ressel-'.length)));
await pg.click(q('f01-ressel-' + rows[0]));
ok(!(await pg.isDisabled(q('f01-asg-remove'))) && !(await pg.isDisabled(q('f01-calc-workload'))), 'picking a row enables them');
await page('data'); await pg.fill(q('f01-volume'), ''); await page('resources');
ok(await pg.isDisabled(q('f01-calc-productivity')) && /needs a volume and a duration/.test(await T(q('f01-prod-why'))), 'Calculate productivity is off without a volume, with the reason as text');
await page('data'); await pg.fill(q('f01-volume'), '5000'); await page('resources');
ok(!(await pg.isDisabled(q('f01-calc-productivity'))), 'with a volume it is on');
await pg.click(q('f01-calc-workload')); await pg.waitForTimeout(200);
ok(await pg.isVisible(q('f01-calc-msg')), 'Calculate workload answers on the picked row');
ok(/^\d+ assignments?$/.test(await T(q('f01-res-count'))) && await pg.isVisible(q('f01-asg-team-' + rows[0])) && await pg.isDisabled(q('f01-asg-kind-' + rows[0])), 'the heading counts assignments; Team and Assigned as columns show');
ok(await app(async () => { document.querySelector('[data-testid="f01-calc-workload"]').click(); await Promise.resolve(); await Promise.resolve(); return !!document.querySelector('[data-testid="f01-calc-loading"]'); }), 'Calculating shows the loading box before the answer lands'); await pg.waitForSelector(q('f01-calc-msg'));
ok(await pg.isVisible(q('f01-var-off')), 'the engine support off chip sits in the toolbar');
await pg.check(q('f01-asg-variable-' + rows[0]));
ok(await pg.isVisible(q('f01-asg-varoff-' + rows[0])), 'a Variable row carries its own engine support off chip');
await pg.click(q('f01-asg-remove'));
ok(!(await pg.$(q('f01-asgrow-' + rows[0]))), 'Remove takes the picked assignment out');

console.log('round 2: Load message, Add assignment button, Assigned as');
{
  const r1 = rows[1], bad = (k) => pg.$eval(q('f01-asg-' + k + '-' + r1), e => e.classList.contains('bad'));
  await pg.fill(q('f01-asg-load-' + r1), '140'); await pg.waitForTimeout(300);
  ok(/Load must be between 0 and 100\.$/.test(await T(q('f01-asg-err-' + r1))), 'Load 140: the board text under the table');
  ok(await bad('load') && !(await bad('prod')) && !(await bad('numberMin')) && !(await bad('loadMin')), 'only the Load field turns red');
  await pg.fill(q('f01-asg-load-' + r1), '100'); await pg.waitForTimeout(300);
  ok(!(await pg.$(q('f01-asg-err-' + r1))), 'back to 100: the error is gone');
  ok(!(await pg.$(q('f01-addres'))) && !(await pg.isDisabled(q('f01-add-asg'))), 'Add assignment is a button; the picker is closed');
  await pg.click(q('f01-add-asg')); await pg.waitForSelector(q('f01-addres'));
  const free = await pg.$$eval(q('f01-addres') + ' option', o => o.map(x => x.value).filter(Boolean));
  await pg.selectOption(q('f01-addres'), free[0]); await pg.waitForSelector(q('f01-asgrow-' + free[0]));
  ok(!(await pg.$(q('f01-addres'))), 'picking a resource adds its row and closes the picker');
  ok(await pg.isDisabled(q('f01-asg-kind-' + r1)) && /No crew or skill/.test(await pg.getAttribute(q('f01-asg-kind-' + r1), 'title')), 'Assigned as: no crew holds the resource, so it stays a resource, with the reason');
  await app(async (r) => { const CR = await import('/src/workspace/logic/crews.js'); const p = window.__wsApp.project; window.__wsApp.wsCommit(CR.addCrew(p, { code: 'CRWT', name: 'Test crew', members: [{ kind: 'R', code: r, units: 1, load: 100 }] }).project, 'test crew'); }, r1);
  await pg.waitForTimeout(500);
  ok(!(await pg.isDisabled(q('f01-asg-kind-' + r1))), 'with a crew that holds it, Assigned as is a live select');
  await pg.selectOption(q('f01-asg-kind-' + r1), 'crew'); await pg.waitForTimeout(300);
  ok(await pg.isVisible(q('f01-crew-CRWT')) && !(await pg.$(q('f01-asgrow-' + r1))) && /assigned through crew CRWT/.test(await T(q('f01-res-msg'))), 'Crew: the crew is assigned, the resource row leaves, the note says so');
}

console.log('production and materials');
await page('production');
ok(/Derived \(read-only\)/i.test(await T('.c01')), 'the derived table is labelled read-only');
ok(await pg.$$eval('[data-testid^="f01-prod-row-"]', e => e.length) > 0 && await pg.isVisible(q('f01-ev-ref')), 'derived workload rows and the RES-007 reference show');
await page('materials');
ok(await pg.isVisible(q('f01-mat-none')) && await pg.isVisible(q('f01-mat-open')), 'no project materials: the empty state with Add material');

console.log('viewer role');
await app(() => window.__wsApp.setState({ role: 'viewer' })); await pg.waitForTimeout(400);
await page('resources');
ok(!(await pg.$(q('f01-calc-workload'))) && !(await pg.$(q('f01-calc-productivity'))) && await pg.isVisible(q('f01-res-ro')), 'Calculate buttons are hidden, the read-only note shows');
await app(() => window.__wsApp.setState({ role: undefined }));

ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? fails + ' check(s) failed' : 'test-f01-res-ui: all checks passed');
process.exit(fails ? 1 : 0);
