// Home composer (docs/requirements/home-tab.prd.md HOM-010 to 014, HOM-062; canvas boards HM01, HM05): the rules of the box under the
// greeting, as plain data. Pure: no React, no DOM, no storage, no clock. Sending itself is the Assist path (v.onAgentSend), not here.
//
// Contract
//   sendKey({ key, shiftKey, isComposing }) -> 'send' | 'newline' | null     Enter sends, Shift+Enter is a new line (HOM-010); an IME
//       composition never sends (ASSUMED: the same guard every chat box needs for Indonesian / CJK input methods)
//   canSend(text, busy)            -> bool    false for blank text (spaces and new lines only) or while Skedy works (HOM-010, HOM-014)
//   statusChip(chat)               -> { key, vals }   chat = v.agChat { value: 'rules' | provider id, model }; 'rules' or no chat gives
//       ws.home.cmp_status_rules ("Skedy · Rules"), else ws.home.cmp_status with vals.model = the model, or the provider id when blank (HOM-012)
//   scheduleList(rows, limit = 5)  -> [{ id, name, count }..., { id: 'blank', blank: true }, { id: 'all', all: true }]   rows as
//       homeMenu.sideSchedules reads them, most recent first, then Blank schedule (a new empty project: drop files into it and ask), All projects last (HOM-013)
//   accepted(before, after, from, text) -> bool   true when `after` holds, at index >= from, a user message whose text is `text` trimmed:
//       the send reached the shared Assist thread; false keeps the typed text in the box (HOM-062)
//   sendControl(text, busy)        -> { mode: 'send' | 'stop', disabled }   while Skedy works the one button is Stop and stays live;
//       idle it is Send, live only when canSend (HOM-014). Home and Assist both read it.
//   turnOutcome(msgs, from, text)  -> 'answered' | 'fallback' | 'failed' | 'stopped'   read once the turn ends: the last user message at
//       index >= from whose text is `text` trimmed, then the agent messages after it. A Stop note (stopped: true) first: 'stopped'. Any
//       other agent message that is not a provider warning (providerError: true): 'answered', or 'fallback' when a provider warning came
//       before it (the model failed and the rule engine answered). Nothing else: 'failed' (HOM-062). No such user message: 'failed'.
//   lastTurn(msgs)                 -> { from, text } | null   the last user message of the thread (index, trimmed text): what Assist reads
//   failReason(msgs, from, text)   -> { code, provider } | null   the first provider warning after that user message (agentChat.js writes
//       "<provider> unavailable (<error>) — using the rule-based agent.", or the models.ai_limit line). code, first match wins on the error:
//       key (401 / 403 / api key / unauthorized / forbidden / authenticat), limit (429 / rate limit / quota / limit), timeout (timed out /
//       timeout), offline (failed to fetch / fetch failed / network / offline / ECONNREFUSED / ENOTFOUND / ECONNRESET / load failed /
//       unreachable), declined (declined / refused), server (a 5xx status), else error. A warning without "unavailable (" is the AI limit
//       line: limit, provider ''. provider: the name with a trailing "(...)" cut, at most 40 characters. The error text itself never comes
//       out (it can hold a key or a stack), only the code.
//   retryPrompt(outcome, reason)   -> { kind, textKey, vals, reasonKey, buttonKey, action }   the Retry rule (owner decision 2026-11-02),
//       the same on Home and Assist; keys are shell strings (i18n/ws/a11y.js ws.ag.rt_*) so Assist has them without Home:
//       answered (or anything unknown): kind 'none', nothing shown, every other field null / {}.
//       fallback: kind 'model', textKey ws.ag.rt_model_p (vals.provider) or ws.ag.rt_model when no provider, reasonKey
//           ws.ag.rt_why_<code> (unknown code or no reason: error) filled in as {reason}, buttonKey ws.ag.rt_btn_model, action
//           'retry_model': the same question sent again through the Assist path. It reaches the model again because the route is
//           decided by the question and the project (agentChat.js asks the model first unless Fast reply found a rule answer, and a
//           question that reached the model once did not), not by the earlier failure.
//       failed: kind 'text', textKey ws.ag.rt_none ("Skedy did not answer. Your text is kept."), buttonKey ws.ag.rt_btn, action 'retry'.
//       stopped: kind 'stopped', textKey ws.home.cmp_stopped, no button (the user chose to stop).
//   WHY: the reason codes, in the order above
//   NOTE: outcome -> i18n key of the line under the Home box for the outcomes retryPrompt does not cover (sent / not_sent / answered / stopped)
// Refusals: nothing throws; unknown input gives the empty or default answer.
import { sideSchedules } from './homeMenu.ts';
import type { SideScheduleItem } from './homeMenu.ts';

export type TurnOutcome = 'answered' | 'fallback' | 'failed' | 'stopped';
export type FailCode = 'key' | 'limit' | 'timeout' | 'offline' | 'declined' | 'server' | 'error';

export interface FailReason {
  code: FailCode;
  provider: string;
}

export interface RetryPrompt {
  kind: 'none' | 'text' | 'stopped' | 'model';
  textKey: any;
  vals: Record<string, string>;
  reasonKey: string | null;
  buttonKey: any;
  action: 'retry' | 'retry_model' | null;
}

export function sendKey(e: { key?: string; shiftKey?: boolean; isComposing?: boolean } | null | undefined): 'send' | 'newline' | null {
  if (!e || e.key !== 'Enter' || e.isComposing) return null;
  return e.shiftKey ? 'newline' : 'send';
}

