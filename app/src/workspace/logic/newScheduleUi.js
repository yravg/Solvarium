// New schedule wizard screens (F190, docs/requirements/new-schedule.prd.md NS-S2, NS-S4 to NS-S6; canvas boards NS02, NS09, NS10), as plain data.
// Pure: no React, no DOM, no storage, no clock. The answer state itself is analysis/newschedule/questions.js; this module only says what the shell shows.
//
// Contract
//   railItems(st, cur)          -> [{ id, key, state }]   one per question; state 'current' | 'skipped' (given from the pack default) | 'done' | 'todo'
//   sourceBadge(source)         -> 'default' | 'file' | 'pdf' | 'you'   the badge key; questions.js 'user' reads as 'you', anything unknown as 'default'
//   stepAfter(cur, dir)         -> question key | 'summary'   dir +1 / -1 on the QUESTIONS order; before the first stays first, after the last is 'summary'
//   missingKeys(st)             -> [key]   questions with no answer yet (a dropped file asks only these)
//   mapNote(cites, key)         -> text | ''   the cite shown under a filled question
//   reviewModel(plan, limit = 8) -> { counts: { matched, added, kept, dropped }, total, rows: [{ id, status, change: [{ key, vals }] }], more, warnings }
//       plan: merge.js mergePlan. status 'matched' | 'added' | 'kept' | 'dropped'; rows list changed matches first, then added, kept, dropped;
//       total = matched + added + kept + dropped; more = rows left out of the first `limit`; warnings = plan.warnings as { key, vals } for i18n.
//   dcmaCard(dcma)              -> { scored, passed, ratio, findings: [{ no, name, status }], na: [{ no, name, why }] }   dcma = preExportDcma result;
//       passed counts 'pass'; findings are the warn / fail rows; N/A is listed, never counted as a pass.
//   barModel(project, dates, crit = null, rows = 8) -> [{ id, name, x, w, crit }]   percent of the span (buildProject dates { id: { start, finish } } ISO,
//       finish inclusive) for the result preview; crit = Set of critical ids; no dates = []
// Refusals: nothing throws; missing input gives the empty answer.
import { QUESTIONS } from '../../analysis/newschedule/questions.js';

const KEYS = QUESTIONS.map(q => q.key);

export function railItems(st, cur) {
  const given = (st && st.given) || {};
  return QUESTIONS.map(q => ({ id: q.id, key: q.key, state: q.key === cur ? 'current' : given[q.key] === 'default' ? 'skipped' : given[q.key] ? 'done' : 'todo' }));
}

export const sourceBadge = (s) => (s === 'user' ? 'you' : s === 'file' || s === 'pdf' ? s : 'default');

export function stepAfter(cur, dir) {
  const i = KEYS.indexOf(cur);
  if (i < 0) return KEYS[0];
  const j = i + (dir < 0 ? -1 : 1);
  return j < 0 ? KEYS[0] : j >= KEYS.length ? 'summary' : KEYS[j];
}

export const missingKeys = (st) => KEYS.filter(k => !(st && st.given && st.given[k]));

export const mapNote = (cites, key) => (cites && typeof cites[key] === 'string' ? cites[key] : '');

const CHG = { dur: 'ws.ns.chg_dur', name: 'ws.ns.chg_name', wbs: 'ws.ns.chg_wbs', preds: 'ws.ns.chg_logic' };

export function reviewModel(plan, limit = 8) {
  const p = plan || {};
  const c = p.counts || {};
  const counts = { matched: c.matched || 0, added: c.added || 0, kept: c.kept || 0, dropped: c.dropped || 0 };
  const all = [
    ...(p.matched || []).filter(m => Object.keys(m.changes || {}).length).map(m => ({ id: m.id, status: 'matched', change: Object.entries(m.changes).filter(([k]) => CHG[k]).map(([k, v]) => ({ key: CHG[k], vals: { to: k === 'preds' ? v.length : v } })) })),
    ...(p.added || []).map(a => ({ id: a.id, status: 'added', change: [{ key: 'ws.ns.chg_under', vals: { wbs: a.wbs || '' } }] })),
    ...(p.kept || []).map(id => ({ id, status: 'kept', change: [] })),
    ...(p.dropped || []).map(id => ({ id, status: 'dropped', change: [] })),
  ];
  const total = counts.matched + counts.added + counts.kept + counts.dropped;
  return { counts, total, rows: all.slice(0, limit), more: Math.max(0, all.length - limit), warnings: (p.warnings || []).map(w => ({ key: 'ws.ns.warn_' + w.kind, vals: { id: w.id, pred: w.pred || '' } })) };
}

export function dcmaCard(dcma) {
  const scored = (dcma && dcma.scored) || [], na = (dcma && dcma.na) || [];
  const passed = scored.filter(r => r.status === 'pass').length;
  return {
    scored: scored.length, passed, ratio: scored.length ? passed / scored.length : 0,
    findings: scored.filter(r => r.status !== 'pass').map(r => ({ no: r.no, name: r.name, status: r.status })),
    na: na.map(r => ({ no: r.no, name: r.name, why: r.why || '' })),
  };
}

export function barModel(project, dates, crit = null, rows = 8) {
  const acts = (project && project.activities) || [], d = dates || {};
  const day = (iso) => Date.parse(iso + 'T00:00:00Z') / 864e5;
  const have = acts.filter(a => d[a.id] && Number.isFinite(day(d[a.id].start)) && Number.isFinite(day(d[a.id].finish)));
  if (!have.length) return [];
  const pick = have.length <= rows ? have : Array.from({ length: rows }, (_, i) => have[Math.floor(i * (have.length - 1) / (rows - 1))]);
  const lo = Math.min(...have.map(a => day(d[a.id].start))), hi = Math.max(...have.map(a => day(d[a.id].finish) + 1)), span = Math.max(1, hi - lo);
  const r1 = (n) => Math.round(n * 10) / 10;
  return pick.map(a => {
    const w = Math.max(1, r1((day(d[a.id].finish) + 1 - day(d[a.id].start)) / span * 100)), x = Math.min(r1((day(d[a.id].start) - lo) / span * 100), 100 - w);
    return { id: a.id, name: a.name || a.id, x, w, crit: !!(crit && crit.has(a.id)) };
  });
}
