// F19 scheduling options and F18 resource-constrained scheduling options: the records kept on the project (api.setExt('F19' | 'F18', ...), saved with
// every version), what SchedMate's engines really honour, and the pieces the dialogs show. Pure.
//
//   normalizeCalcOptions(rec) / normalizeRcsOptions(rec)   untrusted saved record -> complete record
//   CALC_SUPPORT / RCS_SUPPORT                              per option value: 'yes' (wired to an engine), 'same' (no separate behaviour in SchedMate),
//                                                           'always' (always on in SchedMate), 'partial' (some cases wired, the rest not: the F18 window says which), 'no' (Spider has it, SchedMate does not: shown, never faked)
//   rcsMethod(method, profile)                              -> { run: 'airl' | 'airl-search' | 'spider-advance' | 'spider-variants' | null, note }
//   rcsScriptLine(o)                                        -> Spider's script equivalent PROJSETSCHED(TYPE:..., DIRFORW:..., PRIOR:..., ORDERASC:...)
//   setResourceLevelling(project, levelMap)                 -> project whose Spider source marks unlevelled resources (f_UseInSched = No, Spider's own flag)
//   p6Options(xerText) / p6WhatIf(xerText, override)        -> the file's P6 scheduling options and the minute CPM with edited options
import { readSchedOptions } from '../../io/schedOptions.ts';
import { parseXER } from '../../io/xer.js';
import { networkFromXer } from '../../analysis/parity/network.ts';
import { solveTimeCpm } from '../../analysis/parity/timeCpm.ts';
import { engineApi } from '../../engine/engineApi.js';
import { LEVEL_FIELDS } from '../../analysis/parity/spiderLevel.ts';
import { normalizeLimits } from './limitUse.ts';
import { mostLikelyOf, setMostLikely } from './switches.ts';
import { findOutOfSequence } from '../../analysis/quality/integrity.ts';
import { VAR_LOAD_MODES } from './varLoad.ts';
export { normalizeLimits };

export type CalcScope = 'all' | 'afterDataDate' | 'afterDate';
export type CalcDirection = 'forward' | 'backward';
export type CalcAsap = 'asap' | 'alap';
export type RestoreBrokenMode = 'none' | 'inProgress' | 'all' | 'exceptInProgress';
export type AdjustEngine = 'spider' | 'airl';
export type AdjustSource = 'list' | 'flag';
export type HammockMinMode = 'off' | 'zero' | 'quantity' | 'workload';
export type RcsMethodName = 'standard' | 'advanced' | 'optimization' | 'optimizationPlus' | 'previous';

export interface P6CalcOverrides {
  progress?: 'Retained logic' | 'Progress override' | 'Actual dates';
  criticalType?: 'CT_TotFloat' | 'CT_DrivPath';
  lagCal?: 'rcal_Predecessor' | 'rcal_Successor' | 'rcal_24hr' | 'rcal_Project';
  floatType?: 'FT_FF' | 'FT_SF' | 'FT_Smallest';
  criticalHours?: number;
  useExpectEnd?: boolean;
  multiPath?: boolean;
  floatPathOrder?: 'TotalFloat' | 'FreeFloat';
  floatPathCount?: number;
}

export interface CalcOptionsRecord {
  scope: CalcScope;
  scopeDay: number | null;
  direction: CalcDirection;
  targetFinish: string | null;
  asap: CalcAsap;
  restoreBroken: RestoreBrokenMode;
  adjustDurations: boolean;
  cancelAdjust: boolean;
  adjustEngine: AdjustEngine;
  adjustShrink: boolean;
  adjustExclude: string[];
  adjustSource: AdjustSource;
  updateBaseline: boolean;
  mostLikely: boolean;
  fillDelay: boolean;
  chainPeaks: boolean;
  chainCosts: boolean;
  showBefore: boolean;
  openReport: boolean;
  p6: P6CalcOverrides;
}

