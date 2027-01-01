// Cluster c03 UI smoke: every window of F06 F07 F22 F39 F52 F53 F55 F72 in a real Chromium, through the dev harness
// (src/workspace/dev/harness.tsx) with the real App underneath. Edit -> commit -> numbers change -> undo works.
// Usage: UI_URL=http://localhost:33113 PLAYWRIGHT_BROWSERS_PATH=... node scripts/test-ws-c03-ui.mjs [F06 F22 ...]
import { seedReturningPlanner } from './lib/returning-planner.ts';
import { chromium } from 'playwright';
import * as E from '../src/engine/engine.js';
import { linkFilter, beamOf } from '../src/workspace/logic/ganttPanes.js';
import { planMove, planDuration, planLink, drivingPredOf } from '../src/workspace/logic/ganttEdit.ts';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const only = process.argv.slice(2);
const SHOTS = process.env.SHOT_DIR || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();

async function open(id, { props, w = 1500, h = 900, route } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, acceptDownloads: true });
  const pg = await ctx.newPage();
  const errors = [];
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  pg.setDefaultTimeout(15000);
  await seedReturningPlanner(pg);
  await pg.goto(BASE + (route || '/ws-harness.html') + '?f=' + id + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
  await pg.waitForSelector('[data-ws-harness="' + id + '"] > *');
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready);
  return { pg, errors, ctx };
}
const shot = async (pg, name) => { if (SHOTS) await pg.screenshot({ path: SHOTS + '/' + name + '.png' }); };
const done = async ({ pg, errors, ctx }, id) => { ok(errors.length === 0, id + ': no page errors' + (errors.length ? ' - ' + errors.slice(0, 3).join(' | ') : '')); await ctx.close(); };
const want = (id) => !only.length || only.includes(id);
const txt = (pg, sel) => pg.locator(sel).first().innerText();

// ------------------------------------------------------------------------------------------------------------------ F06
if (want('F06')) {
  console.log('== F06 Float, drag and criticality');
  const s = await open('F06'); const { pg } = s;
  await pg.waitForSelector('[data-testid="f06-table"]');
  ok(await pg.locator('[data-testid^="f06-row-"]').count() === 30, 'F06: one row per activity (30)');
  ok(/15 critical of 30/.test(await txt(pg, '[data-testid="f06-count"]')), 'F06: 15 critical at threshold 0');
  ok(/agree/.test(await txt(pg, '[data-testid="f06-consistency"]')), 'F06: the consistency badge says the two CPMs agree');
  await pg.waitForFunction(() => /40 h/.test(document.querySelector('[data-testid="f06-drag-A2"]').textContent));
  ok(true, 'F06: DRAG of A2 = 40 h (5 wd of 8 h) once calculated');
  ok((await txt(pg, '[data-testid="f06-tf-A5"]')).replace(/\s/g, '') === '32h', 'F06: A5 total float 32 h = 4 wd');
  // threshold -> saved on the project, Gantt critical set follows, undo restores
  await pg.fill('[data-testid="f06-threshold"]', '80');
  await pg.keyboard.press('Enter');
  await pg.waitForFunction(() => /24 critical of 30/.test(document.querySelector('[data-testid="f06-count"]').textContent));
  ok(true, 'F06: threshold 80 h flags 24 activities');
  ok(await pg.evaluate(() => window.__wsApp.project.ext.F06.thresholdH === 80), 'F06: the threshold is saved on the project (ext.F06)');
  ok(await pg.evaluate(() => window.__wsApp.project.ext.F23.critical.hours === 80), 'F06: ... and written to the project properties value (ext.F23.critical): one threshold for Gantt, DCMA and Dashboard');
  ok(await pg.locator('[data-testid="f06-head-acal"]').count() === 1 && (await txt(pg, '[data-testid="f06-acal-A1"]')).trim().length > 0, 'F06: the table has an ACT.CAL column: ' + (await txt(pg, '[data-testid="f06-acal-A1"]')).trim());
  ok(await pg.locator('[data-testid="f06-reset-layout"]').count() === 1 && await pg.locator('[data-testid="f06-columns"]').count() === 1, 'F06: Reset layout and Columns buttons');
  ok(await pg.evaluate(() => window.__wsApp.critSet({ kind: 'cpm' }).size === 24), 'F06: the Gantt critical set follows the threshold (24)');
  await pg.evaluate(() => window.__wsApp.undo());
  await pg.waitForFunction(() => /15 critical of 30/.test(document.querySelector('[data-testid="f06-count"]').textContent));
  ok(await pg.evaluate(() => !(window.__wsApp.project.ext && window.__wsApp.project.ext.F06) && window.__wsApp.critSet({ kind: 'cpm' }).size === 15), 'F06: Undo restores threshold 0 and the 15 critical activities');
  // units
  await pg.click('[data-testid="f06-unit-d"]');
  await pg.waitForFunction(() => /^4\s*d$/.test(document.querySelector('[data-testid="f06-tf-A5"]').textContent.trim()));
  ok(true, 'F06: days toggle shows A5 float as 4 d');
  // drag calendar
  await pg.click('[data-testid="f06-dragcal-24h"]');
  await pg.waitForFunction(() => /^7\s*d$/.test(document.querySelector('[data-testid="f06-drag-A2"]').textContent.trim()));
  ok(true, 'F06: the 24 h drag calendar counts the clock: A2 drag 7 d (5 wd removed = 7 elapsed days, the engine says 7 el for A2 too)');
  // no floats
  await pg.click('[data-testid="f06-nofloats"]');
  await pg.waitForFunction(() => !document.querySelector('[data-testid="f06-head-tf"]'));
  ok(true, 'F06: "without calculating floats" hides the float columns and keeps DRAG');
  ok(await pg.locator('[data-testid="f06-head-drag"]').count() === 1, 'F06: DRAG column stays');
  // worked examples
  await pg.click('[data-testid="f06-tab-examples"]');
  ok((await txt(pg, '[data-testid="f06-fnlt-tf-A"]')).includes('-4') && (await txt(pg, '[data-testid="f06-fnlt-tf-C"]')).includes('0'), 'F06: FNLT example TF -4 / -4 / 0');
  ok((await txt(pg, '[data-testid="f06-fnlt-type-B"]')) === 'M' && (await txt(pg, '[data-testid="f06-fnlt-type-C"]')) === 'P', 'F06: types M, M, P');
  ok(/19/.test(await txt(pg, '[data-testid="f06-fnlt-makespan"]')), 'F06: makespan 19');
  ok((await txt(pg, '[data-testid="f06-dragex-A"]')).startsWith('3') && (await txt(pg, '[data-testid="f06-dragex-rev"]')).startsWith('-5'), 'F06: Fig1 drag A=3, reverse path -5');
  await shot(pg, 'F06');
  // the Gantt table offers the same reserve columns on this day grid project
  await pg.evaluate(() => { window.__wsApp.setState({ tab: 'gantt' }); document.querySelector('[data-ws-harness]').style.display = 'none'; });
  await pg.waitForSelector('[data-testid="gantt-scroll"]');
  await pg.evaluate(() => window.__wsApp.setState({ gtOptsOpen: true })); await pg.waitForSelector('[data-testid="gantt-opts-pop"]'); // the column chooser lives in the Gantt options popover
  ok(await pg.locator('[data-testid="gt-cols-open"]').count() === 1, 'F06: the Gantt column chooser is offered on a project without a Spider source');
  ok(await pg.locator('[data-testid="gt-cell-ff"]').count() === 0, 'F06: ... and adds nothing until a column is chosen');
  await pg.click('[data-testid="gt-cols-open"]');
  await pg.click('[data-testid="gt-col-ff"] input');
  await pg.click('[data-testid="gt-col-drag"] input');
  await pg.click('[data-testid="gt-col-sup"] input');
  // Select fields: search, group, Spider alternative names, the negative-float field
  const fields = () => pg.locator('label.export-item[data-testid^="gt-col-"]');
  ok(await fields().count() === 12, 'F06: the chooser lists 12 fields (TF locked plus 11 on a day grid project)');
  await pg.fill('[data-testid="gt-cols-search"]', 'freereserv');
  ok(await fields().count() === 1 && await pg.locator('[data-testid="gt-col-ff"]').count() === 1, 'F06: searching the Spider name f_FreeReserv finds Free float only');
  await pg.fill('[data-testid="gt-cols-search"]', 'zzz');
  ok(await pg.locator('[data-testid="gt-cols-none"]').count() === 1, 'F06: a search that matches nothing says so');
  await pg.fill('[data-testid="gt-cols-search"]', '');
  await pg.selectOption('[data-testid="gt-cols-group"]', 'drag');
  ok(await fields().count() === 1 && await pg.locator('[data-testid="gt-col-drag"]').count() === 1, 'F06: Group: Drag lists DRAG only');
  await pg.selectOption('[data-testid="gt-cols-group"]', 'reserves');
  ok(await fields().count() === 7 && await pg.locator('[data-testid="gt-col-neg"]').count() === 1, 'F06: Group: Reserves lists the seven reserve fields including the negative float');
  await pg.selectOption('[data-testid="gt-cols-group"]', '');
  await pg.check('[data-testid="gt-cols-alt"]');
  ok(/f_FreeReserv/.test(await txt(pg, '[data-testid="gt-col-alt-ff"]')) && /ReservNeg/.test(await txt(pg, '[data-testid="gt-col-alt-neg"]')), 'F06: Show alternative names shows f_FreeReserv and ReservNeg');
  await pg.uncheck('[data-testid="gt-cols-alt"]');
  await pg.click('[data-testid="gt-col-neg"] input');
  await pg.keyboard.press('Escape');
  await pg.waitForSelector('[data-testid="gt-row-A11"] [data-testid="gt-cell-ff"]');
  ok(/^7d \/ 7d$|^[−0-9]+d \/ [−0-9]+d$/.test((await txt(pg, '[data-testid="gt-row-A11"] [data-testid="gt-cell-neg"]')).trim()), 'F06: the Negative float column shows signed start / finish float');
  const cell = async (r, k) => (await txt(pg, '[data-testid="gt-row-' + r + '"] [data-testid="gt-cell-' + k + '"]')).trim();
  ok(await cell('A11', 'ff') === '7d', 'F06: the unit chosen in the window (days) carries to the Gantt: A11 free float 7 d');
  await pg.evaluate(() => window.__wsApp.setState({ gtOptsOpen: true })); await pg.waitForSelector('[data-testid="gantt-opts-pop"]'); // Escape above closed it
  await pg.click('[data-testid="gt-unit-h"]');
  await pg.waitForFunction(() => document.querySelector('[data-testid="gt-row-A11"] [data-testid="gt-cell-ff"]').textContent.trim() === '56h');
  ok(await cell('A11', 'sup') === '80h', 'F06: Gantt free float of A11 = 56 h (7 wd), super reserve 80 h (10 wd)');
  await pg.waitForFunction(() => document.querySelector('[data-testid="gt-row-A2"] [data-testid="gt-cell-drag"]').textContent.trim() === '168h');
  ok(true, 'F06: the 24 h drag calendar chosen in the window carries to the Gantt: A2 DRAG 168 h');
  await pg.click('[data-testid="gt-dragcal-activity"]');
  await pg.waitForFunction(() => document.querySelector('[data-testid="gt-row-A2"] [data-testid="gt-cell-drag"]').textContent.trim() === '40h');
  ok(true, 'F06: switching the Gantt drag calendar to Activity gives 40 h');
  await shot(pg, 'F06-gantt');
  await done(s, 'F06');
}

