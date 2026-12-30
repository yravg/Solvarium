// Right dock Filters / Display / Agent panes (T-02-12): the WBS chips are the Navigator scope, Progress fill redraws the Gantt,
// the Agent suggestion answers with a proposal card, and the panes raise no React warning.
// Usage: node scripts/test-dock-cfa-ui.mjs   (dev server, UI_URL default http://localhost:33033)
import { chromium } from 'playwright';
import { openDemoFromSwitcher } from './lib/open-demo.ts';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch {} });
  const page = await ctx.newPage(), warn = [];
  // This desktop layout exercise uses the standalone scheduler and its local rules.
  await page.route('**/healthz', route => route.fulfill({ json: { ok: true, mode: 'standalone', authEnabled: false, localCli: false } }));
  await page.route('**/api/model-setup', route => route.fulfill({ json: { on: false, providers: {} } }));
  page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') warn.push(m.text().slice(0, 120)); });
  await page.goto(BASE); await page.waitForSelector(T('ws-status'), { timeout: 30000 });
  await openDemoFromSwitcher(page, 'DEMO-RIV');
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

  // F3: an empty dock chat offers the selection-aware suggestion and receives a pending edit proposal.
  await page.evaluate(() => { const a = window.__wsApp; a.setState({ selection: 'A2' }); });
  await open('agent');
  await page.getByTestId('agent-dock-history').click();
  await page.getByTestId('agent-dock-new').click();
  const agent = page.getByTestId('insp-pane-agent');
  const prompt = 'Add 20% to the duration of #A2';
  const duration = await page.evaluate(() => window.__wsApp.project.activities.find(a => a.id === 'A2').dur);
  await agent.getByTestId('agent-inline-examples').getByRole('button', { name: prompt, exact: true }).click();
  await page.waitForFunction(() => {
    const { busy, msgs } = window.__wsApp.state.agent;
    return !busy && msgs.at(-1)?.role === 'agent';
  });
  ok(await agent.getByText(prompt, { exact: true }).isVisible(), 'Agent: the suggestion is sent in the dock');
  const proposal = agent.getByTestId('agent-proposal');
  ok(await proposal.count() === 1 && await proposal.getByTestId('agent-accept').isVisible() &&
    await proposal.getByTestId('agent-reject').isVisible(), 'Agent: the reply offers one pending proposal');
  const proposed = await page.evaluate(() => window.__wsApp.state.agent.msgs.at(-1)?.proposal);
  const edit = proposed?.edits?.[0];
  ok(proposed?.edits?.length === 1 && edit.activityId === 'A2' && edit.field === 'duration' &&
    edit.before === duration && edit.after === Math.round(duration * 1.2),
    'Agent: the proposal adds 20% to the selected activity duration');
  ok(await page.evaluate(() => window.__wsApp.project.activities.find(a => a.id === 'A2').dur) === duration,
    'Agent: the proposal does not change the activity before acceptance');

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
  const navigator = page.getByTestId('nav-panel');
  if (!await navigator.isVisible()) await page.getByTestId('ws-rail-nav').click();
  await navigator.getByTestId('nav-level-all').click();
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
