// Live compare runs (CH03): one column state per turnId while it streams, shared by the composer (Send / Stop) and the thread
// (the columns). The settled state is also written into the chat message by the composer, so the session keeps it after a reload.
// startRun / retryRun take the stream function (api.js streamTurn, or a fake in scripts/test-home-chat.mjs) and never leave a column
// streaming: a stream that breaks or is stopped ends its running columns as 'stopped'.
import { colsInit, colsReduce, retryEvent, running } from './homeChat.js';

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

// -> the stream's result: { ok } | { ok: false, gate | offline | aborted }. onStart runs once, on the first start frame.
export async function startRun({ turnId, body, stream, onStart, sessionId }) {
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

export async function retryRun({ turnId, col, body, stream }) {
  if (!runs.has(turnId)) return { ok: false };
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
