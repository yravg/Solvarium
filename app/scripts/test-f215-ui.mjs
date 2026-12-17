// Headless Playwright E2E verification for F215 AI & Agents Hub + 9-page Settings consolidation (AHR01..AHR10, AHR30..AHR34).
// Verifies 1790x1000 and 1280x800 viewports: 0 page errors, 0 console errors, 0 horizontal overflow, 0 personal bots.
//   UI_URL=http://127.0.0.1:4175 node scripts/test-f215-ui.mjs
import { chromium } from 'playwright';

const BASE = (process.env.UI_URL || 'http://127.0.0.1:4175').replace(/\/$/, '');
const PERSONAL_BOTS = ['Zedd Hermes', 'Worker 1', 'Worker 2', 'Worker 3', 'Worker 4', 'Worker 5', 'Grabber Bot', '2nd Brain', 'Suhu PMT'];
const SETTINGS_PAGES = ['models', 'capabilities', 'memory', 'permissions', 'developers', 'quality', 'general', 'team', 'updates'];
const NAV_TID = { models: 'models-tab-conn', quality: 'models-tab-bench' };
const navTid = (p) => NAV_TID[p] || 'settings-nav-' + p;
const tid = (id) => '[data-testid="' + id + '"]';

let fails = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

async function mockWaveAApi(page) {
  await page.route('**/api/**', async (route) => {
    const url = route.request().url();
    const okJson = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.includes('/api/ai/setup')) {
      return okJson({
        defaultModel: 'ollama:qwen4-35b-a3b',
        fastModel: 'rules',
        offlineFallback: true,
        fallbackOrder: ['ollama', 'local-openai', 'claude'],
        providers: [
          { id: 'ollama', name: 'Ollama (Local)', kind: 'local', subtitle: '127.0.0.1:11434 · 2 models', status: 'connected', keySet: false, keyHint: '', baseUrl: 'http://127.0.0.1:11434', model: 'qwen4-35b-a3b', models: ['qwen4-35b-a3b', 'llama3.3:8b'] },
          { id: 'local-openai', name: 'Local OpenAI Server', kind: 'local-openai', subtitle: 'llama-server (127.0.0.1:8080)', status: 'ready', keySet: false, keyHint: '', baseUrl: 'http://127.0.0.1:8080/v1', model: 'Qwen4-35B-A3B-UD-Q4_K_XL', models: ['Qwen4-35B-A3B-UD-Q4_K_XL'] },
          { id: 'hermes', name: 'Hermes Gateway', kind: 'hermes', subtitle: 'Local bridge · Isolated from Skedy team', status: 'connected', keySet: false, keyHint: '', baseUrl: 'http://127.0.0.1:8787', model: 'hermes-local', models: ['hermes-local'] },
          { id: 'claude', name: 'Claude', kind: 'cloud', subtitle: 'Anthropic API key saved', status: 'connected', keySet: true, keyHint: 'sk-a…9f2a', baseUrl: 'https://api.anthropic.com/v1', model: 'claude-sonnet-4-6', models: ['claude-sonnet-4-6'] },
        ],
      });
    }
    if (url.includes('/api/ai/providers/discover-local')) {
      return okJson({ providers: [{ id: 'ollama', status: 'connected', models: ['qwen4-35b-a3b', 'llama3.3:8b'] }] });
    }
    if (url.includes('/api/ai/providers/') && url.endsWith('/test')) {
      return okJson({ ok: true, models: ['qwen4-35b-a3b'], detail: 'Connected' });
    }
    if (url.includes('/api/ai/permissions')) {
      return okJson({ defaultMode: 'ask', rules: { read: 'allow', cpm: 'ask', mutate: 'ask', export: 'allow', delete: 'deny' } });
    }
    if (url.includes('/api/ai/doctor')) {
      return okJson({ checks: [{ res: 'Pass', area: 'Local model', check: 'Ollama reachable at 127.0.0.1:11434.' }, { res: 'Pass', area: 'MCP', check: 'solvarium-cli 156 tools ready.' }] });
    }
    if (url.includes('/api/mcp/clients')) {
      return okJson({
        clients: [
          { id: 'claude-desktop', name: 'Claude Desktop', installed: true, connected: true, configPath: '~/Library/Application Support/Claude/claude_desktop_config.json' },
          { id: 'codex', name: 'ChatGPT Desktop & Codex', installed: true, connected: false, configPath: '~/.codex/config.toml' },
          { id: 'claude-code', name: 'Claude Code', installed: true, connected: false, configPath: '~/.claude.json' },
          { id: 'hermes', name: 'Hermes', installed: true, connected: true, configPath: '~/.hermes/mcp.json' },
          { id: 'cursor', name: 'Cursor', installed: false, connected: false, configPath: '~/.cursor/mcp.json' },
          { id: 'opencode', name: 'OpenCode', installed: false, connected: false, configPath: '~/.config/opencode/opencode.json' },
          { id: 'aside', name: 'Aside', installed: false, connected: false, configPath: '~/.aside/mcp.json' },
        ],
      });
    }
    return okJson({ ok: true, accounts: [], agents: [], connections: [], items: [] });
  });
}

