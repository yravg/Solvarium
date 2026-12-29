// Periodic update cycle (Skedy C1): compare one status update with the last one and with the baseline, and explain the period in plain
// planner English. Pure, no I/O, no model call. A version = { label, project (engine project), startDate }. Days are working days on the
// activity's own calendar (forensics/rev.js); the numbers come from the engine CPM, nothing is re-estimated here.
import { prep, finishActivity, finishIso, startIso, tfWd, wdDiff, dataDateIso, dayIso, daysBetweenIso, isLOE, isDone, dmy } from '../../analysis/forensics/rev.ts';

export type UpdateCadence = 'weekly' | 'monthly';

export interface UpdateFinishSummary {
  baseline: string;
  previous: string;
  current: string;
  movePrev: number;
  moveBase: number;
}

export interface FloatErosionItem {
  name: string;
  from: number;
  to: number;
}

export interface UpdateProgressSummary {
  planPct: number | null;
  actualPct: number | null;
}

export interface PeriodUpdateResult {
  [k: string]: unknown;
  dataDate: string;
  finish: UpdateFinishSummary;
  critical: { added: string[]; dropped: string[] };
  floatErosion: FloatErosionItem[];
  nearCritical: string[];
  startedLate: string[];
  outOfSequence: string[];
  progress: UpdateProgressSummary;
  narrative: string[];
}

export interface PeriodUpdateCycleEntry extends PeriodUpdateResult {
  label: string;
}

export const NEAR_WD = 5; // near-critical = 0 < total float <= 5 working days
const DAY = 86400000, iso = (t: number): string => new Date(t).toISOString().slice(0, 10), ms = (s: string): number => Date.parse(s + 'T00:00:00Z');

/** Period end dates after `startIso` up to `untilIso` (inclusive): weekly = every 7 days, monthly = each month's last day. */
export function cadenceDates(startIsoStr: string, cadence: UpdateCadence | string, untilIso: string): string[] {
  if (cadence !== 'weekly' && cadence !== 'monthly') throw new Error("cadence must be 'weekly' or 'monthly'");
  const out: string[] = [], end = ms(untilIso), s = ms(startIsoStr);
  if (cadence === 'weekly') { for (let t = s + 7 * DAY; t <= end; t += 7 * DAY) out.push(iso(t)); return out; }
  const d0 = new Date(s);
  for (let y = d0.getUTCFullYear(), m = d0.getUTCMonth(); ; m++) {
    const last = Date.UTC(y, m + 1, 0);
    if (last > end) return out;
    if (last > s) out.push(iso(last));
  }
}

const nm = (r: Record<string, any>, id: string): string => (r.byId.get(id) || {}).name || id;
const live = (r: Record<string, any>): Array<Record<string, any>> => r.project.activities.filter((a: any) => !isLOE(a) && !isDone(a));
const tfMap = (r: Record<string, any>): Map<string, number> => new Map(live(r).map((a) => [a.id as string, tfWd(r, a.id) as number | null]).filter((x): x is [string, number] => x[1] != null));
const critSet = (tf: Map<string, number>): Set<string> => new Set([...tf].filter(([, v]) => Math.round(v) <= 0).map(([id]) => id));
const r2 = (x: number): number => Math.round(x * 100) / 100;
const finishOf = (r: Record<string, any>): string => finishIso(r, finishActivity(r)) || '';

// FS-linked activities that started before the predecessor was done (or while it was not done at all); WF-T12 review.js reads it too
export function outOfSeq(r: Record<string, any>): Set<string> {
  const s = new Set<string>();
  for (const a of r.project.activities) {
    if (a.actStart == null) continue;
    for (const p of a.preds || []) {
      const q = r.byId.get(p.id);
      if (p.type === 'FS' && q && (!isDone(q) || q.actFinish > a.actStart)) s.add(a.id);
    }
  }
  return s;
}

// duration-weighted progress at the data date: planned = how much of each baseline activity should be done; actual = how much is done
function progress(base: Record<string, any>, cur: Record<string, any>): UpdateProgressSummary {
  const dd = daysBetweenIso(base.startDate, dataDateIso(cur));
  let w = 0, plan = 0, act = 0;
  for (const b of base.project.activities) {
    const a = cur.byId.get(b.id);
    if (isLOE(b) || !(b.dur > 0) || !a) continue;
    const S = base.cpm.S[b.id], F = base.cpm.F[b.id]; // shortcut: calendar-day span of the baseline early dates, not a per-calendar split
    w += b.dur; plan += b.dur * Math.min(1, Math.max(0, (dd - S) / (F - S)));
    act += b.dur * (isDone(a) ? 1 : a.status === 'Active' && a.dur > 0 ? Math.min(1, Math.max(0, 1 - (a.remain ?? a.dur) / a.dur)) : 0);
  }
  return { planPct: w ? Math.round(plan / w * 1000) / 10 : null, actualPct: w ? Math.round(act / w * 1000) / 10 : null };
}

