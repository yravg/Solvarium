// XLG-1 / XLG-2 Excel sync window logic (F114): the imported vessel Gantt as rows of bars, a push of one bar by n days and the
// standard-sequence notes. Pure; the window commits the pushed project through api.commit (undo, CPM ripple).
//   vesselRows(project, cpm, meta) -> [{ id, name, bars: [{ id, label, start, end, moved }] }]
//       one row per vessel resource in project order, bars by ES; start = ES, end = EF (engine days, end exclusive);
//       moved = ES differs from the bar's offset in the workbook as imported (meta.asPlanned)
//   pushBar(project, id, days, alone = false) -> { project } | { error: 'missing' | 'days' | 'pull' | 'unsolved' }
//       days = a whole number, not 0, working days of the calendar the bar's incoming lag counts on; that lag (its first link: START or the bar
//       before it on the row) grows by days, so the later bars of the row ripple through CPM; a pull below lag 0 is refused (nothing moves
//       left of its predecessor by itself).
//       alone (F114 / F145 "This bar only"): every link out of the bar takes back the working days its start or finish moved, counted on the
//       bar's own calendar (a lead below 0), so its successors stay; 'unsolved' when the schedule before or after does not solve
//   linkAfter(project, beforeId, afterId, lag = 0, type = 'FS') -> { project } | { error: 'missing' | 'linked' }   the sequence panel's Link-after
//       (lag = the rule's min gap, F145 Resolve) and F145's Add link
//   setLink(project, beforeId, afterId, patch) -> { project } | { error: 'missing' | 'lag' | 'type' }   patch { type?, lag? } changes the link
//       beforeId -> afterId (lag a whole number of days), null removes it (F145 cross-vessel links)
//   crossPairs(project, cpm, meta, rule) -> [{ platform, before, after }]   the bar pairs a cross-vessel rule covers (F145, board 3): rule = { id,
//       before: { vessel, step }, after: { vessel, step }, type, lag, applies: 'all' | [code] }, vessel = a resource id, step = a sequence PHASES key
//       or '*' (every bar of the vessel); per platform of platformsOf in applies, every before bar on it x every after bar on it (platformOf the label)
//   setCrossRule(project, cpm, meta, rule, id = rule.id) -> { project, pairs } | { error: 'same' | 'lag' | 'type' | 'none' | 'missing' }   adds or
//       edits rule id (rule null removes it): the links of its old pairs it no longer covers go, every pair it covers gets its type and lag (changed
//       when linked, else added); the rules live in project.ext.F145.cross, so one api.commit carries the rule and its links (one undo).
//       'same' = both sides on one vessel, 'none' = it covers no bar pair, 'missing' = no rule id to remove
//   breakKey(violation) -> 'platform|beforeId|afterId'   the key of a break F114 keeps with a note ({ kept: [key], notes: { key: text } })
//   platformsOf(meta) -> [{ code, donor }]   the platforms the sequence check judges: the workbook's platform list, else the codes the
//       import saw on two or more vessel rows (meta.suggestedLinks)
//   sequenceOf(project, cpm, meta, rules?, exceptions?) -> sequenceCheck result over the bars (rules / exceptions: F145 saved rules)
import { sequenceCheck, phaseOf, platformOf } from '../../analysis/xlg/sequence.ts';
import { solveCPM, advanceWork, minStartForFinish, snapStart } from '../../engine/engine.js';

export interface VesselBar {
  id: string;
  label: string;
  start: number;
  end: number;
  moved: boolean;
}

export interface VesselRow {
  id: string;
  name: string;
  bars: VesselBar[];
}

export interface CrossRuleSide {
  vessel: string;
  step: string;
}

export interface CrossRule {
  id: string;
  before: CrossRuleSide;
  after: CrossRuleSide;
  type: string;
  lag: number;
  applies: 'all' | string[];
}

export interface CrossPair {
  platform: string;
  before: string;
  after: string;
}

// one sequence break (a sequenceCheck violation) as the key F114 keeps and F145 resolves
export const breakKey = (v: { platform: string; before: { id: string }; after: { id: string } }): string => v.platform + '|' + v.before.id + '|' + v.after.id;

