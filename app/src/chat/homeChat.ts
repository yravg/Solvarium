// Home chat pure core (docs/requirements/chat-shell.prd.md CHS-001..013, 020..030, 040..045; boards CH01-CH03). No React, no fetch:
// the views in views/chat/ render what these return; scripts/test-home-chat.mjs pins every rule.
//   chatList(list, { query, now, activeId, busy, runningIds, hidden }) -> { search, groups: [{ key, items: [{ id, title, snippet, pinned, archived, active, running }] }] }
//       groups today / yesterday / week / older (sessions.js bucketSessions); a pinned chat sorts to the top of its own group (Decision 2);
//       archived chats sit in a trailing 'archived' group (empty ones that are not open stay out); a query gives one 'results' list (CH01 Search), including archived
//   matchParts(text, query)             -> [{ text, hit }]   the title split around the matches, to mark them
//   SKILL_SHORT, skillText, canSendWith  the skill menu (Decision 6) and what an offline send carries
//   pickerRows, compareMax, compareStart, compareToggle, canCompare, modelChip, localModels   the model picker (CH02)
//   costHint, costTotal                  per-reply and per-run cost (CHS-013, 042): credits in credits mode, tokens with a key
//   colsInit, colsReduce, running, retryEvent   compare columns driven by streamTurn events (CH03, chat-contract.md)
import { bucketSessions } from '../agent/sessions.ts';
import { PRESETS, fillPreset } from '../agent/presets.ts';

export interface ChatListItem {
  id: string;
  title: string;
  snippet: string;
  pinned: boolean;
  archived: boolean;
  active: boolean;
  running: boolean;
}

export interface ChatListGroup {
  key: string;
  items: ChatListItem[];
}

export interface ChatListResult {
  search: boolean;
  groups: ChatListGroup[];
}

export interface ChatListOptions {
  query?: string;
  now?: number;
  activeId?: string | null;
  busy?: boolean;
  runningIds?: string[];
  hidden?: string[];
}

export interface MatchPart {
  text: string;
  hit: boolean;
}

export interface PickerModelRow {
  id: string;
  name: string;
  vendor?: string;
  auto?: boolean;
  local?: boolean;
  provider?: string;
  cost?: number | null;
  locked?: boolean;
  [key: string]: any;
}

export interface CompareColumnState {
  col: number;
  model: string;
  name: string;
  text: string;
  status: 'streaming' | 'done' | 'error' | 'stopped';
  usage: any;
  error: { code?: string; message?: string; cta?: any } | null;
}

export interface CompareColsState {
  turnId: string | null;
  cols: CompareColumnState[];
  hold: number;
  balance: any;
  chosen: number | null;
}

const GROUP: Record<string, string> = { Today: 'today', Yesterday: 'yesterday', 'Last 7 days': 'week', Older: 'older' };
const pinFirst = (a: any, b: any) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.updated || 0) - (a.updated || 0);
export const OLDER_PREVIEW = 5;
export function olderFold<T>(items: T[] | null | undefined, { expanded = false, limit = OLDER_PREVIEW }: { expanded?: boolean; limit?: number } = {}): { items: T[]; more: number } {
  const all = Array.isArray(items) ? items : [];
  const n = Math.max(0, limit | 0);
  if (expanded || all.length <= n) return { items: all, more: 0 };
  return { items: all.slice(0, n), more: all.length - n };
}
export function lastTurnSnippet(s: any): string {
  const turns = s.turns || [];
  for (let i = turns.length - 1; i >= 0; i--) {
    const t = String((turns[i] && turns[i].text) || '').replace(/\s+/g, ' ').trim();
    if (t) return t.length > 90 ? t.slice(0, 89) + '…' : t;
  }
  return '';
}

export function chatList(list: any[] | null | undefined, { query = '', now = Date.now(), activeId = null, busy = false, runningIds = [], hidden = [] }: ChatListOptions = {}): ChatListResult {
  const hide = new Set(hidden), run = new Set(runningIds);
  if (busy && activeId) run.add(activeId);
  const all = (Array.isArray(list) ? list : []).filter((s) => s && s.id && !hide.has(s.id) && ((s.turns || []).length || s.id === activeId));
  const live = all.filter((s) => !s.archived);
  const archived = all.filter((s) => s.archived);
  const row = (s: any): ChatListItem => ({ id: s.id, title: s.title || '', snippet: lastTurnSnippet(s), pinned: !!s.pinned, archived: !!s.archived, active: s.id === activeId, running: run.has(s.id) });
  if (String(query).trim()) {
    const found = bucketSessions(all, query, now);
    return { search: true, groups: [{ key: 'results', items: found.flatMap((g: any) => g.items).sort(pinFirst).map(row) }] };
  }
  const groups: ChatListGroup[] = bucketSessions(live, query, now).map((g: any) => ({ key: GROUP[g.label], items: [...g.items].sort(pinFirst).map(row) }));
  if (archived.length) groups.push({ key: 'archived', items: [...archived].sort(pinFirst).map(row) });
  return { search: false, groups };
}

