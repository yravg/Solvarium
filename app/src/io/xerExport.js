// Export one stored project version (Projects store cutoff) to a P6 .xer (F03). Read-only: loads the version
// payload, writes TASK status, actuals, remaining work and PROJECT data date through projectToXER / writeBackXER,
// and returns the file text, its name (project code · version label · data date) and the pre-export check.
// Revision provenance: against the version it came from (the previous one by default) the export keeps each
// surviving activity's task_id, lists inserted / removed / re-timed activities and the links bridged across a
// removed one, and writes that as a "Revision note" project notebook (MEMOTYPE + WBSMEMO on the project WBS node).
import { projectToXER, parseXER, writeXER } from './xer.js';
import { checkExport } from './xerCheck.js';

const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const slug = s => String(s || '').trim().replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '');
const TASK0 = 4000; // engine toXER numbers tasks from 4001

/** What changed from `prev` to `cur`: inserted, removed, duration changes and the links bridged across removed activities. */
export function provenance(prev, cur) {
  const P = new Map(prev.activities.map(a => [a.id, a])), C = new Map(cur.activities.map(a => [a.id, a]));
  const inserted = cur.activities.filter(a => !P.has(a.id)).map(a => a.id);
  const removed = prev.activities.filter(a => !C.has(a.id)).map(a => a.id);
  const durations = cur.activities.filter(a => P.has(a.id) && P.get(a.id).dur !== a.dur).map(a => ({ id: a.id, before: P.get(a.id).dur, after: a.dur }));
  const bridged = [];
  for (const r of removed) {
    const preds = (P.get(r).preds || []).map(p => p.id).filter(id => C.has(id));
    for (const s of prev.activities.filter(a => (a.preds || []).some(p => p.id === r) && C.has(a.id)))
      for (const from of preds) if ((C.get(s.id).preds || []).some(p => p.id === from)) bridged.push({ removed: r, from, to: s.id });
  }
  return { inserted, removed, durations, bridged };
}

export function changeNote(prov, fromLabel, toLabel) {
  const L = [`${toLabel} from ${fromLabel}.`];
  if (prov.inserted.length) L.push(`Inserted (${prov.inserted.length}): ${prov.inserted.join(', ')}.`);
  if (prov.removed.length) L.push(`Removed (${prov.removed.length}): ${prov.removed.join(', ')}.`);
  if (prov.bridged.length) L.push(`Bridged links: ${prov.bridged.map(b => `${b.from} → ${b.to} across ${b.removed}`).join('; ')}.`);
  if (prov.durations.length) L.push(`Durations changed (${prov.durations.length}): ${prov.durations.map(d => `${d.id} ${d.before} → ${d.after} d`).join(', ')}.`);
  if (L.length === 1) L.push('No activity changes.');
  return L.join(' ');
}

// Renumber task_id so activities that exist in `prev` keep the id they had in its export; new ones follow on.
function stableIds(px, prev, note) {
  const idOf = new Map(prev.activities.map((a, i) => [a.id, TASK0 + 1 + i]));
  let next = TASK0 + prev.activities.length;
  const map = {};
  for (const r of px.tables.TASK.rows) map[r.task_id] = String(idOf.get(r.task_code) ?? ++next);
  for (const r of px.tables.TASK.rows) r.task_id = map[r.task_id];
  for (const r of (px.tables.TASKPRED || { rows: [] }).rows) { r.task_id = map[r.task_id] ?? r.task_id; r.pred_task_id = map[r.pred_task_id] ?? r.pred_task_id; }
  for (const r of (px.tables.TASKRSRC || { rows: [] }).rows) r.task_id = map[r.task_id] ?? r.task_id;
  const proj = px.tables.PROJECT.rows[0], root = px.tables.PROJWBS.rows.find(w => w.proj_node_flag === 'Y') || px.tables.PROJWBS.rows[0];
  px.tables.MEMOTYPE = { fields: ['memo_type_id', 'seq_num', 'eps_flag', 'proj_flag', 'wbs_flag', 'task_flag', 'memo_type'], rows: [{ memo_type_id: 9001, seq_num: 1, eps_flag: 'N', proj_flag: 'Y', wbs_flag: 'Y', task_flag: 'N', memo_type: 'Revision note' }] };
  px.tables.WBSMEMO = { fields: ['wbs_memo_id', 'proj_id', 'wbs_id', 'memo_type_id', 'wbs_memo'], rows: [{ wbs_memo_id: 9101, proj_id: proj.proj_id, wbs_id: root.wbs_id, memo_type_id: 9001, wbs_memo: note }] };
  return writeXER(px);
}

export async function exportVersionXER(E, store, cid, { from } = {}) {
  const p = (await store.projects()).find(x => (x.cutoffs || []).some(c => c.id === cid));
  if (!p) throw new Error('Version not found');
  const c = p.cutoffs.find(x => x.id === cid);
  const { project, startDate } = await store.loadVersion(cid);
  const start = startDate || c.cutoff_date;
  const dataDate = project.dataDate != null ? addDays(start, project.dataDate) : c.cutoff_date;
  const check = checkExport(project);
  const cpm = E.solveCPM(project);
  let text = check.ok ? projectToXER(project, cpm, { cpm: cpm && cpm.ok ? cpm : null, start }) : null;
  const src = from != null ? p.cutoffs.find(x => x.id === from) : p.cutoffs.filter(x => x.ver < c.ver).sort((a, b) => b.ver - a.ver)[0];
  let prov = null, note = '';
  if (src) {
    const prev = (await store.loadVersion(src.id)).project;
    prov = provenance(prev, project); note = changeNote(prov, src.label, c.label);
    if (text) text = stableIds(parseXER(text), prev, note);
  }
  return { name: [p.code, c.label, dataDate].map(slug).join('_') + '.xer', text, check, dataDate, label: c.label, code: p.code, provenance: prov, note };
}
