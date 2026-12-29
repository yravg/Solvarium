// PLG-002 row (docs/roadmap/cpa.md, owner approved 2026-11-03): the two edit kinds an extension may propose besides the six field edits.
//   insert_activity  { activityId: new id, after: { name, dur, preds?, succs?, cal?, wbs? } }   links { id, type FS|SS|FF|SF, lag }
//   progress         { activityId, after: { pct?, actStart?, actFinish? } }                       dates YYYY-MM-DD, the change set's asOf is the data date
// extChange checks a change set against the open project and returns the structural proposal Accept applies; applyExt applies it again on the
// project as it is at Accept (one undo step through the normal Accept path). Pure: nothing is mutated.
import { statusUpdate } from '../analysis/progress/status.ts';

export interface ExtInsertSpec {
  id: string;
  name: string;
  dur: number;
  preds: Array<{ id: string; type: string; lag: number }>;
  succs: Array<{ id: string; type: string; lag: number }>;
  cal?: string;
  wbs?: string;
}

export interface ExtStructuralProposal {
  type: 'ext';
  inserts: ExtInsertSpec[];
  progress?: { statusDay: number; rows: Array<Record<string, any>> };
}

export type ExtChangeResult =
  | { ok: true; structural: ExtStructuralProposal; rows: Array<Record<string, any>> }
  | { ok: false; error: string };

export const EXT_FIELDS = ['insert_activity', 'progress'];
export const EXT_LIMITS = { inserts: 50, links: 200, rows: 500, dur: 3650, lag: 3650 };
const LINK_TYPES = ['FS', 'SS', 'FF', 'SF'];
const ID_RE = /^[A-Za-z0-9._-]{1,40}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const isInt = (n: unknown, lo: number, hi: number): n is number => Number.isInteger(n) && (n as number) >= lo && (n as number) <= hi;