export interface RcsOptionsRecord {
  method: RcsMethodName;
  previousVersion: number | null;
  previousFile: string | null;
  field: string;
  direction: 'asc' | 'desc';
  budgetMs: number;
  minimizeParallel: boolean;
  hammockMin: HammockMinMode;
  varLoad: string;
  priorFirst: boolean;
  ignorePrior: boolean;
  effectivePriority: boolean;
  phasePriority: boolean;
  teams: boolean;
  materials: boolean;
  funding: boolean;
  limits: ReturnType<typeof normalizeLimits>;
  levelRes: Record<string, false>;
  showReport: boolean;
  showBefore: boolean;
  output: { detailed: boolean; compare: boolean };
}

export interface RestoreAffectsResult {
  links: number;
  onProgress: number;
  onOther: number;
  acts: number;
}

export interface RcsMethodResolution {
  run: 'airl' | 'airl-search' | 'spider-advance' | 'spider-variants' | null;
  note: string;
}

export const CALC_DEFAULTS: Readonly<CalcOptionsRecord> = Object.freeze({
  scope: 'afterDataDate', scopeDay: null, direction: 'forward', targetFinish: null, asap: 'asap', restoreBroken: 'none',
  adjustDurations: false, cancelAdjust: false, adjustEngine: 'spider', adjustShrink: false, adjustExclude: [], adjustSource: 'list', updateBaseline: false, mostLikely: false, fillDelay: true,
  chainPeaks: true, chainCosts: true, showBefore: false, openReport: true, p6: {},
});
export const CALC_SUPPORT = {
  // adjustDurations / cancelAdjust reach the Spider minute CPM view (dates, floats, drag) or, with adjustEngine 'airl', the day-grid plan (logic/dayAdjust.js, L-04), NOT Level / RSC (spiderF19Options adjust; test-adjust-mostlikely); mostLikely drives the branches of both engines (applyCalcRecord)
  // direction backward (from the F19 target finish, else the project DirTime), asap alap, restoreBroken inProgress and scope afterDate reach the Spider minute CPM (analysis/parity/api.ts spiderF19Options;
  // test-ws-c04, test-sch002-f19): on the Spider profile only. scope 'all' = 'same': Spider's own text is "all activities from the data date" (Scheduling Engine PRD Addendum, SCH-OPT-012).
  scope: { all: 'same', afterDataDate: 'yes', afterDate: 'yes' }, direction: { forward: 'yes', backward: 'yes' }, asap: { asap: 'yes', alap: 'yes' },
  restoreBroken: { none: 'yes', inProgress: 'yes', all: 'yes', exceptInProgress: 'yes' }, adjustDurations: 'yes', cancelAdjust: 'yes', mostLikely: 'yes', fillDelay: 'yes',
  chainPeaks: 'yes', chainCosts: 'yes', showBefore: 'yes', openReport: 'yes',
} as const;
// Restore broken dependencies (LNK-005), in the order of the Spider PRD: All / Except in-progress / In-progress only / None. Label keys are the F15 ones; the Spider mapping is in analysis/parity/api.ts spiderF19Options (ASSUMED).
export const RESTORE_MODES: Array<{ v: RestoreBrokenMode; key: string }> = [{ v: 'all', key: 'ws.links.r_all' }, { v: 'exceptInProgress', key: 'ws.links.r_except' }, { v: 'inProgress', key: 'ws.opts.r_prog' }, { v: 'none', key: 'ws.opts.r_none' }];
/** L-02: the saved restoreBroken value when it is not one of the four (the window shows None and Apply writes 'none'), else null */
export const restoreUnknown = (rec?: { restoreBroken?: unknown } | null): string | null => { const v = rec && rec.restoreBroken; return v == null || RESTORE_MODES.some(m => m.v === v) ? null : String(v); };
/** L-02: how many broken links a restore choice touches on the plan now. ASSUMED (no Spider text): a broken link is an out-of-sequence one (findOutOfSequence: the successor started while an FS predecessor is unfinished
 *  or an SS predecessor unstarted); 'inProgress' = those on activities in progress, 'exceptInProgress' = those on the others (completed), 'all' = both. -> { links, onProgress, onOther, acts } */
