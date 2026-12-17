// Settings shell (chat-shell CH07-CH14, docs/requirements/chat-shell.settings-rows.md): the pure model in app/src/views/settings/model.js.
// Nav groups and badges, the search index over every row, the #tab=models route into Settings, the provider groups (D9, D10) and the
// update pop-up decision. Hand-computed cases only; no browser, no server.
//   node scripts/test-settings-shell.mjs
import fs from 'node:fs';
import * as M from '../src/views/settings/model.js';
import strings from '../src/i18n/ws/settings.json' with { type: 'json' };

let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  ✗ ' + m); } else console.log('  ✓ ' + m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' — got ' + JSON.stringify(a)));
const en = (k) => strings.en[k] || k;

console.log('nav model (CHS-202)');
eq(M.NAV.map(g => g.id), ['caps', 'quality', 'setup', 'account'], 'four groups in the board order');
eq(M.PAGES, ['chat', 'agents', 'lab', 'accounts', 'orch', 'bench', 'solvers', 'ready', 'general', 'onboard', 'integ', 'team', 'billing', 'updates'], 'fourteen pages in nav order (Skill Lab after Agents, per CH15)');
eq(M.NAV.flatMap(g => g.items).filter(i => i.badge).map(i => [i.id, i.badge]), [['lab', 'new'], ['accounts', 'optional'], ['integ', 'beta']], 'NEW on Skill Lab, OPTIONAL on AI Provider Accounts, BETA on Integrations');
const seam = fs.readFileSync(new URL('../src/views/skilllab/index.js', import.meta.url), 'utf8');
ok(seam.includes("SETTINGS_EVENT = '" + M.SETTINGS_OPEN + "'"), 'Settings listens to the Skill Lab seam event (' + M.SETTINGS_OPEN + ')');
ok(M.NAV.every(g => strings.en['ws.set.g_' + g.id] && strings.id['ws.set.g_' + g.id]), 'every group has an EN and ID label');
ok(M.PAGES.every(p => strings.en['ws.set.p_' + p] && strings.id['ws.set.p_' + p] && strings.en['ws.set.d_' + p] && strings.id['ws.set.d_' + p]), 'every page has a title and a one-line description in EN and ID');

console.log('route: #tab=models opens Settings at the matching page (CHS-200, no bookmark breaks)');
eq(M.startPage({ tab: 'models' }), 'accounts', '#tab=models → AI Provider Accounts');
eq(['agents', 'conn', 'orch', 'bench', 'solvers'].map(s => M.startPage({ tab: 'models', aicSection: s })), ['agents', 'accounts', 'orch', 'bench', 'solvers'], 'the old Models section handoff (airl.aic.sec) picks the page');
eq(M.startPage({ tab: 'models', aicSection: 'nope' }), 'accounts', 'an unknown section falls back to Accounts');
eq(M.startPage({ tab: 'settings' }), 'general', '#tab=settings → General');
eq(M.startPage({ tab: 'settings', page: 'updates' }), 'updates', 'a remembered page reopens');
eq(M.startPage({ tab: 'settings', page: '../x' }), 'general', 'an unknown page is refused');
eq(M.startPage({ tab: 'settings', aicSection: 'orch' }), 'orch', 'the avatar menu handoff works for #tab=settings too');
const vu = fs.readFileSync(new URL('../src/state/viewUrl.js', import.meta.url), 'utf8');
ok(/export const TABS = \[[^\]]*'models'[^\]]*'settings'/.test(vu) || /export const TABS = \[[^\]]*'settings'[^\]]*'models'/.test(vu), 'viewUrl: models and settings are both tabs, so #tab=models and #tab=settings resolve');
ok(!/settings: 'team'/.test(vu), 'viewUrl: #tab=settings is no longer an alias of Team');
const app = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
ok(/tab === 'settings'/.test(app) && /SettingsTab/.test(app), 'App renders the Settings page for #tab=settings and #tab=models');

