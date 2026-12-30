import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');

async function waitForServer(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      /* waiting for preview */
    }
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error(`Preview server did not answer at ${url}`);
}

async function startPreviewIfNeeded() {
  if (process.env.UI_URL) return { url: process.env.UI_URL, stop: async () => {} };
  const port = 43180 + Math.floor(Math.random() * 400);
  const url = `http://127.0.0.1:${port}`;
  const proc = spawn(process.execPath, ['./node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: appDir,
    stdio: 'ignore',
  });
  await waitForServer(url);
  return {
    url,
    stop: async () => {
      proc.kill('SIGTERM');
    },
  };
}

async function openWorkflows(pg, t) {
  await pg.waitForFunction(() =>
    Boolean(document.querySelector('[data-testid="desk-tab-workflows"]') || document.querySelector('[data-testid="simple-switch-simple"]')),
  );
  if ((await t('desk-tab-workflows').count()) === 0) {
    await t('simple-switch-simple').click();
  }
  await t('desk-tab-workflows').waitFor();
  await t('desk-tab-workflows').click();
  await t('wf-canvas-viewport').waitFor();
}

const server = await startPreviewIfNeeded();
const base = new URL(server.url);
assert.ok(['127.0.0.1', 'localhost'].includes(base.hostname));

const browser = await chromium.launch();
const pageErrors = [];
const consoleErrors = [];
const pg = await browser.newPage({ viewport: { width: 1440, height: 900 } });
pg.setDefaultTimeout(12000);
pg.on('pageerror', e => pageErrors.push(e.message));
pg.on('console', msg => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
await pg.route('**/api/**', r => r.abort());
const t = id => pg.getByTestId(id);

try {
  await pg.addInitScript(() => {
    localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({
      welcomeDismissed: true,
      checklistOpen: false,
      checklistMinimized: true,
    }));
  });

  await pg.goto(new URL('/demo', base).href);
  await openWorkflows(pg, t);
  assert.equal(await pg.locator('[data-testid^="wf-node-"]').count(), 11);

  await t('wf-node-logic-audit').click();
  await t('wf-stage-config').waitFor();
  await t('wf-edit-toggle').click();
  await t('wf-edit-gate').check();
  await t('wf-edit-prompt').fill('Strictly verify open ends on Hull and Commissioning');
  await t('wf-edit-toggle').click();

  await t('wf-run-all').click();
  await t('wf-gate-banner').waitFor();
  await pg.waitForFunction(() => {
    const card = document.querySelector('[data-testid="wf-gate-card"]');
    return card && card.getAttribute('data-gate-stage') === 'logic-audit';
  });
  const bannerText = await t('wf-gate-banner').innerText();
  assert.ok(bannerText.includes('logic-audit'), `expected banner paused at logic-audit, got: ${bannerText}`);

  assert.match(await t('wf-timeline').innerText(), /Paused at Human Gate \(logic-audit\)/);

  await t('wf-gate-note').fill('Recheck Hull open ends before approval');
  await t('wf-gate-rework').click();
  await pg.waitForFunction(() => {
    const el = document.querySelector('[data-testid="wf-timeline"]');
    return el && el.innerText.includes('Rework pass #1') && el.innerText.includes('Recheck Hull open ends before approval');
  });
  assert.equal(await t('wf-gate-card').getAttribute('data-gate-stage'), 'logic-audit');

  await t('wf-gate-note').fill('Audit verified by Lead Planner');
  await t('wf-gate-approve').click();
  await pg.waitForFunction(() => {
    const card = document.querySelector('[data-testid="wf-gate-card"]');
    return card && card.getAttribute('data-gate-stage') === 'planner-review';
  });

  const midTimeline = await t('wf-timeline').innerText();
  assert.match(midTimeline, /DCMA score \d+(?:\.\d+)?\/100/, 'real DCMA score rendered after approval');
  assert.match(midTimeline, /\bdcma-14\b/, 'real dcma-14 engine badge rendered');
  assert.ok(midTimeline.includes('wasm-leveler'), 'real wasm-leveler engine executed');

  await t('wf-gate-approve').click();
  await t('wf-gate-publish').waitFor();
  await t('wf-gate-publish').click();
  await pg.waitForFunction(() => document.querySelector('[data-testid="wf-runs-pane"]').innerText.includes('Completed'));

  await t('wf-run-all').click();
  await pg.waitForFunction(() => {
    const card = document.querySelector('[data-testid="wf-gate-card"]');
    return card && card.getAttribute('data-gate-stage') === 'logic-audit';
  });
  await t('wf-gate-note').fill('Hold for contractor confirmation');
  await t('wf-gate-reject').click();
  await pg.waitForFunction(() => document.querySelector('[data-testid="wf-runs-pane"]').innerText.includes('Rejected'));

  const layoutDesktop = await pg.evaluate(() => {
    const vp = document.querySelector('[data-testid="wf-canvas-viewport"]').getBoundingClientRect();
    const rp = document.querySelector('[data-testid="wf-rpanel"]').getBoundingClientRect();
    return {
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      overlap: vp.right > rp.left + 1,
      vpWidth: vp.width,
      rpWidth: rp.width,
    };
  });
  assert.ok(layoutDesktop.overflow <= 2, `desktop overflow ${layoutDesktop.overflow}`);
  assert.equal(layoutDesktop.overlap, false, 'desktop canvas and right panel do not overlap');

  await pg.reload();
  await openWorkflows(pg, t);
  await t('wf-tab-runs').click();
  await pg.waitForFunction(() => {
    const txt = document.querySelector('[data-testid="wf-runs-pane"]').innerText;
    return txt.includes('Completed') && txt.includes('Rejected');
  });
  assert.equal(await t('wf-run-card').count(), 2, 'both completed and rejected runs persisted across reload');

  await t('wf-node-logic-audit').click();
  await t('wf-stage-config').waitFor();
  assert.equal(await t('wf-edit-gate').isChecked(), true, 'custom humanGate override persisted across reload');
  const cfgText = await t('wf-stage-config').innerText();
  assert.ok(cfgText.includes('Strictly verify open ends on Hull and Commissioning'), 'custom prompt override persisted across reload');

  await pg.setViewportSize({ width: 390, height: 844 });
  const mobileOverflow = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(mobileOverflow <= 2, `mobile overflow ${mobileOverflow}`);

  assert.deepEqual(pageErrors, [], `pageErrors: ${pageErrors.join('; ')}`);
  assert.deepEqual(consoleErrors, [], `consoleErrors: ${consoleErrors.join('; ')}`);
  console.log('PASS warp1 executable workflows Playwright UI (real run, dynamic custom gate rework/approve/reject, reload persistence, 0 errors, 0 overlap)');
} finally {
  await browser.close();
  await server.stop();
}
