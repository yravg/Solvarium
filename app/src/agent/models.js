// Pluggable model layer for the scheduling agent.
//
// Any provider can sit behind the chat: Claude (Anthropic Messages API),
// native Ollama, or any OpenAI-compatible endpoint (DeepSeek, 9router,
// andalai, OpenRouter, LM Studio, vLLM …). Every provider gets the same
// contract as the Python backend: one tool, propose_edits, whose arguments
// are coerced through agent.js (normalizeArgs → resolveEditIntent) so the
// model can phrase a proposal but never edit directly.
//
// Grounding is shared too: the model is briefed with the project summary,
// the activity catalog with CPM dates and float, the knowledge-network
// neighbourhood of the mentioned entities, the lessons accepted earlier on
// the same scope, the template the request classified as and the loaded
// agent pack version.
//
// Two transports: on the dev/preview server (modelsetup.mjs) keys stay in
// app/model-setup.local.json and calls go through /api/llm; a static build
// has no /api, so keys live in this browser's localStorage and calls go
// straight to the provider. QA-07: per provider the planner may keep the key
// for this session only (sessionStorage, gone when the tab closes) instead of
// remembering it (localStorage, the default).
import { promptAdditions, normalizeMessage } from '../../autoresearch/train.mjs'; // autoresearch prompt pieces: empty at baseline
import { detectIntent, chipsToFilter, collectChips, coerceFilter, extractMentions, resolveMention, filterActivities, filterIsEmpty, parseLocationConstraint, resolveEditIntent, EDIT_OPS, CSTR_TYPES, parseCalendarDate } from './agent.js';
import { buildProjectSummary } from './projectSummary.js';
import { classifyQuery } from './templates.js';
import { chipNodeIds, localGraph } from './brain.js';
import { bestEffort } from '../util/safe.js';
import { isDemoSandbox } from '../projects/account.js';
import { isStandaloneServer } from '../util/serverCaps.js';
import { askSystemOne, noulQ } from './systemOne.js';

export const MODELS_LS_KEY = 'airl.agent.models.v1';
/** QA-07: the session-only keys, { [providerId]: key }, in sessionStorage (the rest of the config stays in localStorage). */
export const SESSION_KEYS_KEY = 'airl.agent.models.session.v1';
export const PREFERRED_OLLAMA_MODEL = 'scheduling-agent-3b';

/** Current Claude models (Sep 2026); the Test button refreshes the list live. */
export const CLAUDE_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-fable-5-1', 'claude-opus-5', 'claude-sonnet-5', 'claude-haiku-4-5'];

/** Claude (login): the model aliases of the Claude Code CLI, then the full ids. */
export const CLAUDE_LOGIN_MODELS = ['sonnet', 'opus', 'haiku', ...CLAUDE_MODELS];
export const CODEX_LOGIN_MODELS = ['gpt-5', 'o3', 'o4-mini', 'gpt-4.1'];
export const GEMINI_LOGIN_MODELS = ['gemini-2.5-pro', 'gemini-2.5-flash'];
export const OPENCODE_LOGIN_MODELS = ['anthropic/claude-sonnet-5.5', 'openai/gpt-5', 'google/gemini-2.5-pro', 'deepseek/deepseek-chat'];
/** A Claude model id as a name for a picker ('claude-sonnet-5-5' -> 'Claude Sonnet 5.5', CLI alias 'opus' -> 'Claude Opus (latest)'); any other id unchanged. */
export function modelLabel(id) {
  const s = String(id || ''), cap = (w) => w[0].toUpperCase() + w.slice(1), m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/.exec(s);
  return m ? 'Claude ' + cap(m[1]) + ' ' + m[2] + (m[3] ? '.' + m[3] : '') : /^(sonnet|opus|haiku)$/.test(s) ? 'Claude ' + cap(s) + ' (latest)' : s;
}
const LOGIN_LOCAL_ONLY = 'Claude (login) uses the Claude Code sign-in of this computer. Open Solvarium Desktop or start.bat on this computer (http://localhost:33033); it is not available on a hosted or single-file copy.';
const CODEX_LOCAL_ONLY = 'ChatGPT (Codex login) uses the Codex CLI sign-in of this computer. Open Solvarium Desktop or start.bat on this computer (http://localhost:33033); it is not available on a hosted or single-file copy.';
const GEMINI_LOCAL_ONLY = 'Gemini CLI (login) uses the Gemini CLI sign-in of this computer. Open Solvarium Desktop or start.bat on this computer (http://localhost:33033); it is not available on a hosted or single-file copy.';
const OPENCODE_LOCAL_ONLY = 'OpenCode (login) uses the OpenCode CLI sign-in of this computer. Open Solvarium Desktop or start.bat on this computer (http://localhost:33033); it is not available on a hosted or single-file copy.';
export const isCliLoginKind = (kind) => kind === 'claude-cli' || kind === 'codex-cli' || kind === 'gemini-cli' || kind === 'opencode-cli';
export const LOGIN_PRESET = { claude: 'claude-login', codex: 'codex-login', gemini: 'gemini-login', opencode: 'opencode-login' };

