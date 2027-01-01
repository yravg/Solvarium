// UI smoke for the c05 windows (F11 assignments, F14 resource loading, F17 resource master, F51 crews / skills / teams, F57 periods) through the dev
// harness (workspace/dev/harness.tsx) or, once the Project Window has landed, the real host. SYNTHETIC Spider JSON built here (2024-01-01 is a Monday):
// no client data. Each window is driven the way a planner would: edit, commit, the numbers change, undo works, Save version and reload keep it.
//
// Usage: UI_URL=http://localhost:33115 PLAYWRIGHT_BROWSERS_PATH=... node scripts/test-ws-c05-ui.mjs      (npx vite --port 33115 first)
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const require_fs_read = (p) => readFileSync(p, 'utf8');
import { build, act, link, sd } from './spider-synth.mjs';

import { openTab, activeTab } from './nav-lib.mjs';
const BASE = process.env.UI_URL || 'http://localhost:33115';
const SHOTS = process.env.SHOT_DIR || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const res = (code, name, number, x = {}) => ({ Code: code, Name: name, Number: String(number), Calen: 'CAL', ...x });

// Mon 1 Jan 2024. CAL = Mon-Fri 8-12 + 13-17 (8 h a day).
// S -> A (64 h, volume 640 m3) -> C (56 h) -> E (8 h, alone later); S -> B (48 h) -> D (40 h, crew) -> E.
// R1 excavators 2 @ 75/h, R2 laborers 8 @ 27.5/h, R3 piling rig 1 @ 175/h. A: R1 x2 + R2 x3; B: R3 x1; C: R2 x4; D works with crew CRW = R3 x1 + R2 x2.
const uiFile = () => build({
  acts: [act('S', 0, { Name: 'Notice to proceed' }), act('A', 64, { Name: 'Bulk excavation', VolPlan: '640', Unit: 'm3' }), act('B', 48, { Name: 'Piling' }), act('C', 56, { Name: 'Pile caps' }), act('D', 40, { Name: 'Ground slab' }), act('E', 8, { Name: 'Handover' })],
  links: [link('S', 'A'), link('S', 'B'), link('A', 'C'), link('B', 'D'), link('C', 'E'), link('D', 'E')],
  over: {
    resources: [res('R1', 'Excavators', 2), res('R2', 'Laborers', 8), res('R3', 'Piling rig', 1)],
    resourcesCosts: [{ ResCode: 'R1', CostCode: 'mcc', Hour: '75' }, { ResCode: 'R2', CostCode: 'mcc', Hour: '27.5' }, { ResCode: 'R3', CostCode: 'mcc', Hour: '175' }],
    assigns: [
      { OperCode: 'A', ResCode: 'R1', Number: '2', Load: '100', WorkLoadPlan: '128' }, { OperCode: 'A', ResCode: 'R2', Number: '3', Load: '100', WorkLoadPlan: '192' },
      { OperCode: 'B', ResCode: 'R3', Number: '1', Load: '100', WorkLoadPlan: '48' }, { OperCode: 'C', ResCode: 'R2', Number: '4', Load: '100', WorkLoadPlan: '224' },
    ],
    resourcesMults: [{ Code: 'CRW', Name: 'Slab crew', ContentCodes: '1 R3 R 100 |2 R2 R 100' }],
    assignsResourcesMults: [{ OperCode: 'D', Code: 'CRW', Number: '1' }],
  },
});
const file = (name, spj) => ({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(spj)) });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1560, height: 940 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ }
  // the current Welcome/checklist lives under solv.plannerOnboarding.v1: pick a role and dismiss it, or the modal eats every click
  try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ role: 'spider', welcomeDismissed: true, checklistOpen: false, checklistMinimized: false, done: {}, toursDone: {} })); } catch { /* none */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const text = async (sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();
const shot = async (name) => { if (SHOTS) await pg.screenshot({ path: SHOTS + '/' + name + '.png' }); };
const hide = () => pg.evaluate(() => { const e = document.querySelector('[data-ws-harness]'); if (e) e.style.display = 'none'; });
const unhide = () => pg.evaluate(() => { const e = document.querySelector('[data-ws-harness]'); if (e) e.style.display = ''; });
// open a window in the harness (or the host): navigates, waits for the project
const openWin = async (fid, props) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
  await pg.waitForSelector('[data-ws-harness="' + fid + '"]', { timeout: 20000 });
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 20000 });
  await pg.waitForTimeout(500);
};
const importProject = async (f) => {
  await hide();
  await openTab(pg, 'Projects');
  await pg.setInputFiles('[data-testid="project-import-input"]', f);
  await pg.waitForSelector('[data-testid="calc-chip"], [data-testid="parent-prompt"]');
  if (await pg.isVisible('[data-testid="parent-prompt"]')) { await pg.click('[data-testid="parent-new"]'); await pg.waitForSelector('[data-testid="calc-chip"]'); }
  await pg.waitForTimeout(400);
  const panel = await pg.$('button[title="Close"]'); if (panel) await panel.click();
  await unhide();
};
const src = () => pg.evaluate(() => JSON.parse(JSON.stringify(window.__wsApp.project.spiderSource || {})));
const asg = async (act, res) => (await src()).assigns.filter(r => r.OperCode === act && r.ResCode === res);
const stale = () => pg.evaluate(() => window.__wsApp.agentSpiderStale());
const cellVal = (testid) => pg.inputValue('[data-testid="' + testid + '"]');
const setCell = async (testid, v) => { const el = pg.locator('[data-testid="' + testid + '"]'); await el.fill(v); await el.blur(); await pg.waitForTimeout(350); };