const list = (xs: readonly string[], n = 4): string => xs.slice(0, n).join(', ') + (xs.length > n ? ` and ${xs.length - n} more` : '');
const wd = (n: number): string => `${Math.abs(n)} working day${Math.abs(n) === 1 ? '' : 's'}`;
const dir = (n: number): string => (n > 0 ? 'later' : 'earlier');

/** One period: current against the previous update and the baseline. */
export function runUpdate({ baseline, previous, current }: { baseline: any; previous?: any; current: any }): PeriodUpdateResult {
  const B = prep(baseline), P = prep(previous || baseline), C = prep(current);
  const fb = finishOf(B), fp = finishOf(P), fc = finishOf(C), fcal = (C.byId.get(finishActivity(C)) || {}).cal;
  const move = (from: string): number => wdDiff(C, from, fc, fcal) ?? 0;
  const finish: UpdateFinishSummary = { baseline: fb, previous: fp, current: fc, movePrev: move(fp), moveBase: move(fb) };
  const tfP = tfMap(P), tfC = tfMap(C), cp = critSet(tfP), cc = critSet(tfC);
  const critical = { added: [...cc].filter((id) => !cp.has(id)).map((id) => nm(C, id)), dropped: [...cp].filter((id) => !cc.has(id)).map((id) => nm(C, id)) };
  const floatErosion: FloatErosionItem[] = [...tfC]
    .filter(([id, v]) => tfP.has(id) && v < tfP.get(id)!)
    .map(([id, v]) => ({ name: nm(C, id), from: r2(tfP.get(id)!), to: r2(v), lost: tfP.get(id)! - v }))
    .sort((x, y) => y.lost - x.lost)
    .map(({ lost: _lost, ...x }) => x);
  const nearCritical = [...tfC].filter(([id, v]) => v > 0 && v <= NEAR_WD && !(tfP.has(id) && tfP.get(id)! > 0 && tfP.get(id)! <= NEAR_WD)).map(([id]) => nm(C, id));
  const fresh = C.project.activities.filter((a: any) => a.actStart != null && (P.byId.get(a.id) || {}).actStart == null);
  const startedLate = fresh.filter((a: any) => { const s = startIso(B, a.id); return s != null && (wdDiff(C, s, dayIso(C, a.actStart), a.cal) ?? 0) > 0; }).map((a: any) => a.name || a.id);
  const oosP = outOfSeq(P), outOfSequence = [...outOfSeq(C)].filter((id) => !oosP.has(id)).map((id) => nm(C, id));
  const pr = progress(B, C), dd = dataDateIso(C);

  const narrative: string[] = [];
  narrative.push(finish.movePrev
    ? `Forecast finish moved ${wd(finish.movePrev)} ${dir(finish.movePrev)} than last period, to ${dmy(fc)}${critical.added.length ? ` (critical path now runs through ${list(critical.added)})` : ''}.`
    : `Forecast finish is unchanged since last period at ${dmy(fc)}.`);
  narrative.push(finish.moveBase ? `Forecast finish is ${wd(finish.moveBase)} ${dir(finish.moveBase)} than the baseline.` : 'Forecast finish equals the baseline.');
  if (critical.added.length) narrative.push(`Newly critical: ${list(critical.added)}.`);
  if (critical.dropped.length) narrative.push(`No longer critical (done or float gained): ${list(critical.dropped)}.`);
  if (floatErosion.length) { const e = floatErosion[0]; narrative.push(`Float eroded on ${floatErosion.length} activit${floatErosion.length === 1 ? 'y' : 'ies'}; most on ${e.name} (${e.from} to ${e.to} working days).`); }
  if (nearCritical.length) narrative.push(`Newly near-critical (float 1 to ${NEAR_WD} working days): ${list(nearCritical)}.`);
  if (startedLate.length) narrative.push(`Started later than the baseline: ${list(startedLate)}.`);
  if (outOfSequence.length) narrative.push(`Started out of sequence (a predecessor was not finished): ${list(outOfSequence)}.`);
  if (pr.planPct != null && pr.actualPct != null) narrative.push(`Progress at ${dmy(dd)}: planned ${pr.planPct}%, actual ${pr.actualPct}%${pr.actualPct < pr.planPct ? ` (behind by ${r2(pr.planPct - pr.actualPct)} points)` : pr.actualPct > pr.planPct ? ` (ahead by ${r2(pr.actualPct - pr.planPct)} points)` : ''}.`);
  return { dataDate: dd, finish, critical, floatErosion, nearCritical, startedLate, outOfSequence, progress: pr, narrative };
}

/** versions[0] is the baseline; one runUpdate per later version, each against the version before it. */
export function updateCycle(versions: ReadonlyArray<any>): PeriodUpdateCycleEntry[] {
  const v = versions.map(prep);
  return v.slice(1).map((current, i) => ({ label: current.label, ...runUpdate({ baseline: v[0], previous: v[i], current }) }));
}