/** Built-in provider presets. `kind` decides the wire protocol. */
export const PROVIDER_PRESETS = [
  { id: 'ollama', name: 'Ollama (local)', kind: 'ollama', baseUrl: 'http://localhost:11434', model: PREFERRED_OLLAMA_MODEL, needsKey: false, local: true,
    note: 'Runs on this machine. The fine-tuned scheduling-agent-3b tag is preferred. In a static build start Ollama with OLLAMA_ORIGINS set to this page\'s origin.' },
  { id: 'claude-login', name: 'Claude (login)', kind: 'claude-cli', baseUrl: '', model: 'sonnet', needsKey: false, local: true,
    note: 'No API key: answers through Claude Code on this computer, signed in with your Claude account (Pro or Max). Connect opens the Claude login in the browser when you are not signed in yet.' },
  { id: 'codex-login', name: 'ChatGPT (Codex login)', kind: 'codex-cli', baseUrl: '', model: 'gpt-5', needsKey: false, local: true,
    note: 'No API key: answers through the Codex CLI on this computer, signed in with your ChatGPT account. Connect opens the Codex login when you are not signed in yet.' },
  { id: 'gemini-login', name: 'Gemini CLI (login)', kind: 'gemini-cli', baseUrl: '', model: 'gemini-2.5-pro', needsKey: false, local: true,
    note: 'No API key: answers through Gemini CLI on this computer, signed in with your Google account ("gemini" in a terminal, then Connect or Rescan).' },
  { id: 'opencode-login', name: 'OpenCode (login)', kind: 'opencode-cli', baseUrl: '', model: 'anthropic/claude-sonnet-5.5', needsKey: false, local: true,
    note: 'No API key: answers through OpenCode on this computer using your existing credentials ("opencode auth login" in a terminal, then Connect or Rescan).' },
  { id: 'claude', name: 'Claude (Anthropic API)', kind: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', model: 'claude-sonnet-5-5', needsKey: true,
    note: 'Paste an API key from console.anthropic.com → API keys. Sonnet 5.5 is the default (quality and speed); Opus 5.5 is the most accurate; Haiku 4.5 is the fastest. Or sign in with Claude Code on this computer.' },
  { id: 'openrouter', name: 'OpenRouter', kind: 'openai', baseUrl: 'https://openrouter.ai/api/v1', model: 'anthropic/claude-sonnet-5.5', needsKey: true,
    note: 'Any OpenRouter model id. Paste an OpenRouter key.' },
  { id: 'deepseek', name: 'DeepSeek', kind: 'openai', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', needsKey: true,
    note: 'Paste a DeepSeek API key.' },
  { id: '9router', name: '9router (local router)', kind: 'openai', baseUrl: 'http://localhost:20128/v1', model: '', needsKey: false, local: true,
    note: 'OpenAI-compatible local router; pick any routed model id. Add the router key if one is configured.' },
  { id: 'andalai', name: 'andalai.com', kind: 'openai', baseUrl: 'https://api.andalai.com/v1', model: '', needsKey: true,
    note: 'OpenAI-compatible hosted gateway. Paste your andalai API key; set the base URL from your dashboard if it differs.' },
  { id: 'lmstudio', name: 'LM Studio (local)', kind: 'openai', baseUrl: 'http://localhost:1234/v1', model: '', needsKey: false, local: true,
    note: 'LM Studio local server (Developer tab → Start server).' },
  { id: 'openai', name: 'OpenAI', kind: 'openai', baseUrl: 'https://api.openai.com/v1', model: '', needsKey: true,
    note: 'Paste an API key from platform.openai.com → API keys. Test connection lists the models your key can use.' },
  { id: 'gemini', name: 'Google Gemini', kind: 'openai', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: '', needsKey: true,
    note: 'Paste a Gemini API key from aistudio.google.com → Get API key. Uses Google\'s OpenAI-compatible endpoint.' },
  { id: 'custom', name: 'Custom OpenAI-compatible', kind: 'openai', baseUrl: '', model: '', needsKey: false,
    note: 'Any /v1/chat/completions endpoint with tool calling, on this computer, your network or online. Set a base URL ending in /v1; a server on your network needs its host under Local hosts first.' },
  { id: 'typesafe', name: 'TypeSafe Jev (System One)', kind: 'systemone', decision: true, baseUrl: 'https://api.typesafe.ai/v1', model: 'jev-latest', needsKey: true,
    note: 'A decision model, not a chat model: it classifies an edit request (operation, WBS phase, direction) in one fast call and only when the rules found no edit. Paste a key from typesafe.ai. The number always comes from your wording, the answer is confidence-gated, and you still Accept.' },
];

/** AI Capabilities > Agents: coding agents the local server looks for on PATH. `providerId` = Solvarium can run it (through that provider); the others are only listed. */
export const LOCAL_AGENTS = [
  { id: 'claude-code', name: 'Claude Code', bin: 'claude', providerId: 'claude-login' },
  { id: 'codex', name: 'Codex', bin: 'codex', providerId: 'codex-login' },
  { id: 'gemini-cli', name: 'Gemini CLI', bin: 'gemini', providerId: 'gemini-login' },
  { id: 'opencode', name: 'OpenCode', bin: 'opencode', providerId: 'opencode-login' },
  { id: 'cursor-agent', name: 'Cursor Agent', bin: 'cursor-agent' },
  { id: 'antigravity', name: 'Antigravity', bin: 'agy' },
  { id: 'copilot', name: 'GitHub Copilot CLI', bin: 'copilot' },
  { id: 'aider', name: 'Aider', bin: 'aider' },
  { id: 'goose', name: 'Goose', bin: 'goose' },
];

/** A decision model (System One) answers typed questions; it cannot chat, so it is never a chat default. */
export const isDecisionProvider = (p) => !!p && p.kind === 'systemone';

export function presetById(id) { return PROVIDER_PRESETS.find(p => p.id === id) || PROVIDER_PRESETS[0]; }
const isPreset = (id) => PROVIDER_PRESETS.some(p => p.id === id);

/**
 * Config: { on, providerId, providers: { [id]: { baseUrl, apiKey, model, connected, models, keyStore } } }.
 * `on` false = rules only. `connected` is set by a successful Test. `keyStore` 'session' keeps the key in
 * sessionStorage (`session`); missing or 'remember' keeps it in localStorage as before.
 */
export function readModelConfig(storage, session = null) {
  let raw = null;
  try { raw = JSON.parse(storage.getItem(MODELS_LS_KEY) || 'null'); } catch { raw = null; }
  const cfg = { on: false, providerId: 'ollama', providers: {}, ...(raw || {}) };
  if (!isPreset(cfg.providerId)) cfg.providerId = 'ollama';
  const held = readSessionKeys(session);
  if (Object.keys(held).length) { // reading finds a key in either store
    cfg.providers = { ...cfg.providers };
    for (const [id, k] of Object.entries(held)) if (k && !(cfg.providers[id] || {}).apiKey) cfg.providers[id] = { ...(cfg.providers[id] || {}), apiKey: k };
  }
  return cfg;
}

