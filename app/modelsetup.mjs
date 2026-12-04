// Model setup: the dev/preview server keeps provider keys in
// app/model-setup.local.json (gitignored) and calls the provider on the
// browser's behalf, so a key never reaches the page. The browser only sees
// keySet + keyHint (abcd…wxyz). A blank key on save keeps the stored key;
// only Disconnect clears it. A static build has no /api and falls back to
// localStorage (see openModelStore in src/agent/models.js).
import { existsSync, readFileSync, writeFileSync, renameSync, statSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROVIDER_PRESETS, CLAUDE_LOGIN_MODELS, CODEX_LOGIN_MODELS, GEMINI_LOGIN_MODELS, OPENCODE_LOGIN_MODELS, LOCAL_AGENTS, LOGIN_PRESET, presetById, providerFor, providerHealth, providerReady, pickModel, callModel, keyHint, isDecisionProvider, isCliLoginKind } from './src/agent/models.js';
import { checkUrlShape, cleanLocalHost, guardFetch } from './netguard.mjs';
import { askSystemOne } from './src/agent/systemOne.js';
import { claudeStatus, claudeLogin, claudeChat, codexStatus, codexChat, geminiStatus, geminiChat, opencodeStatus, opencodeChat, isLoopback, isHostOwner, WIN_LOGIN_MSG, defaultLoginRun, defaultLoginAccount, defaultLoginRemove } from './claudeCli.mjs';
import { createProviderAccounts, handleAccountsRequest } from './providerAccounts.mjs';
import { createManagedAccounts, activeClaudeEnv, ALREADY_RUNNING } from './managedAccounts.mjs';
import { mcpMiddleware } from './mcpserver.mjs';

const FILE = fileURLToPath(new URL('./model-setup.local.json', import.meta.url));
// AI egress controls (server/egress.mjs, shared with the hosted proxy). Not a literal import: the web build stage bundles this file
// through vite.config.js with app/ only; there it is null and every model call answers 503 (fail closed), so nothing is sent unchecked.
let EG = null; // no top-level await: the desktop server bundles this file as CommonJS (test:desktop-server)
export const EG_READY = import(new URL('../server/egress.mjs', import.meta.url).href).then(m => (EG = m), () => null);
const NO_EGRESS = 'AI egress controls are missing (server/egress.mjs): no model call is made.';
const known = (id) => PROVIDER_PRESETS.some(p => p.id === id);
const chatDefault = (id) => known(id) && !isDecisionProvider(presetById(id)); // a decision model (Jev) answers typed questions only: never the chat default

export function loadSetup(file = FILE) {
  let raw = {};
  try { raw = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}; } catch { raw = {}; }
  const rawOrch = (raw && typeof raw.orchestration === 'object' && raw.orchestration) || {};
  return { on: !!raw.on, providerId: chatDefault(raw.providerId) ? raw.providerId : 'ollama', providers: raw.providers || {},
    localHosts: Array.isArray(raw.localHosts) ? raw.localHosts : [], agents: raw.agents || {},
    orchestration: {
      fallback: ((rawOrch.fallback || []).filter(chatDefault)),
      nestedWorkerDepth: typeof rawOrch.nestedWorkerDepth === 'number' && rawOrch.nestedWorkerDepth >= 1 ? Math.floor(rawOrch.nestedWorkerDepth) : 1,
      workerAutoRelease: rawOrch.workerAutoRelease !== false,
    },
    accounts: raw.accounts && typeof raw.accounts === 'object' ? raw.accounts : {},
    ...(raw.egress && typeof raw.egress === 'object' ? { egress: raw.egress } : {}) };
}

