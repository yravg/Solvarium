// Export one stored project version (Projects store cutoff) to a P6 .xer (F03). Read-only: loads the version
// payload, writes TASK status, actuals, remaining work and PROJECT data date through projectToXER / writeBackXER,
// and returns the file text, its name (project code · version label · data date) and the pre-export check.
// Revision provenance: against the version it came from (the previous one by default) the export keeps each
// surviving activity's task_id, lists inserted / removed / re-timed activities and the links bridged across a
// removed one, and writes that as a "Revision note" project notebook (MEMOTYPE + WBSMEMO on the project WBS node).
import { projectToXER, parseXER, writeXER, xerToProject, diffProjects } from './xer.js';
import { checkExport, type ExportCheckResult } from './xerCheck.ts';
import { addUserFields } from './xerUdf.ts';
import { planFor, applyPlan, planDiffs, planLosses } from './xerPlan.ts';
import { loadSpiderCalc } from '../projects/spiderCalc.ts';
import { writeP6XML } from './p6xmlWrite.ts';
import { p6xmlToProject, isP6XML } from './p6xml.ts';
import { writeMSPXML, mspxmlToProject, isMSPXML } from './mspxml.ts';
import { isoAddDays as addDays } from '../util/dates.ts'; // CODE-17

import { wasmXerToP6Xml } from '../engine/ioWasmBridge.ts';

export interface ProvenanceSummary {
  inserted: string[];
  removed: string[];
  durations: { id: string; before: number; after: number }[];
  bridged: { removed: string; from: string; to: string }[];
}

export interface ExportVersionOptions {
  from?: string | number | null;
  res?: Record<string, any> | null;
}

export interface ExportVersionResult {
  name: string;
  text: string | null;
  check: ExportCheckResult;
  dataDate: string;
  label: string;
  code: string;
  provenance: ProvenanceSummary | null;
  note: string;
  project: Record<string, any>;
  plan: Record<string, any> | null;
}

export interface RoundTripResult {
  state: 'ok' | 'diff' | 'unreadable';
  checked: number;
  rows: Record<string, any>[];
  against?: string;
  error?: string;
}

const slug = (s: unknown): string => String(s || '').trim().replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '');
const TASK0 = 4000; // engine toXER numbers tasks from 4001

/** What changed from `prev` to `cur`: inserted, removed, duration changes and the links bridged across removed activities. */
export function provenance(prev: Record<string, any>, cur: Record<string, any>): ProvenanceSummary {
  const P = new Map<string, Record<string, any>>(prev.activities.map((a: Record<string, any>) => [a.id, a])), C = new Map<string, Record<string, any>>(cur.activities.map((a: Record<string, any>) => [a.id, a]));
  const inserted: string[] = cur.activities.filter((a: Record<string, any>) => !P.has(a.id)).map((a: Record<string, any>) => a.id);
  const removed: string[] = prev.activities.filter((a: Record<string, any>) => !C.has(a.id)).map((a: Record<string, any>) => a.id);
  const durations = cur.activities.filter((a: Record<string, any>) => P.has(a.id) && P.get(a.id)!.dur !== a.dur).map((a: Record<string, any>) => ({ id: a.id, before: P.get(a.id)!.dur, after: a.dur }));
  const bridged: { removed: string; from: string; to: string }[] = [];
  for (const r of removed) {
    const preds: string[] = (P.get(r)!.preds || []).map((p: Record<string, any>) => p.id).filter((id: string) => C.has(id));
    for (const s of prev.activities.filter((a: Record<string, any>) => (a.preds || []).some((p: Record<string, any>) => p.id === r) && C.has(a.id)))
      for (const from of preds) if ((C.get(s.id)!.preds || []).some((p: Record<string, any>) => p.id === from)) bridged.push({ removed: r, from, to: s.id });
  }
  return { inserted, removed, durations, bridged };
}

export function changeNote(prov: ProvenanceSummary, fromLabel: string, toLabel: string): string {
  const L = [`${toLabel} from ${fromLabel}.`];
  if (prov.inserted.length) L.push(`Inserted (${prov.inserted.length}): ${prov.inserted.join(', ')}.`);
  if (prov.removed.length) L.push(`Removed (${prov.removed.length}): ${prov.removed.join(', ')}.`);
  if (prov.bridged.length) L.push(`Bridged links: ${prov.bridged.map(b => `${b.from} → ${b.to} across ${b.removed}`).join('; ')}.`);
  if (prov.durations.length) L.push(`Durations changed (${prov.durations.length}): ${prov.durations.map(d => `${d.id} ${d.before} → ${d.after} d`).join(', ')}.`);
  if (L.length === 1) L.push('No activity changes.');
  return L.join(' ');
}