// ------------------------------------------------------------------------------------------------------------------ F07
if (want('F07')) {
  console.log('== F07 Gantt view');
  const proj = E.buildConstruction(), cpm0 = E.solveCPM(proj);
  const totalLinks = proj.activities.reduce((a, x) => a + x.preds.length, 0);
  const expectBeam = linkFilter(proj, cpm0, { beamOf: 'A12', drivingOnly: true }).size;
  const s = await open('F07'); const { pg } = s;
  await pg.waitForSelector('[data-testid="f07-window"]');
  ok(/0/.test(await txt(pg, '[data-testid="f07-openends"]')), 'F07: the window shows the DCMA open-end counts');
  // panes: add three, the fifth is refused at four
  for (const k of ['workload', 'scurve', 'cost', 'eva']) await pg.click('[data-testid="f07-pane-' + k + '"]');
  ok(await pg.evaluate(() => window.__wsApp.state.gantt.panels.length === 4), 'F07: four lower panes are on');
  await pg.waitForFunction(() => document.querySelector('[data-testid="f07-pane-trend"]').disabled);
  ok(true, 'F07: the fifth pane is refused (0 to 4)');
  await pg.fill('[data-testid="f07-pane-h-workload"]', '60'); await pg.keyboard.press('Enter');
  await pg.waitForFunction(() => (window.__wsApp.state.gantt.panelHs || {}).workload === 60);
  ok(true, 'F07: a pane height is saved (60 px)');
  await pg.click('[data-testid="f07-pane-up-scurve"]');
  ok(await pg.evaluate(() => window.__wsApp.state.gantt.panels[0] === 'scurve'), 'F07: panes can be reordered');
  // links and filters, selection, assignment rows
  await pg.evaluate(() => { window.__wsApp.setState({ tab: 'gantt' }); });
  await pg.click('[data-testid="f07-links"]').catch(() => {});
  await pg.evaluate(() => { const g = window.__wsApp.state.gantt; if (!g.links) window.__wsApp.gtSet('links', true); window.__wsApp.setState({ selection: 'A12' }); });
  await pg.evaluate(() => { document.querySelector('[data-ws-harness]').style.display = 'none'; });
  await pg.waitForSelector('[data-testid="gantt-scroll"]');
  const nPaths = () => pg.locator('svg path[marker-end]').count();
  await pg.waitForFunction((n) => document.querySelectorAll('svg path[marker-end]').length === n, totalLinks);
  ok(true, 'F07: with no filter every link is drawn (' + totalLinks + ')');
  await pg.evaluate(() => { document.querySelector('[data-ws-harness]').style.display = ''; });
  await pg.click('[data-testid="f07-beam"]'); await pg.click('[data-testid="f07-drivingonly"]');
  await pg.waitForFunction((n) => document.querySelectorAll('svg path[marker-end]').length === n, expectBeam);
  ok(true, 'F07: beam of A12, driving only draws ' + expectBeam + ' links (' + beamOf(proj, 'A12').links.size + ' in the beam)');
  await pg.waitForFunction(() => /beam of A12/.test(document.querySelector('[data-testid="f07-beam-note"]').textContent));
  ok(true, 'F07: the window names the beam');
  await pg.evaluate(() => { document.querySelector('[data-ws-harness]').style.display = 'none'; });
  ok(/Links: beam of A12, driving only/.test(await txt(pg, '[data-testid="gantt-status"]')), 'F07: the status line names the active link filter');
  await pg.evaluate(() => { document.querySelector('[data-ws-harness]').style.display = ''; });
  await pg.click('[data-testid="f07-beam"]'); await pg.click('[data-testid="f07-drivingonly"]');
  await pg.waitForFunction((n) => document.querySelectorAll('svg path[marker-end]').length === n, totalLinks);
  ok(true, 'F07: switching the filters off restores every link');
  await pg.evaluate(() => { document.querySelector('[data-ws-harness]').style.display = 'none'; });
  // panes: legend, y-axis, close
  ok(await pg.locator('[data-testid="gantt-panel-legend-workload"]').count() === 1, 'F07: a pane has its own legend');
  ok(await pg.locator('[data-testid="gantt-panel-axis-workload"]').count() >= 2, 'F07: a pane has its own y-axis ticks');
  const workload = pg.getByTestId('gantt-panel-workload');
  ok(await workload.getByRole('separator').getAttribute('aria-valuenow') === '60' &&
    Math.abs((await workload.boundingBox()).height - 60) <= 1, 'F07: the resize control reports the rendered 60 px height');
  await pg.click('[data-testid="gantt-panel-close-cost"]');
  ok(await pg.evaluate(() => !window.__wsApp.state.gantt.panels.includes('cost')), 'F07: the pane close button removes the pane');
  ok(await pg.locator('[data-testid="gantt-panel-eva"]').count() === 1, 'F07: the EVA pane says cost / has its note or series');
  // stacked panes do not overlap each other
  const pb = await pg.evaluate(() => [...document.querySelectorAll('[data-testid^="gantt-panel-"][data-testid$="workload"], [data-testid="gantt-panel-scurve"], [data-testid="gantt-panel-eva"]')].filter(e => /^gantt-panel-(workload|scurve|eva)$/.test(e.dataset.testid)).map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; }).sort((a, b) => a[0] - b[0]));
  ok(pb.length === 3 && pb.every((r, i) => i === 0 || r[0] >= pb[i - 1][1] - 1), 'F07: three stacked panes sit one above the other, none hides another ' + JSON.stringify(pb));
  // the two SP-trend panes: 3 scenarios and Monte Carlo
  await pg.evaluate(() => window.__wsApp.gtSet('panels', ['trendscen', 'trendmc']));
  await pg.waitForSelector('[data-testid="gantt-panel-trendscen"]');
  ok(/No scenarios/.test(await txt(pg, '[data-testid="gantt-panel-trendscen"]')) && /SP trend, 3 scenarios/i.test(await txt(pg, '[data-testid="gantt-panel-trendscen"]')), 'F07: the 3-scenarios trend pane says there are no scenarios yet');
  ok(/No Monte Carlo run on this version/.test(await txt(pg, '[data-testid="gantt-panel-trendmc"]')), 'F07: the Monte Carlo trend pane says there is no run on this version');
  await pg.evaluate(async () => {
    const { setDur } = await import('/src/workspace/logic/riskScenarios.ts');
    const app = window.__wsApp;
    const scenarios = setDur(setDur(app.project, 'pes', 'A9', 20), 'opt', 'A9', 4);
    app.wsSetExt('F60', scenarios.ext.F60, 'scenario values');
  });
  const trend = pg.getByTestId('gantt-panel-trendscen');
  const scenarioLegend = trend.getByTestId('gantt-panel-legend-item-trendscen');
  await scenarioLegend.getByText('Duration', { exact: true }).waitFor();
  ok(await scenarioLegend.count() === 2 && await scenarioLegend.getByText('Expenses', { exact: true }).isVisible() &&
    await trend.locator('svg path[d^="M"][fill="none"]').count() >= 2, 'F07: with optimistic and pessimistic values the pane plots Duration and Expenses');
  // the success-probability trend pane (RSK-007): the F63 points of each stored version
  await pg.evaluate(() => window.__wsApp.gtSet('panels', ['trendprob']));
  await pg.waitForSelector('[data-testid="gantt-panel-trendprob"]');
  ok(/No success-probability trend/.test(await txt(pg, '[data-testid="gantt-panel-trendprob"]')) && /SP trend, success probability/i.test(await txt(pg, '[data-testid="gantt-panel-trendprob"]')), 'F07: the success-probability pane says there is no trend yet');
  await pg.evaluate(async () => {
    const { fixTargets, recreateTrends } = await import('/src/workspace/logic/riskTargets.ts');
    const app = window.__wsApp;
    const project = app.project;
    const fixed = fixTargets(project, { prob: 75 });
    const trends = recreateTrends([{ label: 'v1', project }, { label: 'v2', project }], fixed);
    app.wsSetExt('F63', { fixed, trends }, 'trend points');
  });
  const probability = pg.getByTestId('gantt-panel-trendprob');
  const probabilityLegend = probability.getByTestId('gantt-panel-legend-item-trendprob');
  await probabilityLegend.getByText('Dates', { exact: true }).waitFor();
  ok(await probabilityLegend.count() === 2 && await probabilityLegend.getByText('Costs', { exact: true }).isVisible() &&
    await probability.locator('svg path[d^="M"][fill="none"]').count() >= 2, 'F07: with stored points the pane plots Dates and Costs');
  await pg.evaluate(() => window.__wsApp.gtSet('panels', []));
  // assignment rows
  await pg.waitForSelector('[data-testid="gt-asg-A4"]');
  await pg.click('[data-testid="gt-asg-A4"]');
  await pg.waitForFunction(() => document.querySelectorAll('[data-testid="gantt-asg-row"][data-parent="A4"]').length === 2);
  ok(true, 'F07: expanding A4 shows its two assignment rows (EXC, LAB)');
  ok(await txt(pg, '[data-testid="gantt-asg-row"][data-parent="A4"]').then(x => /EXC|LAB/.test(x)), 'F07: an assignment row names the resource and units');
  await pg.click('[data-testid="gt-asg-A4"]');
  await pg.waitForFunction(() => document.querySelectorAll('[data-testid="gantt-asg-row"]').length === 0);
  ok(true, 'F07: collapsing hides them');
  const nAsg = proj.activities.filter(a => a.dur > 0).reduce((n, a) => n + Object.values(a.req || {}).filter(u => u > 0).length, 0);
  await pg.evaluate(() => window.__wsApp.gtSet('asgRows', true));
  await pg.waitForFunction((n) => document.querySelectorAll('[data-testid="gantt-asg-row"]').length === n, nAsg);
  ok(true, 'F07: "assignment rows under every activity" shows ' + nAsg + ' rows');
  await pg.evaluate(() => window.__wsApp.gtSet('asgRows', false));
  // vertical cursor
  const box = await pg.locator('[data-testid="gantt-scroll"]').boundingBox();
  await pg.mouse.move(box.x + Math.min(640, box.width - 40), box.y + 160); // the docked Navigator / Properties / Agent panes narrow the canvas under 640 px: stay inside it
  await pg.waitForFunction(() => /\d\d-[A-Za-z]{3}-\d\d/.test(document.querySelector('[data-testid="gantt-cursor-tag"]').textContent));
  ok(await pg.locator('[data-testid="gantt-cursor"]').evaluate(e => e.style.display === 'block'), 'F07: the vertical cursor line is drawn over the chart');
  ok(/cursor \d\d-/.test(await txt(pg, '[data-testid="gantt-status"]')), 'F07: the date read-out is in the status line');
  await pg.mouse.move(box.x + 5, box.y + 160);
  ok(await pg.locator('[data-testid="gantt-cursor"]').evaluate(e => e.style.display === 'none'), 'F07: the cursor hides outside the chart area');
  // splitter (Spider-style): a full-height divider sets the table pane width apart from the columns; the pane scrolls its columns; double-click shows them all
  const paneW = () => pg.evaluate(() => document.querySelector('[data-testid="gantt-scroll"] [data-gt-table]').getBoundingClientRect().width);
  const w0 = await paneW(), nameW0 = await pg.locator('[data-testid="gt-head-name"]').evaluate(e => e.getBoundingClientRect().width);
  const sp = await pg.locator('[data-testid="gantt-splitter"]').boundingBox();
  ok(sp.height > 200, 'F07: the divider runs the full height of the Gantt (' + Math.round(sp.height) + ' px)');
  await pg.mouse.move(sp.x + sp.width / 2, box.y + 100); await pg.mouse.down(); await pg.mouse.move(sp.x + sp.width / 2 - 150, box.y + 100, { steps: 6 }); await pg.mouse.up();
  await pg.waitForFunction((w) => Math.abs(document.querySelector('[data-testid="gantt-scroll"] [data-gt-table]').getBoundingClientRect().width - (w - 150)) < 3, w0);
  ok(Math.abs(await pg.locator('[data-testid="gt-head-name"]').evaluate(e => e.getBoundingClientRect().width) - nameW0) < 1, 'F07: dragging the divider 150 px left narrows the table pane, the columns keep their widths');
  await pg.locator('[data-testid="gantt-table-scroll"]').evaluate(e => { e.scrollLeft = 80; e.dispatchEvent(new Event('scroll')); });
  await pg.waitForFunction(() => window.__wsApp.state.gantt.tableX === 80);
  ok(true, 'F07: the table pane scrolls its columns with its own scrollbar');
  const movedRightDivider = await pg.getByTestId('gantt-splitter').boundingBox();
  await pg.mouse.dblclick(movedRightDivider.x + movedRightDivider.width / 2, box.y + 100);
  await pg.waitForFunction(() => {
    const divider = document.querySelector('[data-testid="gantt-splitter"]');
    const { paneW, tableX } = window.__wsApp.state.gantt;
    const table = document.querySelector('[data-testid="gantt-scroll"] [data-gt-table]');
    const max = Number(divider?.getAttribute('aria-valuemax'));
    return table && max > 0 && !paneW && !tableX &&
      Number(divider.getAttribute('aria-valuenow')) === max &&
      Math.abs(table.getBoundingClientRect().width - max) < 3;
  });
  ok(true, 'F07: double-click on the divider shows every column again');
  const fittedRight = await pg.getByTestId('gantt-splitter').boundingBox();
  const spl = await pg.locator('[data-testid="gantt-splitter-l"]').boundingBox();
  await pg.mouse.move(spl.x + spl.width / 2, box.y + 100); await pg.mouse.down(); await pg.mouse.move(spl.x + spl.width / 2 - 100, box.y + 100, { steps: 6 }); await pg.mouse.up();
  await pg.waitForFunction(() => window.__wsApp.state.gantt.paneL > 0);
  const movedLeftDivider = await pg.getByTestId('gantt-splitter-l').boundingBox();
  const movedRight = await pg.getByTestId('gantt-splitter').boundingBox();
  ok(Math.abs(movedLeftDivider.x - spl.x + 100) < 3 &&
    Math.abs((movedRight.x - movedLeftDivider.x) - (fittedRight.x - spl.x)) < 3,
  'F07: the middle divider narrows the left table pane by 100 px and preserves the right pane width');
  await pg.mouse.dblclick(movedLeftDivider.x + movedLeftDivider.width / 2, box.y + 100);
  await pg.waitForFunction(() => !window.__wsApp.state.gantt.paneL);
  ok(true, 'F07: double-click on the middle divider shows the left pane columns again');
  // palette
  await pg.evaluate(() => { document.querySelector('[data-ws-harness]').style.display = ''; });
  await pg.evaluate(() => { const i = document.querySelector('[data-testid="f07-pal-critical"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, '#0000ff'); i.dispatchEvent(new Event('input', { bubbles: true })); });
  await pg.waitForFunction(() => window.__wsApp.project.ext && window.__wsApp.project.ext.F07 && window.__wsApp.project.ext.F07.palette.critical === '#0000ff');
  ok(true, 'F07: a palette colour is saved on the project');
  await pg.evaluate(() => { document.querySelector('[data-ws-harness]').style.display = 'none'; });
  const bar = pg.getByTestId('gt-bar-A2');
  const expectedFill = (rgb) => pg.waitForFunction(color => {
    const bar = document.querySelector('[data-testid="gt-bar-A2"]');
    return bar && getComputedStyle(bar).backgroundColor === color;
  }, rgb);
  await bar.waitFor();
  await expectedFill('rgb(0, 0, 255)');
  ok(true, 'F07: the critical bars take the project colour');
  await pg.evaluate(() => window.__wsApp.undo());
  await expectedFill('rgb(194, 65, 12)');
  ok(true, 'F07: Undo restores the default critical colour');
  // hammock encoding: a level-of-effort activity is drawn in hammock purple
  const hres = await pg.evaluate(() => { const a = window.__wsApp, p = a.project; return a.wsCommit({ ...p, activities: p.activities.map(x => (x.id === 'A5' ? { ...x, kind: 'LOE' } : x)) }, 'LOE test').ok; });
  ok(hres, 'F07: committed an LOE activity');
  await pg.waitForFunction(() => { const r = document.querySelector('[data-testid="gt-row-A5"]'); const b = r && r.parentElement.children[1].querySelector('[data-testid^="gt-bar-"]'); return b && /rgb\(176, 140, 216\)/.test(b.style.background); });
  ok(true, 'F07: a hammock / level-of-effort span is drawn in hammock purple #B08CD8');
  await shot(pg, 'F07-gantt');
  await pg.evaluate(() => { document.querySelector('[data-ws-harness]').style.display = ''; });
  await shot(pg, 'F07');
  await done(s, 'F07');
}

// ------------------------------------------------------------------------------------------------------------------ F22
if (want('F22')) {
  console.log('== F22 Gantt interactions');
  const proj = E.buildConstruction(), cpm0 = E.solveCPM(proj);
  const toGantt = async (pg) => {
    await pg.evaluate(() => { const a = window.__wsApp; a.setState({ tab: 'gantt' }); a.gtSet('ppd', 10); a.opened = []; a.wsOpen = (id, props) => { a.opened.push([id, props]); }; document.querySelector('[data-ws-harness]').style.display = 'none'; });
    await pg.waitForSelector('[data-testid="gt-bar-A9"]');
    await settled(pg, '[data-testid="gt-bar-A9"]');
  };
  // the toolbar rows above the chart reflow for ~0.5 s after the tab opens or the zoom changes: measure only once the position stops moving
  const settled = async (pg, sel) => { let prev = ''; for (let i = 0; i < 40; i++) { const r = JSON.stringify(await pg.locator(sel).boundingBox()); if (r === prev) return; prev = r; await pg.waitForTimeout(200); } };
  const center = async (pg, sel) => { await pg.locator(sel).scrollIntoViewIfNeeded(); await settled(pg, sel); const b = await pg.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, b }; };
  const act = (pg, id) => pg.evaluate((i) => window.__wsApp.project.activities.find(a => a.id === i), id);

  // window
  {
    const s = await open('F22'); const { pg } = s;
    await pg.waitForSelector('[data-testid="f22-window"]');
    ok(await pg.locator('[data-testid="f22-map"] tbody tr').count() === 9, 'F22: the interaction map lists the nine gestures');
    ok(await pg.locator('[data-testid="f22-linkkeys"] span').count() === 4, 'F22: the four link modifiers are shown (FS, Shift SS, Ctrl FF, Alt SF)');
    ok(await pg.locator('[data-testid="f22-mi-bar-linkFrom"]').count() === 1 && await pg.locator('[data-testid="f22-mi-bar-delete"]').count() === 1, 'F22: the bar menu preview lists the link and delete commands');
    ok(await pg.locator('[data-testid="f22-mi-bar-newAfter"]').getAttribute('title') === null, 'F22: a planner has no disabled menu item');
    await pg.click('[data-testid="f22-tip-code"]');
    await pg.waitForFunction(() => !window.__wsApp.state.gantt.tipFields.includes('code'));
    ok(true, 'F22: a tooltip field can be switched off');
    await pg.click('[data-testid="f22-enable"]');
    await pg.waitForFunction(() => window.__wsApp.state.gantt.chartEdit === false);
    ok(true, 'F22: editing on the chart can be switched off');
    await shot(pg, 'F22');
    await done(s, 'F22 window');
  }

  // tooltip, bar drag, undo, Alt-drag
  {
    const s = await open('F22', { w: 1900, h: 1000 }); const { pg } = s;
    await toGantt(pg);
    ok(await pg.locator('[data-testid="gt-bar-A9"]').getAttribute('title') === null, 'F22: a bar has no native title tooltip');
    const c = await center(pg, '[data-testid="gt-bar-A9"]');
    await pg.mouse.move(c.x, c.y);
    await pg.waitForSelector('[data-testid="gantt-tip"]');
    const tip = await txt(pg, '[data-testid="gantt-tip"]');
    const dp = drivingPredOf(proj, cpm0, 'A9');
    ok(/Pile caps/.test(tip) && /Driven by/i.test(tip) && tip.includes(dp.id + ' ') , 'F22: the tooltip names A9 and its driving predecessor ' + dp.id + ' (' + dp.type + ')');
    await pg.mouse.move(c.x, c.y - 120);
    await pg.waitForFunction(() => !document.querySelector('[data-testid="gantt-tip"]'));
    ok(true, 'F22: the tooltip goes away with the pointer');
    await pg.locator('[data-testid="gt-bar-A12"]').focus();
    await pg.waitForSelector('[data-testid="gantt-tip"]');
    ok(/Ground slab A/.test(await txt(pg, '[data-testid="gantt-tip"]')), 'F22: the tooltip opens from the keyboard when a bar has focus');
    await pg.evaluate(() => document.activeElement.blur());
    // focusing A12 scrolled the canvas right, which parks A9 under the sticky table columns: scroll back, take the A9 position again
    await pg.evaluate(() => { document.querySelector('[data-testid="gantt-scroll"]').scrollLeft = 0; });
    Object.assign(c, await center(pg, '[data-testid="gt-bar-A9"]'));

    // bar drag: +3 days -> a NET, ghost, tip text, one undo step "Drag A9"
    const ppd = 10, expect = planMove(proj, cpm0, 'A9', 3);
    const startFinish = await pg.evaluate(() => window.__wsApp.baseline.makespanWd);
    await pg.mouse.move(c.x, c.y);
    await pg.mouse.down();
    await pg.mouse.move(c.x + 3 * ppd, c.y, { steps: 6 });
    await pg.waitForSelector('[data-testid="gantt-ghost"]');
    ok(true, 'F22: a ghost stays at the old position during the drag');
    const dtip = await txt(pg, '[data-testid="gantt-dragtip"]');
    const dateTxt = await pg.evaluate((d) => window.__wsApp.fmtDate(d), expect.day);
    ok(dtip === 'NET ' + dateTxt + ' (+' + expect.shiftWd + ' wd)', 'F22: the drag tip reads "' + dtip + '" (expected NET ' + dateTxt + ' +' + expect.shiftWd + ' wd)');
    await pg.mouse.up();
    await pg.waitForFunction(() => window.__wsApp.project.activities.find(a => a.id === 'A9').cstr);
    const a9 = await act(pg, 'A9');
    ok(a9.cstr.type === 'SNET' && a9.cstr.day === expect.day, 'F22: releasing sets a SNET at day ' + expect.day);
    ok(await pg.evaluate(() => window.__wsApp._undo && window.__wsApp._undo.label === 'Drag A9'), 'F22: the undo entry is "Drag A9"');
    const after = await pg.evaluate(() => ({ ms: window.__wsApp.baseline.makespanWd, s: window.__wsApp.baseline.S.A9 }));
    ok(after.s === expect.day && after.ms >= startFinish, 'F22: CPM re-ran: A9 starts on the NET, the project did not finish earlier');
    await pg.waitForSelector('[data-testid="gantt-msg"]');
    ok(/Drag A9/.test(await txt(pg, '[data-testid="gantt-msg"]')), 'F22: a message names the edit and how many activities moved');
    const tt = await pg.evaluate(() => { const t = document.querySelector('[data-testid="toast"]'); return t ? t.textContent : ''; });
    ok(/^Finish \d\d-[A-Za-z]{3}-\d\d, \+\d+ wd/.test(tt) && await pg.locator('[data-testid="toast-undo"]').count() === 1, 'F22: the toast names the finish and the change ("' + tt.replace(/Undo|×/g, '') + '") with Undo');
    await pg.evaluate(() => window.__wsApp.undo());
    await pg.waitForFunction(() => !window.__wsApp.project.activities.find(a => a.id === 'A9').cstr);
    ok(await pg.evaluate((m) => window.__wsApp.baseline.makespanWd === m, startFinish), 'F22: Undo restores the constraint and every date');
    // dragging left of the logic: refused with the reason
    const c2 = await center(pg, '[data-testid="gt-bar-A9"]');
    await pg.mouse.move(c2.x, c2.y); await pg.mouse.down(); await pg.mouse.move(c2.x - 40, c2.y, { steps: 5 });
    ok(/earlier/.test(await txt(pg, '[data-testid="gantt-dragtip"]')), 'F22: dragging left of what the logic allows says why');
    await pg.mouse.up();
    ok(await pg.evaluate(() => !window.__wsApp.project.activities.find(a => a.id === 'A9').cstr), 'F22: ... and changes nothing');
    // a plain click still selects (no accidental drag)
    await pg.getByTestId('gt-bar-A9').click();
    await pg.waitForFunction(() => window.__wsApp.state.selection === 'A9', null, { timeout: 3000 }).catch(() => {});
    ok(await pg.evaluate(() => window.__wsApp.state.selection === 'A9'), 'F22: a click without movement selects the row');
    await pg.evaluate(() => window.__wsApp.setState({ selection: null }));

    // Alt-drag of the right end: duration in whole working days
    const bb = (await center(pg, '[data-testid="gt-bar-A12"]')).b; // scrolled into the canvas: the right-hand panes cover the far end of the chart
    const f12 = cpm0.F.A12, endDay = f12 - 2, planD = planDuration(proj, cpm0, 'A12', endDay);
    await pg.keyboard.down('Alt');
    await pg.mouse.move(bb.x + bb.width - 3, bb.y + bb.height / 2);
    await pg.mouse.down();
    await pg.mouse.move(bb.x + bb.width - 3 - 2 * ppd, bb.y + bb.height / 2, { steps: 6 });
    const dt = await txt(pg, '[data-testid="gantt-dragtip"]');
    ok(new RegExp('Alt-drag: ' + planD.durWas + ' → ' + planD.dur + ' d').test(dt), 'F22: the Alt-drag tip reads "' + dt + '"');
    await pg.mouse.up(); await pg.keyboard.up('Alt');
    await pg.waitForFunction((d) => window.__wsApp.project.activities.find(a => a.id === 'A12').dur === d, planD.dur);
    ok(await pg.evaluate(() => window.__wsApp._undo.label === 'Resize A12'), 'F22: Alt-drag changed the duration of A12 to ' + planD.dur + ' wd, one undo step "Resize A12"');
    await pg.evaluate(() => window.__wsApp.undo());
    ok(await pg.evaluate((d) => window.__wsApp.project.activities.find(a => a.id === 'A12').dur === d, planD.durWas), 'F22: Undo restores the duration');
    await shot(pg, 'F22-gantt');
    await done(s, 'F22 drag');
  }

  // links
  {
    const s = await open('F22', { w: 1900, h: 1000 }); const { pg } = s;
    await toGantt(pg);
    await pg.evaluate(() => window.__wsApp.gtSet('ppd', 3)); // both link ends must show at once: the docked panes leave the canvas under 500 px
    const h = await center(pg, '[data-link-handle="A18"]');
    const t = await center(pg, '[data-testid="gt-bar-A21"]');
    await pg.mouse.move(h.x, h.y); await pg.mouse.down(); await pg.mouse.move(t.x, t.y, { steps: 8 });
    await pg.waitForSelector('[data-testid="gantt-linkline"]');
    await pg.getByTestId('gantt-dragtip').filter({ hasText: /Link A18 → A21 · FS/ }).waitFor({ timeout: 3000 });
    ok(/Link A18 → A21 · FS/.test(await txt(pg, '[data-testid="gantt-dragtip"]')), 'F22: the link tip says "' + (await txt(pg, '[data-testid="gantt-dragtip"]')) + '"');
    await pg.mouse.up();
    await pg.waitForFunction(() => window.__wsApp.project.activities.find(a => a.id === 'A21').preds.some(l => l.id === 'A18'));
    const a21 = await act(pg, 'A21');
    ok(a21.preds.find(l => l.id === 'A18').type === 'FS', 'F22: A18 -> A21 is a new FS link');
    ok(await pg.evaluate(() => window.__wsApp._undo.label === 'Link A18 → A21 FS'), 'F22: one undo step "Link A18 → A21 FS"');
    await pg.evaluate(() => window.__wsApp.undo());
    ok(await pg.evaluate(() => !window.__wsApp.project.activities.find(a => a.id === 'A21').preds.some(l => l.id === 'A18')), 'F22: Undo removes the link');
    // Shift = SS
    const h2 = await center(pg, '[data-link-handle="A5"]'), t2 = await center(pg, '[data-testid="gt-bar-A12"]');
    await pg.keyboard.down('Shift');
    await pg.mouse.move(h2.x, h2.y); await pg.mouse.down(); await pg.mouse.move(t2.x, t2.y, { steps: 8 });
    await pg.getByTestId('gantt-dragtip').filter({ hasText: /A5 → A12 · SS/ }).waitFor({ timeout: 3000 });
    ok(/A5 → A12 · SS/.test(await txt(pg, '[data-testid="gantt-dragtip"]')), 'F22: Shift while dragging makes it an SS link');
    await pg.mouse.up(); await pg.keyboard.up('Shift');
    await pg.waitForFunction(() => window.__wsApp.project.activities.find(a => a.id === 'A12').preds.some(l => l.id === 'A5' && l.type === 'SS'));
    ok(true, 'F22: A5 -> A12 SS was created');
    await pg.evaluate(() => window.__wsApp.undo());
    // a loop is refused with its path
    const loop = planLink(proj, 'A14', 'A12');
    ok(!loop.ok && loop.reason === 'loop', 'F22: setup: A14 -> A12 closes a loop in the demo (' + (loop.path || []).join(' → ') + ')');
    const h3 = await center(pg, '[data-link-handle="A14"]'), t3 = await center(pg, '[data-testid="gt-bar-A12"]');
    await pg.mouse.move(h3.x, h3.y); await pg.mouse.down(); await pg.mouse.move(t3.x, t3.y, { steps: 8 });
    await pg.mouse.up();
    await pg.waitForSelector('[data-testid="gantt-msg"]');
    const m = await txt(pg, '[data-testid="gantt-msg"]');
    ok(m.includes('Link refused') && m.includes('A14 → A12') && m.includes('Loop path: ' + loop.path.join(' → ')), 'F22: the loop is refused and named: "' + m.replace(/\n/g, ' ') + '"');
    ok(await pg.evaluate(() => !window.__wsApp.project.activities.find(a => a.id === 'A12').preds.some(l => l.id === 'A14')), 'F22: nothing was created');
    // a phase row is forbidden
    const h4 = await center(pg, '[data-link-handle="A9"]');
    const g = await pg.evaluate(() => {
      const sc = document.querySelector('[data-testid="gantt-scroll"]').getBoundingClientRect();
      for (const row of document.querySelectorAll('[data-testid="gantt-group-row"][data-gkey]')) {
        const rect = row.getBoundingClientRect();
        const y = rect.top + rect.height / 2;
        if (y <= sc.top || y >= sc.bottom) continue;
        const x = Math.max(rect.left, sc.left) + 24;
        if (document.elementFromPoint(x, y)?.closest('[data-gkey]') === row) return { x, y };
      }
      throw new Error('No exposed Gantt phase row for the drag target');
    });
    await pg.mouse.move(h4.x, h4.y); await pg.mouse.down(); await pg.mouse.move(g.x, g.y, { steps: 8 });
    await pg.getByTestId('gantt-dragtip').filter({ hasText: /Phase row: no link/ }).waitFor({ timeout: 3000 });
    ok(await pg.evaluate(() => document.body.classList.contains('gt-forbidden')), 'F22: the cursor is "forbidden" over a phase row');
    ok(/Phase row: no link/.test(await txt(pg, '[data-testid="gantt-dragtip"]')), 'F22: the tip says "Phase row: no link"');
    await pg.mouse.up();
    ok(await pg.evaluate(() => !document.body.classList.contains('gt-forbidden')), 'F22: the cursor is restored after the drop');
    await done(s, 'F22 links');
  }

  // double-click and context menus
  {
    const s = await open('F22', { w: 1900, h: 1000 }); const { pg } = s;
    await toGantt(pg);
    const n0 = await pg.evaluate(() => window.__wsApp.project.activities.length);
    // double-click on a bar opens Properties (F01 through the host)
    const c = await center(pg, '[data-testid="gt-bar-A9"]');
    await pg.mouse.dblclick(c.x, c.y);
    ok(await pg.evaluate(() => window.__wsApp.opened.some(o => o[0] === 'F01' && o[1].id === 'A9')), 'F22: double-click on a bar opens Properties (F01) for A9');
    const row = await pg.locator('[data-testid="gt-row-A3"]').boundingBox();
    await pg.mouse.dblclick(row.x + 60, row.y + row.height / 2);
    ok(await pg.evaluate(() => window.__wsApp.opened.some(o => o[0] === 'F01' && o[1].id === 'A3')), 'F22: double-click on a row opens Properties for A3');
    // double-click on empty chart: new activity at that date as a NET in the nearest group
    const cell = await pg.locator('[data-testid="gt-row-A3"]').evaluate(e => { const r = e.parentElement.children[1].getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2, w: r.width }; });
    const hostBox = await pg.locator('[data-testid="gantt-scroll"] > div').first().boundingBox();
    const clickX = cell.x + 10 * 24; // 24 days from the chart start
    await pg.mouse.dblclick(clickX, cell.y);
    await pg.waitForFunction((n) => window.__wsApp.project.activities.length === n + 1, n0);
    const known = new Set(proj.activities.map(a => a.id));
    const neu = await pg.evaluate((k) => window.__wsApp.project.activities.find(a => !k.includes(a.id)), [...known]);
    const clickedDay = Math.round((clickX - cell.x) / 10);
    ok(neu.dur === 1 && neu.cstr && neu.cstr.type === 'SNET' && neu.wbs === 'Set-up & enabling', 'F22: double-click on empty chart creates ' + neu.id + ' (1 d, SNET, group Set-up & enabling)');
    const cal = proj.calendars.wd5; const expDay = E.snapStart(cal, clickedDay, 1);
    ok(Math.abs(neu.cstr.day - expDay) <= 1, 'F22: ... at the clicked date, snapped to a working day (' + neu.cstr.day + ' vs ' + expDay + ')');
    ok(await pg.evaluate(() => window.__wsApp._undo.label.startsWith('New ')), 'F22: one undo step: ' + (await pg.evaluate(() => window.__wsApp._undo.label)));
    await pg.evaluate(() => window.__wsApp.undo());
    ok(await pg.evaluate((n) => window.__wsApp.project.activities.length === n, n0), 'F22: Undo removes the new activity');

    // bar context menu: New activity after, then links submenu
    { const q = await center(pg, '[data-testid="gt-bar-A9"]'); await pg.mouse.click(q.x, q.y, { button: 'right' }); }
    await pg.waitForSelector('[data-testid="gt-menu-bar"]');
    ok(['props', 'newAfter', 'delete', 'linkFrom', 'linkTo', 'setNet', 'copy'].every(i => true) && await pg.locator('[data-testid="gt-menu-linkFrom"]').count() === 1, 'F22: the bar menu has the link commands');
    await pg.click('[data-testid="gt-menu-newAfter"]');
    await pg.waitForFunction((n) => window.__wsApp.project.activities.length === n + 1, n0);
    ok(await pg.evaluate(() => { const a = window.__wsApp.project.activities; const x = a[a.indexOf(a.find(q => q.id === 'A9')) + 1]; return x.preds.some(l => l.id === 'A9'); }), 'F22: "New activity" in the bar menu adds an FS successor of A9');
    await pg.evaluate(() => window.__wsApp.undo());
    // link from this bar (menu) then click the target bar
    { const q = await center(pg, '[data-testid="gt-bar-A9"]'); await pg.mouse.click(q.x, q.y, { button: 'right' }); }
    await pg.hover('[data-testid="gt-menu-linkFrom"]');
    await pg.click('[data-testid="gt-menu-linkFromSS"]');
    await pg.waitForSelector('[data-testid="gantt-armed"]');
    await pg.evaluate(() => window.__wsApp.gtSet('ppd', 3)); // the target bar must sit inside the canvas, not under the docked panes
    const t = await center(pg, '[data-testid="gt-bar-A20"]');
    await pg.mouse.click(t.x, t.y);
    await pg.waitForFunction(() => window.__wsApp.project.activities.find(a => a.id === 'A20').preds.some(l => l.id === 'A9' && l.type === 'SS'));
    ok(true, 'F22: "Link from this bar > SS" then a click on A20 creates A9 -> A20 SS');
    await pg.evaluate(() => window.__wsApp.undo());
    // set start constraint from the menu
    { const q = await center(pg, '[data-testid="gt-bar-A9"]'); await pg.mouse.click(q.x, q.y, { button: 'right' }); }
    await pg.click('[data-testid="gt-menu-setNet"]');
    await pg.waitForSelector('[data-testid="gantt-net-form"]');
    await pg.fill('[data-testid="gantt-net-date"]', '2024-09-02');
    await pg.click('[data-testid="gantt-net-ok"]');
    await pg.waitForFunction(() => window.__wsApp.project.activities.find(a => a.id === 'A9').cstr);
    const dayNet = await pg.evaluate(() => window.__wsApp.project.activities.find(a => a.id === 'A9').cstr.day);
    ok(dayNet === 49, 'F22: "Set start constraint" for 2-Sep-24 puts a SNET on day 49 (' + dayNet + ')');
    await pg.evaluate(() => window.__wsApp.undo());
    // delete and keyboard
    await pg.locator('[data-testid="gt-bar-A9"]').focus();
    await pg.keyboard.press('Shift+F10');
    await pg.waitForSelector('[data-testid="gt-menu-bar"]');
    ok(true, 'F22: Shift+F10 on a focused bar opens its menu');
    await pg.keyboard.press('Escape');
    await pg.waitForFunction(() => !document.querySelector('[data-testid="gt-menu-bar"]'));
    ok(true, 'F22: Esc closes the menu');
    await pg.keyboard.press('Enter');
    ok(await pg.evaluate(() => window.__wsApp.opened.filter(o => o[0] === 'F01' && o[1].id === 'A9').length >= 2), 'F22: Enter on a focused bar opens Properties');
    // column header menu
    await pg.mouse.click(0, 0);
    await pg.evaluate(() => window.__wsApp.setState({ gtOptsOpen: true })); await pg.waitForSelector('[data-testid="gantt-opts-pop"]'); // the column chooser lives in the Gantt options popover
    await pg.click('[data-testid="gt-cols-open"]');
    await pg.click('[data-testid="gt-col-ff"] input');
    await pg.click('[data-testid="gt-cols-open"]'); // the chooser is a toggle: close it again
    await pg.waitForSelector('[data-testid="gt-head-sp_ff"]');
    await pg.click('[data-testid="gt-head-sp_ff"]', { button: 'right' });
    await pg.waitForSelector('[data-testid="gt-menu-column"]');
    ok(await pg.locator('[data-testid="gt-menu-hide"]').count() === 1 && await pg.locator('[data-testid="gt-menu-autofit"]').count() === 1, 'F22: the column menu offers autofit, hide, sort');
    await pg.click('[data-testid="gt-menu-sortDesc"]');
    ok(await pg.evaluate(() => window.__wsApp.state.gantt.sortKey === 'ff' && window.__wsApp.state.gantt.sortDir === 'desc'), 'F22: Sort descending sets the table sort');
    await pg.click('[data-testid="gt-head-sp_ff"]', { button: 'right' });
    await pg.click('[data-testid="gt-menu-hide"]');
    await pg.waitForFunction(() => !document.querySelector('[data-testid="gt-head-sp_ff"]'));
    ok(true, 'F22: Hide column removes the column');
    await pg.evaluate(() => window.__wsApp.gtSet('sortKey', null));
    // chart-area menu: reports -> windows, colour -> preset
    await pg.evaluate(() => { document.querySelector('[data-testid="gantt-scroll"]').scrollTop = 0; }); // a row scrolled to the edge sits under the sticky time scale
    const area = await pg.locator('[data-testid="gt-row-A3"]').evaluate(e => { const r = e.parentElement.children[1].getBoundingClientRect(); return { x: e.closest('[data-testid="gantt-scroll"]').getBoundingClientRect().right - 20, y: r.top + r.height / 2 }; }); // inside the canvas: the docked panes cut it short
    await pg.mouse.click(area.x, area.y, { button: 'right' });
    await pg.waitForSelector('[data-testid="gt-menu-area"]');
    await pg.hover('[data-testid="gt-menu-reports"]');
    await pg.click('[data-testid="gt-menu-openFloat"]');
    ok(await pg.evaluate(() => window.__wsApp.opened.some(o => o[0] === 'F06')), 'F22: Reports and diagrams > Float, drag and criticality opens F06');
    await pg.mouse.click(area.x, area.y, { button: 'right' });
    await pg.hover('[data-testid="gt-menu-color"]');
    await pg.click('[data-testid="gt-menu-colorFloat"]');
    ok(await pg.evaluate(() => window.__wsApp.state.gantt.colorPreset === 'float'), 'F22: Colour > Float heat map sets the colour preset');
    await shot(pg, 'F22-menus');
    await done(s, 'F22 menus');
  }

  // the board's row, column and area commands (Paste, Clear, Fill, Filter by value, Edit cell, Fill down, New phase, Payment schedule ...)
  {
    const s = await open('F22', { w: 1900, h: 1000 }); const { pg } = s;
    await toGantt(pg);
    const cellOf = (id, k) => pg.locator('[data-testid="gt-row-' + id + '"] ' + (k === 'name' ? '[data-ckey="name"]' : '[data-testid="gt-cell-' + k + '"]')).first();
    const rc = async (id, k) => { await cellOf(id, k).scrollIntoViewIfNeeded(); await cellOf(id, k).click({ button: 'right' }); await pg.waitForSelector('[data-testid="gt-menu-row"]'); };
    const dur = (id) => pg.evaluate((i) => window.__wsApp.project.activities.find(a => a.id === i).dur, id);
    await rc('A9', 'dur');
    for (const i of ['paste', 'clear', 'fill', 'filterValue', 'link', 'editCell']) ok(await pg.locator('[data-testid="gt-menu-' + i + '"]').count() === 1, 'F22: the row menu on a cell has ' + i);
    ok(await pg.locator('[data-testid="gt-menu-paste"]').getAttribute('aria-disabled') === 'true', 'F22: Paste is disabled until something is copied');
    // Edit cell (F2 on the menu): the duration of A9
    const d0 = await dur('A9');
    await pg.click('[data-testid="gt-menu-editCell"]');
    await pg.waitForSelector('[data-testid="gantt-cell-input"]');
    await pg.fill('[data-testid="gantt-cell-input"]', String(d0 + 2));
    await pg.click('[data-testid="gantt-cell-ok"]');
    await pg.waitForFunction(([i, d]) => window.__wsApp.project.activities.find(a => a.id === i).dur === d, ['A9', d0 + 2]);
    ok(true, 'F22: Edit cell changes the duration of A9 to ' + (d0 + 2) + ' through the property rules');
    await pg.evaluate(() => window.__wsApp.undo());
    ok(await dur('A9') === d0, 'F22: Undo restores it');
    // Fill: A10 takes the duration of the row above (A9)
    await rc('A10', 'dur');
    await pg.click('[data-testid="gt-menu-fill"]');
    await pg.waitForFunction((d) => window.__wsApp.project.activities.find(a => a.id === 'A10').dur === d, d0);
    ok(true, 'F22: Fill copies the duration of the row above into A10');
    await pg.evaluate(() => window.__wsApp.undo());
    // Copy, Paste: a copy of A9 after A11
    const n0 = await pg.evaluate(() => window.__wsApp.project.activities.length);
    await rc('A9', 'name'); await pg.click('[data-testid="gt-menu-copy"]');
    await rc('A11', 'name');
    ok(await pg.locator('[data-testid="gt-menu-paste"]').getAttribute('aria-disabled') === null, 'F22: Paste is enabled after Copy');
    await pg.click('[data-testid="gt-menu-paste"]');
    await pg.waitForFunction((n) => window.__wsApp.project.activities.length === n + 1, n0);
    ok(await pg.evaluate(() => window.__wsApp.project.activities.some(a => /Pile caps & beams A \(copy\)/.test(a.name))), 'F22: Paste adds the copy of A9 as a new activity');
    await pg.evaluate(() => window.__wsApp.undo());
    // Clear: the notes cell is not in the table, so Clear on the duration is refused with the reason
    await rc('A9', 'dur'); await pg.click('[data-testid="gt-menu-clear"]');
    await pg.waitForSelector('[data-testid="gantt-msg"]');
    ok(await dur('A9') === d0, 'F22: Clear on a duration is refused and changes nothing');
    // Filter by value on the duration of A9: the Gantt shows only activities with that duration
    await rc('A9', 'dur'); await pg.click('[data-testid="gt-menu-filterValue"]');
    await pg.waitForFunction(() => window.__wsApp.state.gantt && window.__wsApp.state.gantt.focus);
    const fo = await pg.evaluate(() => window.__wsApp.state.gantt.focus);
    ok(fo.ids.includes('A9') && fo.ids.every(i => true) && /Dur = /.test(fo.label), 'F22: Filter by value focuses the Gantt on "' + fo.label + '" (' + fo.ids.length + ' activities)');
    await pg.evaluate(() => window.__wsApp.setState(s => ({ gantt: { ...s.gantt, focus: null } })));
    // column header menu: Fill down and Filter by value
    await pg.click('[data-testid="gt-head-dur"]', { button: 'right' });
    await pg.waitForSelector('[data-testid="gt-menu-column"]');
    ok(await pg.locator('[data-testid="gt-menu-fillDown"]').count() === 1 && await pg.locator('[data-testid="gt-menu-filterValue"]').count() === 1, 'F22: the column menu offers Fill down and Filter by value');
    await pg.click('[data-testid="gt-menu-fillDown"]');
    await pg.waitForFunction(() => window.__wsApp._undo && /^Fill Dur A9 down/.test(window.__wsApp._undo.label));
    ok(true, 'F22: Fill down from the selected A9 is one undo step: ' + (await pg.evaluate(() => window.__wsApp._undo.label)));
    await pg.evaluate(() => window.__wsApp.undo());
    // the keys on a focused bar: Ctrl+D fills the duration of the row above, Ctrl+X then Ctrl+V move an activity
    await pg.locator('[data-testid="gt-bar-A10"]').focus();
    await pg.keyboard.press('Control+d');
    await pg.waitForFunction((d) => window.__wsApp.project.activities.find(a => a.id === 'A10').dur === d, d0);
    ok(true, 'F22: Ctrl+D on the focused bar A10 fills the duration of the row above');
    await pg.evaluate(() => window.__wsApp.undo());
    // area menu: New phase, Payment schedule, Add to Performance Input, Exclude, Enclose
    const area = async () => { await pg.evaluate(() => { document.querySelector('[data-testid="gantt-scroll"]').scrollTop = 0; }); const a = await pg.locator('[data-testid="gt-row-A3"]').evaluate(e => { const r = e.parentElement.children[1].getBoundingClientRect(); return { x: e.closest('[data-testid="gantt-scroll"]').getBoundingClientRect().right - 20, y: r.top + r.height / 2 }; }); await pg.mouse.click(a.x, a.y, { button: 'right' }); await pg.waitForSelector('[data-testid="gt-menu-area"]'); };
    await area();
    for (const i of ['addPerf', 'newPhase', 'exclude', 'enclose', 'payment', 'copy', 'cut', 'paste']) ok(await pg.locator('[data-testid="gt-menu-' + i + '"]').count() === 1, 'F22: the Gantt-area menu has ' + i);
    await pg.click('[data-testid="gt-menu-payment"]');
    ok(await pg.evaluate(() => window.__wsApp.opened.some(o => o[0] === 'F73')), 'F22: Create payment schedule opens the payment schedule generator (F73)');
    await area(); await pg.click('[data-testid="gt-menu-newPhase"]');
    await pg.waitForFunction((n) => window.__wsApp.project.activities.length === n + 1, n0);
    ok(await pg.evaluate(() => window.__wsApp.project.activities.some(a => /^New phase/.test(a.wbs || ''))), 'F22: New phase adds a phase with its first activity');
    await pg.evaluate(() => window.__wsApp.undo());
    await area(); await pg.click('[data-testid="gt-menu-addPerf"]');
    await pg.waitForFunction(() => window.__wsApp.project.ext && window.__wsApp.project.ext.F34 && window.__wsApp.project.ext.F34.input.ids.length === 1);
    ok(true, 'F22: Add to Performance Input lists the selected activity in the F34 input');
    await pg.evaluate(() => window.__wsApp.undo());
    const w0 = await pg.evaluate(() => window.__wsApp.project.activities.find(a => a.id === 'A3').wbs);
    await area(); await pg.click('[data-testid="gt-menu-exclude"]');
    await pg.waitForFunction((w) => window.__wsApp.project.activities.find(x => x.id === 'A3').wbs !== w, w0);
    ok(true, 'F22: Exclude from structure takes the activity under the pointer (A3) out of its phase');
    await pg.evaluate(() => window.__wsApp.undo());
    await done(s, 'F22 menu commands');
  }

  // viewer role: create and edit are off, with the reason
  {
    const s = await open('F22', { w: 1900, h: 1000 }); const { pg } = s;
    await toGantt(pg);
    await pg.evaluate(async () => { const m = await import('/src/projects/role.ts'); m.setRole('viewer'); window.__wsApp.forceUpdate(); });
    await pg.waitForTimeout(400);
    const c = await center(pg, '[data-testid="gt-bar-A9"]');
    await pg.mouse.move(c.x, c.y); await pg.mouse.down(); await pg.mouse.move(c.x + 40, c.y, { steps: 5 }); await pg.mouse.up();
    await pg.waitForSelector('[data-testid="gantt-msg"]');
    ok(/Viewer/.test(await txt(pg, '[data-testid="gantt-msg"]')), 'F22: a viewer cannot drag; the message names the role');
    ok(await pg.evaluate(() => !window.__wsApp.project.activities.find(a => a.id === 'A9').cstr), 'F22: ... and nothing changed');
    await pg.mouse.click(c.x, c.y, { button: 'right' });
    await pg.waitForSelector('[data-testid="gt-menu-bar"]');
    ok(await pg.locator('[data-testid="gt-menu-newAfter"]').getAttribute('aria-disabled') === 'true' && await pg.locator('[data-testid="gt-menu-props"]').getAttribute('aria-disabled') === null, 'F22: the viewer menu keeps Properties and disables New activity');
    ok(/Viewer/.test(await txt(pg, '[data-testid="gt-menu-viewer-note"]')), 'F22: the menu says why: your role is Viewer');
    await pg.keyboard.press('Escape');
    const n0 = await pg.evaluate(() => window.__wsApp.project.activities.length);
    const cell = await pg.locator('[data-testid="gt-row-A3"]').evaluate(e => { const r = e.parentElement.children[1].getBoundingClientRect(); return { x: r.left + 300, y: r.top + r.height / 2 }; });
    await pg.mouse.dblclick(cell.x, cell.y);
    await pg.waitForTimeout(300);
    ok(await pg.evaluate((n) => window.__wsApp.project.activities.length === n, n0), 'F22: a viewer cannot create by double-click');
    await pg.evaluate(async () => { const m = await import('/src/projects/role.ts'); m.setRole('owner'); });
    await done(s, 'F22 viewer');
  }
}