export function restoreAffects(project: { activities?: Array<{ id: string; status?: string; [k: string]: unknown }> } | null | undefined, mode: RestoreBrokenMode | string): RestoreAffectsResult {
  const by = new Map(((project && project.activities) || []).map(a => [a.id, a]));
  const keep = mode === 'all' ? () => true : mode === 'inProgress' ? (a?: { status?: string }) => a?.status !== 'Complete' : mode === 'exceptInProgress' ? (a?: { status?: string }) => a?.status === 'Complete' : () => false;
  const hit = (project ? findOutOfSequence(project as Parameters<typeof findOutOfSequence>[0]) : [] as Array<{ to: string }>).filter((l: { to: string }) => keep(by.get(l.to)));
  const onOther = hit.filter((l: { to: string }) => by.get(l.to)?.status === 'Complete').length;
  return { links: hit.length, onProgress: hit.length - onOther, onOther, acts: new Set(hit.map((l: { to: string }) => l.to)).size };
}
/** L-02: can a restore choice be picked? None always (a viewer: never); the other three are Spider-profile only (the day grid and P6 keep the logic of started activities, spiderF19Options). */
export const restoreEnabled = (mode: string, profile: string, locked: boolean): boolean => !locked && (mode === 'none' || profile === 'spider');
const pick = <T extends string>(v: unknown, allowed: readonly T[], d: T): T => (allowed.includes(v as T) ? (v as T) : d);
const localDateTime = (v: unknown): string | null => { // a real wall-clock instant 'YYYY-MM-DDTHH:mm' (the F19 target finish), else null
  const ms = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) ? Date.parse(v + ':00Z') : NaN;
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 16) === v ? v : null;
};
export function normalizeCalcOptions(rec?: Record<string, unknown> | Partial<CalcOptionsRecord> | null): CalcOptionsRecord {
  const r = (rec && typeof rec === 'object' ? rec : {}) as Record<string, unknown>, D = CALC_DEFAULTS;
  const day = Number.isInteger(r.scopeDay) && (r.scopeDay as number) >= 0 ? (r.scopeDay as number) : null;
  const p6 = (r.p6 && typeof r.p6 === 'object' ? r.p6 : {}) as Record<string, unknown>;
  return {
    scope: pick(r.scope, ['all', 'afterDataDate', 'afterDate'] as const, D.scope), scopeDay: day,
    direction: pick(r.direction, ['forward', 'backward'] as const, D.direction), targetFinish: localDateTime(r.targetFinish), asap: pick(r.asap, ['asap', 'alap'] as const, D.asap), restoreBroken: pick(r.restoreBroken, ['none', 'inProgress', 'all', 'exceptInProgress'] as const, D.restoreBroken),
    adjustDurations: !!r.adjustDurations, cancelAdjust: !!r.cancelAdjust, adjustEngine: r.adjustEngine === 'airl' ? 'airl' : 'spider', adjustShrink: !!r.adjustShrink,
    adjustExclude: Array.isArray(r.adjustExclude) ? r.adjustExclude.filter((x): x is string => typeof x === 'string') : [], adjustSource: r.adjustSource === 'flag' ? 'flag' : 'list', updateBaseline: r.updateBaseline === true, mostLikely: !!r.mostLikely, fillDelay: r.fillDelay !== false,
    chainPeaks: r.chainPeaks !== false, chainCosts: r.chainCosts !== false, showBefore: !!r.showBefore, openReport: r.openReport !== false,
    p6: {
      ...(['Retained logic', 'Progress override', 'Actual dates'].includes(p6.progress as string) ? { progress: p6.progress as P6CalcOverrides['progress'] } : {}), // progress + criticalType also drive the day grid (calcEngine.js, audit v2 D1)
      ...(['CT_TotFloat', 'CT_DrivPath'].includes(p6.criticalType as string) ? { criticalType: p6.criticalType as P6CalcOverrides['criticalType'] } : {}),
      ...(['rcal_Predecessor', 'rcal_Successor', 'rcal_24hr', 'rcal_Project'].includes(p6.lagCal as string) ? { lagCal: p6.lagCal as P6CalcOverrides['lagCal'] } : {}),
      ...(['FT_FF', 'FT_SF', 'FT_Smallest'].includes(p6.floatType as string) ? { floatType: p6.floatType as P6CalcOverrides['floatType'] } : {}),
      ...(Number.isFinite(p6.criticalHours) && (p6.criticalHours as number) >= 0 ? { criticalHours: p6.criticalHours as number } : {}),
      ...(typeof p6.useExpectEnd === 'boolean' ? { useExpectEnd: p6.useExpectEnd } : {}),
      ...(typeof p6.multiPath === 'boolean' ? { multiPath: p6.multiPath } : {}),
      ...(['TotalFloat', 'FreeFloat'].includes(p6.floatPathOrder as string) ? { floatPathOrder: p6.floatPathOrder as P6CalcOverrides['floatPathOrder'] } : {}),
      ...(Number.isInteger(p6.floatPathCount) && (p6.floatPathCount as number) > 0 ? { floatPathCount: p6.floatPathCount as number } : {}),
    },
  };
}

