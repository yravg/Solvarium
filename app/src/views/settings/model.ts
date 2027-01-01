// Settings page model (consolidated 14 -> 9 pages, AHR30-AHR34). Pure: no React, no storage, no fetch.
//   NAV / PAGES      9 consolidated pages across 2 groups (5 AI & Agents F215 tabs + 4 Quality & Workspace pages)
//   resolvePage      maps every legacy page / #tab=models / airl.aic.sec alias to its new consolidated page
//   ROWS             searchable rows for Ctrl + F across all 9 pages
//   groupProviders   clean scheduling-relevant provider groups (coding-only vendors hidden unless already in use)
//   updateDecision   whether the update pop-up, web Reload banner, and nav dot show
import type { DesktopUpdatePayload, DesktopUpdaterMode } from './desktopManifest.ts';

export type SettingsPageId =
  | 'models'
  | 'capabilities'
  | 'memory'
  | 'permissions'
  | 'developers'
  | 'quality'
  | 'general'
  | 'team'
  | 'updates';

export type SettingsNavGroupId = 'ai_hub' | 'workspace';

export type SettingsIconName =
  | 'back'
  | 'search'
  | 'chat'
  | 'bot'
  | 'key'
  | 'flow'
  | 'chart'
  | 'cpu'
  | 'pulse'
  | 'sliders'
  | 'list'
  | 'plug'
  | 'users'
  | 'card'
  | 'refresh'
  | 'chev'
  | 'check'
  | 'x'
  | 'up'
  | 'down'
  | 'info'
  | 'drive'
  | 'file'
  | 'mcp'
  | 'globe'
  | 'folder'
  | 'menu';

export interface SettingsNavItem {
  id: SettingsPageId;
  icon: SettingsIconName;
  badge?: string;
}

export interface SettingsNavGroup {
  id: SettingsNavGroupId;
  items: readonly SettingsNavItem[];
}

export interface SettingsRow {
  id: string;
  page: SettingsPageId;
  k: string;
  d: string | null;
  kw: string;
}

export interface SettingsSearchHit {
  page: SettingsPageId;
  rows: SettingsRow[];
}

export interface SettingsSearchResult {
  pages: SettingsPageId[];
  hits: SettingsSearchHit[];
}

export interface StartPageInput {
  tab?: string | null;
  aicSection?: string | null;
  page?: string | null;
}

export type ProviderGroupId = 'local' | 'popular' | 'more' | 'login';
export type ProviderStatus = 'connected' | 'not_connected' | 'not_tested' | 'no_key';
export type LoginVendor = 'claude' | 'codex';

export interface ProviderLike {
  id: string;
  name?: string;
  kind?: string;
  ready?: boolean;
  keySet?: boolean;
  needsKey?: boolean;
  connected?: boolean;
  active?: boolean;
  [key: string]: unknown;
}

export interface ProviderGroup<P extends ProviderLike = ProviderLike> {
  id: ProviderGroupId;
  list: P[];
}

export interface CurrentBuildInfo {
  version?: string;
  commit?: string;
}

export interface HealthPayload {
  version?: string;
  commit?: string;
}

export interface UpdateDecisionInput {
  current?: CurrentBuildInfo;
  desktop?: DesktopUpdatePayload | null;
  health?: HealthPayload | null;
  dismissed?: string | null;
}

export interface DesktopUpdateDecision {
  kind: 'desktop';
  state: string;
  version: string;
  from?: string;
  error: string | null;
  mode: DesktopUpdaterMode;
  canInstall: boolean;
  downloadUrl: string | null;
  releaseNotesUrl: string | null;
  assetName: string | null;
  popup: boolean;
  banner: false;
  dot: true;
}

export interface WebUpdateDecision {
  kind: 'web';
  state: 'reload';
  version: string;
  commit: string;
  from?: string;
  popup: false;
  banner: boolean;
  dot: true;
}

export interface NoUpdateDecision {
  readonly kind: 'none';
  readonly popup: false;
  readonly banner: false;
  readonly dot: false;
}

