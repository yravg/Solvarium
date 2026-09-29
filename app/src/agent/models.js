// Pluggable model layer for the scheduling agent.
//
// Any provider can sit behind the chat: native Ollama, or any
// OpenAI-compatible endpoint (9router, andalai, OpenRouter, LM Studio, vLLM,
// Groq …). Every provider gets the same contract as the Python backend: one
// tool, propose_edits, whose arguments are coerced through agent.js
// (normalizeArgs) so the model can phrase a proposal but never edit directly.
//
// Grounding is shared too: the model is briefed with the project summary,
// the knowledge-network neighbourhood of the mentioned entities, the lessons
// accepted earlier on the same scope, the template the request classified as
// and the loaded agent pack version. That brief is the same text "Copy prompt"
// produces, so what you paste into an external model equals what the wired
// provider sees.
import { detectIntent, chipsToFilter, collectChips, coerceFilter } from './agent.js';
import { buildProjectSummary } from './projectSummary.js';
import { classifyQuery } from './templates.js';
import { chipNodeIds, localGraph } from './brain.js';

export const MODELS_LS_KEY = 'airl.agent.models.v1';
export const PREFERRED_OLLAMA_MODEL = 'scheduling-agent-3b';

/** Built-in provider presets. `kind` decides the wire protocol. */
export const PROVIDER_PRESETS = [
  { id: 'ollama', name: 'Ollama (local)', kind: 'ollama', baseUrl: 'http://localhost:11434', model: PREFERRED_OLLAMA_MODEL, needsKey: false,
    note: 'Start with OLLAMA_ORIGINS=http://localhost:33033 ollama serve. Fine-tuned tag scheduling-agent-3b preferred.' },
  { id: '9router', name: '9router (local router)', kind: 'openai', baseUrl: 'http://localhost:20128/v1', model: '', needsKey: false,
    note: 'OpenAI-compatible local router; pick any routed model id. Add the router API key if one is configured.' },
  { id: 'andalai', name: 'andalai.com', kind: 'openai', baseUrl: 'https://api.andalai.com/v1', model: '', needsKey: true,
    note: 'OpenAI-compatible hosted gateway. Paste your andalai API key; set the base URL from your dashboard if it differs.' },
  { id: 'openrouter', name: 'OpenRouter', kind: 'openai', baseUrl: 'https://openrouter.ai/api/v1', model: 'anthropic/claude-sonnet-4', needsKey: true,
    note: 'Any OpenRouter model id.' },
  { id: 'lmstudio', name: 'LM Studio (local)', kind: 'openai', baseUrl: 'http://localhost:1234/v1', model: '', needsKey: false,
    note: 'LM Studio local server (Developer tab → Start server).' },
  { id: 'custom', name: 'Custom OpenAI-compatible', kind: 'openai', baseUrl: '', model: '', needsKey: false,
    note: 'Any /v1/chat/completions endpoint with tool calling.' },
];

export function presetById(id) { return PROVIDER_PRESETS.find(p => p.id === id) || PROVIDER_PRESETS[0]; }

/** Config persisted in localStorage: which provider is on, plus per-provider overrides (url, key, model). */
export function readModelConfig(storage) {
  let raw = null;
  try { raw = JSON.parse(storage.getItem(MODELS_LS_KEY) || 'null'); } catch { raw = null; }
  const cfg = { on: false, providerId: 'ollama', providers: {}, ...(raw || {}) };
  if (!presetById(cfg.providerId) || presetById(cfg.providerId).id !== cfg.providerId) cfg.providerId = 'ollama';
  return cfg;
}

export function writeModelConfig(storage, cfg) {
  try { storage.setItem(MODELS_LS_KEY, JSON.stringify({ on: !!cfg.on, providerId: cfg.providerId, providers: cfg.providers || {} })); } catch { /* storage blocked: config stays in memory */ }
}

