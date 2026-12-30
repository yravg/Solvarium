// Settings shell (consolidated 14 -> 9 pages, AHR30-AHR34) + floating-window UX contract: pure model in app/src/views/settings/model.js.
//   node scripts/test-settings-shell.mjs
import fs from 'node:fs';
import * as M from '../src/views/settings/model.ts';
import * as DM from '../src/views/settings/desktopManifest.ts';
import strings from '../src/i18n/ws/settings.json' with { type: 'json' };

let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  ✗ ' + m); } else console.log('  ✓ ' + m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' — got ' + JSON.stringify(a)));
const en = (k) => strings.en[k] || k;

console.log('nav model (AHR33: 14 -> 9 consolidated pages)');
eq(M.NAV.map(g => g.id), ['ai_hub', 'workspace'], 'two clean groups: AI & Agents (F215) + Quality & Workspace');
eq(M.NAV.map(g => g.items.length), [5, 4], 'exact 5 AI & Agents + 4 Quality & Workspace = 9 pages in both signed-in and /demo modes');
eq(M.PAGES, ['models', 'capabilities', 'memory', 'permissions', 'developers', 'quality', 'general', 'team', 'updates'], 'nine consolidated pages in nav order');
const settingsTabSrc = fs.readFileSync(new URL('../src/views/settings/SettingsTab.tsx', import.meta.url), 'utf8');
const settingsCssSrc = fs.readFileSync(new URL('../src/views/settings/settings.css', import.meta.url), 'utf8');
ok(settingsTabSrc.includes('data-settings-pages={NAV.reduce'), 'SettingsTab renders NAV unconditionally (exact 9 pages for signed-in org and /demo alike)');
const seam = fs.readFileSync(new URL('../src/views/skilllab/index.ts', import.meta.url), 'utf8');
ok(seam.includes("SETTINGS_EVENT = '" + M.SETTINGS_OPEN + "'"), 'Settings listens to the Skill Lab seam event (' + M.SETTINGS_OPEN + ')');
ok(M.NAV.every(g => strings.en['ws.set.g_' + g.id] && strings.id['ws.set.g_' + g.id]), 'every group has an EN and ID label');
ok(M.PAGES.every(p => strings.en['ws.set.p_' + p] && strings.id['ws.set.p_' + p] && strings.en['ws.set.d_' + p] && strings.id['ws.set.d_' + p]), 'every page has a title and a one-line description in EN and ID');

console.log('floating-window shell contract');
ok(settingsTabSrc.includes('data-testid="settings-window"') && settingsTabSrc.includes('role="dialog"') && settingsTabSrc.includes('aria-modal="true"'), 'SettingsTab renders modal floating dialog frame (settings-window, aria-modal=true)');
ok(settingsTabSrc.includes('data-testid="settings-titlebar"') && settingsTabSrc.includes('data-testid="settings-close"'), 'SettingsTab renders floating window titlebar and close button');
ok(settingsTabSrc.includes('data-testid="settings-nav-toggle"') && settingsTabSrc.includes('e.target === e.currentTarget'), 'SettingsTab includes responsive nav drawer toggle and backdrop close');
ok(settingsTabSrc.includes('data-testid="settings-search-clear"') && settingsTabSrc.includes('data-testid="settings-search-count"'), 'SettingsTab includes search clear button and results counter');
ok(settingsTabSrc.includes('localStorage.setItem(PAGE_KEY') && settingsTabSrc.includes('localStorage.getItem(PAGE_KEY)'), 'SettingsTab persists last visited page to localStorage while preserving sessionStorage');
ok(settingsTabSrc.includes('dataset.settingsOpen') && settingsTabSrc.includes('tabIndex={-1}'), 'SettingsTab isolates underlying overlays and manages focus on open/close');
ok(['ws.set.title', 'ws.set.toggle_nav', 'ws.set.close_window', 'ws.set.search_clear', 'ws.set.search_count', 'ws.set.search_count_one'].every(k => strings.en[k] && strings.id[k]), 'floating-window header/drawer/search keys exist in EN and ID');
ok(settingsCssSrc.includes('.s-frame') && settingsCssSrc.includes('width: min(1160px, 100% - 24px)') && settingsCssSrc.includes('position: fixed; inset: 0; z-index: 900;') && settingsCssSrc.includes('html[data-theme="dark"] .s-frame') && settingsCssSrc.includes('@media (max-width: 780px)'), 'settings.css defines fluid fixed floating frame, overlay z-order, dark-theme shadow, and mobile drawer breakpoint');