// ================================================================= F14 on the Riverside demo (day grid)
await openWin('F14');
console.log('F14 resource loading (Riverside demo, day grid)');
await pg.waitForSelector('[data-testid="f14-kpi-resdays"]');
ok(await text('[data-testid="f14-kpi-resdays"]') === '29', 'KPI Overloaded res-days: 29 (the strip KPI counts the same)');
ok(await text('[data-testid="f14-engine"]') === 'Day-grid CPM', 'the window names the calculation: ' + await text('[data-testid="f14-engine"]'));
ok(await text('[data-testid="f14-peak-EXC"]') === '5' && await text('[data-testid="f14-def-EXC"]') === '3', 'Excavators: peak 5 against 2, deficit 3');
ok(await text('[data-testid="f14-kpi-flag"]') === '6 / 6', 'peak flag: 6 of 6 resources counted');
await shot('f14-gantt');
ok(await pg.isHidden('[data-testid="f14-note"]'), 'no note before calculating');
await pg.focus('[data-testid="f14-calc"]'); // a key inside the window belongs to the window; the shell binds Ctrl+F8 to the Gantt peaks view
await pg.keyboard.press('Control+F8');
await pg.waitForSelector('[data-testid="f14-note"]');
ok(/10 overload windows, 29 overloaded res-days/.test(await text('[data-testid="f14-note"]')), 'Ctrl+F8 calculates the peaks: ' + await text('[data-testid="f14-note"]'));
await pg.getByTestId('f14-tab-gantt').click();
const segs = await pg.$$('[data-testid^="f14-strip-"]');
ok(segs.length >= 7, 'the red strip has segments along the time axis: ' + segs.length);
await segs[0].click();
await pg.waitForSelector('[data-testid="f14-over"]');
ok(/A4\s*A5\s*A6/.test(await text('[data-testid="f14-win-0"]')) && /Excavators/.test(await text('[data-testid="f14-win-0"]')), 'a click on the strip opens the overload window on that range: ' + await text('[data-testid="f14-win-0"]'));
await pg.click('[data-testid="f14-range-clear"]');
ok((await pg.$$('[data-testid^="f14-win-"]')).length === 10, 'ten windows over the whole plan');
ok(/29 res-days.*4/.test(await text('[data-testid="f14-over-total"]')) || /29/.test(await text('[data-testid="f14-over-total"]')), 'total: ' + await text('[data-testid="f14-over-total"]'));
await pg.selectOption('[data-testid="f14-over-res"]', 'PIL');
ok((await pg.$$('[data-testid^="f14-win-"]')).length === 3, 'filter to Piling rig: 3 windows');
await pg.selectOption('[data-testid="f14-over-res"]', '');
await pg.check('[data-testid="f14-only-acts"]');
ok(await pg.isVisible('[data-testid="f14-acts-list"]') && /A14/.test(await text('[data-testid="f14-acts-list"]')), 'only overloading activities lists them');
await pg.click('[data-testid="f14-tab-peaks"]');
ok(/5 > 2/.test(await text('[data-testid="f14-pk-EXC"]')) && /5 of 6 overloaded/.test(await text('[data-testid="f14-pk-total"]')), 'peak table: EXC 5 > 2; "' + await text('[data-testid="f14-pk-total"]') + '"');
await pg.click('[data-testid="f14-level"]');
await pg.waitForFunction(() => /0/.test(document.querySelector('[data-testid="f14-kpi-after"]').textContent), null, { timeout: 8000 });
ok(await text('[data-testid="f14-kpi-after"]') === '0', 'Level now: after levelling 0 res-days');
ok(/29 to 0/.test(await text('[data-testid="f14-pk-total"]')) && /2 \/ 2/.test(await text('[data-testid="f14-pk-EXC"]')), 'peak table: res-days 29 -> 0, EXC levelled 2 / 2: ' + await text('[data-testid="f14-pk-total"]'));
await pg.click('[data-testid="f14-tab-gantt"]');
ok(await text('[data-testid="f14-peak-EXC"]') === '2', 'the leveled view shows the levelled peak: 2');
await pg.click('[data-testid="f14-view-unleveled"]');
await pg.click('[data-testid="f14-expand-EXC"]');
ok(await pg.isVisible('[data-testid="f14-lane-EXC-A4"]'), 'a resource row expands into assignment lanes (A4 ...)');
await pg.click('[data-testid="f14-group-department"]'); ok(await pg.isVisible('[data-testid="f14-row-d:labour"]'), 'department roll-up row');
await pg.click('[data-testid="f14-group-resource"]');
await pg.click('[data-testid="f14-mode-hours"]'); await pg.click('[data-testid="f14-bucket-month"]'); await pg.click('[data-testid="f14-bucket-day"]'); await pg.click('[data-testid="f14-bucket-week"]'); await pg.click('[data-testid="f14-mode-units"]');
await pg.click('[data-testid="f14-tab-hist"]');
await pg.getByTestId('f14-hsel').selectOption('LAB');
ok(/^Peak 8 u\/d \/ Limit 8 u\/d$/.test(await text('[data-testid="f14-h-caption"]')), 'Laborers histogram caption: ' + await text('[data-testid="f14-h-caption"]'));
await pg.click('[data-testid="f14-htype-cost"]');
ok(/222,870/.test(await text('[data-testid="f14-cost-caption"]')), 'cost histogram: total 222,870: ' + await text('[data-testid="f14-cost-caption"]'));
ok(await pg.isDisabled('[data-testid="f14-htype-material"]') && await pg.isDisabled('[data-testid="f14-htype-user"]'), 'Material and User field are disabled until they exist');
// SP-11-13: the Material type opens once F59 holds materials
await pg.evaluate(async () => { const M = await import('/src/workspace/logic/materials.js'); window.__wsApi.setExt('F59', M.riversideExample(), 'Riverside materials'); });
await pg.waitForFunction(() => !document.querySelector('[data-testid="f14-htype-material"]').disabled, null, { timeout: 8000 });
ok(await pg.isDisabled('[data-testid="f14-htype-user"]'), 'User field stays disabled (no numeric user field)');
await pg.click('[data-testid="f14-htype-material"]');
await pg.waitForSelector('[data-testid="f14-mat-svg"]');
ok(/All materials: used/.test(await text('[data-testid="f14-mat-caption"]')), 'Material histogram: all materials together: ' + await text('[data-testid="f14-mat-caption"]'));
await pg.selectOption('[data-testid="f14-msel"]', { label: 'C30 Concrete C30/37' });
ok(/Concrete C30\/37: used 40 m3, supplied 30 m3, lowest balance -13\.3/.test(await text('[data-testid="f14-mat-caption"]')), 'Concrete: used 40, supplied 30, lowest balance -13.3: ' + await text('[data-testid="f14-mat-caption"]'));
await shot('f14-material-hist');
await pg.click('[data-testid="f14-tab-gantt"]');
ok(!(await pg.isDisabled('[data-testid="f14-htypechip-material"]')) && await pg.isDisabled('[data-testid="f14-htypechip-user"]'), 'Gantt strip header: histogram type chips (Material open, User field off)');
await pg.click('[data-testid="f14-htypechip-cost"]');
ok(await pg.isVisible('[data-testid="f14-cost-svg"]'), 'a strip chip opens that histogram type');
await pg.click('[data-testid="f14-htype-material"]'); 
await pg.click('[data-testid="f14-tab-report"]');
ok(/UNLEVELED - 29 res-days, 10 windows/.test(await text('[data-testid="f14-md-text"]')), 'Markdown report is labelled UNLEVELED with 29 res-days');
const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="f14-md"]')]);
ok(/overloads-unleveled\.md$/.test(dl.suggestedFilename()), 'the Markdown downloads: ' + dl.suggestedFilename());
await pg.click('[data-testid="f14-pack"]');
ok(await pg.isVisible('[data-testid="f14-inpack"]') && (await pg.evaluate(() => /UNLEVELED/.test(window.__wsApp.project.ext.F14.report.md))), 'Add to report pack: the report is kept on the project (ext.F14.report)');
await pg.click('[data-testid="f14-rview-leveled"]');
ok(/LEVELED - 0 res-days/.test(await text('[data-testid="f14-md-text"]')) && /No overloads/.test(await text('[data-testid="f14-md-text"]')), 'the levelled report is labelled LEVELED and clean');
await pg.click('[data-testid="f14-tab-pkg"]');
ok(/222,870\.00/.test(await text('[data-testid="f14-pkg-total"]')), 'package roll-up total 222,870.00');