export type UpdateDecision = DesktopUpdateDecision | WebUpdateDecision | NoUpdateDecision;

export const NAV: readonly SettingsNavGroup[] = [
  {
    id: 'ai_hub',
    items: [
      { id: 'models', icon: 'cpu' },
      { id: 'capabilities', icon: 'list' },
      { id: 'memory', icon: 'chat' },
      { id: 'permissions', icon: 'key' },
      { id: 'developers', icon: 'mcp' },
    ],
  },
  {
    id: 'workspace',
    items: [
      { id: 'quality', icon: 'chart' },
      { id: 'general', icon: 'sliders' },
      { id: 'team', icon: 'users' },
      { id: 'updates', icon: 'refresh' },
    ],
  },
];
export const PAGES: SettingsPageId[] = NAV.flatMap((g) => g.items.map((i) => i.id));

// Every legacy Models/Settings route or section handoff redirects cleanly to its consolidated page (0 dead links).
export const LEGACY_SECTION: Record<string, SettingsPageId> = {
  agents: 'models',
  conn: 'models',
  accounts: 'models',
  chat: 'models',
  orch: 'models',
  lab: 'capabilities',
  integ: 'capabilities',
  bench: 'quality',
  solvers: 'quality',
  ready: 'developers',
  onboard: 'general',
  billing: 'team',
};
export const AIC_SECTION_KEY = 'airl.aic.sec';
export const SETTINGS_OPEN = 'solv:settings-open';
export const PAGE_KEY = 'airl.settings.page';

export function resolvePage(page: string | null | undefined): SettingsPageId | null {
  if (!page) return null;
  if ((PAGES as readonly string[]).includes(page)) return page as SettingsPageId;
  if (LEGACY_SECTION[page]) return LEGACY_SECTION[page];
  return null;
}

/** { tab, aicSection?, page? } -> consolidated page id. #tab=models opens Models (F215). */
export function startPage({ tab, aicSection, page }: StartPageInput = {}): SettingsPageId {
  const fromSec = resolvePage(aicSection);
  if (fromSec) return fromSec;
  if (tab === 'models') return 'models';
  const fromPage = resolvePage(page);
  return fromPage || 'general';
}

const R = (page: SettingsPageId, id: string, kw = '', noDesc = false): SettingsRow => ({
  id,
  page,
  k: 'ws.set.r_' + id,
  d: noDesc ? null : 'ws.set.rd_' + id,
  kw,
});

