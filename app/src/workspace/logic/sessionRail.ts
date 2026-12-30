// Session rail on Home (docs/requirements/home-hub.prd.md SES-001 to SES-008, canvas board HM17): the Claude Code session panel for a Skedy
// session. Pure section models; the view (views/SessionRail.jsx) only renders them. No React, no DOM, no storage, no clock.
//
// Contract
// - input: plain data the view reads from the App: the session record (agent/sessions.js), the thread (`state.agent.msgs`), the status bar
//   values (`wsShellInfo()`), the grounding text and history sent to a model (agent/models.js `buildGrounding`, `chatHistory`), the model
//   providers and started extensions, the running jobs (`runningOf`, which reads `wsJobs`), the update feed (`state.updates`), the layout
//   store (`state.ws`). Times are epoch ms; the view passes `now` and the local midnight `dayStart`.
// - output: JSON section models, newest first where a list is shown. `null` = nothing to show (no schedule open, no record).
// - SES-009 / 010 (P1): `switcherAll` lists every schedule's sessions; jobs carry their session (`tasks` scope).
// - refusals: `compact` returns { ok: false, error } when fewer than two turns can be folded.
// - source of the rule: the Claude Code session panel (owner's screenshot, 2026-11-02) mapped to Solvarium on HM17 "Claude Code map".
//   ASSUMED: tokens = ceil(chars / 4) (the usual estimate; no tokenizer offline); the context window comes from the view per provider.
import { keyOutputs } from '../../agent/keyOutputs.ts';

export type SessionRailMode = 'closed' | 'overlay' | 'docked';
export type SessionStatus = 'new' | 'running' | 'waiting' | 'done' | 'failed';

export interface SessionRailPref {
  open: boolean | null;
  fold: Record<string, boolean>;
}

export interface SessionContextKind {
  kind: string;
  chars: number;
  tokens: number;
  pct: number;
  kb: number;
}

export const NARROW = 1100; // below it the rail starts closed and opens as an overlay (SES-001, as the work pane, homePane.js)
const STATUS: readonly string[] = ['new', 'running', 'waiting', 'done', 'failed'];
const TASK_KINDS: readonly string[] = ['level', 'optimize', 'import', 'dcma', 'montecarlo']; // finished background work in the update feed; accepted / data are Changes
const KIND_ORDER = ['messages', 'facts', 'catalogue', 'memory', 'tools'] as const;
const arr = <T = any>(x: unknown): T[] => (Array.isArray(x) ? x : []);
const r1 = (x: number): number => Math.round(x * 10) / 10;

// ---- SES-001 open / closed
export const startOpen = (stored: unknown, width: number): boolean => (width < NARROW ? false : !!stored); // closed until the user opens it (owner 2026-11-03)
export const railMode = (open: boolean, width: number): SessionRailMode => (!open ? 'closed' : width < NARROW ? 'overlay' : 'docked');
/** The stored pref (JSON text): { open: bool | null, fold: { [section]: bool } } (true = folded). Anything else reads as nothing stored. */
export function readPref(text: string | null | undefined): SessionRailPref {
  let v: any = null;
  try { v = JSON.parse(text || ''); } catch { v = null; }
  const open = v && typeof v.open === 'boolean' ? v.open : null;
  const fold: Record<string, boolean> = v && v.fold && typeof v.fold === 'object' && !Array.isArray(v.fold) ? Object.fromEntries(Object.entries(v.fold).filter(([, x]) => typeof x === 'boolean')) as Record<string, boolean> : {};
  return { open, fold };
}

// ---- the session record, additive fields (PRD 6 "Sessions"): old records read as done, unpinned, with no pane tabs, outputs or changes
export function migrate(s: any): any {
  if (!s) return null;
  return { ...s, status: STATUS.includes(s.status) ? s.status : 'done', pinned: s.pinned === true, paneTabs: arr(s.paneTabs), outputs: arr(s.outputs), changes: arr(s.changes) };
}
const pendingOf = (turns: any): number => arr(turns).filter(t => t && t.proposal && t.proposal.status === 'pending' && !t.proposal.planOnly).length;
/** Session state (PRD 6): busy → running; no turns → new; a proposal waits → waiting; else done. */
export function statusOf(s: any, busy: boolean): SessionStatus {
  if (busy) return 'running';
  const turns = arr(s && s.turns);
  if (!turns.length) return 'new';
  return pendingOf(turns) ? 'waiting' : 'done';
}