// Renumber task_id so activities that exist in `prev` keep the id they had in its export; new ones follow on.
function stableIds(px: Record<string, any>, prev: Record<string, any>, note: string): string {
  const idOf = new Map<string, number>(prev.activities.map((a: Record<string, any>, i: number) => [a.id, TASK0 + 1 + i]));
  let next = TASK0 + prev.activities.length;
  const map: Record<string, string> = {};
  const mainPid = px.tables.PROJECT.rows[0].proj_id; // external-link stub tasks (other projects) never take an activity's id
  for (const r of px.tables.TASK.rows) map[r.task_id] = String((r.proj_id === mainPid ? idOf.get(r.task_code) : undefined) ?? ++next);
  for (const r of px.tables.TASK.rows) r.task_id = map[r.task_id];
  for (const r of (px.tables.TASKPRED || { rows: [] }).rows) { r.task_id = map[r.task_id] ?? r.task_id; r.pred_task_id = map[r.pred_task_id] ?? r.pred_task_id; }
  for (const r of (px.tables.TASKRSRC || { rows: [] }).rows) r.task_id = map[r.task_id] ?? r.task_id;
  const proj = px.tables.PROJECT.rows[0], root = px.tables.PROJWBS.rows.find((w: Record<string, any>) => w.proj_node_flag === 'Y') || px.tables.PROJWBS.rows[0];
  px.tables.MEMOTYPE = { fields: ['memo_type_id', 'seq_num', 'eps_flag', 'proj_flag', 'wbs_flag', 'task_flag', 'memo_type'], rows: [{ memo_type_id: 9001, seq_num: 1, eps_flag: 'N', proj_flag: 'Y', wbs_flag: 'Y', task_flag: 'N', memo_type: 'Revision note' }] };
  px.tables.WBSMEMO = { fields: ['wbs_memo_id', 'proj_id', 'wbs_id', 'memo_type_id', 'wbs_memo'], rows: [{ wbs_memo_id: 9101, proj_id: proj.proj_id, wbs_id: root.wbs_id, memo_type_id: 9001, wbs_memo: note }] };
  return writeXER(px);
}

// res: the levelled day-grid plan on screen when this version is the open one (an AIRL plan); a Spider version levels by its saved choice (spiderCalc).
// The file carries the app's computed plan (xerPlan.js: progress, minute dates, hours, levelled dates, cost, baseline target dates); `plan` is returned for the round trip.
export async function exportVersionXER(E: Record<string, any>, store: Record<string, any>, cid: string | number, { from, res = null }: ExportVersionOptions = {}): Promise<ExportVersionResult> {
  const p = (await store.projects()).find((x: Record<string, any>) => (x.cutoffs || []).some((c: Record<string, any>) => c.id === cid));
  if (!p) throw new Error('Version not found');
  const c = p.cutoffs.find((x: Record<string, any>) => x.id === cid);
  const { project, startDate } = await store.loadVersion(cid);
  const start = startDate || c.cutoff_date;
  const dataDate = project.dataDate != null ? addDays(start, project.dataDate) : c.cutoff_date;
  const check = checkExport(project);
  const cpm = E.solveCPM(project);
  const calcOf = (id: string | number): Record<string, any> => (store.loadRecords ? loadSpiderCalc(store as any, id as any) : null) || {};
  const calc = calcOf(cid), plan = check.ok ? planFor(project, { profile: calc.profile, level: calc.level, res, cpm, start }) : null;
  if (plan) check.warnings.push(...planLosses(project, plan)); // every field the file rounds or leaves out of the plan
  let text: string | null = check.ok ? projectToXER(project, res || cpm, { cpm: cpm && cpm.ok ? cpm : null, start }) : null;
  // E8 (decision #15): the designated baseline of this project (project.ext.F23.baseline, a version number) gives the TASK target dates; a second PROJECT row is a later step
  const bref = project.ext && project.ext.F23 && project.ext.F23.baseline, bc = bref && bref.version && (!bref.code || bref.code === p.code) ? p.cutoffs.find((x: Record<string, any>) => String(x.ver) === String(bref.version)) : null;
  let baseline: Record<string, any> | null = null;
  if (bc && text) { const bv = bc.id === cid ? { project, startDate: start } : await store.loadVersion(bc.id), bcalc = calcOf(bc.id); baseline = bc.id === cid ? plan : planFor(bv.project, { profile: bcalc.profile, level: bcalc.level, cpm: E.solveCPM(bv.project), start: bv.startDate || bc.cutoff_date }); }
  if (text && plan) text = applyPlan(text, project, plan, { code: p.code, baseline });
  const src = from != null ? p.cutoffs.find((x: Record<string, any>) => x.id === from) : p.cutoffs.filter((x: Record<string, any>) => x.ver < c.ver).sort((a: Record<string, any>, b: Record<string, any>) => b.ver - a.ver)[0];
  let prov: ProvenanceSummary | null = null, note = '';
  if (src) {
    const prev = (await store.loadVersion(src.id)).project;
    prov = provenance(prev, project); note = changeNote(prov, src.label, c.label);
    if (text) text = stableIds(parseXER(text), prev, note);
  }
  if (text) text = addUserFields(text, project); // a.uf values (TLC-007 locations) travel as UDFTYPE / UDFVALUE, after the task ids are settled
  return { name: [p.code, c.label, dataDate].map(slug).join('_') + '.xer', text, check, dataDate, label: c.label, code: p.code, provenance: prov, note, project, plan };
}

