// U08 multi-version work: the difference behind a finish shift, and bringing activities / resources from another version.
// Pure model, no React and no DOM (node-tested in scripts/test-ws-u08-bring.mjs). Ported from ws-align/w3b docTabs.js.
//   sideDiff(cur, ref)              per activity start and finish in both versions, shifts in working days, critical or not, the causes
//   bringActivities / bringResource / missingResources   a plan { ok, edited, label, ... } for api.commit (never a write into the open project)
import { prep, finishActivity, finishIso, startIso, wdDiff, daysBetweenIso, tfWd } from '../../analysis/forensics/rev.ts';
import { matchActivities } from '../../analysis/forensics/diff.ts';

export interface VersionSideInput {
  label: string;
  project: any;
  startDate: string;
  dataDate?: string;
}

export interface SideDiffRow {
  id: string;
  refId?: string;
  name: string;
  cur: { s: string; f: string } | null;
  ref: { s: string; f: string } | null;
  dStart: number;
  dFinish: number;
  moved: boolean;
  critical: boolean;
  only: 'cur' | 'ref' | null;
}

export interface SideDiffResult {
  rows: SideDiffRow[];
  moved: SideDiffRow[];
  causes: Array<{ id: string; name: string; from: number; to: number }>;
  counts: { critical: number; noncritical: number; only: number };
  finishCur: string | null;
  finishRef: string | null;
  finishDeltaWd: number;
  durCur: number;
  durRef: number;
  dataDateDeltaDays: number;
  labels: { cur: string; ref: string };
}

export type BringActivitiesResult =
  | { ok: false; reason: 'viewer' | 'none' | 'missing' }
  | { ok: true; added: string[]; droppedLinks: number; resources: string[]; edited: any; label: string };

export type BringResourceResult =
  | { ok: false; reason: 'viewer' | 'missing' | 'exists' }
  | { ok: true; edited: any; label: string };

// ---------------------------------------------------------------- the difference behind a finish shift
// cur / ref = { label, project, startDate (day 0), dataDate? }. Rows: every activity of the current version (matched by id, then by name and WBS) with both spans and the
// shifts in working days on the current calendar, then the activities only the reference has (only: 'ref'). `causes` = matched activities whose duration changed.
export function sideDiff(cur: VersionSideInput, ref: VersionSideInput): SideDiffResult {
  const Up = prep({ label: cur.label, project: cur.project, startDate: cur.startDate }), Rp = prep({ label: ref.label, project: ref.project, startDate: ref.startDate });
  const m = matchActivities(Rp, Up), refOf = new Map<string, string>(m.pairs.map(([x, y]: [string, string]) => [y, x]));
  const span = (P: any, id: string): { s: string; f: string } | null => { const s = startIso(P, id), f = finishIso(P, id); return s && f ? { s, f } : null; };
  const rows: SideDiffRow[] = [], causes: Array<{ id: string; name: string; from: number; to: number }> = [];
  for (const a of Up.project.activities) {
    const rid = refOf.get(a.id), c = span(Up, a.id);
    if (rid == null) { rows.push({ id: a.id, name: a.name, cur: c, ref: null, dStart: 0, dFinish: 0, moved: false, critical: tfWd(Up, a.id) === 0, only: 'cur' }); continue; }
    const r = span(Rp, rid), ra = Rp.byId.get(rid);
    const dStart = (c && r ? wdDiff(Up, r.s, c.s, a.cal) : 0) ?? 0, dFinish = (c && r ? wdDiff(Up, r.f, c.f, a.cal) : 0) ?? 0;
    rows.push({ id: a.id, refId: rid, name: a.name, cur: c, ref: r, dStart, dFinish, moved: dStart !== 0 || dFinish !== 0, critical: tfWd(Up, a.id) === 0, only: null });
    if (ra && ra.dur !== a.dur) causes.push({ id: a.id, name: a.name, from: ra.dur, to: a.dur });
  }
  for (const id of m.deleted) { const a = Rp.byId.get(id); rows.push({ id, name: a.name, cur: null, ref: span(Rp, id), dStart: 0, dFinish: 0, moved: false, critical: false, only: 'ref' }); }
  const moved = rows.filter(r => r.moved);
  const fc = finishActivity(Up), fr = finishActivity(Rp), finCur = fc ? finishIso(Up, fc) : null, finRef = fr ? finishIso(Rp, fr) : null;
  const dur = (P: any, fin: string | null): number => (fin ? (wdDiff(P, P.startDate, fin) ?? 0) + 1 : 0);
  const crit = moved.filter(r => r.critical).length;
  return {
    rows, moved, causes, counts: { critical: crit, noncritical: moved.length - crit, only: rows.filter(r => r.only).length },
    finishCur: finCur, finishRef: finRef, finishDeltaWd: finCur && finRef ? (wdDiff(Up, finRef, finCur) ?? 0) : 0, durCur: dur(Up, finCur), durRef: dur(Rp, finRef),
    dataDateDeltaDays: daysBetweenIso(ref.dataDate || ref.startDate, cur.dataDate || cur.startDate), labels: { cur: cur.label, ref: ref.label },
  };
}

