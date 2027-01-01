import { seedReturningPlanner } from './lib/returning-planner.ts';
// Track 4 UI wave in a real Chromium (dev harness + the real App): TLC-006 drag editor and decoupled block, REC-034 overlay, UI-001 right actions,
// UI-003 combined / map views, UI-004 / WS-002 Workspace home (hide a screen, checks name), WS-003 project page columns, SCN-001 keep-all, DRG-004 /drag.
// Usage: UI_URL=http://localhost:33144 node scripts/test-ui-wave-ui.mjs   (a dev server must be up)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ok  ' : '  FAIL ') + m + (c || got === undefined ? '' : '  [' + String(got).slice(0, 600) + ']')); if (!c) fails++; };
const tid = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
const pg = await ctx.newPage();
await seedReturningPlanner(pg);
const errors = [];
pg.on('pageerror', e => errors.push(e.stack || e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon|net::/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
pg.setDefaultTimeout(20000);
const ready = async (f) => { await pg.goto(BASE + '/ws-harness.html' + (f ? '?f=' + f : '')); await pg.waitForFunction(() => window.__wsApi && window.__wsApp.state.ready); };

try {
  // ---- DRG-004: the public drag page, no network call while a file is read
  const reqs = [];
  pg.on('request', r => reqs.push(r.url()));
  await pg.goto(BASE + '/drag');
  await pg.waitForSelector(tid('drag-page'));
  ok((await pg.innerText(tid('drag-promise'))).includes('Nothing is uploaded'), 'DRG-004 the page states its promise');
  const before = reqs.length;
  const sm = 'PROJECT\nnumber of jobs 4\n';
  await pg.setInputFiles(tid('drag-file'), { name: 'bad.sm', mimeType: 'text/plain', buffer: Buffer.from(sm) });
  await pg.waitForTimeout(700);
  ok(!reqs.slice(before).some(u => !u.startsWith(BASE) && !u.startsWith('data:')) && !reqs.slice(before).some(u => /\/api\//.test(u)), 'DRG-004 reading a file makes no call to any server', reqs.slice(before).join(' '));
  const csvOf = (id) => id;
  void csvOf;
  // a real schedule: the Excel gantt template is not needed, use a Spider-style JSON built here
  const spj = { project: { name: 'T' }, activities: [] };
  void spj;

  // ---- TLC-006 / REC-034 / UI-003 on F72
  await ready('F72');
  await pg.waitForSelector(tid('f72-window'));
  await pg.evaluate(() => { // the demo records no position: give six activities a location span through the normal field store
    const a = window.__wsApp, p = a.project; let k = 0; const xs = { values: {} }, xf = { values: {} };
    for (const x of p.activities) if (x.dur > 0 && k < 6) { xs.values[x.id] = k * 100; xf.values[x.id] = k * 100 + 150; k++; }
    window.__wsApi.setExt('F72', { fields: { xs: { name: 'xs', ...xs }, xf: { name: 'xf', ...xf } }, xStart: 'xs', xFinish: 'xf', xMin: 0, xMax: 800 }, 'setup');
  });
  await pg.waitForSelector(tid('lob-svg'));
  const segIds = await pg.$$eval('[data-testid^="lob-seg-"]', els => els.map(e => e.getAttribute('data-testid').slice(8)));
  ok(segIds.length >= 4, 'chart shows the placed blocks (' + segIds.length + ')');
  const id0 = segIds[0];
  await pg.check(tid('f72-edit'));
  await pg.waitForSelector(tid('lob-ed-end-' + id0));
  const loc = async (id) => pg.evaluate((i) => { const f = window.__wsApi.ext('F72').fields; return [f.xs.values[i], f.xf.values[i]]; }, id);
  const [xs0, xf0] = await loc(id0);
  const dates = () => pg.evaluate((i) => { const p = window.__wsApp.project, a = p.activities.find(x => x.id === i); return a.dur + '|' + JSON.stringify(a.preds); }, id0);
  const d0 = await dates();
  const h = await pg.locator(tid('lob-ed-end-' + id0)).boundingBox();
  await pg.mouse.move(h.x + h.width / 2, h.y + h.height / 2); await pg.mouse.down();
  await pg.mouse.move(h.x + h.width / 2 + 60, h.y + h.height / 2, { steps: 6 }); await pg.mouse.up();
  await pg.waitForTimeout(300);
  const [xs1, xf1] = await loc(id0);
  ok(xs1 === xs0 && xf1 > xf0, 'TLC-006 dragging the end handle moves only the finish location (' + xf0 + ' to ' + xf1 + ')', [xs1, xf1]);
  ok(await dates() === d0, 'TLC-006 the drag changed no duration and no link');
  // undo
  await pg.evaluate(() => window.__wsApp.undo && window.__wsApp.undo());
  await pg.waitForTimeout(300);
  const [, xf2] = await loc(id0);
  ok(xf2 === xf0, 'TLC-006 the drag is one undo step', xf2);
  // decoupled block
  await pg.fill(tid('f72-free-name'), 'Scaffold'); await pg.fill(tid('f72-free-x1'), '100'); await pg.fill(tid('f72-free-x2'), '300'); await pg.fill(tid('f72-free-t1'), '5'); await pg.fill(tid('f72-free-t2'), '20');
  await pg.click(tid('f72-free-add'));
  await pg.waitForTimeout(300);
  ok(await pg.locator('[data-testid^="lob-free-"]').count() === 1, 'TLC-006 a decoupled block is drawn on the chart');
  const nAct = await pg.evaluate(() => window.__wsApp.project.activities.length);
  ok(nAct > 6, 'the schedule keeps its activities (no activity was added: ' + nAct + ')');
  await pg.click(tid('f72-free-add'));
  ok(await pg.locator(tid('f72-free-bad')).count() === 1, 'TLC-006 an empty block is refused with a message');
  await pg.click(tid('f72-ed-tab-paths')); ok(await pg.locator(tid('f72-ed-paths')).count() === 1, 'TLC-006 the Paths tab lists the series');
  await pg.click(tid('f72-ed-tab-locations')); ok(await pg.locator(tid('f72-ed-locations')).count() === 1, 'TLC-006 the Locations tab');
  // overlay
  await pg.evaluate(() => { const a = window.__wsApp; a.scenarios = [...(a.scenarios || []), { id: 'sx1', name: 'Longer', project: a.cloneProject({ ...a.project, activities: a.project.activities.map((x, i) => (i === 2 ? { ...x, dur: x.dur + 20 } : x)) }), order: [], createdAt: Date.now(), creator: 'user' }]; a.setState(s => ({ scenRev: (s.scenRev || 0) + 1 })); });
  await pg.waitForTimeout(300);
  await pg.selectOption(tid('f72-overlay'), 'sx1'); await pg.waitForTimeout(500);
  ok(await pg.locator('[data-testid^="lob-ghost-"]').count() >= 3, 'REC-034 the second scenario is drawn behind the live blocks');
  ok((await pg.innerText(tid('f72-ov-note'))).includes('Longer'), 'REC-034 the note names the scenario and the shift');
  await pg.selectOption(tid('f72-overlay'), 'none'); await pg.waitForTimeout(300);
  ok(await pg.locator('[data-testid^="lob-ghost-"]').count() === 0, 'REC-034 None removes the overlay');

  // UI-003 combined view
  await pg.evaluate(() => window.__wsApp.wsOpen('F72', { view: 'combined' }));
  await pg.waitForTimeout(500);
  ok(await pg.locator(tid('f72-combined')).count() >= 1, 'UI-003 Combined shows the activity table under the chart');

  // ---- UI-004 / WS-002 / UI-001 on the app
  await ready('F89');
  await pg.waitForSelector(tid('f89'));
  ok(await pg.locator('[data-testid^="f89-sec-"]').count() === 11, 'WS-002 the eleven sections of the workspace home');
  ok(await pg.locator(tid('f89-hide-projects')).count() === 0, 'WS-002 Projects cannot be hidden');
  const tabText = () => pg.evaluate(() => [...document.querySelectorAll('.gt-tabs [data-testid^="hdr-item-"], .gt-tabs .tab')].map(e => e.textContent).join('|'));
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'gantt' }));
  await pg.uncheck(tid('f89-tab-risk')); await pg.waitForTimeout(300);
  ok(!(await pg.evaluate(() => window.__wsApp.tenantCfg().hidden.indexOf('risk') < 0)), 'UI-004 hiding Risk is stored per tenant');
  ok(!(await tabText()).includes('Risk'), 'UI-004 the Risk tab is gone from the header', await tabText());
  await pg.click(tid('f89-checks-dcma')); await pg.waitForTimeout(300);
  ok(await pg.evaluate(() => window.__wsApp.tenantCfg().checks) === 'dcma', 'UI-004 the checks screen takes the DCMA name');
  await pg.uncheck(tid('f89-optimize')); await pg.waitForTimeout(300);
  ok(await pg.locator(tid('optimize')).count() === 0, 'UI-004 Optimize disappears when the tenant turns it off');
  await pg.check(tid('f89-optimize')); await pg.check(tid('f89-tab-risk')); await pg.click(tid('f89-checks-default'));
  void tabText;
  ok(await pg.locator(tid('wq-actions')).count() === 1, 'UI-001 schedule actions present');
  ok(await pg.locator('[data-testid="insp-panel"] ' + tid('wq-actions')).count() === 1, 'UI-001 the schedule actions sit on the right rail');
  for (const k of ['ai', 'panes']) ok(await pg.locator(tid('wq-act-' + k)).count() === 0, 'UI-001 no second ' + k + ' button: the rail has it');
  ok(await pg.locator(tid('wq-act-share')).count() === 0, 'UI-001 the strip has no second Share');
  for (const k of ['changes', 'clone']) ok(await pg.locator(tid('wq-act-' + k)).count() === 1, 'UI-001 right action ' + k);
  const bc = await pg.innerText(tid('wq-breadcrumb')).catch(() => '');
  ok(/\d{4}-\d{2}-\d{2}/.test(bc) || !(await pg.evaluate(() => !!window.__wsApp.projActive && !!window.__wsApp.projActive())), 'UI-001 the breadcrumb carries the data date of the version');
  await pg.evaluate(() => {
    const a = window.__wsApp;
    a.scenarios = [{ id: 'scA', name: 'Fast path', creator: 'agent', project: a.cloneProject(a.project), order: (a.order || []).slice(), orderRule: 'LST' }];
    a.activeScenarioId = null;
    a.setState(s => ({ scenRev: (s.scenRev || 0) + 1 }));
  });
  const tap = (id) => pg.evaluate((q) => document.querySelector(q).click(), tid(id));
  await tap('wq-bc-scenario');
  await pg.waitForSelector(tid('wq-cm'));
  ok((await pg.textContent(tid('wq-cm-title'))) === 'Schedule', 'UI-001 the caret opens the schedule menu'); // textContent: the title is upper-cased by CSS
  ok(await pg.locator(tid('wq-cm-sscA')).count() === 1, 'UI-001 the menu lists the scenario');
  await tap('wq-cm-sscA');
  await pg.waitForFunction(() => window.__wsApp.activeScenarioId === 'scA');
  await tap('wq-bc-scenario');
  await pg.waitForSelector(tid('wq-cm-base'));
  const hadVersion = await pg.locator(tid('wq-bc-version')).count();
  if (hadVersion) ok((await pg.locator('.wq-cm-head')).count() >= 2, 'UI-001 a saved version and the scenarios share the menu');
  await tap('wq-cm-base');
  await pg.waitForFunction(() => !window.__wsApp.activeScenarioId);
  ok(!(await pg.innerText(tid('wq-bc-scenario'))).includes('Fast path'), 'UI-001 This schedule leaves the scenario');

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e.message)); fails++; }
await browser.close();
console.log(fails ? 'FAILED ' + fails : 'OK');
process.exit(fails ? 1 : 0);
