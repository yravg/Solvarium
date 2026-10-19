// XLG-1 / XLG-2 Excel sync window logic (F114): the imported vessel Gantt as rows of bars, a push of one bar by n days and the
// standard-sequence notes. Pure; the window commits the pushed project through api.commit (undo, CPM ripple).
//   vesselRows(project, cpm, meta) -> [{ id, name, bars: [{ id, label, start, end, moved }] }]
//       one row per vessel resource in project order, bars by ES; start = ES, end = EF (engine days, end exclusive);
//       moved = ES differs from the bar's offset in the workbook as imported (meta.asPlanned)
//   pushBar(project, id, days) -> { project } | { error: 'missing' | 'days' | 'pull' }
//       days = a whole number, not 0; the bar's incoming lag (its first link: START or the bar before it on the row) grows by days, so the
//       later bars of the row ripple through CPM; a pull below lag 0 is refused (nothing moves left of its predecessor by itself)
//   linkAfter(project, beforeId, afterId) -> { project } | { error: 'missing' | 'linked' }   the sequence panel's Link-after: an FS link, lag 0
//   sequenceOf(project, cpm, meta, rules?) -> sequenceCheck result over the bars; platforms = the workbook's platform list, else the codes
//       the import saw on two or more vessel rows (meta.suggestedLinks)
import { sequenceCheck } from '../../analysis/xlg/sequence.js';

export function vesselRows(project, cpm, meta) {
  const planned = (meta && meta.asPlanned) || {};
  return project.resources.map(r => ({
    id: r.id, name: r.name,
    bars: project.activities.filter(a => a.req && a.req[r.id] && a.id !== 'START' && cpm.ES[a.id] != null)
      .map(a => ({ id: a.id, label: a.name, start: cpm.ES[a.id], end: cpm.EF[a.id], moved: planned[a.id] != null && planned[a.id].offset !== cpm.ES[a.id] }))
      .sort((a, b) => a.start - b.start || (a.id < b.id ? -1 : 1)),
  })).filter(r => r.bars.length);
}

export function pushBar(project, id, days) {
  if (!Number.isInteger(days) || days === 0) return { error: 'days' };
  const act = project.activities.find(a => a.id === id);
  if (!act || !act.preds || !act.preds.length) return { error: 'missing' };
  const lag = (act.preds[0].lag || 0) + days;
  if (lag < 0) return { error: 'pull' };
  return { project: { ...project, activities: project.activities.map(a => (a === act ? { ...a, preds: a.preds.map((p, i) => (i ? p : { ...p, lag })) } : a)) } };
}

export function linkAfter(project, beforeId, afterId) {
  const after = project.activities.find(a => a.id === afterId);
  if (!after || !project.activities.some(a => a.id === beforeId)) return { error: 'missing' };
  if ((after.preds || []).some(p => p.id === beforeId)) return { error: 'linked' };
  return { project: { ...project, activities: project.activities.map(a => (a === after ? { ...a, preds: [...(a.preds || []), { id: beforeId, type: 'FS', lag: 0 }] } : a)) } };
}

export function sequenceOf(project, cpm, meta, rules) {
  const listed = (meta && meta.platforms) || [];
  const platforms = listed.length ? listed : [...new Set(((meta && meta.suggestedLinks) || []).map(l => l.token).filter(Boolean))].map(code => ({ code, donor: null }));
  const acts = project.activities.filter(a => a.id !== 'START' && cpm.ES[a.id] != null).map(a => ({ id: a.id, label: a.name || '', start: cpm.ES[a.id], end: cpm.EF[a.id] }));
  return sequenceCheck({ acts, platforms, ...(rules ? { rules } : {}) });
}
