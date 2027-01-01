import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.UI_URL || 'http://127.0.0.1:33033';
const url = new URL('/demo#p=DEMO-RIV&v=Update+1&tab=gantt', base);
const widths = [1440, 1024];

const schedule = page => page.evaluate(() => {
  const app = window.__wsApp;
  const plan = app.curSchedule();
  return {
    span: app.span(plan),
    levelled: !!app.leveled?.ok,
    dates: app.project.activities.map(activity => [activity.id, plan.S[activity.id], plan.F[activity.id]]),
  };
});

async function readRenderedSchedule(page) {
  const health = page.getByTestId('smw-health-strip');
  return {
    finish: (await health.getByTestId('smw-health-finish').innerText()).trim(),
    overloads: Number((await health.getByTestId('smw-health-over').innerText()).trim()),
  };
}

async function run(browser, width) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const by = id => page.getByTestId(id);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text() + ' ' + message.location().url);
  });
  await context.addInitScript(() => {
    localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false }));
  });
  await page.route('**/api/agents/cli', route => route.fulfill({ json: { clis: [] } }));
  await page.route('**/favicon.ico', route => route.fulfill({ status: 302, headers: { location: '/favicon.svg' } }));
  await page.goto(url.href);
  await by('simple-switch').waitFor();
  const mode = await by('hdr-mode').boundingBox();
  const toggle = await by('simple-switch').boundingBox();
  assert.ok(mode && toggle && toggle.x >= mode.x + mode.width - 1);
  assert.ok(Math.abs(toggle.y + toggle.height / 2 - mode.y - mode.height / 2) < 6);
  assert.equal(await by('simple-real').count(), 0);

  await page.keyboard.press('Control+Shift+M');
  await by('simple-real').waitFor();
  assert.equal(await by('simple-switch-simple').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.ribbon, .ws-rail').count(), 0);
  assert.match(await by('smw-project-btn').innerText(), /Riverside Depot.*\bDD \d{4}-\d\d-\d\d/);
  await by('smw-tab-gantt').click();
  await by('smw-row-A2').waitFor();
  await by('smw-grow-A2').locator('.smw-g-bar').waitFor();
  assert.equal(await page.locator('[data-testid^="smw-row-A"]').count(), 30);
  assert.deepEqual(new Set(await page.locator('[data-testid^="smw-pct-A"]').allTextContents()), new Set(['0%']));
  const before = await schedule(page);
  const initialHealth = await readRenderedSchedule(page);
  assert.equal(before.span, 93);
  assert.equal(before.levelled, false);

  await by('smw-f9-btn').click();
  await by('smw-toast').getByText(/Scheduled \(F9/).waitFor();
  assert.deepEqual(await schedule(page), before);

  await by('smw-tab-plus').click();
  await by('smw-open-tab-checks').click();
  await by('smw-checks-tab').waitFor();
  assert.equal(await by('smw-checks-tab').locator('[data-testid^="smw-dcma-row-"]').count(), 14);
  assert.match(await by('smw-dcma-title-1').innerText(), /Missing Logic/i);

  await by('smw-tab-reports').click();
  await by('smw-status-pack').waitFor();
  assert.match(await by('smw-status-pack').innerText(), /Riverside Depot/i);
  await by('smw-rep-scurve').click();
  const plannedCurve = by('smw-status-scurve').locator('path[stroke-dasharray]');
  assert.match(await plannedCurve.getAttribute('d'), /^M[\d.,]+(?: L[\d.,]+){2,}$/);
  await by('smw-tab-plus').click();
  await by('smw-open-tab-progress').click();
  await by('f218-progress-root').waitFor();
  const progress = by('f218-progress-root');
  await progress.getByTestId('smw-tab-lookahead').click();
  const lookaheadActivity = progress.getByTestId('smw-lookahead-table').locator('tbody tr:not(.grp-row)').first();
  assert.match(await lookaheadActivity.innerText(), /\bA\d+\b/);
  assert.deepEqual(await schedule(page), before);

  const chat = by('smw-chat-log');
  await by('smw-pb-bl').click();
  await chat.getByText(/No baseline variance recorded yet/).waitFor();
  await by('smw-pb-brief').click();
  await chat.getByText(/Forecast Finish.*DCMA-14 score/).waitFor();
  assert.doesNotMatch(await by('simple-real').innerText(), /Claude/);
  const input = by('smw-chat-input');
  await input.fill('What is critical?');
  await input.press('Enter');
  const answer = chat.locator('[data-block-kind="turn"]').filter({ hasText: 'What is critical?' }).last();
  await answer.getByTestId('warp-block-summary').waitFor();
  assert.match(await answer.getByTestId('warp-block-summary').innerText(), /critical.*A\d+/i);

  const blocks = chat.locator('[data-block-kind="playbook"]');
  await by('smw-pb-level').click();
  const level = blocks.last();
  await level.getByTestId('smw-prop-preview').waitFor();
  assert.match(await level.getByTestId('warp-block-summary').innerText(), /WASM leveling resolved overloads from \d+ to \d+ by shifting [1-9]\d* activit/);
  assert.deepEqual(await schedule(page), before);
  await level.getByTestId('warp-steps-toggle').click();
  const steps = level.getByTestId('warp-step-trace').locator('li[data-step-state="done"]');
  assert.equal(await steps.count(), 2);
  assert.match(await steps.first().innerText(), /30 activities/);
  assert.match(await steps.last().innerText(), /WASM\)\s+24 diff rows?/);
  await level.getByTestId('warp-block-toggle').click();
  assert.equal(await level.getByTestId('warp-block-body').count(), 0);
  await level.getByTestId('warp-block-toggle').click();
  await level.getByTestId('smw-source-chip').click();
  await by('smw-refs-drawer').locator('.smw-pop-item').first().waitFor();
  await by('smw-refs-drawer').getByRole('button', { name: '×', exact: true }).click();
  assert.equal(await by('smw-refs-drawer').count(), 0);

  await level.getByTestId('smw-prop-preview').click();
  const compare = by('smw-compare-tab');
  await compare.waitFor();
  assert.match(await compare.getByTestId('simple-compare-span').innerText(), /93\s+wd\s*→\s*107\s+wd/);
  assert.match(await compare.getByTestId('simple-compare-over').innerText(), /[1-9]\d*\s*→\s*0/);
  assert.match(await compare.getByTestId('simple-compare-moved').innerText(), /[1-9]\d*\s+\d+\s+total/);
  assert.ok(await compare.getByTestId('smw-compare-table').locator('tbody tr').count() > 0);
  assert.deepEqual(await schedule(page), before);
  await compare.getByTestId('simple-reject').click();
  await compare.waitFor({ state: 'hidden' });
  assert.deepEqual(await schedule(page), before);
  assert.equal(await by('smw-undo-banner').count(), 0, 'discard offers no undo for an unapplied proposal');
  const priorRuns = await blocks.count();
  const originalRunId = await level.getAttribute('data-block-id');
  await level.getByTestId('warp-block-rerun').click();
  await blocks.nth(priorRuns).getByTestId('smw-prop-preview').waitFor();
  assert.notEqual(await blocks.nth(priorRuns).getAttribute('data-block-id'), originalRunId);
  assert.deepEqual(await schedule(page), before);

  await by('smw-tab-res').click();
  await by('smw-res-histogram').waitFor();
  await by('smw-level-wasm-btn').click();
  await compare.waitFor();
  await compare.getByTestId('simple-apply').click();
  await by('smw-undo-banner').waitFor();
  const applied = await schedule(page);
  assert.equal(applied.levelled, true);
  assert.equal(applied.span, 107);
  assert.ok(applied.dates.some((activity, index) => activity[1] !== before.dates[index][1]));
  const levelledHealth = await readRenderedSchedule(page);
  assert.notEqual(levelledHealth.finish, initialHealth.finish);
  assert.equal(levelledHealth.overloads, 0);
  await by('smw-banner-undo').click();
  assert.deepEqual(await schedule(page), before);
  assert.deepEqual(await readRenderedSchedule(page), initialHealth);

  const brief = blocks.filter({ hasText: /Forecast Finish.*DCMA-14 score/ });
  const briefId = await brief.getAttribute('data-block-id');
  assert.ok(briefId);
  await by('smw-tab-res').click();
  await by('smw-level-wasm-btn').click();
  await compare.waitFor();
  await by('smw-open-full').click();
  await by('f208').waitFor().catch(async error => {
    const state = await page.evaluate(() => {
      const app = window.__wsApp;
      return { href: location.href, tab: app.state.tab, simple: app.state.simple, wins: Object.keys(app.state.ws.wins) };
    });
    throw new Error(`F208 was not visible. ${JSON.stringify({ state, errors })}`, { cause: error });
  });
  assert.equal(await by('simple-real').count(), 0);
  assert.match(await by('f208').getByTestId('simple-compare-span').innerText(), /93\s+wd\s*→\s*107\s+wd/);
  await by('f208').getByTestId('simple-reject').click();
  await by('f208').waitFor({ state: 'hidden' });
  await page.keyboard.press('Control+Shift+M');
  await by('simple-real').waitFor();
  assert.deepEqual(await schedule(page), before);
  assert.equal(await brief.getAttribute('data-block-id'), briefId);

  await by('desk-tab-workflows').click();
  await by('wf-canvas-viewport').waitFor();
  await by('wf-minimap-toggle').click();
  await by('wf-minimap').waitFor();
  await by('wf-tree-logic-audit').click();
  await by('wf-stage-config').waitFor();
  assert.equal(await by('wf-minimap').locator('.pw-mm-node.is-sel').count(), 1);
  const plane = by('wf-canvas-plane');
  const fitted = await plane.getAttribute('style');
  await by('wf-canvas-viewport').press('+');
  assert.notEqual(await plane.getAttribute('style'), fitted);
  await by('wf-fit').click();
  assert.equal(await plane.getAttribute('style'), fitted);
  await by('wf-run-all').click();
  await by('wf-gate-card').waitFor();
  assert.equal(await by('wf-gate-card').getAttribute('data-gate-stage'), 'planner-review');
  const timeline = await by('wf-timeline').innerText();
  assert.match(timeline, /DCMA score \d+(?:\.\d+)?\/100/);
  assert.match(timeline, /wasm-leveler/);
  assert.deepEqual(await schedule(page), before, 'automatic stages work on a copy');
  await by('wf-gate-note').fill('Stop this preview');
  await by('wf-gate-reject').click();
  await by('wf-runs-pane').getByText('Rejected', { exact: true }).first().waitFor();
  assert.deepEqual(await schedule(page), before);
  assert.doesNotMatch(await by('wf-timeline').innerText(), /Approved Report Pack/);
  assert.match(await by('wf-timeline').innerText(), /Stop this preview/);

  const bounds = await page.evaluate(() => {
    const right = selector => document.querySelector(selector).getBoundingClientRect();
    return {
      chatRight: right('.smw-chat').right,
      mainLeft: right('.smw-main').left,
      canvasRight: right('[data-testid="wf-canvas-viewport"]').right,
      panelLeft: right('[data-testid="wf-rpanel"]').left,
      panelRight: right('[data-testid="wf-rpanel"]').right,
      bodyBottom: right('.smw-body').bottom,
      statusTop: right('.smw-status').top,
      overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth,
      viewport: innerWidth,
    };
  });
  assert.ok(bounds.chatRight <= bounds.mainLeft + 1 && bounds.canvasRight <= bounds.panelLeft + 1, JSON.stringify(bounds));
  assert.ok(bounds.bodyBottom <= bounds.statusTop + 1 && bounds.panelRight <= bounds.viewport + 1 && bounds.overflow <= 2, JSON.stringify(bounds));

  await by('smw-project-btn').click();
  await by('smw-demo-sample').click();
  const sample = by('simple-sample');
  const pin = sample.locator('.pin');
  await pin.waitFor();
  assert.equal(await by('simple-real').count(), 0);
  assert.equal(await page.evaluate(() => window.__wsApp.simpleSampleRO()), true);
  const outline = pin.locator('.ph2 > svg');
  const icon = await outline.boundingBox();
  assert.ok(icon && icon.width <= 16 && icon.height <= 16);
  assert.equal(await outline.evaluate(svg => getComputedStyle(svg).fill), 'none');
  const preview = pin.locator('.thumb');
  const target = await preview.getAttribute('data-open');
  assert.ok((await preview.innerText()).trim().length > 0);
  await preview.click();
  assert.equal(await sample.locator('.tabstrip .tab.on').getAttribute('data-etab'), target);
  await pin.getByRole('button', { name: 'Close pinned summary' }).click();
  await pin.waitFor({ state: 'hidden' });
  await sample.getByRole('button', { name: 'Pinned summary', exact: true }).click();
  await pin.waitFor();
  await pin.getByRole('button', { name: 'Show the whole canvas' }).click();
  assert.equal(await sample.locator('.tabstrip .tab.on').getAttribute('data-etab'), 'pipe');
  await sample.locator('.cvw .node[data-n="CPM"]').waitFor();

  assert.deepEqual(errors, []);
  await context.close();
  console.log(`PASS ${width}px: live project, checks, reports, Skedy trace, preview/apply/undo/discard, F208, workflows, read-only sample; 0 page or console errors`);
}

const browser = await chromium.launch();
try {
  for (const width of widths) await run(browser, width);
} finally {
  await browser.close();
}