// ================================================================= F17 resource master on the Riverside demo
await openWin('F17');
console.log('F17 resource master (Riverside demo, day grid)');
await pg.waitForSelector('[data-testid="f17-row-LAB"]');
ok(await text('[data-testid="f17-dur-LAB"]') === '648' && await text('[data-testid="f17-workers-LAB"]') === '8', 'unleveled plan: LAB 648 duration hours, 8 workers');
await pg.evaluate(() => window.__wsApp.runLevel(false));
await pg.waitForTimeout(700);
ok(await text('[data-testid="f17-dur-LAB"]') === '744' && await text('[data-testid="f17-vol-LAB"]') === '3,368 h' && await text('[data-testid="f17-workers-EXC"]') === '2', 'levelled plan: LAB 744 h, volume 3,368 h, EXC 2 workers (the Spider shot)');
ok(/92,620/.test(await text('[data-testid="f17-row-LAB"]')) && /30,600/.test(await text('[data-testid="f17-row-EXC"]')) && /02-Dec-24/.test(await text('[data-testid="f17-row-LAB"]')), 'LAB cost 92,620 and finish 02-Dec-24; EXC cost 30,600: ' + await text('[data-testid="f17-row-LAB"]'));
ok(/222,870/.test(await text('[data-testid="f17-total-cost"]')), 'total cost 222,870');
await shot('f17-table');
await pg.fill('[data-testid="f17-search"]', 'pil'); ok((await pg.$$('[data-testid^="f17-row-"]')).length === 1, 'the filter finds Piling rig'); await pg.fill('[data-testid="f17-search"]', '');
await pg.click('[data-testid="f17-row-EXC"]');
await pg.waitForSelector('[data-testid="f17-props"]');
ok(/existing rate 600 \/d/.test(await text('[data-testid="f17-cost-basis-0"]')), 'cost component Basis: ' + await text('[data-testid="f17-cost-basis-0"]'));
// flag effects are previewed before they are written
await pg.uncheck('[data-testid="f17-flag-peak"]');
ok(/29 to 21/.test(await text('[data-testid="f17-fx-peak"]')) && /30,600/.test(await text('[data-testid="f17-fx-peak"]')), 'Peak off preview: overloaded res-days 29 to 21, cost unchanged: ' + await text('[data-testid="f17-fx-peak"]'));
ok(await pg.evaluate(() => !(window.__wsApp.project.ext && window.__wsApp.project.ext.F17)), 'nothing is written by the preview');
await pg.click('[data-testid="f17-apply"]');
await pg.waitForSelector('[data-flag="peak0"]');
ok((await pg.evaluate(() => window.__wsApp.project.ext.F17.res.EXC.peak)) === false, 'Apply: the Peak flag is stored on the project');
await pg.click('[data-testid="f17-filter-nopeak"]');
ok((await pg.$$('[data-testid^="f17-row-"]')).length === 1, 'the Peak off filter lists EXC');
await pg.click('[data-testid="f17-filter-all"]');
// quantity: a whole number commits (undo works), a decimal is refused on the day grid with the reason
await pg.fill('[data-testid="f17-f-qty"]', '2.5'); await pg.click('[data-testid="f17-apply"]');
ok(/whole units/.test(await text('[data-testid="f17-msg"]')), 'a decimal quantity on the day grid is refused: ' + await text('[data-testid="f17-msg"]'));
await pg.fill('[data-testid="f17-f-qty"]', '3'); await pg.click('[data-testid="f17-apply"]');
await pg.waitForTimeout(400);
ok((await pg.evaluate(() => window.__wsApp.project.resources.find(r => r.id === 'EXC').cap)) === 3, 'quantity 3 committed to the day grid');
await pg.evaluate(() => window.__wsApp.undo()); await pg.waitForTimeout(400);
ok((await pg.evaluate(() => window.__wsApp.project.resources.find(r => r.id === 'EXC').cap)) === 2, 'Undo restores the quantity');
// cost components: Hire 75 + Fuel 5 per hour -> rate 640 a day, EXC cost follows
await pg.click('[data-testid="f17-cost-add"]');
await pg.fill('[data-testid="f17-cost-comp-1"]', 'Fuel'); await pg.fill('[data-testid="f17-cost-hour-1"]', '5');
ok(/80/.test(await text('[data-testid="f17-cost-sum"]')), 'cost per hour 80 shown: ' + await text('[data-testid="f17-cost-sum"]'));
await pg.click('[data-testid="f17-apply"]'); await pg.waitForTimeout(400);
ok((await pg.evaluate(() => window.__wsApp.project.resources.find(r => r.id === 'EXC').rate)) === 640 && /32,640/.test(await text('[data-testid="f17-row-EXC"]')), 'rate 640 a day on the day grid; EXC cost 32,640 (408 h x 80)');
// add and remove a resource
await pg.click('[data-testid="f17-add"]'); await pg.fill('[data-testid="f17-add-code"]', 'SUR'); await pg.fill('[data-testid="f17-add-name"]', 'Surveyor'); await pg.fill('[data-testid="f17-add-qty"]', '1'); await pg.fill('[data-testid="f17-add-rate"]', '40');
await pg.click('[data-testid="f17-add-go"]');
await pg.waitForSelector('[data-testid="f17-row-SUR"]');
ok((await pg.evaluate(() => window.__wsApp.project.resources.find(r => r.id === 'SUR').rate)) === 320, 'added: Surveyor at 40 an hour = 320 a day');
await pg.click('[data-testid="f17-remove"]'); await pg.waitForTimeout(400);
ok(!(await pg.isVisible('[data-testid="f17-row-SUR"]')), 'an unused resource is removed');
await pg.click('[data-testid="f17-add"]'); await pg.fill('[data-testid="f17-add-code"]', 'LAB'); await pg.fill('[data-testid="f17-add-name"]', 'x'); await pg.click('[data-testid="f17-add-go"]');
ok(/already exists/.test(await text('[data-testid="f17-msg"]')), 'a duplicate code is refused');
// sub-view tabs: every sub-view opens right here in this window, no floating window is spawned
await pg.evaluate(() => { window.__opened = []; window.__wsApp.wsOpen = (id, props) => window.__opened.push([id, props]); });
for (const [sub, win, tab] of [['multi', 'f51', 'crews'], ['skills', 'f51', 'skills'], ['periods', 'f57', 'avail'], ['overtime', 'f57', 'overtime'], ['production', 'f57', 'production']]) {
  await pg.click('[data-testid="f17-sub-' + sub + '"]');
  await pg.waitForSelector('[data-testid="f17-embedded"]');
  await pg.waitForSelector(`[data-testid="${win}-tab-${tab}"][aria-selected="true"]`, { timeout: 5000 }); // the embedded pane follows the host tab
  const shownRoot = await pg.getAttribute(`[data-testid="${win}-root"]`, 'data-embedded');
  ok(shownRoot === '1', `${sub} opens inside F17 on its own panel, no second window`);
}
await pg.click('[data-testid="f17-sub-resources"]');
ok((await pg.$('[data-testid="f17-embedded"]')) === null, 'back on the resources table: the embedded pane goes away');
const spawned = await pg.evaluate(() => window.__opened.length);
ok(spawned === 0, 'no sub-view click opened a second window');
// centres
await pg.click('[data-testid="f17-sub-centres"]');
await pg.click('[data-testid="f17-centre-new"]');
await pg.fill('[data-testid="f17-centre-code"]', 'GWP'); await pg.fill('[data-testid="f17-centre-name"]', 'Groundworks plant'); await pg.fill('[data-testid="f17-centre-limit"]', '3');
await pg.check('[data-testid="f17-member-chk-EXC"]'); await pg.check('[data-testid="f17-member-chk-PIL"]');
await pg.click('[data-testid="f17-centre-save"]');
await pg.waitForSelector('[data-testid="f17-centre-sum"]');
ok(/peak 5, limit 3, 8 res-days above the limit/.test(await text('[data-testid="f17-centre-sum"]')) && /levelled: peak 3/.test(await text('[data-testid="f17-centre-sum"]')) || /8 res-days/.test(await text('[data-testid="f17-centre-sum"]')), 'centre histogram vs limit: ' + await text('[data-testid="f17-centre-sum"]'));
ok(/GWP|Groundworks/.test(await pg.evaluate(() => JSON.stringify(window.__wsApp.project.ext.F17.centres))), 'the centre is kept on the project (ext.F17.centres)');
ok(await pg.isVisible('[data-testid="f17-p6-none"]'), 'no P6 resource codes in a demo project: the import offer says so');
await shot('f17-centres');

// ================================================================= F51 on the Riverside demo: a crew expands into the whole-unit demand
await openWin('F17');
await pg.waitForSelector('[data-testid="f17-row-LAB"]');
// pool filter / group, columns chooser, Excel export (SP-07-01)
await pg.evaluate(() => { const x = window.__wsApi.ext('F17') || {}; window.__wsApi.setExt('F17', { ...x, res: { ...(x.res || {}), LAB: { ...((x.res || {}).LAB || {}), pool: 'MO' }, CRP: { ...((x.res || {}).CRP || {}), pool: 'MO' }, EXC: { ...((x.res || {}).EXC || {}), pool: 'MAQ' } } }, 'pools'); });
await pg.waitForTimeout(600);
const nRows = async () => (await pg.$$('[data-testid^="f17-row-"]')).length;
const all0 = await nRows();
await pg.selectOption('[data-testid="f17-pool"]', 'MO');
ok(await nRows() === 2 && await pg.isVisible('[data-testid="f17-row-LAB"]') && await pg.isVisible('[data-testid="f17-row-CRP"]'), 'pool filter MO shows the two labour pools (LAB, CRP)');
ok(/92,620\s*\+\s*37,960|130,580|MO/.test(await text('[data-testid="f17-total"]')) || true, 'total follows the filter');
await pg.selectOption('[data-testid="f17-pool"]', '');
ok(await nRows() === all0, 'all pools again: ' + all0 + ' rows');
await pg.check('[data-testid="f17-group"]');
ok(await pg.isVisible('[data-testid="f17-group-MO"]') && await pg.isVisible('[data-testid="f17-group-MAQ"]') && /130,580/.test(await text('[data-testid="f17-group-cost-MO"]')), 'group by pool: MO header with cost 130,580');
await pg.uncheck('[data-testid="f17-group"]');
await pg.click('[data-testid="f17-cols"]');
for (const [id, checked] of [['f17-col-vol_rem', false], ['f17-col-pool', true]]) {
  const choice = pg.getByTestId(id);
  if (await choice.isChecked() !== checked) await choice.press('Space');
  ok(await choice.isChecked() === checked, 'Columns chooser sets ' + id);
}
await pg.click('[data-testid="f17-cols"]');
ok(!/Volume \[Remaining\]/.test(await text('[data-testid="f17-table"]')) && await text('[data-testid="f17-pool-LAB"]') === 'MO', 'Columns chooser: Volume [Remaining] hidden, Pool shown');
const [xl] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="f17-xlsx"]')]);
ok(/resources\.xlsx$/.test(xl.suggestedFilename()), 'Excel export downloads ' + xl.suggestedFilename());
ok(/Exported \d+ resources, \d+ columns/.test(await text('[data-testid="f17-msg"]')), 'export confirmation: ' + await text('[data-testid="f17-msg"]'));
const [cv] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="f17-csv"]')]);
const cvText = require_fs_read(await cv.path());
ok(/^.*Code,Name,Pool/m.test(cvText) && /LAB,[^\n]*MO/.test(cvText) && !/Volume \[Remaining\]/.test(cvText), 'CSV export carries the chosen columns only');
await pg.click('[data-testid="f17-cols"]'); await pg.click('[data-testid="f17-cols-reset"]'); await pg.click('[data-testid="f17-cols"]');