// ---- SES-002 Environment: the status bar's values (wsShellInfo) and the engine mode
export function environment({ info, spider = false }: { info: any; spider?: boolean }): { name: string; version: string; dataDate: string; engine: 'spider' | 'daygrid' } | null {
  if (!info || !info.name) return null;
  return { name: info.name, version: info.version || '', dataDate: info.dataDate || '', engine: spider ? 'spider' : 'daygrid' };
}

// ---- SES-003 Context: the grounding text cut into its blocks (`--- NAME ---`), each block counted from its header to the next one
const kindOf = (h: string): 'catalogue' | 'facts' | 'memory' | 'tools' => (/CATALOGUE|FEATURES/.test(h) ? 'catalogue' : /^(PROJECT|ACTIVITIES|MENTIONED|TEMPLATE HINT)$/.test(h) ? 'facts' : /^(KNOWLEDGE NETWORK|EARLIER ON)/.test(h) ? 'memory' : 'tools');
export function splitGrounding(system: unknown): Record<string, number> {
  const out: Record<string, number> = { facts: 0, catalogue: 0, memory: 0, tools: 0 }, s = String(system || '');
  const re = /^--- (.+?) ---$/gm, heads: Array<{ at: number; kind: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) heads.push({ at: m.index, kind: kindOf(m[1]) });
  out.tools += heads.length ? heads[0].at : s.length; // the system lines before the first block: instructions
  heads.forEach((h, i) => { out[h.kind] += (i + 1 < heads.length ? heads[i + 1].at : s.length) - h.at; });
  return out;
}
/** { mode: 'model' | 'rules', kinds: [{ kind, chars, tokens, pct, kb }], tokens, used } — pct of the window to 0.1, used in whole %. */
export function contextModel({ system, history, window: winRaw, model }: { system?: unknown; history?: any[]; window?: number; model?: any }): { mode: 'model' | 'rules'; kinds: SessionContextKind[]; tokens: number; used: number } {
  const parts = splitGrounding(system);
  parts.messages = arr(history).reduce((n, h) => n + String((h && h.content) || '').length, 0);
  const win = (winRaw ?? 0) > 0 ? winRaw! : 0;
  const kinds: SessionContextKind[] = KIND_ORDER.map(kind => {
    const chars = parts[kind], tokens = Math.ceil(chars / 4);
    return { kind, chars, tokens, pct: win ? r1(tokens * 100 / win) : 0, kb: chars ? Math.max(0.1, r1(chars / 1024)) : 0 };
  });
  const tokens = kinds.reduce((n, k) => n + k.tokens, 0);
  return { mode: model ? 'model' : 'rules', kinds, tokens, used: win ? Math.round(tokens * 100 / win) : 0 };
}

// ---- SES-003 Compact session: the older turns become one summary turn (rules only, offline). The first question stays (it names the
// session), a turn with a pending proposal stays (Accept is never lost), the last `keep` turns stay; the summary turn goes after the first
// question and carries the decided changes it folded, so Changes still lists them. The view writes the text (tr) with withSummaryText.
export function compact(turns: any[], { keep = 2, t }: { keep?: number; t?: number }): { ok: true; summary: any; turns: any[] } | { ok: false; error: string } {
  const list = arr(turns), tail = Math.max(0, list.length - keep), first = list.findIndex(x => x.role === 'user');
  const stays = (x: any, i: number): boolean => i >= tail || i === first || (x.proposal && x.proposal.status === 'pending');
  const gone = list.filter((x, i) => !stays(x, i));
  if (gone.length < 2) return { ok: false, error: 'nothing to compact' };
  const summary = {
    n: gone.length,
    asked: gone.filter(x => x.role === 'user' && x.text).map(x => String(x.text).slice(0, 60)).slice(0, 5),
    accepted: gone.filter(x => x.proposal && x.proposal.status === 'accepted').length,
    rejected: gone.filter(x => x.proposal && x.proposal.status === 'rejected').length,
  };
  const turn = { role: 'agent', mode: 'rules', compact: true, summary, changes: changes({ turns: gone, undoTop: false }), text: '', chips: [], t };
  const kept = list.filter(stays), at = first >= 0 && first < tail ? 1 : 0;
  return { ok: true, summary, turns: [...kept.slice(0, at), turn, ...kept.slice(at)] };
}
export const withSummaryText = (turns: any[], text: string): any[] => arr(turns).map(x => (x.compact && !x.text ? { ...x, text } : x));

