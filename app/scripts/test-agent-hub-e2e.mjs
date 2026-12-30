// Full-stack live Playwright E2E test for Agent Hub Revamp (Waves A + B + C) against the compiled Rust solvarium-server.
// Zero API mocks: hits live /api/ai/*, /api/mcp/clients, /api/skills/playbooks, and /api/chat/* endpoints!
// Usage: UI_URL=http://127.0.0.1:<port> node scripts/test-agent-hub-e2e.mjs
import { chromium } from 'playwright';

const BASE = (process.env.SOLVARIUM_AUTH_UI_URL || process.env.UI_URL || 'http://127.0.0.1:33039').replace(/\/$/, '');
const PERSONAL_BOTS = ['Zedd Hermes', 'Worker 1', 'Worker 2', 'Worker 3', 'Worker 4', 'Worker 5', 'Grabber Bot', '2nd Brain', 'Suhu PMT'];
const tid = (id) => '[data-testid="' + id + '"]';

let fails = 0, passed = 0;
const ok = (c, m) => {
  if (c) passed++;
  else fails++;
  console.log((c ? '  ✓ ' : '  ✗ ') + m);
};

async function ensureSignedIn(ctx) {
  const creds = { email: 'e2e@example.test', password: 'TestPassword1234!', orgName: 'E2E Org', name: 'E2E Planner' };
  const r = await ctx.request.post(BASE + '/api/auth/signup', { data: creds });
  if (r.status() !== 200) {
    const l = await ctx.request.post(BASE + '/api/auth/login', { data: { email: creds.email, password: creds.password } });
    if (l.status() !== 200) {
      throw new Error('Auth failed: signup=' + r.status() + ' login=' + l.status() + ' ' + await l.text());
    }
  }
}

async function runApiProof(page) {
  console.log('\n[1] Live Rust API Proof (zero mocks)');
  const api = async (path, init) => page.evaluate(async ({ p, opt }) => {
    const r = await fetch(p, { headers: { 'Content-Type': 'application/json' }, ...opt });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* non-json */ }
    return { status: r.status, ct: r.headers.get('content-type') || '', json, text };
  }, { p: path, opt: init });

  const setup = await api('/api/ai/setup', { method: 'GET' });
  ok(setup.status === 200 && setup.json && setup.json.providers, 'GET /api/ai/setup -> 200 with providers');

  const disc = await api('/api/ai/providers/discover-local', { method: 'POST', body: '{}' });
  ok(disc.status === 200 && disc.json && disc.json.ok === true && Array.isArray(disc.json.discovered),
    `POST /api/ai/providers/discover-local -> 200 (discovered ${disc.json && disc.json.discovered ? disc.json.discovered.length : 0} local servers)`);

  const doc = await api('/api/ai/doctor/run', { method: 'POST', body: '{}' });
  ok(doc.status === 200 && doc.json && Array.isArray(doc.json.checks) && doc.json.checks.length >= 6,
    `POST /api/ai/doctor/run -> 200 (${doc.json ? doc.json.passed : 0} passed, ${doc.json ? doc.json.failed : 0} failed)`);

  const clients = await api('/api/mcp/clients', { method: 'GET' });
  ok(clients.status === 200 && clients.json && Array.isArray(clients.json.clients) && clients.json.clients.length === 7,
    `GET /api/mcp/clients -> 200 (${clients.json && clients.json.clients ? clients.json.clients.length : 0} clients)`);

  const pbs = await api('/api/skills/playbooks', { method: 'GET' });
  ok(pbs.status === 200 && pbs.json && pbs.json.builtinCount === 29 && pbs.json.checkCount === 19 && pbs.json.workflowCount === 10,
    `GET /api/skills/playbooks -> 200 (builtin=${pbs.json && pbs.json.builtinCount}, check=${pbs.json && pbs.json.checkCount}, workflow=${pbs.json && pbs.json.workflowCount})`);

  const askBlocked = await api('/api/chat/execute', {
    method: 'POST',
    body: JSON.stringify({ message: 'crash A1 by 5d', mode: 'ask', stream: false }),
  });
  ok(askBlocked.status === 200 && askBlocked.json && askBlocked.json.requires_edit_mode === true,
    'POST /api/chat/execute in Ask only blocks mutation with requires_edit_mode=true');

  const sampleProj = {
    name: 'Helios Offshore Platform — Phase 2',
    horizon: 365,
    defaultCal: 'default',
    activities: [
      { id: 'A1', name: 'Engineering', dur: 10, preds: [] },
      { id: 'A2', name: 'Fabrication', dur: 20, preds: [{ id: 'A1', type: 'FS', lag: 0 }] },
      { id: 'M1', name: 'Ready Milestone', dur: 0, preds: [{ id: 'A2', type: 'FS', lag: 0 }] },
    ],
    resources: [],
    calendars: [
      { id: 'default', name: '7-day', day0: 0, horizon: 365, week: [true, true, true, true, true, true, true] },
    ],
  };
  const dry = await api('/api/chat/dry-run', {
    method: 'POST',
    body: JSON.stringify({ mode: 'edit', project: sampleProj, ops: [{ op: 'set_duration', activityId: 'A2', dur: 15 }] }),
  });
  ok(dry.status === 200 && dry.json && dry.json.ok && dry.json.diff && dry.json.diff.deltaDays === -5,
    `POST /api/chat/dry-run -> 200 (deltaDays=${dry.json && dry.json.diff ? dry.json.diff.deltaDays : 'n/a'})`);

  if (dry.json && dry.json.diff && dry.json.diff.diffId) {
    const discDiff = await api('/api/chat/apply-diff', {
      method: 'POST',
      body: JSON.stringify({ diffId: dry.json.diff.diffId, action: 'discard' }),
    });
    ok(discDiff.status === 200 && discDiff.json && discDiff.json.discarded === true, 'POST /api/chat/apply-diff discard -> 200');
  }
}

