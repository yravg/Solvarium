// Settings page model (chat-shell CH07-CH14, docs/requirements/chat-shell.settings-rows.md). Pure: no React, no storage, no fetch.
//   NAV / PAGES      the grouped nav (board order) with its OPTIONAL / BETA badges
//   startPage        which page a route opens: #tab=models (and the old Models section handoff) lands on its Settings page
//   ROWS             one entry per searchable row (title key, description key, extra keywords); the page renders data-srow={id}
//   searchSettings   the Ctrl + F search over ROWS: matching pages in nav order, rows grouped by page
//   groupProviders   the one-column provider sections of AI Provider Accounts (D10), andalai.com left out unless in use (D9)
//   updateDecision   whether the update pop-up, the web Reload banner and the nav dot show (Orca's update-card rules, our own code)
// Structure after Orca's settings (MIT, stablyai/orca @153d6d0, read for the pattern only; see NOTICE-ai-capabilities.md). No Orca code copied.

export const NAV = [
  { id: 'caps', items: [{ id: 'chat', icon: 'chat' }, { id: 'agents', icon: 'bot' }, { id: 'lab', icon: 'list', badge: 'new' }, { id: 'accounts', icon: 'key', badge: 'optional' }, { id: 'orch', icon: 'flow' }] },
  { id: 'quality', items: [{ id: 'bench', icon: 'chart' }, { id: 'solvers', icon: 'cpu' }, { id: 'ready', icon: 'pulse' }] },
  { id: 'setup', items: [{ id: 'general', icon: 'sliders' }, { id: 'onboard', icon: 'list' }, { id: 'integ', icon: 'plug', badge: 'beta' }, { id: 'team', icon: 'users' }] },
  { id: 'account', items: [{ id: 'billing', icon: 'card' }, { id: 'updates', icon: 'refresh' }] },
];
export const PAGES = NAV.flatMap(g => g.items.map(i => i.id));

// The Models tab's sections (ModelSetupTab, airl.aic.sec handoff from the avatar menu) and the page each one became.
export const LEGACY_SECTION = { agents: 'agents', conn: 'accounts', orch: 'orch', bench: 'bench', solvers: 'solvers' };
export const AIC_SECTION_KEY = 'airl.aic.sec';
export const SETTINGS_OPEN = 'solv:settings-open'; // the window event that opens a Settings page, detail { page, ...detail } (= SETTINGS_EVENT of views/skilllab)
export const PAGE_KEY = 'airl.settings.page';

/** { tab, aicSection?, page? } -> the page id to open. #tab=models is the old Models tab: it opens AI Provider Accounts (or the section handed over). */
export function startPage({ tab, aicSection, page } = {}) {
  if (LEGACY_SECTION[aicSection]) return LEGACY_SECTION[aicSection];
  if (tab === 'models') return 'accounts';
  return PAGES.includes(page) ? page : 'general';
}