export function canSend(text: unknown, busy: boolean): boolean {
  return !busy && typeof text === 'string' && text.trim().length > 0;
}

export function statusChip(chat: { value?: string; model?: string } | null | undefined): { key: string; vals: Record<string, string> } {
  if (!chat || !chat.value || chat.value === 'rules') return { key: 'ws.home.cmp_status_rules', vals: {} };
  return { key: 'ws.home.cmp_status', vals: { model: String(chat.model || chat.value) } };
}

export function scheduleList(rows: any[] | null | undefined, limit = 5): Array<SideScheduleItem | { id: 'blank'; blank: true } | { id: 'all'; all: true }> {
  return [...sideSchedules(rows, limit), { id: 'blank', blank: true }, { id: 'all', all: true }];
}

export function accepted(before: unknown, after: any[] | null | undefined, from: number, text: unknown): boolean {
  const msg = String(text || '').trim();
  if (!msg || !Array.isArray(after)) return false;
  return after.slice(Math.max(0, from | 0)).some(m => m && m.role === 'user' && String(m.text || '').trim() === msg);
}

export function sendControl(text: unknown, busy: boolean): { mode: 'send' | 'stop'; disabled: boolean } {
  return busy ? { mode: 'stop', disabled: false } : { mode: 'send', disabled: !canSend(text, false) };
}

export function turnOutcome(msgs: any[] | null | undefined, from: number, text: unknown): TurnOutcome {
  const msg = String(text || '').trim(), list = Array.isArray(msgs) ? msgs : [];
  let at = -1;
  for (let i = list.length - 1; i >= Math.max(0, from | 0); i--) if (list[i] && list[i].role === 'user' && String(list[i].text || '').trim() === msg) { at = i; break; }
  if (!msg || at < 0) return 'failed';
  let down = false;
  for (const m of list.slice(at + 1)) {
    if (!m || m.role !== 'agent') continue;
    if (m.stopped) return 'stopped';
    if (!m.providerError) return down ? 'fallback' : 'answered';
    down = true;
  }
  return 'failed';
}

export function lastTurn(msgs: any[] | null | undefined): { from: number; text: string } | null {
  const list = Array.isArray(msgs) ? msgs : [];
  for (let i = list.length - 1; i >= 0; i--) if (list[i] && list[i].role === 'user') return { from: i, text: String(list[i].text || '').trim() };
  return null;
}

export const WHY: readonly FailCode[] = ['key', 'limit', 'timeout', 'offline', 'declined', 'server', 'error'];
const WHY_RX: Array<[FailCode, RegExp]> = [
  ['key', /\b40[13]\b|api[ _-]?key|unauthori[sz]ed|forbidden|authenticat/i],
  ['limit', /\b429\b|rate.?limit|quota|limit/i],
  ['timeout', /timed? ?out/i],
  ['offline', /failed to fetch|fetch failed|network|offline|ECONNREFUSED|ENOTFOUND|ECONNRESET|load failed|unreachable/i],
  ['declined', /declined|refused/i],
  ['server', /\b5\d\d\b/],
];

export function failReason(msgs: any[] | null | undefined, from: number, text: unknown): FailReason | null {
  const msg = String(text || '').trim(), list = Array.isArray(msgs) ? msgs : [];
  let at = -1;
  for (let i = list.length - 1; i >= Math.max(0, from | 0); i--) if (list[i] && list[i].role === 'user' && String(list[i].text || '').trim() === msg) { at = i; break; }
  if (!msg || at < 0) return null;
  const w = list.slice(at + 1).find(m => m && m.role === 'agent' && m.providerError);
  if (!w) return null;
  const hit = /^([\s\S]*?) unavailable \(([\s\S]*)\) — /.exec(String(w.text || ''));
  if (!hit) return { code: 'limit', provider: '' };
  const found = WHY_RX.find(([, rx]) => rx.test(hit[2]));
  return { code: found ? found[0] : 'error', provider: hit[1].replace(/\s*\([^)]*\)\s*$/, '').trim().slice(0, 40) };
}

const NONE: RetryPrompt = { kind: 'none', textKey: null, vals: {}, reasonKey: null, buttonKey: null, action: null };
export function retryPrompt(outcome: string, reason?: any): RetryPrompt {
  if (outcome === 'failed') return { ...NONE, kind: 'text', textKey: 'ws.ag.rt_none', buttonKey: 'ws.ag.rt_btn', action: 'retry' };
  if (outcome === 'stopped') return { ...NONE, kind: 'stopped', textKey: 'ws.home.cmp_stopped' };
  if (outcome !== 'fallback') return { ...NONE };
  const r = reason || {}, code: FailCode = r.code && WHY.includes(r.code) ? r.code : 'error', provider = String(r.provider || '');
  return { kind: 'model', textKey: provider ? 'ws.ag.rt_model_p' : 'ws.ag.rt_model', vals: provider ? { provider } : {}, reasonKey: 'ws.ag.rt_why_' + code, buttonKey: 'ws.ag.rt_btn_model', action: 'retry_model' };
}

export const NOTE: Record<string, string> = { sent: 'ws.home.cmp_sent', answered: 'ws.home.cmp_sent', not_sent: 'ws.home.cmp_not_sent', stopped: 'ws.home.cmp_stopped' };