// ---------------------------------------------------------------- bring work across (one api.commit = one undo step)
const fresh = (id: string, taken: Set<string>): string => { for (let n = 2; ; n++) { const c = id + '-' + n; if (!taken.has(c)) return c; } };

/** Copy activities of `source` into `target`. A free id is kept, a taken one gets 'A7-2'; links inside the brought set follow the new ids, links to activities the target has are kept,
 *  the rest are dropped (counted); the resources they use are added when the target lacks them. Progress is not carried (a brought activity is not started). */
export function bringActivities(target: any, source: any, ids: string[] | null | undefined, o: { role?: string; sourceLabel?: string } = {}): BringActivitiesResult {
  if (o.role === 'viewer') return { ok: false, reason: 'viewer' };
  if (!ids || !ids.length) return { ok: false, reason: 'none' };
  const src = new Map<string, any>(source.activities.map((a: any) => [a.id, a]));
  if (ids.some(i => !src.has(i))) return { ok: false, reason: 'missing' };
  const pick = source.activities.filter((a: any) => ids.includes(a.id));
  const taken = new Set<string>(target.activities.map((a: any) => a.id)), map = new Map<string, string>();
  for (const a of pick) { const id = taken.has(a.id) ? fresh(a.id, taken) : a.id; taken.add(id); map.set(a.id, id); }
  const have = new Set<string>(target.activities.map((a: any) => a.id)), resIds = new Set<string>((target.resources || []).map((r: any) => r.id)), addRes: any[] = [];
  let dropped = 0;
  const made = pick.map((a: any) => {
    const { status: _st, actStart: _as, actFinish: _af, remain: _rm, p6: _p6, ...rest } = a;
    const req: Record<string, any> = {};
    for (const [k, n] of Object.entries(a.req || {})) {
      req[k] = n;
      if (!resIds.has(k)) { const r = (source.resources || []).find((x: any) => x.id === k); if (r) { addRes.push({ ...r }); resIds.add(k); } }
    }
    const preds: any[] = [];
    for (const p of a.preds || []) {
      if (map.has(p.id)) preds.push({ ...p, id: map.get(p.id) });
      else if (have.has(p.id)) preds.push({ ...p });
      else dropped++;
    }
    return { ...rest, id: map.get(a.id)!, req, preds, cal: (target.calendars || {})[a.cal] ? a.cal : target.defaultCal };
  });
  const added = made.map((a: any) => a.id), from = o.sourceLabel ? ' from ' + o.sourceLabel : '';
  return {
    ok: true, added, droppedLinks: dropped, resources: addRes.map(r => r.id),
    edited: { ...target, resources: [...(target.resources || []), ...addRes], activities: [...target.activities, ...made] },
    label: 'Bring ' + added.length + (added.length === 1 ? ' activity' : ' activities') + from,
  };
}

export const missingResources = (target: any, source: any): any[] => {
  const have = new Set<string>((target.resources || []).map((r: any) => r.id));
  return (source.resources || []).filter((r: any) => !have.has(r.id));
};

export function bringResource(target: any, source: any, rid: string, o: { role?: string; sourceLabel?: string } = {}): BringResourceResult {
  if (o.role === 'viewer') return { ok: false, reason: 'viewer' };
  const r = (source.resources || []).find((x: any) => x.id === rid);
  if (!r) return { ok: false, reason: 'missing' };
  if ((target.resources || []).some((x: any) => x.id === rid)) return { ok: false, reason: 'exists' };
  return { ok: true, edited: { ...target, resources: [...(target.resources || []), { ...r }] }, label: 'Bring resource ' + rid + (o.sourceLabel ? ' from ' + o.sourceLabel : '') };
}
