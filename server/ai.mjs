// /api/ai proxy (T-12-01): each organisation's model keys are encrypted at rest and every model call goes
// through the server, so the browser never sees a key or talks to a provider. Per-organisation request
// limit per window; over it, the call is refused with the reset time and the chat falls back to rules.
// Same setup shape as the dev server's modelsetup.mjs (publicSetup: keySet + keyHint only).
import { createCipheriv, createDecipheriv, randomBytes, createHash } from 'node:crypto';
import { applyPatch, publicSetup, EG_READY } from '../app/modelsetup.mjs';
import { providerFor, providerHealth, callModel, presetById, pickModel, keyHint, isCliLoginKind } from '../app/src/agent/models.js';
import { HttpError } from './auth.mjs';
import { publicUrlGuard, guardedFetch } from './guard.mjs';
import { prepareEgress, rehydrateDeep, streamRehydrator, zdrFetch, AI_CHAT_ROLES, aiChatAllowed, EGRESS_MESSAGES } from './egress.mjs';

export { AI_CHAT_ROLES };
/** POST /api/ai/chat (index.mjs): a viewer or an approver gets 403 ai_role_denied, the same answer as the Rust route. */
export function assertChatRole(role) {
  if (!aiChatAllowed(role)) throw new HttpError(403, EGRESS_MESSAGES.ai_role_denied, { code: 'ai_role_denied' });
}

export const DEFAULT_LIMIT = { requests: 60, windowMin: 60 };
const EMPTY = { on: false, providerId: 'ollama', providers: {} };

/** secret: SCHEDMATE_AI_SECRET (any string; hashed to a 256-bit key). Without it no key can be stored. */
export function keyFrom(secret) { return secret ? createHash('sha256').update(String(secret)).digest() : null; }
export function seal(key, obj) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map(b => b.toString('base64')).join('.');
}
export function open(key, text) {
  const [iv, tag, data] = text.split('.').map(s => Buffer.from(s, 'base64'));
  const d = createDecipheriv('aes-256-gcm', key, iv); d.setAuthTag(tag);
  return JSON.parse(Buffer.concat([d.update(data), d.final()]).toString('utf8'));
}