export function matchParts(text: string | null | undefined, query: string | null | undefined): MatchPart[] {
  const t = String(text || ''), q = String(query || '').trim().toLowerCase();
  if (!q) return [{ text: t, hit: false }];
  const out: MatchPart[] = [], low = t.toLowerCase();
  let i = 0, j: number;
  while ((j = low.indexOf(q, i)) >= 0) {
    if (j > i) out.push({ text: t.slice(i, j), hit: false });
    out.push({ text: t.slice(j, j + q.length), hit: true });
    i = j + q.length;
  }
  if (i < t.length) out.push({ text: t.slice(i), hit: false });
  return out;
}

// ---- skills: the agent task presets (agent/presets.js); the choice is a preset id, never editable text
export const SKILL_SHORT = ['dcma', 'delay', 'critical', 'lookahead', 'summary'];
export const skillById = (id: string | null | undefined) => PRESETS.find((p: any) => p.id === id) || null;
export function skillText(id: string | null | undefined, text: string | null | undefined, project: any): string {
  const t = String(text || '').trim();
  if (t) return t;
  const p = skillById(id);
  return p && project ? fillPreset(p, project).text : '';
}
export const canSendWith = (text: string | null | undefined, skill: string | null | undefined, busy?: boolean): boolean => !busy && (!!String(text || '').trim() || !!skillById(skill));

// ---- model picker
export function pickerRows(models: any[] | null | undefined, { query = '', compare = false, mode = 'credits', byok = null }: { query?: string; compare?: boolean; mode?: string; byok?: { models?: string[] } | null } = {}): PickerModelRow[] {
  const key = mode === 'byok';
  let rows = (Array.isArray(models) ? models : []).filter((m) => m && m.id && m.id !== 'auto');
  if (key && byok && Array.isArray(byok.models)) rows = rows.filter((m) => m.local || byok.models!.includes(m.id));
  rows = rows.map((m) => ({ ...m, locked: !key && !!m.locked, cost: key || m.cost == null ? null : Math.max(1, Math.min(3, m.cost | 0)) }));
  const all: PickerModelRow[] = compare ? rows : [{ id: 'auto', auto: true, name: 'Auto', vendor: '', cost: null, locked: false }, ...rows];
  const q = String(query).trim().toLowerCase();
  return q ? all.filter((r) => (r.name + ' ' + (r.vendor || '')).toLowerCase().includes(q)) : all;
}
export function compareMax(me: any): number {
  if (!me || me.plan == null) return 4; // offline, desktop or key mode: no Solvarium limit, up to 4 columns (CHS-044, D8)
  const n = me.limits && me.limits.compareMax;
  return Math.max(2, Math.min(4, Number.isFinite(n) ? n : 2));
}
export function compareStart(rows: PickerModelRow[], last?: string | null): string[] {
  const open = rows.filter((r) => !r.auto && !r.locked).map((r) => r.id);
  const first = last && open.includes(last) ? [last] : [];
  return [...first, ...open.filter((id) => !first.includes(id))].slice(0, 2);
}
export function compareToggle(sel: string[], id: string, max: number): { sel: string[]; blocked: boolean } {
  if (sel.includes(id)) return { sel: sel.filter((x) => x !== id), blocked: false };
  if (sel.length >= max) return { sel, blocked: true };
  return { sel: [...sel, id], blocked: false };
}
export const canCompare = (sel: unknown): boolean => Array.isArray(sel) && sel.length >= 2;
export function modelChip({ compare, sel = [], model = 'auto' }: { compare?: boolean; sel?: string[]; model?: string }, models?: PickerModelRow[] | null) {
  if (compare) return { kind: 'multi' as const, n: sel.length };
  const m = model && model !== 'auto' ? (models || []).find((x) => x.id === model) : null;
  return m ? { kind: 'one' as const, id: m.id, name: m.name, vendor: m.vendor || '' } : { kind: 'auto' as const };
}
// offline: the providers of today's model setup (v.agChat) that are connected, so the picker still chooses what answers
export function localModels(agChat: any): PickerModelRow[] {
  if (!agChat || !Array.isArray(agChat.options)) return [];
  return agChat.options.filter((o: any) => o && o.ok).map((o: any) => ({
    id: 'local:' + o.id, name: o.id !== 'rules' && o.id === agChat.value && agChat.model ? agChat.model : o.label,
    vendor: o.id === 'rules' ? '' : o.label, provider: o.id, local: true, cost: null, locked: false,
  }));
}