/** The F19 record on the project, as one project (one undo step). "Select most likely schedule" is the `on` switch of the F61 record (switches.js; rule and
 *  threshold stay there): it is baked into the day grid and the Spider source, so every engine takes the same branches. Other options are read from the record. */
export function applyCalcRecord<P extends { ext?: Record<string, unknown>; [k: string]: unknown }>(project: P, rec: CalcOptionsRecord): P {
  const ml = mostLikelyOf(project as Parameters<typeof mostLikelyOf>[0]), on = rec.mostLikely === true;
  const p = (!!(ml && ml.on) === on ? project : setMostLikely(project as Parameters<typeof setMostLikely>[0], { rule: 'most_likely', threshold: 50, ...ml, on }).project) as P;
  return { ...p, ext: { ...(p.ext || {}), F19: rec } };
}

// The order of work of one calculation (Spider PRD 6.1); `on` per step for the plan on screen
export const FLOW_STEPS = ['validate', 'durations', 'forward', 'backward', 'hammocks', 'floats', 'level', 'peaks', 'costs'] as const;

// Where the P6 and the Spider profiles differ in SchedMate's engines (analysis/parity: networkFromXer vs networkFromSpider / solveSpiderCpm)
export const PROFILE_DIFFS = ['calendar', 'float', 'finishLimit', 'lag', 'hammock', 'critical', 'progress', 'levelling'] as const;