export function createAi({ db, secret = process.env.SCHEDMATE_AI_SECRET, limit = DEFAULT_LIMIT, now = () => Date.now(), fetchImpl: rawFetch = globalThis.fetch, allowPrivate, lookup }) {
  const key = keyFrom(secret);
  // QA-03: an owner-chosen base URL must not make this server call its own network (cloud metadata, localhost, the database host).
  // SCHEDMATE_ALLOW_PRIVATE_AI=1 (or allowPrivate) lets a self-hosted model on the private network through.
  const urlGuard = publicUrlGuard({ allowPrivate, lookup, what: 'The provider address' });
  const fetchImpl = zdrFetch(guardedFetch(rawFetch, urlGuard)); // OpenRouter: zero data retention on every call (egress.mjs)
  const checkUrl = async (p) => { if (!isCliLoginKind(p.kind) && p.baseUrl) await urlGuard(p.baseUrl); };
const PLAIN_PREFIX = 'plain:';
const hasApiKeys = (cfg) => Object.values((cfg && cfg.providers) || {}).some((p) => p && typeof p.apiKey === 'string' && p.apiKey.trim().length > 0);

  const load = async (acc) => {
    const row = await db.get('SELECT cfg_enc FROM ai_setup WHERE account_id = ?', acc);
    if (!row) return { ...EMPTY };
    const raw = String(row.cfg_enc || '');
    if (raw.startsWith(PLAIN_PREFIX)) return JSON.parse(raw.slice(PLAIN_PREFIX.length));
    return key ? open(key, raw) : { ...EMPTY };
  };
  const store = async (acc, cfg) => {
    let enc;
    if (key) enc = seal(key, cfg);
    else if (hasApiKeys(cfg)) throw new HttpError(503, 'Model keys cannot be stored: the server has no SCHEDMATE_AI_SECRET.');
    else enc = PLAIN_PREFIX + JSON.stringify(cfg);
    await db.run('INSERT INTO ai_setup (account_id, cfg_enc, updated_at) VALUES (?, ?, ?) ON CONFLICT (account_id) DO UPDATE SET cfg_enc = excluded.cfg_enc, updated_at = excluded.updated_at',
      acc, enc, new Date(now()).toISOString());
  };
  const patch = (cfg, p) => { try { return applyPatch(cfg, p); } catch (e) { throw new HttpError(e.status || 400, e.message, e.code ? { code: e.code } : undefined); } };
  // egress.mjs: the allow-list / free-model gate (403, before the call is counted) and, for a cloud provider, the masked prompt and reply
  const egress = (cfg, p, model, system, messages) => {
    const r = prepareEgress(cfg.egress, p, model, system, messages);
    if (r.refused) throw new HttpError(r.refused.status, r.refused.message, { code: r.refused.code });
    return r;
  };
  const send = async (p, model, r, onDelta, signal) => {
    const s = onDelta && r.map ? streamRehydrator(r.map, onDelta) : null;
    const out = await callModel({ ...p, ...(model ? { model: String(model) } : {}) }, r.system, r.messages, fetchImpl, s ? s.push : onDelta, signal);
    if (s) s.flush();
    return rehydrateDeep(out, r.map);
  };
  const windowOf = () => { const ms = limit.windowMin * 60000, start = Math.floor(now() / ms) * ms; return { start: new Date(start).toISOString(), resetsAt: new Date(start + ms).toISOString() }; };

  const ai = {
    setup: async (acc) => publicSetup(await load(acc)),
    async save(acc, p) { await EG_READY; const next = patch(await load(acc), p); await store(acc, next); return publicSetup(next); },
    // keepOld (chat shell key sheet): a failing replacement key is not stored, so the old key stays until a new one passes.
    async test(acc, id, p = {}, { keepOld = false } = {}) {
      const prev = await load(acc);
      let next = patch(prev, { provider: { id, ...p } });
      const prov = providerFor(next, id);
      try { await checkUrl(prov); } catch (e) { return { ok: false, detail: e.message, cfg: publicSetup(next) }; } // refused before any request, nothing stored
      const h = await providerHealth(prov, fetchImpl);
      if (!h.ok && keepOld) return { ...h, cfg: publicSetup(prev) };
      const cur = next.providers[id] || {};
      const model = h.ok && !cur.model && h.models.length ? pickModel(presetById(id).model, h.models, '') : cur.model;
      next = patch(next, { provider: { id, connected: h.ok, ...(h.ok ? { models: h.models } : {}), ...(model ? { model } : {}) } });
      await store(acc, next);
      return { ...h, cfg: publicSetup(next) };
    },
    async usage(acc) {
      const w = windowOf();
      const row = await db.get('SELECT count FROM ai_usage WHERE account_id = ? AND window_start = ?', acc, w.start);
      return { used: row ? row.count : 0, limit: limit.requests, windowMin: limit.windowMin, resetsAt: w.resetsAt };
    },
    /** Count the request first, then call the provider with the stored key. The check and the increment are ONE
     *  statement (the upsert only bumps a counter that is still under the limit), so parallel requests can never
     *  pass the limit, on SQLite and on PostgreSQL alike, with no lock to hold. */
    async chat(acc, { id, model, system, messages }, onDelta = null) {
      const cfg = await load(acc), p = providerFor(cfg, String(id || ''));
      const r = egress(cfg, p, model ? String(model) : p.model, String(system || ''), Array.isArray(messages) ? messages : []);
      const w = windowOf();
      const counted = await db.get('INSERT INTO ai_usage (account_id, window_start, count) VALUES (?, ?, 1) ON CONFLICT (account_id, window_start) DO UPDATE SET count = ai_usage.count + 1 WHERE ai_usage.count < ? RETURNING count',
        acc, w.start, limit.requests);
      if (!counted) { const e = new HttpError(429, 'AI limit reached, resets at ' + w.resetsAt.slice(11, 16) + ' UTC.'); e.extra = { resetsAt: w.resetsAt }; throw e; }
      if (p.needsKey && !p.apiKey) throw new HttpError(400, p.name + ' has no API key. An owner adds one on the Model setup screen.');
      await checkUrl(p);
      try {
        return await send(p, model, r, onDelta);
      } catch (e) { throw new HttpError(502, e.message); }
    },
    /** Chat shell key mode (chat-contract.md Byok): the organisation's chosen provider, its status and the last characters of the key.
     *  'connected' = the last Test (or call) passed; 'invalid' = a key is stored but the provider refused it; 'unset' = nothing usable. */
    async byok(acc) {
      const cfg = await load(acc), id = cfg.providerId, p = providerFor(cfg, id);
      const usable = !isCliLoginKind(p.kind) && p.kind !== 'systemone' && (!p.needsKey || !!p.apiKey);
      const status = !usable ? 'unset' : p.connected ? 'connected' : p.apiKey ? 'invalid' : 'unset';
      return { status, provider: status === 'unset' ? null : id, name: p.name, hint: p.apiKey ? keyHint(p.apiKey) : null, models: status === 'unset' ? [] : (p.models || []), model: p.model || null };
    },
    /** One key-mode reply through the stored key, with no Solvarium request limit (CHS-084). A 401 / 403 marks the key invalid. Errors keep
     *  the provider's HTTP status (e.status) so the chat shell can answer byok_key_invalid or rate_limited. */
    async byokChat(acc, { model, system = '', messages = [] }, onDelta = null, signal = null) {
      const cfg = await load(acc), p = providerFor(cfg, cfg.providerId);
      const r = egress(cfg, p, model ? String(model) : p.model, String(system), messages);
      await checkUrl(p);
      try {
        return await send(p, model, r, onDelta, signal);
      } catch (e) {
        if ((e.status === 401 || e.status === 403) && key) await store(acc, patch(cfg, { provider: { id: cfg.providerId, connected: false } }));
        throw e;
      }
    },
  };
  return ai;
}