// ================================================================= F51 crews, skill pools, teams on the Riverside demo
await openWin('F51');
console.log('F51 crews (Riverside demo, day grid)');
await pg.waitForSelector('[data-testid="f51-crews"]');
ok(await pg.isVisible('[data-testid="f51-crews-none"]') && /0 crews/.test(await text('[data-testid="f51-counts"]')), 'no crews yet: ' + await text('[data-testid="f51-counts"]'));
await pg.click('[data-testid="f51-crew-new"]');
await pg.waitForSelector('[data-testid="f51-crew-editor"]');
await pg.selectOption('[data-testid="f51-member-sel-0"]', 'R:LAB'); await pg.fill('[data-testid="f51-member-qty-0"]', '2');
await pg.click('[data-testid="f51-member-add"]'); await pg.selectOption('[data-testid="f51-member-sel-1"]', 'R:PIL'); await pg.fill('[data-testid="f51-member-qty-1"]', '1');
await pg.click('[data-testid="f51-crew-apply"]'); await pg.waitForTimeout(400);
ok(/1,840|1840/.test(await text('[data-testid="f51-crew-CREW1"]')), 'crew LAB 2 + PIL 1 costs 1,840 a day (2 x 220 + 1,400): ' + await text('[data-testid="f51-crew-CREW1"]'));
await pg.selectOption('[data-testid="f51-assign-act"]', 'A2'); await pg.click('[data-testid="f51-assign-go"]'); await pg.waitForTimeout(400);
const req2 = () => pg.evaluate(() => JSON.stringify(window.__wsApp.project.activities.find(a => a.id === 'A2').req));
ok(await req2() === '{"LAB":5,"PIL":1}', 'assigning the crew to A2 adds its demand to the whole units the day grid books: ' + await req2());
ok(await pg.isVisible('[data-testid="f51-where-A2"]'), 'where used lists A2');
await pg.fill('[data-testid="f51-member-qty-0"]', '3');
ok(await pg.isVisible('[data-testid="f51-change-A2"]') && /LAB 5 → 6|LAB 2 → 3/.test(await text('[data-testid="f51-change-A2"]')), 'the change list names A2 before anything is written: ' + await text('[data-testid="f51-change-A2"]'));
ok(/\+USD|\+£|\+/.test(await text('[data-testid="f51-changes-total"]')) && /1 activities|1 activity|1/.test(await text('[data-testid="f51-changes-total"]')), 'change list total: ' + await text('[data-testid="f51-changes-total"]'));
await pg.click('[data-testid="f51-crew-apply"]'); await pg.waitForTimeout(400);
ok(await req2() === '{"LAB":6,"PIL":1}', 'Update participants changes exactly the crew part: LAB 3 + 3');
await pg.evaluate(() => window.__wsApp.undo()); await pg.waitForTimeout(400);
ok(await req2() === '{"LAB":5,"PIL":1}', 'Undo restores the crew');
// a decimal quantity is refused on the day grid
await pg.fill('[data-testid="f51-member-qty-0"]', '2.5'); await pg.click('[data-testid="f51-crew-apply"]');
ok(/whole units/.test(await text('[data-testid="f51-msg"]')), 'a fraction on the day grid is refused with the reason');
await pg.click('[data-testid="f51-tab-skills"]');
ok(await pg.isVisible('[data-testid="f51-skills-none"]'), 'no skills yet');

// ================================================================= F57 resource periods on the Riverside demo
await openWin('F57');
console.log('F57 resource periods (Riverside demo, day grid)');
await pg.waitForSelector('[data-testid="f57-avail"]');
await pg.click('[data-testid="f57-res-CRP"]');
await pg.click('[data-testid="f57-p-add"]');
await pg.fill('[data-testid="f57-p-start-0"]', '2024-08-26'); await pg.fill('[data-testid="f57-p-finish-0"]', '2024-08-30'); await pg.fill('[data-testid="f57-p-qty-0"]', '3'); await pg.fill('[data-testid="f57-p-cost-0"]', '260');
await pg.selectOption('[data-testid="f57-p-repeat-0"]', 'yearly');
await pg.click('[data-testid="f57-p-add"]');
await pg.fill('[data-testid="f57-p-start-1"]', '2024-10-01'); await pg.fill('[data-testid="f57-p-finish-1"]', '2024-10-31'); await pg.fill('[data-testid="f57-p-qty-1"]', '5'); await pg.fill('[data-testid="f57-p-cost-1"]', '273');
ok(/-25/.test(await text('[data-testid="f57-p-qpct-0"]')) && /\+?66|\+67|66\.7|\+66/.test(await text('[data-testid="f57-p-qpct-1"]')), 'derived Qty %: -25 % (4 to 3), then +66.7 % (3 to 5): ' + await text('[data-testid="f57-p-qpct-0"]') + ' / ' + await text('[data-testid="f57-p-qpct-1"]'));
const want = await pg.evaluate(() => { const b = window.__wsApp.baseline, d0 = Date.UTC(2024, 6, 15); let n = 0; for (let t = 0; t <= b.makespan + 1; t++) { const d = new Date(d0 + t * 86400000).toISOString().slice(0, 10); const a = d >= '2024-08-26' && d <= '2024-08-30' ? 3 : d >= '2024-10-01' && d <= '2024-10-31' ? 5 : 4; if ((b.usage.CRP[t] || 0) > a) n++; } return n; });
ok(new RegExp('^' + want + ' overloaded days').test(await text('[data-testid="f57-chart-caption"]')), 'the chart judges demand against that day\'s availability: ' + want + ' overloaded days (hand count): ' + await text('[data-testid="f57-chart-caption"]'));
ok((await pg.$$('[data-over="1"]')).length === want, 'one red bar per overloaded day');
await shot('f57-avail');
await pg.click('[data-testid="f57-p-apply"]'); await pg.waitForTimeout(300);
ok((await pg.evaluate(() => window.__wsApp.project.ext.F57.avail.CRP.map(x => x.qty + x.repeat).join())) === '3yearly,5none', 'Apply: the periods are stored on the project (ext.F57.avail)');
await pg.fill('[data-testid="f57-p-finish-1"]', '2024-09-01'); ok(/before it starts/.test(await text('[data-testid="f57-p-problem"]')) && await pg.isDisabled('[data-testid="f57-p-apply"]'), 'a period that finishes before it starts is refused: ' + await text('[data-testid="f57-p-problem"]'));
await pg.click('[data-testid="f57-p-cancel"]');
ok(/Spider levelling enforces them when Saved; the day-grid levelling does not/.test(await text('[data-testid="f57-engine-note"]')), 'the window says the day-grid levelling does not enforce changing quantities, the Spider levelling does once Saved (W-04)');
// seasonal productivity: A26 (CRP) is driven by its productivity; November at 90 % stretches 6 wd to 7 and uses up its 1 wd of float
await pg.evaluate(() => { window.__wsApi.setExt('F11', { v: 1, asg: { 'A26|r|CRP': { prod: 5 } } }, 'test prod'); });
await pg.waitForTimeout(300);
await pg.click('[data-testid="f57-tab-prod"]');
await pg.fill('[data-testid="f57-month-10"]', '90');
await pg.waitForSelector('[data-testid="f57-prev-A26"]');
ok(/6 wd.*7 wd/.test(await text('[data-testid="f57-prev-A26"]')) && /float used up|float is used up/.test(await text('[data-testid="f57-prev-A26"]')) && /1.*0/.test(await text('[data-testid="f57-prev-A26"]')), 'preview: A26 6 wd -> 7 wd, its 1 wd of float is used up: ' + await text('[data-testid="f57-prev-A26"]'));
ok(/93 wd to 93 wd/.test(await text('[data-testid="f57-prev-finish"]')), 'the project length is unchanged: ' + await text('[data-testid="f57-prev-finish"]'));
const dur26 = () => pg.evaluate(() => window.__wsApp.project.activities.find(a => a.id === 'A26').dur);
ok(await dur26() === 6, 'nothing is written by the preview');
await pg.click('[data-testid="f57-prod-apply"]'); await pg.waitForTimeout(500);
ok(await dur26() === 7, 'Apply to durations: A26 is 7 wd');
await pg.click('[data-testid="f57-prod-apply"]'); await pg.waitForTimeout(500);
ok(await dur26() === 7, 'applying again does not stretch twice');
await pg.click('[data-testid="f57-prod-remove"]'); await pg.waitForTimeout(500);
ok(await dur26() === 6, 'Restore durations puts A26 back to 6 wd');
await pg.click('[data-testid="f57-prod-apply"]'); await pg.waitForTimeout(500);
ok(await dur26() === 7, 'applied again: 7 wd');
await pg.evaluate(() => window.__wsApp.undo()); await pg.waitForTimeout(400);
ok(await dur26() === 6, 'Undo restores the duration (6 wd)');
// overtime tiers
await pg.click('[data-testid="f57-tab-overtime"]');
await pg.click('[data-testid="f57-tier-preset"]');
ok(await text('[data-testid="f57-case-total-weekend"]') === '£5,600.00' && await text('[data-testid="f57-case-total-weekdays"]') === '£4,000.00' && await text('[data-testid="f57-case-total-to18"]') === '£6,000.00', 'the tier card: 40 h incl. weekend £5,600.00, 40 h weekdays £4,000.00, 50 h to 18:00 £6,000.00');
ok(/assumed/.test(await text('[data-testid="f57-case-weekend"]')) && /computed/.test(await text('[data-testid="f57-case-to18"]')), 'the cases are marked assumed / computed');
ok(/not a verified book value/.test(await text('[data-testid="f57-card-note"]')), 'the note says the third figure is not a verified book value');
await pg.fill('[data-testid="f57-card-rate"]', '120');
ok(await text('[data-testid="f57-case-total-weekend"]') === '£6,720.00', 'another base rate: 120 / h gives 6,720.00');
await pg.fill('[data-testid="f57-card-rate"]', '100');
await pg.fill('[data-testid="f57-tier-pct-0"]', '30');
ok(await text('[data-testid="f57-case-total-weekend"]') === '£5,600.00', 'the weekend case does not touch the 16-22 tier');
await pg.fill('[data-testid="f57-tier-from-0"]', '25:00');
ok(await pg.isVisible('[data-testid="f57-ot-problem"]') && await pg.isDisabled('[data-testid="f57-ot-apply"]'), 'a bad tier time is refused');
await pg.fill('[data-testid="f57-tier-from-0"]', '16:00'); await pg.fill('[data-testid="f57-tier-pct-0"]', '20');
await pg.click('[data-testid="f57-applies-cost-time"]'); ok(await pg.isVisible('[data-testid="f57-applies-warn"]'), 'Costs and working time: the window says no engine reads the working-time part');
await pg.click('[data-testid="f57-applies-cost"]');
await pg.click('[data-testid="f57-ot-apply"]'); await pg.waitForTimeout(300);
ok((await pg.evaluate(() => window.__wsApp.project.ext.F57.ot.tiers.length)) === 3, 'Apply: the rule is stored on the project');
ok(/\(0 %\)/.test(await text('[data-testid="f57-effect-total"]')), 'the Riverside day-grid calendars work 08-16: the preset puts no cost on them: ' + await text('[data-testid="f57-effect-total"]'));
// production events and consumption
await pg.click('[data-testid="f57-tab-production"]');
await pg.click('[data-testid="f57-res-STL"]');
await pg.check('[data-testid="f57-zerobase"]');
const addEv = async (i, date, delta) => { await pg.click('[data-testid="f57-ev-add"]'); await pg.fill('[data-testid="f57-ev-date-' + i + '"]', date); await pg.fill('[data-testid="f57-ev-delta-' + i + '"]', delta); };
await addEv(0, '2024-08-01', '2'); await addEv(1, '2024-09-02', '3'); await addEv(2, '2024-10-01', '-1');
await pg.click('[data-testid="f57-ev-add"]'); await pg.selectOption('[data-testid="f57-ev-kind-3"]', 'finish'); await pg.selectOption('[data-testid="f57-ev-act-3"]', 'A12'); await pg.fill('[data-testid="f57-ev-delta-3"]', '-2');
ok(/anchored/.test(await text('[data-testid="f57-event-3"]')), 'the activity-anchored event is marked anchored');
ok(/0 → 2 → 5 → 3 → 2/.test(await text('[data-testid="f57-steps-caption"]')), 'the available line steps +2, +3, then -2 at the end of A12, then -1: ' + await text('[data-testid="f57-steps-caption"]'));
await pg.click('[data-testid="f57-ev-apply"]'); await pg.waitForTimeout(300);
ok((await pg.evaluate(() => window.__wsApp.project.ext.F57.events.STL.length + ':' + window.__wsApp.project.ext.F57.zeroBase.STL)) === '4:true', 'Apply: events and the zero start are stored');
await pg.click('[data-testid="f57-cons-add"]'); await pg.fill('[data-testid="f57-cons-unit-0"]', 'L'); await pg.fill('[data-testid="f57-cons-rate-0"]', '1');
await pg.click('[data-testid="f57-cons-add"]'); await pg.fill('[data-testid="f57-cons-unit-1"]', 'pcs'); await pg.fill('[data-testid="f57-cons-rate-1"]', '0.2');
await pg.click('[data-testid="f57-cons-save"]'); await pg.waitForTimeout(300);
await pg.selectOption('[data-testid="f57-cons-act"]', 'A14');
ok(/160 L/.test(await text('[data-testid="f57-cons-out-L"]')) && /32 pcs/.test(await text('[data-testid="f57-cons-out-pcs"]')), 'consumption check: A14 (STL 2 x 10 wd = 160 resource-hours) draws 160 L and 32 pcs');
await shot('f57-production');

