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
      /* waiting */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Preview server did not answer at ${url}`);
}

async function startPreviewIfNeeded() {
  if (process.env.UI_URL) return { url: process.env.UI_URL, stop: async () => {} };
  const port = 43580 + Math.floor(Math.random() * 350);
  const url = `http://127.0.0.1:${port}`;
  const proc = spawn(
    process.execPath,
    ['./node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: appDir, stdio: 'ignore' },
  );
  await waitForServer(url);
  return {
    url,
    stop: async () => {
      proc.kill('SIGTERM');
    },
  };
}

async function ensureSimpleDesk(pg, t) {
  await pg.waitForFunction(() =>
    Boolean(
      document.querySelector('[data-testid="desk-tab-workflows"]') ||
      document.querySelector('[data-testid="simple-switch-simple"]'),
    ),
  );
  if ((await t('desk-tab-workflows').count()) === 0) {
    await t('simple-switch-simple').click();
  }
  await t('desk-tab-workflows').waitFor();
}

const server = await startPreviewIfNeeded();
const base = new URL(server.url);
assert.ok(['127.0.0.1', 'localhost'].includes(base.hostname));

const browser = await chromium.launch();
const pageErrors = [];
const consoleErrors = [];
const pg = await browser.newPage({ viewport: { width: 1440, height: 900 } });
pg.setDefaultTimeout(15000);
pg.on('pageerror', (e) => pageErrors.push(e.message));
pg.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
await pg.route('**/api/**', (r) => r.abort());
const t = (id) => pg.getByTestId(id);

