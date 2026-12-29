import { bestEffort } from '../util/safe.ts';
import { isStandaloneServer } from '../util/serverCaps.ts';
// The only client of /api/ai/shell/* (docs/architecture/chat-contract.md). Every call resolves to
// { ok: true, data } or { ok: false, gate?, offline?, status? }; it never throws. offline = no server,
// signed out (401 without a gate body) or 404: the UI then keeps the local-first agent path.
export interface ShellGateError {
  code: string;
  message: string;
  [key: string]: any;
}

export interface ShellCallOptions {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
  fetchImpl?: typeof globalThis.fetch;
}

export type ShellCallResult<T = any> =
  | { ok: true; data: T }
  | { ok: false; gate?: ShellGateError; offline?: boolean; aborted?: boolean; status?: number };

export interface SseFrame {
  event: string;
  data: any;
}

export interface StreamTurnOptions {
  onEvent?: (event: string, data: any) => void;
  signal?: AbortSignal;
  fetchImpl?: typeof globalThis.fetch;
}

export type StreamTurnResult =
  | { ok: true }
  | { ok: false; gate?: ShellGateError; offline?: boolean; aborted?: boolean; status?: number };

const BASE = '/api/ai/shell/';

const isGate = (j: any): j is ShellGateError => !!j && typeof j.code === 'string' && typeof j.message === 'string';

// One random id per browser, sent as x-solv-device so starter credits are granted once per device (CHS-056).
// Storage blocked (private window): a per-load id, which the server treats as a new device only for the starter check.
let memDevice: string | null = null;
function deviceId(): string {
  try {
    let id = globalThis.localStorage.getItem('solv.device.v1');
    if (!id) { id = globalThis.crypto.randomUUID(); globalThis.localStorage.setItem('solv.device.v1', id); }
    return id;
  } catch {
    return memDevice || (memDevice = globalThis.crypto.randomUUID());
  }
}

async function call(path: string, { method = 'GET', body, signal, fetchImpl = globalThis.fetch }: ShellCallOptions = {}): Promise<ShellCallResult> {
  if (await isStandaloneServer(fetchImpl)) return { ok: false, offline: true };
  let r: Response;
  try {
    r = await fetchImpl(BASE + path, { method, credentials: 'include', signal,
      headers: body === undefined ? { 'x-solv-device': deviceId() } : { 'content-type': 'application/json', 'x-solv-device': deviceId() },
      body: body === undefined ? undefined : JSON.stringify(body) });
  } catch (e: any) {
    if (e && e.name === 'AbortError') return { ok: false, aborted: true };
    return { ok: false, offline: true };
  }
  let j: any = null;
  try { j = await r.json(); } catch (e) { bestEffort('empty or non-JSON body')(e); }
  if (r.ok) return { ok: true, data: j };
  if (isGate(j)) return { ok: false, gate: j, status: r.status };
  return { ok: false, offline: r.status === 404 || r.status === 401 || r.status === 502, status: r.status };
}

export const getMe = (o?: ShellCallOptions) => call('me', o);
export const putMe = (patch: Record<string, unknown>, o?: ShellCallOptions) => call('me', { ...o, method: 'PUT', body: patch });
export const getModels = (mode: string, o?: ShellCallOptions) => call('models?mode=' + encodeURIComponent(mode), o);
export const getWallet = (scope: string, o?: ShellCallOptions) => call('wallet?scope=' + encodeURIComponent(scope), o);
export const postTopup = (body: Record<string, unknown>, o?: ShellCallOptions) => call('topup', { ...o, method: 'POST', body });
export const getTopup = (orderId: string, o?: ShellCallOptions) => call('topup/' + encodeURIComponent(orderId), o);
export const getUsage = (period: string, scope?: string, o?: ShellCallOptions) => call('usage?period=' + encodeURIComponent(period) + (scope ? '&scope=' + encodeURIComponent(scope) : ''), o);
export const getUsageRuns = (period: string, o?: ShellCallOptions) => call('usage/runs?period=' + encodeURIComponent(period), o);
export const usageCsvUrl = (period: string) => BASE + 'usage.csv?period=' + encodeURIComponent(period);

// Parses "event: x\ndata: {...}\n\n" frames; returns the frames found and the unparsed tail.
export function parseFrames(buf: string): { frames: SseFrame[]; rest: string } {
  const out: SseFrame[] = [];
  let i: number;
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
export async function streamTurn(body: unknown, { onEvent, signal, fetchImpl = globalThis.fetch }: StreamTurnOptions = {}): Promise<StreamTurnResult> {
  let r: Response;
  try {
    r = await fetchImpl(BASE + 'turn', { method: 'POST', credentials: 'include', signal,
      headers: { 'content-type': 'application/json', accept: 'text/event-stream', 'x-solv-device': deviceId() }, body: JSON.stringify(body) });
  } catch (e: any) {
    return e && e.name === 'AbortError' ? { ok: false, aborted: true } : { ok: false, offline: true };
  }
  if (!r.ok) {
    let j: any = null;
    try { j = await r.json(); } catch (e) { bestEffort('not JSON')(e); }
    return isGate(j) ? { ok: false, gate: j, status: r.status } : { ok: false, offline: r.status === 404 || r.status === 401, status: r.status };
  }
  if (!r.body) return { ok: true };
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
  } catch (e: any) {
    return e && e.name === 'AbortError' ? { ok: false, aborted: true } : { ok: false, offline: true };
  }
  return { ok: true };
}
