// WF-T18 (PLAN-18, UPDATE-19): a subcontractor's schedule merged into the master. Pure: no DOM, no storage; the engine is used only to build
// calendars (makeCalendar) and, in mergeImpact, to solve the CPM of the master before and after (the caller commits; engine.js is untouched).
//
// Contract
//   planSubMerge(master, sub, o) -> plan
//     master, sub: day-grid projects; o = { offset: days (sub day t is master day t + offset, from the two files' day 0), name: the file or the
//     subcontractor's name, phase?: the WBS node to file a new schedule under (default: the name) }
//     plan = { ok, error?, mode: 'update' | 'insert', phase, prefix ('' when no id clashed), project (the merged master, horizon grown), added: [master ids], renamed: [{ from, to }],
//              updated: [{ id, changes: { field: [before, after] } }], notInSub: [ids], ties: [{ from, to, why }], skippedTies: [{ from, to, why }],
//              calendars: { added: [ids], shared: [ids] }, warnings: [string] }
//     mode 'update': at least half of the subcontractor's activities are already in the master (same id and same name) (its earlier programme was merged before):
//       status, actual start / finish, remaining and original duration and name of those activities are taken from the file; its new activities
//       join the WBS node of the matched ones; master activities of that node the file no longer holds are listed, never removed.
//     mode 'insert': every activity is filed under the WBS node `phase` (the file's own WBS below it); an id the master already holds gets the
//       prefix of the name (MEP-, then MEP2- ...), so the master's ids stay unique and unchanged. Tie-in links are proposed between a file milestone
//       and a master activity with the same id or the same name (one candidate only): a milestone with no predecessor in the file follows the
//       master's (master -> file), any other one feeds it (file -> master), FS 0. A tie that would close a loop is skipped and listed.
//     Dates: actual start / finish and constraint days are moved by `offset`; a date that lands before the master's day 0 refuses the merge.
//     Calendars: one the master has by id is the master's; any other is rebuilt on the master's day grid (its week and exception days, moved).
//   mergeImpact(E, master, merged, ties) -> { before, after, ties: [{ ...tie, beforeDay, afterDay }] }   project finish days (exclusive makespan)
//     and each tie's master-side activity finish, from E.solveCPM; null fields when a CPM fails.
// Refusals: no activities, a date before day 0, or ids the master holds in update mode with nothing to change: { ok: false, error }; nothing throws.
import { cpmWithHostEngine, detachedSchedule } from './scheduleApi.ts';
import { withHorizon } from '../workspace/logic/projectEdit.ts';
import { requireAgentWasm, wasmAgentSubMerge } from '../engine/agentWasmBridge.ts';

export interface SubMergeTie {
  from: string;
  to: string;
  why: string;
}

export interface SubMergePlan {
  ok: boolean;
  error?: string;
  mode?: 'update' | 'insert';
  phase?: string;
  prefix?: string;
  project?: Record<string, any>;
  added?: string[];
  renamed?: Array<{ from: string; to: string }>;
  updated?: Array<{ id: string; changes: Record<string, [unknown, unknown]> }>;
  notInSub?: string[];
  ties?: SubMergeTie[];
  skippedTies?: SubMergeTie[];
  calendars?: { added: string[]; shared: string[] };
  warnings?: string[];
}

export interface SubMergeImpact {
  before: number | null;
  after: number | null;
  ties: Array<SubMergeTie & { at: string; beforeDay: number | null; afterDay: number | null }>;
}

const isWork = (a: Record<string, any>): boolean => a.kind !== 'WBS';
const shiftAct = (a: Record<string, any>, off: number): Record<string, any> => {
  const o: Record<string, any> = { ...a, preds: (a.preds || []).map((p: any) => ({ ...p })), req: { ...(a.req || {}) } };
  for (const k of ['actStart', 'actFinish']) if (o[k] != null) o[k] = o[k] + off;
  for (const k of ['cstr', 'cstr2']) if (o[k] && o[k].day != null) o[k] = { ...o[k], day: o[k].day + off };
  return o;
};
function calendarsFor(master: Record<string, any>, sub: Record<string, any>, used: Set<string>, off: number) {
  const out: Record<string, any> = { ...master.calendars }, added: string[] = [], shared: string[] = [], warn: string[] = [];
  const mDay0 = ((master.calendars || {})[master.defaultCal] || {}).day0 || 0, h = master.horizon || 0;
  for (const id of used) {
    const c = (sub.calendars || {})[id];
    if (!c) continue;
    if (out[id]) { shared.push(id); if (JSON.stringify([...(out[id].week || [])]) !== JSON.stringify([...(c.week || [])])) warn.push(`calendar ${id} differs in the file; the master's ${id} is used`); continue; }
    const mv = (xs: number[] | undefined) => (xs || []).map((t) => t + off).filter((t) => t >= 0);
    out[id] = { ...c, ...detachedSchedule.calendar(c.id || id, c.name || id, c.week, mDay0, h, { nonWorkDays: mv(c.exceptions), workDays: mv(c.workExceptions) }) };
    added.push(id);
  }
  return { calendars: out, added, shared, warn };
}

