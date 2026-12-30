// F19 "Adjust activity durations" on the day grid (board L-04, option B). Spider does this on its minute CPM (analysis/parity/spiderDrag.ts rule 4); this is the same rule on the
// day-grid CPM, so a project without a Spider file can use it too. The owner chose to keep both: F19 `adjustEngine` 'spider' (default while the project has a Spider source) or 'airl'.
//
//   dayAdjust(project) -> null | { rows: [{ id, name, stored, adjusted, window, state }], durOverride: { id: days }, converged }
//     null = nothing asked (Adjust off, Cancel adjustment on, or the Spider engine is the one chosen): the plain day-grid CPM stays the plan.
//
// Rule: an eligible activity lasts the working time between its start bound (the latest of its FS / SS predecessors, the data date) and its finish bound (the latest of its FF / SF
// predecessors), never below its stored duration (option `adjustShrink` lets it go down to 1 working day). Re-solved until nothing moves.
// ASSUMED (no Spider text or probe for the day grid): eligible = not started, not level of effort, duration > 0, with at least one start-side and one finish-side predecessor (the only case
// where the two bounds define a window), minus the ids the user unticks (`adjustExclude`); no workload on the day grid, so the floor is the stored duration, not workload / full load;
// Cancel adjustment wins over Adjust (as on the Spider profile); constraints are not part of the bounds; capped at 25 passes (ponytail: raise if a real network needs more).
// Pure: reads the raw F19 record like dayGridCalc.js (calcOptions.js stays out of the main bundle).
import * as E from '../../engine/engine.js';

export interface AdjustEligibleItem {
  id: string;
  name: string;
  dur: number;
}

export interface DayAdjustRow {
  id: string;
  name: string;
  stored: number;
  adjusted: number;
  window: number;
  state: 'stretched' | 'shortened' | 'kept' | 'same';
}

export interface DayAdjustResult {
  rows: DayAdjustRow[];
  durOverride: Record<string, number>;
  converged: boolean;
}

const START_SIDE = new Set(['FS', 'SS']);
const MAX_PASSES = 25;

/** which engine answers: the saved choice, or Spider while a Spider source exists, else the day grid */
export const adjustEngineOf = (rec: any, hasSpider?: boolean): 'airl' | 'spider' => (rec && rec.adjustEngine === 'airl') || !hasSpider ? 'airl' : 'spider';

/** L-04: which store says who is left out. 'list' = the F19 exclude list (today, the default); 'flag' = the "Adjustable" flag of F01 (activity.adjustable === false is left out).
 *  ASSUMED: a flag is only ever stored as false, a missing flag means adjustable (so a project without flags behaves exactly as before). Recommended: 'flag' (the flag is visible on the activity). */
export const adjustSourceOf = (rec: any): 'flag' | 'list' => (rec && rec.adjustSource === 'flag' ? 'flag' : 'list');
export const adjustSkip = (project: any, rec: any): Set<string> => new Set(adjustSourceOf(rec) === 'flag' ? ((project && project.activities) || []).filter((a: any) => a.adjustable === false).map((a: any) => a.id) : Array.isArray(rec && rec.adjustExclude) ? rec.adjustExclude : []);

/** One activity switched on / off in BOTH stores (F01 flag edit; F19 in 'flag' mode passes list: false and the list follows at Apply). -> project */
export function setAdjustable(project: any, id: string, on: boolean | undefined, { list = true }: { list?: boolean } = {}): any {
  const flag = !!on;
  const f19 = (project.ext && project.ext.F19) || {}, cur: string[] = Array.isArray(f19.adjustExclude) ? f19.adjustExclude : [];
  const acts = project.activities.map((a: any) => { if (a.id !== id || (a.adjustable !== false) === flag) return a; const { adjustable: _adj, ...rest } = a; return flag ? rest : { ...rest, adjustable: false }; });
  const next = flag ? cur.filter(x => x !== id) : cur.includes(id) ? cur : [...cur, id];
  return { ...project, activities: acts, ...(list && next.length !== cur.length ? { ext: { ...(project.ext || {}), F19: { ...f19, adjustExclude: next } } } : {}) };
}

