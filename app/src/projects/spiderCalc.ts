// The calculation profile of a project and the Spider levelling choice, kept per version in the Projects store (a carried record, like
// projects/p6schedule.js) so they survive a reload and every later version.
//
//   PROFILES                       'day' | 'spider' | 'p6'
//   availableProfiles({ spider, xer })  -> the profiles this project can use
//   defaultProfile({ spider, xer })     -> 'spider' with a Spider source, 'p6' with a P6 file, else 'day'
//   effectiveProfile(saved, avail)      -> the saved choice when still available, else the default
//   profileStamp(profile, o)            -> one line naming what drives the dates (headers of exports and reports; i18n done by the caller's table)
//   saveSpiderCalc(store, cid, rec) / loadSpiderCalc(store, cid)
//
// day    = the SchedMate day grid (engine.js, integer working days, AIRL levelling): what every project without a Spider or P6 source uses
// spider = SDPM Layout semantics on the minute engine (analysis/parity, profile 'spider'): dates to the second, effective calendars, super / flex reserves
// p6     = Primavera semantics on the minute engine with the file's own scheduling options (analysis/parity, XER parity)
// The record: { id: 'calc', profile, level: { on, field, direction, variant } }; `level.on` = the Spider RSC plan is the displayed plan.
import { normalizeLevelOptions } from '../analysis/parity/spiderLevel.ts';

export type CalcProfile = 'day' | 'spider' | 'p6';

export interface ProfileAvailability {
  spider?: unknown;
  xer?: unknown;
}

export interface SpiderCalcLevel {
  on: boolean;
  field?: string;
  direction?: string;
  variant?: string;
  [key: string]: unknown;
}

export interface SpiderCalcRecord {
  profile: CalcProfile | null;
  level: SpiderCalcLevel;
}

export interface SpiderCalcStoreLike {
  saveRecord: (cid: string, kind: string, rec: Record<string, unknown>, opts?: { carry?: boolean }) => unknown;
  loadRecords: (cid: string, kind: string) => Array<Record<string, any>>;
}

export interface ProfileStampOpts {
  levelled?: unknown;
  stale?: boolean;
  edits?: number;
}

export interface ProfileStamp {
  profile: CalcProfile | string;
  levelled: unknown;
  stale: boolean;
  edits: number;
}

export const SPIDER_CALC_KIND = 'spider-calc';
export const PROFILES: readonly CalcProfile[] = ['day', 'spider', 'p6'];

export function availableProfiles({ spider, xer }: ProfileAvailability): CalcProfile[] {
  return ['day', ...(spider ? ['spider' as const] : []), ...(xer ? ['p6' as const] : [])];
}
export function defaultProfile({ spider, xer }: ProfileAvailability): CalcProfile { return spider ? 'spider' : xer ? 'p6' : 'day'; }
export function effectiveProfile(saved: unknown, avail: ProfileAvailability): CalcProfile {
  return PROFILES.includes(saved as CalcProfile) && availableProfiles(avail).includes(saved as CalcProfile)
    ? (saved as CalcProfile)
    : defaultProfile(avail);
}

/** { profile, level } from an untrusted saved row */
export function normalizeCalc(rec: unknown): SpiderCalcRecord {
  const r = rec && typeof rec === 'object' ? (rec as Record<string, any>) : {};
  const lv = r.level && typeof r.level === 'object' ? (r.level as Record<string, any>) : {};
  return { profile: PROFILES.includes(r.profile) ? (r.profile as CalcProfile) : null, level: { on: !!lv.on, ...normalizeLevelOptions(lv) } };
}

export function saveSpiderCalc(store: SpiderCalcStoreLike, cid: string, rec: unknown): unknown {
  const n = normalizeCalc(rec);
  return store.saveRecord(cid, SPIDER_CALC_KIND, { id: 'calc', profile: n.profile, level: n.level }, { carry: true });
}
export function loadSpiderCalc(store: SpiderCalcStoreLike, cid: string): SpiderCalcRecord | null {
  try { const row = store.loadRecords(cid, SPIDER_CALC_KIND).find(r => r.id === 'calc'); return row ? normalizeCalc(row) : null; } catch { return null; }
}

/** the stamp text parts: a caller turns them into a sentence in the UI language */
export function profileStamp(profile: CalcProfile | string, { levelled = null, stale = false, edits = 0 }: ProfileStampOpts = {}): ProfileStamp {
  return { profile, levelled, stale: !!stale, edits: edits | 0 };
}