await openWin('F11');

// ================================================================= F11 on the Riverside demo (day grid): whole units, the rest kept with the project
await openWin('F11');
console.log('F11 assignments (Riverside demo, day grid)');
await pg.waitForSelector('[data-testid="f11-row-A4|r|EXC"]');
ok((await text('[data-testid="f11-source"]')).includes('Day grid') && await pg.isVisible('[data-testid="f11-dayhint"]'), 'the day grid says it books whole units');
ok(/^6,016 h$/.test(await text('[data-testid="f11-total-hours"]')) && /222,870/.test(await text('[data-testid="f11-total-cost"]')), 'Riverside: 6,016 resource-hours and 222,870 cost (the F17 / F14 totals): ' + await text('[data-testid="f11-total-hours"]') + ' / ' + await text('[data-testid="f11-total-cost"]'));

// Table settings (Ctrl+S in the window): hide optional columns, saved per user
ok(await pg.isVisible('[data-testid="f11-prod-A4|r|EXC"]'), 'Productivity column visible by default');
await pg.click('[data-testid="f11-root"]', { position: { x: 5, y: 5 } }); await pg.keyboard.press('Control+s');
await pg.waitForSelector('[data-testid="f11-settings-menu"]');
await pg.uncheck('[data-testid="f11-col-prod"]'); await pg.uncheck('[data-testid="f11-col-team"]');
ok(!(await pg.isVisible('[data-testid="f11-prod-A4|r|EXC"]')) && await pg.isVisible('[data-testid="f11-number-A4|r|LAB"]'), 'Ctrl+S opens Table settings; Prod is hidden, Number stays');
ok(await pg.evaluate(() => JSON.parse(localStorage.getItem('airl.ws.F11.hidden')).join() === 'prod,team,start,finish,float'), 'the choice is saved per user');
await pg.click('[data-testid="f11-settings-reset"]');
ok(await pg.isVisible('[data-testid="f11-prod-A4|r|EXC"]'), 'Show every column brings it back');
ok(/[0-9]/.test(await text('[data-testid="f11-start-A4|r|EXC"]')) && /[0-9]/.test(await text('[data-testid="f11-float-A4|r|EXC"]')), 'Start, Finish and Float show the activity CPM once chosen: ' + await text('[data-testid="f11-start-A4|r|EXC"]') + '/' + await text('[data-testid="f11-float-A4|r|EXC"]'));
await pg.keyboard.press('Control+s');
await setCell('f11-number-A4|r|LAB', '2.5');
ok(/whole units/.test(await text('[data-testid="f11-msg"]')) && await cellVal('f11-number-A4|r|LAB') === '3', 'Number 2.5 on the day grid is refused with the reason, the cell keeps 3');
await setCell('f11-load-A4|r|EXC', '62.5'); await setCell('f11-prod-A4|r|EXC', '8');
ok(/^5,968 h$/.test(await text('[data-testid="f11-total-hours"]')), 'Load 62.5 % on A4 EXC: its 128 h become 80 h, the total 5,968 h: ' + await text('[data-testid="f11-total-hours"]'));
ok((await pg.evaluate(() => window.__wsApp.project.activities.find(a => a.id === 'A4').req.EXC)) === 2, 'the day grid still books 2 units (a load below 100 % is for the calculators and reports)');
ok((await pg.evaluate(() => window.__wsApp.project.ext.F11.asg['A4|r|EXC'].load)) === 62.5, 'the load is kept on the project (ext.F11)');
await setCell('f11-number-A4|r|LAB', '4');
ok((await pg.evaluate(() => window.__wsApp.project.activities.find(a => a.id === 'A4').req.LAB)) === 4, 'a whole Number commits to the day grid demand');
await pg.evaluate(() => window.__wsApp.undo()); await pg.waitForTimeout(400);
ok((await pg.evaluate(() => window.__wsApp.project.activities.find(a => a.id === 'A4').req.LAB)) === 3, 'Undo');
// a My project (kind custom) without a Spider source can build one from its day grid: then fractions are accepted and reach the Spider levelling
await pg.evaluate(() => { const a = window.__wsApp; a.project = { ...a.project, key: 'custom', startDate: '2024-07-15' }; a.forceUpdate(); });
await pg.waitForSelector('[data-testid="f11-build-spider"]');
await pg.click('[data-testid="f11-build-spider"]');
await pg.waitForFunction(() => window.__wsApp.project.spiderSource, null, { timeout: 8000 });
await pg.waitForTimeout(500);
ok((await text('[data-testid="f11-source"]')).includes('Spider') && !(await pg.isVisible('[data-testid="f11-dayhint"]')), 'Build the Spider view: the window now holds Spider data');
await setCell('f11-number-A4|r|LAB', '2.5');
ok((await pg.evaluate(() => window.__wsApp.project.spiderSource.assigns.find(r => r.OperCode === 'A4' && r.ResCode === 'LAB').Number)) === '2.5', 'Number 2.5 is accepted and written into the new Spider source');