/** AI Capabilities > Agents: which LOCAL_AGENTS binaries are on PATH. Only found / not found leaves: never a path (it names the user). */
export function detectAgents(env = process.env, isFile = (f) => { try { return statSync(f).isFile(); } catch { return false; } }) {
  const dirs = String(env.PATH || '').split(delimiter).filter(Boolean);
  const exts = process.platform === 'win32' ? ['', ...String(env.PATHEXT || '.EXE;.CMD;.BAT').toLowerCase().split(';').filter(Boolean)] : [''];
  return LOCAL_AGENTS.map(a => ({ id: a.id, found: dirs.some(d => exts.some(e => isFile(join(d, a.bin + e)))) }));
}
export function detectOrchestrationSkill(env = process.env) {
  const home = env.HOME || env.USERPROFILE || '';
  const paths = [
    join(home, '.claude', 'skills', 'orchestration', 'SKILL.md'),
    join(home, '.agents', 'skills', 'orchestration', 'SKILL.md'),
    join(home, '.cursor', 'skills', 'orchestration', 'SKILL.md'),
    join(home, '.gemini', 'config', 'skills', 'orchestration', 'SKILL.md'),
  ];
  const installed = paths.some(p => { try { return statSync(p).isFile(); } catch { return false; } });
  const has = (p) => { try { return statSync(p).isFile(); } catch { return false; } };
  const agentsWithSkill = [];
  if (has(join(home, '.claude', 'skills', 'orchestration', 'SKILL.md')) || has(join(home, '.agents', 'skills', 'orchestration', 'SKILL.md'))) agentsWithSkill.push('claude-code');
  if (has(join(home, '.cursor', 'skills', 'orchestration', 'SKILL.md')) || has(join(home, '.agents', 'skills', 'orchestration', 'SKILL.md'))) agentsWithSkill.push('cursor-agent');
  if (has(join(home, '.gemini', 'config', 'skills', 'orchestration', 'SKILL.md')) || has(join(home, '.agents', 'skills', 'orchestration', 'SKILL.md'))) agentsWithSkill.push('antigravity');
  if (has(join(home, '.agents', 'skills', 'orchestration', 'SKILL.md'))) agentsWithSkill.push('opencode');
  return {
    installed,
    command: 'npx skills@1.7.2 add https://github.com/stablyai/orca --skill orchestration --global',
    slashCommand: '/orchestration',
    agentsWithSkill,
  };
}
const agentOn = (cfg, id) => ((cfg.agents || {})[id] || {}).on !== false;

function saveSetup(cfg, file) {
  writeFileSync(file + '.tmp', JSON.stringify(cfg, null, 2));
  renameSync(file + '.tmp', file);
}

/** What the browser may see: no keys. */
export function publicSetup(cfg) {
  const providers = {};
  for (const [id, v] of Object.entries(cfg.providers)) {
    const { apiKey, ...rest } = v;
    providers[id] = { ...rest, keySet: !!apiKey, keyHint: keyHint(apiKey) };
  }
  // Skedy's model is the chat default; a runnable local agent's model is its provider's model (one place for each value)
  const model = (id) => (cfg.providers[id] || {}).model || presetById(id).model;
  const agents = { skedy: { on: true, providerId: cfg.providerId, model: model(cfg.providerId) } };
  for (const a of LOCAL_AGENTS) if (a.providerId) agents[a.id] = { on: agentOn(cfg, a.id), providerId: a.providerId, model: model(a.providerId) };
  return { on: cfg.on, providerId: cfg.providerId, providers, localHosts: cfg.localHosts || [], agents, orchestration: cfg.orchestration || { fallback: [] }, egress: EG ? EG.policyOf(cfg.egress) : null };
}

/** Apply { on, providerId, provider: { id, baseUrl, apiKey, model, disconnect }, localHosts, agents, orchestration, egress }; throws on an unknown provider.
 *  egress (allowedProviders, blockFreeModels, redact): a refusal throws with .status (422 for an empty allow-list) and .code. */