function readSessionKeys(session) {
  if (!session) return {};
  try { const j = JSON.parse(session.getItem(SESSION_KEYS_KEY) || 'null'); return j && typeof j === 'object' ? j : {}; } catch (e) { bestEffort('session keys unreadable: none held')(e); return {}; }
}

const isSessionKey = (v) => !!v && v.keyStore === 'session';

/** localStorage never gets a session-only key; with `session` given, sessionStorage gets exactly those keys. */
export function writeModelConfig(storage, cfg, session = null) {
  const providers = Object.fromEntries(Object.entries(cfg.providers || {}).map(([id, v]) => [id, isSessionKey(v) && v.apiKey ? { ...v, apiKey: '' } : v]));
  try { storage.setItem(MODELS_LS_KEY, JSON.stringify({ on: !!cfg.on, providerId: cfg.providerId, providers })); } catch (e) { bestEffort('localStorage blocked: config stays in memory')(e); }
  if (!session) return;
  const held = Object.fromEntries(Object.entries(cfg.providers || {}).filter(([, v]) => isSessionKey(v) && v.apiKey).map(([id, v]) => [id, v.apiKey]));
  try {
    if (Object.keys(held).length) session.setItem(SESSION_KEYS_KEY, JSON.stringify(held));
    else if (session.removeItem) session.removeItem(SESSION_KEYS_KEY);
  } catch (e) { bestEffort('sessionStorage blocked: the session key stays in memory for this page')(e); }
}

/** A sessionStorage stand-in for this page only (no browser, or sessionStorage blocked). */
function pageSession() { const o = {}; return { getItem: (k) => (k in o ? o[k] : null), setItem: (k, v) => { o[k] = String(v); }, removeItem: (k) => { delete o[k]; } }; }

/** Effective provider = preset merged with the user's overrides. */
export function providerFor(cfg, id) {
  const preset = presetById(id);
  const ov = (cfg.providers || {})[preset.id] || {};
  const models = ov.models || (preset.kind === 'anthropic' ? CLAUDE_MODELS : preset.kind === 'claude-cli' ? CLAUDE_LOGIN_MODELS : preset.kind === 'codex-cli' ? CODEX_LOGIN_MODELS : preset.kind === 'gemini-cli' ? GEMINI_LOGIN_MODELS : preset.kind === 'opencode-cli' ? OPENCODE_LOGIN_MODELS : []);
  return {
    ...preset, baseUrl: ov.baseUrl || preset.baseUrl, apiKey: ov.apiKey || '', model: ov.model || preset.model,
    connected: !!ov.connected, models, email: ov.email || '',
    keySet: !!(ov.apiKey || ov.keySet), keyHint: ov.keyHint || keyHint(ov.apiKey), keyStore: ov.keyStore === 'session' ? 'session' : 'remember',
  };
}
export function activeProvider(cfg) { return providerFor(cfg, cfg.providerId); }

/** Usable = tested OK, and holding a key when the provider needs one. */
export const providerReady = (p) => !!p.connected && (!p.needsKey || p.keySet);

export const keyHint = (k) => (k && k.length > 8 ? k.slice(0, 4) + '…' + k.slice(-4) : k ? '••••' : '');

const trimUrl = (u) => String(u || '').replace(/\/+$/, '');

