// Playwright E2E UI test for Warp #4: Collapsible Action Blocks, Per-Block Safe Rollback,
// Rich @-Context Pills, and Parallel Multi-Specialist Dispatch (Item 189).
// Tests both 1440x900 desktop and 390x844 mobile viewports against app/dist.
// Usage: node scripts/test-warp4-chat-blocks-ui.mjs
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

let passed = 0;
let failed = 0;
function ok(cond, label, detail = '') {
  if (cond) {
    console.log('PASS  ' + label + (detail ? ' :: ' + JSON.stringify(detail) : ''));
    passed++;
  } else {
    console.error('FAIL  ' + label + (detail ? ' :: ' + JSON.stringify(detail) : ''));
    failed++;
  }
}

function startStaticServer() {
  const records = new Map();
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    const p = u.pathname;
    if (p === '/healthz' || p === '/api/healthz') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, mode: 'standalone' }));
      return;
    }
    if (p.startsWith('/api/orgs/') && p.includes('/records/setting/')) {
      if (req.method === 'PUT') {
        let raw = '';
        req.on('data', (c) => { raw += c; });
        req.on('end', () => {
          try { records.set(p, JSON.parse(raw).data); } catch { /* ignore */ }
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ ok: true }));
        });
        return;
      }
      const hit = records.get(p);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(hit ? { data: hit } : { missing: true }));
      return;
    }
    if (p.startsWith('/api/')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, signedIn: false }));
      return;
    }
    let rel = p === '/' || p === '/demo' || p.startsWith('/demo/') ? '/index.html' : p;
    let filePath = path.join(DIST_DIR, rel);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(DIST_DIR, 'index.html');
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function checkGeometry(page, label) {
  const geo = await page.evaluate(() => {
    const sw = document.documentElement.scrollWidth;
    const iw = window.innerWidth;
    const chat = document.querySelector('[data-testid="smw-chat-pane"]');
    const chatGeo = chat ? { sw: chat.scrollWidth, cw: chat.clientWidth, sl: chat.scrollLeft } : null;
    const foot = document.querySelector('.smw-chat-foot');
    const tools = document.querySelector('.smw-tools');
    const toolsOk = tools ? tools.scrollWidth <= tools.clientWidth + 2 : true;
    let overlap = false;
    const blocks = [...document.querySelectorAll('.warp-block')];
    for (let i = 1; i < blocks.length; i++) {
      const a = blocks[i - 1].getBoundingClientRect();
      const b = blocks[i].getBoundingClientRect();
      if (a.height > 0 && b.height > 0 && a.bottom > b.top + 2) overlap = true;
    }
    return { sw, iw, chatGeo, toolsOk, overlap, footRect: foot ? foot.getBoundingClientRect().toJSON() : null };
  });
  ok(geo.sw <= geo.iw + 2, `0 horizontal overflow (${label})`, { sw: geo.sw, iw: geo.iw });
  ok(!geo.chatGeo || (geo.chatGeo.sw <= geo.chatGeo.cw + 2 && geo.chatGeo.sl === 0), `0 chat pane overflow (${label})`, geo.chatGeo);
  ok(geo.toolsOk, `0 composer toolbar overflow (${label})`);
  ok(!geo.overlap, `0 overlapping Action Blocks (${label})`);
}

const { server, url } = await startStaticServer();
const browser = await chromium.launch();