/** Effective provider = preset merged with the user's overrides. */
export function activeProvider(cfg) {
  const preset = presetById(cfg.providerId);
  const ov = (cfg.providers || {})[preset.id] || {};
  return { ...preset, baseUrl: ov.baseUrl || preset.baseUrl, apiKey: ov.apiKey || '', model: ov.model || preset.model };
}

const trimUrl = (u) => String(u || '').replace(/\/$/, '');
const authHeaders = (p) => (p.apiKey ? { Authorization: 'Bearer ' + p.apiKey } : {});

export async function providerHealth(p, fetchImpl = globalThis.fetch) {
  if (!p.baseUrl) return { ok: false, detail: 'no base URL' };
  try {
    const url = p.kind === 'ollama' ? trimUrl(p.baseUrl) + '/api/tags' : trimUrl(p.baseUrl) + '/models';
    const r = await fetchImpl(url, { headers: authHeaders(p), signal: AbortSignal.timeout(4000) });
    if (!r.ok) return { ok: false, detail: 'HTTP ' + r.status };
    const j = await r.json();
    const models = p.kind === 'ollama' ? (j.models || []).map(m => m.name) : (j.data || []).map(m => m.id);
    return { ok: true, models };
  } catch (e) {
    return { ok: false, detail: e.message };
  }
}

/** Prefer scheduling-agent-3b (exact or :latest), then explicit override, then first tag. */
export function pickModel(preferred, available, fallback = PREFERRED_OLLAMA_MODEL) {
  const list = available || [];
  const want = String(preferred || fallback || '').trim();
  if (want) {
    const hit = list.find(n => n === want || n === want + ':latest' || n.startsWith(want + ':'));
    if (hit) return hit;
    if (preferred && String(preferred).trim()) return String(preferred).trim();
  }
  const soft = list.find(n => /^scheduling-agent-3b\b/i.test(n)) || list.find(n => /^scheduling-agent\b/i.test(n));
  return soft || list[0] || want || '';
}
export const pickOllamaModel = pickModel;

export const TOOL = {
  type: 'function',
  function: {
    name: 'propose_edits',
    description: 'Propose deterministic schedule edits. Scope with wbs names, resource ids, activity ids, or a name fragment; pick one operation.',
    parameters: {
      type: 'object',
      properties: {
        op: { type: 'string', enum: ['multiply_duration', 'add_duration_days', 'set_duration', 'delay_start', 'add_lag_after', 'add_lag_before'] },
        value: { type: 'number' },
        wbs_ids: { type: 'array', items: { type: 'string' } },
        activity_ids: { type: 'array', items: { type: 'string' } },
        resource_ids: { type: 'array', items: { type: 'string' } },
        name_contains: { type: 'string' },
      },
      required: ['op', 'value'],
    },
  },
};

/**
 * Brief for the model: project summary + knowledge network + lessons +
 * template hint + agent pack. `brain` is the App's buildBrain output (may be
 * null), `lessons` the lessons on the chips' scope.
 */
export function buildGrounding({ project, message, projectCode = '', brain = null, lessons = [], trainVersion = '' }) {
  const chips = collectChips(project, message);
  const summary = buildProjectSummary(project).text;
  const cls = classifyQuery(message);
  const netLines = [];
  if (brain) {
    for (const id of chipNodeIds(projectCode, chips)) {
      if (!brain.nodes.some(n => n.id === id)) continue;
      const g = localGraph(brain, id, 1);
      const neigh = g.nodes.filter(n => n.id !== id).slice(0, 12).map(n => `${n.kind}:${n.label}`).join(', ');
      if (neigh) netLines.push(`${id} → ${neigh}`);
    }
  }
  const block = (h, b) => (b ? `--- ${h} ---\n${b}\n\n` : '');
  const system = [
    'You are a construction scheduling agent. You NEVER edit the schedule yourself;',
    'you either answer briefly from the given facts or call propose_edits once.',
    'Durations and lags are integer working days. Mentions like #A7 or #"Bulk excavation" name activities, WBS or codes.',
    trainVersion ? `Agent pack: ${trainVersion} (rule parser + lessons).` : '',
    '',
    block('PROJECT', summary)
    + block('KNOWLEDGE NETWORK', netLines.join('\n'))
    + block('EARLIER ON THIS SCOPE', lessons.map(l => `${new Date(l.when).toISOString().slice(0, 10)} · ${l.project} · ${l.request} → ${l.impact}`).join('\n'))
    + block('TEMPLATE HINT', cls.templateId !== 'understanding-request' ? `${cls.templateId} — ${cls.template ? cls.template.description : ''}` : ''),
  ].filter(s => s != null).join('\n').trim();
  return { system, chips, template: cls.templateId, lessons };
}

