// Pure model & API client for F215 AI & Agents Hub (AHR01..AHR10, AHR30, AHR34).
// Zero React, zero personal bots, write-only key handling, plain-HTTP clipboard fallback.
import { ROSTER } from '../../agent/roster.js';

export const PLAYBOOKS_DIR = '~/.solvarium/playbooks';

export const F215_TABS = [
  { id: 'models', feature: 'AHR03' },
  { id: 'capabilities', feature: 'AHR07' },
  { id: 'memory', feature: 'AHR08' },
  { id: 'permissions', feature: 'AHR09' },
  { id: 'developers', feature: 'AHR10' },
];

export const DEFAULT_HUB_PROVIDERS = [
  { id: 'ollama', name: 'Ollama (Local)', kind: 'local', subtitle: '127.0.0.1:11434 · Local Ollama server', baseUrl: 'http://127.0.0.1:11434', status: 'not_tested', keySet: false, keyHint: '', model: 'qwen4-35b-a3b', models: ['qwen4-35b-a3b', 'llama3.3:8b'], needsKey: false },
  { id: 'local-openai', name: 'Local OpenAI Server', kind: 'local-openai', subtitle: 'llama-server / Unsloth / oMLX / LM Studio (127.0.0.1:8080)', baseUrl: 'http://127.0.0.1:8080/v1', status: 'not_tested', keySet: false, keyHint: '', model: 'Qwen4-35B-A3B-UD-Q4_K_XL', models: ['Qwen4-35B-A3B-UD-Q4_K_XL'], needsKey: false },
  { id: 'hermes', name: 'Hermes Gateway', kind: 'hermes', subtitle: 'Local bridge · Isolated from Skedy team', baseUrl: 'http://127.0.0.1:8787', status: 'not_connected', keySet: false, keyHint: '', model: 'hermes-local', models: ['hermes-local'], needsKey: false },
  { id: 'claude', name: 'Claude', kind: 'cloud', subtitle: 'Anthropic API key or Claude CLI', baseUrl: 'https://api.anthropic.com/v1', status: 'not_connected', keySet: false, keyHint: '', model: 'claude-sonnet-4-6', models: ['claude-sonnet-4-6', 'claude-haiku-4-5'], needsKey: true },
  { id: 'openai', name: 'ChatGPT / OpenAI', kind: 'cloud', subtitle: 'OpenAI API key or Codex CLI', baseUrl: 'https://api.openai.com/v1', status: 'not_connected', keySet: false, keyHint: '', model: 'gpt-5.4', models: ['gpt-5.4', 'gpt-5.4-mini'], needsKey: true },
  { id: 'gemini', name: 'Google Gemini', kind: 'cloud', subtitle: 'Gemini API key or Gemini CLI', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', status: 'not_connected', keySet: false, keyHint: '', model: 'gemini-2.5-pro', models: ['gemini-2.5-pro', 'gemini-2.5-flash'], needsKey: true },
  { id: 'openrouter', name: 'OpenRouter', kind: 'cloud', subtitle: 'API key · Live /models catalog', baseUrl: 'https://openrouter.ai/api/v1', status: 'not_connected', keySet: false, keyHint: '', model: 'anthropic/claude-sonnet-4-6', models: ['anthropic/claude-sonnet-4-6'], needsKey: true },
  { id: 'deepseek', name: 'DeepSeek / Custom HTTP', kind: 'custom', subtitle: 'OpenAI-compatible endpoint (DeepSeek, Qwen, Moonshot, Custom)', baseUrl: 'https://api.deepseek.com/v1', status: 'not_connected', keySet: false, keyHint: '', model: 'deepseek-chat', models: ['deepseek-chat', 'deepseek-reasoner'], needsKey: true },
];

export const DEFAULT_EXTERNAL_AGENTS = [
  { id: 'claude-desktop', name: 'Claude Desktop', installed: true, connected: false, configPath: '~/Library/Application Support/Claude/claude_desktop_config.json' },
  { id: 'codex', name: 'ChatGPT Desktop & Codex', installed: true, connected: false, configPath: '~/.codex/config.toml' },
  { id: 'claude-code', name: 'Claude Code', installed: true, connected: false, configPath: '~/.claude.json' },
  { id: 'hermes', name: 'Hermes', installed: true, connected: false, configPath: '~/.hermes/mcp.json' },
  { id: 'cursor', name: 'Cursor', installed: false, connected: false, configPath: '~/.cursor/mcp.json' },
  { id: 'opencode', name: 'OpenCode', installed: false, connected: false, configPath: '~/.config/opencode/opencode.json' },
  { id: 'aside', name: 'Aside', installed: false, connected: false, configPath: '~/.aside/mcp.json' },
];

export const DEFAULT_PERMISSIONS = {
  defaultMode: 'ask',
  rules: {
    read: 'allow',
    cpm: 'ask',
    mutate: 'ask',
    export: 'allow',
    delete: 'deny',
  },
};

export const PERMISSION_ROWS = [
  { id: 'read', t: 'ws.f215.rule_read_t', d: 'ws.f215.rule_read_d' },
  { id: 'cpm', t: 'ws.f215.rule_cpm_t', d: 'ws.f215.rule_cpm_d' },
  { id: 'mutate', t: 'ws.f215.rule_mutate_t', d: 'ws.f215.rule_mutate_d' },
  { id: 'export', t: 'ws.f215.rule_export_t', d: 'ws.f215.rule_export_d' },
  { id: 'delete', t: 'ws.f215.rule_delete_t', d: 'ws.f215.rule_delete_d' },
];

export const PERSONAL_BOT_IDS = new Set([
  'zedd', 'worker-1', 'worker-2', 'worker-3', 'worker-4', 'worker-5',
  'grabber-bot', '2nd-brain', 'suhu-pmt',
]);

/** Filter out personal Hermes bots and non-chat ownScreen stubs; mark all remaining specialists In app. */
export function filterRunnableSpecialists(agents) {
  const src = Array.isArray(agents) && agents.length ? agents : ROSTER;
  return src
    .filter(a => a && a.kind !== 'hermes' && !a.ownScreen && !PERSONAL_BOT_IDS.has(a.id))
    .map(a => ({
      ...a,
      roleText: typeof a.role === 'string' ? a.role : (a.role && (a.role.en || a.role.id)) || a.domain || '',
      memoryText: typeof a.memory === 'string' ? a.memory : (a.memory && (a.memory.en || a.memory.id)) || '',
      helps: Array.isArray(a.helps) ? a.helps : [],
      examples: Array.isArray(a.examples) ? a.examples : [],
      inApp: true,
    }));
}

export function normalizeProviders(raw) {
  const byId = new Map(DEFAULT_HUB_PROVIDERS.map(p => [p.id, { ...p }]));
  for (const p of raw || []) {
    if (!p || !p.id) continue;
    const base = byId.get(p.id) || {
      id: p.id, name: p.name || p.id, kind: p.kind || 'custom', subtitle: p.subtitle || p.baseUrl || '',
      baseUrl: p.baseUrl || '', status: 'not_connected', keySet: false, keyHint: '', model: '', models: [], needsKey: true,
    };
    const status = p.status || (p.ready || p.connected ? 'connected' : p.keySet ? 'not_tested' : base.status);
    byId.set(p.id, {
      ...base,
      ...p,
      status,
      models: [...new Set([p.model || base.model, ...(p.models || base.models || [])].filter(Boolean))],
    });
  }
  return [...byId.values()];
}

export function providerTone(status) {
  if (status === 'connected' || status === 'ready') return 'ok';
  if (status === 'not_tested') return 'warn';
  return '';
}

export function reorderFallback(order, index, dir) {
  const list = [...(order || [])];
  const next = index + dir;
  if (next < 0 || next >= list.length) return list;
  [list[index], list[next]] = [list[next], list[index]];
  return list;
}

export function toggleFallbackProvider(order, id, add) {
  const list = [...(order || [])];
  if (add) return list.includes(id) ? list : [...list, id];
  return list.filter(x => x !== id);
}

export function buildMcpConfigJson(origin = 'http://127.0.0.1:33036') {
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

export async function copyTextWithFallback(text) {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Plain HTTP origin or denied clipboard API: fall through to execCommand fallback.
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

export async function fetchJsonSafe(url, init) {
  const r = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init && init.headers) },
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
  return j;
}

export function buildModelChoices(providers) {
  const out = [];
  for (const p of providers || []) {
    for (const m of p.models || []) {
      out.push({ value: p.id + ':' + m, label: p.name + ' · ' + m, providerId: p.id, model: m });
    }
  }
  return out;
}
