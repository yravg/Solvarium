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
