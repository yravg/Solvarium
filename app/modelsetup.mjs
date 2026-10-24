// Model setup: the dev/preview server keeps provider keys in
// app/model-setup.local.json (gitignored) and calls the provider on the
// browser's behalf, so a key never reaches the page. The browser only sees
// keySet + keyHint (abcd…wxyz). A blank key on save keeps the stored key;
// only Disconnect clears it. A static build has no /api and falls back to
// localStorage (see openModelStore in src/agent/models.js).
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PROVIDER_PRESETS, CLAUDE_LOGIN_MODELS, presetById, providerFor, providerHealth, pickModel, callModel, keyHint, isDecisionProvider } from './src/agent/models.js';
import { askSystemOne } from './src/agent/systemOne.js';
import { claudeStatus, claudeLogin, claudeChat, isLoopback } from './claudeCli.mjs';
import { mcpMiddleware } from './mcpserver.mjs';

const FILE = fileURLToPath(new URL('./model-setup.local.json', import.meta.url));
const known = (id) => PROVIDER_PRESETS.some(p => p.id === id);
const chatDefault = (id) => known(id) && !isDecisionProvider(presetById(id)); // a decision model (Jev) answers typed questions only: never the chat default

export function loadSetup(file = FILE) {
  let raw = {};
  try { raw = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}; } catch { raw = {}; }
  return { on: !!raw.on, providerId: chatDefault(raw.providerId) ? raw.providerId : 'ollama', providers: raw.providers || {} };
}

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
  return { on: cfg.on, providerId: cfg.providerId, providers };
}

/** Apply { on, providerId, provider: { id, baseUrl, apiKey, model, disconnect } }; throws on an unknown provider. */
export function applyPatch(cfg, patch) {
  const out = { ...cfg, providers: { ...cfg.providers } };
  if ('on' in patch) out.on = !!patch.on;
  if (patch.providerId != null) {
    if (!known(patch.providerId)) throw new Error('unknown provider ' + patch.providerId);
    if (!chatDefault(patch.providerId)) throw new Error(presetById(patch.providerId).name + ' is a decision model, not a chat default.');
    out.providerId = patch.providerId;
  }
  const p = patch.provider;
  if (p) {
    if (!known(p.id)) throw new Error('unknown provider ' + p.id);
    const cur = out.providers[p.id] || {};
    if (p.disconnect) out.providers[p.id] = { ...cur, apiKey: '', connected: false };
    else {
      const next = { ...cur };
      for (const k of ['baseUrl', 'model']) if (typeof p[k] === 'string') next[k] = p[k].trim();
      if (typeof p.connected === 'boolean') next.connected = p.connected;
      if (Array.isArray(p.models)) next.models = p.models.slice(0, 500).map(String);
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

const CLI = { status: claudeStatus, login: claudeLogin, chat: claudeChat };
const NOT_LOCAL = 'Claude (login) answers only on this computer: open Solvarium at http://localhost:33033 on the computer that runs it.';

export function modelSetupMiddleware(file = FILE, fetchImpl = globalThis.fetch, cli = CLI) {
  return async function serve(req, res, next) {
    const url = new URL(req.url, 'http://local');
    if (!url.pathname.startsWith('/api/model-setup') && url.pathname !== '/api/llm/chat' && url.pathname !== '/api/llm/decide') return next();
    const send = (code, j) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(j)); };
    if (req.headers['sec-fetch-site'] === 'cross-site') return send(403, { error: 'cross-site' });
    try {
      const cfg = loadSetup(file);
      if (url.pathname === '/api/model-setup' && req.method === 'GET') return send(200, publicSetup(cfg));
      const body = await readBody(req);
      if (url.pathname === '/api/model-setup' && req.method === 'PUT') {
        let next;
        try { next = applyPatch(cfg, body); } catch (e) { return send(400, { error: e.message }); }
        saveSetup(next, file);
        return send(200, publicSetup(next));
      }
      if (url.pathname === '/api/model-setup/test' && req.method === 'POST') {
        const { id, ...rest } = body;
        let next;
        try { next = applyPatch(cfg, { provider: { id, ...rest } }); } catch (e) { return send(400, { error: e.message }); }
        let h;
        if (presetById(id).kind === 'claude-cli') { // installed and signed in; `login` (the Connect button) starts the CLI's own browser login
          h = !isLoopback(req) ? { ok: false, detail: NOT_LOCAL } : await cli.status();
          if (!h.ok && rest.login && isLoopback(req) && /sign/i.test(h.detail || '')) h = await cli.login();
          if (h.ok) h = { ...h, models: CLAUDE_LOGIN_MODELS };
        } else h = await providerHealth(providerFor(next, id), fetchImpl);
        const cur = next.providers[id] || {};
        const model = h.ok && !cur.model && h.models.length ? pickModel(presetById(id).model, h.models, '') : cur.model;
        next = applyPatch(next, { provider: { id, connected: h.ok, ...(h.ok ? { models: h.models } : {}), ...(model ? { model } : {}) } });
        saveSetup(next, file);
        return send(200, { ...h, cfg: publicSetup(next) });
      }
      if (url.pathname === '/api/llm/decide' && req.method === 'POST') { // System One: typed questions in, answers out; the key stays here
        if (!known(body.id) || !isDecisionProvider(presetById(body.id))) return send(400, { error: 'not a decision provider: ' + body.id });
        const p = providerFor(cfg, body.id);
        if (!p.apiKey) return send(400, { error: p.name + ' has no API key — add one on the Models tab.' });
        const { answers, model, usage } = await askSystemOne(p, body.state && typeof body.state === 'object' ? body.state : {}, body.questions && typeof body.questions === 'object' ? body.questions : {}, fetchImpl);
        return send(200, { answers, model, usage });
      }
      if (url.pathname === '/api/llm/chat' && req.method === 'POST') {
        if (!known(body.id)) return send(400, { error: 'unknown provider ' + body.id });
        const p = providerFor(cfg, body.id);
        if (isDecisionProvider(p)) return send(400, { error: p.name + ' is a decision model: it cannot chat.' });
        if (p.needsKey && !p.apiKey) return send(400, { error: p.name + ' has no API key — add one on the Models tab.' });
        if (p.kind === 'claude-cli') { // the whole answer at once: the CLI call is not streamed
          if (!isLoopback(req)) return send(403, { error: NOT_LOCAL });
          return send(200, await cli.chat(String(body.model || p.model), String(body.system || ''), Array.isArray(body.messages) ? body.messages : []));
        }
        const call = (onDelta) => callModel({ ...p, ...(body.model ? { model: String(body.model) } : {}) }, String(body.system || ''), Array.isArray(body.messages) ? body.messages : [], fetchImpl, onDelta);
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