export const ROWS: readonly SettingsRow[] = [
  R('models', 'chat_answer', 'provider default model auto ollama llama-server hermes claude openai gemini'),
  R('models', 'chat_model', 'fast light model offline rules fallback'),
  R('models', 'ac_providers', 'connect manage anthropic openai gemini openrouter deepseek ollama local key api'),
  R('models', 'ac_hosts', 'local network hosts allowlist model server'),
  R('models', 'or_fallback', 'fallback order reorder provider'),
  R('models', 'ag_team', 'skedy team specialists memory mention roster'),
  R('capabilities', 'chat_skills', 'playbooks skills f206 dcma delay critical lookahead summary'),
  R('capabilities', 'sl_lab', 'skill lab train edit test score'),
  R('capabilities', 'chat_doit', 'do it page agent cursor assist'),
  R('capabilities', 'in_files', 'xer p6 primavera xml microsoft project excel spider import export integrations'),
  R('capabilities', 'in_agent', 'agent access mcp webmcp relay 156 tools'),
  R('memory', 'chat_history', 'memory sessions history retention rebuild'),
  R('memory', 'chat_export', 'export json history'),
  R('memory', 'mem_external', 'use in other agents claude desktop codex claude code hermes cursor opencode aside mcp'),
  R('permissions', 'ag_apply', 'permissions ask only propose edits edit dry-run allow deny'),
  R('developers', 'rd_list', 'developers cli mcp check setup doctor playbooks folder config'),
  R('quality', 'be_run', 'accuracy benchmark run rules pipeline'),
  R('quality', 'so_list', 'cpm level optimise spider generate solvers'),
  R('general', 'ge_lang', 'language english indonesia bahasa'),
  R('general', 'ge_undo', 'undo steps'),
  R('general', 'ge_auto', 'autosave automatic save'),
  R('general', 'ge_automax', 'autosave automatic saves kept'),
  R('general', 'ge_autosec', 'autosave seconds interval'),
  R('general', 'ge_backup', 'backups save version'),
  R('general', 'ge_back', 'back button views history'),
  R('general', 'ge_sheet', 'import sheet workbook excel'),
  R('general', 'ge_learned', 'import templates learned export'),
  R('general', 'ge_account', 'account sign in organisation data export'),
  R('general', 'ge_help', 'help user guide tours support onboarding checklist'),
  R('team', 'tm_team', 'team members seats invite'),
  R('team', 'tm_account', 'account export zip delete member sso'),
  R('team', 'bi_plans', 'plans pricing free plus pro billing'),
  R('team', 'bi_invoices', 'billing invoices cancel'),
  R('team', 'bi_credits', 'credits wallet top up'),
  R('team', 'bi_key', 'bring your own api key no credits'),
  R('updates', 'up_version', 'version installed'),
  R('updates', 'up_check', 'check for updates'),
  R('updates', 'up_notes', "release notes what's new"),
  R('updates', 'up_licence', 'licence license edition activate'),
  R('updates', 'up_notices', 'third-party notices open source mit'),
];

export function searchSettings(
  q: string | null | undefined,
  rows: readonly SettingsRow[],
  t: (key: string) => string,
): SettingsSearchResult | null {
  const s = String(q || '').trim().toLowerCase();
  if (!s) return null;
  const hit = rows.filter((r) =>
    (t(r.k) + ' ' + (r.d ? t(r.d) : '') + ' ' + (r.kw || '') + ' ' + t('ws.set.p_' + r.page)).toLowerCase().includes(s),
  );
  const pages = PAGES.filter((p) => hit.some((r) => r.page === p));
  return { pages, hits: pages.map((page) => ({ page, rows: hit.filter((r) => r.page === page) })) };
}

export function markParts(text: string, q: string | null | undefined): Array<[string, boolean]> {
  const s = String(text);
  const w = String(q || '').trim();
  if (!w) return [[s, false]];
  const out: Array<[string, boolean]> = [];
  const low = s.toLowerCase();
  const lw = w.toLowerCase();
  let at = 0;
  let i: number;
  while ((i = low.indexOf(lw, at)) >= 0) {
    if (i > at) out.push([s.slice(at, i), false]);
    out.push([s.slice(i, i + w.length), true]);
    at = i + w.length;
  }
  if (at < s.length) out.push([s.slice(at), false]);
  return out;
}

// Clean scheduling-relevant provider groups (AHR32): coding-only/niche vendors hidden unless already configured.
export const PROVIDER_GROUPS: ReadonlyArray<{ id: ProviderGroupId; ids: readonly string[] }> = [
  { id: 'local', ids: ['ollama', 'local-openai', 'lmstudio', 'hermes'] },
  { id: 'popular', ids: ['claude', 'openai', 'gemini', 'openrouter'] },
  { id: 'more', ids: ['deepseek', 'custom'] },
  { id: 'login', ids: ['claude-login', 'codex-login', 'gemini-login', 'opencode-login'] },
];
export const LOGIN_VENDORS: Readonly<Record<LoginVendor, LoginVendor>> = { claude: 'claude', codex: 'codex' };
const LOGIN_BY_ID: Record<string, LoginVendor> = {
  claude: 'claude',
  'claude-login': 'claude',
  openai: 'codex',
  'codex-login': 'codex',
};
export const loginVendorOf = (id: string): LoginVendor | '' => LOGIN_BY_ID[id] || '';
export const isCliLoginKind = (kind: string | undefined): boolean =>
  kind === 'claude-cli' || kind === 'codex-cli' || kind === 'gemini-cli' || kind === 'opencode-cli';
