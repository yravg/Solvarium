import { bestEffort } from '../util/safe.js';
import { isStandaloneServer } from '../util/serverCaps.js';
// The only client of /api/ai/shell/* (docs/architecture/chat-contract.md). Every call resolves to
// { ok: true, data } or { ok: false, gate?, offline?, status? }; it never throws. offline = no server,
// signed out (401 without a gate body) or 404: the UI then keeps the local-first agent path.
const BASE = '/api/ai/shell/';

const isGate = (j) => j && typeof j.code === 'string' && typeof j.message === 'string';

// One random id per browser, sent as x-solv-device so starter credits are granted once per device (CHS-056).
// Storage blocked (private window): a per-load id, which the server treats as a new device only for the starter check.
let memDevice = null;
function deviceId() {
  try {
    let id = globalThis.localStorage.getItem('solv.device.v1');
    if (!id) { id = globalThis.crypto.randomUUID(); globalThis.localStorage.setItem('solv.device.v1', id); }
    return id;
  } catch {
    return memDevice || (memDevice = globalThis.crypto.randomUUID());
  }
}

async function call(path, { method = 'GET', body, signal, fetchImpl = globalThis.fetch } = {}) {
  if (await isStandaloneServer(fetchImpl)) return { ok: false, offline: true };
  let r;
  try {
    r = await fetchImpl(BASE + path, { method, credentials: 'include', signal,
      headers: body === undefined ? { 'x-solv-device': deviceId() } : { 'content-type': 'application/json', 'x-solv-device': deviceId() },
      body: body === undefined ? undefined : JSON.stringify(body) });
  } catch (e) {
    if (e && e.name === 'AbortError') return { ok: false, aborted: true };
    return { ok: false, offline: true };
  }
  let j = null;
  try { j = await r.json(); } catch (e) { bestEffort('empty or non-JSON body')(e); }
  if (r.ok) return { ok: true, data: j };
  if (isGate(j)) return { ok: false, gate: j, status: r.status };
  return { ok: false, offline: r.status === 404 || r.status === 401 || r.status === 502, status: r.status };
}

export const getMe = (o) => call('me', o);
export const putMe = (patch, o) => call('me', { ...o, method: 'PUT', body: patch });
export const getModels = (mode, o) => call('models?mode=' + encodeURIComponent(mode), o);
export const getWallet = (scope, o) => call('wallet?scope=' + encodeURIComponent(scope), o);
export const postTopup = (body, o) => call('topup', { ...o, method: 'POST', body });
export const getTopup = (orderId, o) => call('topup/' + encodeURIComponent(orderId), o);
export const getUsage = (period, scope, o) => call('usage?period=' + encodeURIComponent(period) + (scope ? '&scope=' + encodeURIComponent(scope) : ''), o);
export const getUsageRuns = (period, o) => call('usage/runs?period=' + encodeURIComponent(period), o);
export const usageCsvUrl = (period) => BASE + 'usage.csv?period=' + encodeURIComponent(period);

// Parses "event: x\ndata: {...}\n\n" frames; returns the frames found and the unparsed tail.
export function parseFrames(buf) {
  const out = [];
  let i;
  while ((i = buf.indexOf('\n\n')) >= 0) {
    const frame = buf.slice(0, i); buf = buf.slice(i + 2);
    let event = 'message', data = '';
    for (const line of frame.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) data += line.slice(5).trim();
    }
    if (!data) continue;
    try { out.push({ event, data: JSON.parse(data) }); } catch (e) { bestEffort('skip a malformed frame')(e); }
  }
  return { frames: out, rest: buf };
}

// POST turn and stream it: onEvent(name, payload) per frame. Resolves like call(): { ok: true } after
// the stream ends, or { ok: false, gate | offline | aborted } when the server refused before streaming.
export async function streamTurn(body, { onEvent, signal, fetchImpl = globalThis.fetch } = {}) {
  let r;
  try {
    r = await fetchImpl(BASE + 'turn', { method: 'POST', credentials: 'include', signal,
      headers: { 'content-type': 'application/json', accept: 'text/event-stream', 'x-solv-device': deviceId() }, body: JSON.stringify(body) });
  } catch (e) {
    return e && e.name === 'AbortError' ? { ok: false, aborted: true } : { ok: false, offline: true };
  }
  if (!r.ok) {
    let j = null;
    try { j = await r.json(); } catch (e) { bestEffort('not JSON')(e); }
    return isGate(j) ? { ok: false, gate: j, status: r.status } : { ok: false, offline: r.status === 404 || r.status === 401, status: r.status };
  }
  const reader = r.body.getReader(), dec = new TextDecoder();
  let buf = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const p = parseFrames(buf + dec.decode(value, { stream: true }));
      buf = p.rest;
      for (const f of p.frames) onEvent && onEvent(f.event, f.data);
    }
  } catch (e) {
    return e && e.name === 'AbortError' ? { ok: false, aborted: true } : { ok: false, offline: true };
  }
  return { ok: true };
}