// the messages a server turn carries: the chat so far (user and agent lines with text, last `limit`), then the question
export function turnMessages(msgs: any[] | null | undefined, q: string | null | undefined, limit = 20): Array<{ role: 'user' | 'assistant'; content: string }> {
  const h = (Array.isArray(msgs) ? msgs : []).filter((x) => x && (x.role === 'user' || x.role === 'agent') && String(x.text || '').trim())
    .map((x) => ({ role: (x.role === 'user' ? 'user' : 'assistant') as 'user' | 'assistant', content: String(x.text) }));
  return [...h.slice(-limit), { role: 'user', content: String(q || '') }];
}

// ---- cost
export function costHint(usage: any, mode?: string): { key: string; vals: { n: number } } | null {
  if (!usage) return null;
  if (mode === 'byok') return { key: 'ws.chat.cost_tok', vals: { n: (usage.inTok | 0) + (usage.outTok | 0) } };
  const n = usage.credits | 0;
  return { key: n === 1 ? 'ws.chat.cost_credit' : 'ws.chat.cost_credits', vals: { n } };
}
export function costTotal(cols: Array<{ usage?: any }> | null | undefined, mode?: string): { key: string; vals: { n: number } } {
  const us = (cols || []).map((c) => c.usage).filter(Boolean);
  if (mode === 'byok') return { key: 'ws.chat.total_tok', vals: { n: us.reduce((a, u) => a + (u.inTok | 0) + (u.outTok | 0), 0) } };
  return { key: 'ws.chat.total_credits', vals: { n: us.reduce((a, u) => a + (u.credits | 0), 0) } };
}

// ---- compare columns: state from the streamTurn events (start, delta, done, error, end) plus abort, retry and chosen
export const colsInit = (): CompareColsState => ({ turnId: null, cols: [], hold: 0, balance: null, chosen: null });
const setCol = (st: CompareColsState, col: number, f: (c: CompareColumnState) => Partial<CompareColumnState>): CompareColsState => {
  const i = st.cols.findIndex((c) => c.col === col);
  if (i < 0) return st;
  const cols = st.cols.slice(); cols[i] = { ...cols[i], ...f(cols[i]) };
  return { ...st, cols };
};
export function colsReduce(st: CompareColsState, ev: { type?: string; data?: any } | null | undefined): CompareColsState {
  const d = (ev && ev.data) || {};
  switch (ev && ev.type) {
    case 'start': return { ...st, turnId: d.turnId || st.turnId, hold: d.hold || 0, cols: (d.columns || []).map((c: any) => ({ col: c.col, model: c.model, name: c.name || c.model, text: '', status: 'streaming' as const, usage: null, error: null })) };
    case 'delta': return setCol(st, d.col, (c) => ({ text: c.text + String(d.text || '') }));
    case 'done': return setCol(st, d.col, () => ({ status: 'done', usage: d.usage || null }));
    case 'error': return setCol(st, d.col, () => ({ status: 'error', error: { code: d.code, message: d.message, cta: d.cta || null } }));
    case 'end': return { ...st, balance: d.balance === undefined ? st.balance : d.balance, cols: st.cols.map((c) => (c.status === 'streaming' ? { ...c, status: 'done' as const } : c)) };
    case 'abort': return { ...st, cols: st.cols.map((c) => (c.status === 'streaming' ? { ...c, status: 'stopped' as const } : c)) };
    case 'retry': return setCol(st, d.col, () => ({ status: 'streaming', text: '', usage: null, error: null }));
    case 'chosen': return { ...st, chosen: d.col };
    default: return st;
  }
}
export const running = (st: CompareColsState | null | undefined): boolean => !!st && st.cols.some((c) => c.status === 'streaming');
// a Retry streams one model again: its column 0 lands in the retried column; its start never resets the run
export function retryEvent(ev: { type?: string; data?: any } | null | undefined, col: number) {
  if (!ev || ev.type === 'start') return null;
  if (ev.type === 'end') return ev;
  return { type: ev.type, data: { ...ev.data, col } };
}
