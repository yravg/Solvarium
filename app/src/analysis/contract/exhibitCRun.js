// Contract tab (CT-07) · Exhibit C run: schedule facts from the open project, and the excChecks pack for the project's form. Pure, no I/O.
// factsFromProject(project, cpm) -> facts for analysis/xlg/excChecks.js. A fact the schedule cannot show is left out, so its check reads 'open'
//   (native file name and the look-ahead issue are not in the project: never guessed).
// packFor(ct01, project, cpm, dataDateIso) -> pack | null (null without agreement.form or an unknown form)
//   ct01.scheduleReq overrides the form defaults; ct01.exhibitC = { evidence:{id:[file]}, ticks:{id:{by,at}}, subs:{id:{submitted?,approved?}} }
//   anchors.ED = agreement.commencementDate, else signedDate; without it the submissions are empty.
import { exhibitCFor } from './scheduleReq.js';

const depth = (a) => (a.wbs ? String(a.wbs).split('/').filter((s) => s.trim()).length : 0);

export function factsFromProject(project, cpm) {
  const acts = ((project && project.activities) || []).filter((a) => a.kind !== 'WBS' && a.kind !== 'LOE');
  if (!acts.length) return {};
  const f = {}, preds = new Set(), hasSucc = new Set();
  for (const a of acts) for (const p of a.preds || []) { preds.add(a.id); hasSucc.add(p.id); }
  const levels = Math.max(...acts.map(depth));
  f.wbs = { levels, withoutL4: acts.filter((a) => depth(a) < 4).length };
  f.rollup = { coded: acts.filter((a) => a.wbs).length, of: acts.length };
  f.calendars = Object.entries(project.calendars || {}).map(([name, c]) => ({ name, days: (c.week || []).filter(Boolean).length }));
  f.openEnds = { noSucc: acts.filter((a) => !hasSucc.has(a.id)).length, noPred: acts.filter((a) => !preds.has(a.id)).length };
  f.timeBasis = { unit: 'day', hourOnly: 0 }; // shortcut: the day-grid engine has no hour-only tasks; upgrade when hourly units exist
  if (cpm && cpm.TF) {
    f.floats = { free: !!cpm.FF, total: true };
    f.critical = { count: acts.filter((a) => cpm.TF[a.id] <= 0).length, method: 'longest path (total float 0)' };
  }
  return f;
}

export function packFor(ct01, project, cpm, dataDate) {
  const a = (ct01 && ct01.agreement) || {}, base = a.form ? exhibitCFor(a.form, ct01.scheduleReq || {}) : null;
  if (!base) return null;
  const ex = ct01.exhibitC || {}, ED = a.commencementDate || a.signedDate || '';
  return {
    id: a.form, dataDate, anchors: ED ? { ED } : {}, facts: factsFromProject(project, cpm), auto: base.auto,
    manual: base.manual.map((m) => ({ ...m, evidence: (ex.evidence || {})[m.id] || [], ...((ex.ticks || {})[m.id] ? { ticked: ex.ticks[m.id] } : {}) })),
    submissions: ED ? base.submissions.map((s) => ({ ...s, ...((ex.subs || {})[s.id] || {}) })) : [],
  };
}