export function planSubMerge(master: Record<string, any>, sub: Record<string, any>, o: { offset?: number; name?: string; phase?: string } = {}): SubMergePlan {
  const off = Math.round(Number(o.offset) || 0);
  const w = requireAgentWasm(
    'planSubMerge',
    wasmAgentSubMerge<SubMergePlan>({ fn: 'plan_sub_merge', master: master ?? null, sub: sub ?? null, offset: off, name: o.name ?? null, phase: o.phase ?? null }),
  );
  if (!w.ok) return { ok: false, error: w.error || 'merge refused' };
  const S: Array<Record<string, any>> = ((sub && sub.activities) || []).filter(isWork);
  const M = new Map<string, Record<string, any>>(master.activities.map((a: any) => [a.id, a]));
  const mode = w.mode || 'insert';
  const subCal = (a: Record<string, any>): string => a.cal || sub.defaultCal;
  const cal = calendarsFor(master, sub, new Set(S.filter((a) => mode === 'insert' || !M.has(a.id)).map(subCal)), off);
  const rres = new Set((master.resources || []).map((r: any) => r.id));
  const resources = [...(master.resources || []), ...(sub.resources || []).filter((r: any) => !rres.has(r.id)).map((r: any) => ({ ...r }))];
  const warnings = [...cal.warn, ...(w.warnings || []).filter((x) => !cal.warn.includes(x))];

  if (mode === 'update') {
    const phase = w.phase === '(no WBS)' ? '' : (w.phase || '');
    const inSub = new Set(S.map((a) => a.id));
    const updMap = new Map((w.updated || []).map((u) => [u.id, u.changes]));
    const acts = master.activities.map((m: Record<string, any>) => {
      const ch = updMap.get(m.id);
      if (!ch) return m;
      const next = { ...m };
      for (const [f, [, v]] of Object.entries(ch)) { if (v == null) delete next[f]; else next[f] = v; }
      return next;
    });
    const keyOrder = ['dur', 'name', 'status', 'actStart', 'actFinish', 'remain', 'preds'];
    const updated = (w.updated || []).map((u) => {
      const ordered: Record<string, [any, any]> = {};
      for (const k of keyOrder) if (u.changes && k in u.changes) ordered[k] = u.changes[k];
      for (const k of Object.keys(u.changes || {})) if (!(k in ordered)) ordered[k] = u.changes[k];
      return { ...u, changes: ordered };
    });
    const addedActs = S.filter((a) => !M.has(a.id)).map((a) => { const s = shiftAct(a, off); return { ...s, cal: subCal(a), wbs: phase || s.wbs, preds: s.preds.filter((p: any) => M.has(p.id) || inSub.has(p.id)) }; });
    const project = withHorizon({ makeCalendar: detachedSchedule.calendar }, { ...master, calendars: cal.calendars, resources, activities: [...acts, ...addedActs] }, master);
    return { ...w, ok: true, mode, updated, calendars: { added: cal.added, shared: cal.shared }, warnings, project };
  }

  const phase = w.phase || 'Subcontract';
  const renMap = new Map((w.renamed || []).map((r) => [r.from, r.to]));
  const idOf = (id: string) => renMap.get(id) || id;
  const inS = new Set(S.map((a) => a.id));
  const addedActs = S.map((a) => { const s = shiftAct(a, off); return { ...s, id: idOf(a.id), cal: subCal(a), wbs: phase + (a.wbs ? ' / ' + a.wbs : ''), preds: s.preds.filter((p: any) => inS.has(p.id)).map((p: any) => ({ ...p, id: idOf(p.id) })) }; });
  let acts: Array<Record<string, any>> = [...master.activities.map((a: any) => ({ ...a, preds: [...(a.preds || [])] })), ...addedActs];
  for (const t of w.ties || []) {
    acts = acts.map((x) => (x.id === t.to ? { ...x, preds: [...x.preds, { id: t.from, type: 'FS', lag: 0 }] } : x));
  }
  const project = withHorizon({ makeCalendar: detachedSchedule.calendar }, { ...master, calendars: cal.calendars, resources, activities: acts }, master);
  return { ...w, ok: true, mode, calendars: { added: cal.added, shared: cal.shared }, warnings, project };
}

export function mergeImpact(engine: { solveCPM: (p: any) => any }, master: Record<string, any>, merged: Record<string, any>, ties: ReadonlyArray<SubMergeTie> = []): SubMergeImpact {
  const run = (p: any) => { try { const c = cpmWithHostEngine(engine, p); return c && c.ok ? c : null; } catch { return null; } }; // a loop or a bad file: the impact reads '—'
  const b = run(master), a = run(merged), fin = (c: any, id: string): number | null => (c && c.EF ? c.EF[id] ?? (c.F || {})[id] ?? null : null);
  const mid = (t: SubMergeTie): string => (master.activities.some((x: any) => x.id === t.to) ? t.to : t.from);
  return { before: b ? b.makespan : null, after: a ? a.makespan : null, ties: ties.map((t) => ({ ...t, at: mid(t), beforeDay: fin(b, mid(t)), afterDay: fin(a, mid(t)) })) };
}
