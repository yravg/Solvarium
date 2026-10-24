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
//   breakKey(violation) -> 'platform|beforeId|afterId'   the key of a break F114 keeps with a note ({ kept: [key], notes: { key: text } })
//   platformsOf(meta) -> [{ code, donor }]   the platforms the sequence check judges: the workbook's platform list, else the codes the
//       import saw on two or more vessel rows (meta.suggestedLinks)
//   sequenceOf(project, cpm, meta, rules?, exceptions?) -> sequenceCheck result over the bars (rules / exceptions: F145 saved rules)
import { sequenceCheck } from '../../analysis/xlg/sequence.js';
import { solveCPM, advanceWork, minStartForFinish, snapStart } from '../../engine/engine.js';

// one sequence break (a sequenceCheck violation) as the key F114 keeps and F145 resolves
export const breakKey = (v) => v.platform + '|' + v.before.id + '|' + v.after.id;

export function vesselRows(project, cpm, meta) {
  const planned = (meta && meta.asPlanned) || {};
  return project.resources.map(r => ({
    id: r.id, name: r.name,
    bars: project.activities.filter(a => a.req && a.req[r.id] && a.id !== 'START' && cpm.ES[a.id] != null)
      .map(a => ({ id: a.id, label: a.name, start: cpm.ES[a.id], end: cpm.EF[a.id], moved: planned[a.id] != null && planned[a.id].offset !== cpm.ES[a.id] }))
      .sort((a, b) => a.start - b.start || (a.id < b.id ? -1 : 1)),
  })).filter(r => r.bars.length);
}

export function pushBar(project, id, days, alone = false) {
  if (!Number.isInteger(days) || days === 0) return { error: 'days' };
  const act = project.activities.find(a => a.id === id);
  if (!act || !act.preds || !act.preds.length) return { error: 'missing' };
  const lag = (act.preds[0].lag || 0) + days;
  if (lag < 0) return { error: 'pull' };
  const pushed = { ...project, activities: project.activities.map(a => (a === act ? { ...a, preds: a.preds.map((p, i) => (i ? p : { ...p, lag })) } : a)) };
  if (!alone) return { project: pushed };
  // a lag out of the bar counts working days of the bar's calendar from its start (SS, SF) or finish (FS, FF): take back the working days that
  // point moved, which is not `days` when the link into the bar counts on another calendar
  const was = solveCPM(project), now = solveCPM(pushed);
  if (!was.ok || !now.ok) return { error: 'unsolved' };
  const calOf = (a) => project.calendars[a.cal || project.defaultCal], cal = calOf(act), wd = (t) => cal.idxBefore[Math.max(0, Math.min(t, cal.horizon + 1))];
  // the successor's implied start through this link (engine.js impliedStart), the bar at (S, F)
  const implied = (a, type, lag, S, F) => {
    const from = type === 'SS' || type === 'SF' ? S : F, x = advanceWork(cal, from, lag);
    return type === 'FF' || type === 'SF' ? minStartForFinish(calOf(a), x, a.dur) : x;
  };
  const lagFor = (a, p) => {
    const type = p.type || 'FS', lag = p.lag || 0, start = type === 'SS' || type === 'SF';
    const guess = lag - (start ? wd(now.ES[id]) - wd(was.ES[id]) : wd(now.EF[id]) - wd(was.EF[id]));
    const target = implied(a, type, lag, was.ES[id], was.EF[id]), cs = calOf(a), work = (x) => snapStart(cs, x, a.dur);
    // a point on a non-working day (lag 0 from a Friday finish) cannot always be reached from the new side: then the lag that keeps the
    // successor's first working day, else the guess
    // shortcut: when the old point sits on a non-working day (lag 0 from a Friday finish) and the successor is FF / SF or works that day,
    // no lag reproduces it and the successor shifts one or two working days (about 3.5 % of a mixed-calendar sweep); upgrade with a pinned
    // start (SNET) on the successor if planners need it exact there
    const near = [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6, -7, 7].map(k => guess + k);
    return near.find(l => implied(a, type, l, now.ES[id], now.EF[id]) === target) ?? near.find(l => work(implied(a, type, l, now.ES[id], now.EF[id])) === work(target)) ?? guess;
  };
  const back = (a) => ((a.preds || []).some(p => p.id === id) ? { ...a, preds: a.preds.map(p => (p.id === id ? { ...p, lag: lagFor(a, p) } : p)) } : a);
  return { project: { ...pushed, activities: pushed.activities.map(a => (a.id === id ? a : back(a))) } };
}

export function linkAfter(project, beforeId, afterId, lag = 0, type = 'FS') {
  const after = project.activities.find(a => a.id === afterId);
  if (!after || !project.activities.some(a => a.id === beforeId)) return { error: 'missing' };
  if ((after.preds || []).some(p => p.id === beforeId)) return { error: 'linked' };
  return { project: { ...project, activities: project.activities.map(a => (a === after ? { ...a, preds: [...(a.preds || []), { id: beforeId, type, lag }] } : a)) } };
}

export const LINK_TYPES = ['FS', 'SS', 'FF', 'SF'];
export function setLink(project, beforeId, afterId, patch) {
  const after = project.activities.find(a => a.id === afterId);
  if (!after || !(after.preds || []).some(p => p.id === beforeId)) return { error: 'missing' };
  if (patch && patch.lag !== undefined && !Number.isInteger(patch.lag)) return { error: 'lag' };
  if (patch && patch.type !== undefined && !LINK_TYPES.includes(patch.type)) return { error: 'type' };
  const preds = patch ? after.preds.map(p => (p.id === beforeId ? { ...p, ...patch } : p)) : after.preds.filter(p => p.id !== beforeId);
  return { project: { ...project, activities: project.activities.map(a => (a === after ? { ...a, preds } : a)) } };
}

export function platformsOf(meta) {
  const listed = (meta && meta.platforms) || [];
  return listed.length ? listed : [...new Set(((meta && meta.suggestedLinks) || []).map(l => l.token).filter(Boolean))].map(code => ({ code, donor: null }));
}

export function sequenceOf(project, cpm, meta, rules, exceptions) {
  const platforms = platformsOf(meta);
  const acts = project.activities.filter(a => a.id !== 'START' && cpm.ES[a.id] != null).map(a => ({ id: a.id, label: a.name || '', start: cpm.ES[a.id], end: cpm.EF[a.id] }));
  return sequenceCheck({ acts, platforms, ...(rules ? { rules } : {}), ...(exceptions ? { exceptions } : {}) });
}
