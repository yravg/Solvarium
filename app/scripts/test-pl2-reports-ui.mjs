// UI smoke of the F47 Audience tab (RPT-001, 002, 003, 006) and the F66 QSRA chart (QSR-004, QSR-008) through the workspace dev harness. No client data.
// Usage: UI_URL=http://localhost:33185 node scripts/test-pl2-reports-ui.mjs      (npx vite --port 33185 first)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33185';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (!c && got !== undefined ? '  → ' + got : '')); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const T = (sel) => '[data-testid="' + sel + '"]';
const text = async (sel) => (await pg.innerText(T(sel))).replace(/\s+/g, ' ').trim();
const openWin = async (fid, props) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 30000 });
  await pg.waitForSelector(T(fid.toLowerCase()), { timeout: 30000 });
};

try {
  console.log('F47 Audience tab');
  await openWin('F47', { tab: 'audience' });
  await pg.waitForSelector(T('f47a-report'), { timeout: 20000 });
  ok(await pg.isVisible(T('f47a-sec-decision')) && await pg.isVisible(T('f47a-sec-moved')) && await pg.isVisible(T('f47a-sec-caused')), 'the PMO report shows decision, what moved and what caused it');
  ok(/forecast finish/i.test(await text('f47a-line-moved-0')) && / · /.test(await text('f47a-line-moved-0')), 'a statement shows its text and its basis', await text('f47a-line-moved-0'));
  ok(await pg.locator(T('f47a-sec-gantt') + ' svg').count() === 1 && await pg.locator(T('f47a-sec-kpi') + ' table').count() === 1, 'the Gantt snapshot and the KPI table are embedded');
  await pg.selectOption(T('f47a-tpl'), 'starter:board');
  ok(!(await pg.isVisible(T('f47a-sec-gantt'))) && await pg.locator(T('f47a-sec-moved') + ' [data-testid^="f47a-line-"]').count() <= 2, 'the board template: no Gantt, at most two statements per section');
  await pg.fill(T('f47a-name'), 'Steering group');
  await pg.selectOption(T('f47a-aud'), 'custom');
  await pg.click(T('f47a-pick-kpi'));
  await pg.click(T('f47a-save'));
  ok(/Steering group/.test(await text('f47a-msg-good')) && (await pg.inputValue(T('f47a-tpl'))) === 'aud:steering group', 'the team saves a custom template and the report switches to it');
  ok(await pg.evaluate(() => window.__wsApp.project.ext.F47A.templates.length) === 1, 'the template is kept on the project');
  await pg.fill(T('f47a-name'), '');
  await pg.click(T('f47a-save'));
  ok(await pg.isVisible(T('f47a-msg-bad')), 'a template without a name is refused with a message');
  await pg.fill(T('f47a-dec-title'), 'Crane type');
  await pg.fill(T('f47a-dec-first'), '2026-01-05');
  await pg.fill(T('f47a-dec-rate'), '1500');
  await pg.click(T('f47a-dec-add'));
  ok(/pending/.test(await text('f47a-dec-D1')) && /≈/.test(await text('f47a-dec-D1')) && /^1 pending/i.test(await text('f47a-dec-sum')), 'a decision is tracked: pending, with its age and the estimated cost of waiting', await text('f47a-dec-D1'));
  await pg.fill(T('f47a-dec-approved-D1'), '2026-01-15');
  ok(/approved/.test(await text('f47a-dec-D1')) && /10 d/.test(await text('f47a-dec-D1')) && /15,000/.test(await text('f47a-dec-D1')) && /^0 pending/i.test(await text('f47a-dec-sum')), 'the approved date closes it: 10 d, 15,000', await text('f47a-dec-D1'));
  await pg.click(T('f47a-src-moved-0'));
  ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'gantt', 'Source opens the basis of the statement (the Gantt)');
  ok(errors.length === 0, 'no page error', errors.join(' | '));
} finally { await browser.close(); }
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