function headersFor(p) {
  if (p.kind === 'anthropic') {
    return { 'x-api-key': p.apiKey || '', 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' };
  }
  const h = p.apiKey ? { Authorization: 'Bearer ' + p.apiKey } : {};
  if (p.id === 'openrouter') { h['HTTP-Referer'] = 'http://localhost'; h['X-Title'] = 'Solvarium'; }
  return h;
}

/** Probe the provider's model list; errors read as instructions. */
export async function providerHealth(p, fetchImpl = globalThis.fetch) {
  if (p.kind === 'claude-cli') return { ok: false, detail: LOGIN_LOCAL_ONLY }; // the local server answers for it (modelsetup.mjs + claudeCli.mjs)
  if (p.kind === 'codex-cli') return { ok: false, detail: CODEX_LOCAL_ONLY };
  if (p.kind === 'gemini-cli') return { ok: false, detail: GEMINI_LOCAL_ONLY };
  if (p.kind === 'opencode-cli') return { ok: false, detail: OPENCODE_LOCAL_ONLY };
  if (!p.baseUrl) return { ok: false, detail: 'Set a base URL ending in /v1.' };
  if (p.needsKey && !p.apiKey) return { ok: false, detail: 'Paste an API key, then Test.' };
  if (p.kind === 'systemone') { // one cheap noul question proves the key and the route
    try { await askSystemOne(p, { ping: 'health check' }, { ping: noulQ('Is `ping` the text "health check"?') }, fetchImpl); return { ok: true, models: [p.model || 'jev-latest'] }; } catch (e) { return { ok: false, detail: e.message }; }
  }
  try {
    const url = trimUrl(p.baseUrl) + (p.kind === 'ollama' ? '/api/tags' : '/models');
    const r = await fetchImpl(url, { headers: headersFor(p), signal: AbortSignal.timeout(6000) });
    if (r.status === 401 || r.status === 403) return { ok: false, detail: 'Key rejected (HTTP ' + r.status + '). Create a new key and paste it.' };
    if (!r.ok) return { ok: false, detail: 'HTTP ' + r.status + ' from ' + url + '. Check the base URL.' };
    const j = await r.json();
    const models = p.kind === 'ollama' ? (j.models || []).map(m => m.name) : (j.data || []).map(m => m.id);
    return { ok: true, models };
  } catch (e) {
    return { ok: false, detail: 'Could not reach ' + trimUrl(p.baseUrl) + (p.local ? ' — is the local server running?' : '') + ' (' + e.message + ')' };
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
const TOOL_PARAMS = {
  type: 'object',
  properties: {
    op: { type: 'string', enum: [...EDIT_OPS, 'set_constraint'], description: 'set_constraint: a date constraint of constraint_type on the scope, on grid day `value` or on calendar date `date` (yyyy-mm-dd). multiply_duration: value is a factor (1.2 = 20% longer, 0.8 = 20% shorter). add_duration_days: signed working days. set_duration: new duration in days. delay_start: days to push the start (lag on incoming links). add_lag_after / add_lag_before: days of lag on outgoing / incoming links. set_resource: crew units per day for crew_resource_id (0 releases the crew).' },
    value: { type: 'number' },
    wbs_ids: { type: 'array', items: { type: 'string' }, description: 'Exact WBS phase names from ENTITIES.' },
    activity_ids: { type: 'array', items: { type: 'string' }, description: 'Exact activity ids from ACTIVITIES, e.g. A7.' },
    resource_ids: { type: 'array', items: { type: 'string' }, description: 'Scope: activities that use these resource ids.' },
    name_contains: { type: 'string', description: 'Scope: activity names containing this text.' },
    crew_resource_id: { type: 'string', description: 'set_resource only: the resource id whose units change.' },
    constraint_type: { type: 'string', enum: CSTR_TYPES, description: 'set_constraint only: SNET start no earlier than, SNLT, FNET, FNLT, MSO must start on, MFO must finish on, ALAP.' },
    date: { type: 'string', description: 'set_constraint only: the calendar date (yyyy-mm-dd) when the planner named a date; leave value 0 then.' },
  },
  required: ['op', 'value'],
};
const TOOL_DESC = 'Propose one deterministic schedule edit for the planner to Accept or Reject. Scope with exact ids from the brief; pick one operation.';

export const TOOL = { type: 'function', function: { name: 'propose_edits', description: TOOL_DESC, parameters: TOOL_PARAMS } };
const ANTHROPIC_TOOL = { name: 'propose_edits', description: TOOL_DESC, input_schema: TOOL_PARAMS };
// FEAT-14: the second tool, propose_what_if, carries one generative intent (agent/intents.js shapes). Its arguments go through the same
// generativeFromModel -> applyIntent validation as a JSON answer in the text (state/agentChat.js), and land as a scenario, never as a direct edit.
const WHATIF_PARAMS = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: ['add_resource', 'scale_resource', 'resequence', 'swap_order', 'parallelise', 'change_method', 'weather_downtime'], description: 'add_resource: another vessel / crew (name, cap, like, assignTo). scale_resource: capacity of res to cap. resequence: ids in run order (mode chain). swap_order: b runs before a. parallelise: ids may overlap. change_method: mode on ids. weather_downtime: pct % lost on res or cal.' },
    name: { type: 'string' }, cap: { type: 'number' }, like: { type: 'string', description: 'resource id copied by add_resource' },
    assignTo: { type: 'array', items: { type: 'string' } }, res: { type: 'string', description: 'resource id' },
    ids: { type: 'array', items: { type: 'string' }, description: 'exact activity ids or WBS names from the brief' },
    mode: { type: 'string' }, a: { type: 'string' }, b: { type: 'string' }, pct: { type: 'number' }, cal: { type: 'string' },
  },
  required: ['kind'],
};
const WHATIF_DESC = 'Propose one what-if scenario (another vessel or crew, a capacity, a sequence, parallel work, a method, weather downtime). The planner reviews it as a scenario; the open schedule is not changed.';
export const WHATIF_TOOL = { type: 'function', function: { name: 'propose_what_if', description: WHATIF_DESC, parameters: WHATIF_PARAMS } };
const ANTHROPIC_WHATIF = { name: 'propose_what_if', description: WHATIF_DESC, input_schema: WHATIF_PARAMS };
const whatIfText = (args) => { let a = args; if (typeof a === 'string') { try { a = JSON.parse(a); } catch { a = null; } } return a && typeof a === 'object' ? JSON.stringify(a) : ''; }; // generativeFromModel reads it

const GUIDE = [
  'Call propose_edits when the planner asks to change the schedule; answer in plain text for questions.',
  'Units: durations and lags are integer working days; 1 week = 7 days.',
  'Examples:',
  '"Add 20% to #Envelope" → {"op":"multiply_duration","value":1.2,"wbs_ids":["Envelope"]}',
  '"Make piling a week longer" → {"op":"add_duration_days","value":7,"name_contains":"Piling"}',
  '"Push A18 back 5 days" → {"op":"delay_start","value":5,"activity_ids":["A18"]}',
  '"A14 needs 3 steel crew" → {"op":"set_resource","value":3,"activity_ids":["A14"],"crew_resource_id":"STL"}',
  'Answer questions from the ACTIVITIES facts only; say so when a fact is not in the brief.',
].join('\n');

/** Activity catalog with CPM facts: every activity on small projects, else the mentioned ones plus the critical path. */
function activityLines(project, chips, cpm, cap = 150) {
  const acts = project.activities || [];
  let list = acts;
  if (acts.length > cap) {
    const want = new Set(filterIsEmpty(chipsToFilter(chips)) ? [] : filterActivities(project, chipsToFilter(chips)).map(a => a.id));
    if (cpm && cpm.TF) for (const a of acts) if (cpm.TF[a.id] === 0 && want.size < cap) want.add(a.id);
    list = acts.filter(a => want.has(a.id)).slice(0, cap);
  }
  const fact = (a) => {
    const bits = [`${a.id} ${a.name}`, `${a.dur}d`, a.wbs || '-'];
    const crew = Object.entries(a.req || {}).filter(([, n]) => n > 0).map(([r, n]) => `${n} ${r}`).join('+');
    if (crew) bits.push(crew);
    if (cpm && cpm.facts) { const sp = cpm.facts(a.id); if (sp) bits.push(sp); } // a Spider project: the Spider minute CPM, floats with their unit (agent/spiderAnswers.js)
    else if (cpm && cpm.ES && cpm.ES[a.id] != null) bits.push(`ES ${cpm.ES[a.id]} EF ${cpm.EF[a.id]} TF ${cpm.TF[a.id]}${cpm.TF[a.id] === 0 ? ' critical' : ''}`);
    return bits.join(' · ');
  };
  const head = cpm && cpm.head ? cpm.head : cpm && cpm.makespan != null ? `CPM finish day ${cpm.makespan} (day numbers on the project calendar, day 0 = start).\n` : '';
  return head + list.map(fact).join('\n') + (list.length < acts.length ? `\n(${acts.length - list.length} more not listed)` : '');
}

