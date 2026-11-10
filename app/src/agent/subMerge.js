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

const isWork = (a) => a.kind !== 'WBS';
const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const shiftAct = (a, off) => {
  const o = { ...a, preds: (a.preds || []).map(p => ({ ...p })), req: { ...(a.req || {}) } };
  for (const k of ['actStart', 'actFinish']) if (o[k] != null) o[k] = o[k] + off;
  for (const k of ['cstr', 'cstr2']) if (o[k] && o[k].day != null) o[k] = { ...o[k], day: o[k].day + off };
  return o;
};
const minDay = (a) => Math.min(...[a.actStart, a.actFinish, a.cstr && a.cstr.day, a.cstr2 && a.cstr2.day].filter(v => v != null), Infinity);
function prefixOf(name, taken) {
  const base = (String(name || '').match(/[A-Za-z][A-Za-z0-9]*/) || ['SUB'])[0].slice(0, 6).toUpperCase();
  for (let k = 1; ; k++) { const p = base + (k > 1 ? k : '') + '-'; if (![...taken].some(id => id.startsWith(p))) return p; }
}
function closesLoop(acts, from, to) { // would from -> to close a loop: is `from` reachable from `to` along successor links?
  const succ = new Map();
  for (const a of acts) for (const p of a.preds || []) { if (!succ.has(p.id)) succ.set(p.id, []); succ.get(p.id).push(a.id); }
  const seen = new Set([to]), stack = [to];
  while (stack.length) { const x = stack.pop(); if (x === from) return true; for (const y of succ.get(x) || []) if (!seen.has(y)) { seen.add(y); stack.push(y); } }
  return false;
}
function calendarsFor(master, sub, used, off) {
  const out = { ...master.calendars }, added = [], shared = [], warn = [];
  const mDay0 = ((master.calendars || {})[master.defaultCal] || {}).day0 || 0, h = master.horizon || 0;
  for (const id of used) {
    const c = (sub.calendars || {})[id];
    if (!c) continue;
    if (out[id]) { shared.push(id); if (JSON.stringify([...(out[id].week || [])]) !== JSON.stringify([...(c.week || [])])) warn.push(`calendar ${id} differs in the file; the master's ${id} is used`); continue; }
    const mv = (xs) => (xs || []).map(t => t + off).filter(t => t >= 0);
    out[id] = { ...c, ...makeCalendar(c.id || id, c.name || id, c.week, mDay0, h, { nonWorkDays: mv(c.exceptions), workDays: mv(c.workExceptions) }) };
    added.push(id);
  }
  return { calendars: out, added, shared, warn };
}