export function applyPatch(cfg, patch, checkUrl = null) { // checkUrl: the local server passes checkUrlShape (400 on save); the hosted API (server/ai.mjs) checks at call time
  const out = { ...cfg, providers: { ...cfg.providers } };
  if (patch.egress !== undefined) {
    if (!EG) throw new Error(NO_EGRESS);
    const r = EG.normalizePolicyPatch(out.egress, patch.egress, known);
    if (!r.ok) throw Object.assign(new Error(r.message), { status: r.status, code: r.code });
    out.egress = r.policy;
  }
  if ('on' in patch) out.on = !!patch.on;
  if (patch.localHosts != null) { // first, so one save can add a host and point a provider at it
    if (!Array.isArray(patch.localHosts) || patch.localHosts.length > 50) throw new Error('localHosts must be a list of at most 50 hosts.');
    out.localHosts = [...new Set(patch.localHosts.map(cleanLocalHost))];
  }
  if (patch.agents != null) {
    const agents = { ...out.agents };
    for (const [id, a] of Object.entries(patch.agents || {})) {
      const meta = id === 'skedy' ? { providerId: null } : LOCAL_AGENTS.find(x => x.id === id && x.providerId);
      if (!meta || !a || typeof a !== 'object') throw new Error('unknown agent ' + id + ' (Solvarium runs Skedy and Claude Code).');
      if (id === 'skedy' && a.on === false) throw new Error('Skedy is built in and always on; pick "Built-in rules" as its model instead.');
      if (typeof a.on === 'boolean' && id !== 'skedy') agents[id] = { ...agents[id], on: a.on };
      let pid = meta.providerId;
      if (id === 'skedy') {
        pid = a.providerId != null ? String(a.providerId) : out.providerId;
        if (a.providerId != null) { if (!chatDefault(pid)) throw new Error('unknown chat provider ' + pid); out.providerId = pid; }
      }
      if (typeof a.model === 'string' && a.model.trim()) out.providers[pid] = { ...out.providers[pid], model: a.model.trim().slice(0, 200) };
    }
    out.agents = agents;
  }
  if (patch.orchestration != null) {
    const cur = out.orchestration || { fallback: [], nestedWorkerDepth: 1, workerAutoRelease: true };
    const nextOrch = { ...cur };
    if (patch.orchestration.fallback != null) {
      const fb = patch.orchestration.fallback;
      if (!Array.isArray(fb)) throw new Error('orchestration.fallback must be a list of provider ids.');
      for (const id of fb) if (!chatDefault(id)) throw new Error(known(id) ? presetById(id).name + ' is a decision model: it cannot answer the chat.' : 'unknown provider ' + id);
      nextOrch.fallback = [...new Set(fb)];
    }
    if (typeof patch.orchestration.nestedWorkerDepth === 'number') {
      nextOrch.nestedWorkerDepth = Math.max(1, Math.floor(patch.orchestration.nestedWorkerDepth));
    }
    if (typeof patch.orchestration.workerAutoRelease === 'boolean') {
      nextOrch.workerAutoRelease = patch.orchestration.workerAutoRelease;
    }
    out.orchestration = nextOrch;
  }
  if (patch.providerId != null) {
    if (!known(patch.providerId)) throw new Error('unknown provider ' + patch.providerId);
    if (!chatDefault(patch.providerId)) throw new Error(presetById(patch.providerId).name + ' is a decision model, not a chat default.');
    out.providerId = patch.providerId;
  }
  const p = patch.provider;
  if (p) {
    if (!known(p.id)) throw new Error('unknown provider ' + p.id);
    const cur = out.providers[p.id] || {};
    if (p.disconnect) out.providers[p.id] = { ...cur, apiKey: '', connected: false, email: '' };
    else {
      const next = { ...cur };
      if (checkUrl && typeof p.baseUrl === 'string' && p.baseUrl.trim()) checkUrl(p.baseUrl.trim(), out.localHosts); // blank = the preset's
      for (const k of ['baseUrl', 'model']) if (typeof p[k] === 'string') next[k] = p[k].trim();
      if (typeof p.connected === 'boolean') next.connected = p.connected;
      if (Array.isArray(p.models)) next.models = p.models.slice(0, 500).map(String);
      if (typeof p.email === 'string') next.email = p.email.trim().slice(0, 200);
      if (typeof p.apiKey === 'string' && p.apiKey.trim()) { next.apiKey = p.apiKey.trim(); next.connected = false; }
      if (typeof p.baseUrl === 'string' && p.baseUrl.trim() !== (cur.baseUrl || '')) next.connected = false;
      out.providers[p.id] = next;
    }
  }
  return out;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', c => { size += c.length; if (size > 2e6) { reject(new Error('body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(new Error('bad JSON')); } });
    req.on('error', reject);
  });
}

/**
 * NFR-007: one chat call whose text goes to the page while it is written. `run(onDelta)` makes the call; the reply opens as server-sent
 * events at the first piece ({ delta } ..., then { done } or { error }), so an error before it keeps its status and a reply with no
 * text is returned for the usual JSON answer. Only the text and the parsed reply go out, never the key.
 */