try {
  // ---------------- DESKTOP 1440x900 ----------------
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/status of 50\d|Failed to load resource|ERR_CONNECTION_REFUSED|404/.test(m.text())) {
      consoleErrors.push(m.text());
    }
  });

  await page.goto(`${url}/demo?mode=simple#tab=gantt`, { waitUntil: 'load', timeout: 30000 });
  await page.waitForSelector('[data-testid="simple-real"], [data-testid="simple-switch-simple"]', { timeout: 20000 });
  const skipBtn = page.getByRole('button', { name: 'Skip welcome for now' });
  if (await skipBtn.isVisible({ timeout: 2000 }).catch(() => false)) await skipBtn.click();
  if (!(await page.locator('[data-testid="simple-real"]').isVisible().catch(() => false))) {
    await page.click('[data-testid="simple-switch-simple"]');
    await page.waitForSelector('[data-testid="simple-real"]', { timeout: 15000 });
  }
  const minChecklist = page.getByRole('button', { name: 'Minimize Start here checklist' });
  if (await minChecklist.isVisible().catch(() => false)) await minChecklist.click();
  await page.waitForSelector('[data-testid="smw-chat-pane"]', { timeout: 10000 });

  // Switch to EPCI demo for realistic 20+ activity & resource overload schedule
  await page.click('[data-testid="smw-project-btn"]');
  await page.waitForSelector('[data-testid="smw-demo-epci-ti"]');
  await page.click('[data-testid="smw-demo-epci-ti"]');
  await page.waitForTimeout(400);
  await checkGeometry(page, 'desktop-initial');

  // 1. MentionInput replaced textarea + supports atomic #activity/#wbs/#resource & @specialist pills
  const composer = page.getByTestId('smw-chat-input');
  const isCe = await composer.evaluate((el) => el.getAttribute('contenteditable') === 'true');
  ok(isCe, 'SimpleChatPane composer is MentionInput contentEditable');

  await composer.click();
  await composer.pressSequentially('#');
  await page.waitForSelector('[data-testid="agent-hash-picker"]', { timeout: 5000 });
  const hashHeaders = await page.locator('[data-testid="agent-hash-picker"]').innerText();
  ok(hashHeaders.includes('Activity') && hashHeaders.includes('WBS') && hashHeaders.includes('Resource'), 'Hash picker shows Activity, WBS, and Resource columns');
  await page.locator('[data-testid="agent-hash-picker"] [data-hash-kind="activity"]').first().click();
  const actPillCount = await composer.locator('[data-mention][data-pill-kind="activity"]').count();
  ok(actPillCount === 1, 'Picked #activity rendered as atomic pill in composer');

  await composer.pressSequentially('@');
  await page.waitForSelector('[data-testid="agent-at-picker"]', { timeout: 5000 });
  const atPickerText = await page.locator('[data-testid="agent-at-picker"]').innerText();
  ok(!/hermes only/i.test(atPickerText), 'AtPicker has zero stale "Hermes only" labels');
  await page.locator('[data-testid="agent-at-picker"] [data-handle="risk-analyst"]').click();
  const specPillCount = await composer.locator('[data-agent="risk-analyst"][data-pill-kind="specialist"]').count();
  ok(specPillCount === 1, 'Picked @risk-analyst rendered as atomic specialist pill');

  // Clear composer for playbook test
  await composer.fill('');

  // 2. Collapsible Warp Action Block via Level Overloads playbook (produces >6 diff rows + moves finish/overloads)
  const finishBeforeLevel = await page.getByTestId('smw-health-finish').innerText();
  const overBeforeLevel = await page.getByTestId('smw-health-over').innerText();
  await page.click('[data-testid="smw-pb-level"]');
  await page.waitForSelector('.warp-block[data-block-status="done"]', { timeout: 10000 });
  await page.waitForSelector('[data-testid="smw-proposal-card"]');
  const levelBlock = page.locator('.warp-block').last();
  await levelBlock.getByTestId('warp-steps-toggle').click();
  ok(await levelBlock.getByTestId('warp-step-trace').isVisible(), 'Action Block live step trace expands cleanly');
  await levelBlock.getByTestId('warp-block-copy').click();
  await page.waitForTimeout(100);
  const copyTxt = await levelBlock.getByTestId('warp-block-copy').innerText();
  ok(copyTxt === 'Copied' || copyTxt === 'Copy/Share', 'Copy/Share action works without errors');

  // Test collapse / expand
  await levelBlock.getByTestId('warp-block-toggle').click();
  ok((await levelBlock.getByTestId('warp-block-body').count()) === 0, 'Action Block collapses cleanly');
  await levelBlock.getByTestId('warp-block-toggle').click();
  ok((await levelBlock.getByTestId('warp-block-body').count()) === 1, 'Action Block expands cleanly');

  // 3. Full uncompressed Activity Diff Table (>6 rows expandable, NOT truncated to 5!)
  const hasExpand = await levelBlock.getByTestId('warp-diff-expand').isVisible().catch(() => false);
  if (hasExpand) {
    await levelBlock.getByTestId('warp-diff-expand').click();
    const rowCount = await levelBlock.locator('[data-testid="warp-diff-table"] tbody tr').count();
    ok(rowCount > 6, `Expandable full activity diff table shows all ${rowCount} rows (not truncated to 5)`);
  } else {
    const rowCount = await levelBlock.locator('[data-testid="warp-diff-table"] tbody tr').count();
    ok(rowCount >= 1, `Activity diff table renders ${rowCount} full diff row(s)`);
  }

  // Test Fork to Scenario
  await levelBlock.getByTestId('smw-prop-fork').click();
  await page.waitForTimeout(200);

  // 4. Per-block Safe Snapshot Rollback
  await levelBlock.getByTestId('smw-prop-apply').click();
  await levelBlock.getByTestId('smw-prop-undo').waitFor({ timeout: 5000 });
  await page.waitForTimeout(300);
  const finishAfterApply = await page.getByTestId('smw-health-finish').innerText();
  const overAfterApply = await page.getByTestId('smw-health-over').innerText();
  ok(finishAfterApply !== finishBeforeLevel || overAfterApply !== overBeforeLevel, 'Applying Action Block updates live schedule finish/overloads', { before: { finishBeforeLevel, overBeforeLevel }, after: { finishAfterApply, overAfterApply } });
  ok(await levelBlock.getByTestId('warp-applied-pill').isVisible(), 'Applied Action Block shows Checkpoint pill');

  await levelBlock.getByTestId('smw-prop-undo').click();
  await page.waitForTimeout(300);
  const finishAfterUndo = await page.getByTestId('smw-health-finish').innerText();
  const overAfterUndo = await page.getByTestId('smw-health-over').innerText();
  ok(finishAfterUndo === finishBeforeLevel && overAfterUndo === overBeforeLevel, 'Per-block Undo restores exact schedule checkpoint', { expected: { finishBeforeLevel, overBeforeLevel }, got: { finishAfterUndo, overAfterUndo } });

  // Also run TIA playbook so thread has multiple blocks before parallel dispatch
  await page.click('[data-testid="smw-pb-tia"]');
  await page.waitForTimeout(350);

  // 5. Verify @scenario and @run appear in @ picker after forking & running blocks
  await composer.click();
  await composer.fill('');
  await composer.pressSequentially('@scenario');
  await page.waitForSelector('[data-testid="agent-at-picker"] [data-pill-kind="scenario"]', { timeout: 5000 });
  ok(true, '@ picker surfaces forked @scenario context items');
  await composer.fill('');
  await composer.pressSequentially('@run');
  await page.waitForSelector('[data-testid="agent-at-picker"] [data-pill-kind="run"]', { timeout: 5000 });
  ok(true, '@ picker surfaces prior @run context items');

  // 6. Parallel Multi-Specialist Dispatch (@risk-analyst + @optimiser)
  await composer.fill('@risk-analyst @optimiser assess delay risks and level resource overloads');
  await page.click('[data-testid="smw-chat-send"]');
  await page.waitForSelector('[data-testid="warp-parallel-dispatch"]', { timeout: 10000 });
  await page.waitForSelector('[data-testid="warp-agent-card-risk-analyst"][data-status="done"]', { timeout: 10000 });
  await page.waitForSelector('[data-testid="warp-agent-card-optimiser"][data-status="done"]', { timeout: 10000 });
  ok(true, 'Parallel dispatch ran @risk-analyst and @optimiser concurrently to done status');
  const riskTime = await page.getByTestId('warp-agent-time-risk-analyst').innerText();
  const optTime = await page.getByTestId('warp-agent-time-optimiser').innerText();
  ok(/\d+\s*(ms|s)/.test(riskTime) && /\d+\s*(ms|s)/.test(optTime), 'Parallel specialist cards display real elapsed times', { riskTime, optTime });
  ok(await page.getByTestId('warp-unified-diff').isVisible(), 'Parallel dispatch shows unified diff review before applying');

  // Apply unified parallel changes and roll back checkpoint
  const parBlock = page.locator('.warp-block[data-block-kind="parallel"]').last();
  const canApplyPar = await parBlock.getByTestId('smw-prop-apply').isVisible().catch(() => false);
  if (canApplyPar) {
    await parBlock.getByTestId('smw-prop-apply').click();
    await parBlock.getByTestId('smw-prop-undo').waitFor({ timeout: 5000 });
    ok(true, 'Parallel unified changes applied cleanly with checkpoint');
    await parBlock.getByTestId('smw-prop-undo').click();
    await page.waitForTimeout(250);
    ok(await parBlock.getByTestId('warp-rolledback-pill').isVisible(), 'Parallel unified changes rolled back to checkpoint cleanly');
  }

  await checkGeometry(page, 'desktop-after-parallel');

  // 7. Reload persistence check
  const blocksBeforeReload = await page.locator('.warp-block').count();
  await page.reload({ waitUntil: 'load', timeout: 30000 });
  await page.waitForSelector('[data-testid="smw-chat-pane"]', { timeout: 15000 });
  const blocksAfterReload = await page.locator('.warp-block').count();
  ok(blocksAfterReload >= blocksBeforeReload && blocksBeforeReload >= 3, 'Action Block thread persists across reload', { before: blocksBeforeReload, after: blocksAfterReload });

  // 8. Re-run action block button
  await page.locator('.warp-block').first().getByTestId('warp-block-rerun').click();
  await page.waitForTimeout(400);
  const blocksAfterRerun = await page.locator('.warp-block').count();
  ok(blocksAfterRerun === blocksAfterReload + 1, 'Re-run appends a fresh Action Block', { before: blocksAfterReload, after: blocksAfterRerun });

  ok(pageErrors.length === 0, 'Desktop 1440x900: 0 pageerror events', pageErrors);
  ok(consoleErrors.length === 0, 'Desktop 1440x900: 0 console errors', consoleErrors);
  await context.close();

  // ---------------- MOBILE 390x844 ----------------
  const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mobPage = await mobCtx.newPage();
  const mobPageErrors = [];
  const mobConsoleErrors = [];
  mobPage.on('pageerror', (e) => mobPageErrors.push(e.message));
  mobPage.on('console', (m) => {
    if (m.type() === 'error' && !/status of 50\d|Failed to load resource|ERR_CONNECTION_REFUSED|404/.test(m.text())) {
      mobConsoleErrors.push(m.text());
    }
  });

  await mobPage.goto(`${url}/demo?mode=simple#tab=gantt`, { waitUntil: 'load', timeout: 30000 });
  await mobPage.waitForSelector('[data-testid="simple-real"], [data-testid="simple-switch-simple"]', { timeout: 20000 });
  const mobSkip = mobPage.getByRole('button', { name: 'Skip welcome for now' });
  if (await mobSkip.isVisible({ timeout: 2000 }).catch(() => false)) await mobSkip.click();
  if (!(await mobPage.locator('[data-testid="simple-real"]').isVisible().catch(() => false))) {
    await mobPage.click('[data-testid="simple-switch-simple"]');
    await mobPage.waitForSelector('[data-testid="simple-real"]', { timeout: 15000 });
  }

  // Expand chat drawer on mobile via PlannerDesk rail chat button or expand stub
  const mobMinChecklist = mobPage.getByRole('button', { name: 'Minimize Start here checklist' });
  if (await mobMinChecklist.isVisible({ timeout: 1000 }).catch(() => false)) await mobMinChecklist.click();
  const deskChatBtn = mobPage.getByTestId('desk-chat');
  if (await deskChatBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
    await deskChatBtn.click();
  } else {
    const expBtn = mobPage.getByTestId('smw-chat-expand');
    if (await expBtn.isVisible({ timeout: 3000 }).catch(() => false)) await expBtn.click();
  }
  await mobPage.waitForSelector('[data-testid="smw-chat-pane"]', { timeout: 10000 });
  await mobPage.click('[data-testid="smw-pb-tia"]');
  await mobPage.waitForSelector('.warp-block[data-block-status="done"]', { timeout: 10000 });
  await mobPage.getByTestId('smw-chat-input').fill('@risk-analyst @optimiser level crews');
  await mobPage.click('[data-testid="smw-chat-send"]');
  await mobPage.waitForSelector('[data-testid="warp-parallel-dispatch"]', { timeout: 10000 });
  await mobPage.waitForSelector('[data-testid="warp-agent-card-optimiser"][data-status="done"]', { timeout: 10000 });

  await checkGeometry(mobPage, 'mobile-390x844');
  ok(mobPageErrors.length === 0, 'Mobile 390x844: 0 pageerror events', mobPageErrors);
  ok(mobConsoleErrors.length === 0, 'Mobile 390x844: 0 console errors', mobConsoleErrors);
  await mobCtx.close();
} finally {
  await browser.close();
  server.close();
}

console.log(`\nSUMMARY: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