// ---------------------------------------------------------------- F18
export const HAMMOCK_MIN: HammockMinMode[] = ['off', 'zero', 'quantity', 'workload'];
export const RCS_METHODS: RcsMethodName[] = ['standard', 'advanced', 'optimization', 'optimizationPlus', 'previous'];
export const RCS_DEFAULTS: Readonly<RcsOptionsRecord> = Object.freeze({ method: 'standard', previousVersion: null, previousFile: null, field: 'alapFinish', direction: 'asc', budgetMs: 0, minimizeParallel: false, hammockMin: 'off', varLoad: 'off', priorFirst: false, ignorePrior: false, effectivePriority: false, phasePriority: false, teams: false, materials: false, funding: false, limits: [], levelRes: {}, showReport: true, showBefore: false, output: { detailed: false, compare: false } });
export function normalizeRcsOptions(rec?: Record<string, unknown> | Partial<RcsOptionsRecord> | null): RcsOptionsRecord {
  const r = (rec && typeof rec === 'object' ? rec : {}) as Record<string, unknown>, D = RCS_DEFAULTS;
  const levelRes: Record<string, false> = {};
  if (r.levelRes && typeof r.levelRes === 'object') for (const [k, v] of Object.entries(r.levelRes as Record<string, unknown>)) if (v === false) levelRes[k] = false;
  const outRec = (r.output && typeof r.output === 'object' ? r.output : null) as Record<string, unknown> | null;
  return {
    method: pick(r.method, RCS_METHODS, D.method), previousVersion: Number.isInteger(r.previousVersion) && (r.previousVersion as number) > 0 ? (r.previousVersion as number) : D.previousVersion, // Previous version (RCS-009): a version of this project (cutoff id); null = the plan on screen
    previousFile: typeof r.previousFile === 'string' ? r.previousFile.slice(0, 260) : D.previousFile, // Storage = File (L-06): the name of the Spider project file read as the previous version, '' = File chosen and none picked yet, null = the version store (its content lives in memory only: prevVersion.js)
    field: pick(r.field, LEVEL_FIELDS as readonly string[], D.field), direction: pick(r.direction, ['asc', 'desc'] as const, D.direction),
    budgetMs: Number.isFinite(r.budgetMs) ? ((r.budgetMs as number) > 0 ? Math.max(500, Math.min(600000, Math.round(r.budgetMs as number))) : 0) : D.budgetMs, // RCS-011: 0 = no wall-clock cut (Spider has none: the run ends on its fixed work, so the result is the same on every machine); a budget is a Solvarium option and a run it cut says timedOut
    varLoad: pick(r.varLoad, VAR_LOAD_MODES as readonly string[], D.varLoad), // L-11: Variable load, 'off' = today (varLoad.js); the day grid reads it in engineOptions.js, the Spider leveller through rcsLevelExtras
    hammockMin: pick(r.hammockMin, HAMMOCK_MIN, D.hammockMin), // RCS-012: the hammock minimum under levelling (Spider profile), 'off' = hammocks book nothing
    priorFirst: r.priorFirst === true, ignorePrior: r.ignorePrior === true, // PRIOROPER Y (the propagated Prior outranks the priority field) / N (the Prior column is ignored); N wins, opt-in
    minimizeParallel: r.minimizeParallel === true, effectivePriority: r.effectivePriority === true, phasePriority: r.phasePriority === true, teams: r.teams === true, // Spider RSC options (RCS-013, RCS-002, ASG-003), opt-in; relative priority has no option: Spider always observes it (PRD 6.9)
    materials: r.materials === true, funding: r.funding === true, // stock balance (F59) and funding (F64) inside the leveller (RCS-004, RCS-015, MAT-003, FIN-002), opt-in
    limits: normalizeLimits(r.limits), // funding / material limits (RCS-015), opt-in
    levelRes, showReport: r.showReport !== false, showBefore: !!r.showBefore,
    // what a run switches on afterwards: the F53 detailed schedule, the CPM ghost on the Gantt (peaks and costs are the F19 chain flags; splitting into resource periods is not in the engine)
    output: { detailed: !!(outRec && outRec.detailed === true), compare: !!(outRec && outRec.compare === true) },
  };
}
/** the opt-in options of a Spider levelling, explicit so a run without them clears them (spiderLevelRun merges over the version's last levelling): spiderLevel.js normalizeLevelOptions drops the false ones */
export const rcsLevelExtras = (rcs: Partial<RcsOptionsRecord>, limits: unknown[] = [], { phase = null, relative = null, teams = null }: { phase?: unknown; relative?: unknown; teams?: unknown } = {}) => { // phase / relative / teams: resolved from the project by levelRun.js
  const eff = rcs.effectivePriority === true, ign = rcs.ignorePrior === true, first = rcs.priorFirst === true && !ign, ph = rcs.phasePriority === true && phase ? phase : null, rel = relative;
  return { ignorePrior: ign, minimizeParallel: rcs.minimizeParallel === true, useLoadMin: rcs.varLoad === 'minimum', varLoad: rcs.varLoad === 'spider' || rcs.varLoad === 'extend' ? rcs.varLoad : null, // L-11: minimum = RCS-014 useLoadMin, spider / extend = crew rows and pools take a range, extend lengthens (spiderLevel.js)
    hammockMin: rcs.hammockMin && HAMMOCK_MIN.includes(rcs.hammockMin) && rcs.hammockMin !== 'off' ? rcs.hammockMin : null, limits, teams: rcs.teams === true ? teams : null, priorityModel: { effective: eff, ...(first ? { first: true } : {}), ...(rel ? { relative: rel } : {}), ...(ph ? { phase: ph } : {}) } }; // effective is explicit: the engine default is ON (RSC30), the window's unchecked box means own Prior only
};
// which engine runs a method on the active profile; null = not in SchedMate. o.previous = a Spider plan is on screen to start from (Previous version)
export function rcsMethod(method: string, profile: string, o: { previous?: boolean } = {}): RcsMethodResolution {
  const spider = profile === 'spider';
  switch (method) {
    case 'standard': return spider ? { run: 'spider-advance', note: 'same-kernel' } : { run: 'airl', note: 'airl-pass' };
    // ASSUMED: Spider's Advanced operator is unpublished (Q11); the documented probes RSC04 / RSC25 give Standard's order, so the day grid runs the AIRL pass
    case 'advanced': return spider ? { run: 'spider-advance', note: 'advance' } : { run: 'airl', note: 'advanced-airl' };
    case 'optimization': return spider ? { run: 'spider-variants', note: 'variants' } : { run: 'airl-search', note: 'memetic' };
    case 'optimizationPlus': return spider ? { run: 'spider-variants', note: 'variants-plus' } : { run: 'airl-search', note: 'memetic-deep' };
    default: return o.previous ? (spider ? { run: 'spider-advance', note: 'previous-run' } : { run: 'airl', note: 'previous-order' }) : { run: null, note: 'no-previous' };
  }
}
// what the leveller honours, against Spider's list ('yes' modelled, 'no' not modelled; evidence in spiderRsc.js / HANDOFF.md)
export const RCS_SUPPORT = {
  renewable: 'yes', crews: 'yes', skills: 'yes', resourceCalendars: 'yes', prior: 'yes', delayReason: 'yes', resourceDeps: 'yes', eventDriven: 'yes',
  variableLoad: 'partial', limits: 'yes', materials: 'yes', funding: 'yes', effectivePriority: 'yes', relativePriority: 'yes', phasePriority: 'yes', interruptions: 'yes', minimizeParallel: 'yes', hammockMin: 'yes', teams: 'yes', previousVersion: 'yes', priorOper: 'yes', availability: 'yes', // priorOper: first = ASSUMED reading of PRIOROPER Y (spiderRsc.js), ignorePrior = probe RSC31
} as const;