export function vesselRows(project: any, cpm: any, meta?: any): VesselRow[] {
  const planned = (meta && meta.asPlanned) || {};
  return project.resources.map((r: any) => ({
    id: r.id, name: r.name,
    bars: project.activities.filter((a: any) => a.req && a.req[r.id] && a.id !== 'START' && cpm.ES[a.id] != null)
      .map((a: any) => ({ id: a.id, label: a.name, start: cpm.ES[a.id], end: cpm.EF[a.id], moved: planned[a.id] != null && planned[a.id].offset !== cpm.ES[a.id] }))
      .sort((a: VesselBar, b: VesselBar) => a.start - b.start || (a.id < b.id ? -1 : 1)),
  })).filter((r: VesselRow) => r.bars.length);
}

export function pushBar(
  project: any,
  id: string | null,
  days: number,
  alone = false,
): { project: Record<string, any>; error?: undefined } | { error: 'missing' | 'days' | 'pull' | 'unsolved'; project?: undefined } {
  if (!Number.isInteger(days) || days === 0) return { error: 'days' };
  const act = project.activities.find((a: any) => a.id === id);
  if (!act || !act.preds || !act.preds.length || id == null) return { error: 'missing' };
  const lag = (act.preds[0].lag || 0) + days;
  if (lag < 0) return { error: 'pull' };
  const pushed = { ...project, activities: project.activities.map((a: any) => (a === act ? { ...a, preds: a.preds.map((p: any, i: number) => (i ? p : { ...p, lag })) } : a)) };
  if (!alone) return { project: pushed };
  // a lag out of the bar counts working days of the bar's calendar from its start (SS, SF) or finish (FS, FF): take back the working days that
  // point moved, which is not `days` when the link into the bar counts on another calendar
  const was = solveCPM(project), now = solveCPM(pushed);
  if (!was.ok || !now.ok) return { error: 'unsolved' };
  const calOf = (a: any) => project.calendars[a.cal || project.defaultCal], cal = calOf(act), wd = (t: number) => cal.idxBefore[Math.max(0, Math.min(t, cal.horizon + 1))];
  // the successor's implied start through this link (engine.js impliedStart), the bar at (S, F)
  const implied = (a: any, type: string, lagVal: number, S: number, F: number): number => {
    const from = type === 'SS' || type === 'SF' ? S : F, x = advanceWork(cal, from, lagVal);
    return type === 'FF' || type === 'SF' ? minStartForFinish(calOf(a), x, a.dur) : x;
  };
  const lagFor = (a: any, p: any): number => {
    const type = p.type || 'FS', lagVal = p.lag || 0, start = type === 'SS' || type === 'SF';
    const guess = lagVal - (start ? wd(now.ES[id]) - wd(was.ES[id]) : wd(now.EF[id]) - wd(was.EF[id]));
    const target = implied(a, type, lagVal, was.ES[id], was.EF[id]), cs = calOf(a), work = (x: number) => snapStart(cs, x, a.dur);
    // a point on a non-working day (lag 0 from a Friday finish) cannot always be reached from the new side: then the lag that keeps the
    // successor's first working day, else the guess
    // shortcut: when the old point sits on a non-working day (lag 0 from a Friday finish) and the successor is FF / SF or works that day,
    // no lag reproduces it and the successor shifts one or two working days (about 3.5 % of a mixed-calendar sweep); upgrade with a pinned
    // start (SNET) on the successor if planners need it exact there
    const near = [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6, -7, 7].map(k => guess + k);
    return near.find(l => implied(a, type, l, now.ES[id], now.EF[id]) === target) ?? near.find(l => work(implied(a, type, l, now.ES[id], now.EF[id])) === work(target)) ?? guess;
  };
  const back = (a: any) => ((a.preds || []).some((p: any) => p.id === id) ? { ...a, preds: a.preds.map((p: any) => (p.id === id ? { ...p, lag: lagFor(a, p) } : p)) } : a);
  return { project: { ...pushed, activities: pushed.activities.map((a: any) => (a.id === id ? a : back(a))) } };
}

export function linkAfter(
  project: any,
  beforeId: string,
  afterId: string,
  lag = 0,
  type = 'FS',
): { project: Record<string, any>; error?: undefined } | { error: 'missing' | 'linked'; project?: undefined } {
  const after = project.activities.find((a: any) => a.id === afterId);
  if (!after || !project.activities.some((a: any) => a.id === beforeId)) return { error: 'missing' };
  if ((after.preds || []).some((p: any) => p.id === beforeId)) return { error: 'linked' };
  return { project: { ...project, activities: project.activities.map((a: any) => (a === after ? { ...a, preds: [...(a.preds || []), { id: beforeId, type, lag }] } : a)) } };
}

