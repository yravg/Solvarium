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
import { makeCalendar } from '../engine/engine.js';
import { withHorizon } from '../workspace/logic/projectEdit.js';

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
const norm = (s: unknown): string => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const shiftAct = (a: Record<string, any>, off: number): Record<string, any> => {
  const o: Record<string, any> = { ...a, preds: (a.preds || []).map((p: any) => ({ ...p })), req: { ...(a.req || {}) } };
  for (const k of ['actStart', 'actFinish']) if (o[k] != null) o[k] = o[k] + off;
  for (const k of ['cstr', 'cstr2']) if (o[k] && o[k].day != null) o[k] = { ...o[k], day: o[k].day + off };
  return o;
};
const minDay = (a: Record<string, any>): number => Math.min(...[a.actStart, a.actFinish, a.cstr && a.cstr.day, a.cstr2 && a.cstr2.day].filter((v): v is number => v != null), Infinity);
function prefixOf(name: string, taken: Set<string>): string {
  const base = (String(name || '').match(/[A-Za-z][A-Za-z0-9]*/) || ['SUB'])[0].slice(0, 6).toUpperCase();
  for (let k = 1; ; k++) { const p = base + (k > 1 ? k : '') + '-'; if (![...taken].some((id) => id.startsWith(p))) return p; }
}
function closesLoop(acts: ReadonlyArray<Record<string, any>>, from: string, to: string): boolean { // would from -> to close a loop: is `from` reachable from `to` along successor links?
  const succ = new Map<string, string[]>();
  for (const a of acts) for (const p of a.preds || []) { if (!succ.has(p.id)) succ.set(p.id, []); succ.get(p.id)!.push(a.id); }
  const seen = new Set<string>([to]), stack = [to];
  while (stack.length) { const x = stack.pop()!; if (x === from) return true; for (const y of succ.get(x) || []) if (!seen.has(y)) { seen.add(y); stack.push(y); } }
  return false;
}
function calendarsFor(master: Record<string, any>, sub: Record<string, any>, used: Set<string>, off: number) {
  const out: Record<string, any> = { ...master.calendars }, added: string[] = [], shared: string[] = [], warn: string[] = [];
  const mDay0 = ((master.calendars || {})[master.defaultCal] || {}).day0 || 0, h = master.horizon || 0;
  for (const id of used) {
    const c = (sub.calendars || {})[id];
    if (!c) continue;
    if (out[id]) { shared.push(id); if (JSON.stringify([...(out[id].week || [])]) !== JSON.stringify([...(c.week || [])])) warn.push(`calendar ${id} differs in the file; the master's ${id} is used`); continue; }
    const mv = (xs: number[] | undefined) => (xs || []).map((t) => t + off).filter((t) => t >= 0);
    out[id] = { ...c, ...makeCalendar(c.id || id, c.name || id, c.week, mDay0, h, { nonWorkDays: mv(c.exceptions), workDays: mv(c.workExceptions) }) };
    added.push(id);
  }
  return { calendars: out, added, shared, warn };
}

