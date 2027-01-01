// UI smoke for GEN-006: the template picker inside the schedule builder (Agent tab). The template file is built in the test.
// Usage: UI_URL=http://localhost:33197 node scripts/test-pl3-io-ui.mjs   (a dev or preview server must be up)
import { seedReturningPlanner } from './lib/returning-planner.ts';
import { chromium } from 'playwright';
import { openTab } from './nav-lib.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const tid = (k) => '[data-testid="' + k + '"]';

const browser = await chromium.launch();
try {
  const page = await (await browser.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await seedReturningPlanner(page);
  await page.goto(BASE);
  await page.waitForSelector('.gtop');
  await openTab(page, 'Agent');
  await page.click(tid('agent-build'));
  await page.waitForSelector(tid('schedule-builder'));
  await page.click(tid('builder-template'));
  await page.waitForSelector(tid('tpl-select'));
  ok(!(await page.isVisible(tid('builder-input'))), 'From a template replaces the questions with the picker');
  ok((await page.locator(tid('tpl-select') + ' option').count()) >= 2, 'the picker lists the built-in templates');

  await page.fill(tid('tpl-param-floors'), '4');
  await page.fill(tid('tpl-start'), '2026-03-02');
  await page.click(tid('tpl-build'));
  await page.waitForSelector(tid('builder-preview'));
  const text = await page.innerText(tid('builder-preview'));
  ok(/4 floors/.test(text) && /Structure floor 4/.test(text) && !/Structure floor 5/.test(text), 'Build fills the template: 4 floors in the name and the activities');
  ok(/from a template/.test(text) && /Edits/.test(await page.innerText(tid('builder-edits'))), 'the preview is a proposal ("Edits — N changes") marked "from a template"');
  const finish4 = await page.innerText(tid('builder-finish'));
  await page.fill(tid('tpl-param-floors'), '8'); await page.click(tid('tpl-build'));
  await page.waitForFunction((sel) => /Structure floor 8/.test(document.querySelector(sel).innerText), tid('builder-preview'));
  ok((await page.innerText(tid('builder-finish'))) !== finish4, 'another parameter value gives another finish date');

  await page.fill(tid('tpl-param-floors'), '999'); await page.click(tid('tpl-build'));
  await page.waitForSelector(tid('builder-problems'));
  ok(/Floors/.test(await page.innerText(tid('builder-problems'))) && await page.isDisabled(tid('builder-open-new')), 'a value above the maximum is a named problem and Accept is off');

  await page.setInputFiles(tid('tpl-file'), { name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{"name":"x","activities":[]}') });
  await page.waitForSelector(tid('tpl-error'));
  ok(/broken\.json/.test(await page.innerText(tid('tpl-error'))), 'a template file that fails the check is refused with a reason');
  const own = { name: 'Depot {bays} bays', params: [{ key: 'bays', label: 'Bays', type: 'number', default: 2, min: 1, max: 20 }],
    activities: [{ id: 'S', name: 'Start', dur: 0 }, { id: 'B', name: 'Bay', dur: '=3+bays', preds: ['S'], repeat: 'bays' }, { id: 'E', name: 'Handover', dur: 0, preds: ['B'] }] };
  await page.setInputFiles(tid('tpl-file'), { name: 'depot.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(own)) });
  await page.waitForSelector(tid('tpl-param-bays'));
  ok(!(await page.isVisible(tid('tpl-error'))), 'a valid template file is added and selected, its parameters shown');
  await page.fill(tid('tpl-param-bays'), '3'); await page.click(tid('tpl-build'));
  await page.waitForFunction((sel) => /Bay 3/.test(document.querySelector(sel).innerText), tid('builder-preview'));
  await page.click(tid('builder-open-new'));
  await page.waitForSelector(tid('schedule-builder'), { state: 'detached' });
  await page.waitForFunction(() => /Depot 3 bays/.test(document.body.innerText));
  ok(true, 'Accept opens the template result as a new project');
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
} finally { await browser.close(); }
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
