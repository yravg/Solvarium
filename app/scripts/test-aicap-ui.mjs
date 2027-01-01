// UI walk of the consolidated Models, Permissions and Quality pages, plus the local agent inventory API.
// Use a disposable local model setup server to exercise host validation and fallback persistence.
// Puts the setup back as it found it (Local hosts and the fallback order). SHOTS=<dir> also saves light and dark screenshots of each pane.
// Usage: node scripts/test-aicap-ui.mjs   (dev server on :33033, or UI_URL=...)
import { chromium } from 'playwright';
import { join } from 'node:path';

const BASE = process.env.UI_URL || 'http://localhost:33033', SHOTS = process.env.SHOTS || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const api = async (path, init) => {
  const response = await fetch(BASE + path, { ...init, headers: { 'content-type': 'application/json' } });
  if (!response.ok) throw new Error(path + ' returned HTTP ' + response.status);
  return response.json();
};
const setupPath = '/api/model-setup';
const readSetup = () => api(setupPath);
const before = await readSetup();
const putSetup = data => api(setupPath, { method: 'PUT', body: JSON.stringify(data) });
if (!Array.isArray(before.localHosts) || !before.providers || !before.orchestration) {
  throw new Error('AI Capabilities requires the local model setup API');
}
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
const page = await ctx.newPage(), errors = [];
page.on('pageerror', e => errors.push(e.message));
const saveFrom = async action => {
  const [response] = await Promise.all([
    page.waitForResponse(r => new URL(r.url()).pathname === setupPath && r.request().method() === 'PUT'),
    action(),
  ]);
  return response;
};
const shot = async (name) => { if (!SHOTS) return; for (const scheme of ['light', 'dark']) { await page.emulateMedia({ colorScheme: scheme }); await page.waitForTimeout(300); await page.screenshot({ path: join(SHOTS, name + '-' + scheme + '.png') }); } await page.emulateMedia({ colorScheme: 'light' }); };
try {
  await page.goto(BASE + '/#tab=models');
  await page.waitForSelector('[data-testid=models-tab]', { timeout: 60000 });
  await page.getByTestId('aic-hosts').waitFor();
  const nav = await page.getByTestId('aic-nav').locator('button').evaluateAll(buttons => buttons.map(button => button.dataset.testid));
  const expectedNav = [
    'models-tab-conn', 'settings-nav-capabilities', 'settings-nav-memory', 'settings-nav-permissions',
    'settings-nav-developers', 'models-tab-bench', 'settings-nav-general', 'settings-nav-team', 'settings-nav-updates',
  ];
  ok(JSON.stringify(nav) === JSON.stringify(expectedNav), 'All nine consolidated Settings pages appear in order');
  ok(await page.getByTestId('hub-panel-models').isVisible() &&
    await page.getByTestId('hub-providers-list').locator('[data-testid^=hub-provider-status-]').count() >= 11,
  'Models opens first and lists every provider with a status');
  ok(await page.getByTestId('hub-provider-openai').isVisible() && await page.getByTestId('hub-provider-gemini').isVisible(), 'OpenAI and Google Gemini have a row');
  await shot('accounts');

  // Local hosts: add one, a metadata address is refused with a visible error, remove it again
  await page.fill('[data-testid=aic-host-input]', '192.168.1.20');
  ok((await saveFrom(() => page.getByTestId('aic-host-add').click())).ok(), 'Local host save was accepted by the server');
  await page.waitForSelector('[data-testid="aic-host-192.168.1.20"]', { timeout: 5000 }).catch(() => null);
  ok(await page.isVisible('[data-testid="aic-host-192.168.1.20"]'), 'Local hosts: 192.168.1.20 added');
  await page.reload();
  await page.getByTestId('aic-host-192.168.1.20').waitFor();
  ok((await readSetup()).localHosts.includes('192.168.1.20'), 'Allowed host is restored from disk on reload');
  await page.fill('[data-testid=aic-host-input]', '169.254.169.254');
  ok((await saveFrom(() => page.getByTestId('aic-host-add').click())).status() === 400, 'Metadata address save was rejected by the server');
  await page.waitForSelector('[data-testid=aic-hosts-err]', { timeout: 5000 }).catch(() => null);
  ok(/metadata/.test(await page.textContent('[data-testid=aic-hosts-err]').catch(() => '')), 'Local hosts: a cloud metadata address is refused with a visible reason');
  await saveFrom(() => page.getByTestId('aic-host-192.168.1.20').getByRole('button').click());
  await page.getByTestId('aic-host-192.168.1.20').waitFor({ state: 'hidden' });
  ok(!(await readSetup()).localHosts.includes('192.168.1.20'), 'Local hosts: removed in the UI and on disk');

  // a base URL on the private network that is not in Local hosts is refused when saved
  await page.getByTestId('hub-provider-cfg-custom').click();
  await page.getByTestId('hub-provider-form-custom').getByLabel('Base URL').fill('http://10.9.9.9:8000/v1');
  ok((await saveFrom(() => page.getByTestId('hub-provider-save-custom').click())).status() === 400, 'Unlisted private provider URL was rejected by the server');
  const error = page.getByTestId('hub-notice').and(page.getByRole('alert'));
  await error.waitFor();
  ok(/private network/.test(await error.textContent()), 'Provider save refuses an unlisted private URL and shows the reason');
  ok((await readSetup()).providers.custom?.baseUrl === before.providers.custom?.baseUrl, 'Rejected provider URL was not persisted');

  const setup = await readSetup();
  const agentReceipt = await api(setupPath + '/agents');
  const [skedy, ...agents] = agentReceipt.agents;
  const agentIds = ['claude-code', 'codex', 'gemini-cli', 'opencode', 'cursor-agent', 'antigravity', 'copilot', 'aider', 'goose'];
  ok(skedy.id === 'skedy' && skedy.builtIn && skedy.found && skedy.runs && setup.agents.skedy.on &&
    setup.agents.skedy.providerId === setup.providerId && await page.getByTestId('hub-default-model').isVisible(),
  'Skedy is built in, stays enabled and shares the chat default');
  ok(JSON.stringify(agents.map(agent => agent.id)) === JSON.stringify(agentIds) &&
    agents.every(agent => typeof agent.found === 'boolean'), 'Local inventory reports found and not found for each of the nine CLI entries');
  const runnable = ['claude-code', 'codex', 'gemini-cli', 'opencode'];
  ok(JSON.stringify(agents.filter(agent => agent.runs).map(agent => agent.id)) === JSON.stringify(runnable) &&
    runnable.every(id => typeof setup.agents[id]?.on === 'boolean') &&
    agents.filter(agent => !agent.runs).every(agent => !agent.providerId && !(agent.id in setup.agents)),
  'Only supported local agents expose a persisted enable flag in the setup API');
  await page.getByTestId('settings-nav-permissions').click();
  await page.getByTestId('hub-perm-mode').waitFor();
  ok(await page.getByTestId('hub-perm-mode').isVisible(), 'Permissions exposes the chat apply mode');
  await shot('permissions');

  await page.getByTestId('models-tab-conn').click();
  const order = async () => (await readSetup()).orchestration.fallback.join();
  await page.getByTestId('aic-fallback').waitFor();
  ok(await page.getByTestId('hub-default-model').isVisible() && await page.getByTestId('hub-fast-model').isVisible(),
    'Models shows both the default and faster model routes');
  await saveFrom(() => page.getByTestId('aic-fb-add').selectOption('openai'));
  await page.waitForSelector('[data-testid=aic-fb-openai]', { timeout: 5000 }).catch(() => null);
  await saveFrom(() => page.getByTestId('aic-fb-add').selectOption('lmstudio'));
  await page.waitForSelector('[data-testid=aic-fb-lmstudio]', { timeout: 5000 }).catch(() => null);
  ok(await order() === 'openai,lmstudio', 'Orchestration: two fallbacks saved in order');
  await shot('orchestration');
  await saveFrom(() => page.getByTestId('aic-fb-lmstudio').getByRole('button', { name: 'Move up' }).click());
  ok(await order() === 'lmstudio,openai', 'Orchestration: Move up reorders');
  ok(/not connected/.test(await page.textContent('[data-testid=aic-fb-openai]')), 'Orchestration: a fallback that is not connected says it is skipped');
  await saveFrom(() => page.getByTestId('aic-fb-openai').getByRole('button', { name: 'Remove' }).click());
  ok(await order() === 'lmstudio', 'Orchestration: Remove drops it');

  await page.click('[data-testid=models-tab-bench]');
  ok(await page.isVisible('[data-testid=models-bench]'), 'Accuracy benchmark still opens');
  await page.getByTestId('quality-tab-solvers').click();
  ok(await page.isVisible('[data-testid=models-solvers]'), 'Solvers still opens');
  // Settings > AI Capabilities opens the current Models page from another tab
  await page.evaluate(() => { window.location.hash = '#tab=gantt'; });
  await page.waitForTimeout(800);
  await page.click('[data-testid=settings-toggle]');
  await page.getByTestId('settings-aicap').click();
  await page.getByTestId('hub-panel-models').waitFor();
  ok(await page.getByTestId('aic-hosts').isVisible(), 'Settings > AI Capabilities opens Models and its local controls');
  ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
} finally {
  await putSetup({ localHosts: before.localHosts, orchestration: before.orchestration });
  await browser.close();
}
console.log(fails ? fails + ' failed' : 'all AI Capabilities UI checks passed');
process.exit(fails ? 1 : 0);