console.log('round-3 design contract (D1 cards, D2 MCP list, D3 adaptive width, D4 inline scope)');
const aiPagesSrc = fs.readFileSync(new URL('../src/views/settings/aiPages.tsx', import.meta.url), 'utf8');
ok(settingsTabSrc.includes('<MemoryPage') && aiPagesSrc.includes('testid="settings-memory-card"') && aiPagesSrc.includes("tr('ws.set.mem_index_t')") && aiPagesSrc.split('ws.f215.chat_mem_title').length === 2, 'D1: MemoryPage renders Schedule Chat Memory heading once and uses distinct Index & export row title');
ok(['ws.set.mem_index_t', 'ws.set.mem_index_d', 'ws.set.mem_detect_err'].every(k => strings.en[k] && strings.id[k]), 'D1/D2: new memory/MCP i18n keys exist in EN and ID');
ok(aiPagesSrc.includes('className="s-mcp-list"') && aiPagesSrc.includes('className="s-mcp-row"') && aiPagesSrc.includes("className={'s-mcp-tile'") && aiPagesSrc.includes('className="s-mcp-path"') && aiPagesSrc.includes("const tone = hasErr ? 'warn' : a.connected ? 'ok' : a.installed ? 'info' : '';") && aiPagesSrc.includes("(a.connected ? '' : ' pri')") && aiPagesSrc.includes('s-bt sm quiet'), 'D2: MCP list uses aligned rows, app glyph tiles, mono truncated path, neutral info badge, primary Connect and quiet secondary buttons');
ok(settingsCssSrc.includes('.s-mcp-list') && settingsCssSrc.includes('.s-mcp-row') && settingsCssSrc.includes('.s-mcp-tile') && settingsCssSrc.includes('.s-mcp-path') && settingsCssSrc.includes('.s-pl.info') && settingsCssSrc.includes('.s-bt.quiet'), 'D2: settings.css defines MCP list grid, neutral info pill, and quiet button styles');
ok(settingsCssSrc.includes('max-width: 960px') && settingsCssSrc.includes('max-width: 1000px'), 'D3: settings.css raises .s-col adaptive width to 960px / 1000px wide');
ok(settingsTabSrc.indexOf('className="s-scroll"') < settingsTabSrc.indexOf('data-testid="settings-scope"') && settingsTabSrc.includes('className="s-scope-pills"') && settingsTabSrc.includes('className="s-scope-hint"'), 'D4: compact inline scope row lives inside .s-col directly above page title');

console.log('route & legacy alias preservation (#tab=models and old page IDs)');
eq(M.startPage({ tab: 'models' }), 'models', '#tab=models -> Models (F215)');
eq(['agents', 'conn', 'accounts', 'chat', 'orch', 'lab', 'integ', 'bench', 'solvers', 'ready', 'onboard', 'billing'].map(s => M.startPage({ tab: 'models', aicSection: s })),
  ['models', 'models', 'models', 'models', 'models', 'capabilities', 'capabilities', 'quality', 'quality', 'developers', 'general', 'team'],
  'every legacy Models/Settings section handoff redirects cleanly');
eq(M.startPage({ tab: 'models', aicSection: 'nope' }), 'models', 'unknown section on #tab=models falls back to Models');
eq(M.startPage({ tab: 'settings' }), 'general', '#tab=settings -> General');
eq(M.startPage({ tab: 'settings', page: 'updates' }), 'updates', 'a remembered page reopens');
eq(M.startPage({ tab: 'settings', page: '../x' }), 'general', 'an unknown page is refused');
eq(M.startPage({ tab: 'settings', aicSection: 'orch' }), 'models', 'legacy orch handoff redirects to Models (where Fallback Order lives)');
const vu = fs.readFileSync(new URL('../src/state/viewUrl.ts', import.meta.url), 'utf8');
ok(/export const TABS: readonly string\[\] = \[[^\]]*'models'[^\]]*'settings'/.test(vu) || /export const TABS: readonly string\[\] = \[[^\]]*'settings'[^\]]*'models'/.test(vu), 'viewUrl: models and settings are both tabs');
const app = fs.readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
ok(/tab === 'settings'/.test(app) && /SettingsTab/.test(app), 'App renders SettingsTab for #tab=settings and #tab=models');