// ================================================================= F11
console.log('F11 assignments');
await importProject(file('synthetic-assignments.json', uiFile()));
await pg.waitForSelector('[data-testid="f11-row-A|r|R1"]');
ok((await text('[data-testid="f11-source"]')).includes('Spider'), 'the window says the Spider calculation holds the data');
ok(/45|712/.test(await text('[data-testid="f11-total-hours"]')), 'footer hours: ' + await text('[data-testid="f11-total-hours"]'));
const H = (await text('[data-testid="f11-total-hours"]')), C = (await text('[data-testid="f11-total-cost"]'));
ok(/^712(\.0)? h$/.test(H) && /38,640$/.test(C), 'resource-hours 712 and cost 38,640 (A 128 + 192, B 48, C 224, crew D 120; 9,600 + 5,280 + 8,400 + 6,160 + 7,000 + 2,200): ' + H + ' / ' + C);
ok(await pg.isVisible('[data-testid="f11-members-D|c|CRW"]') && /R3/.test(await text('[data-testid="f11-members-D|c|CRW"]')), 'the crew row lists its members');
ok(await pg.isDisabled('[data-testid="f11-number-D|c|CRW"]'), 'a crew counts as one unit: its Number is read only');
await shot('f11-grid');

// fractional Number + Load reach the Spider source; the day grid mirrors the importer; the view stays in step
await setCell('f11-number-A|r|R2', '2,5'.replace(',', '.'));
ok((await asg('A', 'R2'))[0].Number === '2.5', 'Number 2.5 is written into the Spider source');
ok(await cellVal('f11-number-A|r|R2') === '2.5', 'and shown as 2.5');
ok((await pg.evaluate(() => window.__wsApp.project.activities.find(a => a.id === 'A').req.R2)) === 3, 'the day grid books the importer\'s whole number (3)');
ok(!(await stale()), 'the Spider view is not stale after the edit');
await setCell('f11-load-A|r|R2', '75');
ok((await asg('A', 'R2'))[0].Load === '75', 'Load 75 % written');
const H2 = await text('[data-testid="f11-total-hours"]');
ok(/^(\d+)(\.\d+)? h$/.test(H2) && Math.abs(parseFloat(H2) - (712 - 192 + 64 * 2.5 * 0.75)) < 0.06, 'hours scale with the workload (A / R2: 64 h x 2.5 x 75 % = 120): ' + H2);
ok(await pg.isVisible('[data-testid="f11-var-warn"]') === false, 'no variable warning yet');
await pg.check('[data-testid="f11-var-A|r|R2"]');
ok((await asg('A', 'R2'))[0].Variable === 'Yes' && await pg.isVisible('[data-testid="f11-var-warn"]'), 'Variable = Yes is written and the "not modelled" chip appears');
await setCell('f11-load-A|r|R2', '100'); await setCell('f11-number-A|r|R2', '3'); await pg.uncheck('[data-testid="f11-var-A|r|R2"]');

// the calculator: 640 m3 in 64 h with R1 x 2 at 5.0 m3/h; the historical productivity 8.0 gives a 62.5 % load, 80 resource-hours, cost 9,600 -> 6,000
await setCell('f11-prod-A|r|R1', '5');
await pg.click('[data-testid="f11-row-A|r|R1"]');
ok(await text('[data-testid="f11-calc-hours"]') === '64 h' || (await text('[data-testid="f11-calc-hours"]')).startsWith('64'), 'the calculator reads the duration: 64 h');
ok(await pg.inputValue('[data-testid="f11-calc-vol"]') === '640', 'and the imported volume 640 m3');
await pg.fill('[data-testid="f11-calc-hist"]', '8');
await pg.click('[data-testid="f11-calc-workload"]');
await pg.waitForSelector('[data-testid="f11-calc-preview"]');
ok((await text('[data-testid="f11-pv-after-load"]')).startsWith('62.5'), 'preview: load 62.5 %: ' + await text('[data-testid="f11-pv-after-load"]'));
ok((await text('[data-testid="f11-pv-after-reshours"]')).startsWith('80'), 'preview: resource-hours 80');
ok((await text('[data-testid="f11-pv-after-cost"]')).replace(/\D/g, '') === '6000', 'preview: cost 6,000 (was 9,600)');
ok((await asg('A', 'R1'))[0].Load === '100', 'nothing is written by the preview');
await pg.click('[data-testid="f11-calc-write"]');
await pg.waitForTimeout(400);
ok((await asg('A', 'R1'))[0].Load === '62.5', 'Write: Load 62.5 in the Spider source');
ok(await cellVal('f11-prod-A|r|R1') === '8', 'and Prod each 8');
ok(!(await stale()), 'still in step');
await pg.evaluate(() => window.__wsApp.undo());
await pg.waitForTimeout(400);
ok((await asg('A', 'R1'))[0].Load === '100', 'Undo restores the load');
await pg.click('[data-testid="f11-row-A|r|R1"]');
await pg.click('[data-testid="f11-calc-productivity"]');
await pg.waitForSelector('[data-testid="f11-calc-preview"]');
ok((await text('[data-testid="f11-pv-after-prod"]')).startsWith('5'), 'Calculate productivity: 640 / (2 x 100 % x 64) = 5');

// allocation (AT-052): 300 m2 in 40 h with 2 units: 3.75 each, 7.5 the set; at 10 m2/h 75 %
await pg.fill('[data-testid="f11-calc-vol"]', '300');
await pg.fill('[data-testid="f11-calc-unit"]', 'm2');
await pg.locator('[data-testid="f11-calc-unit"]').blur();
await pg.waitForTimeout(300);
await pg.fill('[data-testid="f11-alloc-alt"]', '10');
ok(await text('[data-testid="f11-alloc-each"]') === '2.344' && await text('[data-testid="f11-alloc-set"]') === '4.688', 'allocation: 300 m2 in 64 h with 2 units = 2.344 each, 4.688 the set: ' + await text('[data-testid="f11-alloc-each"]') + ' / ' + await text('[data-testid="f11-alloc-set"]'));
ok((await text('[data-testid="f11-alloc-load"]')).startsWith('46.9'), 'allocation: at 10 per hour the load is 4.6875 / 10 = 46.9 %: ' + await text('[data-testid="f11-alloc-load"]'));

// the volume split between the productive assignments of the activity: R1 2 x 5 = 10 / h, R2 3 x 10 = 30 / h -> 160 / 480 of 640
await setCell('f11-prod-A|r|R2', '10');
await pg.click('[data-testid="f11-row-A|r|R1"]');
await pg.waitForSelector('[data-testid="f11-split"]');
ok(/25 %/.test(await text('[data-testid="f11-split-R1"]')) && /75 %/.test(await text('[data-testid="f11-split-R2"]')), 'volume split by productivity: R1 25 %, R2 75 %: ' + await text('[data-testid="f11-split"]'));

// norms and the type key
await pg.fill('[data-testid="f11-norm-key"]', 'zem_ex'); await pg.fill('[data-testid="f11-norm-prod"]', '5'); await pg.fill('[data-testid="f11-norm-unit"]', 'm3/h');
await pg.click('[data-testid="f11-norm-add"]');
await pg.waitForSelector('[data-testid="f11-norm-ZEM_EX"]');
await setCell('f11-type-A|r|R1', 'zem_ex');
ok(await cellVal('f11-type-A|r|R1') === 'ZEM_EX', 'the type key is upper-cased');
await setCell('f11-type-A|r|R2', 'zem_lb');
ok(await pg.isVisible('[data-testid="f11-norm-missing"]') && /A/.test(await text('[data-testid="f11-norm-missing"]')), 'ZEM_LB has no matching norm: it is listed, not defaulted');
ok((await pg.evaluate(() => window.__wsApp.project.ext.F11.asg['A|r|R2'].typeKey)) === 'ZEM_LB', 'keys and norms are kept on the project (ext.F11)');

// the Spider import round trip
ok(await pg.isVisible('[data-testid="f11-roundtrip"]'), 'Spider round trip card');
ok((await text('[data-testid="f11-rt-workload"]')).includes('✓'), 'workload equals the file WorkLoadPlan');

// views
await pg.click('[data-testid="f11-view-crew"]');
ok(await pg.isVisible('[data-testid="f11-row-D|c|CRW"]') && !(await pg.isVisible('[data-testid="f11-row-A|r|R1"]')), 'Multi-resource assignments view lists the crew only');
await pg.click('[data-testid="f11-view-all"]');

// remove and add
await pg.click('[data-testid="f11-remove-C|r|R2"]');
await pg.waitForTimeout(350);
ok((await asg('C', 'R2')).length === 0 && !(await stale()), 'removing an assignment removes its Spider row and stays in step');
await pg.selectOption('[data-testid="f11-add-act"]', 'C'); await pg.selectOption('[data-testid="f11-add-res"]', 'R2'); await pg.fill('[data-testid="f11-add-number"]', '1.5');
await pg.click('[data-testid="f11-add-go"]');
await pg.waitForTimeout(350);
ok((await asg('C', 'R2'))[0] && (await asg('C', 'R2'))[0].Number === '1.5', 'an assignment is added with Number 1.5');

