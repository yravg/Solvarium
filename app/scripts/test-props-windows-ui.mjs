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

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
