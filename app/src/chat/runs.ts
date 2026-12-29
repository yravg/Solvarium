// Live compare runs (CH03): one column state per turnId while it streams, shared by the composer (Send / Stop) and the thread
// (the columns). The settled state is also written into the chat message by the composer, so the session keeps it after a reload.
// startRun / retryRun take the stream function (api.js streamTurn, or a fake in scripts/test-home-chat.mjs) and never leave a column
// streaming: a stream that breaks or is stopped ends its running columns as 'stopped'.
// Grounding (chat-contract.md v1.1, WF-T05): a body without `context` gets the open schedule's digest from the source the App registers
// (setContextSource, digest.js chatContext); every column of the run reads the same one, and a Retry of one column reuses it.
import { colsInit, colsReduce, retryEvent, running } from './homeChat.ts';
import { bestEffort } from '../util/safe.ts';

export type ContextSourceFn = (question: string) => unknown | Promise<unknown>;

export interface StartRunArgs {
  turnId: string;
  body: Record<string, any>;
  stream: (body: any, opts: { signal: AbortSignal; onEvent: (name: string, data: any) => void }) => Promise<any>;
  onStart?: () => void;
  sessionId?: string;
}

export interface RetryRunArgs {
  turnId: string;
  col: number;
  body: Record<string, any>;
  stream: (body: any, opts: { signal: AbortSignal; onEvent: (name: string, data: any) => void }) => Promise<any>;
}

const runs = new Map<string, any>(), ctl = new Map<string, AbortController>(), subs = new Set<() => void>(), sess = new Map<string, string>();
const emit = () => subs.forEach(f => f());
const put = (id: string, st: any) => { runs.set(id, st); emit(); };

export const subscribe = (f: () => void): (() => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const getRun = (id: string) => runs.get(id) || null;
export const runningIds = (): string[] => [...runs.entries()].filter(([, st]) => running(st)).map(([id]) => id);
export const runningSessions = (): string[] => runningIds().map(id => sess.get(id)).filter((x): x is string => Boolean(x));
export const dispatch = (id: string, ev: any): void => { const st = runs.get(id); if (st && ev) put(id, colsReduce(st, ev)); };
export const seed = (id: string, st: any): void => { if (!runs.has(id) && st) put(id, { ...colsInit(), ...st, cols: (st.cols || []).map((c: any) => (c.status === 'streaming' ? { ...c, status: 'stopped' } : c)) }); };
export const setSession = (id: string, sessionId?: string): void => { if (sessionId) { sess.set(id, sessionId); emit(); } };

let contextSource: ContextSourceFn | null = null; const sent = new Map<string, any>();
export const setContextSource = (fn: ContextSourceFn | null | undefined): void => { contextSource = typeof fn === 'function' ? fn : null; };
const questionOf = (body: any): string => {
  const m = [...((body && body.messages) || [])].reverse().find((x: any) => x && x.role === 'user');
  const t = String((m && m.content) || ''), i = t.lastIndexOf('\nQuestion: ');
  return i >= 0 ? t.slice(i + 11) : t;
};
async function withContext(body0: Record<string, any> | null | undefined, turnId: string): Promise<any> {
  if (!body0 || body0.context !== undefined) return body0;
  const { skills, ...body } = body0;
  let c: any = sent.has(turnId) ? sent.get(turnId) : null;
  if (!sent.has(turnId) && contextSource) {
    try { c = (await contextSource(questionOf(body))) || null; } catch (e) { c = bestEffort('chat context: this turn goes without schedule facts')(e) || null; }
  }
  if (Array.isArray(skills) && skills.length && !(c && c.skills)) c = { ...(c || {}), skills };
  return c ? { ...body, context: c } : body;
}

export async function startRun({ turnId, body: body0, stream, onStart, sessionId }: StartRunArgs) {
  const body = await withContext(body0, turnId);
  sent.set(turnId, (body && body.context) || null);
  const ac = new AbortController(); ctl.set(turnId, ac);
  if (sessionId) sess.set(turnId, sessionId);
  let started = false;
  const res = await stream(body, { signal: ac.signal, onEvent: (name, data) => {
    if (name === 'start' && !started) { started = true; put(turnId, colsReduce(colsInit(), { type: 'start', data: { ...data, turnId } })); if (onStart) onStart(); return; }
    if (started) dispatch(turnId, { type: name, data });
  } });
  ctl.delete(turnId);
  if (!started) { runs.delete(turnId); emit(); return res; }
  if (running(runs.get(turnId))) dispatch(turnId, { type: 'abort' });
  return res;
}

export async function retryRun({ turnId, col, body: body0, stream }: RetryRunArgs) {
  if (!runs.has(turnId)) return { ok: false };
  const body = await withContext(body0, turnId);
  const ac = new AbortController(); ctl.set(turnId + ':' + col, ac);
  dispatch(turnId, { type: 'retry', data: { col } });
  const res = await stream(body, { signal: ac.signal, onEvent: (name, data) => dispatch(turnId, retryEvent({ type: name, data }, col)) });
  ctl.delete(turnId + ':' + col);
  if (!res.ok && res.gate) dispatch(turnId, { type: 'error', data: { col, ...res.gate } });
  else if (running(runs.get(turnId))) dispatch(turnId, { type: 'abort' });
  return res;
}

export function stopRun(turnId: string): void {
  for (const [k, ac] of ctl) if (k === turnId || k.startsWith(turnId + ':')) ac.abort();
}
export const choose = (turnId: string, col: number): void => dispatch(turnId, { type: 'chosen', data: { col } });