export function planSubMerge(master: Record<string, any>, sub: Record<string, any>, o: { offset?: number; name?: string; phase?: string } = {}): SubMergePlan {
  const fail = (error: string): SubMergePlan => ({ ok: false, error });
  const S: Array<Record<string, any>> = ((sub && sub.activities) || []).filter(isWork);
  if (!S.length) return fail('the file has no activities');
  if (!master || !(master.activities || []).length) return fail('no master schedule is open');
  const off = Math.round(Number(o.offset) || 0), name = String(o.name || sub.name || 'Subcontract').replace(/\.[^.]+$/, '');
  const early = S.find((a) => minDay(a) + off < 0);
  if (early) return fail(`${early.id} has a date before the master's start (day 0); open the file on its own, or move the master's start first`);
  const M = new Map<string, Record<string, any>>(master.activities.map((a: any) => [a.id, a])), warnings: string[] = [];
  const matched = S.filter((a) => M.has(a.id) && norm(M.get(a.id)!.name) === norm(a.name)), mode: 'update' | 'insert' = matched.length && matched.length * 2 >= S.length ? 'update' : 'insert';
  const subCal = (a: Record<string, any>): string => a.cal || sub.defaultCal;
  const cal = calendarsFor(master, sub, new Set(S.filter((a) => mode === 'insert' || !M.has(a.id)).map(subCal)), off);
  warnings.push(...cal.warn);
  const rres = new Set((master.resources || []).map((r: any) => r.id)), resources = [...(master.resources || []), ...(sub.resources || []).filter((r: any) => !rres.has(r.id)).map((r: any) => ({ ...r }))];
  const base = { ok: true, mode, calendars: { added: cal.added, shared: cal.shared }, warnings, renamed: [] as Array<{ from: string; to: string }>, updated: [] as Array<{ id: string; changes: Record<string, [unknown, unknown]> }>, notInSub: [] as string[], ties: [] as SubMergeTie[], skippedTies: [] as SubMergeTie[] };

  if (mode === 'update') {
    const count = new Map<string, number>();
    for (const a of matched) { const w = M.get(a.id)!.wbs || ''; count.set(w, (count.get(w) || 0) + 1); }
    const phase = [...count].sort((x, y) => y[1] - x[1])[0][0];
    const top = phase.split(' / ')[0], inSub = new Set(S.map((a) => a.id));
    const F = ['status', 'actStart', 'actFinish', 'remain', 'dur', 'name'], updated: Array<{ id: string; changes: Record<string, [unknown, unknown]> }> = [];
    const acts = master.activities.map((m: Record<string, any>) => {
      const s0 = inSub.has(m.id) ? S.find((a) => a.id === m.id) : null;
      if (!s0) return m;
      const s = shiftAct(s0, off), next = { ...m }, changes: Record<string, [unknown, unknown]> = {};
      for (const f of F) {
        const b = m[f] ?? null, v = s[f] ?? null;
        if (f === 'status' ? (b || 'NotStart') !== (v || 'NotStart') : String(b) !== String(v)) { changes[f] = [b, v]; if (v == null) delete next[f]; else next[f] = v; }
      }
      if (Object.keys(changes).length) updated.push({ id: m.id, changes });
      return next;
    });
    const added: Array<Record<string, any>> = S.filter((a) => !M.has(a.id)).map((a) => { const s = shiftAct(a, off); return { ...s, cal: subCal(a), wbs: phase || s.wbs, preds: s.preds.filter((p: any) => M.has(p.id) || inSub.has(p.id)) }; });
    const notInSub = master.activities.filter((a: any) => isWork(a) && top && (a.wbs === phase || String(a.wbs || '').startsWith(top + ' / ') || a.wbs === top) && !inSub.has(a.id)).map((a: any) => a.id as string);
    if (!updated.length && !added.length) return fail(`every activity of ${name} already matches the master (${matched.length} ids); nothing to merge`);
    const project = withHorizon({ makeCalendar }, { ...master, calendars: cal.calendars, resources, activities: [...acts, ...added] }, master);
    return { ...base, phase: phase || '(no WBS)', project, added: added.map((a) => a.id), updated, notInSub };
  }

  const phase = String(o.phase || name).trim() || 'Subcontract';
  const taken = new Set<string>(M.keys()), clash = S.some((a) => taken.has(a.id)), pre = clash ? prefixOf(sub.name || name, taken) : ''; // the file's own project name first (MEP_SUBCONTRACT -> MEP-)
  const idOf = new Map<string, string>(S.map((a) => [a.id, taken.has(pre + a.id) ? pre + a.id + '-2' : pre + a.id]));
  const renamed = clash ? S.map((a) => ({ from: a.id as string, to: idOf.get(a.id)! })) : [];
  const inS = new Set(S.map((a) => a.id));
  const added = S.map((a) => { const s = shiftAct(a, off); return { ...s, id: idOf.get(a.id)!, cal: subCal(a), wbs: phase + (a.wbs ? ' / ' + a.wbs : ''), preds: s.preds.filter((p: any) => inS.has(p.id)).map((p: any) => ({ ...p, id: idOf.get(p.id)! })) }; });
  let acts: Array<Record<string, any>> = [...master.activities.map((a: any) => ({ ...a, preds: [...(a.preds || [])] })), ...added];
  // tie-in links: a file milestone and a master activity with the same id or name (exactly one candidate)
  const byName = new Map<string, Record<string, any> | null>();
  for (const m of master.activities) if (isWork(m)) { const k = norm(m.name); if (!k) continue; byName.set(k, byName.has(k) ? null : m); }
  const ties: SubMergeTie[] = [], skipped: SubMergeTie[] = [];
  for (const a of S.filter((x) => !(x.dur > 0))) {
    const m = M.get(a.id) && !(M.get(a.id)!.dur > 0) ? M.get(a.id)! : byName.get(norm(a.name)) || null;
    if (!m) continue;
    const why = M.get(a.id) === m ? `same milestone id ${a.id}` : `same name "${m.name}"`;
    const into = !(a.preds || []).some((p: any) => inS.has(p.id)), from = into ? m.id : idOf.get(a.id)!, to = into ? idOf.get(a.id)! : m.id;
    if (closesLoop(acts, from, to)) { skipped.push({ from, to, why: why + ' (would close a loop)' }); continue; }
    acts = acts.map((x) => (x.id === to ? { ...x, preds: [...x.preds, { id: from, type: 'FS', lag: 0 }] } : x));
    ties.push({ from, to, why });
  }
  const project = withHorizon({ makeCalendar }, { ...master, calendars: cal.calendars, resources, activities: acts }, master);
  return { ...base, phase, project, prefix: pre, added: added.map((a) => a.id), renamed, ties, skippedTies: skipped };
}

export function mergeImpact(E: { solveCPM: (p: any) => any }, master: Record<string, any>, merged: Record<string, any>, ties: ReadonlyArray<SubMergeTie> = []): SubMergeImpact {
  const run = (p: any) => { try { const c = E.solveCPM(p); return c && c.ok ? c : null; } catch { return null; } }; // a loop or a bad file: the impact reads '—'
  const b = run(master), a = run(merged), fin = (c: any, id: string): number | null => (c && c.EF ? c.EF[id] ?? (c.F || {})[id] ?? null : null);
  const mid = (t: SubMergeTie): string => (master.activities.some((x: any) => x.id === t.to) ? t.to : t.from);
  return { before: b ? b.makespan : null, after: a ? a.makespan : null, ties: ties.map((t) => ({ ...t, at: mid(t), beforeDay: fin(b, mid(t)), afterDay: fin(a, mid(t)) })) };
}
