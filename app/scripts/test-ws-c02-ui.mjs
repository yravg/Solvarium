// UI smoke of the c02 windows (F03 F04 F15 F21 F61 F69) in the dev harness (ws-harness.html?f=<ID>: the real App + the window with the real api).
// Riverside demo for the day grid, a SYNTHETIC Spider JSON (scripts/spider-synth.mjs, 2024-01-01 is a Monday) imported through the Projects tab
// for the Spider minute CPM. Every window: edit -> Apply -> the numbers change -> undo restores -> Save version + reload keeps it.
//
// Usage: npm run dev (or npx vite --port <p>), then UI_URL=http://localhost:<p> node scripts/test-ws-c02-ui.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { build, act, link, sd } from './spider-synth.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOTS = process.env.C02_SHOTS || null; // a folder for screenshots (optional)
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const ONLY = (process.env.C02_ONLY || '').split(',').filter(Boolean);
const want = (id) => !ONLY.length || ONLY.includes(id);
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

// S -> SW switch -> Y 16 h (Yes) / N 40 h (No) -> J 8 h (join)
const swFile = (state) => build({
  acts: [act('S', 0), act('SW', 0, { DPH: 'Switch', f_SwitchState: state, Name: 'Method switch' }), act('Y', 16, { Name: 'Option yes' }), act('N', 40, { Name: 'Option no' }), act('J', 8, { Name: 'Join' })],
  links: [link('S', 'SW'), { ...link('SW', 'Y'), f_LinkCondition: 'Yes' }, { ...link('SW', 'N'), f_LinkCondition: 'No' }, link('Y', 'J'), link('N', 'J')],
});
const browser = await chromium.launch();
const errors = [];
let ctx = null, pg = null;
// every feature starts in a fresh browser context (empty storage: the Riverside demo opens, no project session to restore)
const fresh = async () => {
  if (ctx) await ctx.close();
  ctx = await browser.newContext({ viewport: { width: 1500, height: 960 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
};
const text = async (sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();
const ev = (fn, arg) => pg.evaluate(fn, arg);
const shot = async (name) => { if (SHOTS) await pg.screenshot({ path: SHOTS + '/' + name + '.png' }); };
const open = async (fid, hash = '') => {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid + hash);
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
const saveVersionAndReload = async (fid, newUpdate = false) => {
  const saved = await ev(async createUpdate => {
    const a = window.__wsApp;
    const { project, cutoff } = a.projActive();
    const savedVersion = createUpdate ? await a.projNewUpdate(cutoff.id) : await a.projSaveVersion(cutoff.id);
    return savedVersion ? { p: project.code, v: savedVersion.label } : null;
  }, newUpdate);
  if (!saved) throw new Error('Could not save the edited schedule');
  await open(fid, '#' + new URLSearchParams(saved));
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
  ok(/20\/11\/2024/.test(await text('[data-testid="f03-finish"]')), 'result: day-grid finish 20/11/2024, the last working day (' + await text('[data-testid="f03-finish"]') + ')');
  await pg.click('[data-testid="f03-page"] [data-k="exc"]');
  await pg.fill('[data-testid="f03-exc-from"]', '2024-08-26');
  await pg.fill('[data-testid="f03-exc-name"]', 'Bank holiday');
  await pg.click('[data-testid="f03-exc-add"]');
  await pg.waitForSelector('[data-testid="f03-effect"]');
  const eff = await text('[data-testid="f03-effect"]');
  ok(/20\/11\/2024 → 21\/11\/2024/.test(eff), 'the effect preview shows the finish (last working day, UX-04) moving 20/11 → 21/11 before anything is applied: ' + eff.slice(0, 120));
  ok(await ev(() => window.__wsApp.project.calendars.wd5.isWork[42]) === 1, 'nothing changed yet (draft)');
  await shot('F03-day-pending');
  await pg.click('[data-testid="f03-apply"]');
  await pg.waitForFunction((m) => window.__wsApp.baseline.makespan === m + 1, ms0);
  ok(await ev(() => window.__wsApp.project.calendars.wd5.isWork[42]) === 0, 'Apply: Mon 26 Aug is non-working in the day grid');
  ok(/21\/11\/2024/.test(await text('[data-testid="f03-finish"]')), 'the finish follows: 21/11/2024');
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
  // the third overlap rule: only the ticked resource calendars join the intersection
  await pg.click('[data-testid="f03-overlap-rule"] [data-k="code"]');
  ok(await pg.isVisible('[data-testid="f03-overlap-codes"]') && /C24/.test(await text('[data-testid="f03-overlap-codes"]')), 'overlap rule "by calendar code" lists the resource calendars to apply');
  await pg.click('[data-testid="f03-overlap-codes"] label:has-text("C24") input'); await pg.click('[data-testid="f03-apply"]');
  await pg.waitForFunction(() => { const m = window.__wsApp.project.spiderSource.schedmate; return m && m.overlap === 'code' && !m.overlapCodes.includes('C24'); }, null, { timeout: 5000 });
  ok(true, 'unticking C24 saves the rule and its codes on the source');
  await pg.click('[data-testid="f03-overlap-rule"] [data-k="default"]'); await pg.click('[data-testid="f03-apply"]');
  await shot('F03-spider');
  await saveVersionAndReload('F03', true);
  ok(await ev(() => window.__wsApp._custom.proj.label) === 'Update 2', 'Save version: Update 2 is open after the reload');
  const restoredFinish = await text('[data-testid="f03-finish"]');
  ok(/09\/01\/2024 12:00/.test(restoredFinish), 'the calendars survive Save version + reload (finish ' + restoredFinish + ')');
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
  // ACT-005: the satellite flag is stored in the Spider source; H has links from two activities, so it names no main and says so
  await pg.click('[data-testid="f04-satellite"]');
  await pg.waitForFunction(() => window.__wsApp.project.spiderSource.activities.find(r => r.Code === 'H').f_IsSatellite === 'Yes');
  ok(await pg.isVisible('[data-testid="f04-sat-nomain"]'), 'satellite with links from two activities: the panel says it has no single main');
  await pg.click('[data-testid="f04-satellite"]');
  await pg.waitForFunction(() => window.__wsApp.project.spiderSource.activities.find(r => r.Code === 'H').f_IsSatellite === 'No');
  ok(!(await pg.isVisible('[data-testid="f04-sat-nomain"]')), 'unticked: the note goes and the source says No');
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
  // Columns chooser and CSV (the board's "Columns | Table | CSV")
  await pg.click('[data-testid="f15-cols-open"]'); await pg.click('[data-testid="f15-col-cal"]'); await pg.click('[data-testid="f15-col-strict"]');
  ok(!(await pg.$('[data-testid="f15-table"] [data-testid="f15-row-A4-A6-SS"]').then(r => r && r.evaluate(e => /\bwd5\b/.test(e.textContent)))), 'Columns: the lag calendar column is hidden');
  const [dl] = await Promise.all([pg.waitForEvent('download', { timeout: 8000 }).catch(() => null), pg.click('[data-testid="f15-csv"]')]);
  ok(/Exported \d+ link/.test(await text('[data-testid="f15-msg"]')), 'CSV: the export is confirmed in the message line' + (dl ? ' (' + dl.suggestedFilename() + ')' : ''));
  await pg.click('[data-testid="f15-cols-open"]'); await pg.click('[data-testid="f15-col-cal"]'); await pg.click('[data-testid="f15-col-strict"]');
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
  ok(await pg.waitForFunction(() => /01\/01\/2024 08:00/.test(document.querySelector('[data-testid="f15-row-P-S-SS"]').textContent), null, { timeout: 4000 }).then(() => true, () => false), 'double link is ONE constraint (20 h - 24 h, probe CPM27_double_lag): S starts at the data date 01/01/2024 08:00');
  ok(await ev(() => !window.__wsApp.spiderStaleInfo()), 'the Spider view stays live');
  await shot('F15-spider');
  await saveVersionAndReload('F15');
  ok(/01\/01\/2024 08:00/.test(await text('[data-testid="f15-row-P-S-SS"]')) && /2nd/.test(await text('[data-testid="f15-row-P-S-SS"]')), 'Save version + reload keeps the double link and its dates');
}

// ================================================================ F21 Structures
if (want('F21')) {
  await fresh();
  console.log('F21 Structures · Riverside');
  await open('F21');
  const root = await text('[data-testid="f21-row-~root"]');
  ok(/30\s*15\/07\/2024\s*21\/11\/2024\s*93\s*0%\s*0d\s*222,870\s*–\s*6,016/.test(root), 'project roll-up: 30 activities, 93 wd, 222,870, 6,016 res-h: ' + root);
  ok(/Groundworks & foundations/.test(await text('[data-testid="f21-row-2"]')) && /103,720/.test(await text('[data-testid="f21-row-2"]')) && /2,472/.test(await text('[data-testid="f21-row-2"]')), 'phase 2 roll-up: 103,720 and 2,472 resource-hours');
  await pg.click('[data-testid="f21-row-2"]');
  await pg.fill('[data-testid="f21-name"]', 'Groundworks'); await pg.press('[data-testid="f21-name"]', 'Enter');
  await pg.waitForFunction(() => window.__wsApp.project.activities.find(a => a.id === 'A4').wbs === 'Groundworks');
  ok(/^2\s*Groundworks\b/.test(await text('[data-testid="f21-row-2"]').then(t => t.replace(/^\W+/, ''))) || /Groundworks/.test(await text('[data-testid="f21-row-2"]')), 'rename: code 2 kept, the activities\' paths follow (the Gantt groups by them)');
  await pg.fill('[data-testid="f21-priority"]', '80'); await pg.press('[data-testid="f21-priority"]', 'Enter');
  await pg.click('[data-testid="f21-costs-add"]');
  await pg.fill('[data-testid="f21-costs-0-name"]', 'Temp. works'); await pg.fill('[data-testid="f21-costs-0-plan"]', '18000'); await pg.fill('[data-testid="f21-costs-0-total"]', '18000');
  await pg.click('[data-testid="f21-costs-save"]');
  ok(await pg.waitForFunction(() => /121,720/.test(document.querySelector('[data-testid="f21-rollup"]').textContent), null, { timeout: 3000 }).then(() => true, () => false), 'phase-level cost 18,000 rolls up once: 103,720 + 18,000 = 121,720');
  ok(await ev(() => window.__wsApp.project.ext.F21.attrs.struct_main['2'].priority) === 80, 'priority 80 stored on phase 2');
  await shot('F21-props');
  await pg.focus('[data-testid="f21-keys"]');
  await pg.keyboard.press('Control+Alt+Insert');
  await pg.waitForFunction(() => (window.__wsApp.project.ext.F21.empty || []).includes('Groundworks / New phase'));
  ok(await pg.isVisible('[data-testid="f21-row-2.1"]'), 'Ctrl+Alt+Ins: new phase 2.1 one level below');
  await pg.focus('[data-testid="f21-keys"]');
  await pg.keyboard.press('Alt+1');
  await pg.waitForTimeout(200);
  ok(!(await pg.isVisible('[data-testid="f21-row-2.1"]')) && await ev(() => document.querySelector('[data-testid="f21-level"]').value) === '1', 'Alt+1 expands to level 1 (2.1 hidden) and the Level dropdown shows it');
  await pg.selectOption('[data-testid="f21-level"]', '');
  await pg.click('[data-testid="f21-show-acts"]');
  await pg.click('[data-testid="f21-row-a:A4"]');
  await pg.selectOption('[data-testid="f21-move-struct_main"]', 'Groundworks / New phase');
  await pg.waitForFunction(() => window.__wsApp.project.activities.find(a => a.id === 'A4').wbs === 'Groundworks / New phase');
  ok(true, 'A4 moved into phase 2.1 from the membership panel');
  ok(await ev(() => window.__wsApp.baseline.makespan) === 129, 'structure edits never move dates (makespan 129)');
  await ev(() => window.__wsApp.undo());
  await pg.waitForFunction(() => window.__wsApp.project.activities.find(a => a.id === 'A4').wbs === 'Groundworks');
  ok(true, 'Undo puts A4 back');
  await pg.click('[data-testid="f21-add-obs"]');
  await pg.waitForFunction(() => /OBS 1/.test(document.querySelector('[data-testid="f21-selector"]').selectedOptions[0].textContent));
  ok(/OBS 1 \(Code: struct_obs1\)/.test(await ev(() => document.querySelector('[data-testid="f21-selector"]').selectedOptions[0].textContent)), 'selector shows "OBS 1 (Code: struct_obs1)"');
  await pg.click('[data-testid="f21-add-node"]');
  await pg.click('[data-testid="f21-row-a:A7"]');
  await pg.selectOption('[data-testid="f21-assign-struct_obs1"]', 'OBS1');
  await pg.waitForFunction(() => (window.__wsApp.project.activities.find(a => a.id === 'A7').struct || {}).struct_obs1 === 'OBS1');
  ok(/A7\s*Piling — zone A\s*Groundworks\s*New node/.test(await text('[data-testid="f21-cross-table"]')), 'WBS-OBS cross view: A7 · Groundworks · New node');
  await pg.click('[data-testid="f21-add-fields"]');
  await pg.click('[data-testid="f21-b-create"]');
  await pg.waitForFunction(() => /Discipline > Phase/.test(document.querySelector('[data-testid="f21-selector"]').selectedOptions[0].textContent));
  ok(/piling/.test(await text('[data-testid="f21-tree"]')) && /Other/.test(await text('[data-testid="f21-tree"]')), 'structure by fields: discipline nodes plus Other');
  await shot('F21-fields');
  await pg.selectOption('[data-testid="f21-selector"]', 'struct_main');
  await pg.click('[data-testid="f21-show-acts"]');
  await pg.click('[data-testid="f21-row-2"]');
  await pg.click('[data-testid="f21-phase-menu"]');
  await pg.click('[data-testid="f21-menu"] [data-k="copy"]');
  ok(await pg.waitForFunction(() => /Copied as a new project/.test((document.querySelector('[data-testid="f21-msg"]') || {}).textContent || ''), null, { timeout: 5000 }).then(() => true, () => false), 'Copy phase as new project: stored in My projects');
  ok(await ev(async () => (await window.__wsApp.projApi.projects()).some(p => p.name === 'Groundworks')), 'the new project "Groundworks" is in the store');

  console.log('F21 Structures · Spider project, saved version');
  const f21File = build({ acts: [act('A', 8, { Name: 'Survey' }), act('B', 8, { Name: 'Setting out' })], links: [link('A', 'B')], over: { wbs: [{ Code: 'W' }], wbsCont: [{ StructCode: 'W', Code: 'P1', Name: 'Phase one', Level: '1' }], wbsObjects: [{ StructCode: 'W', ObjCode: 'A', ParentCode: 'P1' }, { StructCode: 'W', ObjCode: 'B', ParentCode: 'P1' }] } });
  await importSpider('c02-structures.json', f21File);
  await pg.waitForSelector('[data-testid="f21-row-1"]');
  await pg.click('[data-testid="f21-row-1"]');
  await pg.fill('[data-testid="f21-name"]', 'Site works'); await pg.press('[data-testid="f21-name"]', 'Enter');
  await pg.waitForFunction(() => window.__wsApp.project.spiderSource.wbsCont.some(r => r.Name === 'Site works'));
  ok(true, 'rename written to the Spider WBS (wbsCont)');
  await pg.click('[data-testid="f21-add-obs"]');
  await pg.waitForFunction(() => (window.__wsApp.project.ext.F21.structures || []).some(s => s.type === 'OBS'));
  await saveVersionAndReload('F21');
  ok(await ev(() => window.__wsApp.project.activities.find(a => a.id === 'A').wbs) === 'Site works' && await ev(() => (window.__wsApp.project.ext.F21.structures || []).some(s => s.code === 'struct_obs1')), 'Save version + reload keeps the renamed phase and the OBS');
}

// ================================================================ F61 Switch & Trigger
if (want('F61')) {
  await fresh();
  console.log('F61 Switch & Trigger · Riverside');
  await open('F61');
  await ev(async () => {
    const { preloadAnalysisWasm } = await import('/src/engine/analysisWasmBridge.ts');
    if (!await preloadAnalysisWasm()) throw new Error('Switches need the Rust analysis engine');
  });
  ok(/no switch or trigger yet/.test(await text('[data-testid="f61"]')), 'empty state explains switches and triggers');
  const ms0 = await ev(() => window.__wsApp.baseline.makespan);
  await pg.click('[data-testid="f61-example"]');
  await pg.waitForFunction(() => window.__wsApp.project.activities.some(a => a.id === 'SW1'));
  ok(/31 scheduled · 1 cancelled/.test(await text('[data-testid="f61-counts"]')), 'the piling switch: 32 activities, A7X (No branch) cancelled');
  ok(/Cancelled/.test(await text('[data-testid="f61-row-A7X"]')) && await ev(() => window.__wsApp.baseline.makespan) === ms0, 'A7X listed Cancelled; state Yes keeps the demo finish');
  await ev(() => { document.querySelector('[data-ws-harness]').style.display = 'none'; window.__wsApp.setState({ tab: 'gantt' }); });
  await pg.waitForSelector('[data-testid="gantt-scroll"]');
  ok(await pg.isVisible('[data-testid="gt-cancelled-A7X"]') && !(await pg.$('[data-testid="gt-cancelled-A7"]')), 'Gantt: the cancelled A7X keeps a dashed bar, A7 is drawn as usual (SP-20-07)');
  ok(/31 scheduled · 1 cancelled/.test(await pg.getAttribute('[data-testid="gantt-toolbar"]', 'aria-label')), 'Gantt caption (the toolbar name since the quick-strip toolbar): 31 scheduled · 1 cancelled');
  await ev(() => { document.querySelector('[data-ws-harness]').style.display = ''; });
  const pvo = await text('[data-testid="f61-pv-other"]');
  ok(/state no/i.test(pvo) && /cancelled: A7\b/.test(pvo), 'flip preview: state No would cancel A7 (' + pvo + ')');
  await shot('F61-day');
  await pg.click('[data-testid="f61-flip"]');
  await pg.waitForFunction(() => window.__wsApp.project.activities.find(a => a.id === 'A7').cancelled === true);
  const ms1 = await ev(() => window.__wsApp.baseline.makespan);
  ok(ms1 > ms0 && /Cancelled/.test(await text('[data-testid="f61-row-A7"]')), 'Flip to No: A7 cancelled, screw piling (12 wd) moves the finish (' + ms0 + ' -> ' + ms1 + ')');
  await ev(() => window.__wsApp.undo());
  await pg.waitForFunction(() => !window.__wsApp.project.activities.find(a => a.id === 'A7').cancelled);
  ok(await ev(() => window.__wsApp.baseline.makespan) === ms0, 'Undo: back to Yes, the original finish');
  await pg.fill('[data-testid="f61-formula"]', 'Dur[A7] + Dur[A8] > 20');
  ok(/now false → state No/.test(await text('[data-testid="f61-eval"]')), 'live evaluation: 9 + 8 > 20 is false');
  await pg.click('[data-testid="f61-formula-apply"]');
  await pg.waitForFunction(() => window.__wsApp.project.activities.find(a => a.id === 'SW1').sw.mode === 'formula');
  ok(await ev(() => window.__wsApp.project.activities.find(a => a.id === 'SW1').sw.state) === 'No' && await ev(() => window.__wsApp.project.activities.find(a => a.id === 'A7').cancelled), 'formula mode sets the state (No) and cancels A7');
  await pg.selectOption('[data-testid="f61-cond-A7"]', 'Always');
  ok(await pg.waitForFunction(() => /0 cancelled/.test(document.querySelector('[data-testid="f61-counts"]').textContent), null, { timeout: 4000 }).then(() => true, () => false), 'the A7 link set to Always: A7 runs whatever the state, nothing cancelled');
  await pg.selectOption('[data-testid="f61-conv-act"]', 'A11');
  await pg.click('[data-testid="f61-make-trigger"]');
  await pg.waitForSelector('[data-testid="f61-trigger"]');
  await pg.fill('[data-testid="f61-prob"]', '30'); await pg.press('[data-testid="f61-prob"]', 'Enter');
  await pg.waitForFunction(() => window.__wsApp.project.activities.find(a => a.id === 'A11').trig.prob === 30);
  await pg.click('[data-testid="f61-mc-run"]');
  const mcr = await text('[data-testid="f61-mc-result"]');
  const fired = +((/A11 fired in (\d+) of 1000/.exec(mcr) || [])[1] || -1);
  ok(fired > 250 && fired < 350 && /Picked: iteration \d+ of 1000 · A11 not fired · 70 %/.test(mcr), 'Monte Carlo over the trigger: fired ' + fired + ' of 1000; most likely schedule picked (A11 not fired, 70 %)');
  await pg.click('[data-testid="f61-ml-on"]');
  await pg.waitForFunction(() => ((window.__wsApp.project.ext || {}).F61 || {}).mostLikely && window.__wsApp.project.ext.F61.mostLikely.on);
  ok(true, 'Select most likely schedule stored with the project');
  await shot('F61-trigger');

  console.log('F61 Switch & Trigger · Spider project');
  await importSpider('c02-switch.json', swFile('Yes'));
  await pg.waitForSelector('[data-testid="f61-switch"]');
  ok(/Cancelled/.test(await text('[data-testid="f61-row-N"]')) && /03\/01\/2024 17:00/.test(await text('[data-testid="f61-row-J"]')), 'imported switch (Yes): N cancelled, J Wed 03/01/2024 17:00 on the minute CPM');
  await pg.click('[data-testid="f61-state"] [data-k="No"]');
  await pg.waitForFunction(() => window.__wsApp.project.spiderSource.activities.find(r => r.Code === 'SW').f_SwitchState === 'No');
  ok(await pg.waitForFunction(() => /08\/01\/2024 17:00/.test(document.querySelector('[data-testid="f61-row-J"]').textContent), null, { timeout: 4000 }).then(() => true, () => false), 'state No: J follows N, Mon 08/01/2024 17:00');
  ok(await ev(() => !window.__wsApp.spiderStaleInfo()), 'the Spider view stays live');
  await saveVersionAndReload('F61');
  ok(/Cancelled/.test(await text('[data-testid="f61-row-Y"]')) && /08\/01\/2024 17:00/.test(await text('[data-testid="f61-row-J"]')), 'Save version + reload keeps state No (Y cancelled, J Mon 8 Jan)');
}

// ================================================================ F69 Interruptions
if (want('F69')) {
  await fresh();
  console.log('F69 Interruptions · Riverside');
  await open('F69');
  ok(await pg.isVisible('[data-testid="f69-daynote"]'), 'day-grid project: the window says the levelling interrupts only with the Spider calculation');
  await pg.selectOption('[data-testid="f69-pick"]', 'A12');
  await pg.click('[data-testid="f69-st-add"]'); await pg.click('[data-testid="f69-st-add"]');
  await pg.fill('[data-testid="f69-st-pct-0"]', '50'); await pg.fill('[data-testid="f69-st-lag-0"]', '2'); await pg.fill('[data-testid="f69-st-pct-1"]', '50');
  ok(/100 % · duration = 6 wd work \+ 2 wd lags = 8 wd/.test(await text('[data-testid="f69-st-total"]')), 'stage total: 6 wd work + 2 wd lag = 8 wd');
  await pg.click('[data-testid="f69-st-apply"]');
  await pg.waitForFunction(() => window.__wsApp.project.activities.find(a => a.id === 'A12').dur === 8);
  ok(await pg.waitForFunction(() => document.querySelector('[data-testid="f69-bar-A12"]') && document.querySelector('[data-testid="f69-bar-A12"]').getAttribute('data-pieces') === '2', null, { timeout: 4000 }).then(() => true, () => false), 'A12 is 8 wd on the day grid and its bar has two pieces');
  await ev(() => { document.querySelector('[data-ws-harness]').style.display = 'none'; window.__wsApp.setState({ tab: 'gantt' }); });
  await pg.waitForSelector('[data-testid="gantt-scroll"]');
  ok(await pg.$$eval('[data-gap="A12"]', e => e.length) === 1, 'Gantt: the pause between the two stages of A12 is cut out of its bar (SP-06-25)');
  await ev(() => { document.querySelector('[data-ws-harness]').style.display = ''; });
  ok(await pg.isVisible('[data-testid="f69-int-1"]'), 'the working-interval list shows both stages');
  await shot('F69-day');
  await ev(() => window.__wsApp.undo());
  await pg.waitForFunction(() => window.__wsApp.project.activities.find(a => a.id === 'A12').dur === 6);
  ok(true, 'Undo: A12 back to 6 wd');

  console.log('F69 Interruptions · Spider project');
  // X 16 h on the crane, interruptible; Y 8 h on the crane, Tuesday only (NET and NLT); Z 40 h without resources sets the finish (Fri)
  const f69File = build({
    acts: [act('X', 16, { Name: 'Steel erection', Split: 'Yes' }), act('Y', 8, { Name: 'Crane inspection', StartDir: sd(2024, 1, 2, 8), FinDir: sd(2024, 1, 2, 17) }), act('Z', 40, { Name: 'Fit-out' })],
    over: { resources: [{ Code: 'R1', Name: 'Crane', Number: '1', Calen: 'CAL' }], assigns: [{ OperCode: 'X', ResCode: 'R1', Number: '1', Load: '100' }, { OperCode: 'Y', ResCode: 'R1', Number: '1', Load: '100' }] },
  });
  await importSpider('c02-interruptions.json', f69File);
  await pg.waitForSelector('[data-testid="f69-mode"]');
  await pg.click('[data-testid="f69-mode"] [data-k="allow"]');
  await pg.waitForFunction(() => ((window.__wsApp.project.spiderSource.schedmate || {}).interruptions || {}).mode === 'allow');
  await ev(() => window.__wsApp.spiderLevelRun({ field: 'alapStart' }));
  await pg.waitForFunction(() => !!window.__wsApp.spiderRunOf(window.__wsApp.leveled));
  await pg.selectOption('[data-testid="f69-pick"]', 'X');
  ok(await pg.waitForFunction(() => (document.querySelector('[data-testid="f69-bar-X"]') || { getAttribute: () => '' }).getAttribute('data-pieces') === '2', null, { timeout: 5000 }).then(() => true, () => false), 'Spider RSC (late start first: Y before X): X is interrupted, its bar has two pieces');
  const gap = await text('[data-testid="f69-gap-0"]');
  ok(/interrupted 01\/01\/2024 17:00 → 03\/01\/2024 08:00 by Y/.test(gap), 'the gap: Mon 17:00 -> Wed 08:00, by Y (' + gap + ')');
  await shot('F69-spider');
  await pg.click('[data-testid="f69-mode"] [data-k="off"]');
  await pg.waitForFunction(() => ((window.__wsApp.project.spiderSource.schedmate || {}).interruptions || {}).mode === 'off');
  await ev(() => window.__wsApp.spiderLevelRun({ field: 'alapStart' }));
  ok(await pg.waitForFunction(() => (document.querySelector('[data-testid="f69-bar-X"]') || { getAttribute: () => '' }).getAttribute('data-pieces') === '1', null, { timeout: 5000 }).then(() => true, () => false), 'interruptions disabled: X is placed in one piece');
  await pg.click('[data-testid="f69-mode"] [data-k="allow"]');
  await pg.waitForFunction(() => ((window.__wsApp.project.spiderSource.schedmate || {}).interruptions || {}).mode === 'allow');
  await saveVersionAndReload('F69');
  ok(await ev(() => ((window.__wsApp.project.spiderSource.schedmate || {}).interruptions || {}).mode) === 'allow' && await ev(() => window.__wsApp.project.activities.find(a => a.id === 'X').intr.split) === true, 'Save version + reload keeps the option and the Split flag');
}

console.log(errors.length ? '  ✗ page errors: ' + errors.slice(0, 5).join(' | ') : '  ✓ no page errors');
if (errors.length) fails++;
await browser.close();
console.log(fails ? `\ntest-ws-c02-ui: ${fails} failed` : '\ntest-ws-c02-ui: all passed');
process.exit(fails ? 1 : 0);