/** Round-trip check. With `plan` (the app's computed plan the .xer was written from, decision #16): the file's own rows against it, dates ±1 min, float and hours
 * ±0.01 h, cost ±0.01, status, actuals, links, data date and finish (xerPlan.js planDiffs). Without (P6 XML, MS Project XML): read the text back through its importer and list
 * every difference from the source version: activities, status, actual start / finish, remaining and original duration, links and lags, working days on each activity
 * calendar, and the data date. -> { state: 'ok' | 'diff' | 'unreadable', checked, rows, error } */
export function roundTripCheck(src: Record<string, any>, text: string, plan: Record<string, any> | null = null): RoundTripResult {
  if (plan && /^ERMHDR/.test(text)) {
    try { const rows = planDiffs(text, src, plan as any); return { state: rows.length ? 'diff' : 'ok', checked: plan.rows.size, rows, against: 'plan' }; } catch (e: any) { return { state: 'unreadable', checked: 0, rows: [], error: e.message }; }
  }
  let back: Record<string, any>;
  try { back = (isMSPXML(text.slice(0, 400)) ? mspxmlToProject(text) : isP6XML(text.slice(0, 400)) ? p6xmlToProject(text) : xerToProject(text)).project; } catch (e: any) { return { state: 'unreadable', checked: 0, rows: [], error: e.message }; }
  const rows: Record<string, any>[] = [], B = new Map<string, Record<string, any>>(back.activities.map((a: Record<string, any>) => [a.id, a])), S = new Set<string>(src.activities.map((a: Record<string, any>) => a.id));
  const v = (a: Record<string, any>, f: string) => (f === 'status' ? a.status || 'NotStart' : a[f] ?? '—');
  const calPairs = new Map<any, [any, string]>();
  for (const a of src.activities) {
    const b = B.get(a.id);
    if (!b) { rows.push({ id: a.id, field: 'activity', source: 'present', file: 'missing' }); continue; }
    for (const f of ['status', 'actStart', 'actFinish', 'remain', 'dur']) if (String(v(a, f)) !== String(v(b, f))) rows.push({ id: a.id, field: f, source: String(v(a, f)), file: String(v(b, f)) });
    const ca = src.calendars[a.cal || src.defaultCal], cb = back.calendars[b.cal || back.defaultCal];
    if (ca && cb && !calPairs.has(ca)) calPairs.set(ca, [cb, a.id]);
  }
  for (const b of back.activities) if (!S.has(b.id)) rows.push({ id: b.id, field: 'activity', source: 'missing', file: 'present' });
  const d: Record<string, any> = diffProjects(src, back);
  for (const k of d.details.links as string[]) rows.push({ id: k.replace(/^(missing|extra) in B: /, ''), field: 'link', source: /^missing/.test(k) ? 'present' : 'missing', file: /^missing/.test(k) ? 'missing' : 'present' });
  for (const k of d.details.lags as string[]) { const [id, lag] = k.split(': '); const [x, y] = lag.split(' → '); rows.push({ id, field: 'lag', source: x, file: y }); }
  for (const [ca, [cb, id]] of calPairs) {
    const n = Math.min(ca.isWork.length, cb.isWork.length);
    for (let t = 0; t < n; t++) if (ca.isWork[t] !== cb.isWork[t]) { rows.push({ id, field: 'calendar day ' + t, source: ca.isWork[t] ? 'work' : 'off', file: cb.isWork[t] ? 'work' : 'off' }); break; }
  }
  if ((src.dataDate || 0) !== (back.dataDate || 0)) rows.push({ id: '—', field: 'dataDate', source: String(src.dataDate || 0), file: String(back.dataDate || 0) });
  return { state: rows.length ? 'diff' : 'ok', checked: src.activities.length, rows };
}