// ---- SES-004 Connectors: the connected model providers (Models tab), then the started extensions (mods, MCP agents)
export function connectors({ providers, extensions }: { providers?: any[]; extensions?: any[] }): { count: number; rows: Array<{ id: string; name: string; kind: 'model' | 'extension' }> } {
  const rows: Array<{ id: string; name: string; kind: 'model' | 'extension' }> = [...arr(providers).filter(p => p.ready).map(p => ({ id: p.id, name: p.name, kind: 'model' as const })), ...arr(extensions).map(x => ({ id: x.id, name: x.name, kind: 'extension' as const }))];
  return { count: rows.length, rows };
}

// ---- SES-005 Outputs: what the session's replies produced (agent/keyOutputs.js: screens, sources, reports) plus the record's own outputs.
// Edits are Changes; an output with nothing to open is left out. Newest first, equal times by title; `max` shown, the rest behind Show more.
export function outputs({ turns, stored, max = 5 }: { turns?: any[]; stored?: any[]; max?: number }): { shown: any[]; more: number; total: number } {
  const all: Array<{ kind: string; title: string; at: number; open: any }> = [];
  for (const m of arr(turns)) for (const o of keyOutputs(m)) if (o.kind !== 'edits' && o.open) all.push({ kind: o.kind, title: o.label, at: m.t || 0, open: o.open });
  for (const o of arr(stored)) if (o && o.title) all.push({ kind: o.kind || 'report', title: o.title, at: o.at || 0, open: o.open || null });
  all.sort((a, b) => b.at - a.at || (a.title < b.title ? -1 : a.title > b.title ? 1 : 0));
  return { shown: all.slice(0, max), more: Math.max(0, all.length - max), total: all.length };
}

// ---- SES-006 Changes: the session's proposals (Solvarium's pull requests), newest first. Undo only on the newest accepted one, and only
// while the App's undo step is that Accept (`undoTop`: the newest update is an accepted change and an undo step is held).
export function changes({ turns, undoTop }: { turns?: any[]; undoTop?: boolean }): any[] {
  const folded = arr(turns).filter(m => m && m.compact).flatMap(m => arr(m.changes)).map(r => ({ ...r, undo: false })); // decided before a Compact; Undo is set again below
  const rows = arr(turns).filter(m => m && m.proposal).map(m => {
    const p = m.proposal, pRows = arr(p.rows);
    const edits = p.structural ? pRows.filter(r => r.field !== 'warning').length : arr(p.edits).length;
    const d = p.impact && Number.isFinite(p.impact.delta) ? p.impact.delta : null;
    const state = p.status === 'pending' && p.planOnly ? 'plan' : ['pending', 'accepted', 'rejected'].includes(p.status) ? p.status : 'pending';
    return { t: m.t, id: p.id || String(m.t), title: p.summary || '', edits, finishDelta: d, unit: (p.impact && p.impact.unit) || 'd', warnings: pRows.filter(r => r.field === 'warning').length, state, undo: false };
  }).concat(folded).sort((a, b) => b.t - a.t);
  const top = rows.find(r => r.state === 'accepted');
  if (top && undoTop) top.undo = true;
  return rows;
}
export const counts = (rows: any[]): { pending: number; accepted: number } => ({ pending: arr(rows).filter(r => r.state === 'pending').length, accepted: arr(rows).filter(r => r.state === 'accepted').length });

// ---- SES-007 Background tasks: the running jobs (activityFeed.js runningOf, which reads wsJobs) with their age, then how many finished
// since the session started (the update feed). Jobs are app-wide; a job that names another session is left out.
export function ageOf(ms: number): { n: number; unit: 's' | 'm' | 'h' } {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60 ? { n: s, unit: 's' } : s < 3600 ? { n: Math.floor(s / 60), unit: 'm' } : { n: Math.floor(s / 3600), unit: 'h' };
}
// A job carries the Skedy session that started it (jobStore `session`, the optimizer's run): with any tagged job running, only this
// session's own show (scope 'session'); when no running job names a session, every running job shows and the view says so (scope 'all').
export function tasks({ running, seen, now, updates, since, session = null }: { running?: any[]; seen?: Record<string, number>; now: number; updates?: any[]; since: number; session?: string | null }): { rows: any[]; finished: number; scope: 'all' | 'session' } {
  const all = arr(running), scope: 'all' | 'session' = all.length && !all.some(j => j.session) ? 'all' : 'session';
  const rows = all.filter(j => scope === 'all' || j.session === session).map(j => {
    const at = j.at != null ? j.at : seen && seen[j.id] != null ? seen[j.id] : now;
    return { id: j.id, kind: j.kind, detail: j.detail || '', age: ageOf(now - at), stop: !!(j.cancel || j.pause), stopping: !!j.stopping };
  });
  const finished = arr(updates).filter(u => TASK_KINDS.includes(u.kind) && +new Date(u.when) >= since).length;
  return { rows, finished, scope };
}

