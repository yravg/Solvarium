// Shared helpers of the real payment providers (D3): the HTTP transport, constant-time compare, errors.
// No keys here: every secret is read from the environment by providers.mjs and passed in.
import { createHash, timingSafeEqual } from 'crypto';

export class ProviderError extends Error {
  constructor(message, { status = 0, body = null } = {}) { super(message); this.name = 'ProviderError'; this.status = status; this.body = body; }
}

// Constant-time string compare that also hides the length: both sides are hashed first.
export function safeEqual(a, b) {
  const h = (x) => createHash('sha256').update(String(x == null ? '' : x)).digest();
  return timingSafeEqual(h(a), h(b));
}

// The default transport: fetch. A transport is (url, { method, headers, body }) -> { status, json }.
// Tests pass a recorder instead, so nothing here ever needs the network.
export function fetchTransport(fetchImpl = globalThis.fetch) {
  return async (url, { method = 'GET', headers = {}, body } = {}) => {
    const res = await fetchImpl(url, { method, headers, body });
    const text = await res.text();
    let json = null; try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    return { status: res.status, json };
  };
}

// One JSON call. A non-2xx answer throws a ProviderError carrying the provider's error body (never the request headers).
export async function callJson(transport, url, { method = 'POST', headers = {}, body } = {}) {
  const r = await transport(url, { method, headers: { accept: 'application/json', ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (r.status < 200 || r.status >= 300) throw new ProviderError(`${method} ${new URL(url).pathname} answered ${r.status}`, { status: r.status, body: r.json });
  return r.json;
}

export const addMonthIso = (iso) => { const d = new Date(iso); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString(); };
