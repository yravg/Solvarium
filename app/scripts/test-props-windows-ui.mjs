// UI smoke of the wave B properties windows (F104) and the Resource Gantt department editing (F14), ws harness on the construction demo.
// Usage: UI_URL=http://127.0.0.1:33102 node scripts/test-props-windows-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://127.0.0.1:33102';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 920 } });
await ctx.addInitScript(() => localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })));
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource|ECONNREFUSED|ERR_CONNECTION|ERR_NAME_NOT_RESOLVED/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const q = (id) => '[data-testid="' + id + '"]';
const app = (fn, arg) => pg.evaluate(fn, arg);
const load = async (f, props) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + f + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
  await pg.waitForSelector('[data-ws-harness="' + f + '"]', { timeout: 90000 });
  await app(() => window.__wsApp.initDataset('construction', false));
  await pg.waitForFunction(() => window.__wsApp.project.key === 'construction'); await pg.waitForTimeout(500);
};

console.log('Resource Gantt departments');
await load('F14');
const res0 = await app(() => window.__wsApp.project.resources.map(r => r.id));
await pg.click(q('f14-group-department')); await pg.waitForTimeout(200);
await pg.click(q('f14e-newdept')); await pg.fill(q('f14e-dname'), 'Civil crew'); await pg.click(q('f14e-go')); await pg.waitForTimeout(400);
ok(await pg.locator('[data-testid^="f14-row-d:"]').count() === 1, 'New department adds one department row');
ok((await app(() => window.__wsApp.project.ext.F104.depts.length)) === 1, 'the department is stored on the project');
await pg.click(q('f14e-newres')); await pg.fill(q('f14e-code'), 'NEWR'); await pg.fill(q('f14e-name'), 'New resource'); await pg.click(q('f14e-go')); await pg.waitForTimeout(400);
ok(await app(() => window.__wsApp.project.resources.some(r => r.id === 'NEWR')), 'New resource is added to the project');
await pg.click(q('f14e-newres')); await pg.fill(q('f14e-code'), res0[0]); await pg.fill(q('f14e-name'), 'dup'); await pg.click(q('f14e-go')); await pg.waitForTimeout(200);
ok(await pg.locator('[role="alert"]').count() > 0, 'a duplicate code shows an error');
await app(() => window.__wsApp.undo()); await pg.waitForTimeout(300);
await app(() => window.__wsApp.undo()); await pg.waitForTimeout(300);
ok(!(await app(() => window.__wsApp.project.resources.some(r => r.id === 'NEWR'))), 'Undo removes the new resource');

console.log('Resource properties');
await load('F104', { kind: 'res', ids: [res0[0]] });
ok(/Resource/i.test(await pg.innerText(q('f104-title'))), 'title names the object');
const before = await app((id) => window.__wsApp.project.resources.find(r => r.id === id).name, res0[0]);
await pg.fill(q('f104-f-name'), 'Renamed ' + before);
await pg.click(q('f104-apply')); await pg.waitForTimeout(400);
ok((await app((id) => window.__wsApp.project.resources.find(r => r.id === id).name, res0[0])) === 'Renamed ' + before, 'Apply stores the new name');
const tabs = await pg.locator('[data-testid^="f104-tab-"]').count();
ok(tabs >= 3, 'the resource window has its pages');
await app(() => window.__wsApp.undo()); await pg.waitForTimeout(400);
ok((await app((id) => window.__wsApp.project.resources.find(r => r.id === id).name, res0[0])) === before, 'Undo restores the name');
await pg.locator('[data-testid^="f104-tab-"]').nth(1).click();
ok(await pg.locator('[data-testid^="f104-page-"]').count() === 1, 'second page renders');

console.log('Phase and cost component properties with path conversion (673-674)');
await load('F14');
const ph = await app(async () => { const ST = await import('/src/workspace/logic/structures.js'); return ST.mainTree(window.__wsApp.project).nodes[0].code; });
await load('F104', { kind: 'phase', ids: [ph] });
ok(await pg.locator(q('f104-title')).count() === 1 && /^Phase properties/.test((await pg.innerText(q('f104-title'))).trim()), 'the phase opens its own properties window');
await pg.locator('[data-testid^="f104-tab-"]').last().click();
await pg.click(q('f104-row-add-refs')); await pg.fill(q('f104-row-refs-0-target'), 'docs/a.pdf');
await pg.locator(q('f104-ref-paths') + ' summary').click(); await pg.fill(q('f104-ref-base'), 'C:/proj');
await pg.click(q('f104-ref-full-0'));
ok((await pg.inputValue(q('f104-row-refs-0-target'))) === 'C:/proj/docs/a.pdf', 'Full path joins the base folder: ' + await pg.inputValue(q('f104-row-refs-0-target')));
await pg.click(q('f104-ref-rel-0'));
ok((await pg.inputValue(q('f104-row-refs-0-target'))) === 'docs/a.pdf', 'Relative path takes the base folder off again');
await pg.click(q('f104-apply')); await pg.waitForTimeout(400);
ok(await app((c) => window.__wsApp.project.ext.F104.props.phase[c].refs[0].target === 'docs/a.pdf', ph), 'Apply stores the reference on the phase');
const cc = await app(async () => { const CM = await import('/src/workspace/logic/costModel.js'); return CM.normalizeModel(window.__wsApp.project.ext.F32, window.__wsApp.project).components[0].id; });
await load('F104', { kind: 'costComp', ids: [cc] });
ok(/^Cost component properties/.test((await pg.innerText(q('f104-title'))).trim()), 'the cost component opens its own properties window');

await load('F32');
ok(await pg.locator('[data-testid^="f32-props-"]').count() > 0, 'the cost components table has a Properties button per component');
await load('F21');
await pg.click(q('f21-row-' + ph)); await pg.waitForTimeout(300);
ok(await pg.locator(q('f21-phase-props')).count() === 1, 'the phase panel has a Properties button');
ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