console.log('no control lost: every test id of the old Models tab (ModelSetupTab.jsx @a1b98dbe2) is in Settings');
// the list is the old file's every data-testid / nav testid, literal ids exact and the per-row ids by their prefix
const OLD = ['aic-accounts', 'aic-agent-model-claude-code', 'aic-agent-on-claude-code', 'aic-agent-skedy', 'aic-agents', 'aic-detected', 'aic-fallback', 'aic-fb-add', 'aic-fb-idle',
  'aic-host-add', 'aic-host-input', 'aic-hosts', 'aic-hosts-err', 'aic-local-only', 'aic-nav', 'aic-orch', 'aic-refresh', 'aic-task-chat', 'aic-task-decide', 'aic-task-risk',
  'models-agents', 'models-apply-mode', 'models-autoresearch', 'models-bench', 'models-default', 'models-default-model', 'models-health', 'models-readiness', 'models-solvers', 'models-tab',
  'models-tab-agents', 'models-tab-bench', 'models-tab-conn', 'models-tab-orch', 'models-tab-solvers'];
const PREFIX = ['agent-memory-', 'agent-memory-body-', 'agent-mention-', 'agent-row-', 'aic-agent-', 'aic-allow-', 'aic-fb-', 'aic-host-', 'aic-paused-', 'model-card-', 'model-connect-',
  'model-custom-', 'model-forget-', 'model-key-storage-', 'model-keystore-', 'model-pick-', 'model-ping-', 'model-ping-msg-', 'model-row-', 'model-saved-', 'model-use-', 'models-solver-'];
const dir = new URL('../src/views/settings/', import.meta.url);
const code = fs.readdirSync(dir).filter(f => /\.jsx?$/.test(f)).map(f => fs.readFileSync(new URL(f, dir), 'utf8')).join('\n');
const lit = (id) => code.includes('"' + id + '"') || code.includes("'" + id + "'");
const lost = [...OLD.filter(id => !lit(id)), ...PREFIX.filter(p => !code.includes("'" + p + "' +"))];
ok(!lost.length, 'all ' + (OLD.length + PREFIX.length) + ' old test ids are in views/settings' + (lost.length ? ' — lost: ' + lost.join(' ') : ''));
const surface = JSON.parse(fs.readFileSync(new URL('../../docs/registry/surface.json', import.meta.url), 'utf8'));
ok(!!surface.removed['models-add'] && !lit('models-add'), 'the one heading that went (models-add, "Add connection…") is in the surface map\'s removed list with its reason');
for (const call of ['p.onTest', 'p.onSave', 'p.onConnect', 'p.onPing', 'p.onUse', 'p.onForget', 'p.onDisconnect', 'chat.onProvider', 'chat.onModel', 'chat.onApply', 'ms.onBench', 'ms.onMention', "aicApi('/api/model-setup'", "aicApi('/api/model-setup/agents')", "aicApi('/api/model-setup/allow'", "aic.save({ localHosts:", "aic.save({ orchestration:", "aic.save({ agents:"])
  ok(code.includes(call), 'same call as the Models tab: ' + call);

