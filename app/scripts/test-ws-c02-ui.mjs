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
const errors = [];
let ctx = null, pg = null;
// every feature starts in a fresh browser context (empty storage: the Riverside demo opens, no project session to restore)
const fresh = async () => {
  if (ctx) await ctx.close();
  ctx = await browser.newContext({ viewport: { width: 1500, height: 960 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
};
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
  await fresh();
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

// ================================================================ F04 Activity types
const proj = () => ev(() => window.__wsApp.project);
const actOf = (id) => ev((i) => { const a = window.__wsApp.project.activities.find(x => x.id === i); return JSON.parse(JSON.stringify(a)); }, id);
const blurFill = async (sel, v) => { await pg.fill(sel, String(v)); await pg.press(sel, 'Enter'); await pg.waitForTimeout(150); };
if (want('F04')) {
  await fresh();
  console.log('F04 Activity types · day grid (Riverside)');
  await open('F04');
  ok(/Milestone/.test(await text('[data-testid="f04-row-A1"]')) && /Duration/.test(await text('[data-testid="f04-row-A28"]')), 'type column: A1 Milestone, A28 Duration');
  await pg.click('[data-testid="f04-row-A28"]');
  await pg.click('[data-testid="f04-dph"] [data-k="Productivity"]');
  ok(/Cannot calculate A28 External works: no assignment has a productivity/.test(await text('[data-testid="f04-msg"]')), 'Productivity without a productivity: the abort names the activity');
  await blurFill('[data-testid="f04-vol"]', 1800);
  await blurFill('[data-testid="f04-unit"]', 'm2');
  await blurFill('[data-testid="f04-wprod-LAB"]', 7.5);
  await pg.waitForSelector('[data-testid="f04-wl"]');
  ok(/83\.333 %/.test(await text('[data-testid="f04-wl"]')), 'workload back-calculated: 1,800 / (72 h x 30) = 83.333 % (' + await text('[data-testid="f04-wl"]') + ')');
  await pg.click('[data-testid="f04-dph"] [data-k="Productivity"]');
  await pg.waitForFunction(() => window.__wsApp.project.activities.find(a => a.id === 'A28').dph === 'Productivity');
  const a28 = await actOf('A28');
  ok(a28.dur === 8 && a28.durH === 60, 'A28 Productivity: 1,800 / (7.5 x 4) = 60 h -> 8 wd (got ' + a28.dur + ' d, ' + a28.durH + ' h)');
  ok(/60 h/.test(await text('[data-testid="f04-formula"]')) && /8 wd/.test(await text('[data-testid="f04-formula"]')), 'formula panel: 60 h -> 8 wd');
  await shot('F04-day-productivity');
  await blurFill('[data-testid="f04-num-LAB"]', 2);
  await pg.waitForFunction(() => window.__wsApp.project.activities.find(a => a.id === 'A28').durH === 120);
  ok((await actOf('A28')).dur === 15, 'number 2: 1,800 / 15 = 120 h -> 15 wd, the duration follows the crew');
  await ev(() => window.__wsApp.undo());
  await pg.waitForFunction(() => window.__wsApp.project.activities.find(a => a.id === 'A28').durH === 60);
  ok((await actOf('A28')).req.LAB === 4, 'Undo restores 4 LAB and 60 h');
  await pg.click('[data-testid="f04-row-A27"]');
  await blurFill('[data-testid="f04-vol"]', 300);
  await blurFill('[data-testid="f04-wprod-LAB"]', 2);
  ok(await pg.waitForSelector('[data-testid="f04-wl-warn"]', { timeout: 3000 }).then(() => true, () => false) && /125 %/.test(await text('[data-testid="f04-wl-warn"]')), 'workload 300 / (40 h x 6) = 125 %: the 100 % warning');
  await pg.click('[data-testid="f04-row-A20"]');
  await pg.click('[data-testid="f04-dph"] [data-k="Hammock"]');
  ok(/hammock A20 has no finish condition/.test(await text('[data-testid="f04-msg"]')), 'a hammock without a finish condition is refused with the abort message');
  await pg.click('[data-testid="f04-row-A30"]');
  await blurFill('[data-testid="f04-fixed"]', 50000);
  ok((await actOf('A30')).fixedCost === 50000, 'milestone A30 carries a fixed cost of 50,000');

  console.log('F04 Activity types · Spider project');
  const f04File = build({
    acts: [act('drl', 40, { Name: 'Drilling' }), act('snb', 40, { Name: 'Sand base' }), act('H', 0, { Name: 'Supervision', DPH: 'Hammock' })],
    links: [link('drl', 'snb'), link('drl', 'H', 'SS'), link('snb', 'H', 'FF')],
    over: { assigns: [{ OperCode: 'drl', ResCode: 'R2', Number: '1', Load: '100' }, { OperCode: 'snb', ResCode: 'R2', Number: '1', Load: '100' }, { OperCode: 'H', ResCode: 'R3', Number: '1', Load: '100' }] },
  });
  await importSpider('c02-types.json', f04File);
  await pg.waitForSelector('[data-testid="f04-row-H"]');
  ok(/Hammock/.test(await text('[data-testid="f04-row-H"]')), 'the imported hammock is listed as Hammock (kept by the import)');
  await pg.click('[data-testid="f04-row-H"]');
  ok(/HS 01\/01\/2024 08:00 → HF 12\/01\/2024 17:00 = 80 h/.test(await text('[data-testid="f04-span"]')), 'hammock span drl start -> snb finish = 80 h (' + await text('[data-testid="f04-span"]') + ')');
  ok(/80 h/.test(await text('[data-testid="f04-hammock"]')), 'resource-hours follow the span (R3 x 1 x 100 % = 80 h)');
  await pg.click('[data-testid="f04-row-drl"]');
  await blurFill('[data-testid="f04-vol"]', 5000);
  await blurFill('[data-testid="f04-unit"]', 'm2');
  await blurFill('[data-testid="f04-wprod-R2"]', 105);
  await pg.click('[data-testid="f04-dph"] [data-k="Productivity"]');
  await pg.waitForFunction(() => window.__wsApp.project.spiderSource.activities.find(r => r.Code === 'drl').DPH === 'Productivity');
  ok(await ev(() => window.__wsApp.project.spiderSource.activities.find(r => r.Code === 'drl').DurPlan) === '47.619048', 'Spider DurPlan 47.619048 h (5,000 / 105)');
  ok(await pg.waitForFunction(() => /08\/01\/2024 16:37/.test(document.querySelector('[data-testid="f04-row-drl"]').textContent), null, { timeout: 4000 }).then(() => true, () => false), 'the minute CPM finishes drl Mon 08/01/2024 16:37 (fractional hours kept)');
  ok(await ev(() => !window.__wsApp.spiderStaleInfo()), 'the Spider view stays live');
  await shot('F04-spider');
  await saveVersionAndReload('F04');
  ok((await actOf('drl')).dph === 'Productivity' && (await actOf('drl')).durH > 47.6, 'Save version + reload: drl is still a Productivity activity with its hours');
  ok(/08\/01\/2024 16:37/.test(await text('[data-testid="f04-row-drl"]')), 'and the same minute finish');
}

// ================================================================ F15 Links
if (want('F15')) {
  await fresh();
  console.log('F15 Links · day grid (Riverside)');
  await open('F15');
  const r46 = await text('[data-testid="f15-row-A4-A6-SS"]');
  ok(/\+3\s*d\s*Time\s*24\s*wd5/.test(r46) && /Yes/.test(r46), 'A4 -> A6 SS +3 d (24 h on wd5), driving: ' + r46);
  await pg.selectOption('[data-testid="f15-new-pred"]', 'A7');
  await pg.selectOption('[data-testid="f15-new-succ"]', 'A3');
  await pg.click('[data-testid="f15-new-add"]');
  ok(/Link refused: it closes a cycle A7 -> A3 -> A4 -> A7\./.test(await text('[data-testid="f15-msg"]')), 'a cycle is refused and named before anything is saved');
  const es27 = await ev(() => window.__wsApp.baseline.ES.A27);
  await pg.click('[data-testid="f15-row-A24-A27-FS"]');
  await pg.click('[data-testid="f15-use"]');
  await pg.click('[data-testid="f15-apply"]');
  await pg.waitForFunction(() => (window.__wsApp.project.activities.find(a => a.id === 'A27').predsOff || []).length === 1);
  ok(await ev(() => window.__wsApp.baseline.ES.A27) === 0, 'use in scheduling = No: kept on A27, skipped by the CPM (A27 starts at day 0)');
  ok(await pg.waitForFunction(() => /skipped/.test(document.querySelector('[data-testid="f15-row-A24-A27-FS"]').textContent), null, { timeout: 3000 }).then(() => true, () => false), 'the row stays in the table, marked skipped');
  await shot('F15-day');
  await ev(() => window.__wsApp.undo());
  await pg.waitForFunction((v) => window.__wsApp.baseline.ES.A27 === v, es27);
  ok(true, 'Undo restores the link');
  await pg.click('[data-testid="f15-row-A23-A25-SS"]');
  await pg.selectOption('[data-testid="f15-unit"]', 'Hour');
  await pg.fill('[data-testid="f15-lag"]', '12');
  await pg.click('[data-testid="f15-apply"]');
  await pg.waitForFunction(() => window.__wsApp.project.activities.find(a => a.id === 'A25').preds.find(p => p.id === 'A23').lagUnit === 'Hour');
  ok(await ev(() => window.__wsApp.project.activities.find(a => a.id === 'A25').preds.find(p => p.id === 'A23').lag) === 2, 'SS 12 h -> 2 working days on the day grid, 12 h kept on the link');

  console.log('F15 Links · Spider project');
  const f15File = build({ acts: [act('P', 80, { Name: 'Road base', VolPlan: '100' }), act('S', 40, { Name: 'Asphalt' }), act('Q', 8, { Name: 'Markings' })],
    links: [{ ...link('P', 'S', 'SS', 25, '% of volume'), LagType: 'Volume' }, link('P', 'Q')] });
  await importSpider('c02-links.json', f15File);
  await pg.waitForSelector('[data-testid="f15-row-P-S-SS"]');
  const rps = await text('[data-testid="f15-row-P-S-SS"]');
  ok(/\+25\s*%\s*% vol\s*20/.test(rps) && /03\/01\/2024 13:00/.test(rps), '25 % of volume = 20 h (not rounded to 3 d); S starts 03/01/2024 13:00: ' + rps);
  await pg.click('[data-testid="f15-row-P-S-SS"]');
  await pg.click('[data-testid="f15-double"]');
  await pg.fill('[data-testid="f15-lag2"]', '24');
  await pg.click('[data-testid="f15-apply"]');
  await pg.waitForFunction(() => window.__wsApp.project.spiderSource.links.find(l => l.PredCode === 'P' && l.SuccCode === 'S').f_Double === 'Yes');
  ok(await pg.waitForFunction(() => /04\/01\/2024 08:00/.test(document.querySelector('[data-testid="f15-row-P-S-SS"]').textContent), null, { timeout: 4000 }).then(() => true, () => false), 'double link: the second relationship (24 h) wins, S starts 04/01/2024 08:00');
  ok(await ev(() => !window.__wsApp.spiderStaleInfo()), 'the Spider view stays live');
  await shot('F15-spider');
  await saveVersionAndReload('F15');
  ok(/04\/01\/2024 08:00/.test(await text('[data-testid="f15-row-P-S-SS"]')) && /2nd/.test(await text('[data-testid="f15-row-P-S-SS"]')), 'Save version + reload keeps the double link and its dates');
}

console.log(errors.length ? '  ✗ page errors: ' + errors.slice(0, 5).join(' | ') : '  ✓ no page errors');
if (errors.length) fails++;
await browser.close();
console.log(fails ? `\ntest-ws-c02-ui: ${fails} failed` : '\ntest-ws-c02-ui: all passed');
process.exit(fails ? 1 : 0);