/**
 * Brief for the model: operation guide + project summary + activity facts +
 * knowledge network + lessons + template hint + agent pack. `brain` is the
 * App's buildBrain output (may be null), `cpm` a solved schedule (optional).
 */
// PLG-052: the agent tools of the started extensions (boot.js app._xTools), one line each; the chat runs one when the wording names it
const xToolLines = (x) => (x && x.size ? [...x.values()].flatMap(r => (r.manifest.agentTools || []).map(t => `${t.id} (${t.tier}, ${r.manifest.name}): ${t.description || t.command}`)).join('\n') : '');
export function buildGrounding({ project, message, projectCode = '', brain = null, lessons = [], memory = [], trainVersion = '', cpm = null, xTools = null, catalogue = '' }) {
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
  const add = promptAdditions();
  const system = [
    'You are Skedy, the chat agent of Solvarium (scheduling and planning software), a construction scheduling agent. You NEVER edit the schedule yourself;',
    'you either answer briefly from the given facts or call propose_edits once.',
    'Mentions like #A7 or #"Bulk excavation" name activities, WBS phases, resources or codes.',
    trainVersion ? `Agent pack: ${trainVersion} (rule parser + lessons).` : '',
    add.systemExtra || null,
    '',
    block('HOW TO ANSWER', add.guideExtra ? GUIDE + '\n' + add.guideExtra : GUIDE)
    + block('GENERATIVE WHAT-IFS', GENERATIVE_GUIDE)
    + block('PROJECT', summary)
    + block('ACTIVITIES', activityLines(project, chips, cpm))
    + block('MENTIONED', chips.map(c => `${c.kind}:${c.id}${c.label && c.label !== c.id ? ' (' + c.label + ')' : ''}`).join(', '))
    + block('KNOWLEDGE NETWORK', netLines.join('\n'))
    + block('EARLIER ON THIS SCOPE', lessons.slice(-add.maxLessons).map(l => `${new Date(l.when).toISOString().slice(0, 10)} · ${l.project} · ${l.request} → ${l.impact}`).join('\n'))
    + block('EARLIER ON SIMILAR PROJECTS', memory.slice(0, 3).join('\n'))
    + block('APP FEATURES (name only these, by id; opening one is safe, never claim to change data)', catalogue) // HUB-022: catalogue records that match
    + block('EXTENSION TOOLS', xToolLines(xTools)) // PLG-052: empty (no block) without an installed extension that offers tools
    + block('TEMPLATE HINT', cls.templateId !== 'understanding-request' ? `${cls.templateId} — ${cls.template ? cls.template.description : ''}` : ''),
  ].filter(s => s != null).join('\n').trim();
  return { system, chips, template: cls.templateId, lessons };
}

