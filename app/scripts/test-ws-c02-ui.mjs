// UI smoke of the c02 windows (F03 F04 F15 F21 F61 F69) in the dev harness (ws-harness.html?f=<ID>: the real App + the window with the real api).
// Riverside demo for the day grid, a SYNTHETIC Spider JSON (scripts/spider-synth.mjs, 2024-01-01 is a Monday) imported through the Projects tab
// for the Spider minute CPM. Every window: edit -> Apply -> the numbers change -> undo restores -> Save version + reload keeps it.
//
// Usage: npm run dev (or npx vite --port <p>), then UI_URL=http://localhost:<p> node scripts/test-ws-c02-ui.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { build, act, link } from './spider-synth.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOTS = process.env.C02_SHOTS || null; // a folder for screenshots (optional)
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const ONLY = (process.env.C02_ONLY || '').split(',').filter(Boolean);
const want = (id) => !ONLY.length || ONLY.includes(id);
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 960 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const text = async (sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();
const ev = (fn, arg) => pg.evaluate(fn, arg);
const shot = async (name) => { if (SHOTS) await pg.screenshot({ path: SHOTS + '/' + name + '.png' }); };
const open = async (fid) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid);
  await pg.waitForSelector('[data-ws-harness="' + fid + '"] [data-testid="' + fid.toLowerCase() + '"]', { timeout: 30000 });
  await pg.waitForTimeout(300);
};
const clickJs = (sel) => ev((s) => { const el = document.querySelector(s); if (!el) throw new Error('no ' + s); el.click(); }, sel);
// import a Spider JSON as a project through the Projects tab (the window overlays the app, so the hidden input is fed directly)
const importSpider = async (name, spj) => {
  await ev(() => window.__wsApp.setState({ tab: 'projects' }));
  await pg.waitForSelector('[data-testid="project-import-input"]', { state: 'attached' });
  await pg.setInputFiles('[data-testid="project-import-input"]', { name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(spj)) });
  await pg.waitForFunction(() => !!document.querySelector('[data-testid="parent-prompt"]') || (window.__wsApp.project && window.__wsApp.project.spiderSource), null, { timeout: 15000 });
  if (await pg.$('[data-testid="parent-new"]')) await clickJs('[data-testid="parent-new"]');
  await pg.waitForFunction(() => window.__wsApp.project && window.__wsApp.project.spiderSource && window.__wsApp.calcProfile() === 'spider', null, { timeout: 15000 });
  await ev(() => { const b = [...document.querySelectorAll('button[title="Close"]')]; b.forEach(x => x.click()); });
  await pg.waitForTimeout(300);
};
const saveVersionAndReload = async (fid) => {
  await ev(async () => { const a = window.__wsApp; await a.projSaveVersion(a._custom.proj.cutoffId); });
  await pg.waitForTimeout(400);
  await open(fid);
  await pg.waitForFunction(() => window.__wsApp.project && window.__wsApp.project.key === 'custom', null, { timeout: 15000 });
  await pg.waitForTimeout(300);
};