// ---- SES-008 Switcher: this schedule's sessions, pinned first, then by day; search by title (`hit` widens it, SES-010)
export function switcher(list: any[], { project, current, query = '', dayStart, hit = null }: { project?: string; current?: string; query?: string; dayStart: number; hit?: ((s: any) => boolean) | null }): Array<{ group: string; items: any[] }> {
  const q = String(query).trim().toLowerCase(), day = 86400000;
  const match = hit || ((s: any) => !q || String(s.title || '').toLowerCase().includes(q));
  const rows = arr(list).map(migrate).filter(s => s && (s.project || '') === (project || '') && match(s))
    .sort((a, b) => b.updated - a.updated || (a.id < b.id ? -1 : 1));
  const groupOf = (s: any): string => (s.pinned ? 'pinned' : s.updated >= dayStart ? 'today' : s.updated >= dayStart - day ? 'yesterday' : s.updated >= dayStart - 7 * day ? 'week' : 'older');
  const row = (s: any) => ({ id: s.id, title: s.title || '', current: s.id === current, paneTabs: s.paneTabs.length, pending: pendingOf(s.turns), outputs: outputs({ turns: s.turns, stored: s.outputs }).total, status: statusOf(s, false), pinned: s.pinned });
  return ['pinned', 'today', 'yesterday', 'week', 'older'].map(group => ({ group, items: rows.filter(s => groupOf(s) === group).map(row) })).filter(g => g.items.length);
}
// ---- SES-010 every schedule's sessions: one group per schedule (its day groups inside), the open schedule first, then the schedule with
// the newest session (ties by code). `names`: { code: display name }; an unknown code shows itself. Search matches the title or the name.
export function switcherAll(list: any[], { project, current, query = '', dayStart, names = {} }: { project?: string; current?: string; query?: string; dayStart: number; names?: Record<string, string> }): Array<{ project: string; name: string; open: boolean; groups: Array<{ group: string; items: any[] }> }> {
  const q = String(query).trim().toLowerCase(), nameOf = (p: string): string => (names && names[p]) || p;
  const hit = (s: any): boolean => !q || String(s.title || '').toLowerCase().includes(q) || String(nameOf(s.project || '')).toLowerCase().includes(q);
  const newest = new Map<string, number>();
  for (const s of arr(list)) if (s) { const p = s.project || ''; newest.set(p, Math.max(newest.has(p) ? newest.get(p)! : -Infinity, s.updated || 0)); }
  const codes = [...newest.keys()].sort((a, b) => (a === (project || '') ? -1 : b === (project || '') ? 1 : newest.get(b)! - newest.get(a)! || (a < b ? -1 : 1)));
  return codes.map(p => ({ project: p, name: nameOf(p), open: p === (project || ''), groups: switcher(list, { project: p, current, query: q, dayStart, hit }) })).filter(x => x.groups.length);
}

// ---- pane tabs: the `home` dock group of the layout store; a resume closes the tabs the session did not have and opens the missing ones
export function paneTabs(ws: any): Array<{ id: string; props: any }> {
  const g = ws && arr(ws.groups).find(x => x.mode === 'dock' && x.zone === 'home');
  return g ? arr<string>(g.keys).filter(k => ws.wins[k]).map(k => ({ id: ws.wins[k].id, props: ws.wins[k].props == null ? null : ws.wins[k].props })) : [];
}
export function resumePlan(ws: any, target: any[]): { close: string[]; open: Array<{ id: string; props: any }> } {
  const g = ws && arr(ws.groups).find(x => x.mode === 'dock' && x.zone === 'home'), keys = g ? arr<string>(g.keys).filter(k => ws.wins[k]) : [];
  const want = new Set(arr(target).map(t => t.id)), have = new Set(keys.map(k => ws.wins[k].id));
  return { close: keys.filter(k => !want.has(ws.wins[k].id)), open: arr(target).filter(t => !have.has(t.id)).map(t => ({ id: t.id, props: t.props == null ? null : t.props })) };
}
export const sameTabs = (a: unknown, b: unknown): boolean => JSON.stringify(arr(a)) === JSON.stringify(arr(b));
