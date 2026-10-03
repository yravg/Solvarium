// UI smoke of cluster c01 (F01 F09 F20 F24 F26 F49) through the dev harness (ws-harness.html?f=<ID>): the real App under the window and the
// real api. Every section edits, commits, checks the numbers the engine gives, undoes, and (where the data belongs to the project) saves a
// version and reloads. Usage: dev server up (npx vite --port 33111), UI_URL=http://localhost:33111 node scripts/test-ws-c01-ui.mjs [F01,F09,...]
import { chromium } from 'playwright';
import { build, act, link } from './spider-synth.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const ONLY = (process.argv[2] || '').split(',').filter(Boolean);
const want = (id) => !ONLY.length || ONLY.includes(id);
const SHOTS = process.env.C01_SHOTS || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 920 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource|ECONNREFUSED|ERR_CONNECTION/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const open = async (id, props) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + id + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
  await pg.waitForSelector('[data-ws-harness="' + id + '"] .c01', { timeout: 30000 });
};
const T = (sel) => pg.innerText(sel).then(s => s.replace(/\s+/g, ' ').trim());
const val = (sel) => pg.inputValue(sel);
const app = (fn, arg) => pg.evaluate(fn, arg);
const span = () => app(() => window.__wsApp.baseline.makespanWd);
const shot = async (name) => { if (SHOTS) await pg.screenshot({ path: SHOTS + '/' + name + '.png' }); };
const overlay = (on) => app((v) => { const el = document.querySelector('[data-ws-harness]'); if (el) el.style.display = v ? '' : 'none'; }, on);
const spiderFile = () => build({
  acts: [act('S', 0, { Name: 'Notice to proceed' }), act('A', 16, { Name: 'Bulk excavation' }), act('B', 8, { Name: 'Site clearing' }), act('C', 8, { Name: 'Piling works' })],
  links: [link('S', 'A'), link('S', 'B'), link('A', 'C'), link('B', 'C')],
});
const importSpider = async () => {
  await overlay(false);
  await pg.click('.gt-tabs button:text-is("Projects")');
  await pg.setInputFiles('[data-testid="project-import-input"]', { name: 'synthetic-c01.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(spiderFile())) });
  await pg.waitForSelector('[data-testid="calc-chip"], [data-testid="parent-prompt"]');
  if (await pg.isVisible('[data-testid="parent-prompt"]')) { await pg.click('[data-testid="parent-new"]'); await pg.waitForSelector('[data-testid="calc-chip"]'); }
  await pg.waitForTimeout(400);
  const panel = await pg.$('button[title="Close"]'); if (panel) await panel.click();
  await overlay(true);
};

// ------------------------------------------------------------------ F01 activity properties
if (want('F01')) {
  console.log('F01 activity properties');
  await open('F01', { id: 'A4' });
  ok(await val('[data-testid="f01-pick"]') === 'A4' && await val('[data-testid="f01-name"]') === 'Bulk excavation — zone A', 'opens on A4 with its name');
  ok(/Not started/.test(await T('[data-testid="f01-state"]')), 'derived state Not started');
  ok(await pg.isVisible('[data-testid="f01-page-userFields"].off') && /none/.test(await T('[data-testid="f01-page-materials"]')), 'Materials / User fields listed dimmed (no data)');
  await pg.fill('[data-testid="f01-code"]', 'A7');
  ok(/already used by "Piling — zone A"/.test(await T('[data-testid="f01-err-code"]')), 'duplicate code named inline');
  ok(await pg.isDisabled('[data-testid="f01-apply"]') && await pg.isVisible('[data-testid="f01-errors"]'), 'an error blocks Apply');
  await pg.fill('[data-testid="f01-code"]', 'A 4');
  ok(/Space is not allowed/.test(await T('[data-testid="f01-err-code"]')), 'space rejected');
  await pg.fill('[data-testid="f01-code"]', '4.3.1');
  ok(await pg.isVisible('[data-testid="f01-code-ok"]'), 'dotted code 4.3.1 accepted');
  await pg.fill('[data-testid="f01-code"]', 'A4');
  const before = await span();
  await pg.fill('[data-testid="f01-dur"]', '10');
  await shot('f01-dirty');
  await pg.click('[data-testid="f01-apply"]');
  await pg.waitForFunction((b) => window.__wsApp.baseline.makespanWd === b + 2, before, { timeout: 5000 }).catch(() => {});
  ok(await span() === before + 2, 'Apply: A4 8 -> 10 wd moves the finish ' + before + ' -> ' + (await span()) + ' wd');
  ok(await val('[data-testid="f01-dur"]') === '10' && await pg.isDisabled('[data-testid="f01-apply"]'), 'dialog stays open, clean, on the new value');
  await app(() => window.__wsApp.undo());
  await pg.waitForTimeout(400);
  ok(await span() === before && await val('[data-testid="f01-dur"]') === '8', 'undo restores the schedule and the dialog follows');
  // pin: follow the selection, unsaved prompt
  await app(() => window.__wsApi.select(['A4']));
  await pg.fill('[data-testid="f01-priority"]', '500');
  await app(() => window.__wsApi.select(['A5']));
  await pg.waitForSelector('[data-testid="f01-unsaved"]');
  ok(/Priority/.test(await T('[data-testid="f01-unsaved"]')) && /A5/.test(await T('[data-testid="f01-unsaved"]')), 'selection moved with unsaved edits: the prompt names the field and the new activity');
  await shot('f01-unsaved');
  await pg.click('[data-testid="f01-unsaved-apply"]');
  await pg.waitForTimeout(400);
  ok(await val('[data-testid="f01-pick"]') === 'A5' && await app(() => window.__wsApp.project.activities.find(a => a.id === 'A4').priority) === 500, 'Apply & switch: A4 priority 500 stored, dialog on A5');
  await pg.fill('[data-testid="f01-shortName"]', 'EXC-B');
  await app(() => window.__wsApi.select(['A6']));
  await pg.waitForSelector('[data-testid="f01-unsaved"]');
  await pg.click('[data-testid="f01-unsaved-discard"]');
  await pg.waitForTimeout(300);
  ok(await val('[data-testid="f01-pick"]') === 'A6' && !(await app(() => window.__wsApp.project.activities.find(a => a.id === 'A5').shortName)), 'Discard: nothing stored, dialog on A6');
  await pg.click('[data-testid="f01-pin"]');
  await app(() => window.__wsApi.select(['A7']));
  await pg.waitForTimeout(400);
  ok(await val('[data-testid="f01-pick"]') === 'A6', 'pin off: the dialog stays on its activity');
  await pg.click('[data-testid="f01-pin"]');
  // pages
  await pg.selectOption('[data-testid="f01-pick"]', 'A4');
  await pg.waitForTimeout(300);
  await pg.click('[data-testid="f01-page-resources"]');
  ok(await val('[data-testid="f01-req-LAB"]') === '3' && await val('[data-testid="f01-req-EXC"]') === '2', 'Resources page: EXC 2 / LAB 3');
  await pg.click('[data-testid="f01-page-costs"]');
  ok(/£9,600/.test(await T('[data-testid="f01-costs"]')) && /£5,280/.test(await T('[data-testid="f01-costs"]')) && /£14,880/.test(await T('[data-testid="f01-cost-total"]')) && await val('[data-testid="f01-crashCut"]') === '2', 'Cost components: EXC 2 x £600 x 8 = £9,600, LAB 3 x £220 x 8 = £5,280, total £14,880; crash max cut 2');
  await pg.click('[data-testid="f01-page-calculated"]');
  ok(/0 wd/.test(await T('[data-testid="f01-calc-tf"]')), 'Calculated data: A4 total float 0 wd (read-only)');
  await shot('f01-calculated');
  await pg.click('[data-testid="f01-page-links"]');
  await pg.fill('[data-testid="f01-lag-A3"]', '2');
  const b2 = await span();
  await pg.click('[data-testid="f01-ok"]');
  await pg.waitForTimeout(400);
  ok(await span() === b2 + 2 && await app(() => document.body.dataset.wsClosed === '1'), 'OK commits the lag A3 -> A4 +2 (finish +2 wd) and closes');
  await app(() => window.__wsApp.undo());
  // default new activity
  await open('F01', { id: 'A30' });
  await pg.click('[data-testid="f01-new"]');
  await pg.waitForTimeout(400);
  const a31 = await app(() => window.__wsApp.project.activities.find(a => a.id === 'A31'));
  ok(a31 && a31.dur === 5 && a31.cal === 'wd5' && !a31.cstr && await val('[data-testid="f01-pick"]') === 'A31', 'New activity: A31, 5 wd, ASAP, dialog on it');
  // viewer role
  await app(() => window.__wsApp.setState({ role: 'viewer' }));
  await pg.waitForTimeout(400);
  ok(await pg.isDisabled('[data-testid="f01-name"]') && await pg.isDisabled('[data-testid="f01-new"]') && /Viewer role/.test(await T('.c01-foot')), 'viewer role: read-only');
  await app(() => window.__wsApp.setState({ role: undefined }));

  // Spider project: the edit reaches the Spider minute CPM, a rename is blocked, Save version keeps it
  console.log('F01 on a Spider project');
  await importSpider();
  await pg.selectOption('[data-testid="f01-pick"]', 'A');
  await pg.waitForTimeout(300);
  await pg.click('[data-testid="f01-page-calculated"]');
  await pg.waitForSelector('[data-testid="f01-spider"]');
  ok(/02\/01\/24 17:00/.test(await T('[data-testid="f01-spider"]')), 'Spider minute CPM: A finishes 02/01/24 17:00');
  await pg.click('[data-testid="f01-page-data"]');
  await pg.fill('[data-testid="f01-code"]', 'Z9');
  ok(/Spider source keys activities by Code/.test(await T('[data-testid="f01-dialog"]')), 'rename blocked on a Spider project, with the reason');
  await pg.fill('[data-testid="f01-code"]', 'A');
  await pg.fill('[data-testid="f01-dur"]', '3');
  await pg.fill('[data-testid="f01-shortName"]', 'EXC');
  await pg.click('[data-testid="f01-apply"]');
  await pg.waitForTimeout(500);
  await pg.click('[data-testid="f01-page-calculated"]');
  ok(/03\/01\/24 17:00/.test(await T('[data-testid="f01-spider"]')), 'duration 2 -> 3 days carried into the Spider source: A finishes 03/01/24 17:00');
  ok(await app(() => { const a = window.__wsApp.project.spiderSource.activities.find(x => x.Code === 'A'); return a && +a.DurPlan === 24; }), 'Spider source DurPlan = 24 h');
  await overlay(false);
  await pg.click('[data-testid="version-picker"] button:has-text("Save version")');
  await pg.waitForFunction(() => /Update 2/.test(document.querySelector('[data-testid="version-picker"]').textContent), null, { timeout: 8000 }).catch(() => {});
  await pg.reload();
  await pg.waitForSelector('[data-ws-harness="F01"] .c01', { timeout: 30000 });
  await pg.waitForTimeout(800);
  await pg.selectOption('[data-testid="f01-pick"]', 'A').catch(() => {});
  await pg.waitForTimeout(300);
  ok(await val('[data-testid="f01-dur"]') === '3' && await val('[data-testid="f01-shortName"]') === 'EXC', 'after Save version and reload: duration 3 and short name EXC');
  ok(/3 d · 24 h/.test(await T('[data-testid="f01-teams"]')), 'duration of teams in the Spider calendar hours: 3 d · 24 h');
  await shot('f01-spider');
}

ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? fails + ' check(s) failed' : 'test-ws-c01-ui: all checks passed');
process.exit(fails ? 1 : 0);