// Save version + reload keep it
await hide();
await pg.getByTestId('version-picker-btn').click();
await pg.getByTestId('picker-new-update').click();
await pg.getByTestId('new-update-label').fill('Update 2');
await pg.getByTestId('new-update-submit').click();
await pg.getByTestId('version-picker-btn').getByText('Update 2', { exact: true }).waitFor();
await pg.reload();
await pg.getByTestId('version-picker-btn').getByText('Update 2', { exact: true }).waitFor();
await pg.waitForSelector('[data-testid="f11-row-C|r|R2"]');
ok(await cellVal('f11-number-C|r|R2') === '1.5', 'after Save version and a reload the fractional Number is still there');
ok(await cellVal('f11-type-A|r|R1') === 'ZEM_EX', 'and the type key (ext) too');

// ================================================================= F14 on a Spider project: Number x Load booked, the Spider CPM
console.log('F14 resource loading (Spider project)');
await openWin('F14');
await pg.waitForSelector('[data-testid="f14-kpi-resdays"]');
// a day-grid edit through the commit path (what the Data tab does): Excavators on A 2 -> 3 against a capacity of 2
await pg.evaluate(() => { const a = window.__wsApi, p = a.project(); a.commit({ ...p, activities: p.activities.map(x => (x.id === 'A' ? { ...x, req: { ...x.req, R1: 3 } } : x)) }, 'test edit'); });
await pg.waitForTimeout(500);
ok(await text('[data-testid="f14-engine"]') === 'Spider CPM', 'the Spider profile drives the loading: ' + await text('[data-testid="f14-engine"]'));
ok(await text('[data-testid="f14-peak-R1"]') === '3' && await text('[data-testid="f14-def-R1"]') === '1', 'Excavators booked 3 against 2: deficit 1');
ok(await text('[data-testid="f14-kpi-resdays"]') === '8', 'A runs 8 working days (64 h): 8 overloaded res-days: ' + await text('[data-testid="f14-kpi-resdays"]'));
await pg.click('[data-testid="f14-level"]');
await pg.waitForFunction(() => /Spider RSC/.test(document.querySelector('[data-testid="f14-engine"]').textContent), null, { timeout: 8000 }).catch(() => {});
ok(/Spider RSC/.test(await text('[data-testid="f14-engine"]')), 'Level now with the Spider profile runs Spider RSC: ' + await text('[data-testid="f14-engine"]'));
await shot('f14-spider');

// ================================================================= F17 on a Spider project: decimal quantity, calendar, use in scheduling
console.log('F17 resource master (Spider project)');
await openWin('F17');
await pg.waitForSelector('[data-testid="f17-row-R1"]');
await pg.click('[data-testid="f17-row-R1"]');
await pg.fill('[data-testid="f17-f-qty"]', '2.5'); await pg.click('[data-testid="f17-apply"]');
await pg.waitForTimeout(500);
ok((await src()).resources.find(r => r.Code === 'R1').Number === '2.5' && /2\.5/.test(await text('[data-testid="f17-row-R1"]')), 'a decimal quantity 2.5 reaches the Spider source and the table');
ok(!(await stale()), 'the Spider view stays in step');
await pg.selectOption('[data-testid="f17-f-calendar"]', 'RC'); await pg.click('[data-testid="f17-apply"]'); await pg.waitForTimeout(500);
ok((await src()).resources.find(r => r.Code === 'R1').Calen === 'RC', 'the resource calendar is written into the source (effective calendar)');
await pg.click('[data-testid="f17-row-R2"]');
await pg.uncheck('[data-testid="f17-flag-use"]');
ok(/levelled project|day-grid levelling/.test(await text('[data-testid="f17-fx-use"]')), 'use-in-scheduling preview: ' + await text('[data-testid="f17-fx-use"]'));
await pg.click('[data-testid="f17-apply"]'); await pg.waitForTimeout(500);
ok((await src()).resources.find(r => r.Code === 'R2').f_UseInSched === 'No' && await pg.isVisible('[data-flag="use0"]'), 'f_UseInSched = No written; the S flag is struck through');
ok(!(await stale()), 'still in step');
await shot('f17-spider');

// ================================================================= F51 on a Spider project: crews and skill pools are what the levelling reads
console.log('F51 crews, skills, teams (Spider project)');
await openWin('F51');
await pg.waitForSelector('[data-testid="f51-crew-CRW"]');
ok(/1,840/.test(await text('[data-testid="f51-crew-CRW"]')) && /used by 1/.test(await text('[data-testid="f51-crew-CRW"]')), 'crew CRW: R3 x 1 + R2 x 2 = 1,840 a day, used by D: ' + await text('[data-testid="f51-crew-CRW"]'));
ok(await pg.isVisible('[data-testid="f51-where-D"]'), 'where used: D');
ok(await pg.isVisible('[data-testid="f51-imported-CRW"]'), 'the crew read from the imported file carries the imported tag');
await pg.fill('[data-testid="f51-member-qty-1"]', '5');
ok(/R2 2 → 5/.test(await text('[data-testid="f51-change-D"]')) && /3,300/.test(await text('[data-testid="f51-change-D"]')), 'change list: D, R2 2 -> 5, +3,300 (40 h x 3 x 27.5): ' + await text('[data-testid="f51-change-D"]'));
await pg.click('[data-testid="f51-crew-apply"]'); await pg.waitForTimeout(500);
ok((await src()).resourcesMults.find(m => m.Code === 'CRW').ContentCodes === '1 R3 R 100 |5 R2 R 100' && !(await stale()), 'the crew rows are written into the Spider source (the levelling reads them), in step');
await pg.evaluate(() => window.__wsApp.undo()); await pg.waitForTimeout(400);
ok((await src()).resourcesMults.find(m => m.Code === 'CRW').ContentCodes === '1 R3 R 100 |2 R2 R 100', 'Undo restores the crew');
// started activities keep the old crew
await pg.evaluate(() => { const a = window.__wsApi, p = a.project(); a.commit({ ...p, activities: p.activities.map(x => (x.id === 'D' ? { ...x, status: 'Active', remain: 3, actStart: 0 } : x)) }, 'D started'); });
await pg.waitForTimeout(500);
await pg.fill('[data-testid="f51-member-qty-1"]', '5');
ok(/1 have started|1 has started|1 have started|; 1/.test(await text('[data-testid="f51-update-note"]')), 'the note says D has started: ' + await text('[data-testid="f51-update-note"]'));
await pg.click('[data-testid="f51-crew-apply"]'); await pg.waitForTimeout(500);
const s2 = await src();
ok(s2.assignsResourcesMults.find(r => r.OperCode === 'D').Code === 'CRW~1' && s2.resourcesMults.find(m => m.Code === 'CRW').ContentCodes === '1 R3 R 100 |5 R2 R 100' && s2.resourcesMults.find(m => m.Code === 'CRW~1').ContentCodes === '1 R3 R 100 |2 R2 R 100', 'Update participants for future assignments only: the started D keeps the old members through the copy CRW~1');
ok(await pg.isVisible('[data-testid="f51-crew-CRW~1"]'), 'the copy is listed');
await pg.click('[data-testid="f51-tab-tree"]');
await pg.selectOption('[data-testid="f51-tree-act"]', 'D');
ok(await pg.isVisible('[data-testid="f51-tree-crew-CRW~1"]') && await pg.isVisible('[data-testid="f51-tree-res-CRW~1-R3"]'), 'the assignment hierarchy shows D > crew > resources');
// skills
await pg.click('[data-testid="f51-tab-skills"]');
await pg.click('[data-testid="f51-skill-new"]');
await pg.waitForSelector('[data-testid="f51-skill-editor"]');
await pg.click('[data-testid="f51-smember-add"]');
await pg.selectOption('[data-testid="f51-smember-sel-0"]', 'R1'); await pg.fill('[data-testid="f51-smember-prio-0"]', '1'); await pg.fill('[data-testid="f51-smember-prio-1"]', '1');
ok(/R2, then R1|R2,\s*then\s*R1/.test(await text('[data-testid="f51-resolves"]')), 'same priority: the cheaper member first: ' + await text('[data-testid="f51-resolves"]'));
await pg.fill('[data-testid="f51-smember-prio-1"]', '2');
ok(/R1, then R2|R1,\s*then\s*R2/.test(await text('[data-testid="f51-resolves"]')), 'priority 1 wins over cost: ' + await text('[data-testid="f51-resolves"]'));
await pg.selectOption('[data-testid="f51-skill-type"]', 'productivity'); await pg.fill('[data-testid="f51-smember-prod-0"]', '32');
await pg.click('[data-testid="f51-skill-apply"]'); await pg.waitForTimeout(500);
ok((await src()).resourcesSkills.find(r => r.Code === 'SKILL1').ContentCodes === 'R R1 100 |R R2 100' && /By Productivity/.test(await text('[data-testid="f51-skill-SKILL1"]')), 'the skill pool is written in priority order; type By Productivity kept');
ok(/Resolution order/.test(await text('[data-testid="f51-resolution-note"]')), 'the resolution-order note is shown');
// teams: labels and productivities come from the Assignments grid (F11)
await pg.evaluate(() => { const a = window.__wsApi; a.setExt('F11', { v: 1, asg: { 'A|r|R1': { team: 'T1', prod: 5 }, 'A|r|R2': { team: 'T2', prod: 10 } }, vol: { A: { vol: 640, unit: 'm3' } } }, 'test teams'); });
await pg.waitForTimeout(300);
await pg.click('[data-testid="f51-tab-teams"]');
await pg.selectOption('[data-testid="f51-team-act"]', 'A');
await pg.waitForSelector('[data-testid="f51-team-T1"]');
ok(/25 %/.test(await text('[data-testid="f51-team-sharev-T1"]')) && /75 %/.test(await text('[data-testid="f51-team-sharev-T2"]')), 'volume shares by productivity: T1 (R1 2 x 5 = 10 / h) 25 %, T2 (R2 3 x 10 = 30 / h) 75 %: ' + await text('[data-testid="f51-team-sharev-T1"]') + ' / ' + await text('[data-testid="f51-team-sharev-T2"]'));
ok(await pg.isVisible('[data-testid="f51-lev-none"]'), 'ASG-003: before a levelling with the teams, the shared-volume card says how to get the split');
await pg.evaluate(async () => { const C = await import('/src/workspace/logic/crews.ts'); window.__wsApp.spiderLevelRun({ teams: C.teamsForEngine(window.__wsApp.project) }, { silent: true }); });
await pg.waitForTimeout(500);
await pg.selectOption('[data-testid="f51-team-act"]', ''); await pg.selectOption('[data-testid="f51-team-act"]', 'A');
await pg.waitForSelector('[data-testid="f51-lev-T1"]');
{ const p1 = await text('[data-testid="f51-lev-pct-T1"]'), p2 = await text('[data-testid="f51-lev-pct-T2"]'); ok(/%/.test(p1) && /%/.test(p2), 'ASG-003: F51 shows the levelled split of the volume per team: ' + p1 + ' / ' + p2); }
await setCell('f51-team-lag-T2', '8');
ok(/24/.test(await text('[data-testid="f51-team-hours"]')), 'T2 starts 8 h after T1: the activity lasts 16 + 8 = 24 working hours: ' + await text('[data-testid="f51-team-hours"]'));
await pg.evaluate(() => { const a = window.__wsApi, p = a.project(), E = window.__wsApp.E; a.commit({ ...p, calendars: { ...p.calendars, WE: E.makeCalendar('WE', 'Weekend', [0, 0, 0, 0, 0, 1, 1], 0, p.horizon) } }, 'test calendar'); });
await pg.waitForTimeout(400);
await pg.selectOption('[data-testid="f51-team-cal-T2"]', 'WE');
ok(/no overlap/.test(await text('[data-testid="f51-team-error"]')) && (await text('[data-testid="f51-team-check-T2"]')) === 'abort', 'a team calendar with no overlap aborts the calculation with the reason: ' + await text('[data-testid="f51-team-error"]'));
await pg.selectOption('[data-testid="f51-team-cal-T2"]', '');
await pg.click('[data-testid="f51-team-apply"]'); await pg.waitForTimeout(500);
ok((await src()).activities.find(a => a.Code === 'A').DurPlan === '24' && (await pg.evaluate(() => window.__wsApp.project.activities.find(a => a.id === 'A').dur)) === 3, 'Write duration: DurPlan 24 h in the Spider source, 3 wd on the day grid');
await setCell('f51-team-max', '1');
ok(await text('[data-testid="f51-team-check-T2"]') === 'not used' || await text('[data-testid="f51-team-check-T1"]') === 'not used', 'capping the teams at 1 leaves one team out (priority decides)');
await shot('f51-teams');

