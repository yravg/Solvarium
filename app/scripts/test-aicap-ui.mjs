// UI walk of AI Capabilities, now in Settings (#tab=models opens it on AI Provider Accounts): the settings nav (Agents, AI Provider Accounts, Orchestration, benchmark, solvers),
// Skedy and the detected agents, Local hosts (add, refuse a metadata address, remove), a refused base URL on a card, the fallback order.
// Puts the setup back as it found it (Local hosts and the fallback order). SHOTS=<dir> also saves light and dark screenshots of each pane.
// Usage: node scripts/test-aicap-ui.mjs   (dev server on :33033, or UI_URL=...)
import { chromium } from 'playwright';
import { join } from 'node:path';

const BASE = process.env.UI_URL || 'http://localhost:33033', SHOTS = process.env.SHOTS || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const api = (path, init) => fetch(BASE + path, { ...init, headers: { 'content-type': 'application/json' } }).then(r => r.json());
const before = await api('/api/model-setup');
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const page = await ctx.newPage(), errors = [];
page.on('pageerror', e => errors.push(e.message));
const shot = async (name) => { if (!SHOTS) return; for (const scheme of ['light', 'dark']) { await page.emulateMedia({ colorScheme: scheme }); await page.waitForTimeout(300); await page.screenshot({ path: join(SHOTS, name + '-' + scheme + '.png') }); } await page.emulateMedia({ colorScheme: 'light' }); };
try {
  await page.goto(BASE + '/#tab=models');
  await page.waitForSelector('[data-testid=models-tab]', { timeout: 60000 });
  await page.waitForTimeout(1500);
  const nav = await page.$$eval('[data-testid=aic-nav] h2, [data-testid=aic-nav] button', x => x.map(e => (e.querySelector('span') || e).textContent.trim()));
  ok(nav.slice(0, 10).join('|') === 'AI capabilities|Chat|Agents|Skill Lab|AI Provider Accounts|Orchestration|Quality|Accuracy benchmark|Solvers|Readiness', 'Settings nav (the Models tab moved here): AI capabilities (Chat, Agents, Skill Lab, AI Provider Accounts, Orchestration) then Quality: ' + nav.slice(0, 10).join('|'));
  ok(await page.isVisible('[data-testid=aic-accounts]') && (await page.$$('[data-testid=models-health] [role=img]')).length >= 11, 'AI Provider Accounts opens first, every provider listed (andalai.com left out, D9)');
  ok(await page.isVisible('[data-testid=model-row-openai]') && await page.isVisible('[data-testid=model-row-gemini]'), 'OpenAI and Google Gemini have a row');
  await shot('accounts');

  // Local hosts: add one, a metadata address is refused with a visible error, remove it again
  await page.fill('[data-testid=aic-host-input]', '192.168.1.20');
  await page.click('[data-testid=aic-host-add]');
  await page.waitForSelector('[data-testid="aic-host-192.168.1.20"]', { timeout: 5000 }).catch(() => null);
  ok(await page.isVisible('[data-testid="aic-host-192.168.1.20"]'), 'Local hosts: 192.168.1.20 added');
  await page.fill('[data-testid=aic-host-input]', '169.254.169.254');
  await page.click('[data-testid=aic-host-add]');
  await page.waitForSelector('[data-testid=aic-hosts-err]', { timeout: 5000 }).catch(() => null);
  ok(/metadata/.test(await page.textContent('[data-testid=aic-hosts-err]').catch(() => '')), 'Local hosts: a cloud metadata address is refused with a visible reason');
  await page.click('[data-testid="aic-host-192.168.1.20"] button');
  await page.waitForTimeout(500);
  ok(!(await page.isVisible('[data-testid="aic-host-192.168.1.20"]')), 'Local hosts: removed again');

  // a base URL on the private network that is not in Local hosts is refused when saved
  await page.click('[data-testid=model-row-custom]');
  await page.fill('[data-testid=model-card-custom] input[name=baseUrl]', 'http://10.9.9.9:8000/v1');
  await page.click('[data-testid=model-save-custom]');
  await page.waitForTimeout(800);
  const err = await page.textContent('[data-testid=model-card-custom] [role=alert]').catch(() => '');
  ok(/private network/.test(err), 'card: a private base URL not in Local hosts is refused, the reason is shown (' + err.slice(0, 80) + ')');

  // Agents: Skedy built in with the chat default, the detected CLIs listed honestly
  await page.click('[data-testid=models-tab-agents]');
  await page.waitForSelector('[data-testid=aic-agents]');
  ok(await page.isVisible('[data-testid=aic-agent-skedy] [data-testid=models-default]') && await page.isVisible('[data-testid=models-apply-mode]'), 'Agents: Skedy carries the chat default and the apply mode (nothing removed)');
  const rows = await page.$$eval('[data-testid^=aic-agent-][data-found]', x => x.map(e => e.dataset.testid.replace('aic-agent-', '') + ':' + e.dataset.found));
  ok(rows.length === 8 && rows[0].startsWith('claude-code'), 'Agents: the coding-agent CLIs are listed with found / not found (' + rows.join(', ') + ')');
  const detected = await page.textContent('[data-testid=aic-detected]');
  ok(detected === rows.filter(r => r.endsWith(':1')).length + ' detected', 'Agents: "' + detected + '" matches the rows');
  ok(await page.isVisible('[data-testid=aic-agent-on-claude-code]') && !(await page.$('[data-testid=aic-agent-codex] input')), 'Agents: only Claude Code has an on/off switch (Solvarium cannot run the others)');
  await shot('agents');

  // Orchestration: tasks, add a fallback, move it, remove it
  await page.click('[data-testid=models-tab-orch]');
  await page.waitForSelector('[data-testid=aic-orch]');
  ok(await page.isVisible('[data-testid=aic-task-chat]') && await page.isVisible('[data-testid=aic-task-decide]'), 'Orchestration: who answers each task');
  const order = async () => (await api('/api/model-setup')).orchestration.fallback.join();
  await page.selectOption('[data-testid=aic-fb-add]', 'openai');
  await page.waitForSelector('[data-testid=aic-fb-openai]', { timeout: 5000 }).catch(() => null);
  await page.selectOption('[data-testid=aic-fb-add]', 'lmstudio');
  await page.waitForSelector('[data-testid=aic-fb-lmstudio]', { timeout: 5000 }).catch(() => null);
  ok(await order() === 'openai,lmstudio', 'Orchestration: two fallbacks saved in order');
  await shot('orchestration');
  await page.click('[data-testid=aic-fb-lmstudio] button[aria-label^="Move LM Studio"]');
  await page.waitForTimeout(500);
  ok(await order() === 'lmstudio,openai', 'Orchestration: Move up reorders');
  ok(/not connected/.test(await page.textContent('[data-testid=aic-fb-openai]')), 'Orchestration: a fallback that is not connected says it is skipped');
  await page.click('[data-testid=aic-fb-openai] button[aria-label^="Remove"]');
  await page.waitForTimeout(500);
  ok(await order() === 'lmstudio', 'Orchestration: Remove drops it');

  await page.click('[data-testid=models-tab-bench]');
  ok(await page.isVisible('[data-testid=models-bench]'), 'Accuracy benchmark still opens');
  await page.click('[data-testid=models-tab-solvers]');
  ok(await page.isVisible('[data-testid=models-solvers]'), 'Solvers still opens');
  // Settings > AI Capabilities opens the page on Agents from another tab
  await page.evaluate(() => { window.location.hash = '#tab=gantt'; });
  await page.waitForTimeout(800);
  await page.click('[data-testid=settings-toggle]');
  await page.$eval('[data-testid=settings-aicap]', e => e.click()); // a DOM click: the Suggested layout toast can sit over the bottom of the long avatar menu
  await page.waitForSelector('[data-testid=aic-agents]', { timeout: 10000 }).catch(() => null);
  ok(await page.isVisible('[data-testid=aic-agents]'), 'Settings > AI Capabilities opens the Agents pane');
  ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
} finally {
  await api('/api/model-setup', { method: 'PUT', body: JSON.stringify({ localHosts: before.localHosts || [], orchestration: before.orchestration || { fallback: [] }, provider: { id: 'custom', baseUrl: (before.providers.custom || {}).baseUrl || '' } }) });
  await browser.close();
}
console.log(fails ? fails + ' failed' : 'all AI Capabilities UI checks passed');
process.exit(fails ? 1 : 0);