/** Same export as exportVersionXER, written as P6 XML (.xml) for tools that take APIBusinessObjects. The XML relationship
 * has no place for the cross-project link dates (TASKPRED aref / arls): they are listed in the check as a warning, not dropped silently. */
export async function exportVersionP6XML(E: Record<string, any>, store: Record<string, any>, cid: string | number, o?: ExportVersionOptions): Promise<ExportVersionResult> {
  const r = await exportVersionXER(E, store, cid, o);
  if (!r.text) return { ...r, name: r.name.replace(/\.xer$/, '.xml') };
  const { text, crossDates } = xerToP6XML(r.text);
  const check = crossDates.length ? { ...r.check, warnings: [...r.check.warnings, { code: 'xml-cross-dates', ids: crossDates, text: 'Cross-project link dates, not carried by P6 XML' }] } : r.check;
  return { ...r, name: r.name.replace(/\.xer$/, '.xml'), text, check };
}

/** The same export as Microsoft Project XML (MSPDI, Project 2010-2021): the version's XER written through writeMSPXML. What MSP cannot hold (level-of-effort
 * and WBS-summary activity types, Start On / Finish On constraints, inter-project links) is listed as warnings with the activity IDs. */
export async function exportVersionMSP(E: Record<string, any>, store: Record<string, any>, cid: string | number, o?: ExportVersionOptions): Promise<ExportVersionResult> {
  const r = await exportVersionXER(E, store, cid, o);
  const name = r.name.replace(/\.xer$/, '-msp.xml');
  if (!r.text) return { ...r, name };
  const rep: { warnings: { code: string; ids: string[] }[] } = { warnings: [] };
  const text = writeMSPXML(parseXER(r.text), { report: rep });
  const TXT: Record<string, string> = { 'msp-loe': 'Level-of-effort / WBS-summary activities, written as plain tasks', 'msp-constraint': 'Start On / Finish On or secondary constraints, written as Must Start / Must Finish or left out', 'msp-ext-links': 'Inter-project links, not carried by MS Project XML', 'msp-udf': 'User fields and activity codes past the slots MS Project XML has (10 text, 5 number, 10 start, 10 finish, 10 outline codes)' };
  const warnings = rep.warnings.map(w => ({ code: w.code, ids: w.ids, text: TXT[w.code] + ' (' + w.ids.length + '): ' + w.ids.slice(0, 10).join(', ') + (w.ids.length > 10 ? ', …' : '') }));
  return { ...r, name, text, check: { ...r.check, warnings: [...r.check.warnings, ...warnings] } };
}

export function xerToP6XML(xerText: string): { text: string; crossDates: string[] } {
  const w = wasmXerToP6Xml(xerText);
  if (w?.ok && typeof w.xml === 'string') return { text: w.xml, crossDates: (w.crossDates as string[]) || [] };
  const px: Record<string, any> = parseXER(xerText), code = new Map<string, string>(px.tables.TASK.rows.map((t: Record<string, any>) => [t.task_id, t.task_code]));
  const crossDates: string[] = [...new Set(((px.tables.TASKPRED || {}).rows || []).filter((l: Record<string, any>) => l.aref || l.arls).map((l: Record<string, any>) => code.get(l.task_id) || l.task_id))] as string[];
  return { text: writeP6XML(px as any), crossDates };
}
