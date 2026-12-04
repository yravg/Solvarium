// AI egress controls, ported from Clausarium (provider allow-list + free-model block b3f313fb / 55805430, OpenRouter zero data
// retention 1148cff3, AI access by person 6598775e, cloud redaction ee801f06 / 261aa6a6). Pure rules only: server/ai.mjs (hosted)
// and app/modelsetup.mjs (local server) call them before any text leaves for a model. The Rust twin is
// engine-rs/crates/solvarium-server/src/egress.rs; both are tested against app/scripts/egress-cases.json.
// A local model (a CLI login, or a base URL on this machine's loopback) is exempt from the gate and from redaction: nothing leaves.

export const EGRESS_MESSAGES = {
  free_model_blocked: "The free model '{model}' may not receive project text: free tiers may keep or train on it. Pick a paid model, or an owner turns off the free-model block on the Model setup screen.",
  provider_not_allowed: "The provider '{provider}' is not on this organisation's approved AI providers. An owner adds it on the Model setup screen.",
  empty_allow_list: 'The approved AI providers cannot be an empty list: remove the list to allow every provider, or name at least one.',
  ai_role_denied: 'Your role cannot use AI chat. Ask an owner to make you an editor.',
};
/** Roles that may call AI chat (owner default: a viewer or an approver reads, it does not ask the model). */
export const AI_CHAT_ROLES = ['owner', 'editor'];
export const aiChatAllowed = (role) => AI_CHAT_ROLES.includes(role);

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const bool = (v, d) => (typeof v === 'boolean' ? v : d);
const fill = (t, o) => t.replace(/\{(\w+)\}/g, (_, k) => String(o[k] ?? ''));
const CLI_KINDS = new Set(['claude-cli', 'codex-cli', 'gemini-cli', 'opencode-cli']);

/** The stored `egress` of a setup with its defaults: every provider, free models blocked, e-mail and phones masked, amounts not. */
export function policyOf(raw) {
  const r = isObj(raw) ? raw : {}, red = isObj(r.redact) ? r.redact : {};
  return {
    allowedProviders: Array.isArray(r.allowedProviders) ? r.allowedProviders.filter(x => typeof x === 'string') : null,
    blockFreeModels: bool(r.blockFreeModels, true),
    redact: { email: bool(red.email, true), phone: bool(red.phone, true), amounts: bool(red.amounts, false), terms: Array.isArray(red.terms) ? red.terms.filter(t => typeof t === 'string') : [] },
  };
}

/** A free-tier model id: ends in ":free", or holds "-free" / "free-tier". */
export function isFreeModel(model) {
  const m = String(model || '').trim().toLowerCase();
  return m.endsWith(':free') || m.includes('-free') || m.includes('free-tier');
}

