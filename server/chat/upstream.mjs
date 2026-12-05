// Model transport of the chat shell (chat-contract.md "Upstream"). Only the transport changes with the mode; schedule edits still
// go through normalizeArgs and agent.resolveEditIntent in the browser.
//   credits mode: the server's house key from env: SOLV_CHAT_UPSTREAM_KEY [, SOLV_CHAT_UPSTREAM_PROVIDER (a provider preset id,
//                 default openrouter), SOLV_CHAT_UPSTREAM_BASE_URL]. No key -> null (the turn answers upstream_error).
//                 A house key on the Anthropic provider (SOLV_CHAT_UPSTREAM_PROVIDER=claude) sends the Anthropic id (catalogue.mjs ANTHROPIC_IDS).
//                 SOLV_CHAT_FAKE=1: the deterministic fake below, for tests and offline demos.
//                 SOLV_CHAT_UPSTREAM_ORG=<org id> (dev only, no SOLV_CHAT_UPSTREAM_KEY, NODE_ENV not production): the house key is that
//                 organisation's stored provider and key (server/ai.mjs, decrypted on the server only, never returned or logged). An
//                 OpenRouter setup takes the catalogue ids; any other provider answers with its own configured model. Credits are
//                 charged as usual. In production the setting is ignored and one boot line says so.
//   key mode:     the organisation's stored key through server/ai.mjs (byokChat); the key never leaves the server.
// Each call takes an optional system prompt (the turn context) and resolves to { text, inTok, outTok } and reports pieces through onDelta(text). Errors carry e.status (provider HTTP status).
import { callModel, presetById } from '../../app/src/agent/models.js';
import { tokensOf, promptTokens, ANTHROPIC_IDS } from './catalogue.mjs';
import { isLocalProvider, policyOf, redactMessages, rehydrate, streamRehydrator } from '../egress.mjs';

const lastUser = (messages) => String(([...messages].reverse().find(m => m && m.role === 'user') || {}).content || '');
const wait = (ms, signal) => new Promise((res, rej) => {
  if (signal && signal.aborted) return rej(Object.assign(new Error('aborted'), { name: 'AbortError' }));
  const t = setTimeout(res, ms);
  if (signal) signal.addEventListener('abort', () => { clearTimeout(t); rej(Object.assign(new Error('aborted'), { name: 'AbortError' })); }, { once: true });
});

// the prompt tokens count the system prompt (the turn context, server/chat/context.mjs) like any other prompt text
const withSystem = (system, messages) => (system ? [{ role: 'system', content: system }, ...messages] : messages);

/** Fake provider: answers "<model> says: <last user message>" in word pieces. Markers in the user text drive the failure paths:
 *  [fail:<model>] that model answers HTTP 500, [slow] waits 40 ms between pieces (to test Stop), [system] answers with the system prompt. */
async function fakeChat(model, messages, onDelta, signal, system = '') {
  const q = lastUser(messages);
  if (q.includes('[fail:' + model + ']')) throw Object.assign(new Error('Fake provider HTTP 500'), { status: 500 });
  const text = q.includes('[system]') ? model + ' system: ' + system : model + ' says: ' + q;
  const pieces = text.match(/\S+\s*/g) || [text];
  for (const p of pieces) {
    if (q.includes('[slow]')) await wait(40, signal);
    else if (signal && signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
    if (onDelta) onDelta(p);
  }
  return { text, inTok: promptTokens(withSystem(system, messages)), outTok: tokensOf(text) };
}

/** The house key's prompt masked like ai.byokChat (egress.mjs default policy: e-mail and phones) unless the house provider is local. */
export function houseEgress(house, system, messages) {
  if (isLocalProvider(house)) return { system, messages, map: null };
  return redactMessages(system, messages, policyOf(null).redact);
}

export function createUpstream({ env = process.env, ai, fetchImpl = globalThis.fetch, log = console.warn }) {
  const fake = env.SOLV_CHAT_FAKE === '1';
  const houseKey = String(env.SOLV_CHAT_UPSTREAM_KEY || '').trim();
  const house = houseKey ? (() => {
    const preset = presetById(String(env.SOLV_CHAT_UPSTREAM_PROVIDER || 'openrouter'));
    return { ...preset, apiKey: houseKey, baseUrl: String(env.SOLV_CHAT_UPSTREAM_BASE_URL || '').trim() || preset.baseUrl };
  })() : null;
  let houseOrg = !house && /^\d+$/.test(String(env.SOLV_CHAT_UPSTREAM_ORG || '').trim()) ? Number(env.SOLV_CHAT_UPSTREAM_ORG) : null;
  if (houseOrg && env.NODE_ENV === 'production') { log('SOLV_CHAT_UPSTREAM_ORG is ignored: an organisation key is never the house key with NODE_ENV=production.'); houseOrg = null; }
  const run = async (call, messages, onDelta) => {
    let streamed = '';
    const out = await call((d) => { streamed += d; if (onDelta) onDelta(d); });
    const text = String((out && out.text) || streamed);
    if (!streamed && text && onDelta) onDelta(text); // an endpoint that answered whole still shows its text
    return { text, inTok: promptTokens(messages), outTok: tokensOf(text) };
  };
  return {
    /** Credits mode is usable on this server (an organisation house key must be connected). */
    ready: async () => fake || !!house || (!!houseOrg && (await ai.byok(houseOrg)).status === 'connected'),
    // system: the turn context as a system prompt ('' for none, server/chat/context.mjs contextSystem)
    async credits(model, messages, onDelta, signal, system = '') {
      if (fake) return fakeChat(model, messages, onDelta, signal, system);
      if (!house && houseOrg) {
        const b = await ai.byok(houseOrg);
        return run((d) => ai.byokChat(houseOrg, { model: b.provider === 'openrouter' ? model : undefined, system, messages }, d, signal), withSystem(system, messages), onDelta);
      }
      if (!house) throw Object.assign(new Error('no house key'), { status: 0, noUpstream: true });
      const wire = house.kind === 'anthropic' ? (ANTHROPIC_IDS[model] || model) : model;
      const eg = houseEgress(house, system, messages); // attachments and context are masked before they leave, the reply restored
      return run(async (d) => {
        const s = eg.map ? streamRehydrator(eg.map, d) : null;
        const out = await callModel({ ...house, model: wire }, eg.system, eg.messages, fetchImpl, s ? s.push : d, signal);
        if (s) s.flush();
        return out && eg.map ? { ...out, text: rehydrate(String(out.text || ''), eg.map) } : out;
      }, withSystem(system, messages), onDelta);
    },
    async byok(orgId, model, messages, onDelta, signal, system = '') {
      return run((d) => ai.byokChat(orgId, { model, system, messages }, d, signal), withSystem(system, messages), onDelta);
    },
  };
}