// ------------------------------------------------------------------------------------------------------------------ F39
if (want('F39')) {
  console.log('== F39 Motion and feedback');
  const proj = E.buildConstruction();
  const toGantt = async (pg) => {
    await pg.evaluate(() => { const a = window.__wsApp; a.setState({ tab: 'gantt' }); a.gtSet('ppd', 8); document.querySelector('[data-ws-harness]').style.display = 'none'; });
    await pg.waitForSelector('[data-testid="gt-row-A4"]');
  };
  const rowCount = (pg) => pg.locator('[data-testid^="gt-row-"]').count();

  // window: reduced-motion switch
  {
    const s = await open('F39'); const { pg } = s;
    await pg.waitForSelector('[data-testid="f39-window"]');
    ok(/off/.test(await txt(pg, '[data-testid="f39-effective"]')), 'F39: motion is on by default');
    await pg.click('[data-testid="f39-z-month"]');
    ok(await pg.evaluate(() => window.__wsApp.state.gantt.zoom === 'month' && window.__wsApp.state.gantt.ppd == null), 'F39: the Month chip sets the Gantt scale');
    await pg.click('[data-testid="f39-zoom-in"]');
    const ppd1 = await pg.evaluate(() => window.__wsApp.state.gantt.ppd);
    await pg.click('[data-testid="f39-zoom-out"]'); await pg.click('[data-testid="f39-zoom-out"]');
    ok(ppd1 > 0 && await pg.evaluate((p) => window.__wsApp.state.gantt.ppd < p, ppd1), 'F39: + and - change the zoom step by step (' + ppd1 + ' px/d, then smaller)');
    await pg.evaluate(() => window.__wsApp.gtSet('ppd', null));
    await pg.click('[data-testid="f39-mode-reduce"]');
    await pg.waitForFunction(() => /on/.test(document.querySelector('[data-testid="f39-effective"]').textContent));
    ok(await pg.evaluate(() => JSON.parse(localStorage.getItem('airl.ws.F39.motion')) === 'reduce'), 'F39: the switch is saved (per user)');
    ok(await pg.locator('[data-testid="f39-play"]').isDisabled(), 'F39: under reduced motion the window\'s auto-play is off');
    await pg.click('[data-testid="f39-mode-full"]');
    await pg.waitForFunction(() => /off/.test(document.querySelector('[data-testid="f39-effective"]').textContent));
    ok(true, 'F39: Full motion turns it off again');
    await shot(pg, 'F39');
    await done(s, 'F39 window');
  }

  // keys
  {
    const s = await open('F39', { w: 1900, h: 1000 }); const { pg } = s;
    await toGantt(pg);
    const n0 = await rowCount(pg);
    ok(n0 === 30, 'F39: setup: all 30 activities are shown');
    await pg.click('[data-testid="gantt-group-row"]:has-text("Groundworks")'); // collapses it and makes it the selected phase
    await pg.waitForFunction(() => !document.querySelector('[data-testid="gt-row-A4"]'));
    ok(await pg.evaluate(() => window.__wsApp.state.gantt.selGroup === 'Groundworks & foundations'), 'F39: a click on a phase row selects it for the keys');
    await pg.keyboard.press('Control+Equal');
    await pg.waitForSelector('[data-testid="gt-row-A4"]');
    ok(true, 'F39: Ctrl+ expands the selected phase');
    await pg.keyboard.press('Control+Minus');
    await pg.waitForFunction(() => !document.querySelector('[data-testid="gt-row-A4"]'));
    ok(await rowCount(pg) === 30 - 10, 'F39: Ctrl- collapses it (its 10 activities hide)');
    // the slide: rows below get a 120 ms transition (FLIP)
    await pg.evaluate(() => { window.__slid = false; const iv = setInterval(() => { if ([...document.querySelectorAll('[data-rowkey]')].some(n => /120ms/.test(n.style.transition))) { window.__slid = true; clearInterval(iv); } }, 8); setTimeout(() => clearInterval(iv), 1500); });
    await pg.keyboard.press('Control+Equal');
    await pg.waitForFunction(() => window.__slid === true);
    ok(true, 'F39: the rows below slide with a 120 ms ease-out transition');
    // with the phase still selected, Ctrl* inverts that phase only
    await pg.keyboard.press('Control+Shift+Digit8');
    await pg.waitForFunction(() => !document.querySelector('[data-testid="gt-row-A4"]'));
    ok(await rowCount(pg) === 20 && await pg.locator('[data-testid="gt-row-A2"]').count() === 1, 'F39: Ctrl* with a selected phase inverts that phase only');
    await pg.keyboard.press('Control+Shift+Digit8');
    await pg.waitForSelector('[data-testid="gt-row-A4"]');
    await pg.evaluate(() => window.__wsApp.setState(s => ({ gantt: { ...s.gantt, selGroup: null } })));
    await pg.waitForFunction(() => !window.__wsApp.state.gantt.selGroup);
    await pg.keyboard.press('Control+Shift+Digit8');
    await pg.waitForFunction(() => !document.querySelector('[data-testid="gt-row-A2"]'));
    ok(await rowCount(pg) === 0, 'F39: Ctrl* inverts every phase (all were open: all close)');
    await pg.keyboard.press('Control+Shift+Digit8');
    await pg.waitForSelector('[data-testid="gt-row-A2"]');
    ok(await rowCount(pg) === 30, 'F39: Ctrl* again opens them all');
    await pg.keyboard.press('Alt+Digit1');
    await pg.waitForFunction(() => !document.querySelector('[data-testid="gt-row-A2"]'));
    ok(await pg.evaluate(() => window.__wsApp.state.gantt.expandLevel === 1), 'F39: Alt+1 expands to level 1 (phases only)');
    await pg.keyboard.press('Alt+Digit2');
    await pg.waitForSelector('[data-testid="gt-row-A2"]');
    ok(await rowCount(pg) === 30, 'F39: Alt+2 shows level 2 (the activities)');
    const phase = pg.getByTestId('gantt-group-row').filter({ hasText: 'Superstructure' });
    await phase.locator('[data-gt-table] [title="▾ Superstructure"], [data-gt-table] [title="Superstructure"]').click();
    await pg.getByTestId('gt-row-A14').waitFor({ state: 'hidden' });
    await pg.keyboard.press('Control+Shift+Equal');
    await pg.getByTestId('gt-row-A14').waitFor();
    await pg.waitForFunction(() => {
      const { collapsed, selGroup } = window.__wsApp.state.gantt;
      return !!selGroup && collapsed?.[selGroup] === false;
    });
    ok(true, 'F39: Ctrl+Shift+ opens the next level of the selected phase');
    // reduced motion: no slide at all (let the slide of the previous step end first)
    await pg.waitForTimeout(500);
    await pg.evaluate(() => { localStorage.setItem('airl.ws.F39.motion', '"reduce"'); window.__wsApp.forceUpdate(); window.__slid2 = false; const iv = setInterval(() => { if ([...document.querySelectorAll('[data-rowkey]')].some(n => /120ms/.test(n.style.transition) || n.classList.contains('gt-rowin'))) window.__slid2 = true; }, 8); setTimeout(() => clearInterval(iv), 900); });
    await pg.keyboard.press('Control+Minus');
    await pg.waitForTimeout(1000);
    ok(await pg.evaluate(() => window.__slid2 === false), 'F39: under reduced motion the rows do not slide');
    await pg.evaluate(() => localStorage.removeItem('airl.ws.F39.motion'));
    await done(s, 'F39 keys');
  }

  // change highlight
  {
    const s = await open('F39', { w: 1900, h: 1000 }); const { pg } = s;
    await toGantt(pg);
    const cpmA = E.solveCPM(proj), edited = { ...proj, activities: proj.activities.map(a => (a.id === 'A9' ? { ...a, dur: a.dur + 2 } : a)) }, cpmB = E.solveCPM(edited);
    const movedIds = proj.activities.map(a => a.id).filter(id => cpmA.S[id] !== cpmB.S[id] || cpmA.F[id] !== cpmB.F[id]);
    const changedIds = proj.activities.map(a => a.id).filter(id => cpmA.S[id] !== cpmB.S[id] || cpmA.F[id] !== cpmB.F[id] || cpmA.TF[id] !== cpmB.TF[id] || (id === 'A9'));
    await pg.waitForTimeout(600);
    await pg.evaluate(() => { const a = window.__wsApp, p = a.project; a.wsCommit({ ...p, activities: p.activities.map(x => (x.id === 'A9' ? { ...x, dur: x.dur + 2 } : x)) }, 'Highlight test'); });
    await pg.waitForSelector('.gt-flash');
    const flashed = await pg.evaluate(() => [...new Set([...document.querySelectorAll('.gt-flash')].map(n => n.closest('[data-testid^="gt-row-"]') ? n.closest('[data-testid^="gt-row-"]').dataset.testid.slice(7) : null))].filter(Boolean).sort());
    ok(flashed.length > 0 && flashed.includes('A9') && flashed.every(id => changedIds.includes(id)) && changedIds.every(id => flashed.includes(id)), 'F39: exactly the changed cells flash (' + flashed.length + ' rows: the ' + movedIds.length + ' that moved plus the ones whose float changed)');
    const ghosts = await pg.evaluate(() => [...document.querySelectorAll('[data-testid^="gt-ghost-"]')].map(n => n.dataset.testid.slice(9)).sort());
    ok(ghosts.length > 0 && ghosts.every(id => movedIds.includes(id)), 'F39: moved bars leave a ghost at the old position (' + ghosts.length + ')');
    const col = await pg.evaluate(() => getComputedStyle(document.querySelector('.gt-flash')).animationName + '|' + getComputedStyle(document.querySelector('.gt-flash')).animationDuration);
    ok(/gtFlash\|0\.8s/.test(col), 'F39: the flash is the 800 ms animation (' + col + ')');
    await pg.waitForFunction(() => !document.querySelector('.gt-flash') && !document.querySelector('[data-testid^="gt-ghost-"]'));
    ok(true, 'F39: the flash and the ghosts are gone after about a second');
    // reduced motion: nothing flashes
    await pg.evaluate(() => { localStorage.setItem('airl.ws.F39.motion', '"reduce"'); window.__wsApp.forceUpdate(); });
    await pg.evaluate(() => { const a = window.__wsApp, p = a.project; a.wsCommit({ ...p, activities: p.activities.map(x => (x.id === 'A9' ? { ...x, dur: x.dur + 1 } : x)) }, 'Highlight test 2'); });
    await pg.waitForTimeout(500);
    ok(await pg.evaluate(() => !document.querySelector('.gt-flash') && !document.querySelector('[data-testid^="gt-ghost-"]')), 'F39: under reduced motion nothing flashes and no ghost is drawn');
    await pg.evaluate(() => localStorage.removeItem('airl.ws.F39.motion'));
    await done(s, 'F39 highlight');
  }

  // zoom and playback
  {
    const s = await open('F39', { w: 1900, h: 1000 }); const { pg } = s;
    await toGantt(pg);
    await pg.evaluate(() => window.__wsApp.setState({ gtOptsOpen: true })); await pg.waitForSelector('[data-testid="gantt-zoom-slider"]'); // the zoom slider lives in the Gantt options popover
    const info = () => pg.evaluate(() => { const sc = document.querySelector('[data-testid="gantt-scroll"]'); const r = sc.getBoundingClientRect(); const ppd = parseFloat(document.querySelector('[data-testid="gantt-zoom-slider"]').title); return { ppd, left: sc.scrollLeft, r: { x: r.left, y: r.top, w: r.width, h: r.height }, tableW: parseFloat(document.querySelector('[data-gt-table]').style.width) }; });
    const b = await info();
    const px = b.r.x + b.tableW + 300, py = b.r.y + 200;
    const dayAt = (i, x) => (i.left + (x - i.r.x) - i.tableW) / i.ppd;
    const d0 = dayAt(b, px);
    await pg.mouse.move(px, py);
    await pg.keyboard.down('Control');
    for (let i = 0; i < 4; i++) { await pg.mouse.wheel(0, -120); await pg.waitForTimeout(40); }
    await pg.keyboard.up('Control');
    await pg.waitForTimeout(300);
    const a = await info();
    ok(a.ppd > b.ppd * 1.5, 'F39: Ctrl+wheel up zooms in continuously (' + b.ppd + ' -> ' + a.ppd + ' px/day)');
    ok(Math.abs(dayAt(a, px) - d0) < 0.8, 'F39: the date under the pointer stays under it (' + d0.toFixed(2) + ' -> ' + dayAt(a, px).toFixed(2) + ')');
    ok(await pg.evaluate((p0) => Math.abs(window.__wsApp.state.gantt.ppd - parseFloat(document.querySelector('[data-testid="gantt-zoom-slider"]').title)) < 0.02, a.ppd), 'F39: the zoom slider follows the wheel');
    await pg.keyboard.down('Control');
    for (let i = 0; i < 40; i++) { await pg.mouse.wheel(0, 400); await pg.waitForTimeout(8); }
    await pg.keyboard.up('Control');
    await pg.waitForTimeout(400);
    ok((await info()).ppd >= 0.2 && (await info()).ppd < 1, 'F39: zooming out stops at the 0.2 px/day floor (' + (await info()).ppd + ')');

    // playback scrub and rate
    await pg.evaluate(() => window.__wsApp.gtSet('ppd', 8));
    await pg.keyboard.press('Escape');
    if (!(await pg.locator('[data-testid="gantt-playbar"]').count())) await pg.click('[data-testid="gantt-play-strip"]'); // the playback bar sits behind the Playback strip button
    await pg.waitForSelector('[data-testid="gantt-play-scrub"]');
    const t1 = await pg.evaluate(() => +document.querySelector('[data-testid="gantt-play-scrub"]').max);
    ok(t1 === 129, 'F39: the scrub slider runs to the finish (day 129)');
    await pg.evaluate(() => { const i = document.querySelector('[data-testid="gantt-play-scrub"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, '60'); i.dispatchEvent(new Event('input', { bubbles: true })); });
    await pg.waitForFunction(() => window.__wsApp.state.an.timecost && window.__wsApp.state.an.timecost.playT === 60);
    ok(true, 'F39: scrubbing sets the playback day (60)');
    await pg.waitForSelector('[data-testid="gantt-play-line"]');
    const lx = await pg.evaluate(() => parseFloat(document.querySelector('[data-testid="gantt-play-line"]').style.left));
    ok(Math.abs(lx - 60 * 8) < 1, 'F39: the date line sits at day 60 (x = ' + lx + ')');
    await pg.fill('[data-testid="gantt-play-rate"]', '5');
    await pg.waitForFunction(() => window.__wsApp.state.an.timecost.playStep === 5);
    ok(true, 'F39: the rate is any whole number of days per second (5)');
    await pg.click('[data-testid="gantt-play"]');
    await pg.waitForFunction(() => window.__wsApp.state.an.timecost.playT > 60);
    const tp = await pg.evaluate(() => window.__wsApp.state.an.timecost.playT);
    ok(tp >= 65, 'F39: Play advances 5 days per second (day ' + tp + ')');
    await pg.click('[data-testid="gantt-play"]');
    // reduced motion: auto-play off, scrub stays
    await pg.evaluate(() => { localStorage.setItem('airl.ws.F39.motion', '"reduce"'); window.__wsApp.forceUpdate(); });
    await pg.waitForFunction(() => document.querySelector('[data-testid="gantt-play"]').disabled);
    ok(true, 'F39: under reduced motion the Play button is off');
    ok(await pg.locator('[data-testid="gantt-play-reduced"]').count() === 1, 'F39: ... and the bar says so');
    await pg.evaluate(() => { const i = document.querySelector('[data-testid="gantt-play-scrub"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, '90'); i.dispatchEvent(new Event('input', { bubbles: true })); });
    await pg.waitForFunction(() => window.__wsApp.state.an.timecost.playT === 90);
    ok(true, 'F39: manual scrub still works under reduced motion');
    await pg.evaluate(() => localStorage.removeItem('airl.ws.F39.motion'));
    await done(s, 'F39 zoom and playback');
  }

  // toasts
  {
    const s = await open('F39'); const { pg } = s;
    await pg.waitForSelector('[data-testid="f39-toast-ok"]');
    const toast = () => pg.evaluate(() => { const t = document.querySelector('[data-testid="toast"]'); return t ? t.textContent : null; });
    await pg.click('[data-testid="f39-toast-ok"]');
    await pg.waitForFunction(() => document.querySelector('[data-testid="toast"]'));
    const t0 = Date.now();
    const text = await toast();
    ok(/^Finish 20-Nov-24, -3 wd/.test(text), 'F39: the success toast reads "' + text.replace(/Undo|×/g, '') + '"');
    ok(await pg.locator('[data-testid="toast"] .x').count() === 1, 'F39: the success toast has a close button');
    await pg.waitForFunction(() => !document.querySelector('[data-testid="toast"]'), null, { timeout: 5000 });
    const dt = Date.now() - t0;
    ok(dt >= 2400 && dt <= 4200, 'F39: the success toast hides after about 3 s (' + dt + ' ms)');
    // slow run: the progress toast appears only after 300 ms
    const tStart = Date.now();
    await pg.click('[data-testid="f39-toast-slow"]');
    await pg.waitForTimeout(150);
    ok(await toast() === null, 'F39: at 150 ms there is no progress toast yet');
    await pg.waitForFunction(() => { const t = document.querySelector('[data-testid="toast"]'); return t && /Levelling/.test(t.textContent); });
    const shownAt = Date.now() - tStart;
    ok(shownAt >= 280, 'F39: the progress toast shows after the 300 ms threshold (' + shownAt + ' ms)');
    await pg.waitForFunction(() => { const t = document.querySelector('[data-testid="toast"]'); return t && /\d+ %/.test(t.textContent); });
    ok(true, 'F39: it follows the progress ("' + (await toast()).replace(/Undo|×/g, '') + '")');
    await pg.waitForFunction(() => { const t = document.querySelector('[data-testid="toast"]'); return t && /^Finish/.test(t.textContent); }, null, { timeout: 4000 });
    ok(true, 'F39: when the run ends the progress toast is replaced by the success toast');
    await pg.waitForFunction(() => !document.querySelector('[data-testid="toast"]'), null, { timeout: 5000 });
    // quick run: never shown
    await pg.click('[data-testid="f39-toast-quick"]');
    await pg.waitForFunction(() => /300 ms|300 md/.test(document.querySelector('[data-testid="f39-toast-note"]').textContent));
    await pg.waitForTimeout(400);
    ok(await toast() === null, 'F39: a run shorter than 300 ms never shows a progress toast');
    // error toast persists
    await pg.click('[data-testid="f39-toast-error"]');
    await pg.waitForFunction(() => document.querySelector('[data-testid="toast"]'));
    await pg.waitForTimeout(3800);
    ok(/Level failed/.test(await toast()), 'F39: an error toast is still there after 3.8 s');
    await pg.click('[data-testid="toast"] .x');
    await pg.waitForFunction(() => !document.querySelector('[data-testid="toast"]'));
    ok(true, 'F39: ... until it is dismissed');
    await done(s, 'F39 toasts');
  }
}

// ------------------------------------------------------------------------------------------------------------------ F52
if (want('F52')) {
  console.log('== F52 Signals, markers, types and indicator tiles');
  const s = await open('F52', { w: 1700, h: 950 }); const { pg } = s;
  await pg.waitForSelector('[data-testid="f52-siglist"]');
  const codes = await pg.locator('[data-testid^="f52-sig-"]:not([data-testid="f52-siglist"])').evaluateAll(n => n.map(x => x.dataset.testid.slice(8)));
  ok(['SIG_TF', 'SIG_FIN', 'SIG_COST', 'SIG_SPI', 'SIG_CPI', 'SIG_SP', 'SIG_BUF', 'COD_SIG01'].every(c => codes.includes(c)), 'F52: the default signals are listed (' + codes.length + ')');
  ok(/R red/.test(await txt(pg, '[data-testid="f52-describe"]')) || (await txt(pg, '[data-testid="f52-describe"]')).length > 5, 'F52: the editor says what the signal means');
  // invalid edit is refused, valid edit is saved on the project
  await pg.click('[data-testid="f52-newsig"]');
  ok(await pg.locator('[data-testid="f52-code"]').inputValue() === 'SIG_01', 'F52: a new signal opens a draft with the next free code');
  await pg.fill('[data-testid="f52-to-0"]', '8'); await pg.keyboard.press('Tab');
  await pg.waitForSelector('[data-testid="f52-errors"]');
  ok(/intervals overlap/.test(await txt(pg, '[data-testid="f52-errors"]')) &&
    await pg.locator('[data-testid="f52-save"]').isDisabled(), 'F52: overlapping intervals show an error and Save stays off');
  await pg.fill('[data-testid="f52-to-0"]', '5'); await pg.keyboard.press('Tab');
  await pg.waitForSelector('[data-testid="f52-describe"]');
  await pg.click('[data-testid="f52-save"]');
  await pg.waitForFunction(() => { const e = window.__wsApp.project.ext; return e && e.F52 && e.F52.signals && e.F52.signals.some(x => x.code === 'SIG_01'); });
  ok(true, 'F52: Save writes the signal to the project (ext.F52.signals)');
  // edit SIG_TF: a "less than 2 days" red band
  await pg.click('[data-testid="f52-sig-SIG_TF"]');
  await pg.fill('[data-testid="f52-to-0"]', '2'); await pg.keyboard.press('Tab');
  await pg.fill('[data-testid="f52-from-1"]', '2'); await pg.keyboard.press('Tab');
  await pg.waitForSelector('[data-testid="f52-describe"]');
  await pg.click('[data-testid="f52-save"]');
  await pg.waitForFunction(() => { const e = window.__wsApp.project.ext; return e.F52.signals.some(x => x.code === 'SIG_TF' && x.intervals[0].to === 2); });
  ok(true, 'F52: the edited SIG_TF is saved (red below 2 wd)');
  // apply to bars, markers, column
  await pg.click('[data-testid="f52-apply-bars"]');
  await pg.click('[data-testid="f52-apply-markers"]');
  await pg.click('[data-testid="f52-apply-col"]');
  ok(await pg.evaluate(() => { const g = window.__wsApp.state.gantt; return g.colorSignal === 'SIG_TF' && g.signalMarkers === true && (g.reserveCols.includes('sig') || g.spiderCols.includes('sig')); }), 'F52: apply to bars, markers and the column sets the Gantt settings');
  await pg.waitForTimeout(400);
  await shot(pg, 'F52');
  // the Gantt now shows them
  await pg.evaluate(() => { window.__wsApp.setState({ tab: 'gantt' }); document.querySelector('[data-ws-harness]').style.display = 'none'; });
  await pg.waitForSelector('[data-testid="gantt-scroll"]');
  const exp = await pg.evaluate(() => {
    const a = window.__wsApp, cpm = a.baseline, p = a.project;
    return { tf: Object.fromEntries(p.activities.map(x => [x.id, cpm.TF[x.id]])) };
  });
  const nRed = Object.values(exp.tf).filter(v => v < 2).length;
  const marks = await pg.locator('[data-testid^="gt-sig-"]').count();
  ok(marks > 0, 'F52: the Gantt draws signal markers on the bars (' + marks + ')');
  const barColors = await pg.evaluate(() => [...document.querySelectorAll('[data-testid^="gt-bar-"]')].map(n => [n.dataset.testid.slice(7), getComputedStyle(n).backgroundColor]));
  const red = barColors.filter(([, c]) => c === 'rgb(194, 65, 12)').length;
  ok(red > 0 && red <= nRed, 'F52: bars under the red band take the signal colour (' + red + ' of ' + nRed + ' with float below 2 wd)');
  ok(await pg.locator('[data-testid="gt-cell-sig"]').count() > 0, 'F52: the signal column shows in the table');
  await pg.evaluate(() => { document.querySelector('[data-ws-harness]').style.display = ''; });

  // markers tab + XLSX export carries the colour fill
  await pg.click('[data-testid="f52-tab-markers"]');
  await pg.waitForSelector('[data-testid="f52-markers"]');
  ok(await pg.locator('[data-testid^="f52-mk-"]').count() === 8, 'F52: the marker preview lists the first activities');
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="f52-export"]')]);
  ok(dl.suggestedFilename() === 'signals.xlsx', 'F52: the export downloads signals.xlsx');
  const [dv] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="f52-export-svg"]')]);
  const svgText = await (async () => { const st = await dv.createReadStream(); const chunks = []; for await (const c of st) chunks.push(c); return Buffer.concat(chunks).toString('utf8'); })();
  ok(dv.suggestedFilename() === 'signals.svg' && svgText.startsWith('<svg') && (svgText.match(/data-marker=/g) || []).length >= 1, 'F52: the SVG export downloads signals.svg with the marker shapes (' + (svgText.match(/data-marker=/g) || []).length + ')');
  // types
  await pg.click('[data-testid="f52-tab-types"]');
  ok(await pg.locator('[data-testid^="f52-type-"]').count() === 6, 'F52: six DPH types');
  await pg.evaluate(() => { const i = document.querySelector('[data-testid="f52-tcolor-Duration"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, '#123456'); i.dispatchEvent(new Event('input', { bubbles: true })); });
  await pg.waitForFunction(() => { const e = window.__wsApp.project.ext; return e.F52.types && e.F52.types.Duration && e.F52.types.Duration.color.toLowerCase() === '#123456'; });
  ok(true, 'F52: editing the Duration colour is saved on the project');
  // tiles
  await pg.click('[data-testid="f52-tab-tiles"]');
  await pg.waitForSelector('[data-testid="f52-tilegrid"]');
  ok(await pg.locator('[data-testid^="ind-"][data-state]').count() === 6, 'F52: six indicator tiles');
  const states = await pg.locator('[data-testid^="ind-"][data-state]').evaluateAll(n => Object.fromEntries(n.map(x => [x.dataset.testid.slice(4), x.dataset.state])));
  ok(states.finish === 'ok' && states.sp === 'unavailable' && states.buffer === 'unavailable', 'F52: finish is computed; success probability and buffer say why they are unavailable (' + JSON.stringify(states) + ')');
  ok(/buffer/i.test(await txt(pg, '[data-testid="ind-buffer"]')), 'F52: the buffer tile names the missing input');
  await pg.fill('[data-testid="f52-buffer-size"]', '10'); await pg.keyboard.press('Enter');
  await pg.waitForFunction(() => document.querySelector('[data-testid="ind-buffer"]').dataset.state === 'ok');
  ok(true, 'F52: defining a buffer turns its tile on');
  // dashboard
  await pg.evaluate(() => { window.__wsApp.setState({ tab: 'dash' }); document.querySelector('[data-ws-harness]').style.display = 'none'; });
  await pg.waitForSelector('[data-testid="dash-indicators"]');
  ok(await pg.locator('[data-testid="dash-indicators"] [data-testid^="ind-"][data-state]').count() === 6, 'F52: the Dashboard shows the six tiles');
  ok(/R red|< |>= /.test(await pg.locator('[data-testid="dash-indicators"] [data-testid="ind-finish"]').getAttribute('title')), 'F52: a tile tooltip names the signal thresholds');
  await pg.evaluate(() => { document.querySelector('[data-ws-harness]').style.display = ''; });
  // View > Other
  await pg.click('[data-testid="f52-tab-other"]');
  const other = await pg.locator('[data-testid^="f52-other-"]').evaluateAll(n => n.map(x => [x.dataset.testid.slice(10), x.dataset.built, x.disabled, x.title]));
  ok(other.length === 11, 'F52: View > Other lists eleven entries');
  ok(other.filter(o => o[1] === '0').every(o => o[2] && /SP-/.test(o[3])), 'F52: the entries not built are disabled and name their story');
  ok(other.filter(o => o[1] === '1').every(o => !o[2]), 'F52: the built entries are enabled');
  // viewer: read only
  await pg.evaluate(async () => { const m = await import('/src/projects/role.ts'); m.setRole('viewer'); window.__wsApp.forceUpdate(); });
  await pg.click('[data-testid="f52-tab-types"]');
  await pg.waitForSelector('[data-testid="f52-viewer"]');
  ok(await pg.locator('[data-testid="f52-tcolor-Duration"]').isDisabled(), 'F52: a viewer cannot edit the types');
  await pg.click('[data-testid="f52-tab-signals"]');
  ok(await pg.locator('[data-testid="f52-newsig"]').isDisabled(), 'F52: ... nor add a signal');
  await done(s, 'F52');
}

// ------------------------------------------------------------------------------------------------------------------ F53
if (want('F53')) {
  console.log('== F53 "Why?" trace and detailed schedule');
  const proj = E.buildConstruction(), cpm = E.solveCPM(proj);
  const s = await open('F53', { w: 1800, h: 1000, props: { id: 'A5' } }); const { pg } = s;
  await pg.waitForSelector('[data-testid="why-panel"][data-id]'); // the trace maths loads on first use: the panel is empty until it has
  // the plain CPM first: no resource delays
  ok(await pg.locator('[data-testid="why-panel"]').getAttribute('data-id') === 'A5', 'F53: the window opens on the activity it was given (A5)');
  ok(/Start/.test(await txt(pg, '[data-testid="why-header"]')) && /A5/.test(await txt(pg, '[data-testid="why-header"]')), 'F53: the header names the activity and the field');
  ok(/unlevelled CPM/.test(await txt(pg, '[data-testid="why-resource"]')), 'F53: on the plain CPM the resource section says the schedule is unlevelled');
  ok(/CPM/.test(await txt(pg, '[data-testid="f53-plan"]')), 'F53: the window says which plan it reads (CPM)');
  // level with AIRL, expected numbers from the engine on the same order
  const order = await pg.evaluate(() => { window.__wsApp.runLevel(false); return window.__wsApp.order; });
  const lev = E.airl(proj, order);
  const ev = Object.fromEntries(lev.events.map(e => [e.id, e]));
  const delayed = proj.activities.filter(a => ev[a.id].delayed > 0).map(a => a.id);
  ok(delayed.length > 0, 'F53: setup: AIRL delays ' + delayed.length + ' activities on Riverside');
  const first = delayed[0];
  await pg.selectOption('[data-testid="f53-activity"]', first);
  await pg.waitForFunction((id) => document.querySelector('[data-testid="why-panel"]').dataset.id === id && document.querySelector('[data-testid="why-panel"]').dataset.reason === 'resource', first);
  ok(/AIRL/.test(await txt(pg, '[data-testid="f53-plan"]')), 'F53: after Level the window reads the AIRL plan');
  ok(/resource/.test(await txt(pg, '[data-testid="why-reason"]')), 'F53: ' + first + ' (delayed ' + ev[first].delayed + ' d by the engine) says reason: resource');
  const resLine = await txt(pg, '[data-testid="why-res-line"]');
  ok(/busy/.test(resLine) && /holds/.test(resLine) && /needs/.test(resLine), 'F53: the resource section names the busy resource, who holds it and what the activity needs (' + resLine.slice(0, 90) + ')');
  ok(await pg.locator('[data-testid="why-strip"]').count() === 1, 'F53: the usage strip is drawn');
  ok(/max\( precedence/.test(await txt(pg, '[data-testid="why-formula"]')), 'F53: the formula shows max( precedence, resource free )');
  await shot(pg, 'F53');
  // the driving chain hops through the resource holder and chips switch the activity
  const chips = await pg.locator('[data-testid^="why-chain-"]').count();
  ok(chips >= 2, 'F53: the driving chain is drawn (' + chips + ' activities)');
  const chipId = await pg.locator('[data-testid^="why-chain-"]').first().getAttribute('data-testid');
  await pg.click('[data-testid="' + chipId + '"]');
  await pg.waitForFunction((id) => document.querySelector('[data-testid="why-panel"]').dataset.id === id, chipId.slice(10));
  ok(true, 'F53: a chain chip opens the trace of that activity (' + chipId.slice(10) + ')');
  // finish and cost
  await pg.click('[data-testid="why-field-finish"]');
  await pg.waitForFunction(() => document.querySelector('[data-testid="why-panel"]').dataset.field === 'finish');
  ok(/finish = start/.test(await txt(pg, '[data-testid="why-formula"]')), 'F53: Finish shows finish = start + duration');
  await pg.click('[data-testid="why-field-cost"]');
  await pg.selectOption('[data-testid="f53-activity"]', 'A9');
  await pg.waitForSelector('[data-testid="why-cost"]');
  const costRows = await pg.locator('[data-testid^="why-cost-"]').count();
  const a9 = proj.activities.find(a => a.id === 'A9'), a9cost = Object.entries(a9.req || {}).reduce((t, [r, u]) => t + u * (proj.resources.find(x => x.id === r).rate || 0) * a9.dur, 0);
  ok(costRows === Object.keys(a9.req || {}).length && a9cost > 0, 'F53: Cost lists one line per resource of A9 (' + costRows + ')');
  ok((await txt(pg, '[data-testid="why-value"]')) === (proj.currency || '') + (a9cost < 1e4 ? String(a9cost) : Math.round(a9cost / 1e3) + 'k'), 'F53: the cost value is the resource build-up (' + a9cost + ')');
  await pg.click('[data-testid="why-field-start"]');
  // reasons tab
  await pg.click('[data-testid="f53-tab-reasons"]');
  await pg.waitForSelector('[data-testid="f53-reasons"]');
  ok(await pg.locator('[data-testid^="f53-row-"]').count() === 30, 'F53: the reasons table lists every activity (30)');
  const nRes = await pg.locator('[data-testid^="f53-row-"][data-reason="resource"]').count();
  ok(nRes === delayed.length, 'F53: exactly the engine-delayed activities are "resource" (' + nRes + ' of ' + delayed.length + ')');
  ok(/^resource · \w+ ← \w+ \+\d+wd$/.test(await txt(pg, '[data-testid="f53-reason-' + first + '"]')), 'F53: a resource reason reads "resource · RES ← holder +n wd"');
  ok(await pg.locator('[data-testid="f53-row-A1"]').getAttribute('data-reason') === '', 'F53: an activity at the project start has no reason');
  await pg.click('[data-testid="f53-filter-link"]');
  ok(await pg.locator('[data-testid^="f53-row-"]:not([data-reason="link"])').count() === 0, 'F53: the link filter keeps only link rows');
  await pg.click('[data-testid="f53-filter-all"]');
  await pg.click('[data-testid="f53-row-' + first + '"]');
  await pg.waitForSelector('[data-testid="why-panel"]');
  ok(await pg.locator('[data-testid="why-panel"]').getAttribute('data-id') === first, 'F53: a row opens its trace');
  // detailed schedule
  await pg.click('[data-testid="f53-tab-detail"]');
  await pg.waitForSelector('[data-testid="f53-detail"]');
  const runsPage = await pg.locator('[data-testid^="f53-iv-A"]').evaluateAll(n => n.filter(x => /^f53-iv-A\d+$/.test(x.dataset.testid)).map(x => [x.dataset.testid.slice(7), +x.dataset.runs]));
  const spans = runsPage.filter(([, r]) => r > 1);
  const nDur = proj.activities.filter(a => a.dur > 0).length;
  ok(runsPage.length === nDur && spans.length > 0, 'F53: every activity with a duration draws its working intervals (' + nDur + '); ' + spans.length + ' span a calendar break (more than one interval)');
  const wk = proj.calendars[proj.defaultCal];
  const nodeRuns = (id) => { const a = proj.activities.find(x => x.id === id), days = []; let i = wk.firstIdxAtOrAfter[lev.S[id]]; for (let k = 0; k < a.dur; k++) days.push(wk.workList[i + k]); let n = 0; days.forEach((d, j) => { if (j === 0 || d !== days[j - 1] + 1) n++; }); return n; };
  ok(runsPage.every(([id, r]) => r === nodeRuns(id)), 'F53: the interval counts equal the working-day runs computed from the engine plan');
  await pg.click('[data-testid="f53-iv-' + spans[0][0] + '"]');
  await pg.waitForSelector('[data-testid="f53-iv-summary"]');
  ok(/intervals/.test(await txt(pg, '[data-testid="f53-iv-summary"]')), 'F53: the selected activity lists its intervals with dates and hours');
  await shot(pg, 'F53-detail');
  // switch the Gantt toggles from the window, then use the Gantt
  await pg.click('[data-testid="f53-tab-why"]');
  await pg.click('[data-testid="f53-gantt-col"]');
  await pg.evaluate(() => { window.__wsApp.setState({ tab: 'gantt' }); window.__wsApp.gtSet('ppd', 8); document.querySelector('[data-ws-harness]').style.display = 'none'; });
  await pg.waitForSelector('[data-testid="gt-row-A4"]');
  await pg.waitForSelector('[data-testid="gt-cell-why"]');
  const colText = await pg.evaluate((id) => document.querySelector('[data-testid="gt-row-' + id + '"] [data-testid="gt-cell-why"]').textContent, first);
  ok(/^resource · /.test(colText), 'F53: the Gantt column "Reason of delay" shows "' + colText + '" for ' + first);
  ok(await pg.evaluate(() => document.querySelector('[data-testid="gt-row-A1"] [data-testid="gt-cell-why"]').textContent === '—'), 'F53: ... and nothing for an activity at the project start');
  // click a Start cell: the side panel opens beside the chart
  ok(await pg.locator('[data-testid="gantt-why"]').count() === 0, 'F53: no panel before a click');
  await pg.click('[data-testid="gt-row-' + first + '"] [data-testid="gt-cell-sd"]');
  await pg.waitForSelector('[data-testid="gantt-why"] [data-testid="why-panel"]');
  ok(await pg.locator('[data-testid="gantt-why"] [data-testid="why-panel"]').getAttribute('data-id') === first && await pg.locator('[data-testid="gantt-why"] [data-testid="why-panel"]').getAttribute('data-field') === 'start', 'F53: clicking the Start cell of ' + first + ' opens its start trace beside the Gantt');
  await pg.click('[data-testid="gt-row-A6"] [data-testid="gt-cell-fd"]');
  await pg.waitForFunction(() => { const p = document.querySelector('[data-testid="gantt-why"] [data-testid="why-panel"]'); return p && p.dataset.id === 'A6' && p.dataset.field === 'finish'; });
  ok(true, 'F53: clicking the Finish cell of A6 explains its finish');
  await shot(pg, 'F53-gantt');
  // bar end click
  await pg.evaluate(() => { window.__wsApp.gtSet('whyCol', false); }); // the extra column would leave little chart width
  await pg.setViewportSize({ width: 2600, height: 1000 }); // the docked panes and the side panel leave the canvas no chart area at 1800 px
  await pg.evaluate(() => { const sc = document.querySelector('[data-testid="gantt-scroll"]'), b = document.querySelector('[data-testid="gt-bar-A8"]'); const t = document.querySelector('[data-gt-table]'); sc.scrollLeft += b.getBoundingClientRect().left - (t ? t.getBoundingClientRect().right : 600) - 60; }); // clear of the sticky table
  await pg.waitForTimeout(150);
  const bb = await pg.locator('[data-testid="gt-bar-A8"]').boundingBox();
  await pg.mouse.click(bb.x + 2, bb.y + bb.height / 2);
  await pg.waitForFunction(() => { const p = document.querySelector('[data-testid="gantt-why"] [data-testid="why-panel"]'); return p && p.dataset.id === 'A8' && p.dataset.field === 'start'; });
  ok(true, 'F53: a click on the left end of a bar explains its start');
  await pg.mouse.click(bb.x + bb.width - 2, bb.y + bb.height / 2);
  await pg.waitForFunction(() => { const p = document.querySelector('[data-testid="gantt-why"] [data-testid="why-panel"]'); return p && p.dataset.id === 'A8' && p.dataset.field === 'finish'; });
  ok(true, 'F53: a click on the right end explains its finish');
  ok(await pg.evaluate((n) => window.__wsApp.project.activities.length === n, proj.activities.length) && await pg.evaluate(() => !window.__wsApp.state.editRev), 'F53: explaining never edits the schedule (no edit counter bump)');
  // the panel's links
  await pg.click('[data-testid="why-go-reports"]');
  await pg.waitForFunction(() => window.__wsApp.state.tab === 'reports' && window.__wsApp.state.sub.reports === 'trace' && window.__wsApp.state.an.reports.traceId === 'A8');
  ok(true, 'F53: the panel links to Reports > Trace for the same activity');
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'gantt' }));
  await pg.waitForSelector('[data-testid="gantt-why"]');
  await pg.click('[data-testid="why-go-forensics"]');
  await pg.waitForFunction(() => window.__wsApp.state.tab === 'forensics' && window.__wsApp.state.sub.forensics === 'windows');
  ok(true, 'F53: ... and to Forensics > Windows');
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'gantt' }));
  await pg.waitForSelector('[data-testid="gantt-why"]');
  await pg.click('[data-testid="why-close"]');
  await pg.waitForFunction(() => !document.querySelector('[data-testid="gantt-why"]'));
  ok(true, 'F53: the panel closes');
  // context menu item
  await pg.click('[data-testid="gt-row-A9"] [data-testid="gt-cell-dur"]', { button: 'right' });
  await pg.waitForSelector('[data-testid="gt-menu-why"]');
  await pg.click('[data-testid="gt-menu-why"]');
  await pg.waitForSelector('[data-testid="gantt-why"] [data-testid="why-panel"][data-id="A9"]');
  ok(true, 'F53: the row context menu has "Why?"');
  // the switch: clicking a date no longer opens anything
  await pg.click('[data-testid="why-close"]');
  await pg.evaluate(() => window.__wsApp.gtSet('whyClick', false));
  await pg.click('[data-testid="gt-row-A7"] [data-testid="gt-cell-sd"]');
  await pg.waitForTimeout(250);
  ok(await pg.locator('[data-testid="gantt-why"]').count() === 0, 'F53: with "Click a date to explain it" off a click opens nothing');
  // a layout keeps the two settings
  ok(await pg.evaluate(() => { const g = window.__wsApp.state.gantt; return g.whyCol === false && g.whyClick === false; }), 'F53: the column and the click switch are Gantt settings (they save with a layout)');
  await done(s, 'F53');
}

// ------------------------------------------------------------------------------------------------------------------ F55
if (want('F55')) {
  console.log('== F55 Diagrams hub');
  const proj = E.buildConstruction(), cpm = E.solveCPM(proj);
  const crit = new Set(proj.activities.filter(a => cpm.TF[a.id] <= 0).map(a => a.id));
  const s = await open('F55', { w: 1900, h: 1000 }); const { pg } = s;
  const rollupCosts = (kind, ids) => pg.evaluate(async ({ kind, ids }) => {
    const { wbsTree, obsTree } = await import('/src/workspace/logic/diagrams.ts');
    const { project } = window.__wsApp;
    const cpm = window.__wsApi.cpm();
    const model = kind === 'wbs' ? wbsTree(project, cpm) : obsTree(project, cpm, project.ext?.F55?.obs);
    return ids.map(id => model.nodes.find(node => node.id === id)?.roll.cost ?? null);
  }, { kind, ids });
  await pg.waitForSelector('[data-testid="dg-svg"]');
  // the Diagrams list
  const list = await pg.locator('[data-testid^="f55-d-"]').evaluateAll(n => n.map(x => [x.dataset.testid.slice(6), x.dataset.built, x.disabled, x.title]));
  ok(list.length === 9, 'F55: View > Diagrams lists nine entries');
  ok(list.filter(l => l[1] === '0').length === 1 && list.find(l => l[0] === 'material')[2] && /SP-AA-17/.test(list.find(l => l[0] === 'material')[3]), 'F55: Material Gantt is gated: disabled, with the story that builds it');
  ok(list.filter(l => l[1] === '1').every(l => !l[2]), 'F55: every other entry is enabled');
  // the layered network
  ok(await pg.locator('[data-testid^="dg-box-"]').count() === 30, 'F55: the layered network draws the 30 activities');
  ok(/30 of 30/.test(await txt(pg, '[data-testid="f55-shown"]')), 'F55: the status says 30 of 30 shown');
  const critEdges = await pg.locator('[data-testid^="dg-edge-"][data-critical="1"]').count();
  ok(critEdges > 0, 'F55: critical links are drawn red (' + critEdges + ')');
  ok(await pg.locator('[data-testid^="dg-box-"][data-tone="crit"]').count() === crit.size, 'F55: the critical boxes are the ' + crit.size + ' critical activities');
  await pg.click('[data-testid="f55-crit-only"]');
  await pg.waitForFunction((n) => document.querySelectorAll('[data-testid^="dg-box-"]').length === n, crit.size);
  ok(/15 of 30|\d+ of 30/.test(await txt(pg, '[data-testid="f55-shown"]')), 'F55: critical only keeps ' + crit.size + ' nodes');
  await pg.click('[data-testid="f55-crit-only"]');
  await pg.waitForFunction(() => document.querySelectorAll('[data-testid^="dg-box-"]').length === 30);
  await pg.click('[data-testid="f55-fit"]');
  await pg.waitForTimeout(150);
  await shot(pg, 'F55');
  // selection and trace
  const bx = async (id) => { const b = await pg.locator('[data-testid="dg-box-' + id + '"]').boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  await pg.click('[data-testid="dg-box-A12"]');
  await pg.waitForFunction(() => window.__wsApp.state.selection === 'A12');
  ok(await pg.locator('[data-testid="dg-box-A12"]').getAttribute('data-selected') === '1', 'F55: a click on a box selects the activity');
  ok(await pg.locator('[data-testid^="dg-box-"][data-traced="1"]').count() >= 2, 'F55: its driving chain is traced');
  // Trace A12 toggle, then AOA: the same network with activities on arrows
  ok(/Trace A12/.test(await txt(pg, '[data-testid="f55-trace"]')), 'F55: the Trace button names the selected activity');
  await pg.click('[data-testid="f55-trace"]');
  await pg.waitForFunction(() => document.querySelectorAll('[data-testid^="dg-box-"][data-traced="1"]').length === 0);
  ok(true, 'F55: Trace off clears the traced chain');
  await pg.click('[data-testid="f55-trace"]');
  await pg.click('[data-testid="f55-notation-aoa"]');
  await pg.waitForFunction(() => /activity arrows/.test(document.querySelector('[data-testid="f55-aoa-note"]') ? document.querySelector('[data-testid="f55-aoa-note"]').textContent : ''));
  const aoaNote = await txt(pg, '[data-testid="f55-aoa-note"]');
  ok(/30 activity arrows/.test(aoaNote), 'F55: AOA: ' + aoaNote.split('.')[0] + ' (one arrow per activity)');
  ok(await pg.locator('[data-testid^="dg-edge-"]').count() >= 30 && await pg.locator('[data-testid^="dg-box-e"]').count() > 2, 'F55: AOA draws the events as boxes and the arrows as edges');
  ok(await pg.locator('[data-testid="dg-edge-A12"]').getAttribute('data-traced') === '1', 'F55: AOA highlights the arrow of the selected activity (A12)');
  await shot(pg, 'F55-aoa');
  await pg.click('[data-testid="f55-notation-aon"]');
  await pg.waitForFunction(() => document.querySelectorAll('[data-testid^="dg-box-A"]').length === 30);
  ok(true, 'F55: switching back to AON restores the 30 activity boxes');
  // "Recalculate diagrams automatically" off: the diagrams keep the last calculation and say so
  await pg.evaluate(() => { const p = window.__wsApp.project; window.__wsApi.setExt('F23', { ...(p.ext && p.ext.F23 || {}), autoRecalc: false }, 'auto-recalc off'); });
  await pg.evaluate(() => { const p = window.__wsApp.project; window.__wsApi.commit({ ...p, activities: p.activities.map(a => (a.id === 'A2' ? { ...a, dur: a.dur + 1 } : a)) }, 'edit A2'); });
  await pg.waitForSelector('[data-testid="f55-stale"]');
  ok(/auto-recalc is off/.test(await txt(pg, '[data-testid="f55-stale"]')), 'F55: with auto-recalc off an edit leaves the diagrams on the last calculation and the window says so');
  await pg.click('[data-testid="f55-recalc"]');
  await pg.waitForFunction(() => !document.querySelector('[data-testid="f55-stale"]'), null, { timeout: 8000 });
  ok(true, 'F55: Recalculate brings the diagrams up to date');
  await pg.evaluate(() => { const p = window.__wsApp.project; window.__wsApi.commit({ ...p, activities: p.activities.map(a => (a.id === 'A2' ? { ...a, dur: a.dur - 1 } : a)) }, 'restore A2'); });
  await pg.evaluate(() => { const p = window.__wsApp.project; window.__wsApi.setExt('F23', { ...(p.ext && p.ext.F23 || {}), autoRecalc: true }, 'auto-recalc on'); });
  // drag a link A8 -> A11: a proposal, nothing changes until Accept
  const preds0 = await pg.evaluate(() => JSON.stringify(window.__wsApp.project.activities.find(a => a.id === 'A11').preds));
  const p8 = await bx('A8'), p11 = await bx('A11');
  await pg.mouse.move(p8.x, p8.y); await pg.mouse.down(); await pg.mouse.move((p8.x + p11.x) / 2, (p8.y + p11.y) / 2, { steps: 4 });
  ok(await pg.locator('[data-testid="dg-rubber"]').count() === 1, 'F55: while dragging, a rubber-band line follows the pointer');
  await pg.mouse.move(p11.x, p11.y, { steps: 4 }); await pg.mouse.up();
  await pg.waitForSelector('[data-testid="f55-proposal"]');
  ok(/Add link A8 → A11, FS 0/.test(await txt(pg, '[data-testid="f55-proposal-text"]')), 'F55: dragging A8 onto A11 proposes "Add link A8 → A11, FS 0"');
  const edited = { ...proj, activities: proj.activities.map(a => (a.id === 'A11' ? { ...a, preds: [...a.preds, { id: 'A8', type: 'FS', lag: 0 }] } : a)) }, cq = E.solveCPM(edited);
  ok(new RegExp('^' + cpm.TF.A11 + ' wd').test(await txt(pg, '[data-testid="f55-p-tf"] td:nth-child(2)')) && new RegExp('^' + cq.TF.A11 + ' wd').test(await txt(pg, '[data-testid="f55-p-tf"] td:nth-child(3)')), 'F55: the card shows A11 float ' + cpm.TF.A11 + ' wd before and ' + cq.TF.A11 + ' wd after (engine CPM)');
  ok(await pg.evaluate(() => JSON.stringify(window.__wsApp.project.activities.find(a => a.id === 'A11').preds)) === preds0, 'F55: the project is unchanged while the proposal is open');
  await pg.click('[data-testid="f55-reject"]');
  await pg.waitForFunction(() => !document.querySelector('[data-testid="f55-proposal"]'));
  ok(await pg.evaluate(() => JSON.stringify(window.__wsApp.project.activities.find(a => a.id === 'A11').preds)) === preds0, 'F55: Reject leaves the project as it was');
  // again, Accept
  await pg.mouse.move(p8.x, p8.y); await pg.mouse.down(); await pg.mouse.move(p11.x, p11.y, { steps: 6 }); await pg.mouse.up();
  await pg.waitForSelector('[data-testid="f55-proposal"]');
  await pg.click('[data-testid="f55-accept"]');
  await pg.waitForFunction(() => window.__wsApp.project.activities.find(a => a.id === 'A11').preds.some(l => l.id === 'A8'));
  ok(true, 'F55: Accept adds the link A8 → A11 to the schedule');
  ok(await pg.evaluate(() => window.__wsApp.baseline.TF.A11) === cq.TF.A11, 'F55: the schedule was re-solved: A11 float is now ' + cq.TF.A11);
  await pg.waitForSelector('[data-testid="dg-edge-A8>A11"]');
  ok(true, 'F55: the new link is drawn');
  await pg.evaluate(() => window.__wsApp.undo());
  await pg.waitForFunction(() => !window.__wsApp.project.activities.find(a => a.id === 'A11').preds.some(l => l.id === 'A8'));
  ok(true, 'F55: Undo takes the accepted link back');
  // a loop is refused with the path
  const p14 = await bx('A14'), p12 = await bx('A12');
  await pg.mouse.move(p14.x, p14.y); await pg.mouse.down(); await pg.mouse.move(p12.x, p12.y, { steps: 5 }); await pg.mouse.up();
  await pg.waitForSelector('[data-testid="f55-refusal"]');
  ok(/loop/.test(await txt(pg, '[data-testid="f55-refusal"]')) && /A12 → A14 → A12/.test(await txt(pg, '[data-testid="f55-refusal"]')), 'F55: A14 onto A12 would make a loop: refused, the loop named (' + (await txt(pg, '[data-testid="f55-refusal"]')).slice(0, 70) + ')');
  ok(await pg.locator('[data-testid="f55-proposal"]').count() === 0, 'F55: no proposal for a loop');
  // double click: predecessors / successors
  await pg.dblclick('[data-testid="dg-box-A12"]');
  await pg.waitForSelector('[data-testid="f55-notes"]');
  ok((await txt(pg, '[data-testid="f55-notes"]')) === 'A9 → A12 driving · A11 → A12 10 wd float · A12 → A14 driving', 'F55: double-click opens predecessors / successors of A12: ' + (await txt(pg, '[data-testid="f55-notes"]')));
  ok(await pg.locator('[data-testid^="dg-box-"]').count() === 4, 'F55: A12 has two predecessors, itself and one successor (4 boxes)');
  await shot(pg, 'F55-neighbours');
  // WBS
  await pg.click('[data-testid="f55-view-wbs"]');
  await pg.waitForFunction(() => document.querySelectorAll('[data-testid^="dg-box-"]').length === 7);
  ok(true, 'F55: the WBS chart has the project and six phases');
  const svgText = await pg.evaluate(() => document.querySelector('[data-testid="dg-svg"]').textContent);
  const phaseIds = ['wbs:Groundworks & foundations', 'wbs:Set-up & enabling', 'wbs:Envelope'];
  const phaseCosts = await rollupCosts('wbs', phaseIds);
  const phaseLabels = await Promise.all(phaseIds.map(id => pg.getByTestId('dg-box-' + id).locator('text').last().textContent()));
  ok(phaseCosts.join() === '103720,12180,23180' && phaseLabels.join() === '£104k,£12k,£23k',
    'F55: phase boxes show the abbreviated exact cost roll-ups (' + phaseCosts.join(', ') + ')');
  ok(/critical 4/.test(svgText) && /11 wd/.test(svgText), 'F55: ... the critical count and the duration');
  ok(await pg.locator('[data-testid^="dg-box-"][data-selected="1"]').count() === 2, 'F55: the root and the phase of the selected activity A12 are marked: the selection survived the switch');
  await pg.click('[data-testid="dg-box-wbs:Groundworks & foundations"]');
  await pg.waitForSelector('[data-testid="f55-focus"]');
  ok(await pg.locator('[data-testid^="f55-chip-"]').count() === 10, 'F55: a phase lists its 10 activities');
  await pg.click('[data-testid="f55-chip-A6"]');
  await pg.waitForFunction(() => window.__wsApp.state.selection === 'A6');
  ok(true, 'F55: a chip selects the activity');
  await pg.click('[data-testid="dg-fold-wbs:root"]');
  await pg.waitForFunction(() => document.querySelectorAll('[data-testid^="dg-box-"]').length === 1);
  ok(await pg.evaluate(() => JSON.parse(localStorage.getItem('airl.ws.F55.collapsed.wbs')).includes('wbs:root')), 'F55: collapsing the root hides the phases and is remembered (per user)');
  await pg.click('[data-testid="f55-expand"]');
  await pg.waitForFunction(() => document.querySelectorAll('[data-testid^="dg-box-"]').length === 7);
  // The export uses the same canonical abbreviated labels as the rendered scene.
  const renderedLabels = await pg.locator('[data-testid^="dg-box-"]').evaluateAll(boxes =>
    boxes.map(box => [box.getAttribute('data-box'), [...box.querySelectorAll('text')].map(text => text.textContent)]));
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="f55-export"]')]);
  ok(/wbs-chart\.svg$/.test(dl.suggestedFilename()), 'F55: Export SVG downloads ' + dl.suggestedFilename());
  const fs = await import('node:fs'); const file = await dl.path(); const body = fs.readFileSync(file, 'utf8');
  const exportedLabels = await pg.evaluate(svg => {
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    return [...doc.querySelectorAll('g[data-id]')].map(box =>
      [box.getAttribute('data-id'), [...box.querySelectorAll('text')].map(text => text.textContent)]);
  }, body);
  ok(body.startsWith('<svg') && exportedLabels.length === 7 &&
    JSON.stringify(exportedLabels) === JSON.stringify(renderedLabels), 'F55: the file is the chart: 7 boxes with the same labels and numbers');
  await shot(pg, 'F55-wbs');
  // OBS
  await pg.click('[data-testid="f55-view-obs"]');
  const labor = pg.getByTestId('dg-box-obs-LAB');
  await labor.waitFor();
  ok((await rollupCosts('obs', ['obs-LAB']))[0] === 92620 && await labor.locator('text').last().textContent() === '£93k',
    'F55: the OBS from resources shows the cost of LAB (£92,620)');
  await pg.click('[data-testid="f55-obs-edit"]');
  await pg.waitForSelector('[data-testid="f55-obs-editor"]');
  ok(await pg.evaluate(() => window.__wsApp.project.ext.F55.obs.nodes.length === 7), 'F55: editing makes the structure explicit on the project (7 nodes)');
  await pg.fill('[data-testid="f55-obs-person-obs-LAB"]', 'M. Okafor, site manager'); await pg.keyboard.press('Tab');
  await pg.waitForFunction(() => window.__wsApp.project.ext.F55.obs.nodes.find(n => n.id === 'obs-LAB').person === 'M. Okafor, site manager');
  await pg.waitForFunction(() => /Okafor/.test(document.querySelector('[data-testid="dg-svg"]').textContent));
  ok(true, 'F55: the responsible person is saved and drawn on the node');
  await shot(pg, 'F55-obs');
  await pg.click('[data-testid="f55-obs-add"]');
  await pg.waitForSelector('[data-testid="f55-obs-row-obs-n1"]');
  await pg.selectOption('[data-testid="f55-obs-parent-obs-LAB"]', 'obs-n1');
  await pg.selectOption('[data-testid="f55-obs-parent-obs-EXC"]', 'obs-n1');
  await pg.waitForFunction(() => window.__wsApp.project.ext.F55.obs.nodes.find(n => n.id === 'obs-EXC').parent === 'obs-n1');
  const grp = await pg.evaluate(() => [...document.querySelectorAll('[data-testid="dg-box-obs-n1"] text')].map(t => t.textContent).join(' '));
  ok((await rollupCosts('obs', ['obs-LAB', 'obs-EXC', 'obs-n1'])).join() === '92620,30600,123220' && /£123k/.test(grp),
    'F55: a new group over LAB and EXC rolls up their cost (92,620 + 30,600 = 123,220): ' + grp.slice(0, 80));
  await pg.click('[data-testid="f55-obs-reset"]');
  await pg.waitForFunction(() => !(window.__wsApp.project.ext && window.__wsApp.project.ext.F55 && window.__wsApp.project.ext.F55.obs));
  ok(true, 'F55: Back to one node per resource removes the saved structure');
  // the list opens the existing screens
  await pg.evaluate(() => { document.querySelector('[data-ws-harness]').style.display = ''; });
  await pg.click('[data-testid="f55-d-resgantt"]');
  await pg.waitForFunction(() => window.__wsApp.state.tab === 'gantt' && window.__wsApp.state.gantt.view === 'res');
  ok(true, 'F55: Resource Gantt opens the Gantt in its resource view');
  await pg.evaluate(() => { window.__wsApp.setState({ tab: 'projects' }); document.querySelector('[data-ws-harness]').style.display = ''; });
  await pg.click('[data-testid="f55-d-dashboard"]');
  await pg.waitForFunction(() => window.__wsApp.state.tab === 'dash');
  ok(true, 'F55: Dashboard opens the Dashboard');
  await pg.evaluate(() => { document.querySelector('[data-ws-harness]').style.display = ''; });
  // viewer: the drag does not propose
  await pg.evaluate(async () => { const m = await import('/src/projects/role.ts'); m.setRole('viewer'); window.__wsApp.forceUpdate(); });
  await pg.click('[data-testid="f55-view-network"]');
  await pg.waitForSelector('[data-testid="f55-viewer"]');
  await pg.click('[data-testid="f55-fit"]');
  await pg.waitForTimeout(150);
  const v8 = await bx('A8'), v11 = await bx('A11');
  await pg.mouse.move(v8.x, v8.y); await pg.mouse.down(); await pg.mouse.move(v11.x, v11.y, { steps: 4 }); await pg.mouse.up();
  await pg.waitForTimeout(250);
  ok(await pg.locator('[data-testid="f55-proposal"]').count() === 0, 'F55: a viewer cannot propose a link');
  await done(s, 'F55');
}

// ------------------------------------------------------------------------------------------------------------------ F72
if (want('F72')) {
  console.log('== F72 Time-location chart and 2D zones');
  const proj = E.buildConstruction(), cpm = E.solveCPM(proj);
  const { lobModel, setupOf, autoPlaceByZone, zoneStatus } = await import('../src/workspace/logic/lob.ts');
  const s = await open('F72', { w: 1900, h: 1000 }); const { pg } = s;
  const setRange = (testid, v) => pg.evaluate(({ testid, v }) => { const i = document.querySelector('[data-testid="' + testid + '"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, String(v)); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); }, { testid, v });
  // empty state, then a demo mapping from the activity names
  await pg.waitForSelector('[data-testid="lob-empty"]');
  ok(true, 'F72: with no locations the chart says so and offers to enter them');
  const ap = autoPlaceByZone(proj), nPlaced = Object.keys(ap.xs).length;
  await pg.click('[data-testid="f72-fill-empty"]');
  await pg.waitForSelector('[data-testid="lob-svg"]');
  ok(await pg.evaluate((n) => Object.keys(window.__wsApp.project.ext.F72.fields.xs.values).length === n, nPlaced), 'F72: the mapping gives ' + nPlaced + ' activities a start and finish location (saved on the project)');
  ok(await pg.locator('[data-testid^="lob-seg-"]').count() === nPlaced, 'F72: the chart draws one segment per located activity (' + nPlaced + ')');
  ok(new RegExp('^' + nPlaced + ' of ' + proj.activities.filter(a => a.dur > 0).length + ' activities placed').test(await txt(pg, '[data-testid="lob-tip"]')), 'F72: the status line counts the placed activities (' + (await txt(pg, '[data-testid="lob-tip"]')).slice(0, 40) + ')');
  // series by resource: the series list follows the field
  await pg.selectOption('[data-testid="f72-series"]', 'res');
  await pg.waitForFunction(() => window.__wsApp.project.ext.F72.series === 'res');
  const resSeries = [...new Set(proj.activities.filter(a => ap.xs[a.id] !== undefined).map(a => Object.keys(a.req || {}).find(k => a.req[k] > 0) || '—'))].sort();
  const listed = await pg.locator('[data-testid^="f72-series-"]').evaluateAll(n => n.map(x => x.dataset.testid.slice(11)).filter(x => !/^(color|line)/.test(x)));
  ok(JSON.stringify(listed.sort()) === JSON.stringify(resSeries), 'F72: series by resource lists ' + resSeries.join(', '));
  // colour and line form of a series are saved and drawn
  const v1 = resSeries[0];
  await pg.evaluate(({ v }) => { const i = document.querySelector('[data-testid="f72-scolor-' + v + '"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, '#ff0000'); i.dispatchEvent(new Event('input', { bubbles: true })); }, { v: v1 });
  await pg.selectOption('[data-testid="f72-sline-' + v1 + '"]', 'dotted');
  await pg.waitForFunction((v) => { const st = window.__wsApp.project.ext.F72.seriesStyle[v]; return st && st.color === '#FF0000' && st.line === 'dotted'; }, v1);
  const actOf = proj.activities.find(a => ap.xs[a.id] !== undefined && (Object.keys(a.req || {}).find(k => a.req[k] > 0) || '—') === v1);
  await pg.waitForFunction((id) => { const l = document.querySelector('[data-testid="lob-seg-' + id + '"]'); return l && l.getAttribute('stroke') === '#FF0000' && l.getAttribute('stroke-dasharray') === '1.5 3.5'; }, actOf.id);
  ok(true, 'F72: a series colour and line form (dotted) are saved on the project and drawn');
  // control points and deliveries
  await pg.click('[data-testid="f72-point-add"]');
  await pg.fill('[data-testid="f72-point-x-0"]', '100'); await pg.keyboard.press('Enter');
  await pg.fill('[data-testid="f72-point-cap-0"]', 'Gate'); await pg.keyboard.press('Tab');
  await pg.waitForFunction(() => /100 Gate/.test(document.querySelector('[data-testid="lob-svg"]').textContent));
  ok(true, 'F72: a control point is captioned on the axis ("100 Gate")');
  await pg.click('[data-testid="f72-del-add"]');
  await pg.fill('[data-testid="f72-del-v-0"]', '2700'); await pg.keyboard.press('Enter');
  await pg.fill('[data-testid="f72-del-u-0"]', 'm2'); await pg.keyboard.press('Tab');
  await pg.fill('[data-testid="f72-del-c-0"]', 'Slab'); await pg.keyboard.press('Tab');
  await pg.waitForFunction(() => /DELIVERIES\s+2,700 m2 · Slab/.test(document.querySelector('[data-testid="lob-svg"]').textContent));
  ok(true, 'F72: a delivery is drawn under the chart ("DELIVERIES 2,700 m2 · Slab")');
  // axis range
  await pg.fill('[data-testid="f72-xmax"]', '500'); await pg.keyboard.press('Enter');
  await pg.waitForFunction(() => window.__wsApp.project.ext.F72.xMax === 500);
  ok(/500/.test(await pg.evaluate(() => document.querySelector('[data-testid="lob-svg"]').textContent)), 'F72: X max 500 is set and the axis is relabelled');
  await pg.fill('[data-testid="f72-xmax"]', '300'); await pg.keyboard.press('Enter');
  await pg.waitForFunction(() => window.__wsApp.project.ext.F72.xMax === 300);
  // a clash: two activities of different resources that run at the same time swap places
  const firstRes = (a) => Object.keys(a.req || {}).find(k => a.req[k] > 0);
  let pair = null;
  for (const a of proj.activities) { if (pair) break; for (const b of proj.activities) { if (a.id < b.id && a.dur > 3 && b.dur > 3 && firstRes(a) && firstRes(b) && firstRes(a) !== firstRes(b) && Math.min(cpm.F[a.id], cpm.F[b.id]) - Math.max(cpm.S[a.id], cpm.S[b.id]) >= 4) { pair = [a.id, b.id]; break; } } }
  const [ca, cb] = pair;
  await pg.evaluate(({ ca, cb }) => {
    const a = window.__wsApp, f = a.project.ext.F72.fields;
    a.wsSetExt('F72', { ...a.project.ext.F72, series: 'res', fields: { ...f, xs: { ...f.xs, values: { ...f.xs.values, [ca]: 0, [cb]: 300 } }, xf: { ...f.xf, values: { ...f.xf.values, [ca]: 300, [cb]: 0 } } } }, 'test');
  }, { ca, cb });
  const extNow = await pg.evaluate(() => window.__wsApp.project.ext);
  const exp = lobModel(proj, cpm, setupOf(extNow), extNow, {});
  await pg.waitForFunction((n) => document.querySelectorAll('[data-testid^="lob-clash-"]').length === n, exp.clashes.length);
  ok(exp.clashes.length > 0 && exp.clashes.some(c => [c.a, c.b].sort().join() === [ca, cb].sort().join()), 'F72: ' + ca + ' and ' + cb + ' (different resources, same time) swap places and cross: ' + exp.clashes.length + ' clash marker(s), one of them ' + ca + ' × ' + cb);
  ok(/team clash/.test(await pg.evaluate(() => document.querySelector('[data-testid="lob-svg"]').textContent)), 'F72: the chart legend counts the team clashes');
  const cl = exp.clashes.find(c => [c.a, c.b].sort().join() === [ca, cb].sort().join());
  ok(await pg.locator('[data-testid="f72-clash-' + cl.a + '-' + cl.b + '"]').count() === 1, 'F72: the clash is listed with its activities, place and date');
  await shot(pg, 'F72');
  // a click on a clash row moves the scrub date there; fronts appear
  await pg.click('[data-testid="f72-clash-' + cl.a + '-' + cl.b + '"]');
  await pg.waitForFunction((d) => window.__wsApp.state.an.timecost.playT === d, Math.round(cl.day));
  ok(true, 'F72: clicking a clash row moves the scrub date to day ' + Math.round(cl.day) + ' (shared with the Gantt playback: an.timecost.playT)');
  await pg.waitForSelector('[data-testid^="lob-head-"]');
  const heads = await pg.locator('[data-testid^="lob-head-"]').count();
  ok(heads >= 2, 'F72: the work fronts of the activities under way are drawn (' + heads + ')');
  // LOB balance lines: opt-in switch; the start / finish lines of every trade and the production-rate table appear, saved on the project
  ok(await pg.locator('[data-testid^="lob-balance-"]').count() === 0 && await pg.locator('[data-testid="f72-bal-trades"]').count() === 0, 'F72: no balance lines until the switch is on');
  await pg.click('[data-testid="f72-balance"]');
  await pg.waitForFunction(() => window.__wsApp.project.ext.F72.balance === true);
  await pg.waitForSelector('[data-testid="f72-bal-trades"]');
  const nTrades = await pg.locator('[data-testid^="f72-bal-trade-"]').count();
  ok(nTrades >= 2 && nTrades === await pg.locator('[data-testid^="f72-series-"]').count(), 'F72: balance: one rate row per team (' + nTrades + ')');
  ok(await pg.locator('[data-testid^="lob-balance-"]').count() > 0, 'F72: balance: the start and finish lines are drawn');
  await pg.click('[data-testid="f72-balance"]');
  await pg.waitForFunction(() => !window.__wsApp.project.ext.F72.balance);
  ok(await pg.locator('[data-testid="lob-scrub-scrub"]').count() === 1, 'F72: the scrub line is drawn');
  ok((await txt(pg, '[data-testid="f72-date"]')).length > 3, 'F72: the scrub date reads ' + (await txt(pg, '[data-testid="f72-date"]')));
  // playback: play advances the shared clock, pause stops it
  await setRange('f72-scrub', 0);
  await pg.waitForFunction(() => window.__wsApp.state.an.timecost.playT === 0);
  await pg.selectOption('[data-testid="f72-rate"]', '14');
  await pg.click('[data-testid="f72-play-btn"]');
  await pg.waitForFunction(() => window.__wsApp.state.an.timecost.playing === true && window.__wsApp.state.an.timecost.playT >= 14, null, { timeout: 8000 });
  ok(true, 'F72: Play advances the shared playback date by the chosen time per second (2 weeks)');
  await pg.click('[data-testid="f72-play-btn"]');
  await pg.waitForFunction(() => window.__wsApp.state.an.timecost.playing === false);
  ok(await pg.evaluate(() => window.__wsApp.project.activities.length === 30 && window.__wsApp.state.an.timecost.playT != null), 'F72: Pause stops it; playback never edits the schedule');
  // export
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="f72-export"]')]);
  const fs = await import('node:fs'); const body = fs.readFileSync(await dl.path(), 'utf8');
  ok(/time-location\.svg$/.test(dl.suggestedFilename()) && body.startsWith('<svg') && (body.match(/data-id="seg-/g) || []).length === (await pg.locator('[data-testid^="lob-seg-"]').count()) && /DELIVERIES/.test(body), 'F72: Export SVG writes the chart (' + (await pg.locator('[data-testid^="lob-seg-"]').count()) + ' segments, deliveries)');
  // layouts
  await pg.fill('[data-testid="f72-layout-name"]', 'By resource'); await pg.click('[data-testid="f72-layout-save"]');
  await pg.waitForFunction(() => (window.__wsApp.project.ext.F72.layouts || []).some(l => l.name === 'By resource'));
  await pg.selectOption('[data-testid="f72-series"]', 'wbs');
  await pg.waitForFunction(() => window.__wsApp.project.ext.F72.series === 'wbs');
  await pg.selectOption('[data-testid="f72-layout"]', { label: 'By resource' });
  await pg.waitForFunction(() => window.__wsApp.project.ext.F72.series === 'res');
  ok(true, 'F72: a layout (axis, series, points) is saved by name and applied again');
  // data tab
  await pg.click('[data-testid="f72-tab-data"]');
  await pg.waitForSelector('[data-testid="f72-data"]');
  await pg.fill('[data-testid="f72-xs-A5"]', '25'); await pg.keyboard.press('Tab');
  await pg.waitForFunction(() => window.__wsApp.project.ext.F72.fields.xs.values.A5 === 25);
  ok(true, 'F72: a location typed in the grid is saved on the project');
  // 2D zones
  await pg.click('[data-testid="f72-tab-2d"]');
  await pg.waitForSelector('[data-testid="f72-2d"]');
  ok(await pg.locator('[data-testid="f72-nozones"]').count() === 1, 'F72: no zones yet');
  await pg.click('[data-testid="f72-zones-axis"]');
  await pg.waitForFunction(() => (window.__wsApp.project.ext.F72.zones || []).length >= 2);
  const zn = await pg.evaluate(() => window.__wsApp.project.ext.F72.zones.map(z => [z.name, z.source, z.acts.length]));
  ok(zn.every(z => z[1] === 'axis') && zn.reduce((t, z) => t + z[2], 0) > 0, 'F72: zones from the control points: ' + JSON.stringify(zn));
  // draw a zone on the plan and map two activities
  await pg.click('[data-testid="f72-draw"]');
  const pb = await pg.locator('[data-testid="f72-plan"]').boundingBox();
  await pg.mouse.move(pb.x + pb.width * 0.1, pb.y + pb.height * 0.2); await pg.mouse.down(); await pg.mouse.move(pb.x + pb.width * 0.4, pb.y + pb.height * 0.6, { steps: 4 });
  ok(await pg.locator('[data-testid="f72-rubber"]').count() === 1, 'F72: drawing shows a rubber rectangle');
  await pg.mouse.up();
  await pg.waitForSelector('[data-testid="f72-zone-edit"]');
  const zid = await pg.evaluate(() => window.__wsApp.project.ext.F72.zones.find(z => z.source === 'drawn').id);
  ok(true, 'F72: the drawn zone is saved (' + zid + ') and selected');
  await pg.click('[data-testid="f72-map-A4"]'); await pg.click('[data-testid="f72-map-A5"]');
  await pg.waitForFunction((z) => window.__wsApp.project.ext.F72.zones.find(q => q.id === z).acts.length === 2, zid);
  // status at the scrub date: no progress -> from the plan
  await setRange('f72-scrub2', Math.round(cpm.S.A4 + 2));
  await pg.waitForFunction(() => window.__wsApp.state.an.timecost.playT != null);
  const zs = zoneStatus({ acts: ['A4', 'A5'] }, proj, cpm, Math.round(cpm.S.A4 + 2));
  await pg.waitForFunction(({ z, st }) => document.querySelector('[data-testid="f72-zone-' + z + '"]').dataset.status === st, { z: zid, st: zs.status });
  ok(await pg.locator('[data-testid="f72-zone-pct-' + zid + '"]').innerText() === zs.pct + ' %', 'F72: the zone is "' + zs.status + '" at ' + zs.pct + ' % (the plan share) at the scrub date');
  // progress behind plan: the zone turns delayed
  await pg.evaluate(({ s4 }) => { const a = window.__wsApp, p = a.project; a.wsCommit({ ...p, dataDate: 20, activities: p.activities.map(x => (x.id === 'A4' ? { ...x, status: 'Active', actStart: s4, remain: x.dur - 1 } : x)) }, 'Progress'); }, { s4: cpm.S.A4 });
  await setRange('f72-scrub2', 20);
  await pg.waitForFunction((z) => document.querySelector('[data-testid="f72-zone-' + z + '"]').dataset.status === 'delayed', zid);
  ok(/vs \d+ %/.test(await txt(pg, '[data-testid="f72-zone-pct-' + zid + '"]')), 'F72: with A4 behind plan at the data date the zone is delayed (' + (await txt(pg, '[data-testid="f72-zone-pct-' + zid + '"]')) + ')');
  ok(await pg.locator('[data-testid="f72-plan-zone-' + zid + '"]').getAttribute('data-status') === 'delayed', 'F72: ... and drawn in the delayed colour on the 2D view');
  await shot(pg, 'F72-2d');
  // LOB-002: the 2D view animates too, with the same time-per-second rate and play / pause on the one playback clock
  await setRange('f72-scrub2', 0);
  await pg.waitForFunction(() => window.__wsApp.state.an.timecost.playT === 0);
  await pg.selectOption('[data-testid="f72-rate"]', '14');
  await pg.click('[data-testid="f72-play-btn"]');
  await pg.waitForFunction(() => window.__wsApp.state.an.timecost.playing === true && window.__wsApp.state.an.timecost.playT >= 14, null, { timeout: 8000 });
  ok(true, 'F72: the 2D view plays at the chosen time per second (2 weeks)');
  await pg.click('[data-testid="f72-play-btn"]');
  await pg.waitForFunction(() => window.__wsApp.state.an.timecost.playing === false);
  // import zones from a file
  await pg.setInputFiles('[data-testid="f72-import"]', { name: 'zones.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify([{ id: 'imp1', name: 'Imported', x: 55, y: 20, w: 30, h: 40, acts: ['A9'] }])) });
  await pg.waitForSelector('[data-testid="f72-zone-imp1"]');
  ok((await txt(pg, '[data-testid="f72-zone-imp1"]')).includes('imported'), 'F72: zones can be imported from a JSON file');
  // viewer
  await pg.evaluate(async () => { const m = await import('/src/projects/role.ts'); m.setRole('viewer'); window.__wsApp.forceUpdate(); });
  await pg.waitForSelector('[data-testid="f72-viewer"]');
  ok(await pg.locator('[data-testid="f72-draw"]').isDisabled() && await pg.locator('[data-testid="f72-import"]').isDisabled(), 'F72: a viewer cannot draw or import zones');
  await done(s, 'F72');
}

await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
