// XLG-1 / XLG-2 Excel sync window logic (F114): the imported vessel Gantt as rows of bars, a push of one bar by n days and the
// standard-sequence notes. Pure; the window commits the pushed project through api.commit (undo, CPM ripple).
//   vesselRows(project, cpm, meta) -> [{ id, name, bars: [{ id, label, start, end, moved }] }]
//       one row per vessel resource in project order, bars by ES; start = ES, end = EF (engine days, end exclusive);
//       moved = ES differs from the bar's offset in the workbook as imported (meta.asPlanned)
//   pushBar(project, id, days, alone = false) -> { project } | { error: 'missing' | 'days' | 'pull' }
//       days = a whole number, not 0; the bar's incoming lag (its first link: START or the bar before it on the row) grows by days, so the
//       later bars of the row ripple through CPM; a pull below lag 0 is refused (nothing moves left of its predecessor by itself).
//       alone (F114 "This bar only"): every link out of the bar takes the days back (lag - days, a lead below 0), so its successors stay
//       shortcut: exact on a continuous calendar; on a working calendar a lead counts working days, a successor can shift by a weekend
//   linkAfter(project, beforeId, afterId, lag = 0, type = 'FS') -> { project } | { error: 'missing' | 'linked' }   the sequence panel's Link-after
//       (lag = the rule's min gap, F145 Resolve) and F145's Add link
//   setLink(project, beforeId, afterId, patch) -> { project } | { error: 'missing' | 'lag' | 'type' }   patch { type?, lag? } changes the link
//       beforeId -> afterId (lag a whole number of days), null removes it (F145 cross-vessel links)
//   breakKey(violation) -> 'platform|beforeId|afterId'   the key of a break F114 keeps with a note ({ kept: [key], notes: { key: text } })
//   platformsOf(meta) -> [{ code, donor }]   the platforms the sequence check judges: the workbook's platform list, else the codes the
//       import saw on two or more vessel rows (meta.suggestedLinks)
//   sequenceOf(project, cpm, meta, rules?, exceptions?) -> sequenceCheck result over the bars (rules / exceptions: F145 saved rules)
import { sequenceCheck } from '../../analysis/xlg/sequence.js';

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
  const back = (a) => (alone && (a.preds || []).some(p => p.id === id) ? { ...a, preds: a.preds.map(p => (p.id === id ? { ...p, lag: (p.lag || 0) - days } : p)) } : a);
  return { project: { ...project, activities: project.activities.map(a => (a === act ? { ...a, preds: a.preds.map((p, i) => (i ? p : { ...p, lag })) } : back(a))) } };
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