const SCRIPT_TYPE: Record<RcsMethodName, string> = { standard: 'STANDARD', advanced: 'ADVANCED', optimization: 'OPTIM', optimizationPlus: 'OPTIMPLUS', previous: 'PREVVER' };
export const SCRIPT_PRIOR: Record<string, string> = { start: 'Start', alapStart: 'AlapStart', asapStart: 'AsapStart', alapFinish: 'AlapFin', asapFinish: 'AsapFin' };
// prev = { code, ver, storage } of the chosen previous version: Spider's PREVVER also needs PROJSETPRECPROJ(code, ver, storage) (Scheduling Options reference 3.1)
export function rcsScriptLine(o?: Partial<RcsOptionsRecord> | null, prev: { code: string; ver: string | number; storage: string } | null = null): string {
  const n = normalizeRcsOptions(o), pre = n.method === 'previous' && prev ? `PROJSETPRECPROJ(${prev.code}, ${prev.ver}, ${prev.storage}) ; ` : '';
  return `PROJSETSCHED(TYPE:${SCRIPT_TYPE[n.method]}, DIRFORW:Y, PRIOR:${SCRIPT_PRIOR[n.field] || 'Start'}, ORDERASC:${n.direction === 'asc' ? 'Y' : 'N'}${n.ignorePrior ? ', PRIOROPER:N' : ''}) ; ${pre}PROJCALCSCHEDRES()`;
}