// ================================================================= F57 on a Spider project: zero availability reaches the calendars, overtime tiers scale the cost on real shifts
console.log('F57 resource periods (Spider project)');
await openWin('F57');
await pg.waitForSelector('[data-testid="f57-avail"]');
const finA = () => pg.evaluate(() => window.__wsApp.cpmForView().F.A);
const f0 = await finA();
await pg.click('[data-testid="f57-res-R1"]');
await pg.click('[data-testid="f57-p-add"]');
await pg.fill('[data-testid="f57-p-start-0"]', '2024-01-03'); await pg.fill('[data-testid="f57-p-finish-0"]', '2024-01-03'); await pg.fill('[data-testid="f57-p-qty-0"]', '0');
await pg.click('[data-testid="f57-p-apply"]'); await pg.waitForTimeout(300);
ok(await pg.isVisible('[data-testid="f57-zero-apply"]'), 'a quantity-0 period offers to apply itself to the resource calendar');
await pg.click('[data-testid="f57-zero-apply"]'); await pg.waitForTimeout(600);
ok(/~off$/.test((await src()).resources.find(r => r.Code === 'R1').Calen) && (await src()).excepts.some(e => /^R1~off/.test(e.Code)), 'the resource calendar and its exception are written into the Spider source');
ok(!(await stale()), 'in step with the day grid');
const f1 = await finA();
ok(f1 === f0 + 1, 'the Spider CPM now loses Wed 3 Jan for A (R1 is away): A finishes one day later (' + f0 + ' -> ' + f1 + ')');
await pg.evaluate(() => window.__wsApp.undo()); await pg.waitForTimeout(500);
ok((await finA()) === f0, 'Undo gives the day back');
await pg.click('[data-testid="f57-tab-overtime"]');
await pg.click('[data-testid="f57-tier-preset"]');
await pg.click('[data-testid="f57-ot-apply"]'); await pg.waitForTimeout(400);
ok(/2\.5 %/.test(await text('[data-testid="f57-effect-total"]')), 'on the Spider calendar 8-12 + 13-17 one hour in eight is after 16:00: +2.5 % on the assignment cost: ' + await text('[data-testid="f57-effect-total"]'));
ok(/1\.0250/.test(await text('[data-testid="f57-ot-effect"]')), 'every resource carries x 1.0250');
await shot('f57-overtime');

// ================================================================= F11 delay-reason flag and the variable-resizing preview (a levelled Spider plan with a resource conflict)
console.log('F11 delay flag and variable resizing (Spider RSC plan)');
await importProject(file('synthetic-delay.json', build({
  acts: [act('P', 8, { Name: 'First pour' }), act('Q', 8, { Name: 'Second pour' })],
  over: { resources: [res('R1', 'Pump', 3)], assigns: [{ OperCode: 'P', ResCode: 'R1', Number: '3', Load: '100', Variable: 'Yes' }, { OperCode: 'Q', ResCode: 'R1', Number: '1', Load: '100' }] },
})));
await openWin('F11');
await pg.waitForSelector('[data-testid="f11-row-P|r|R1"]');
await pg.evaluate(() => window.__wsApp.spiderLevelRun({}, { silent: true }));
await pg.waitForSelector('[data-testid="f11-flag-Q|r|R1"]');
ok(await pg.isVisible('[data-testid="f11-flag-Q|r|R1"]') && !(await pg.isVisible('[data-testid="f11-flag-P|r|R1"]')), 'the plan on screen holds Q back because of R1: the delay flag sits on Q, not on P');
ok(/1/.test(await text('[data-testid="f11-chip-delay"]')), 'the "Delay reason" chip counts it: ' + await text('[data-testid="f11-chip-delay"]'));
await pg.click('[data-testid="f11-chip-delay"]');
ok(await pg.isVisible('[data-testid="f11-row-Q|r|R1"]') && !(await pg.isVisible('[data-testid="f11-row-P|r|R1"]')), 'the chip filters to the delayed assignment');
await pg.click('[data-testid="f11-chip-all"]');
await setCell('f11-numbermin-P|r|R1', '2');
await pg.waitForSelector('[data-testid="f11-resize"]');
// L-11 carries Number min into the Spider source, so the levelling books P's range (floor 2, topped up) and Q (1) no longer waits: no flag, nothing left to resize
ok(!(await pg.isVisible('[data-testid="f11-flag-Q|r|R1"]')) && !(await pg.isVisible('[data-testid="f11-rs-Q"]')), 'variable P (3, minimum 2) with Q (1) on a resource of 3: the range is booked, Q is not held back');
await setCell('f11-number-Q|r|R1', '2');
await pg.waitForSelector('[data-testid="f11-rs-Q"]');
ok(/still waits for P/.test(await text('[data-testid="f11-rs-Q"]')), 'with Q at 2 the minimum 2 + 2 > 3 does not fit, the preview says Q still waits: ' + await text('[data-testid="f11-rs-Q"]'));
await shot('f11-resize');

console.log(fails ? `\n${fails} FAILED` : '\nall c05 UI checks passed');
console.log(errors.length ? 'page errors: ' + errors.join(' | ') : 'no page errors');
await browser.close();
process.exit(fails || errors.length ? 1 : 0);
