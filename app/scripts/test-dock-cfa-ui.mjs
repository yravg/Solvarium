// Right dock Filters / Display / Agent panes (T-02-12): the WBS chips are the Navigator scope, Progress fill redraws the Gantt,
// the Agent suggestion answers with a proposal card, and the panes raise no React warning.
// Usage: node scripts/test-dock-cfa-ui.mjs   (dev server, UI_URL default http://localhost:33033; waits up to 90 s for the model-first agent reply)
import { createRequire } from 'node:module';
const { chromium } = createRequire(new URL('../package.json', import.meta.url))('playwright');

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch {} });
  const page = await ctx.newPage(), warn = [];
  page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') warn.push(m.text().slice(0, 120)); });
  await page.goto(BASE); await page.waitForSelector(T('ws-status'), { timeout: 30000 });
  await page.click(T('switcher')); await page.click(T('switch-construction')); await page.waitForTimeout(700);
  await page.evaluate(() => { const a = window.__wsApp; a.setState({ tab: 'gantt', selection: 'A2', gantt: {} }); });
  await page.waitForTimeout(500);
  const open = async (k) => { const cl = page.locator('[data-testid^="insp-pane-close-"]'); while (await cl.count()) { await cl.first().click(); await page.waitForTimeout(80); } await page.click(T('insp-tab-' + k)); await page.waitForTimeout(400); };
  const focus = () => page.evaluate(() => { const f = (window.__wsApp.state.gantt || {}).focus; return f ? { n: f.ids ? f.ids.length : null, scope: f.nav && f.nav.scope ? f.nav.scope.key : null, dock: !!f.dock } : null; });
  const count = () => page.locator(T('insp-f-count')).textContent();

  // F1: a WBS chip is the Navigator scope (count, Gantt focus, chip state), the conditions narrow it, Clear all resets both
  await open('filters');
  ok(/^30 of 30/.test(await count()) && await page.locator('.dk-chip.on').textContent() === 'All', 'Filters: all activities, All chip on');
  await page.locator('.dk-chip').nth(1).click(); await page.waitForTimeout(300);
  let f = await focus();
  ok(f && f.scope && f.n === 3 && /^3 of 30/.test(await count()), 'WBS chip sets the Navigator scope: 3 of 30, the Gantt focus holds the scope');
  ok(await page.locator('.dk-chip.on').count() === 1 && (await page.locator('.dk-chip.on').textContent()) === f.scope, 'the chip of the scope is on');
  await page.click(T('insp-f-critical')); await page.waitForTimeout(300);
  f = await focus();
  ok(f && f.dock && f.scope && f.n <= 3, 'a condition narrows the scope and keeps it (Navigator scope not lost)');
  await page.click(T('insp-f-clear')); await page.waitForTimeout(300);
  ok(await focus() === null && /^30 of 30/.test(await count()), 'Clear all resets the conditions and the scope');

  // F2: Progress fill redraws the Gantt bars (thin line <-> two-tone fill) on activities that have progress
  await page.evaluate(() => { const a = window.__wsApp; a.project.activities.slice(0, 8).forEach((x, i) => { x.p6 = { ...(x.p6 || {}), phys: 40 + i * 5 }; }); a.setState({ calcRev: (a.state.calcRev || 0) + 1 }); });
  await open('display');
  const bars = () => page.evaluate(() => { let tt = 0, thin = 0; for (const e of document.querySelectorAll('div')) { const s = e.style; if (/rgb\(154, 154, 146\)/.test(s.background || '')) tt++; if (s.height === '3px' && /255, 255, 255/.test(s.background || '')) thin++; } return { tt, thin }; });
  let b = await bars();
  ok(b.thin > 0 && b.tt === 0, 'Progress fill on: progress shows as the thin line on the bars');
  await page.click(T('insp-d-prog')); await page.waitForTimeout(500); b = await bars();
  ok(b.tt > 0 && b.thin === 0, 'Progress fill off: the bars redraw with the two-tone actual fill');
  await page.click(T('insp-d-prog')); await page.waitForTimeout(500);

  // F3: the suggestion answers with a proposal card in the docked pane (the model is asked first, up to 120 s)
  await page.evaluate(() => { const a = window.__wsApp; a.setState({ selection: 'A2' }); });
  await open('agent');
  await page.locator(T('agent-inline-examples') + ' button:has-text("Add 20%")').click();
  const done = await page.waitForFunction(() => { const a = window.__wsApp.state.agent; return !a.busy && a.msgs.length >= 2; }, null, { timeout: 90000 }).then(() => true, () => false);
  ok(done, 'Agent: the suggestion gets a reply');
  ok(await page.locator(T('insp-pane-agent') + ' .dk-prop-b').count() === 1, 'Agent: the reply carries the proposal card');

  // F4: Display columns are label-wrapped controls that never go dead; Tags keeps the mock's button position; Level all raises no page error
  await open('display');
  await page.locator(T('insp-d-cols') + ' summary').click();
  ok(await page.locator(T('insp-d-cols') + ' label.dk-tg input[type=checkbox]:not([disabled])').count() === 5, 'Display columns: five label-wrapped checkboxes, none disabled');
  await page.click(T('insp-d-col-start')); await page.waitForTimeout(250);
  ok(await page.locator(T('insp-d-col-start')).isChecked() && /always shown/.test(await page.locator(T('toast')).first().textContent()), 'Start column: stays on, a notice says it is always shown');
  const ff0 = await page.locator(T('insp-d-col-ff')).isChecked();
  await page.click(T('insp-d-col-ff')); await page.waitForTimeout(300);
  ok(await page.locator(T('insp-d-col-ff')).isChecked() !== ff0, 'Free float column: the checkbox follows the Gantt column setting');
  await page.click(T('insp-d-col-ff')); await page.waitForTimeout(200);
  await page.click(T('insp-d-col-res')); await page.waitForTimeout(250);
  ok(!(await page.locator(T('insp-d-col-res')).isChecked()) && /no Resources column/.test(await page.locator(T('toast')).first().textContent()), 'Resources column: stays off, a notice says why');
  await open('tags');
  const tg = await page.evaluate(() => { const t = document.querySelector('.dk-tb').getBoundingClientRect(), b = document.querySelector('[data-testid="insp-tags-open"]').getBoundingClientRect(); return Math.round(b.top - t.bottom); });
  ok(tg >= 0 && tg <= 12, 'Tags: Save as tag button sits right under the table (gap ' + tg + ' px), the empty hint is below it');
  const perr = [];
  page.on('pageerror', e => perr.push(e.message.slice(0, 100)));
  await open('props');
  await page.click(T('nav-level-all')); await page.waitForTimeout(600);
  await page.evaluate(() => { const a = window.__wsApp; a.setState({ selection: null }); }); await page.waitForTimeout(300);
  ok(perr.length === 0, 'Level all with the Properties pane open raises no page error' + (perr.length ? ' (' + perr[0] + ')' : ''));

  // F5: the Loading chart scales down inside a narrow dock pane (Spider pass at 240 px: it poked 50 px out)
  await page.evaluate(() => { const a = window.__wsApp, x = a.project.activities.find(q => Object.keys(q.req || {}).length); a.setState({ selection: x.id }); });
  await open('loading');
  await page.evaluate(() => { const p = document.querySelector('[data-testid="insp-pane-loading"]'); p.style.width = '240px'; p.style.flex = '0 0 240px'; });
  const hw = await page.evaluate(() => { const p = document.querySelector('[data-testid="insp-pane-loading"]').getBoundingClientRect(), s = document.querySelector('[data-testid="insp-hist"]').getBoundingClientRect(); return Math.round(s.right - p.right); });
  ok(hw <= 0, 'Loading chart stays inside a 240 px pane (' + hw + ' px past the edge)');

  ok(warn.length === 0, 'no React warning or console error in the three panes' + (warn.length ? ' (' + warn[0] + ')' : ''));
} finally { await browser.close(); }
console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