console.log('search index (CHS-201)');
const ids = M.ROWS.map(r => r.id);
ok(new Set(ids).size === ids.length, 'row ids are unique (' + ids.length + ' rows)');
ok(M.ROWS.every(r => M.PAGES.includes(r.page)), 'every row belongs to a page');
ok(M.PAGES.every(p => M.ROWS.some(r => r.page === p)), 'every page has at least one searchable row');
ok(M.ROWS.every(r => strings.en[r.k] && strings.id[r.k] && (!r.d || (strings.en[r.d] && strings.id[r.d]))), 'every row title and description has EN and ID');
eq(M.searchSettings('', M.ROWS, en), null, 'an empty query is no search');
eq(M.searchSettings('  ', M.ROWS, en), null, 'blanks are no search');
const key = M.searchSettings('key', M.ROWS, en);
ok(key.pages.includes('accounts') && key.pages.includes('billing'), '"key" finds AI Provider Accounts and Billing (' + key.pages.join(', ') + ')');
ok(key.hits.every(h => h.rows.every(r => (en(r.k) + ' ' + (r.d ? en(r.d) : '') + ' ' + (r.kw || '') + ' ' + en('ws.set.p_' + r.page)).toLowerCase().includes('key'))), '"key": every hit holds the word');
eq(M.searchSettings('orchestr', M.ROWS, en).hits.find(h => h.page === 'orch').rows.length, M.ROWS.filter(r => r.page === 'orch').length, 'a page title finds every row of that page');
ok(key.hits.map(h => h.page).join() === M.PAGES.filter(p => key.pages.includes(p)).join(), 'results are grouped by page in nav order');
const one = M.searchSettings('k', M.ROWS, en);
ok(one && one.hits.length > 0, 'results appear after one character');
eq(M.searchSettings('zzqqxx', M.ROWS, en), { pages: [], hits: [] }, 'no match: empty result (the nav shows "No matching settings.")');
eq(M.searchSettings('UNDO', M.ROWS, en).pages, ['general'], 'case does not matter: "UNDO" → General');
eq(M.searchSettings('fallback', M.ROWS, en).pages, ['orch'], 'keywords count: "fallback" → Orchestration');
eq(M.searchSettings('.*', M.ROWS, en), { pages: [], hits: [] }, 'regex characters are plain text (".*" matches nothing)');
eq(M.markParts('Use my API key', 'KEY'), [['Use my API ', false], ['key', true]], 'markParts splits the match for <mark>, case kept');
eq(M.markParts('abc', ''), [['abc', false]], 'markParts with no query keeps the text');
eq(M.markParts('a.b a.b', '.'), [['a', false], ['.', true], ['b a', false], ['.', true], ['b', false]], 'markParts treats the query as text');

console.log('provider groups (CHS-220, D9, D10)');
const P = (id, extra) => ({ id, name: id, ...extra });
const all = ['ollama', 'claude-login', 'codex-login', 'claude', 'openrouter', 'deepseek', '9router', 'andalai', 'lmstudio', 'openai', 'gemini', 'custom', 'typesafe'].map(id => P(id));
eq(M.groupProviders(all).map(g => [g.id, g.list.map(p => p.id)]), [['popular', ['claude', 'openai', 'gemini', 'openrouter']], ['more', ['deepseek', '9router', 'typesafe', 'custom']], ['local', ['ollama', 'lmstudio']], ['login', ['claude-login', 'codex-login']]], 'four sections in the board order; andalai.com is left out (D9)');
eq(M.groupProviders([...all.filter(p => p.id !== 'andalai'), P('andalai', { keySet: true })]).find(g => g.id === 'more').list.map(p => p.id), ['deepseek', '9router', 'typesafe', 'custom', 'andalai'], 'andalai with a saved key stays reachable (no control lost)');
eq(M.groupProviders([P('newone')]).map(g => [g.id, g.list.map(p => p.id)]), [['more', ['newone']]], 'a provider the board does not name lands in More providers; empty sections are dropped');
eq(M.statusOf({ ready: true }), 'connected', 'status: ready → Connected');
eq(M.statusOf({ kind: 'claude-cli' }), 'not_connected', 'status: Claude login not ready → Not connected');
eq(M.statusOf({ keySet: true }), 'not_tested', 'status: key saved, not tested → Not tested');
eq(M.statusOf({ needsKey: false }), 'not_tested', 'status: no key needed → Not tested');
eq(M.statusOf({ needsKey: true }), 'no_key', 'status: needs a key → No key');