const browser = await chromium.launch();
try {
  for (const vp of [{ width: 1790, height: 1000 }, { width: 1280, height: 800 }]) {
    const label = `${vp.width}x${vp.height}`;
    console.log(`\n=== Viewport ${label} ===`);
    const ctx = await browser.newContext({ viewport: vp });
    await ctx.addInitScript(() => {
      try {
        localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false }));
      } catch { /* ignore */ }
    });
    const page = await ctx.newPage();
    const pageErrors = [], consoleErrors = [], failedUrls = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('response', (r) => { if (r.status() >= 400) failedUrls.push(r.status() + ' ' + r.url()); });
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

    await ensureSignedIn(ctx);
    await page.goto(BASE + '/#tab=gantt', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1200);

    // Run live API proof once on first viewport
    if (vp.width === 1790) {
      await runApiProof(page);
    }

    // Check overflow on main workspace
    const ovMain = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
    ok(ovMain, `${label}: 0 horizontal overflow on Gantt workspace`);

    // 2. Settings -> Models (F215) & Skedy's team clean-room proof
    await page.goto(BASE + '/#tab=models', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector(tid('hub-panel-models'), { timeout: 15000 });
    const teamText = await page.locator(tid('models-agents')).innerText();
    const foundPersonal = PERSONAL_BOTS.filter((b) => teamText.includes(b));
    ok(foundPersonal.length === 0, `${label}: 0 personal bots in Skedy's team`);
    ok(!teamText.includes('Hermes only'), `${label}: 0 dead "Hermes only" badges`);
    const rowCount = await page.locator('[data-testid^="agent-row-"]').count();
    ok(rowCount === 10, `${label}: exactly 10 runnable specialists (${rowCount})`);

    // Discover Local live click
    await page.locator(tid('hub-discover-local')).click();
    await page.waitForSelector(tid('hub-notice'), { timeout: 10000 });
    ok(true, `${label}: F215 Discover Local completed live`);

    // Test F215 key save / mask / blank-preserve / disconnect on claude
    await page.locator(tid('hub-provider-cfg-claude')).click();
    await page.waitForSelector(tid('hub-provider-form-claude'));
    await page.locator(tid('hub-provider-form-claude') + ' input[type="password"]').fill('sk-ant-test-99887766');
    await page.locator(tid('hub-provider-save-claude')).click();
    await page.waitForTimeout(400);
    const claudeRow = await page.locator(tid('hub-provider-claude')).innerText();
    ok(claudeRow.includes('sk-a') && !claudeRow.includes('99887766'.slice(0, 4)), `${label}: Claude key masked (raw secret never shown)`);
    await page.locator(tid('hub-provider-disconnect-claude')).click();
    await page.waitForTimeout(300);

    // Check consolidated 9-page Settings nav
    const navCount = await page.locator('[data-testid="aic-nav"] button').count();
    ok(navCount === 9, `${label}: Settings consolidated to 9 pages (${navCount})`);

    // Check F215 Memory & Permissions tabs via Settings nav
    await page.locator(tid('settings-nav-memory')).click();
    await page.waitForSelector(tid('hub-ext-agents'));
    const extCount = await page.locator('[data-testid^="hub-ext-"]').count();
    ok(extCount >= 7, `${label}: Memory tab lists external MCP clients (${extCount})`);

    // 3. Return to Gantt & test AI Agents top menu + F173 + F216 + F206 + F217
    await page.goto(BASE + '/#tab=gantt', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(800);

    // Open F216 Check Setup Doctor via URL window route
    await page.goto(BASE + '/#tab=gantt&r=F216', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector(tid('f216-doctor-table'), { timeout: 15000 });
    await page.waitForTimeout(1500);
    const docSummary = await page.locator(tid('f216-summary')).innerText();
    ok(docSummary.includes('Done:') || docSummary.includes('passed'), `${label}: F216 Doctor live summary (${docSummary.trim()})`);
    await page.locator(tid('f216-btn-copy')).click();

    // Open F173 Connect AI Agents
    await page.goto(BASE + '/#tab=gantt&r=F173', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector(tid('f173-connect-clients'), { timeout: 15000 });
    const f173Rows = await page.locator('[data-testid="f173-connect-clients"] > [data-testid^="f173-client-"]').count();
    ok(f173Rows === 7, `${label}: F173 Connect AI Agents renders 7 external clients (${f173Rows})`);

    // Open F206 Skills Manager
    await page.goto(BASE + '/#tab=gantt&r=F206', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector(tid('f206-skills-table'), { timeout: 15000 });
    await page.waitForTimeout(500);
    const f206Rows = await page.locator('[data-testid^="f206-pb-"]').count();
    ok(f206Rows >= 29, `${label}: F206 Skills renders >= 29 playbooks (${f206Rows})`);

    // Open F217 Schedule Chat floating window
    await page.goto(BASE + '/#tab=gantt&r=F217', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector(tid('chat-panel-root'), { timeout: 15000 });

    // Test / autocomplete
    await page.locator(tid('chat-input')).fill('/what');
    await page.waitForSelector(tid('chat-autocomplete'), { timeout: 5000 });
    const acText = await page.locator(tid('chat-autocomplete')).innerText();
    ok(acText.includes('/what-if-options'), `${label}: F217 / autocomplete lists /what-if-options`);

    // Test @ autocomplete
    await page.locator(tid('chat-input')).fill('@sched');
    await page.waitForSelector(tid('chat-autocomplete'), { timeout: 5000 });
    const atText = await page.locator(tid('chat-autocomplete')).innerText();
    ok(atText.includes('@schedule-analyst'), `${label}: F217 @ autocomplete lists @schedule-analyst`);

    // Test Ask only mutation block -> Switch to Edit & Retry
    await page.locator(tid('chat-input')).fill('crash A1 by 5d');
    await page.locator(tid('f217-send')).click();
    await page.waitForSelector(tid('chat-switch-edit-retry'), { timeout: 10000 });
    ok(true, `${label}: F217 Ask only blocks edit and shows Switch to Edit & Retry`);

    await page.locator(tid('chat-switch-edit-retry')).click();
    await page.waitForSelector(tid('chat-dryrun-diff'), { timeout: 10000 });
    const modeVal = await page.locator(tid('chat-mode-select')).inputValue();
    ok(modeVal === 'edit', `${label}: Switch to Edit & Retry switched composer mode to edit`);
    await page.locator(tid('chat-diff-discard')).click();
    await page.waitForSelector(tid('chat-diff-status'), { timeout: 5000 });
    ok(true, `${label}: F217 Rust CPM Dry-Run Diff rendered and Discard succeeded`);

    // Test driving path table + Copy table for Excel
    await page.locator(tid('chat-input')).fill('show critical path table');
    await page.locator(tid('f217-send')).click();
    await page.waitForSelector(tid('chat-copy-excel'), { timeout: 10000 });
    ok(true, `${label}: F217 renders Markdown table with Copy table for Excel`);
    await page.locator(tid('chat-copy-excel')).first().click();

    const ovEnd = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
    ok(ovEnd, `${label}: 0 horizontal overflow after all Wave C flows`);
    ok(pageErrors.length === 0, `${label}: 0 pageerrors (got ${pageErrors.length}${pageErrors.length ? ': ' + pageErrors[0] : ''})`);
    const hubApiErrors = failedUrls.filter((u) => /\/api\/(ai|mcp\/clients|skills\/playbooks|chat)\b/.test(u));
    ok(hubApiErrors.length === 0, `${label}: 0 API errors on Wave A/B/C routes (got ${hubApiErrors.length}${hubApiErrors.length ? ': ' + hubApiErrors.join(', ') : ''})`);
    const nonExpectedConsole = consoleErrors.filter((e) => !e.includes('status of 404'));
    ok(nonExpectedConsole.length === 0, `${label}: 0 runtime console.errors (got ${nonExpectedConsole.length}${nonExpectedConsole.length ? ': ' + nonExpectedConsole[0] : ''})`);
    await ctx.close();
  }
} finally {
  await browser.close();
}

console.log(`\nFull-stack Agent Hub E2E: ${passed} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