/** Normalise a chat-completions / ollama reply into { toolArgs, text }. */
export function parseChatResponse(kind, j) {
  const msg = kind === 'ollama' ? (j.message || {}) : (((j.choices || [])[0] || {}).message || {});
  const call = (msg.tool_calls || [])[0];
  if (call && call.function && call.function.name === 'propose_edits') {
    let args = call.function.arguments;
    if (typeof args === 'string') { try { args = JSON.parse(args); } catch { args = {}; } }
    return { toolArgs: args || {}, text: msg.content || '' };
  }
  // Some routers return the tool call as a JSON blob in content.
  const m = typeof msg.content === 'string' && msg.content.match(/\{[\s\S]*"op"[\s\S]*\}/);
  if (m) { try { const args = JSON.parse(m[0]); if (args.op) return { toolArgs: args, text: '' }; } catch { /* plain text */ } }
  return { toolArgs: null, text: String(msg.content || '').trim() };
}

export async function modelChat(p, grounding, message, fetchImpl = globalThis.fetch) {
  const messages = [{ role: 'system', content: grounding.system }, { role: 'user', content: message }];
  const isOllama = p.kind === 'ollama';
  const url = trimUrl(p.baseUrl) + (isOllama ? '/api/chat' : '/chat/completions');
  const body = isOllama
    ? { model: p.model, stream: false, messages, tools: [TOOL], options: { temperature: 0 } }
    : { model: p.model, stream: false, messages, tools: [TOOL], tool_choice: 'auto', temperature: 0 };
  const r = await fetchImpl(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders(p) },
    body: JSON.stringify(body), signal: AbortSignal.timeout(60000),
  });
  if (!r.ok) throw new Error(p.name + ' HTTP ' + r.status);
  return parseChatResponse(p.kind, await r.json());
}

// Coerce LLM tool args exactly like normalize_propose_edits_args in the
// Python backend: the message wins whenever it is unambiguous.
export function normalizeArgs(project, args, message) {
  const det = detectIntent(message);
  let kind = args.op, value = Number(args.value) || 0;
  if (det.kind !== 'unknown') { kind = det.kind; value = det.value; }
  let filt = {
    wbsIds: args.wbs_ids || [], activityIds: args.activity_ids || [],
    resourceIds: args.resource_ids || [], nameContains: args.name_contains || null,
  };
  const wbsNames = new Set([...new Set(project.activities.map(a => a.wbs).filter(Boolean))].map(w => w.toLowerCase()));
  filt.wbsIds = filt.wbsIds.filter(w => wbsNames.has(String(w).toLowerCase()));
  const actIds = new Set(project.activities.map(a => a.id.toLowerCase()));
  filt.activityIds = filt.activityIds.filter(a => actIds.has(String(a).toLowerCase()));
  const resIds = new Set(project.resources.map(r => r.id.toLowerCase()));
  filt.resourceIds = filt.resourceIds.filter(r => resIds.has(String(r).toLowerCase()));
  if (!filt.wbsIds.length && !filt.activityIds.length && !filt.resourceIds.length && !filt.nameContains) {
    filt = chipsToFilter(collectChips(project, message));
  }
  filt = coerceFilter(filt, message, kind);
  return { kind, value, filter: filt };
}