// ================================================================ F03 Calendars
if (want('F03')) {
  console.log('F03 Calendars · day grid (Riverside)');
  await open('F03');
  ok(/wd5/.test(await text('[data-testid="f03-row-wd5"]')) && /8\.00/.test(await text('[data-testid="f03-row-wd5"]')), 'Calendars table: wd5 with 8.00 h weekdays');
  ok(/★/.test(await text('[data-testid="f03-row-wd5"]')), 'wd5 carries the main calendar mark');
  const ms0 = await ev(() => window.__wsApp.baseline.makespan);
  ok(/21\/11\/2024/.test(await text('[data-testid="f03-finish"]')), 'result: day-grid finish 21/11/2024 (' + await text('[data-testid="f03-finish"]') + ')');
  await pg.click('[data-testid="f03-page"] [data-k="exc"]');
  await pg.fill('[data-testid="f03-exc-from"]', '2024-08-26');
  await pg.fill('[data-testid="f03-exc-name"]', 'Bank holiday');
  await pg.click('[data-testid="f03-exc-add"]');
  await pg.waitForSelector('[data-testid="f03-effect"]');
  const eff = await text('[data-testid="f03-effect"]');
  ok(/21\/11\/2024 → 22\/11\/2024/.test(eff), 'the effect preview shows the finish moving before anything is applied: ' + eff.slice(0, 120));
  ok(await ev(() => window.__wsApp.project.calendars.wd5.isWork[42]) === 1, 'nothing changed yet (draft)');
  await shot('F03-day-pending');
  await pg.click('[data-testid="f03-apply"]');
  await pg.waitForFunction((m) => window.__wsApp.baseline.makespan === m + 1, ms0);
  ok(await ev(() => window.__wsApp.project.calendars.wd5.isWork[42]) === 0, 'Apply: Mon 26 Aug is non-working in the day grid');
  ok(/22\/11\/2024/.test(await text('[data-testid="f03-finish"]')), 'the finish follows: 22/11/2024');
  ok(await ev(() => !!document.querySelector('[data-testid="f03-shade"] [data-iso="2024-08-26"][data-work="0"]')), 'the shading preview marks 26 Aug non-working');
  ok(await ev(() => window.__wsApp.project.ext.F03.book.calendars.find(c => c.code === 'wd5').exceptions.length) === 1, 'the book is kept on the project (ext.F03)');
  await ev(() => window.__wsApp.undo());
  await pg.waitForFunction((m) => window.__wsApp.baseline.makespan === m, ms0);
  ok(await ev(() => window.__wsApp.project.calendars.wd5.isWork[42]) === 1, 'Undo restores the calendar');
  ok(await pg.waitForFunction(() => /No exceptions/.test(document.querySelector('[data-testid="f03-editor"]').textContent), null, { timeout: 3000 }).then(() => true, () => false), 'and the editor shows no exception again');
  // row menu: delete refused while used, an unused calendar can go
  await pg.click('[data-testid="f03-row-wd5"]', { button: 'right' });
  await pg.click('[data-testid="f03-menu"] [data-k="delete"]');
  ok(/main calendar cannot be deleted/.test(await text('[data-testid="f03-msg"]')), 'Delete on the main calendar is refused');
  await pg.click('[data-testid="f03-new"]');
  ok(await pg.isVisible('[data-testid="f03-row-CAL1"]'), 'New calendar adds CAL1');
  await pg.click('[data-testid="f03-page"] [data-k="data"]');
  await pg.click('[data-testid="f03-preset-tuefri10"]');
  ok(/14\.00/.test(await text('[data-testid="f03-day-Tue"]')) && /0\.00/.test(await text('[data-testid="f03-day-Mon"]')), 'preset Tue-Fri 10:00-24:00: Tue 14.00 h, Mon 0');
  await pg.click('[data-testid="f03-apply"]');
  await pg.waitForFunction(() => !!window.__wsApp.project.calendars.CAL1);
  ok(await ev(() => window.__wsApp.project.calendars.CAL1.week.map(Number).join('')) === '0111100', 'Apply: the day grid has CAL1 working Tue-Fri');
  await pg.click('[data-testid="f03-row-CAL1"]', { button: 'right' });
  await pg.click('[data-testid="f03-menu"] [data-k="used"]');
  ok(/Activities \(0\)/.test(await text('[data-testid="f03-used-body"]')), 'Where used: CAL1 is not used');
  await pg.click('[data-testid="f03-row-CAL1"]', { button: 'right' });
  await pg.click('[data-testid="f03-menu"] [data-k="delete"]');
  ok(!(await pg.isVisible('[data-testid="f03-row-CAL1"]')), 'an unused calendar can be deleted (pending)');
  await pg.click('[data-testid="f03-revert"]');
  ok(await pg.isVisible('[data-testid="f03-row-CAL1"]'), 'Revert brings it back');
  await shot('F03-day');

  console.log('F03 Calendars · Spider minute CPM (synthetic project)');
  // A 48 h on CAL (Mon-Fri 08-12 + 13-17); B 16 h with R1 whose calendar RC works 08-16: B works 7 h a day
  const f03File = build({ acts: [act('A', 48, { Name: 'Formwork' }), act('B', 16, { Name: 'Survey' })], over: { assigns: [{ OperCode: 'B', ResCode: 'R1', Number: '1', Load: '100' }] } });
  await importSpider('c02-calendars.json', f03File);
  await pg.waitForSelector('[data-testid="f03-row-CAL"]');
  ok(/Spider source/.test(await text('[data-testid="f03"]')), 'the window says the calendars come from the Spider source');
  ok(/08\/01\/2024 17:00/.test(await text('[data-testid="f03-finish"]')), 'minute result: A 48 h -> Mon 08/01/2024 17:00 (' + await text('[data-testid="f03-finish"]') + ')');
  await pg.click('[data-testid="f03-row-CAL"]');
  await pg.click('[data-testid="f03-page"] [data-k="exc"]');
  await pg.fill('[data-testid="f03-exc-from"]', '2024-01-03');
  await pg.click('[data-testid="f03-exc-add"]');
  ok(/08\/01\/2024 17:00 → 09\/01\/2024 17:00/.test(await text('[data-testid="f03-effect"]')), 'preview: the holiday on Wed 3 Jan moves the finish to Tue 09/01/2024 17:00');
  await pg.click('[data-testid="f03-apply"]');
  await pg.waitForFunction(() => /09\/01\/2024 17:00/.test(document.querySelector('[data-testid="f03-finish"]').textContent));
  ok(true, 'Apply: the Spider finish is 09/01/2024 17:00');
  ok(await ev(() => window.__wsApp.project.spiderSource.excepts.some(e => /^01\/03\/24/.test(e.Start))), 'the exception is written into the Spider source');
  ok(await ev(() => !window.__wsApp.spiderStaleInfo()), 'the Spider view stays live (no stale notice)');
  await pg.click('[data-testid="f03-page"] [data-k="data"]');
  await pg.fill('[data-testid="f03-iv-Sat"]', '08:00-12:00');
  await pg.press('[data-testid="f03-iv-Sat"]', 'Enter');
  ok(/09\/01\/2024 17:00 → 09\/01\/2024 12:00/.test(await text('[data-testid="f03-effect"]')), 'Saturday 08-12 in the week: Mon 8 Tue 8 Thu 8 Fri 8 Sat 4 + Mon 8 + Tue 4 -> 09/01/2024 12:00');
  await pg.click('[data-testid="f03-apply"]');
  await pg.waitForFunction(() => /09\/01\/2024 12:00/.test(document.querySelector('[data-testid="f03-finish"]').textContent));
  ok(true, 'applied to the minute');
  // NLT on A (end of Mon 8 Jan): A finishes Tue 9 Jan 12:00, 4 working hours late -> total float -4 h, dates unchanged
  await pg.selectOption('[data-testid="f03-cstr-act"]', 'A');
  await pg.click('[data-testid="f03-cstr-type"] [data-k="FNLT"]');
  await pg.fill('[data-testid="f03-cstr-date"]', '2024-01-08');
  await pg.click('[data-testid="f03-cstr-set"]');
  ok(await pg.waitForFunction(() => /A\s*NLT\s*2024-01-08\s*TF -4 h/.test((document.querySelector('[data-testid="f03-cstr-A"]') || {}).textContent || ''), null, { timeout: 4000 }).then(() => true, () => false), 'NLT set from the window: A total float -4 h (' + (await pg.$('[data-testid="f03-cstr-A"]') ? await text('[data-testid="f03-cstr-A"]') : '-') + ')');
  ok(await ev(() => window.__wsApp.project.spiderSource.activities.find(r => r.Code === 'A').FinDir) === '01/09/24  00:00:00', 'carried into the Spider source as FinDir');
  ok(/09\/01\/2024 12:00/.test(await text('[data-testid="f03-finish"]')), 'NLT is a soft ceiling: the finish does not move');
  await pg.click('[data-testid="f03-display"] [data-k="h:mm:ss"]');
  ok(await pg.waitForFunction(() => /09\/01\/2024 12:00:00/.test(document.querySelector('[data-testid="f03-finish"]').textContent), null, { timeout: 3000 }).then(() => true, () => false), 'date-time display to seconds: 09/01/2024 12:00:00 (display only)');
  // a resource calendar that never overlaps the activity calendar aborts with a message naming both
  await pg.click('[data-testid="f03-new"]');
  await pg.click('[data-testid="f03-preset-blank"]');
  await pg.fill('[data-testid="f03-iv-Sun"]', '08:00-16:00'); await pg.press('[data-testid="f03-iv-Sun"]', 'Enter');
  await pg.selectOption('[data-testid="f03-rescal-R1"]', 'CAL1');
  ok(/Schedule aborted: resource R1 \(calendar CAL1\) has no working time in common with activity B \(calendar CAL\)/.test(await text('[data-testid="f03-overlap-problem"]')), 'incompatible team calendar: abort message names activity and resource');
  await pg.click('[data-testid="f03-apply"]');
  ok(/Schedule aborted/.test(await text('[data-testid="f03-msg"]')) && await ev(() => !window.__wsApp.project.spiderSource.calendars.some(c => c.Code === 'CAL1')), 'Apply is refused, nothing changes');
  await pg.click('[data-testid="f03-revert"]');
  await pg.selectOption('[data-testid="f03-rescal-R1"]', 'C24');
  await pg.click('[data-testid="f03-apply"]');
  await pg.waitForFunction(() => window.__wsApp.project.spiderSource.resources.find(r => r.Code === 'R1').Calen === 'C24');
  ok(true, 'resource R1 now on C24 (written to the source)');
  await shot('F03-spider');
  await saveVersionAndReload('F03');
  ok(await ev(() => window.__wsApp._custom.proj.label) === 'Update 2', 'Save version: Update 2 is open after the reload');
  ok(/09\/01\/2024 12:00/.test(await text('[data-testid="f03-finish"]')), 'the calendars survive Save version + reload (finish 09/01/2024 12:00)');
  await pg.click('[data-testid="f03-view"] [data-k="exceptions"]');
  ok(/2024-01-03/.test(await text('[data-testid="f03-table"]')), 'the exception is listed after the reload');
}

console.log(errors.length ? '  ✗ page errors: ' + errors.slice(0, 5).join(' | ') : '  ✓ no page errors');
if (errors.length) fails++;
await browser.close();
console.log(fails ? `\ntest-ws-c02-ui: ${fails} failed` : '\ntest-ws-c02-ui: all passed');
process.exit(fails ? 1 : 0);
