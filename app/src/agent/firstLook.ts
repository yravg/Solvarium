// Skedy's first look: each time a schedule opens (a project version becoming active, agent/firstLookOn.js firstLookCheck), Skedy answers a few
// questions about it, once per version per page, on Home (views/HomeFirstLook.jsx) and in Assist (one posted message). Read-only: it never edits.
//
// Offline, always: the answers are the chat's OWN rule answers (agent/insights.js buildInsights), so every number equals what the chat says.
// Online, when a model is connected and ready (app.modelChatOf): "sync" asks the model to rewrite the SAME facts as a short summary. The model sees only
//   the rule answers; a reply that calls a tool (propose_edits / what-if), is empty, names a number the rule answers do not hold, fails or takes longer
//   than timeoutMs is dropped and the offline answer stays. The offline answer is shown first, so the model never blocks anything.
// Learning from use: every user question of the chat history (agent/sessions.js, all projects) is classified by the rule parser (Agent.matchQuery)
//   into a first-look question id. Counts merge with the stored counts (per id the larger, so pruned sessions are not forgotten; at most MAX_COUNT)
//   and rank the catalogue: higher count first, a tie keeps catalogue order, the four defaults first. With no usage the pick is the four defaults.
//
// Contract
//   CATALOGUE                       ['critical', 'health', 'drag', 'resources', 'float', 'crash']   (the first four are DEFAULT_PICK)
//   classifyQuestion(text)          -> catalogue id | null   (the rule parser's query type: critical, dcma, drag, overload_days, zerofloat, crash_advice)
//   countUsage(sessions)            -> { id: n }   user turns only
//   mergeUsage(stored, fresh)       -> { id: n }   per id max(stored, fresh), integers 1..MAX_COUNT, unknown ids dropped
//   rankQuestions(usage, n = 4)     -> [id]        count desc, ties by catalogue order
//   readUsage(storage) / writeUsage(storage, usage)   localStorage USAGE_KEY, try/catch: a blocked store reads {} and writes false
//   syncFirstLook({ offline, chat, model, timeoutMs })  -> { source: 'model', model, summary, text } | { source: 'rules', text, reason }
//   firstLookOnOpen(app, { force })  -> { ran, posted?, source?, skipped? }   builds, publishes to the bus (LOOK_BUS), posts to Assist, then syncs
// Refusals: nothing throws past firstLookOnOpen; a build that fails publishes { status: 'error', err }.
import * as Agent from './agent.js';
import { buildInsights, hasAgentHistory, DEFAULT_PICK } from './insights.js';
import { bus } from '../workspace/logic/viewBus.js';
import { LOOK_BUS, openKey, firstLookOn } from './firstLookOn.js';

export type FirstLookQuestionId = 'critical' | 'health' | 'drag' | 'resources' | 'float' | 'crash';

export interface SyncFirstLookResult {
  source: 'model' | 'rules';
  text: string;
  model?: string;
  summary?: string;
  reason?: string;
}

export interface FirstLookOpenResult {
  ran: boolean;
  posted?: boolean;
  source?: 'rules' | 'model';
  skipped?: string;
  reason?: string;
}

// one panel line per answer: a first line that only announces a list (ends with ':') takes the next line too, so the fact is never cut off
export const firstLine = (lines: ReadonlyArray<string> | null | undefined): string => { const a = plain((lines || [])[0] || ''), b = plain((lines || [])[1] || ''); return /:\s*$/.test(a) && b ? a + ' ' + b : a; };

export const CATALOGUE: readonly string[] = Object.freeze([...DEFAULT_PICK, 'float', 'crash']);
const TYPE_TO_ID: Record<string, string> = { critical: 'critical', dcma: 'health', drag: 'drag', overload_days: 'resources', zerofloat: 'float', crash_advice: 'crash' };
export const USAGE_KEY = 'airl.agent.firstlook.usage.v1';
export const MAX_COUNT = 999;
const EMPTY = { activities: [], resources: [] };

export function classifyQuestion(text: string): string | null {
  try { const q = Agent.matchQuery(EMPTY, String(text || ''), {}); return (q && TYPE_TO_ID[q.type]) || null; } catch { return null; }
}

export function countUsage(sessions: ReadonlyArray<Record<string, any>> | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of Array.isArray(sessions) ? sessions : []) {
    for (const t of (s && s.turns) || []) {
      const id = t && t.role === 'user' ? classifyQuestion(t.text) : null;
      if (id) out[id] = (out[id] || 0) + 1;
    }
  }
  return out;
}

const int = (v: unknown): number => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(MAX_COUNT, Math.floor(Number(v)))) : 0);
export function mergeUsage(stored: Record<string, unknown> | null | undefined, fresh: Record<string, unknown> | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const id of CATALOGUE) { const n = Math.max(int((stored || {})[id]), int((fresh || {})[id])); if (n) out[id] = n; }
  return out;
}

export function rankQuestions(usage: Record<string, unknown> | null | undefined, n = 4): string[] {
  return CATALOGUE.map((id, i) => ({ id, i, c: int((usage || {})[id]) })).sort((a, b) => b.c - a.c || a.i - b.i).slice(0, n).map((x) => x.id);
}

export function readUsage(storage: Storage): Record<string, number> { try { const j = JSON.parse(storage.getItem(USAGE_KEY) || '{}'); return mergeUsage(j, {}); } catch { return {}; } }
export function writeUsage(storage: Storage, usage: Record<string, unknown>): boolean { try { storage.setItem(USAGE_KEY, JSON.stringify(mergeUsage(usage, {}))); return true; } catch { return false; } }