export const LINK_TYPES = ['FS', 'SS', 'FF', 'SF'];
export function setLink(
  project: any,
  beforeId: string,
  afterId: string,
  patch: { type?: string; lag?: number } | null,
): { project: Record<string, any>; error?: undefined } | { error: 'missing' | 'lag' | 'type'; project?: undefined } {
  const after = project.activities.find((a: any) => a.id === afterId);
  if (!after || !(after.preds || []).some((p: any) => p.id === beforeId)) return { error: 'missing' };
  if (patch && patch.lag !== undefined && !Number.isInteger(patch.lag)) return { error: 'lag' };
  if (patch && patch.type !== undefined && !LINK_TYPES.includes(patch.type)) return { error: 'type' };
  const preds = patch ? after.preds.map((p: any) => (p.id === beforeId ? { ...p, ...patch } : p)) : after.preds.filter((p: any) => p.id !== beforeId);
  return { project: { ...project, activities: project.activities.map((a: any) => (a === after ? { ...a, preds } : a)) } };
}

const sideBars = (rows: VesselRow[], side: CrossRuleSide, code: string, pfs: Array<{ code: string; donor: string | null }>): VesselBar[] => ((rows.find(r => r.id === side.vessel) || { bars: [] }).bars || [])
  .filter(b => (side.step === '*' || phaseOf(b.label) === side.step) && platformOf(b.label, pfs) === code);
export function crossPairs(project: any, cpm: any, meta: any, rule: CrossRule): CrossPair[] {
  const rows = vesselRows(project, cpm, meta), pfs = platformsOf(meta);
  return pfs.map(p => p.code).filter(c => rule.applies === 'all' || (rule.applies || []).includes(c))
    .flatMap(code => sideBars(rows, rule.before, code, pfs).flatMap(b => sideBars(rows, rule.after, code, pfs).map(a => ({ platform: code, before: b.id, after: a.id }))));
}

export function setCrossRule(
  project: any,
  cpm: any,
  meta: any,
  rule: CrossRule | null,
  id: string | undefined = rule ? rule.id : undefined,
): { project: Record<string, any>; pairs: CrossPair[]; error?: undefined } | { error: 'same' | 'lag' | 'type' | 'none' | 'missing'; project?: undefined; pairs?: undefined } {
  const ext = (project.ext && project.ext.F145) || {}, rules: CrossRule[] = ext.cross || [], was = rules.find(r => r.id === id);
  if (!rule && !was) return { error: 'missing' };
  if (rule && (!rule.before || !rule.after || rule.before.vessel === rule.after.vessel)) return { error: 'same' };
  if (rule && !Number.isInteger(rule.lag)) return { error: 'lag' };
  if (rule && !LINK_TYPES.includes(rule.type)) return { error: 'type' };
  const pairs = rule ? crossPairs(project, cpm, meta, rule) : [], key = (p: CrossPair) => p.before + '>' + p.after, keep = new Set(pairs.map(key));
  if (rule && !pairs.length) return { error: 'none' };
  let out = project;
  for (const p of was ? crossPairs(project, cpm, meta, was) : []) if (!keep.has(key(p))) out = setLink(out, p.before, p.after, null).project || out;
  if (rule) for (const p of pairs) out = setLink(out, p.before, p.after, { type: rule.type, lag: rule.lag }).project || linkAfter(out, p.before, p.after, rule.lag, rule.type).project || out;
  const cross = !rule ? rules.filter(r => r.id !== id) : was ? rules.map(r => (r.id === id ? rule : r)) : [...rules, rule];
  return { project: { ...out, ext: { ...(out.ext || {}), F145: { ...ext, cross } } }, pairs };
}

export function platformsOf(meta?: any): Array<{ code: string; donor: string | null }> {
  const listed = (meta && meta.platforms) || [];
  return listed.length ? listed : [...new Set(((meta && meta.suggestedLinks) || []).map((l: any) => l.token).filter(Boolean) as string[])].map(code => ({ code, donor: null }));
}

export function sequenceOf(project: any, cpm: any, meta?: any, rules?: any, exceptions?: any) {
  const platforms = platformsOf(meta);
  const acts = project.activities.filter((a: any) => a.id !== 'START' && cpm.ES[a.id] != null).map((a: any) => ({ id: a.id, label: a.name || '', start: cpm.ES[a.id], end: cpm.EF[a.id] }));
  return sequenceCheck({ acts, platforms, ...(rules ? { rules } : {}), ...(exceptions ? { exceptions } : {}) });
}
