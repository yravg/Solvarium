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
// spider = Spider Project semantics on the minute engine (analysis/parity, profile 'spider'): dates to the second, effective calendars, super / flex reserves
// p6     = Primavera semantics on the minute engine with the file's own scheduling options (analysis/parity, XER parity)
// The record: { id: 'calc', profile, level: { on, field, direction, variant } }; `level.on` = the Spider RSC plan is the displayed plan.
import { normalizeLevelOptions } from '../analysis/parity/spiderLevel.js';

export const SPIDER_CALC_KIND = 'spider-calc';
export const PROFILES = ['day', 'spider', 'p6'];

export function availableProfiles({ spider, xer }) {
  return ['day', ...(spider ? ['spider'] : []), ...(xer ? ['p6'] : [])];
}
export function defaultProfile({ spider, xer }) { return spider ? 'spider' : xer ? 'p6' : 'day'; }
export function effectiveProfile(saved, avail) {
  return PROFILES.includes(saved) && availableProfiles(avail).includes(saved) ? saved : defaultProfile(avail);
}

/** { profile, level } from an untrusted saved row */
export function normalizeCalc(rec) {
  const r = rec && typeof rec === 'object' ? rec : {};
  const lv = r.level && typeof r.level === 'object' ? r.level : {};
  return { profile: PROFILES.includes(r.profile) ? r.profile : null, level: { on: !!lv.on, ...normalizeLevelOptions(lv) } };
}

export function saveSpiderCalc(store, cid, rec) {
  const n = normalizeCalc(rec);
  return store.saveRecord(cid, SPIDER_CALC_KIND, { id: 'calc', profile: n.profile, level: n.level }, { carry: true });
}
export function loadSpiderCalc(store, cid) {
  try { const row = store.loadRecords(cid, SPIDER_CALC_KIND).find(r => r.id === 'calc'); return row ? normalizeCalc(row) : null; } catch { return null; }
}

/** the stamp text parts: a caller turns them into a sentence in the UI language */
export function profileStamp(profile, { levelled = null, stale = false, edits = 0 } = {}) {
  return { profile, levelled, stale: !!stale, edits: edits | 0 };
}