console.log('update decision (CHS-290, CHS-296; dismiss per version)');
const cur = { version: '1.2.0', commit: 'aaa1111' };
const D = (state, v = '1.3.0', extra) => ({ enabled: true, state, current: '1.2.0', latest: { version: v }, ...extra });
eq(M.updateDecision({ current: cur }), { kind: 'none', popup: false, banner: false, dot: false }, 'nothing known: nothing shown');
eq(M.updateDecision({ current: cur, desktop: { enabled: false } }), { kind: 'none', popup: false, banner: false, dot: false }, 'desktop updater off: nothing shown');
const av = M.updateDecision({ current: cur, desktop: D('available') });
eq([av.kind, av.state, av.version, av.from, av.popup, av.dot], ['desktop', 'available', '1.3.0', '1.2.0', true, true], 'desktop: a newer version is available → pop-up and nav dot');
eq(M.updateDecision({ current: cur, desktop: D('available'), dismissed: '1.3.0' }).popup, false, 'Later on 1.3.0 hides the pop-up for 1.3.0');
eq(M.updateDecision({ current: cur, desktop: D('available'), dismissed: '1.3.0' }).dot, true, '…and the nav dot stays');
eq(M.updateDecision({ current: cur, desktop: D('available', '1.4.0'), dismissed: '1.3.0' }).popup, true, 'a newer version than the dismissed one shows again');
eq(M.updateDecision({ current: cur, desktop: D('downloading'), dismissed: '1.3.0' }).popup, true, 'a running download shows even when dismissed (Orca rule)');
eq(M.updateDecision({ current: cur, desktop: D('error', '1.3.0', { error: 'x' }), dismissed: '1.3.0' }).popup, true, 'an error shows even when dismissed');
eq(M.updateDecision({ current: cur, desktop: D('ready') }).state, 'ready', 'downloaded: ready to restart');
eq(M.updateDecision({ current: cur, desktop: D('idle') }).kind, 'none', 'desktop idle: nothing');
eq(M.updateDecision({ current: cur, desktop: D('available', '1.2.0') }).kind, 'none', 'the same version is never offered');
eq(M.updateDecision({ current: cur, desktop: D('available', '1.1.9') }).kind, 'none', 'an older version is never offered');
const web = M.updateDecision({ current: cur, health: { version: '1.2.1', commit: 'bbb2222' } });
eq([web.kind, web.version, web.popup, web.banner, web.dot], ['web', '1.2.1', false, true, true], 'web: the server runs another build → quiet Reload banner, no pop-up (D7)');
eq(M.updateDecision({ current: cur, health: { version: '1.2.0', commit: 'aaa1111' } }).kind, 'none', 'web: same build → nothing');
eq(M.updateDecision({ current: { version: 'dev', commit: 'dev' }, health: { version: '1.2.0', commit: 'bbb' } }).kind, 'none', 'web: a dev build never asks to reload');
eq(M.updateDecision({ current: cur, health: { version: '1.2.0', commit: 'dev' } }).kind, 'none', 'web: a dev server never asks to reload');
eq(M.updateDecision({ current: cur, health: { version: '1.2.1', commit: 'bbb2222' }, dismissed: 'bbb2222' }).banner, false, 'web: Later hides the banner for that build');
eq(M.updateDecision({ current: cur, health: { version: '1.2.1', commit: 'bbb2222' }, dismissed: 'bbb2222' }).dot, true, 'web: the nav dot stays after Later');
eq(M.updateDecision({ current: cur, health: { ok: true } }).kind, 'none', 'web: a /health without version and commit is ignored');
eq(M.updateDecision({ current: cur, desktop: D('available'), health: { version: '9.9.9', commit: 'zzz' } }).kind, 'desktop', 'the desktop updater wins over /health');
eq(M.newer('1.10.0', '1.9.9'), true, 'versions compare as numbers: 1.10.0 > 1.9.9');
eq(M.newer('1.2.0', '1.2.0'), false, 'equal is not newer');
eq(M.newer('x', '1.0.0'), false, 'garbage is never newer');
eq(M.dismissKey(av), '1.3.0', 'desktop dismiss key = version');
eq(M.dismissKey(web), 'bbb2222', 'web dismiss key = build commit');

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