/** The host of a URL, lower case, no port, no brackets, no user part ('' when it is not scheme://host). */
export function hostOf(url) {
  let s = String(url || '').trim();
  const m = /^[a-z][a-z0-9+.-]*:\/\//i.exec(s);
  if (!m) return '';
  s = s.slice(m[0].length);
  const end = s.search(/[/?#\\]/);
  if (end >= 0) s = s.slice(0, end);
  s = s.slice(s.lastIndexOf('@') + 1);
  let host;
  if (s.startsWith('[')) { const close = s.indexOf(']'); host = close > 0 ? s.slice(1, close) : ''; } else { const c = s.indexOf(':'); host = c >= 0 ? s.slice(0, c) : s; }
  return host.toLowerCase().replace(/\.$/, '');
}
function loopbackHost(h) {
  if (h === 'localhost' || h.endsWith('.localhost') || h === '::1') return true;
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  return !!v4 && v4.slice(1).every(n => Number(n) <= 255) && v4[1] === '127';
}
/** Nothing leaves this machine: a CLI login, or a base URL on loopback. A LAN host is not local (fail closed). */
export const isLocalProvider = (p) => CLI_KINDS.has(p && p.kind) || loopbackHost(hostOf(p && p.baseUrl));

/** null when text may go to `provider` running `model`, else the 403 refusal { status, code, message }. Local is exempt. */
export function gateProvider(policy, { provider, model, local }) {
  if (local) return null;
  const refuse = (code) => ({ status: 403, code, message: fill(EGRESS_MESSAGES[code], { provider, model }) });
  if (policy.blockFreeModels && isFreeModel(model)) return refuse('free_model_blocked');
  if (policy.allowedProviders !== null && !policy.allowedProviders.includes(provider)) return refuse('provider_not_allowed');
  return null;
}

/** An owner's `egress` patch over the current policy: { ok, policy } or { ok: false, status, code, message }. An empty allow-list is 422. */
export function normalizePolicyPatch(cur, patch, isKnown) {
  const bad = (code, message, status = 400) => ({ ok: false, status, code, message });
  if (!isObj(patch)) return bad('bad_policy', 'egress must be an object.');
  const out = policyOf(cur);
  const v = patch.allowedProviders;
  if (v === null) out.allowedProviders = null;
  else if (v !== undefined) {
    if (!Array.isArray(v) || v.length > 50 || !v.every(x => typeof x === 'string')) return bad('bad_policy', 'allowedProviders must be a list of at most 50 provider ids, or null for every provider.');
    const ids = [...new Set(v.map(s => s.trim()).filter(Boolean))];
    if (!ids.length) return bad('empty_allow_list', EGRESS_MESSAGES.empty_allow_list, 422);
    const unknown = ids.find(id => !isKnown(id));
    if (unknown) return bad('unknown_provider', 'unknown provider ' + unknown);
    out.allowedProviders = ids;
  }
  if (patch.blockFreeModels !== undefined) {
    if (typeof patch.blockFreeModels !== 'boolean') return bad('bad_policy', 'blockFreeModels must be true or false.');
    out.blockFreeModels = patch.blockFreeModels;
  }
  if (patch.redact !== undefined) {
    const r = patch.redact;
    if (!isObj(r)) return bad('bad_policy', 'redact must be an object.');
    for (const k of ['email', 'phone', 'amounts']) {
      if (r[k] === undefined) continue;
      if (typeof r[k] !== 'boolean') return bad('bad_policy', 'redact.' + k + ' must be true or false.');
      out.redact[k] = r[k];
    }
    if (r.terms !== undefined) {
      if (!Array.isArray(r.terms) || r.terms.length > 200 || !r.terms.every(t => typeof t === 'string')) return bad('bad_policy', 'redact.terms must be a list of at most 200 words.');
      const terms = r.terms.map(t => t.trim()).filter(t => [...t].length >= 2);
      if (terms.some(t => [...t].length > 100)) return bad('bad_policy', 'A redact term may be at most 100 characters.');
      out.redact.terms = [...new Set(terms)];
    }
  }
  return { ok: true, policy: out };
}

// ---- redaction: one map per request, tokens [EMAIL_1] ... restored in the reply ----
const RX = {
  EMAIL: /\b[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}\b/gi,
  AMOUNT: /\b(?:USD|US\$|IDR|Rp|EUR|GBP|SGD|MYR|CNY|RMB|THB|AUD|JPY) ?[0-9](?:[0-9.,]*[0-9])?|[$€£¥] ?[0-9](?:[0-9.,]*[0-9])?/gi,
  // international (compact or with separators), an area code in brackets, or a local number with a leading 0 and separators; plain digit runs, dates and references do not match
  PHONE: /\+[0-9]{8,15}\b|\+[0-9]{1,3}[ .\-]?(?:\([0-9]{1,4}\)[ .\-]?)?[0-9]{1,4}(?:[ .\-][0-9]{2,5}){1,4}|\(0?[0-9]{2,4}\)[ .\-]?[0-9]{3,4}[ .\-]?[0-9]{3,5}|\b0[0-9]{2,4}[ .\-][0-9]{3,4}[ .\-][0-9]{3,5}\b/g,
};
const TOKEN = /\[(?:ENTITY|EMAIL|AMOUNT|PHONE)_[0-9]+\]/g;
const escapeRx = (s) => s.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');
export const newMap = () => ({ tokens: new Map(), originals: new Map(), counts: {} });

/** Mask one text into `map`. Every pattern is found on the original text; overlaps keep the earliest, then the longest match. */
export function redactInto(text, pol, map) {
  const s = String(text), spans = [];
  const scan = (re, cat, pri) => { for (const m of s.matchAll(re)) if (m[0]) spans.push({ s: m.index, e: m.index + m[0].length, cat, pri }); };
  const terms = (pol.terms || []).map(t => t.trim()).filter(t => [...t].length >= 2).sort((a, b) => b.length - a.length);
  if (terms.length) scan(new RegExp(terms.map(escapeRx).join('|'), 'gi'), 'ENTITY', 0);
  if (pol.email) scan(RX.EMAIL, 'EMAIL', 1);
  if (pol.amounts) scan(RX.AMOUNT, 'AMOUNT', 2);
  if (pol.phone) scan(RX.PHONE, 'PHONE', 3);
  if (!spans.length) return s;
  spans.sort((a, b) => a.s - b.s || (b.e - b.s) - (a.e - a.s) || a.pri - b.pri);
  let out = '', at = 0;
  for (const x of spans) {
    if (x.s < at) continue;
    const orig = s.slice(x.s, x.e);
    let tok = map.originals.get(orig);
    if (!tok) { map.counts[x.cat] = (map.counts[x.cat] || 0) + 1; tok = `[${x.cat}_${map.counts[x.cat]}]`; map.originals.set(orig, tok); map.tokens.set(tok, orig); }
    out += s.slice(at, x.s) + tok; at = x.e;
  }
  return out + s.slice(at);
}
export function redactTexts(texts, pol) { const map = newMap(); return { texts: texts.map(t => redactInto(t, pol, map)), map }; }

/** The system prompt and the messages masked with one map: string content and text parts; images pass as they are. */
export function redactMessages(system, messages, pol) {
  const map = newMap(), one = (t) => redactInto(t, pol, map);
  const sys = one(system);
  const msgs = messages.map(m => {
    if (!isObj(m)) return m;
    if (typeof m.content === 'string') return { ...m, content: one(m.content) };
    if (Array.isArray(m.content)) return { ...m, content: m.content.map(p => (isObj(p) && typeof p.text === 'string' ? { ...p, text: one(p.text) } : p)) };
    return m;
  });
  return { system: sys, messages: msgs, map };
}

export const rehydrate = (text, map) => (map && map.tokens.size ? String(text).replace(TOKEN, t => (map.tokens.has(t) ? map.tokens.get(t) : t)) : text);
export function rehydrateDeep(v, map) {
  if (!map || !map.tokens.size) return v;
  if (typeof v === 'string') return rehydrate(v, map);
  if (Array.isArray(v)) return v.map(x => rehydrateDeep(x, map));
  if (isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, rehydrateDeep(x, map)]));
  return v;
}
/** onDelta for a streamed reply: a piece that may end inside a token is held until the token is whole. */
export function streamRehydrator(map, onDelta) {
  let buf = '';
  const emit = (s) => { if (s) onDelta(rehydrate(s, map)); };
  return {
    push(t) {
      buf += t;
      const i = buf.lastIndexOf('[');
      if (i >= 0 && buf.indexOf(']', i) < 0 && buf.length - i <= 24) { emit(buf.slice(0, i)); buf = buf.slice(i); } else { emit(buf); buf = ''; }
    },
    flush() { emit(buf); buf = ''; },
  };
}