/** Normalise a chat-completions / ollama / anthropic reply into { toolArgs, text }. */
export function parseChatResponse(kind, j) {
  if (kind === 'anthropic') {
    if (j.stop_reason === 'refusal') throw new Error('the model declined this request');
    const blocks = j.content || [];
    const use = blocks.find(b => b.type === 'tool_use' && b.name === 'propose_edits');
    const wi = blocks.find(b => b.type === 'tool_use' && b.name === 'propose_what_if');
    if (!use && wi) return { toolArgs: null, text: whatIfText(wi.input) };
    const text = blocks.filter(b => b.type === 'text').map(b => b.text).join('').trim();
    return use ? { toolArgs: use.input || {}, text } : { toolArgs: null, text };
  }
  const msg = kind === 'ollama' ? (j.message || {}) : (((j.choices || [])[0] || {}).message || {});
  const call = (msg.tool_calls || [])[0];
  if (call && call.function && call.function.name === 'propose_what_if') return { toolArgs: null, text: whatIfText(call.function.arguments) };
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

// Anthropic wants user/assistant alternation starting with user.
function alternate(messages) {
  const out = [];
  for (const m of messages) {
    if (!m.content) continue;
    const last = out[out.length - 1];
    if (last && last.role === m.role) { last.content += '\n\n' + m.content; if (m.images) last.images = [...(last.images || []), ...m.images]; }
    else out.push({ role: m.role, content: m.content, ...(m.images ? { images: m.images } : {}) });
  }
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

/** AUTO-DASH AD-84: can the provider read an image? (recreate refuses, with the fix, when it cannot). By kind, then by model name. */
export const hasVision = (p) => !!p && (p.kind === 'anthropic' || (p.kind !== 'claude-cli' && p.kind !== 'systemone' && /vision|[-:]vl|llava|gpt-4o|gpt-4\.1|gpt-5|o[34]|gemini|claude|pixtral|llama-?4|qwen[\d.]*-?vl|minicpm-v|moondream|gemma-?3/i.test(p.model || '')));
// a message may carry images: [{ type: 'image/png', data: base64 }] (recreate); each provider gets its own content shape
const withImages = (kind, m) => {
  if (!m.images || !m.images.length) return m;
  if (kind === 'anthropic') return { role: m.role, content: [...m.images.map(i => ({ type: 'image', source: { type: 'base64', media_type: i.type, data: i.data } })), { type: 'text', text: m.content }] };
  if (kind === 'ollama') return { role: m.role, content: m.content, images: m.images.map(i => i.data) };
  return { role: m.role, content: [{ type: 'text', text: m.content }, ...m.images.map(i => ({ type: 'image_url', image_url: { url: 'data:' + i.type + ';base64,' + i.data } }))] };
};

/** Wire request for one turn: messages are [{ role: 'user'|'assistant', content, images? }]. `stream` asks the provider for the reply piece by piece. */
export function chatRequest(p, system, messages, stream = false) {
  const base = trimUrl(p.baseUrl);
  const headers = { 'Content-Type': 'application/json', ...headersFor(p) };
  if (p.kind === 'anthropic') {
    // No temperature: current Claude models think adaptively and only accept the default.
    return { url: base + '/messages', headers, body: { model: p.model, max_tokens: 4096, system, messages: alternate(messages).map(m => withImages('anthropic', m)), tools: [ANTHROPIC_TOOL, ANTHROPIC_WHATIF], tool_choice: { type: 'auto' }, ...(stream ? { stream } : {}) } };
  }
  const msgs = [{ role: 'system', content: system }, ...messages.map(m => withImages(p.kind, m))];
  if (p.kind === 'ollama') return { url: base + '/api/chat', headers, body: { model: p.model, stream, messages: msgs, tools: [TOOL, WHATIF_TOOL], options: { temperature: 0 } } };
  return { url: base + '/chat/completions', headers, body: { model: p.model, stream, messages: msgs, tools: [TOOL, WHATIF_TOOL], tool_choice: 'auto', temperature: 0 } };
}

/** Calls fn with every line of a streamed body, as it arrives. */
async function eachLine(r, fn) {
  const rd = r.body.getReader(), dec = new TextDecoder();
  for (let buf = '', end = false; !end;) {
    const { done, value } = await rd.read();
    end = done; buf += done ? '\n' : dec.decode(value, { stream: true });
    const lines = buf.split('\n'); buf = lines.pop();
    for (const ln of lines) if (ln.trim()) fn(ln.trim());
  }
}
const sseJson = (ln) => { if (!/^(data:|\{)/.test(ln)) return null; try { return JSON.parse(ln.replace(/^data:\s*/, '')); } catch { return null; } }; // event names, comments and [DONE] are not JSON

/**
 * NFR-007: a streamed reply (server-sent events from OpenAI-compatible and Anthropic endpoints, JSON lines from Ollama) read into the
 * JSON a whole reply has, so parseChatResponse decides it the same way. onDelta gets each piece of text; tool arguments are only assembled.
 */
async function readStream(kind, r, onDelta) {
  let text = '', stop = null;
  const calls = [], blocks = [], say = (t) => { if (t) { text += t; onDelta(t); } };
  await eachLine(r, (ln) => {
    const j = sseJson(ln); if (!j) return;
    if (j.error) throw new Error(String(j.error.message || j.error).slice(0, 200));
    if (kind === 'ollama') { const m = j.message || {}; say(m.content); calls.push(...(m.tool_calls || [])); return; }
    if (kind === 'anthropic') {
      const b = blocks[j.index], d = j.delta || {};
      if (j.type === 'content_block_start') blocks[j.index] = { ...j.content_block, json: '' };
      else if (b && d.type === 'text_delta') { b.text += d.text; say(d.text); }
      else if (b && d.type === 'input_json_delta') b.json += d.partial_json;
      else if (j.type === 'message_delta') stop = d.stop_reason;
      return;
    }
    const d = ((j.choices || [])[0] || {}).delta || {};
    say(d.content);
    for (const c of d.tool_calls || []) {
      const k = calls[c.index | 0] || (calls[c.index | 0] = { function: { name: '', arguments: '' } }), f = c.function || {};
      if (f.name) k.function.name = f.name;
      k.function.arguments += f.arguments || '';
    }
  });
  if (kind === 'anthropic') return { stop_reason: stop, content: blocks.filter(Boolean).map(b => { if (b.json) try { return { ...b, input: JSON.parse(b.json) }; } catch { /* cut off: the block keeps its empty input */ } return b; }) };
  const message = { content: text, tool_calls: calls.filter(Boolean) };
  return kind === 'ollama' ? { message } : { choices: [{ message }] };
}

// the call's timeout, joined with the caller's Stop signal when there is one (AbortSignal.any: Chrome 116, Node 20)
const withStop = (signal, ms) => (signal && AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : signal || AbortSignal.timeout(ms));
/** One model call. With onDelta the reply is streamed: onDelta(text) for each piece, the same { toolArgs, text } at the end. `signal` (Stop, agent/turn.js) aborts it. */
export async function callModel(p, system, messages, fetchImpl = globalThis.fetch, onDelta = null, signal = null) {
  if (p.kind === 'claude-cli') throw new Error(LOGIN_LOCAL_ONLY);
  if (p.kind === 'codex-cli') throw new Error(CODEX_LOCAL_ONLY);
  if (isDecisionProvider(p)) throw new Error(p.name + ' is a decision model: it cannot chat.');
  const req = chatRequest(p, system, messages, !!onDelta);
  const r = await fetchImpl(req.url, { method: 'POST', headers: req.headers, body: JSON.stringify(req.body), signal: withStop(signal, 90000) });
  if (!r.ok) {
    let detail = '';
    try { const j = await r.json(); detail = (j.error && (j.error.message || j.error)) || j.message || ''; } catch { /* no body */ }
    throw Object.assign(new Error(p.name + ' HTTP ' + r.status + (detail ? ': ' + String(detail).slice(0, 200) : '')), { status: r.status }); // status: modelsetup.mjs providerFault
  }
  const whole = !onDelta || !r.body || /application\/json/.test((r.headers && r.headers.get('content-type')) || ''); // an endpoint that ignores `stream` answers whole
  return parseChatResponse(p.kind, whole ? await r.json() : await readStream(p.kind, r, onDelta));
}

/** One agent turn; `history` = earlier [{ role, content }] turns of this chat. */
export function modelChat(p, grounding, message, fetchImpl = globalThis.fetch, history = []) {
  return callModel(p, grounding.system, [...history, { role: 'user', content: message }], fetchImpl);
}

/** Chat turns → provider history: the last `n` user/agent texts. */
export function chatHistory(msgs, n = 6) {
  return (msgs || []).filter(m => m.text && (m.role === 'user' || m.role === 'agent'))
    .slice(-n).map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', content: String(m.text).slice(0, 1500) }));
}

// multiply_duration arrives as a factor or, from weaker models, a percent
// (20 → ×1.2, -20 → ×0.8). Day counts are whole working days.
function coerceValue(kind, v) {
  if (!Number.isFinite(v)) return NaN;
  if (kind === 'multiply_duration') return v <= 0 || v > 10 ? 1 + v / 100 : v;
  return Math.round(v);
}

/**
 * Coerce LLM tool args like normalize_propose_edits_args in the Python
 * backend: the message wins whenever it is unambiguous — its operation over
 * the model's, its explicit #mentions over the model's scope.
 */
export function normalizeArgs(project, args, rawMessage, startDate = null) {
  const message = normalizeMessage(rawMessage, project);
  const det = detectIntent(message);
  let kind = EDIT_OPS.includes(args.op) ? args.op : 'unknown';
  let value = coerceValue(kind, Number(args.value));
  if (det.kind !== 'unknown') { kind = det.kind; value = det.value; }
  const lc = (xs) => new Set(xs.map(x => String(x).toLowerCase()));
  const wbsNames = lc([...new Set(project.activities.map(a => a.wbs).filter(Boolean))]);
  const actIds = lc(project.activities.map(a => a.id));
  const resIds = lc(project.resources.map(r => r.id));
  const arr = (x) => (Array.isArray(x) ? x : x ? [x] : []);
  let filt = {
    wbsIds: arr(args.wbs_ids).filter(w => wbsNames.has(String(w).toLowerCase())),
    activityIds: arr(args.activity_ids).filter(a => actIds.has(String(a).toLowerCase())),
    resourceIds: arr(args.resource_ids).filter(r => resIds.has(String(r).toLowerCase())),
    nameContains: args.name_contains && project.activities.some(a => a.name.toLowerCase().includes(String(args.name_contains).toLowerCase())) ? String(args.name_contains) : null,
    nameContainsAll: [], codeContains: [],
  };
  const explicit = extractMentions(message).map(t => resolveMention(project, t)).filter(Boolean);
  if (explicit.length) {
    const loc = parseLocationConstraint(message);
    filt = chipsToFilter(loc ? [...explicit, { id: loc.token, label: loc.label, kind: 'name', location: true }] : explicit);
  } else if (filterIsEmpty(filt)) {
    filt = chipsToFilter(collectChips(project, message));
  }
  filt = coerceFilter(filt, message, kind);
  const crew = project.resources.find(r => r.id.toLowerCase() === String(args.crew_resource_id || '').toLowerCase());
  // FEAT-14: a model set_constraint -> { cstr, date }; a date counts from opts.startDate (day 0), as the rules do
  if (args.op === 'set_constraint' && kind === 'unknown' && CSTR_TYPES.includes(args.constraint_type)) {
    const d = args.date ? parseCalendarDate(String(args.date)) : null, s = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDate || '');
    const day = d ? Math.round((d.utc - (s ? Date.UTC(+s[1], +s[2] - 1, +s[3]) : Date.UTC(2024, 6, 15))) / 86400000) : Number(args.value);
    if (Number.isFinite(day)) return { kind: 'set_constraint', value: day, cstr: { type: args.constraint_type, day: args.constraint_type === 'ALAP' ? 0 : day }, date: d ? d.iso : null, filter: filt, resourceId: null };
  }
  return { kind, value, filter: filt, resourceId: crew ? crew.id : null };
}

/** Model reply → the same resolveEditIntent result the rules produce (or null). */
export function editFromModel(project, message, toolArgs) {
  const norm = normalizeArgs(project, toolArgs, message);
  const r = resolveEditIntent(project, message, norm.filter, norm);
  return r.kind === 'unknown' ? null : r;
}

// GEN-013 model path: the brief lists the generative what-if kinds (agent/intents.js) and the model may answer with one JSON object of that
// shape in its text. The rules decide first (resolveGenerativeIntent); the model's object only fills in when the wording gave none, and it is
// validated like every other answer: known ids / resources / modes, no cycle, CPM solves (workspace/logic/generative.js applyIntent refuses otherwise).
export const GENERATIVE_GUIDE = [
  'Generative what-ifs (another vessel or crew, a capacity, a sequence, parallel work, a method, weather downtime) are NOT propose_edits: call propose_what_if, or answer with ONE JSON object only, no prose, of one of these shapes',
  '(ids, resources and modes must be exact ids from the brief; the planner reviews it as a scenario):',
  '{"kind":"add_resource","name":"<name>","cap":<n>,"like":"<resource id>","assignTo":["<activity id or WBS>"]}',
  '{"kind":"scale_resource","res":"<resource id>","cap":<n>}',
  '{"kind":"resequence","ids":["<id>","<id>"],"mode":"chain"}   {"kind":"swap_order","a":"<id>","b":"<id runs first>"}   {"kind":"parallelise","ids":["<id>","<id>"]}',
  '{"kind":"change_method","ids":["<id>"],"mode":"<mode name>"}   {"kind":"weather_downtime","pct":<0-100>,"res":"<resource id>"}',
  'Strategy generation ("generate": a front of lever or order-only strategies, "save_top") is decided by the rules from the wording; never answer with those kinds.',
  'Monte Carlo risk what-ifs (\"mc_what_if\": weather risk, P50 / P80 / P90 finish) are decided by the rules too; never answer with that kind.',
  'When a name in the request is not in the brief, ask which one is meant instead of guessing.',
].join('\n');
const GEN_FIELDS = { add_resource: ['name', 'cap', 'like', 'assignTo'], scale_resource: ['res', 'cap'], resequence: ['ids', 'mode'], swap_order: ['a', 'b'], parallelise: ['ids'], change_method: ['ids', 'mode'], weather_downtime: ['pct', 'res', 'cal'] };
/** a model text that is one generative JSON object -> the intent (fields whitelisted, strings trimmed) or null; the caller runs applyIntent to validate */
export function generativeFromModel(text) {
  const m = String(text || '').match(/\{[\s\S]*\}/); if (!m) return null;
  let j; try { j = JSON.parse(m[0]); } catch { return null; }
  if (!j || typeof j !== 'object' || !GEN_FIELDS[j.kind]) return null;
  const out = { kind: j.kind };
  for (const k of GEN_FIELDS[j.kind]) if (j[k] != null) out[k] = Array.isArray(j[k]) ? j[k].map(x => String(x).trim()) : typeof j[k] === 'number' ? j[k] : String(j[k]).trim();
  return out;
}

// ---------------------------------------------------------------- transports
async function api(path, init, onDelta) {
  const r = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json', ...(init && init.headers) } });
  if (onDelta && r.ok && r.body && /event-stream/.test(r.headers.get('content-type') || '')) { // NFR-007: { delta } ..., then { done } or { error } (modelsetup.mjs streamChat)
    let out = null;
    await eachLine(r, (ln) => { const j = sseJson(ln) || {}; if (j.error) throw new Error(j.error); if (j.delta) onDelta(j.delta); if (j.done) out = j.done; });
    if (!out) throw new Error('the reply stopped before its end');
    return out;
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'HTTP ' + r.status), { status: r.status, resetsAt: j.resetsAt || null });
  return j;
}

/**
 * Model store. Server mode: the dev/preview server keeps keys and calls the
 * provider. Browser mode: localStorage (or sessionStorage for a session-only
 * key, QA-07) + direct calls. Same interface:
 * load() → cfg (keys only as keySet/keyHint on the server), save(patch),
 * test(id) → health, chat(id, model, system, messages, onDelta?) → { toolArgs, text }
 * (onDelta(text) = the reply piece by piece while it is written).
 */
export async function openModelStore(storage, session = null) {
  if (isDemoSandbox()) return browserStore(storage, globalThis.fetch, session);
  if (!(await isStandaloneServer())) {
    try {
      const cfg = await api(HOSTED_API.setup);
      if (cfg && cfg.providers) return serverStore(cfg, HOSTED_API);
    } catch { /* not hosted, or signed out */ }
  }
  try {
    const cfg = await api('/api/model-setup');
    const local = readModelConfig(storage, session); // session-only keys move to the server too
    const localKeys = Object.entries(local.providers || {}).filter(([, v]) => v && v.apiKey);
    if (localKeys.length && !Object.values(cfg.providers || {}).some(v => v.keySet)) {
      // first run on the server: move keys out of the browser
      for (const [id, v] of localKeys) await api('/api/model-setup', { method: 'PUT', body: JSON.stringify({ provider: { id, ...v } }) });
      writeModelConfig(storage, { ...local, providers: Object.fromEntries(Object.entries(local.providers).map(([id, v]) => [id, { ...v, apiKey: '' }])) }, session);
      return serverStore(await api('/api/model-setup', { method: 'PUT', body: JSON.stringify({ on: local.on, providerId: local.providerId }) }));
    }
    return serverStore(cfg);
  } catch {
    return browserStore(storage, globalThis.fetch, session);
  }
}

const DEV_API = { mode: 'server', setup: '/api/model-setup', test: '/api/model-setup/test', chat: '/api/llm/chat', decide: '/api/llm/decide',
  loginStart: '/api/model-setup/login/start', loginStatus: '/api/model-setup/login/status', loginCancel: '/api/model-setup/login/cancel', loginRemove: '/api/model-setup/login/remove' };
export const HOSTED_API = { mode: 'hosted', setup: '/api/ai/setup', test: '/api/ai/setup/test', chat: '/api/ai/chat', usage: '/api/ai/usage' };
function serverStore(initial, P = DEV_API) {
  return {
    mode: P.mode, initial,
    save: (patch) => api(P.setup, { method: 'PUT', body: JSON.stringify(patch) }),
    test: (id, patch) => api(P.test, { method: 'POST', body: JSON.stringify({ id, ...(patch || {}) }) }),
    chat: (id, model, system, messages, onDelta, signal) => api(P.chat, { method: 'POST', body: JSON.stringify({ id, model, system, messages, ...(onDelta ? { stream: true } : {}) }), ...(signal ? { signal } : {}) }, onDelta),
    ...(P.loginStart ? {
      loginStart: (provider) => api(P.loginStart, { method: 'POST', body: JSON.stringify({ provider }) }),
      loginStatus: (body) => api(P.loginStatus, { method: 'POST', body: JSON.stringify(body || {}) }),
      loginCancel: () => api(P.loginCancel, { method: 'POST', body: '{}' }),
      loginRemove: (provider) => api(P.loginRemove, { method: 'POST', body: JSON.stringify({ provider }) }),
    } : {}),
    ...(P.usage ? { usage: () => api(P.usage) } : {}),
    ...(P.decide ? { decide: (id, state, questions) => api(P.decide, { method: 'POST', body: JSON.stringify({ id, state, questions }) }) } : {}), // System One: hosted has no endpoint, so no route
  };
}

export function browserStore(storage, fetchImpl = globalThis.fetch, session = null) {
  const sess = session || pageSession();
  let cfg = readModelConfig(storage, sess);
  const put = (patch) => {
    const providers = { ...cfg.providers };
    if (patch.provider) {
      // QA-07: keyStore 'remember' | 'session' moves the key between the stores on the next write; forget = drop the key, keep the choice
      const { id, apiKey, disconnect, forget, keyStore, ...rest } = patch.provider;
      const cur = providers[id] || {};
      const ks = keyStore === 'session' || keyStore === 'remember' ? { keyStore } : {};
      providers[id] = disconnect || forget ? { ...cur, ...ks, apiKey: '', connected: false } : { ...cur, ...rest, ...ks, ...(apiKey ? { apiKey, connected: false } : {}) };
    }
    cfg = { ...cfg, ...('on' in patch ? { on: !!patch.on } : {}), ...(patch.providerId ? { providerId: patch.providerId } : {}), providers };
    writeModelConfig(storage, cfg, sess);
    return cfg;
  };
  return {
    mode: 'browser', initial: cfg,
    save: async (patch) => put(patch),
    async test(id, patch) {
      const { keepOld, ...p } = patch || {}; // keepOld (chat shell key sheet): a failing replacement key is not stored
      const prev = cfg;
      if (patch) put({ provider: { id, ...p } });
      const h = await providerHealth(providerFor(cfg, id), fetchImpl);
      if (!h.ok && keepOld === true) { cfg = prev; writeModelConfig(storage, cfg, sess); return { ...h, cfg }; }
      const cur = cfg.providers[id] || {};
      put({ provider: { id, connected: h.ok, models: h.ok ? h.models : cur.models, ...(h.ok && !cur.model && h.models.length ? { model: pickModel(presetById(id).model, h.models, '') } : {}) } });
      return { ...h, cfg };
    },
    chat: (id, model, system, messages, onDelta, signal) => callModel({ ...providerFor(cfg, id), ...(model ? { model } : {}) }, system, messages, fetchImpl, onDelta, signal),
    decide: (id, state, questions) => askSystemOne(providerFor(cfg, id), state, questions, fetchImpl),
  };
}