const HIDDEN: readonly string[] = ['andalai', '9router', 'typesafe', 'devin', 'antigravity', 'opencode-go', 'minimax', 'grok', 'glm'];
const inUse = (p: ProviderLike): boolean => !!(p.keySet || p.connected || p.active || p.ready);

export function groupProviders<P extends ProviderLike>(providers: readonly P[] | null | undefined): ProviderGroup<P>[] {
  const list = providers || [];
  const known = new Set(PROVIDER_GROUPS.flatMap((g) => g.ids));
  const by: Record<string, P> = Object.fromEntries(list.map((p) => [p.id, p]));
  const extra = list.filter((p) => !known.has(p.id) && (!HIDDEN.includes(p.id) || inUse(p)));
  return PROVIDER_GROUPS.map((g) => ({
    id: g.id,
    list: [...g.ids.map((id) => by[id]).filter((p): p is P => Boolean(p)), ...(g.id === 'more' ? extra : [])],
  })).filter((g) => g.list.length > 0);
}

export const statusOf = (p: ProviderLike): ProviderStatus =>
  p.ready ? 'connected' : isCliLoginKind(p.kind) ? 'not_connected' : p.keySet || !p.needsKey ? 'not_tested' : 'no_key';
export const toneOf: Readonly<Record<ProviderStatus, string>> = {
  connected: 'ok',
  not_connected: 'warn',
  not_tested: 'warn',
  no_key: '',
};

// ---------------------------------------------------------------- updates
const VER = /^(\d+)\.(\d+)\.(\d+)/;
export function newer(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = VER.exec(String(a || ''));
  const y = VER.exec(String(b || ''));
  if (!x || !y) return false;
  for (let i = 1; i <= 3; i++) if (+x[i] !== +y[i]) return +x[i] > +y[i];
  return false;
}
const SHOWN: readonly string[] = ['available', 'downloading', 'ready', 'error', 'installing'];
const STICKY: readonly string[] = ['downloading', 'error', 'installing'];
const NONE: NoUpdateDecision = Object.freeze({ kind: 'none', popup: false, banner: false, dot: false });

export function updateDecision({
  current = {},
  desktop = null,
  health = null,
  dismissed = null,
}: UpdateDecisionInput = {}): UpdateDecision {
  const d = desktop;
  if (d && d.enabled && d.latest && SHOWN.includes(d.state) && newer(d.latest.version, d.current || current.version)) {
    const version = d.latest.version;
    return {
      kind: 'desktop',
      state: d.state,
      version,
      from: d.current || current.version,
      error: d.error || null,
      mode: d.mode || (d.canInstall === false ? 'manifest' : 'signed'),
      canInstall: d.canInstall !== false && d.mode !== 'manifest',
      downloadUrl: d.latest.download_url || null,
      releaseNotesUrl: d.latest.release_notes_url || null,
      assetName: d.latest.asset_name || null,
      popup: dismissed !== version || STICKY.includes(d.state),
      banner: false,
      dot: true,
    };
  }
  const h = health;
  const live = (c: unknown): c is string => typeof c === 'string' && c.length > 0 && c !== 'dev';
  if (h && live(h.commit) && live(current.commit) && current.version !== 'dev' && h.commit !== current.commit) {
    return {
      kind: 'web',
      state: 'reload',
      version: String(h.version || ''),
      commit: h.commit,
      from: current.version,
      popup: false,
      banner: dismissed !== h.commit,
      dot: true,
    };
  }
  return NONE;
}

export const dismissKey = (u: UpdateDecision): string | null =>
  u.kind === 'web' ? u.commit : u.kind === 'desktop' ? u.version : null;

export function settingsDetail<T extends object>(page: string | null | undefined, detail: T) {
  if (page === 'lab') return { ...detail, showLab: true };
  if (page === 'solvers' || page === 'bench') return { ...detail, sub: page };
  return { ...detail };
}