// Searchable rows. k = title key, d = description key, kw = extra words (English, also matched in other languages).
const R = (page, id, kw = '', noDesc = false) => ({ id, page, k: 'ws.set.r_' + id, d: noDesc ? null : 'ws.set.rd_' + id, kw });
export const ROWS = [
  R('chat', 'chat_answer', 'provider default model auto'), R('chat', 'chat_model', 'model'), R('chat', 'chat_next', 'fails orchestration'), R('chat', 'chat_doit', 'do it page agent cursor assist'),
  R('chat', 'chat_skills', 'presets skill dcma delay critical lookahead summary'), R('chat', 'chat_skilllab', 'skill lab train'),
  R('chat', 'chat_history', 'sessions history retention'), R('chat', 'chat_export', 'export json history'),
  R('agents', 'ag_skedy', 'answer with model'), R('agents', 'ag_apply', 'accept auto apply'), R('agents', 'ag_detected', 'path refresh codex gemini opencode cursor copilot aider goose'),
  R('agents', 'ag_cc', 'claude code switch on off'), R('agents', 'ag_team', 'memory mention roster'),
  R('lab', 'sl_lab', 'skill lab skills edit test score train promote version'),
  R('accounts', 'ac_paid', 'credits billing use my api key'), R('accounts', 'ac_providers', 'connect manage anthropic openai gemini openrouter deepseek'),
  R('accounts', 'ac_key', 'api key write-only blank keeps'), R('accounts', 'ac_keep', 'keep key remember session forget key'),
  R('accounts', 'ac_model', 'model custom id saved'), R('accounts', 'ac_test', 'save test chat use for chat disconnect'),
  R('accounts', 'ac_hosts', 'local hosts network ip ollama lm studio'), R('accounts', 'ac_login', 'claude login connect pro max'),
  R('accounts', 'ac_signin', 'sign-in accounts opencode devin claude codex gemini antigravity minimax grok cursor glm'),
  R('accounts', 'ac_opencode', 'opencode auth login credentials'), R('accounts', 'ac_devin', 'devin auth login'),
  R('accounts', 'ac_claude', 'claude usage polling switch sessions'), R('accounts', 'ac_codex', 'codex system default'),
  R('accounts', 'ac_gemini_cli', 'gemini cli oauth legacy credentials'), R('accounts', 'ac_antigravity', 'agy antigravity'),
  R('accounts', 'ac_opencode_go', 'opencode go api key cookie workspace'), R('accounts', 'ac_minimax', 'minimax cookie endpoint china overseas'),
  R('accounts', 'ac_grok', 'grok xai auth.json'), R('accounts', 'ac_cursor', 'cursor-agent dashboard'),
  R('accounts', 'ac_glm', 'glm coding plan z.ai bigmodel zcode'),
  R('orch', 'or_skill', 'orchestration skill npx install copy command'), R('orch', 'or_coverage', 'agent coverage detected claude cursor opencode agy codex ready missing'),
  R('orch', 'or_depth', 'nested worker depth generations dispatch flat'), R('orch', 'or_release', 'auto-close finished workers terminal release 2 minutes'),
  R('orch', 'or_examples', 'how to use it handoff worktree phased parallel child prs examples prompt'),
  R('orch', 'or_tasks', 'task assignment decide risk'), R('orch', 'or_fallback', 'fallback order reorder add remove'), R('orch', 'or_pause', 'paused allow now health'),
  R('bench', 'be_run', 'accuracy benchmark run rules pipeline'), R('solvers', 'so_list', 'cpm level optimise spider generate'),
  R('ready', 'rd_list', 'readiness key storage requests limit'),
  R('general', 'ge_lang', 'language english indonesia bahasa'), R('general', 'ge_undo', 'undo steps'), R('general', 'ge_auto', 'autosave automatic save'),
  R('general', 'ge_automax', 'autosave automatic saves kept'), R('general', 'ge_autosec', 'autosave seconds interval'), R('general', 'ge_backup', 'backups save version'),
  R('general', 'ge_back', 'back button views history'), R('general', 'ge_sheet', 'import sheet workbook excel'), R('general', 'ge_learned', 'import templates learned export'),
  R('general', 'ge_account', 'account sign in organisation data export'), R('general', 'ge_access', 'agent access mcp webmcp'), R('general', 'ge_team', 'team members invite'),
  R('general', 'ge_help', 'help user guide tours support'),
  R('onboard', 'ob_list', 'onboarding checklist get started steps'), R('onboard', 'ob_reset', 'show again restart checklist'),
  R('integ', 'in_files', 'xer p6 primavera xml microsoft project excel spider import export'), R('integ', 'in_drive', 'google drive sheets cloud'),
  R('integ', 'in_ms', 'onedrive sharepoint dropbox'), R('integ', 'in_agent', 'agent access mcp webmcp relay'), R('integ', 'in_addins', 'add-ins excel add-in'),
  R('team', 'tm_team', 'team members seats invite'), R('team', 'tm_account', 'account export zip delete member sso'), R('team', 'tm_access', 'agent access mcp'),
  R('billing', 'bi_plans', 'plans pricing free plus pro'), R('billing', 'bi_invoices', 'billing invoices cancel xendit'), R('billing', 'bi_credits', 'credits wallet top up'),
  R('billing', 'bi_key', 'bring your own api key no credits'),
  R('updates', 'up_version', 'version installed'), R('updates', 'up_check', 'check for updates'), R('updates', 'up_notes', "release notes what's new"),
  R('updates', 'up_licence', 'licence license edition activate'), R('updates', 'up_notices', 'third-party notices open source mit orca'),
];

/** q, rows, t (key -> text) -> null (no search) | { pages: [pageId] in nav order, hits: [{ page, rows }] }. Plain substring, any case, over a row's
 *  title, description, keywords and its page's title. */
export function searchSettings(q, rows, t) {
  const s = String(q || '').trim().toLowerCase();
  if (!s) return null;
  const hit = rows.filter(r => (t(r.k) + ' ' + (r.d ? t(r.d) : '') + ' ' + (r.kw || '') + ' ' + t('ws.set.p_' + r.page)).toLowerCase().includes(s)); // a page's title finds its rows
  const pages = PAGES.filter(p => hit.some(r => r.page === p));
  return { pages, hits: pages.map(page => ({ page, rows: hit.filter(r => r.page === page) })) };
}