try {
  await pg.addInitScript(() => {
    localStorage.setItem(
      'solv.plannerOnboarding.v1',
      JSON.stringify({
        welcomeDismissed: true,
        checklistOpen: false,
        checklistMinimized: true,
      }),
    );
  });

  await pg.goto(new URL('/demo', base).href);
  await ensureSimpleDesk(pg, t);

  await t('desk-tab-drive').click();
  await t('solvarium-drive-drawer').waitFor();
  const builtinText = await t('drive-src-builtin').innerText();
  assert.ok(builtinText.includes('29'), `expected 29 built-in F206 playbooks, got: ${builtinText}`);
  const bpText = await t('drive-src-blueprint').innerText();
  assert.ok(bpText.includes('3'), `expected 3 Blueprints in Drive, got: ${bpText}`);

  await t('drive-tab-macros').click();
  await t('drive-macros-panel').waitFor();
  await t('drive-macro-key').fill('contractor');
  await t('drive-macro-val').fill('Acme Marine');
  await t('drive-macro-desc').fill('Primary EPC package');
  await t('drive-macro-save').click();
  await t('drive-macro-row').first().waitFor();
  assert.ok((await t('drive-macro-row').first().innerText()).includes('Acme Marine'));

  await t('drive-tab-new').click();
  await t('drive-editor-form').waitFor();
  await t('drive-ed-name').fill('Milestone Slip Recovery Check');
  await t('drive-ed-desc').fill('Org-shared check for milestone slip');
  await t('drive-ed-template').fill('Check {{milestone}} for {{contractor}} when slip exceeds {{slip_days}} days.');
  await t('drive-editor-save').click();

  await t('drive-param-form').waitFor();
  assert.equal(await t('drive-param-contractor').inputValue(), 'Acme Marine', 'macro auto-filled {{contractor}}');
  await t('drive-param-milestone').fill('Sail-Away');
  await t('drive-param-slip_days').fill('6');
  const preview = await t('drive-rendered-preview').innerText();
  assert.equal(preview, 'Check Sail-Away for Acme Marine when slip exceeds 6 days.');

  const driveDesktop = await pg.evaluate(() => {
    const drawer = document.querySelector('[data-testid="solvarium-drive-drawer"]').getBoundingClientRect();
    const list = document.querySelector('[data-testid="drive-list"]').getBoundingClientRect();
    const detail = document.querySelector('[data-testid="drive-detail"]').getBoundingClientRect();
    return {
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      listDetailOverlap: list.right > detail.left + 1,
      drawerInView: drawer.left >= -1 && drawer.right <= window.innerWidth + 1,
    };
  });
  assert.ok(driveDesktop.overflow <= 2, `desktop Drive overflow ${driveDesktop.overflow}`);
  assert.equal(driveDesktop.listDetailOverlap, false, 'Drive list and detail pane do not overlap');
  assert.equal(driveDesktop.drawerInView, true, 'Drive drawer fits viewport');

  await t('drive-run-btn').click();
  await t('solvarium-drive-drawer').waitFor({ state: 'detached' });
  await pg.waitForFunction(() => {
    const el = document.querySelector('[data-testid="smw-chat-pane"]');
    return el && el.innerText.includes('Check Sail-Away for Acme Marine when slip exceeds 6 days.');
  });

  await t('desk-tab-workflows').click();
  await t('wf-canvas-viewport').waitFor();
  await t('wf-open-drive').click();
  await t('solvarium-drive-drawer').waitFor();
  await t('drive-search').fill('Milestone Slip Recovery');
  assert.equal(await pg.locator('[data-testid^="drive-item-"]').count(), 1, 'Drive search finds saved org playbook');
  await t('drive-close').click();
  await t('solvarium-drive-drawer').waitFor({ state: 'detached' });

  await t('wf-tab-triggers').click();
  await t('wf-triggers-panel').waitFor();

  await t('wf-trigger-add-btn').click();
  await t('wf-trigger-kind').selectOption('import');
  await t('wf-trigger-save').click();

  await t('wf-trigger-add-btn').click();
  await t('wf-trigger-kind').selectOption('schedule-update');
  await t('wf-trigger-save').click();

  await t('wf-trigger-add-btn').click();
  await t('wf-trigger-kind').selectOption('cadence');
  await t('wf-trigger-cadence').selectOption('weekly');
  await t('wf-trigger-day').selectOption('Monday');
  await t('wf-trigger-time').fill('08:00');
  await t('wf-trigger-save').click();

  await t('wf-trigger-add-btn').click();
  await t('wf-trigger-kind').selectOption('watchdog');
  await t('wf-trigger-metric').selectOption('float_erosion_days');
  await t('wf-trigger-threshold').fill('3');
  await t('wf-trigger-save').click();

  assert.equal(await t('wf-trigger-card').count(), 4, 'all 4 trigger kinds attached to blueprint');
  const listText = await t('wf-trigger-list').innerText();
  assert.ok(listText.includes('On XER / SPRJ / SLV import'));
  assert.ok(listText.includes('On schedule save (schedule-update)'));
  assert.ok(listText.includes('Weekly Monday 08:00'));
  assert.ok(listText.includes('Float erosion > 3 days'));

  await t('wf-trigger-card').first().getByTestId('wf-trigger-test').click();
  await t('wf-watchdog-log').first().waitFor();
  const logText = await t('wf-watchdog-history').innerText();
  assert.ok(logText.includes('Watchdog') || logText.includes('Float erosion'), `expected watchdog log entry, got: ${logText}`);

  await t('wf-tab-runs').click();
  await t('wf-timeline').waitFor();
  const tlText = await t('wf-timeline').innerText();
  assert.ok(tlText.includes('DCMA score') && tlText.includes('dcma-14'), 'Test trigger fired real workflowRunner.ts');

  const wfDesktop = await pg.evaluate(() => {
    const vp = document.querySelector('[data-testid="wf-canvas-viewport"]').getBoundingClientRect();
    const rp = document.querySelector('[data-testid="wf-rpanel"]').getBoundingClientRect();
    return {
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      overlap: vp.right > rp.left + 1,
    };
  });
  assert.ok(wfDesktop.overflow <= 2, `desktop workflows overflow ${wfDesktop.overflow}`);
  assert.equal(wfDesktop.overlap, false, 'workflows canvas and right panel do not overlap');

  await t('desk-rail-inbox').click();
  await t('collab-inbox').waitFor();
  const inboxText = await t('collab-inbox').innerText();
  assert.ok(inboxText.includes('Watchdog') && inboxText.includes('Float erosion'), 'watchdog result logged to Inbox');

  await pg.reload();
  await ensureSimpleDesk(pg, t);
  await t('desk-tab-workflows').click();
  await t('wf-tab-triggers').click();
  await t('wf-triggers-panel').waitFor();
  assert.equal(await t('wf-trigger-card').count(), 4, 'all 4 triggers persisted across reload');
  assert.equal(await t('wf-watchdog-log').count(), 1, 'watchdog log persisted across reload');

  await t('wf-open-drive').click();
  await t('solvarium-drive-drawer').waitFor();
  await t('drive-src-org').click();
  assert.equal(await pg.locator('[data-testid^="drive-item-org:"]').count(), 1, 'org-shared playbook persisted across reload');
  await t('drive-tab-macros').click();
  assert.equal(await t('drive-macro-row').count(), 1, 'workspace variable persisted across reload');

  await pg.setViewportSize({ width: 390, height: 844 });
  await t('drive-tab-library').click();
  await t('drive-src-all').click();
  const mobileDrive = await pg.evaluate(() => {
    const drawer = document.querySelector('[data-testid="solvarium-drive-drawer"]').getBoundingClientRect();
    return {
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      drawerRight: drawer.right,
      vw: window.innerWidth,
    };
  });
  assert.ok(mobileDrive.overflow <= 2, `mobile Drive overflow ${mobileDrive.overflow}`);
  assert.ok(mobileDrive.drawerRight <= mobileDrive.vw + 2, 'mobile Drive fits 390px viewport');

  await t('drive-close').click();
  await t('solvarium-drive-drawer').waitFor({ state: 'detached' });
  const mobileTriggersOverflow = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(mobileTriggersOverflow <= 2, `mobile Triggers overflow ${mobileTriggersOverflow}`);

  assert.deepEqual(pageErrors, [], `pageErrors: ${pageErrors.join('; ')}`);
  assert.deepEqual(consoleErrors, [], `consoleErrors: ${consoleErrors.join('; ')}`);
  console.log('PASS warp5 Solvarium Drive & Watchdog Triggers Playwright UI (1440x900 + 390x844, 0 errors, 0 overlap, 0 overflow)');
} finally {
  await browser.close();
  await server.stop();
}
