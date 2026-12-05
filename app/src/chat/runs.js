// Live compare runs (CH03): one column state per turnId while it streams, shared by the composer (Send / Stop) and the thread
// (the columns). The settled state is also written into the chat message by the composer, so the session keeps it after a reload.
// startRun / retryRun take the stream function (api.js streamTurn, or a fake in scripts/test-home-chat.mjs) and never leave a column
// streaming: a stream that breaks or is stopped ends its running columns as 'stopped'.
// Grounding (chat-contract.md v1.1, WF-T05): a body without `context` gets the open schedule's digest from the source the App registers
// (setContextSource, digest.js chatContext); every column of the run reads the same one, and a Retry of one column reuses it.
import { colsInit, colsReduce, retryEvent, running } from './homeChat.js';
import { bestEffort } from '../util/safe.js';

const runs = new Map(), ctl = new Map(), subs = new Set(), sess = new Map(); // sess: turnId -> chat session id (the side menu's running dot)
const emit = () => subs.forEach(f => f());
const put = (id, st) => { runs.set(id, st); emit(); };

export const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
export const getRun = (id) => runs.get(id) || null;
export const runningIds = () => [...runs.entries()].filter(([, st]) => running(st)).map(([id]) => id);
export const runningSessions = () => runningIds().map(id => sess.get(id)).filter(Boolean);
export const dispatch = (id, ev) => { const st = runs.get(id); if (st && ev) put(id, colsReduce(st, ev)); };
// a run read back from a saved chat message (after a reload), so Retry and Continue work on it
export const seed = (id, st) => { if (!runs.has(id) && st) put(id, { ...colsInit(), ...st, cols: (st.cols || []).map(c => (c.status === 'streaming' ? { ...c, status: 'stopped' } : c)) }); };
export const setSession = (id, sessionId) => { if (sessionId) { sess.set(id, sessionId); emit(); } };

let contextSource = null; const sent = new Map(); // sent: turnId -> the context its start carried (null = none)
/** fn(question) -> Context | null | Promise of one; null clears it. */
export const setContextSource = (fn) => { contextSource = typeof fn === 'function' ? fn : null; };
// the question of the body: the last user message, after a "Question: " line when references were put before it
const questionOf = (body) => {
  const m = [...((body && body.messages) || [])].reverse().find(x => x && x.role === 'user');
  const t = String((m && m.content) || ''), i = t.lastIndexOf('\nQuestion: ');
  return i >= 0 ? t.slice(i + 11) : t;
};
async function withContext(body0, turnId) {
  if (!body0 || body0.context !== undefined) return body0;
  const { skills, ...body } = body0; // F206: own skills (skillStore.prepareAuto) ride in the context after the facts, never in the messages
  let c = sent.has(turnId) ? sent.get(turnId) : null;
  if (!sent.has(turnId) && contextSource) {
    try { c = (await contextSource(questionOf(body))) || null; } catch (e) { c = bestEffort('chat context: this turn goes without schedule facts')(e) || null; }
  }
  if (Array.isArray(skills) && skills.length && !(c && c.skills)) c = { ...(c || {}), skills };
  return c ? { ...body, context: c } : body;
}

// -> the stream's result: { ok } | { ok: false, gate | offline | aborted }. onStart runs once, on the first start frame.
export async function startRun({ turnId, body: body0, stream, onStart, sessionId }) {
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

export async function retryRun({ turnId, col, body: body0, stream }) {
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

export function stopRun(turnId) {
  for (const [k, ac] of ctl) if (k === turnId || k.startsWith(turnId + ':')) ac.abort();
}
export const choose = (turnId, col) => dispatch(turnId, { type: 'chosen', data: { col } });