/** text, q -> [[part, isMatch]] for <mark>; the query is plain text. */
export function markParts(text, q) {
  const s = String(text), w = String(q || '').trim();
  if (!w) return [[s, false]];
  const out = [], low = s.toLowerCase(), lw = w.toLowerCase();
  let at = 0, i;
  while ((i = low.indexOf(lw, at)) >= 0) { if (i > at) out.push([s.slice(at, i), false]); out.push([s.slice(i, i + w.length), true]); at = i + w.length; }
  if (at < s.length) out.push([s.slice(at), false]);
  return out;
}

// AI Provider Accounts, one column (D10): the board's four sections. andalai.com is not offered (D9); one already in use stays reachable.
export const PROVIDER_GROUPS = [
  { id: 'popular', ids: ['claude', 'openai', 'gemini', 'openrouter'] },
  { id: 'more', ids: ['deepseek', '9router', 'typesafe', 'custom'] },
  { id: 'local', ids: ['ollama', 'lmstudio'] },
  { id: 'login', ids: ['claude-login', 'codex-login', 'gemini-login', 'opencode-login'] },
];
export const LOGIN_VENDORS = { claude: 'claude', codex: 'codex' };
const LOGIN_BY_ID = {
  claude: 'claude', 'claude-login': 'claude',
  openai: 'codex', 'codex-login': 'codex',
};
export const loginVendorOf = (id) => LOGIN_BY_ID[id] || '';
export const isCliLoginKind = (kind) => kind === 'claude-cli' || kind === 'codex-cli' || kind === 'gemini-cli' || kind === 'opencode-cli';
const HIDDEN = ['andalai'];
const inUse = (p) => !!(p.keySet || p.connected || p.active || p.ready);
export function groupProviders(providers) {
  const known = new Set(PROVIDER_GROUPS.flatMap(g => g.ids));
  const by = Object.fromEntries((providers || []).map(p => [p.id, p]));
  const extra = (providers || []).filter(p => !known.has(p.id) && (!HIDDEN.includes(p.id) || inUse(p)));
  return PROVIDER_GROUPS.map(g => ({ id: g.id, list: [...g.ids.map(id => by[id]).filter(Boolean), ...(g.id === 'more' ? extra : [])] })).filter(g => g.list.length);
}
export const statusOf = (p) => (p.ready ? 'connected' : isCliLoginKind(p.kind) ? 'not_connected' : p.keySet || !p.needsKey ? 'not_tested' : 'no_key');
export const toneOf = { connected: 'ok', not_connected: 'warn', not_tested: 'warn', no_key: '' };

// ---------------------------------------------------------------- updates
const VER = /^(\d+)\.(\d+)\.(\d+)/;
/** a newer than b, both "x.y.z" (numbers: 1.10 after 1.9); anything else is never newer. */
export function newer(a, b) {
  const x = VER.exec(String(a || '')), y = VER.exec(String(b || ''));
  if (!x || !y) return false;
  for (let i = 1; i <= 3; i++) if (+x[i] !== +y[i]) return +x[i] > +y[i];
  return false;
}
const SHOWN = ['available', 'downloading', 'ready', 'error', 'installing'];
const STICKY = ['downloading', 'error', 'installing']; // shown even after Later on that version (Orca's update card does the same)
const NONE = Object.freeze({ kind: 'none', popup: false, banner: false, dot: false });

/**
 * current: { version, commit } of this build (version.js); desktop: GET /api/desktop/update (desktop app sidecar) or null;
 * health: GET /health of the server ({ version, commit }) or null; dismissed: the version (desktop) or build commit (web) Later was pressed on.
 * Desktop: a newer release from the sidecar's feed -> the pop-up. Web: the server runs another build than this page -> the quiet Reload banner (D7).
 */
export function updateDecision({ current = {}, desktop = null, health = null, dismissed = null } = {}) {
  const d = desktop;
  if (d && d.enabled && d.latest && SHOWN.includes(d.state) && newer(d.latest.version, d.current || current.version)) {
    const version = d.latest.version;
    return { kind: 'desktop', state: d.state, version, from: d.current || current.version, error: d.error || null, popup: dismissed !== version || STICKY.includes(d.state), banner: false, dot: true };
  }
  const h = health, live = (c) => typeof c === 'string' && c && c !== 'dev';
  if (h && live(h.commit) && live(current.commit) && current.version !== 'dev' && h.commit !== current.commit) {
    return { kind: 'web', state: 'reload', version: String(h.version || ''), commit: h.commit, from: current.version, popup: false, banner: dismissed !== h.commit, dot: true };
  }
  return NONE;
}
/** What Later stores: the desktop version, or the web build's commit. */
export const dismissKey = (u) => (u.kind === 'web' ? u.commit : u.version);