const SYNC_SYSTEM = [
  'You are Skedy, a scheduling assistant. Rewrite the rule answers below as a short summary for a planner: at most 5 short lines, plain text.',
  'Use ONLY the facts given. Do not add numbers, dates, activities or advice that are not in them. Do not propose or make any edit and do not call any tool.',
].join('\n');
const nums = (s: unknown): string[] => String(s || '').match(/\d+(?:[.,]\d+)?/g) || [];
const grounded = (text: string, facts: string): boolean => { const have = new Set(nums(facts)); return nums(text).every((x) => have.has(x)); };

export async function syncFirstLook({ offline, chat, model = '', timeoutMs = 20000, name = '' }: {
  offline: { markdown: string };
  chat?: ((system: string, messages: Array<{ role: string; content: string }>) => Promise<{ text?: string; toolArgs?: unknown }>) | null;
  model?: string;
  timeoutMs?: number;
  name?: string;
}): Promise<SyncFirstLookResult> {
  const rules = (reason: string): SyncFirstLookResult => ({ source: 'rules', text: offline.markdown, reason });
  if (!chat) return rules('offline');
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const out = await Promise.race([chat(SYNC_SYSTEM, [{ role: 'user', content: offline.markdown }]),
      new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('the model took longer than ' + Math.ceil(timeoutMs / 1000) + ' s')), timeoutMs); })]);
    if (!out || out.toolArgs) return rules('the model asked for a tool; a first look never edits');
    const summary = String(out.text || '').trim();
    if (!summary) return rules('the model gave no text');
    if (!grounded(summary, offline.markdown)) return rules('the model named a number the rule answers do not hold');
    return { source: 'model', model, summary, text: `**Skedy's first look at ${name || 'this project'}** · synced with ${model} from the rule answers; nothing was changed\n\n${summary}` };
  } catch (e) { return rules((e instanceof Error && e.message) || String(e)); } finally { if (timer != null) clearTimeout(timer); }
}

const plain = (s: unknown): string => String(s || '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/^- /, '').trim();
const ls = (): Storage | null => { try { return globalThis.localStorage || null; } catch { return null; } };

function learn(app: Record<string, any>): Record<string, number> {
  const st = ls(), fresh = countUsage(app.sessions ? app.sessions.list() : []);
  const usage = mergeUsage(st ? readUsage(st) : {}, fresh);
  if (st) writeUsage(st, usage);
  return usage;
}

function postAssist(app: Record<string, any>, text: string): number | null { // as the dock's auto run: never over a busy turn, an open chat or a version with agent history
  const ag = app.state.agent;
  if (ag.busy || ag.msgs.length || (app.sessions && hasAgentHistory(app.sessions.list(), app.agentProjectTag()))) return null;
  return app.agentPush({ role: 'agent', text, generated: 'insights', firstLook: 'rules', mode: 'rules', chips: [], refs: [] });
}

export async function firstLookOnOpen(app: Record<string, any>, { force = false, timeoutMs = 20000 }: { force?: boolean; timeoutMs?: number } = {}): Promise<FirstLookOpenResult> {
  const key = openKey(app);
  if (!key || !firstLookOn()) return { ran: false, skipped: 'off' };
  const cache: Map<string, any> = app._firstLooks || (app._firstLooks = new Map());
  if (!force && cache.has(key)) { bus.set(LOOK_BUS, cache.get(key)); return { ran: false, skipped: 'seen' }; }
  const project = app.project, name = String((project && project.name) || '');
  bus.set(LOOK_BUS, { key, name, status: 'busy' });
  let offline: Record<string, any>;
  try { offline = await buildInsights({ project, answer: (q: any) => app.agentAnswerQuery(q), pick: rankQuestions(learn(app)) }); } catch (e) {
    if (openKey(app) === key) bus.set(LOOK_BUS, { key, name, status: 'error', err: (e instanceof Error && e.message) || String(e) });
    return { ran: false, skipped: 'error' };
  }
  if (openKey(app) !== key || app.project !== project) return { ran: false, skipped: 'changed' };
  const look = { key, name, status: 'ready', source: 'rules', items: offline.items.map((i: any) => ({ id: i.id, title: i.title, line: firstLine(i.lines) })), startHere: plain(offline.startHere) };
  cache.set(key, look); bus.set(LOOK_BUS, look);
  const t = postAssist(app, offline.markdown);
  const m = app.modelChatOf ? app.modelChatOf() : null;
  if (!m) return { ran: true, posted: !!t, source: 'rules' };
  const s = await syncFirstLook({ offline: offline as { markdown: string }, chat: m.chat, model: m.name, timeoutMs, name });
  if (s.source !== 'model' || openKey(app) !== key) return { ran: true, posted: !!t, source: 'rules', reason: s.reason };
  const synced = { ...look, source: 'model', model: s.model, summary: (s.summary || '').split('\n').map(plain).filter(Boolean).slice(0, 5) };
  cache.set(key, synced); if (bus.get(LOOK_BUS, null) === look) bus.set(LOOK_BUS, synced);
  if (t) app.setState((st: any) => ({ agent: { ...st.agent, msgs: st.agent.msgs.map((x: any) => (x.t === t ? { ...x, text: s.text, firstLook: 'model', mode: 'llm:' + s.model } : x)) } }));
  return { ran: true, posted: !!t, source: 'model' };
}