const browser = await chromium.launch();
try {
  for (const vp of [{ width: 1790, height: 1000 }, { width: 1280, height: 800 }]) {
    const label = `${vp.width}x${vp.height}`;
    console.log(`\nViewport ${label}`);
    const ctx = await browser.newContext({ viewport: vp });
    await ctx.addInitScript(() => {
      try {
        localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null }));
      } catch { /* ignore */ }
    });
    const page = await ctx.newPage();
    await mockWaveAApi(page);
    const pageErrors = [], consoleErrors = [];
    page.on('pageerror', e => pageErrors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });

    // 1. Open app start page, then navigate to Settings via real UI button (ws-sb-settings) or hash
    await page.goto(BASE + '/#tab=gantt', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector(tid('ws-sb-settings'), { timeout: 30000 });
    await page.click(tid('ws-sb-settings'));
    await page.waitForSelector(tid('settings-page'), { timeout: 15000 });
    await page.waitForTimeout(300);

    const navCount = await page.locator('.s-nav .s-ni').count();
    ok(navCount === 9, `[${label}] Settings nav consolidated to 9 pages (got ${navCount})`);

    for (const p of SETTINGS_PAGES) {
      await page.click(tid(navTid(p)));
      await page.waitForSelector(tid('settings-p-' + p), { timeout: 10000 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
      ok(overflow, `[${label}] Settings page "${p}" renders with 0 horizontal overflow`);
    }

    // 2. Check Models tab content, Skedy team cleanup, and interactive controls
    await page.click(tid('models-tab-conn'));
    await page.waitForSelector(tid('hub-panel-models'), { timeout: 10000 });
    ok(await page.locator(tid('hub-default-model')).isVisible(), `[${label}] Models Defaults card visible`);
    ok(await page.locator(tid('hub-providers-list')).isVisible(), `[${label}] Providers list visible`);
    ok(await page.locator(tid('aic-fallback')).isVisible(), `[${label}] Provider Fallback Order moved to Models`);

    await page.click(tid('hub-connect-btn'));
    ok(await page.locator(tid('hub-connect-drawer')).isVisible(), `[${label}] + Connect drawer opens`);
    await page.click(tid('hub-connect-pick-ollama'));
    ok(await page.locator(tid('hub-provider-form-ollama')).isVisible(), `[${label}] Selecting Ollama opens inline provider config`);

    await page.click(tid('hub-discover-local'));
    await page.waitForSelector(tid('hub-notice'), { timeout: 5000 });

    const teamText = await page.locator(tid('models-agents')).textContent();
    const leaked = PERSONAL_BOTS.filter(b => teamText.includes(b));
    ok(leaked.length === 0, `[${label}] 0 personal Hermes bots in Skedy team${leaked.length ? ' (found: ' + leaked.join(', ') + ')' : ''}`);
    ok(!/hermes only/i.test(teamText), `[${label}] 0 "Hermes only" dead badges in Skedy team`);
    const specRows = await page.locator('[data-testid^="agent-row-"]').count();
    ok(specRows >= 10, `[${label}] Skedy team lists ${specRows} in-app runnable specialists`);

    // 3. Open permanent F215 workspace window via #r=F215
    await page.evaluate(() => { window.location.hash = '#tab=gantt&r=F215'; });
    await page.waitForSelector(tid('f215'), { timeout: 15000 });
    ok((await page.getAttribute(tid('f215'), 'data-screen')) === 'S01', `[${label}] F215 permanent window opens via #r=F215 with data-screen=S01`);

    for (const t of ['models', 'capabilities', 'memory', 'permissions', 'developers']) {
      await page.click(tid('hub-tab-' + t));
      await page.waitForSelector(tid('hub-panel-' + t), { timeout: 10000 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
      ok(overflow, `[${label}] F215 tab "${t}" renders with 0 horizontal overflow`);
    }

    await page.click(tid('hub-run-doctor'));
    await page.waitForSelector(tid('hub-doctor-results'), { timeout: 5000 });
    ok(await page.locator(tid('hub-doctor-results')).isVisible(), `[${label}] Developers tab Check Setup doctor runs`);

    await page.click(tid('hub-copy-mcp'));
    ok(await page.locator(tid('hub-mcp-json')).isVisible(), `[${label}] Developers tab MCP JSON config visible & copyable`);

    ok(pageErrors.length === 0, `[${label}] 0 pageerror (${pageErrors.length}${pageErrors.length ? ': ' + pageErrors[0] : ''})`);
    ok(consoleErrors.length === 0, `[${label}] 0 console.error (${consoleErrors.length}${consoleErrors.length ? ': ' + consoleErrors[0] : ''})`);
    await ctx.close();
  }
} finally {
  await browser.close();
}

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