export function planSubMerge(master, sub, o = {}) {
  const fail = (error) => ({ ok: false, error });
  const S = (sub && sub.activities || []).filter(isWork);
  if (!S.length) return fail('the file has no activities');
  if (!master || !(master.activities || []).length) return fail('no master schedule is open');
  const off = Math.round(+o.offset || 0), name = String(o.name || sub.name || 'Subcontract').replace(/\.[^.]+$/, '');
  const early = S.find(a => minDay(a) + off < 0);
  if (early) return fail(`${early.id} has a date before the master's start (day 0); open the file on its own, or move the master's start first`);
  const M = new Map(master.activities.map(a => [a.id, a])), warnings = [];
  const matched = S.filter(a => M.has(a.id) && norm(M.get(a.id).name) === norm(a.name)), mode = matched.length && matched.length * 2 >= S.length ? 'update' : 'insert';
  const subCal = (a) => a.cal || sub.defaultCal;
  const cal = calendarsFor(master, sub, new Set(S.filter(a => mode === 'insert' || !M.has(a.id)).map(subCal)), off);
  warnings.push(...cal.warn);
  const rres = new Set((master.resources || []).map(r => r.id)), resources = [...(master.resources || []), ...(sub.resources || []).filter(r => !rres.has(r.id)).map(r => ({ ...r }))];
  const base = { ok: true, mode, calendars: { added: cal.added, shared: cal.shared }, warnings, renamed: [], updated: [], notInSub: [], ties: [], skippedTies: [] };

  if (mode === 'update') {
    const count = new Map(); for (const a of matched) { const w = M.get(a.id).wbs || ''; count.set(w, (count.get(w) || 0) + 1); }
    const phase = [...count].sort((x, y) => y[1] - x[1])[0][0];
    const top = phase.split(' / ')[0], inSub = new Set(S.map(a => a.id));
    const F = ['status', 'actStart', 'actFinish', 'remain', 'dur', 'name'], updated = [];
    const acts = master.activities.map(m => {
      const s0 = inSub.has(m.id) ? S.find(a => a.id === m.id) : null;
      if (!s0) return m;
      const s = shiftAct(s0, off), next = { ...m }, changes = {};
      for (const f of F) {
        const b = m[f] ?? null, v = s[f] ?? null;
        if (f === 'status' ? (b || 'NotStart') !== (v || 'NotStart') : String(b) !== String(v)) { changes[f] = [b, v]; if (v == null) delete next[f]; else next[f] = v; }
      }
      if (Object.keys(changes).length) updated.push({ id: m.id, changes });
      return next;
    });
    const added = S.filter(a => !M.has(a.id)).map(a => { const s = shiftAct(a, off); return { ...s, cal: subCal(a), wbs: phase || s.wbs, preds: s.preds.filter(p => M.has(p.id) || inSub.has(p.id)) }; });
    const notInSub = master.activities.filter(a => isWork(a) && top && (a.wbs === phase || String(a.wbs || '').startsWith(top + ' / ') || a.wbs === top) && !inSub.has(a.id)).map(a => a.id);
    if (!updated.length && !added.length) return fail(`every activity of ${name} already matches the master (${matched.length} ids); nothing to merge`);
    const project = withHorizon({ makeCalendar }, { ...master, calendars: cal.calendars, resources, activities: [...acts, ...added] }, master);
    return { ...base, phase: phase || '(no WBS)', project, added: added.map(a => a.id), updated, notInSub };
  }

  const phase = String(o.phase || name).trim() || 'Subcontract';
  const taken = new Set(M.keys()), clash = S.some(a => taken.has(a.id)), pre = clash ? prefixOf(sub.name || name, taken) : ''; // the file's own project name first (MEP_SUBCONTRACT -> MEP-)
  const idOf = new Map(S.map(a => [a.id, taken.has(pre + a.id) ? pre + a.id + '-2' : pre + a.id]));
  const renamed = clash ? S.map(a => ({ from: a.id, to: idOf.get(a.id) })) : [];
  const inS = new Set(S.map(a => a.id));
  const added = S.map(a => { const s = shiftAct(a, off); return { ...s, id: idOf.get(a.id), cal: subCal(a), wbs: phase + (a.wbs ? ' / ' + a.wbs : ''), preds: s.preds.filter(p => inS.has(p.id)).map(p => ({ ...p, id: idOf.get(p.id) })) }; });
  let acts = [...master.activities.map(a => ({ ...a, preds: [...(a.preds || [])] })), ...added];
  // tie-in links: a file milestone and a master activity with the same id or name (exactly one candidate)
  const byName = new Map(); for (const m of master.activities) if (isWork(m)) { const k = norm(m.name); if (!k) continue; byName.set(k, byName.has(k) ? null : m); }
  const ties = [], skipped = [];
  for (const a of S.filter(x => !(x.dur > 0))) {
    const m = M.get(a.id) && !(M.get(a.id).dur > 0) ? M.get(a.id) : byName.get(norm(a.name)) || null;
    if (!m) continue;
    const why = M.get(a.id) === m ? `same milestone id ${a.id}` : `same name "${m.name}"`;
    const into = !(a.preds || []).some(p => inS.has(p.id)), from = into ? m.id : idOf.get(a.id), to = into ? idOf.get(a.id) : m.id;
    if (closesLoop(acts, from, to)) { skipped.push({ from, to, why: why + ' (would close a loop)' }); continue; }
    acts = acts.map(x => (x.id === to ? { ...x, preds: [...x.preds, { id: from, type: 'FS', lag: 0 }] } : x));
    ties.push({ from, to, why });
  }
  const project = withHorizon({ makeCalendar }, { ...master, calendars: cal.calendars, resources, activities: acts }, master);
  return { ...base, phase, project, prefix: pre, added: added.map(a => a.id), renamed, ties, skippedTies: skipped };
}

export function mergeImpact(E, master, merged, ties = []) {
  const run = (p) => { try { const c = E.solveCPM(p); return c && c.ok ? c : null; } catch (e) { return null; } }; // a loop or a bad file: the impact reads '—'
  const b = run(master), a = run(merged), fin = (c, id) => (c && c.EF ? c.EF[id] ?? (c.F || {})[id] ?? null : null);
  const mid = (t) => (master.activities.some(x => x.id === t.to) ? t.to : t.from);
  return { before: b ? b.makespan : null, after: a ? a.makespan : null, ties: ties.map(t => ({ ...t, at: mid(t), beforeDay: fin(b, mid(t)), afterDay: fin(a, mid(t)) })) };
}
