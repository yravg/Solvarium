import { ROSTER } from '../../agent/roster.js';

export interface F215TabDef {
  id: 'models' | 'capabilities' | 'memory' | 'permissions' | 'developers';
  feature: string;
}

export interface HubProvider {
  id: string;
  name: string;
  kind: string;
  subtitle: string;
  baseUrl: string;
  status: string;
  keySet: boolean;
  keyHint: string;
  model: string;
  activeModel?: string;
  ready?: boolean;
  connected?: boolean;
  models: string[];
  needsKey: boolean;
  [key: string]: unknown;
}

export interface ExternalAgentDef {
  id: string;
  name: string;
  installed: boolean;
  connected: boolean;
  configPath: string;
}

export type PermissionPolicy = 'allow' | 'ask' | 'deny';
export type PermissionRuleKey = 'read' | 'cpm' | 'mutate' | 'export' | 'delete';

export interface HubPermissions {
  defaultMode: string;
  sandboxPolicy?: string;
  rules: Record<PermissionRuleKey, PermissionPolicy>;
  rawAllow?: string[];
  rawAsk?: string[];
  rawDeny?: string[];
}

export interface ServerPermissionsPayload {
  defaultMode?: string;
  sandboxPolicy?: string;
  rules?: Partial<Record<PermissionRuleKey, PermissionPolicy>>;
  allow?: string[];
  ask?: string[];
  deny?: string[];
}

export interface RosterAgentLike {
  id: string;
  name: string;
  kind?: string;
  ownScreen?: unknown;
  domain?: string;
  role?: string | { en?: string; id?: string };
  memory?: string | { en?: string; id?: string };
  helps?: unknown[];
  examples?: unknown[];
  [key: string]: unknown;
}

export interface RunnableSpecialist extends RosterAgentLike {
  roleText: string;
  memoryText: string;
  helps: unknown[];
  examples: unknown[];
  inApp: true;
}

export interface ModelChoice {
  value: string;
  label: string;
  providerId: string;
  model: string;
}

export const PLAYBOOKS_DIR = '~/.solvarium/playbooks';

export const F215_TABS: F215TabDef[] = [
  { id: 'models', feature: 'AHR03' },
  { id: 'capabilities', feature: 'AHR07' },
  { id: 'memory', feature: 'AHR08' },
  { id: 'permissions', feature: 'AHR09' },
  { id: 'developers', feature: 'AHR10' },
];

