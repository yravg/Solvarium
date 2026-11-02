// Home composer (docs/requirements/home-tab.prd.md HOM-010 to 014, HOM-062; canvas boards HM01, HM05): the rules of the box under the
// greeting, as plain data. Pure: no React, no DOM, no storage, no clock. Sending itself is the Assist path (v.onAgentSend), not here.
//
// Contract
//   sendKey({ key, shiftKey, isComposing }) -> 'send' | 'newline' | null     Enter sends, Shift+Enter is a new line (HOM-010); an IME
//       composition never sends (ASSUMED: the same guard every chat box needs for Indonesian / CJK input methods)
//   canSend(text, busy)            -> bool    false for blank text (spaces and new lines only) or while Skedy works (HOM-010, HOM-014)
//   statusChip(chat)               -> { key, vals }   chat = v.agChat { value: 'rules' | provider id, model }; 'rules' or no chat gives
//       ws.home.cmp_status_rules ("Skedy · Rules"), else ws.home.cmp_status with vals.model = the model, or the provider id when blank (HOM-012)
//   scheduleList(rows, limit = 5)  -> [{ id, name, count }..., { id: 'all', all: true }]   rows as homeMenu.sideSchedules reads them,
//       most recent first, All projects last (HOM-013)
//   accepted(before, after, from, text) -> bool   true when `after` holds, at index >= from, a user message whose text is `text` trimmed:
//       the send reached the shared Assist thread; false keeps the typed text in the box (HOM-062)
//   sendControl(text, busy)        -> { mode: 'send' | 'stop', disabled }   while Skedy works the one button is Stop and stays live;
//       idle it is Send, live only when canSend (HOM-014). Home and Assist both read it.
//   turnOutcome(msgs, from, text)  -> 'answered' | 'failed' | 'stopped'   read once the turn ends: the last user message at index >= from
//       whose text is `text` trimmed, then the agent messages after it. A Stop note (stopped: true) first: 'stopped'. Any other agent
//       message that is not a provider warning (providerError: true): 'answered', so a provider failure the rules answered is not a
//       failure. Nothing else: 'failed', Retry (HOM-062). No such user message: 'failed'.
//   NOTE: outcome -> i18n key of the line under the box (sent / not_sent / answered / failed / stopped); RETRY: outcomes that show Retry
// Refusals: nothing throws; unknown input gives the empty or default answer.
import { sideSchedules } from './homeMenu.js';

export function sendKey(e) {
  if (!e || e.key !== 'Enter' || e.isComposing) return null;
  return e.shiftKey ? 'newline' : 'send';
}

export function canSend(text, busy) {
  return !busy && typeof text === 'string' && text.trim().length > 0;
}

export function statusChip(chat) {
  if (!chat || !chat.value || chat.value === 'rules') return { key: 'ws.home.cmp_status_rules', vals: {} };
  return { key: 'ws.home.cmp_status', vals: { model: String(chat.model || chat.value) } };
}

export function scheduleList(rows, limit = 5) {
  return [...sideSchedules(rows, limit), { id: 'all', all: true }];
}

export function accepted(before, after, from, text) {
  const msg = String(text || '').trim();
  if (!msg || !Array.isArray(after)) return false;
  return after.slice(Math.max(0, from | 0)).some(m => m && m.role === 'user' && String(m.text || '').trim() === msg);
}

export function sendControl(text, busy) {
  return busy ? { mode: 'stop', disabled: false } : { mode: 'send', disabled: !canSend(text, false) };
}

export function turnOutcome(msgs, from, text) {
  const msg = String(text || '').trim(), list = Array.isArray(msgs) ? msgs : [];
  let at = -1;
  for (let i = list.length - 1; i >= Math.max(0, from | 0); i--) if (list[i] && list[i].role === 'user' && String(list[i].text || '').trim() === msg) { at = i; break; }
  if (!msg || at < 0) return 'failed';
  for (const m of list.slice(at + 1)) {
    if (!m || m.role !== 'agent') continue;
    if (m.stopped) return 'stopped';
    if (!m.providerError) return 'answered';
  }
  return 'failed';
}

export const NOTE = { sent: 'ws.home.cmp_sent', answered: 'ws.home.cmp_sent', not_sent: 'ws.home.cmp_not_sent', failed: 'ws.home.cmp_failed', stopped: 'ws.home.cmp_stopped' };
export const RETRY = ['failed'];