export async function streamChat(res, run) {
  let open = false;
  const put = (o) => {
    if (!open) { open = true; res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' }); }
    res.write('data: ' + JSON.stringify(o) + '\n\n');
  };
  try { const out = await run((delta) => put({ delta })); if (!open) return out; put({ done: out }); }
  catch (e) { if (!open) throw e; put({ error: e.message }); }
  res.end();
  return null;
}

/** A provider fault (network, timeout, key rejected, rate limit, 5xx) pauses the provider; our own request errors (other 4xx) and a Stop do not. */
export const providerFault = (e) => (e.status ? [401, 403, 408, 429].includes(e.status) || e.status >= 500 : e.name !== 'AbortError');
const PAUSE_MS = 10 * 60e3, PAUSE_MAX = 2 * 3600e3;
/**
 * Model health (after pandacode's model_health): a chat provider that faults is skipped for 10 min, doubling with each further fault up
 * to 2 h; a success, a passing Test or Allow now clears it. shortcut: kept in memory, so a server restart tries every provider again once.
 */
function modelHealth(now) {
  const m = new Map(); // id -> { fails, until, reason }
  const paused = (id) => (m.get(id) || {}).until > now();
  return {
    paused,
    fail(id, e) { const fails = ((m.get(id) || {}).fails || 0) + 1; m.set(id, { fails, until: now() + Math.min(PAUSE_MS * 2 ** (fails - 1), PAUSE_MAX), reason: String(e.message).slice(0, 200) }); },
    clear: (id) => m.delete(id),
    list: () => [...m].filter(([id]) => paused(id)).map(([id, h]) => ({ id, ...h })),
  };
}

const CLI = { status: claudeStatus, login: claudeLogin, chat: claudeChat, codexStatus, codexChat, geminiStatus, geminiChat, opencodeStatus, opencodeChat };
const NOT_LOCAL = 'Claude (login) answers only on this computer: open Solvarium Desktop or http://localhost:33033 on the computer that runs it.';
const NOT_LOCAL_CODEX = 'ChatGPT (Codex login) answers only on this computer: open Solvarium Desktop or http://localhost:33033 on the computer that runs it.';
const NOT_LOCAL_GEMINI = 'Gemini CLI (login) answers only on this computer: open Solvarium Desktop or http://localhost:33033 on the computer that runs it.';
const NOT_LOCAL_OPENCODE = 'OpenCode (login) answers only on this computer: open Solvarium Desktop or http://localhost:33033 on the computer that runs it.';
const LOGIN_OK = new Set(['claude', 'codex']);
const SETTLED = new Set(['signedIn', 'failed', 'cancelled']);
const WAIT_MS = 20000;
const CANCEL_WAIT_MS = 10000;
const MAX_ERR = 600;

function loginFlows({ run, platform = process.platform, onSignedIn, busy }) {
  let active = null;
  let last = null;
  const pub = (f) => ({ phase: f.phase, provider: f.provider, ...(f.email ? { email: f.email } : {}), ...(f.error ? { error: f.error } : {}), revision: f.revision });
  const bump = (f, patch) => {
    if (SETTLED.has(f.phase)) return;
    Object.assign(f, patch);
    f.revision += 1;
    for (const fn of f.listeners) fn();
  };
  const end = (f) => { f.ended.abort(); };
  return {
    start(provider) {
      if (platform === 'win32') throw new Error(WIN_LOGIN_MSG);
      if (!LOGIN_OK.has(provider)) throw new Error('unknown provider ' + provider);
      if ((busy && busy.current) || (active && !SETTLED.has(active.phase) && !active.stop)) {
        throw new Error(ALREADY_RUNNING + '. Another account sign-in is already running on this host. Finish or cancel it first.');
      }
      const flow = { provider, phase: 'starting', revision: 1, email: undefined, error: undefined, listeners: new Set(), stop: null, ended: new AbortController() };
      active = flow;
      last = flow;
      if (busy) busy.current = 'login';
      flow.done = (async () => {
        try {
          bump(flow, { phase: 'waiting' });
          const result = await run(provider, { signal: flow.ended.signal });
          bump(flow, { phase: 'signedIn', email: (result && result.email) || '', error: undefined });
          if (onSignedIn) onSignedIn(provider, flow.email);
        } catch (e) {
          const msg = String((e && e.message) || e).trim().slice(0, MAX_ERR);
          bump(flow, flow.stop === 'cancelled'
            ? { phase: 'cancelled', error: undefined }
            : { phase: 'failed', error: msg });
        } finally {
          end(flow);
          if (busy && busy.current === 'login') busy.current = null;
          if (active === flow) active = null;
        }
      })();
      return pub(flow);
    },
    async wait(afterRevision = 0) {
      const flow = active || (last && SETTLED.has(last.phase) ? last : null);
      if (!flow) return { phase: 'cancelled', error: 'This sign-in is no longer active in this client.', revision: 0 };
      if (flow.revision > afterRevision || SETTLED.has(flow.phase)) return pub(flow);
      await new Promise((resolve) => {
        const done = () => { clearTimeout(t); flow.listeners.delete(done); resolve(); };
        const t = setTimeout(done, WAIT_MS);
        flow.listeners.add(done);
      });
      return pub(flow);
    },
    async cancel() {
      const flow = active;
      if (!flow) return { phase: 'cancelled', revision: 0 };
      if (!SETTLED.has(flow.phase)) {
        flow.stop = 'cancelled';
        end(flow);
        await Promise.race([flow.done, new Promise(r => setTimeout(r, CANCEL_WAIT_MS))]);
      }
      return pub(flow);
    },
  };
}

/** opts: { lookup, detect, now, platform, loginRunner, loginAccount, loginRemove, accountsDeps, managedDeps }. */
export function modelSetupMiddleware(file = FILE, fetchImpl = globalThis.fetch, cli = CLI, { lookup, detect = detectAgents, now = Date.now, platform = process.platform, loginRunner = defaultLoginRun, loginAccount = defaultLoginAccount, loginRemove = defaultLoginRemove, accountsDeps, managedDeps } = {}) {
  const health = modelHealth(now);
  const pub = (cfg) => ({ ...publicSetup(cfg), paused: health.list() });
  const markLogin = (cfg, vendor, { connected, email }) => {
    const id = LOGIN_PRESET[vendor];
    if (!id) return cfg;
    const models = vendor === 'codex' ? CODEX_LOGIN_MODELS : CLAUDE_LOGIN_MODELS;
    return applyPatch(cfg, { provider: { id, connected, ...(connected ? { models, email: email || '' } : { email: '' }) } });
  };
  const signInBusy = { current: null };
  const flows = loginFlows({
    run: loginRunner,
    platform,
    busy: signInBusy,
    onSignedIn: (vendor, email) => { saveSetup(markLogin(loadSetup(file), vendor, { connected: true, email }), file); },
  });
  const accounts = createProviderAccounts({ loginAccount, ...(accountsDeps || {}) });
  const managedRoot = (managedDeps && managedDeps.rootDir) || undefined;
  const managed = createManagedAccounts({
    platform,
    busy: signInBusy,
    loginRun: loginRunner,
    ...(managedDeps || {}),
  });
  return async function serve(req, res, next) {
    if (!EG) await EG_READY;
    const url = new URL(req.url, 'http://local');
    if (!url.pathname.startsWith('/api/model-setup') && url.pathname !== '/api/llm/chat' && url.pathname !== '/api/llm/decide') return next();
    const send = (code, j) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(j)); };
    if (req.headers['sec-fetch-site'] === 'cross-site') return send(403, { error: 'cross-site' });
    try {
      const cfg = loadSetup(file);
      const safeFetch = guardFetch(fetchImpl, cfg.localHosts, lookup); // every provider call: base URL checked again with DNS, no redirect followed
      if (url.pathname === '/api/model-setup' && req.method === 'GET') return send(200, pub(cfg));
      if (url.pathname === '/api/model-setup/agents' && req.method === 'GET') { // installed software of this computer: told only to this computer
        if (!isHostOwner(req)) return send(403, { error: 'Agent detection answers only on this computer.' });
        const found = new Map(detect().map(a => [a.id, !!a.found]));
        return send(200, { agents: [{ id: 'skedy', name: 'Skedy', builtIn: true, found: true, runs: true }, ...LOCAL_AGENTS.map(a => ({ id: a.id, name: a.name, bin: a.bin, providerId: a.providerId || null, found: !!found.get(a.id), runs: !!a.providerId }))] });
      }
      if (url.pathname === '/api/model-setup/agents/rescan' && req.method === 'POST') {
        if (!isHostOwner(req)) return send(403, { error: 'Agent detection answers only on this computer.' });
        const found = new Map(detect().map(a => [a.id, !!a.found]));
        const checks = [
          { agentId: 'claude-code', providerId: 'claude-login', models: CLAUDE_LOGIN_MODELS, fn: () => cli.status() },
          { agentId: 'codex', providerId: 'codex-login', models: CODEX_LOGIN_MODELS, fn: () => (cli.codexStatus ? cli.codexStatus() : loginAccount('codex').then(a => a.email ? { ok: true, account: a.email, email: a.email } : { ok: false })) },
          { agentId: 'gemini-cli', providerId: 'gemini-login', models: GEMINI_LOGIN_MODELS, fn: () => (cli.geminiStatus ? cli.geminiStatus() : geminiStatus()) },
          { agentId: 'opencode', providerId: 'opencode-login', models: OPENCODE_LOGIN_MODELS, fn: () => (cli.opencodeStatus ? cli.opencodeStatus() : opencodeStatus()) },
        ];
        let next = cfg;
        for (const c of checks) {
          if (!found.get(c.agentId)) {
            next = applyPatch(next, { provider: { id: c.providerId, connected: false } });
            continue;
          }
          let h = { ok: false };
          try { h = await c.fn(); } catch { h = { ok: false }; }
          next = applyPatch(next, { provider: { id: c.providerId, connected: !!h.ok, ...(h.ok ? { models: c.models, ...(h.email ? { email: h.email } : {}) } : {}) } });
          if (h.ok) health.clear(c.providerId);
        }
        saveSetup(next, file);
        const agents = [{ id: 'skedy', name: 'Skedy', builtIn: true, found: true, runs: true }, ...LOCAL_AGENTS.map(a => ({ id: a.id, name: a.name, bin: a.bin, providerId: a.providerId || null, found: !!found.get(a.id), runs: !!a.providerId }))];
        return send(200, { agents, cfg: pub(next) });
      }
      if (url.pathname === '/api/model-setup/orchestration/skill' && req.method === 'GET') {
        if (!isHostOwner(req)) return send(403, { error: 'Skill detection answers only on this computer.' });
        return send(200, detectOrchestrationSkill());
      }
      if (url.pathname.startsWith('/api/model-setup/accounts')) {
        const body = (req.method === 'GET') ? {} : await readBody(req);
        const handled = await handleAccountsRequest(req, res, {
          url, body, cfg, send, isLoopback: isHostOwner,
          saveSetup: (next) => saveSetup(next, file),
          loadCfg: () => loadSetup(file),
          accounts,
          managed,
        });
        if (handled) return;
      }
      const body = await readBody(req);
      if (url.pathname === '/api/model-setup/login/start' && req.method === 'POST') {
        if (!isHostOwner(req)) return send(403, { error: 'Sign-in runs only on this computer.' });
        try {
          const st = flows.start(String(body.provider || ''));
          return send(200, st);
        } catch (e) { return send(400, { error: e.message }); }
      }
      if (url.pathname === '/api/model-setup/login/status' && req.method === 'POST') {
        if (!isHostOwner(req)) return send(403, { error: 'Sign-in runs only on this computer.' });
        const st = await flows.wait(Number(body.afterRevision) || 0);
        if (st.phase === 'signedIn' && LOGIN_OK.has(st.provider)) {
          const saved = markLogin(loadSetup(file), st.provider, { connected: true, email: st.email });
          saveSetup(saved, file);
          return send(200, { phase: st.phase, email: st.email, revision: st.revision, cfg: pub(saved) });
        }
        return send(200, { phase: st.phase, ...(st.email ? { email: st.email } : {}), ...(st.error ? { error: st.error } : {}), revision: st.revision });
      }
      if (url.pathname === '/api/model-setup/login/cancel' && req.method === 'POST') {
        if (!isHostOwner(req)) return send(403, { error: 'Sign-in runs only on this computer.' });
        return send(200, await flows.cancel());
      }
      if (url.pathname === '/api/model-setup/login/remove' && req.method === 'POST') {
        if (!isHostOwner(req)) return send(403, { error: 'Sign-in runs only on this computer.' });
        const vendor = String(body.provider || '');
        if (!LOGIN_OK.has(vendor)) return send(400, { error: 'unknown provider ' + vendor });
        try { await loginRemove(vendor); } catch { /* still clear local flag */ }
        const saved = markLogin(loadSetup(file), vendor, { connected: false, email: '' });
        saveSetup(saved, file);
        return send(200, { phase: 'removed', email: null, cfg: pub(saved) });
      }
      if (url.pathname === '/api/model-setup' && req.method === 'PUT') {
        if (body.localHosts != null && !isLoopback(req)) return send(403, { error: 'Local hosts can be changed only on this computer.' }); // they open the private network to this server
        let next;
        try { next = applyPatch(cfg, body, checkUrlShape); } catch (e) { return send(e.status || 400, { error: e.message, ...(e.code ? { code: e.code } : {}) }); }
        saveSetup(next, file);
        return send(200, pub(next));
      }
      if (url.pathname === '/api/model-setup/allow' && req.method === 'POST') { // Allow now: try a paused provider on the next turn
        if (!known(body.id)) return send(400, { error: 'unknown provider ' + body.id });
        health.clear(body.id);
        return send(200, pub(cfg));
      }
      if (url.pathname === '/api/model-setup/test' && req.method === 'POST') {
        const { id, keepOld, ...rest } = body; // keepOld (chat shell key sheet): a failing replacement key is not stored
        let next;
        try { next = applyPatch(cfg, { provider: { id, ...rest } }, checkUrlShape); } catch (e) { return send(400, { error: e.message }); }
        let h;
        const kind = presetById(id).kind;
        if (kind === 'claude-cli' && !agentOn(cfg, 'claude-code')) h = { ok: false, detail: 'Claude Code is switched off under AI Capabilities > Agents.' };
        else if (kind === 'codex-cli' && !agentOn(cfg, 'codex')) h = { ok: false, detail: 'Codex is switched off under AI Capabilities > Agents.' };
        else if (kind === 'gemini-cli' && !agentOn(cfg, 'gemini-cli')) h = { ok: false, detail: 'Gemini CLI is switched off under AI Capabilities > Agents.' };
        else if (kind === 'opencode-cli' && !agentOn(cfg, 'opencode')) h = { ok: false, detail: 'OpenCode is switched off under AI Capabilities > Agents.' };
        else if (kind === 'claude-cli') { // installed and signed in; `login` (the Connect button) starts the CLI's own browser login
          h = !isHostOwner(req) ? { ok: false, detail: NOT_LOCAL } : await cli.status();
          if (!h.ok && rest.login && isHostOwner(req) && /sign/i.test(h.detail || '')) h = await cli.login();
          if (h.ok) h = { ...h, models: CLAUDE_LOGIN_MODELS };
        } else if (kind === 'codex-cli') {
          h = !isHostOwner(req) ? { ok: false, detail: NOT_LOCAL_CODEX } : await (cli.codexStatus ? cli.codexStatus() : loginAccount('codex').then(a => a.email ? { ok: true, account: a.email, email: a.email } : { ok: false, detail: 'Not signed in.' }));
          if (!h.ok && rest.login && isHostOwner(req) && /sign/i.test(h.detail || '')) {
            await loginRunner('codex', { signal: new AbortController().signal });
            h = await loginAccount('codex').then(a => a.email ? { ok: true, account: a.email, email: a.email, models: CODEX_LOGIN_MODELS } : { ok: false, detail: 'Not signed in.' });
          }
          if (h.ok) h = { ...h, models: CODEX_LOGIN_MODELS };
        } else if (kind === 'gemini-cli') {
          h = !isHostOwner(req) ? { ok: false, detail: NOT_LOCAL_GEMINI } : await (cli.geminiStatus ? cli.geminiStatus() : geminiStatus());
          if (h.ok) h = { ...h, models: GEMINI_LOGIN_MODELS };
        } else if (kind === 'opencode-cli') {
          h = !isHostOwner(req) ? { ok: false, detail: NOT_LOCAL_OPENCODE } : await (cli.opencodeStatus ? cli.opencodeStatus() : opencodeStatus());
          if (h.ok) h = { ...h, models: OPENCODE_LOGIN_MODELS };
        } else h = await providerHealth(providerFor(next, id), guardFetch(fetchImpl, next.localHosts, lookup));
        if (!h.ok && keepOld === true) return send(200, { ...h, cfg: pub(cfg) });
        const cur = next.providers[id] || {};
        const model = h.ok && !cur.model && h.models && h.models.length ? pickModel(presetById(id).model, h.models, '') : cur.model;
        next = applyPatch(next, { provider: { id, connected: h.ok, ...(h.ok ? { models: h.models, ...(h.email ? { email: h.email } : {}) } : {}), ...(model ? { model } : {}) } });
        saveSetup(next, file);
        if (h.ok) health.clear(id);
        return send(200, { ...h, cfg: pub(next) });
      }
      if ((url.pathname === '/api/llm/decide' || url.pathname === '/api/llm/chat') && !EG) return send(503, { error: NO_EGRESS });
      const pol = EG && EG.policyOf(cfg.egress);
      const refusal = (f) => EG.gateProvider(pol, { provider: f.id, model: f.model, local: EG.isLocalProvider(f) });
      if (url.pathname === '/api/llm/decide' && req.method === 'POST') { // System One: typed questions in, answers out; the key stays here
        if (!known(body.id) || !isDecisionProvider(presetById(body.id))) return send(400, { error: 'not a decision provider: ' + body.id });
        const p = providerFor(cfg, body.id);
        const no = refusal(p);
        if (no) return send(no.status, { error: no.message, code: no.code });
        if (!p.apiKey) return send(400, { error: p.name + ' has no API key — add one on the Models tab.' });
        const { answers, model, usage } = await askSystemOne(p, body.state && typeof body.state === 'object' ? body.state : {}, body.questions && typeof body.questions === 'object' ? body.questions : {}, safeFetch);
        return send(200, { answers, model, usage });
      }
      if (url.pathname === '/api/llm/chat' && req.method === 'POST') {
        if (!known(body.id)) return send(400, { error: 'unknown provider ' + body.id });
        const p = providerFor(cfg, body.id);
        if (isDecisionProvider(p)) return send(400, { error: p.name + ' is a decision model: it cannot chat.' });
        if (p.needsKey && !p.apiKey) return send(400, { error: p.name + ' has no API key — add one on the Models tab.' });
        if (p.kind === 'claude-cli') { // the whole answer at once: the CLI call is not streamed
          if (!isHostOwner(req)) return send(403, { error: NOT_LOCAL });
          if (!agentOn(cfg, 'claude-code')) return send(400, { error: 'Claude Code is switched off under AI Capabilities > Agents.' });
          const env = activeClaudeEnv(cfg, managedRoot);
          return send(200, await cli.chat(String(body.model || p.model), String(body.system || ''), Array.isArray(body.messages) ? body.messages : [], { env }));
        }
        if (p.kind === 'codex-cli') {
          if (!isHostOwner(req)) return send(403, { error: NOT_LOCAL_CODEX });
          if (!agentOn(cfg, 'codex')) return send(400, { error: 'Codex is switched off under AI Capabilities > Agents.' });
          const runCodex = cli.codexChat || codexChat;
          return send(200, await runCodex(String(body.model || p.model), String(body.system || ''), Array.isArray(body.messages) ? body.messages : []));
        }
        if (p.kind === 'gemini-cli') {
          if (!isHostOwner(req)) return send(403, { error: NOT_LOCAL_GEMINI });
          if (!agentOn(cfg, 'gemini-cli')) return send(400, { error: 'Gemini CLI is switched off under AI Capabilities > Agents.' });
          const runGemini = cli.geminiChat || geminiChat;
          return send(200, await runGemini(String(body.model || p.model), String(body.system || ''), Array.isArray(body.messages) ? body.messages : []));
        }
        if (p.kind === 'opencode-cli') {
          if (!isHostOwner(req)) return send(403, { error: NOT_LOCAL_OPENCODE });
          if (!agentOn(cfg, 'opencode')) return send(400, { error: 'OpenCode is switched off under AI Capabilities > Agents.' });
          const runOpencode = cli.opencodeChat || opencodeChat;
          return send(200, await runOpencode(String(body.model || p.model), String(body.system || ''), Array.isArray(body.messages) ? body.messages : []));
        }
        const system = String(body.system || ''), messages = Array.isArray(body.messages) ? body.messages : [];
        // Orchestration: the asked provider first, then the fallback order (ready ones that speak over HTTP), paused ones skipped; `via` names the one that answered
        const asked = { ...p, ...(body.model ? { model: String(body.model) } : {}) };
        const no = refusal(asked); // egress: the asked provider outside the allow-list, or a free model, is refused; such a fallback is skipped
        if (no) return send(no.status, { error: no.message, code: no.code });
        const all = [asked, ...cfg.orchestration.fallback.filter(f => f !== p.id).map(f => providerFor(cfg, f)).filter(f => providerReady(f) && !isCliLoginKind(f.kind) && !refusal(f))];
        const masked = EG.redactMessages(system, messages, pol.redact), zfetch = EG.zdrFetch(safeFetch); // a cloud provider gets the masked prompt; OpenRouter zero data retention
        const order = all.filter(f => !health.paused(f.id));
        if (!order.length) { // every one failed lately: answer at once so the page goes to the rules without waiting on a timeout
          const min = Math.ceil((Math.min(...health.list().map(h => h.until)) - now()) / 60e3);
          return send(502, { error: all.map(f => f.name).join(', ') + ' paused after failing (tried again in ' + min + ' min, or Allow now under AI Capabilities > Orchestration).' });
        }
        const call = async (onDelta) => {
          let said = false; // once the page has text from one provider, a fallback would add a second reply after it: the error goes out instead
          const say = onDelta && ((t) => { said = true; onDelta(t); });
          for (let i = 0; ; i++) {
            try {
              const local = EG.isLocalProvider(order[i]), rs = !local && say ? EG.streamRehydrator(masked.map, say) : null;
              let out = await callModel(order[i], local ? system : masked.system, local ? messages : masked.messages, zfetch, rs ? rs.push : say);
              if (rs) rs.flush();
              if (!local) out = EG.rehydrateDeep(out, masked.map);
              health.clear(order[i].id); return order[i].id !== p.id ? { ...out, via: order[i].id, viaModel: order[i].model } : out;
            }
            catch (e) { if (providerFault(e)) health.fail(order[i].id, e); if (said || i === order.length - 1 || e.name === 'AbortError') throw e; }
          }
        };
        const out = body.stream ? await streamChat(res, call) : await call();
        return out ? send(200, out) : undefined;
      }
      return send(404, { error: 'not found' });
    } catch (e) {
      return send(502, { error: e.message });
    }
  };
}

export const modelSetup = {
  name: 'model-setup',
  configureServer(s) { s.middlewares.use(mcpMiddleware()); s.middlewares.use(modelSetupMiddleware()); },
  configurePreviewServer(s) { s.middlewares.use(mcpMiddleware()); s.middlewares.use(modelSetupMiddleware()); },
};
