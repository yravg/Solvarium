// Cluster c03 UI smoke: every window of F06 F07 F22 F39 F52 F53 F55 F72 in a real Chromium, through the dev harness
// (src/workspace/dev/harness.jsx) with the real App underneath. Edit -> commit -> numbers change -> undo works.
// Usage: UI_URL=http://localhost:33113 PLAYWRIGHT_BROWSERS_PATH=... node scripts/test-ws-c03-ui.mjs [F06 F22 ...]
import { chromium } from 'playwright';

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

await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
