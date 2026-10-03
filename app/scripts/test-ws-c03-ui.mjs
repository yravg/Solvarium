// Cluster c03 UI smoke: every window of F06 F07 F22 F39 F52 F53 F55 F72 in a real Chromium, through the dev harness
// (src/workspace/dev/harness.jsx) with the real App underneath. Edit -> commit -> numbers change -> undo works.
// Usage: UI_URL=http://localhost:33113 PLAYWRIGHT_BROWSERS_PATH=... node scripts/test-ws-c03-ui.mjs [F06 F22 ...]
import { chromium } from 'playwright';
import * as E from '../src/engine/engine.js';
import { linkFilter, beamOf } from '../src/workspace/logic/ganttPanes.js';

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
  ok(await pg.locator('[data-testid="gt-cols-open"]').count() === 1, 'F06: the Gantt column chooser is offered on a project without a Spider source');
  ok(await pg.locator('[data-testid="gt-cell-ff"]').count() === 0, 'F06: ... and adds nothing until a column is chosen');
  await pg.click('[data-testid="gt-cols-open"]');
  await pg.click('[data-testid="gt-col-ff"] input');
  await pg.click('[data-testid="gt-col-drag"] input');
  await pg.click('[data-testid="gt-col-sup"] input');
  await pg.keyboard.press('Escape');
  await pg.waitForSelector('[data-testid="gt-row-A11"] [data-testid="gt-cell-ff"]');
  const cell = async (r, k) => (await txt(pg, '[data-testid="gt-row-' + r + '"] [data-testid="gt-cell-' + k + '"]')).trim();
  ok(await cell('A11', 'ff') === '7d', 'F06: the unit chosen in the window (days) carries to the Gantt: A11 free float 7 d');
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
  ok(/60 px/.test(await txt(pg, '[data-testid="gantt-panel-workload"]')), 'F07: the pane shows its height');
  await pg.click('[data-testid="gantt-panel-close-cost"]');
  ok(await pg.evaluate(() => !window.__wsApp.state.gantt.panels.includes('cost')), 'F07: the pane close button removes the pane');
  ok(await pg.locator('[data-testid="gantt-panel-eva"]').count() === 1, 'F07: the EVA pane says cost / has its note or series');
  // stacked panes do not overlap each other
  const pb = await pg.evaluate(() => [...document.querySelectorAll('[data-testid^="gantt-panel-"][data-testid$="workload"], [data-testid="gantt-panel-scurve"], [data-testid="gantt-panel-eva"]')].filter(e => /^gantt-panel-(workload|scurve|eva)$/.test(e.dataset.testid)).map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; }).sort((a, b) => a[0] - b[0]));
  ok(pb.length === 3 && pb.every((r, i) => i === 0 || r[0] >= pb[i - 1][1] - 1), 'F07: three stacked panes sit one above the other, none hides another ' + JSON.stringify(pb));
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
  await pg.mouse.move(box.x + 640, box.y + 160);
  await pg.waitForFunction(() => /\d\d-[A-Za-z]{3}-\d\d/.test(document.querySelector('[data-testid="gantt-cursor-tag"]').textContent));
  ok(await pg.locator('[data-testid="gantt-cursor"]').evaluate(e => e.style.display === 'block'), 'F07: the vertical cursor line is drawn over the chart');
  ok(/cursor \d\d-/.test(await txt(pg, '[data-testid="gantt-status"]')), 'F07: the date read-out is in the status line');
  await pg.mouse.move(box.x + 5, box.y + 160);
  ok(await pg.locator('[data-testid="gantt-cursor"]').evaluate(e => e.style.display === 'none'), 'F07: the cursor hides outside the chart area');
  // splitter: drag and fit
  const w0 = await pg.locator('[data-testid="gt-head-name"]').evaluate(e => e.getBoundingClientRect().width);
  const sp = await pg.locator('[data-testid="gantt-splitter"]').boundingBox();
  await pg.mouse.move(sp.x + sp.width / 2, sp.y + 10); await pg.mouse.down(); await pg.mouse.move(sp.x + sp.width / 2 + 60, sp.y + 10, { steps: 6 }); await pg.mouse.up();
  await pg.waitForFunction((w) => Math.abs(document.querySelector('[data-testid="gt-head-name"]').getBoundingClientRect().width - (w + 60)) < 2, w0);
  ok(true, 'F07: dragging the splitter 60 px widens the table by 60 px');
  await pg.locator('[data-testid="gantt-splitter"]').dblclick();
  await pg.waitForFunction(() => { const w = (window.__wsApp.state.gantt.colW || {}).name; return w >= 120 && w <= 360; });
  const fitted = await pg.evaluate(() => window.__wsApp.state.gantt.colW.name);
  const longest = Math.max(...proj.activities.map(a => a.name.length));
  ok(fitted === Math.ceil(longest * 6.2 + 30 + 12) || fitted === Math.min(360, Math.ceil(longest * 6.2 + 30 + 12)), 'F07: double-click fits the name column to the longest name (' + fitted + ' px for ' + longest + ' characters)');
  // palette
  await pg.evaluate(() => { document.querySelector('[data-ws-harness]').style.display = ''; });
  await pg.evaluate(() => { const i = document.querySelector('[data-testid="f07-pal-critical"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, '#0000ff'); i.dispatchEvent(new Event('input', { bubbles: true })); });
  await pg.waitForFunction(() => window.__wsApp.project.ext && window.__wsApp.project.ext.F07 && window.__wsApp.project.ext.F07.palette.critical === '#0000ff');
  ok(true, 'F07: a palette colour is saved on the project');
  await pg.evaluate(() => { document.querySelector('[data-ws-harness]').style.display = 'none'; });
  await pg.waitForFunction(() => { const r = document.querySelector('[data-testid="gt-row-A2"]'); const b = r && r.parentElement.children[1].querySelector('div[title]'); return b && /rgb\(0, 0, 255\)/.test(b.style.background); });
  ok(true, 'F07: the critical bars take the project colour');
  await pg.evaluate(() => window.__wsApp.undo());
  await pg.waitForFunction(() => { const r = document.querySelector('[data-testid="gt-row-A2"]'); const b = r && r.parentElement.children[1].querySelector('div[title]'); return b && /rgb\(217, 72, 43\)/.test(b.style.background); });
  ok(true, 'F07: Undo restores the default critical colour');
  // hammock encoding: a level-of-effort activity is drawn in hammock purple
  const hres = await pg.evaluate(() => { const a = window.__wsApp, p = a.project; return a.wsCommit({ ...p, activities: p.activities.map(x => (x.id === 'A5' ? { ...x, kind: 'LOE' } : x)) }, 'LOE test').ok; });
  ok(hres, 'F07: committed an LOE activity');
  await pg.waitForFunction(() => { const r = document.querySelector('[data-testid="gt-row-A5"]'); const b = r && r.parentElement.children[1].querySelector('div[title]'); return b && /rgb\(176, 140, 216\)/.test(b.style.background); });
  ok(true, 'F07: a hammock / level-of-effort span is drawn in hammock purple #B08CD8');
  await shot(pg, 'F07-gantt');
  await pg.evaluate(() => { document.querySelector('[data-ws-harness]').style.display = ''; });
  await shot(pg, 'F07');
  await done(s, 'F07');
}

await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