/** cs { label, edits, asOf? } -> { ok: true, structural, rows } | { ok: false, error }. dayOf(iso) -> day index on the project grid. */
export function extChange(project: any, cs: { label?: string; edits: any[]; asOf?: string }, { dayOf, solve }: { dayOf: (iso: string) => number | null; solve: (p: any) => any }): ExtChangeResult {
  const bad = (error: string): ExtChangeResult => ({ ok: false, error });
  const byId = new Map<string, any>(project.activities.map((a: any) => [a.id, a]));
  const ins = cs.edits.filter((e) => e && e.field === 'insert_activity'), prog = cs.edits.filter((e) => e && e.field === 'progress');
  if (ins.length + prog.length !== cs.edits.length) return bad('insert_activity and progress edits cannot be mixed with field edits in one change set');
  if (ins.length > EXT_LIMITS.inserts) return bad('at most ' + EXT_LIMITS.inserts + ' activities per proposal');
  if (prog.length > EXT_LIMITS.rows) return bad('at most ' + EXT_LIMITS.rows + ' progress rows per proposal');
  const newIds = new Set<string>();
  for (const e of ins) {
    if (typeof e.activityId !== 'string' || !ID_RE.test(e.activityId)) return bad('a new activity id is 1-40 letters, digits, . _ or -');
    if (byId.has(e.activityId) || newIds.has(e.activityId)) return bad('activity ' + e.activityId + ' already exists');
    newIds.add(e.activityId);
  }
  let links = 0;
  const linkList = (list: any, self: string): Array<{ id: string; type: string; lag: number }> => {
    if (list == null) return [];
    if (!Array.isArray(list)) throw 'preds and succs are lists';
    return list.map((l) => {
      if (!l || typeof l.id !== 'string' || !(byId.has(l.id) || newIds.has(l.id))) throw 'link to an unknown activity ' + (l && l.id);
      if (l.id === self) throw 'an activity cannot link to itself';
      const type = l.type == null ? 'FS' : l.type, lag = l.lag == null ? 0 : l.lag;
      if (!LINK_TYPES.includes(type)) throw 'a link type is FS, SS, FF or SF';
      if (!isInt(lag, -EXT_LIMITS.lag, EXT_LIMITS.lag)) throw 'a lag is a whole number of working days';
      links++;
      return { id: l.id, type, lag };
    });
  };
  const inserts: ExtInsertSpec[] = [];
  try {
    for (const e of ins) {
      const x = e.after || {};
      if (typeof x.name !== 'string' || !x.name.trim() || x.name.length > 120) throw 'a new activity needs a name (at most 120 characters)';
      if (!isInt(x.dur, 0, EXT_LIMITS.dur)) throw 'a duration is a whole number of working days, 0 to ' + EXT_LIMITS.dur;
      if (x.cal != null && !(project.calendars && Object.hasOwn(project.calendars, x.cal))) throw 'no calendar ' + x.cal;
      inserts.push({ id: e.activityId, name: x.name.trim(), dur: x.dur, preds: linkList(x.preds, e.activityId), succs: linkList(x.succs, e.activityId),
        ...(x.cal != null ? { cal: x.cal } : {}), ...(typeof x.wbs === 'string' ? { wbs: x.wbs.slice(0, 120) } : {}) });
    }
  } catch (msg) { return bad(String(msg)); }
  if (links > EXT_LIMITS.links) return bad('at most ' + EXT_LIMITS.links + ' links per proposal');

  let progress: { statusDay: number; rows: Array<Record<string, any>> } | null = null;
  if (prog.length) {
    const sd = cs.asOf != null && ISO_RE.test(String(cs.asOf)) ? dayOf(cs.asOf) : null;
    if (sd == null || sd < 0) return bad('a progress change set needs asOf, the data date (YYYY-MM-DD, on or after the project start)');
    const rows: Array<Record<string, any>> = [], seen = new Set<string>();
    for (const e of prog) {
      const a = byId.get(e.activityId), x = e.after || {};
      if (!a) return bad('no activity ' + e.activityId);
      if (seen.has(a.id)) return bad(a.id + ' is reported twice');
      seen.add(a.id);
      if (a.status === 'Complete') return bad(a.id + ' is complete: its progress is locked');
      const row: Record<string, any> = { id: a.id };
      if (x.pct != null) { if (!(typeof x.pct === 'number' && x.pct >= 0 && x.pct <= 100)) return bad('percent complete is 0 to 100'); row.pct = x.pct; }
      for (const [k, off] of [['actStart', 0], ['actFinish', 1]] as const) {
        if (x[k] == null) continue;
        const d = ISO_RE.test(String(x[k])) ? dayOf(x[k]) : null;
        if (d == null) return bad(k + ' is YYYY-MM-DD');
        if (d > sd) return bad(a.id + ' ' + k + ' is after the data date ' + cs.asOf);
        row[k] = d + off; // finish is exclusive on the day grid
      }
      if (row.actStart != null && row.actFinish != null && row.actFinish <= row.actStart) return bad(a.id + ' finishes before it starts');
      if (Object.keys(row).length === 1) return bad(a.id + ': give pct, actStart or actFinish');
      rows.push(row);
    }
    progress = { statusDay: sd, rows };
    const u: any = statusUpdate(applyExt(project, { type: 'ext', inserts }), rows, { mode: 'partial', statusDay: sd });
    if (!u.ok) return bad(u.error);
    if (u.refused.length) return bad(u.refused.map((r: any) => r.row.id + ': ' + r.reason).join('; '));
  }
  const structural: ExtStructuralProposal = { type: 'ext', inserts, ...(progress ? { progress } : {}) };
  const c = solve(applyExt(project, structural));
  if (!c || !c.ok) return bad('the change does not solve: ' + ((c && c.error) || 'a logic loop'));
  const rows = [
    ...inserts.map((n) => ({ key: 'n' + n.id, activityId: n.id, name: n.id + ' ' + n.name, field: 'new activity', before: '', after: n.dur + 'd' + (n.preds.length ? ' after ' + n.preds.map((p) => p.id).join(', ') : '') })),
    ...(progress ? progress.rows.map((r) => ({ key: 'p' + r.id, activityId: r.id, name: r.id + ' ' + (byId.get(r.id)?.name || ''), field: 'progress', before: '',
      after: [r.pct != null ? r.pct + ' %' : '', r.actFinish != null ? 'finished' : r.actStart != null ? 'started' : ''].filter(Boolean).join(', ') })) : []),
  ];
  return { ok: true, structural, rows };
}

/** Apply a structural { type: 'ext' } proposal: inserts first (new activities at the end, successor links added), then progress (partial mode). */
export function applyExt(project: any, s: ExtStructuralProposal): any {
  const acts = project.activities.map((a: any) => ({ ...a, preds: (a.preds || []).map((p: any) => ({ ...p })) }));
  const byId = new Map<string, any>(acts.map((a: any) => [a.id, a])), newIds = new Set<string>((s.inserts || []).map((n) => n.id));
  for (const n of s.inserts || []) {
    if (byId.has(n.id)) continue; // the id was taken meanwhile: that insert is skipped, never overwrites an activity
    const neu = { id: n.id, name: n.name, dur: n.dur, preds: n.preds.filter((p) => byId.has(p.id) || newIds.has(p.id)).map((p) => ({ ...p })),
      req: {}, crash: null, cal: n.cal || project.defaultCal, wbs: n.wbs || '', codes: [] };
    acts.push(neu); byId.set(neu.id, neu);
  }
  for (const n of s.inserts || []) for (const l of n.succs || []) {
    const t = byId.get(l.id);
    if (t && !t.preds.some((p: any) => p.id === n.id)) t.preds.push({ id: n.id, type: l.type, lag: l.lag });
  }
  const p = { ...project, activities: acts };
  if (!s.progress || !s.progress.rows.length) return p;
  const u: any = statusUpdate(p, s.progress.rows, { mode: 'partial', statusDay: s.progress.statusDay });
  return u.ok ? u.project : p;
}