export const DEFAULT_HUB_PROVIDERS: HubProvider[] = [
  { id: 'ollama', name: 'Ollama (Local)', kind: 'local', subtitle: '127.0.0.1:11434 · Local Ollama server', baseUrl: 'http://127.0.0.1:11434', status: 'not_tested', keySet: false, keyHint: '', model: 'qwen4-35b-a3b', models: ['qwen4-35b-a3b', 'llama3.3:8b'], needsKey: false },
  { id: 'local-openai', name: 'Local OpenAI Server', kind: 'local-openai', subtitle: 'llama-server / Unsloth / oMLX / LM Studio (127.0.0.1:8080)', baseUrl: 'http://127.0.0.1:8080/v1', status: 'not_tested', keySet: false, keyHint: '', model: 'Qwen4-35B-A3B-UD-Q4_K_XL', models: ['Qwen4-35B-A3B-UD-Q4_K_XL'], needsKey: false },
  { id: 'hermes', name: 'Hermes Gateway', kind: 'hermes', subtitle: 'Local bridge · Isolated from Skedy team', baseUrl: 'http://127.0.0.1:8787', status: 'not_connected', keySet: false, keyHint: '', model: 'hermes-local', models: ['hermes-local'], needsKey: false },
  { id: 'claude', name: 'Claude', kind: 'cloud', subtitle: 'Anthropic API key or Claude CLI', baseUrl: 'https://api.anthropic.com/v1', status: 'not_connected', keySet: false, keyHint: '', model: 'claude-sonnet-4-6', models: ['claude-sonnet-4-6', 'claude-haiku-4-5'], needsKey: true },
  { id: 'openai', name: 'ChatGPT / OpenAI', kind: 'cloud', subtitle: 'OpenAI API key or Codex CLI', baseUrl: 'https://api.openai.com/v1', status: 'not_connected', keySet: false, keyHint: '', model: 'gpt-5.4', models: ['gpt-5.4', 'gpt-5.4-mini'], needsKey: true },
  { id: 'gemini', name: 'Google Gemini', kind: 'cloud', subtitle: 'Gemini API key or Gemini CLI', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', status: 'not_connected', keySet: false, keyHint: '', model: 'gemini-2.5-pro', models: ['gemini-2.5-pro', 'gemini-2.5-flash'], needsKey: true },
  { id: 'openrouter', name: 'OpenRouter', kind: 'cloud', subtitle: 'API key · Live /models catalog', baseUrl: 'https://openrouter.ai/api/v1', status: 'not_connected', keySet: false, keyHint: '', model: 'anthropic/claude-sonnet-4-6', models: ['anthropic/claude-sonnet-4-6'], needsKey: true },
  { id: 'deepseek', name: 'DeepSeek / Custom HTTP', kind: 'custom', subtitle: 'OpenAI-compatible endpoint (DeepSeek, Qwen, Moonshot, Custom)', baseUrl: 'https://api.deepseek.com/v1', status: 'not_connected', keySet: false, keyHint: '', model: 'deepseek-chat', models: ['deepseek-chat', 'deepseek-reasoner'], needsKey: true },
];

export const DEFAULT_EXTERNAL_AGENTS: ExternalAgentDef[] = [
  { id: 'claude-desktop', name: 'Claude Desktop', installed: true, connected: false, configPath: '~/Library/Application Support/Claude/claude_desktop_config.json' },
  { id: 'codex', name: 'ChatGPT Desktop & Codex', installed: true, connected: false, configPath: '~/.codex/config.toml' },
  { id: 'claude-code', name: 'Claude Code', installed: true, connected: false, configPath: '~/.claude.json' },
  { id: 'hermes', name: 'Hermes', installed: true, connected: false, configPath: '~/.hermes/mcp.json' },
  { id: 'cursor', name: 'Cursor', installed: false, connected: false, configPath: '~/.cursor/mcp.json' },
  { id: 'opencode', name: 'OpenCode', installed: false, connected: false, configPath: '~/.config/opencode/opencode.json' },
  { id: 'aside', name: 'Aside', installed: false, connected: false, configPath: '~/.aside/mcp.json' },
];

export const DEFAULT_PERMISSIONS: HubPermissions = {
  defaultMode: 'ask',
  rules: {
    read: 'allow',
    cpm: 'ask',
    mutate: 'ask',
    export: 'allow',
    delete: 'deny',
  },
};

export const PERMISSION_ROWS: Array<{ id: PermissionRuleKey; t: string; d: string }> = [
  { id: 'read', t: 'ws.f215.rule_read_t', d: 'ws.f215.rule_read_d' },
  { id: 'cpm', t: 'ws.f215.rule_cpm_t', d: 'ws.f215.rule_cpm_d' },
  { id: 'mutate', t: 'ws.f215.rule_mutate_t', d: 'ws.f215.rule_mutate_d' },
  { id: 'export', t: 'ws.f215.rule_export_t', d: 'ws.f215.rule_export_d' },
  { id: 'delete', t: 'ws.f215.rule_delete_t', d: 'ws.f215.rule_delete_d' },
];

export const PERSONAL_BOT_IDS = new Set<string>([
  'zedd', 'worker-1', 'worker-2', 'worker-3', 'worker-4', 'worker-5',
  'grabber-bot', '2nd-brain', 'suhu-pmt',
]);

export function filterRunnableSpecialists(agents?: ReadonlyArray<RosterAgentLike>): RunnableSpecialist[] {
  const src: ReadonlyArray<RosterAgentLike> = Array.isArray(agents) && agents.length ? agents : (ROSTER as RosterAgentLike[]);
  return src
    .filter((a) => a && a.kind !== 'hermes' && !a.ownScreen && !PERSONAL_BOT_IDS.has(a.id))
    .map((a) => ({
      ...a,
      roleText: typeof a.role === 'string' ? a.role : (a.role && (a.role.en || a.role.id)) || a.domain || '',
      memoryText: typeof a.memory === 'string' ? a.memory : (a.memory && (a.memory.en || a.memory.id)) || '',
      helps: Array.isArray(a.helps) ? a.helps : [],
      examples: Array.isArray(a.examples) ? a.examples : [],
      inApp: true as const,
    }));
}

export const PERMISSION_ACTION_MAP: Record<PermissionRuleKey, string> = {
  read: 'read_schedule',
  cpm: 'query_cpm',
  mutate: 'apply_schedule_edit',
  export: 'export_file',
  delete: 'delete_activity',
};

export function permissionsFromServer(d: ServerPermissionsPayload | null | undefined): HubPermissions {
  if (!d || typeof d !== 'object') return { ...DEFAULT_PERMISSIONS, rules: { ...DEFAULT_PERMISSIONS.rules } };
  if (d.rules && typeof d.rules === 'object') {
    return { defaultMode: d.defaultMode || 'ask', sandboxPolicy: d.sandboxPolicy || 'strict', rules: { ...DEFAULT_PERMISSIONS.rules, ...d.rules } };
  }
  const allowSet = new Set(Array.isArray(d.allow) ? d.allow : []);
  const askSet = new Set(Array.isArray(d.ask) ? d.ask : []);
  const denySet = new Set(Array.isArray(d.deny) ? d.deny : []);
  const rules: Record<PermissionRuleKey, PermissionPolicy> = { ...DEFAULT_PERMISSIONS.rules };
  for (const [uiKey, actionName] of Object.entries(PERMISSION_ACTION_MAP) as Array<[PermissionRuleKey, string]>) {
    if (denySet.has(actionName)) rules[uiKey] = 'deny';
    else if (allowSet.has(actionName)) rules[uiKey] = 'allow';
    else if (askSet.has(actionName)) rules[uiKey] = 'ask';
  }
  return {
    defaultMode: d.defaultMode || 'ask',
    sandboxPolicy: d.sandboxPolicy || 'strict',
    rules,
    rawAllow: [...allowSet],
    rawAsk: [...askSet],
    rawDeny: [...denySet],
  };
}

export function permissionsToServer(perms: Partial<HubPermissions> | null | undefined): {
  defaultMode: string;
  sandboxPolicy: string;
  allow: string[];
  ask: string[];
  deny: string[];
} {
  const mappedNames = new Set<string>(Object.values(PERMISSION_ACTION_MAP));
  const keepExtra = (arr?: string[] | null): string[] => (Array.isArray(arr) ? arr.filter((x) => !mappedNames.has(x)) : []);
  const allow = keepExtra(perms && perms.rawAllow);
  const ask = keepExtra(perms && perms.rawAsk);
  const deny = keepExtra(perms && perms.rawDeny);
  const rules = (perms && perms.rules) || DEFAULT_PERMISSIONS.rules;
  for (const [uiKey, actionName] of Object.entries(PERMISSION_ACTION_MAP) as Array<[PermissionRuleKey, string]>) {
    const pol = rules[uiKey] || 'ask';
    if (pol === 'allow') allow.push(actionName);
    else if (pol === 'deny') deny.push(actionName);
    else ask.push(actionName);
  }
  return {
    defaultMode: (perms && perms.defaultMode) || 'ask',
    sandboxPolicy: (perms && perms.sandboxPolicy) || 'strict',
    allow: [...new Set(allow)],
    ask: [...new Set(ask)],
    deny: [...new Set(deny)],
  };
}

export function isDoctorPass(row: { result?: unknown; res?: unknown } | null | undefined): boolean {
  return String((row && (row.result ?? row.res)) || '').toLowerCase() === 'pass';
}

export function normalizeProviders(raw: unknown): HubProvider[] {
  const byId = new Map<string, HubProvider>(DEFAULT_HUB_PROVIDERS.map((p) => [p.id, { ...p }]));
  const list: Array<Partial<HubProvider> & { id?: string }> = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object'
      ? Object.entries(raw as Record<string, unknown>)
          .map(([id, v]) => (v && typeof v === 'object' ? { id, ...(v as Partial<HubProvider>) } : null))
          .filter((x): x is Partial<HubProvider> & { id: string } => x !== null)
      : [];
  for (const p of list) {
    if (!p || !p.id) continue;
    const base: HubProvider = byId.get(p.id) || {
      id: p.id, name: p.name || p.id, kind: p.kind || 'custom', subtitle: p.subtitle || p.baseUrl || '',
      baseUrl: p.baseUrl || '', status: 'not_connected', keySet: false, keyHint: '', model: '', models: [], needsKey: true,
    };
    const model = p.model || p.activeModel || base.model;
    const status = p.status || (p.ready || p.connected ? 'connected' : p.keySet ? 'not_tested' : base.status);
    const mergedModels = [...new Set([model, ...(Array.isArray(p.models) ? p.models : []), ...(base.models || [])].filter(Boolean))];
    byId.set(p.id, {
      ...base,
      ...p,
      id: p.id,
      model,
      status,
      models: mergedModels,
    });
  }
  return [...byId.values()];
}

export function providerTone(status: string): 'ok' | 'warn' | '' {
  if (status === 'connected' || status === 'ready') return 'ok';
  if (status === 'not_tested') return 'warn';
  return '';
}

export function reorderFallback(order: ReadonlyArray<string> | null | undefined, index: number, dir: number): string[] {
  const list = [...(order || [])];
  const next = index + dir;
  if (next < 0 || next >= list.length) return list;
  [list[index], list[next]] = [list[next], list[index]];
  return list;
}

export function toggleFallbackProvider(order: ReadonlyArray<string> | null | undefined, id: string, add: boolean): string[] {
  const list = [...(order || [])];
  if (add) return list.includes(id) ? list : [...list, id];
  return list.filter((x) => x !== id);
}

export function buildMcpConfigJson(origin = 'http://127.0.0.1:33036'): string {
  return JSON.stringify({
    mcpServers: {
      solvarium: {
        command: 'solvarium-cli',
        args: ['mcp', 'stdio'],
        url: origin.replace(/\/$/, '') + '/mcp',
      },
    },
  }, null, 2);
}

export async function copyTextWithFallback(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
  }
  if (typeof document === 'undefined') return false;
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return !!ok;
  } catch {
    return false;
  }
}

export async function fetchJsonSafe(url: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const r = await fetch(url, {
    credentials: 'same-origin',
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init && init.headers) },
  });
  const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) throw new Error(typeof j.error === 'string' ? j.error : 'HTTP ' + r.status);
  return j;
}

export function buildModelChoices(providers?: ReadonlyArray<Pick<HubProvider, 'id' | 'name' | 'models'>> | null): ModelChoice[] {
  const out: ModelChoice[] = [];
  for (const p of providers || []) {
    for (const m of p.models || []) {
      out.push({ value: p.id + ':' + m, label: p.name + ' · ' + m, providerId: p.id, model: m });
    }
  }
  return out;
}