// ---- OpenRouter: zero data retention, no data collection, on every request ----
export const isOpenRouterUrl = (url) => { const h = hostOf(url); return h === 'openrouter.ai' || h.endsWith('.openrouter.ai'); };
export function withZdr(url, body) {
  if (!isOpenRouterUrl(url) || !isObj(body)) return body;
  return { ...body, provider: { ...(isObj(body.provider) ? body.provider : {}), zdr: true, data_collection: 'deny' } };
}
/** A fetch that adds the zero-data-retention preference to every JSON POST to OpenRouter (OpenRouter then fails closed on a model with no such endpoint). */
export const zdrFetch = (fetchImpl) => (url, init) => {
  if (!init || init.method !== 'POST' || typeof init.body !== 'string' || !isOpenRouterUrl(String(url))) return fetchImpl(url, init);
  let body;
  try { body = JSON.parse(init.body); } catch { return fetchImpl(url, init); }
  return fetchImpl(url, { ...init, body: JSON.stringify(withZdr(String(url), body)) });
};

/** Before one model call: the 403 refusal, or the prompt to send (masked for a cloud provider) and the map to restore the reply with. */
export function prepareEgress(raw, p, model, system, messages) {
  const pol = policyOf(raw), local = isLocalProvider(p);
  const refused = gateProvider(pol, { provider: p.id, model, local });
  if (refused) return { refused };
  if (local) return { system, messages, map: null };
  return redactMessages(system, messages, pol.redact);
}