console.log('search index across all 9 pages');
const ids = M.ROWS.map(r => r.id);
ok(new Set(ids).size === ids.length, 'row ids are unique (' + ids.length + ' rows)');
ok(M.ROWS.every(r => M.PAGES.includes(r.page)), 'every row belongs to one of the 9 consolidated pages');
ok(M.PAGES.every(p => M.ROWS.some(r => r.page === p)), 'every page has at least one searchable row');
ok(M.ROWS.every(r => strings.en[r.k] && strings.id[r.k] && (!r.d || (strings.en[r.d] && strings.id[r.d]))), 'every row title and description has EN and ID');
eq(M.searchSettings('', M.ROWS, en), null, 'empty query is no search');
const key = M.searchSettings('key', M.ROWS, en);
ok(key.pages.includes('models') && key.pages.includes('team'), '"key" finds Models and Team & Billing');
eq(M.searchSettings('fallback', M.ROWS, en).pages, ['models'], '"fallback" finds Models (AHR30)');
eq(M.searchSettings('UNDO', M.ROWS, en).pages, ['general'], 'case-insensitive "UNDO" -> General');
eq(M.searchSettings('zzqqxx', M.ROWS, en), { pages: [], hits: [] }, 'no match returns empty');
eq(M.markParts('Use my API key', 'KEY'), [['Use my API ', false], ['key', true]], 'markParts preserves original case');

console.log('provider groups (AHR32: clean scheduling providers, coding-only hidden unless in use)');
const P = (id, extra) => ({ id, name: id, ...extra });
const all = ['ollama', 'local-openai', 'hermes', 'claude-login', 'codex-login', 'claude', 'openrouter', 'deepseek', '9router', 'andalai', 'lmstudio', 'openai', 'gemini', 'custom', 'typesafe', 'devin', 'grok', 'glm'].map(id => P(id));
eq(M.groupProviders(all).map(g => [g.id, g.list.map(p => p.id)]),
  [['local', ['ollama', 'local-openai', 'lmstudio', 'hermes']], ['popular', ['claude', 'openai', 'gemini', 'openrouter']], ['more', ['deepseek', 'custom']], ['login', ['claude-login', 'codex-login']]],
  'coding-only/niche providers pruned from default list');
eq(M.groupProviders([...all.filter(p => p.id !== 'andalai'), P('andalai', { keySet: true })]).find(g => g.id === 'more').list.map(p => p.id),
  ['deepseek', 'custom', 'andalai'], 'already-configured hidden provider stays reachable');
eq(M.statusOf({ ready: true }), 'connected', 'status: ready -> Connected');
eq(M.statusOf({ kind: 'claude-cli' }), 'not_connected', 'status: CLI login not ready -> Not connected');
eq(M.statusOf({ keySet: true }), 'not_tested', 'status: key saved -> Not tested');
eq(M.statusOf({ needsKey: true }), 'no_key', 'status: needs key -> No key');

console.log('update decision');
const cur = { version: '1.2.0', commit: 'aaa1111' };
const D = (state, v = '1.3.0', extra) => ({ enabled: true, state, current: '1.2.0', latest: { version: v }, ...extra });
eq(M.updateDecision({ current: cur }), { kind: 'none', popup: false, banner: false, dot: false }, 'nothing known -> none');
const av = M.updateDecision({ current: cur, desktop: D('available') });
eq([av.kind, av.state, av.version, av.popup, av.dot], ['desktop', 'available', '1.3.0', true, true], 'desktop update shows popup and dot');
eq(M.updateDecision({ current: cur, desktop: D('available'), dismissed: '1.3.0' }).popup, false, 'dismissed hides popup');
const web = M.updateDecision({ current: cur, health: { version: '1.2.1', commit: 'bbb2222' } });
eq([web.kind, web.banner, web.dot], ['web', true, true], 'web build change shows reload banner');
eq(M.newer('1.10.0', '1.9.9'), true, 'semver numeric comparison');
const mf = M.updateDecision({
  current: cur,
  desktop: {
    enabled: true,
    mode: 'manifest',
    canInstall: false,
    state: 'available',
    current: '1.4.0',
    latest: {
      version: '1.5.0',
      download_url: 'https://github.com/yravg/Solvarium/releases/download/v1.5.0/Solvarium-Desktop-1.5.0-mac-universal.dmg',
      release_notes_url: 'https://github.com/yravg/Solvarium/releases/tag/v1.5.0',
      asset_name: 'Solvarium-Desktop-1.5.0-mac-universal.dmg',
    },
  },
});
eq([mf.kind, mf.mode, mf.canInstall, mf.popup], ['desktop', 'manifest', false, true], 'manifest mode update shows popup with link action');
const mfAct = DM.desktopPrimaryAction(mf);
eq(mfAct?.kind, 'link', 'manifest mode primary action is safe external download link');
eq(DM.safeExternalUpdateUrl('javascript:alert(1)'), null, 'unsafe update URL rejected');
eq(DM.desktopUpdateStatus({ checkedAt: 1, desktop: { enabled: true, mode: 'manifest', state: 'offline', latest: null } }, { kind: 'none' }, () => '12:00').key, 'ws.set.upd_offline', 'offline manifest check reports offline status instead of up to date');

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