/** levelMap { resCode: false } = do not level. Returns a new project (or the same one when nothing changes); Spider's f_UseInSched = No means
 *  unlimited capacity in the levelling (spiderRsc.js readSpiderResourceModel), overloads still show in the plan. */
export function setResourceLevelling<P extends { spiderSource?: { resources?: Array<Record<string, unknown>>; [k: string]: unknown } | null }>(project: P, levelMap: Record<string, boolean>): P {
  const src = project && project.spiderSource;
  if (!src || !Array.isArray(src.resources)) return project;
  let changed = false;
  const resources = src.resources.map(r => {
    const want = levelMap[String(r.Code)] === false ? 'No' : 'Yes', cur = String(r.f_UseInSched || 'Yes') === 'No' ? 'No' : 'Yes';
    if (want === cur) return r;
    changed = true;
    return { ...r, f_UseInSched: want };
  });
  return changed ? { ...project, spiderSource: { ...src, resources } } : project;
}
export const levelledResources = (project?: { spiderSource?: { resources?: Array<Record<string, unknown>> } | null } | null): Record<string, boolean> | null => {
  const src = project && project.spiderSource;
  if (!src) return null;
  return Object.fromEntries((src.resources || []).map(r => [String(r.Code), String(r.f_UseInSched || 'Yes') !== 'No']));
};

// ---------------------------------------------------------------- P6 scheduling options (an imported XER)
export function p6Options(xerText: string | null | undefined): { present: boolean; rows: unknown[]; opts: Record<string, unknown> } | null {
  if (!xerText) return null;
  try { const r = readSchedOptions(parseXER(xerText)); return { present: r.present, rows: r.rows, opts: r.opts }; } catch { return null; }
}
/** the P6 minute CPM of the file with edited options: finish (ms) and critical count, file options vs edited */
export function p6WhatIf(xerText: string, override: P6CalcOverrides = {}, unit = 60000): { file?: { ok: boolean; finish?: number; critical?: number; error?: string }; edited?: { ok: boolean; finish?: number; critical?: number; error?: string }; error?: string } {
  try {
    const net = networkFromXer(xerText, { unit });
    const U = 3600000 / unit;
    const o: Record<string, unknown> = { ...net.options };
    if (override.progress) { o.override = override.progress === 'Progress override'; o.actualDates = override.progress === 'Actual dates'; o.retained = !o.override && !o.actualDates; o.progress = override.progress; }
    if (override.lagCal) o.lagCal = override.lagCal;
    if (override.floatType) o.floatType = override.floatType;
    if (override.criticalHours != null) o.criticalUnits = Math.round(override.criticalHours * U);
    if (typeof override.useExpectEnd === 'boolean') o.useExpectEnd = override.useExpectEnd;
    if (typeof override.multiPath === 'boolean') o.multiPath = override.multiPath;
    const run = (opts: Record<string, unknown>) => { const r = engineApi.p6Cpm({ ...net, _prep: undefined, options: opts }, {}, solveTimeCpm); return r.ok ? { ok: true, finish: r.finish, critical: Array.from(r.critical).filter(Boolean).length } : { ok: false, error: r.error }; };
    return { file: run(net.options), edited: run(o) };
  } catch (e: unknown) { return { error: (e instanceof Error && e.message) || String(e) }; }
}