/** F19 Apply: both stores agree on the winner's answer. 'flag' mode: the list becomes the flagged ids; 'list' mode: the flags follow the list. -> { project, rec } (same objects when nothing changes) */
export function alignAdjust(project: any, rec: any): { project: any; rec: any } {
  const acts: any[] = project.activities || [];
  if (adjustSourceOf(rec) === 'flag') {
    const list = acts.filter(a => a.adjustable === false).map(a => a.id), same = list.length === (rec.adjustExclude || []).length && list.every((x, i) => x === rec.adjustExclude[i]);
    return same ? { project, rec } : { project, rec: { ...rec, adjustExclude: list } };
  }
  const off = new Set<string>(rec.adjustExclude || []);
  if (acts.every(a => (a.adjustable === false) === off.has(a.id))) return { project, rec };
  return { project: { ...project, activities: acts.map(a => { const want = off.has(a.id); if ((a.adjustable === false) === want) return a; const { adjustable: _adj, ...rest } = a; return want ? { ...rest, adjustable: false } : rest; }) }, rec };
}

/** the activities the rule can stretch (see the header), as { id, name, dur } */
export function adjustEligible(project: any): AdjustEligibleItem[] {
  const acts: any[] = (project && project.activities) || [], byId = new Map<string, any>(acts.map(a => [a.id, a]));
  const real = (id: string): boolean => { const p = byId.get(id); return Boolean(p && p.kind !== 'LOE'); };
  const side = (a: any, start: boolean): boolean => (a.preds || []).some((p: any) => real(p.id) && START_SIDE.has(p.type || 'FS') === start);
  return acts.filter(a => a.kind !== 'LOE' && (a.status || 'NotStart') === 'NotStart' && a.dur > 0 && side(a, true) && side(a, false))
    .map(a => ({ id: a.id, name: a.name || a.id, dur: a.dur }));
}

export function dayAdjust(project: any, rec: any = (project && project.ext && project.ext.F19) || {}): DayAdjustResult | null {
  if (!project || !Array.isArray(project.activities) || rec.adjustDurations !== true || rec.cancelAdjust === true || adjustEngineOf(rec, !!project.spiderSource) !== 'airl') return null;
  const skip = adjustSkip(project, rec), list = adjustEligible(project).filter(e => !skip.has(e.id));
  if (!list.length) return { rows: [], durOverride: {}, converged: true };
  const byId = new Map<string, any>(project.activities.map((a: any) => [a.id, a])), calOf = (a: any) => project.calendars[a.cal || project.defaultCal], DD = project.dataDate | 0;
  const floorOf = (e: AdjustEligibleItem): number => (rec.adjustShrink === true ? 1 : e.dur);
  const durOverride: Record<string, number> = {}, window: Record<string, number> = {}; let converged = false;
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const res = E.solveCPM(project, { durOverride: { ...durOverride } });
    if (!res.ok) break;
    let changed = false;
    for (const e of list) {
      const a = byId.get(e.id), cal = calOf(a); let sb = DD, fb: number | null = null;
      for (const p of a.preds) {
        const pa = byId.get(p.id); if (!pa || pa.kind === 'LOE' || res.S[p.id] == null) continue;
        const cp = calOf(pa), type = p.type || 'FS', w = E.advanceWork(cp, type === 'FS' || type === 'FF' ? res.F[p.id] : res.S[p.id], p.lag || 0);
        if (START_SIDE.has(type)) sb = Math.max(sb, w); else fb = fb == null ? w : Math.max(fb, w);
      }
      window[e.id] = fb == null ? 0 : Math.max(0, E.wdBetween(cal, sb, fb));
      const want = Math.max(floorOf(e), window[e.id]);
      if (want !== (e.id in durOverride ? durOverride[e.id] : e.dur)) { durOverride[e.id] = want; changed = true; }
    }
    if (!changed) { converged = true; break; }
  }
  const rows: DayAdjustRow[] = list.map(e => { const adjusted = e.id in durOverride ? durOverride[e.id] : e.dur; return { id: e.id, name: e.name, stored: e.dur, adjusted, window: window[e.id] ?? 0, state: adjusted > e.dur ? 'stretched' : adjusted < e.dur ? 'shortened' : window[e.id] < e.dur ? 'kept' : 'same' }; });
  for (const k of Object.keys(durOverride)) if (durOverride[k] === byId.get(k).dur) delete durOverride[k];
  return { rows, durOverride, converged };
}

/** the Durations block differs from the saved record (CHANGED tag, L-04) */
const ADJ_KEYS = ['adjustDurations', 'cancelAdjust', 'adjustEngine', 'adjustShrink', 'adjustSource', 'adjustExclude'];
export const adjustChanged = (d: Record<string, unknown>, saved: Record<string, unknown>): boolean => ADJ_KEYS.some(k => JSON.stringify(d[k]) !== JSON.stringify(saved[k]));
