// The Spider-fields golden harness (test:spider-fields-golden; reusable by the RS-FLD family suites): open a Spider export the way the app
// does and score SchedMate's computed Select-fields columns against the cells of the export's `activities` table (same activity code).
//   openExport(fileOrJson) -> { project, analysis, ctx, cols, value(row, act), src } | { error }
//     project  = io/spider.js spiderToProject (with project.spiderSource), the day-grid CPM = engine solveCPM;
//     ctx      = the Gantt's ctx of fieldColumns (state/ganttView.js): cpm = the Spider CPM in the day-grid shape (cpmForApp) with the
//                day-grid TF / critical, early = the day-grid CPM, sp = the Spider minute-CPM row (spiderAnalysis byCode), unit 'wd', day0,
//                drag = the Spider CPM drag of the Gantt's drag column (computeSpiderDrag, default drag calendar);
//     cols     = every Select-fields row SchedMate computes (fieldSource 'calc'), one per Spider standard code.
//   compareField(row, ours, theirs, ctx) -> { ok, skip, a, b }  (a / b = the normalised values)
//   scoreExport(ex, { codes }) -> Map code -> { matched, compared, misses: [{ id, a, b }] }
// Normalising (what "equal" means):
//   numbers (number / duration / money): |a - b| <= 1e-6 x max(1, |b|) + TOL_ABS[code] (TOL_ABS default 0.01: the export writes 2-15 digits);
//   dates (type 'date' = day index from day 0, 'isodate'): the calendar day of the export's moment, a finish at 00:00 the day before
//     (Spider writes the end of a working day as the next midnight only when the shift ends at 24:00);
//   bool / enum Yes-No: 'Yes' / 'No' / '1' / '0' / true / false fold to one flag; texts: trimmed, blanks equal.
//   A blank export cell with a blank or zero computed value counts as a match; a blank export cell with a value is a miss.
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { spiderToProject } from '../src/io/spider.js';
import { spiderAnalysis } from '../src/analysis/parity/api.js';
import { cpmForApp } from '../src/analysis/parity/spiderLevel.js';
import { cpmWithLOE } from '../src/workspace/logic/loeLoading.js';
import { computeSpiderDrag } from '../src/analysis/parity/spiderDrag.js';
import { normalizeSettings } from '../src/analysis/gantt/settings.js';
import { SPIDER_FIELDS, fieldColumns, fieldSource } from '../src/workspace/logic/spiderFieldList.js';

const DAY = 86400000;
// ASSUMED: the exports write the link lists (f_PredOpers ...) as bare codes, i.e. with the Workspace option 'Show links in the fields Preceding /
// Succeeding activities' off; the harness reads them so (userPrefs.js spiderOpt, stored key airl.ws.F40.spider)
if (typeof globalThis.localStorage === 'undefined') { const m = new Map([['airl.ws.F40.spider', JSON.stringify({ linksInPredSucc: false })]]);
  globalThis.localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }
export const TOL_ABS = {};
const day0Of = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : Date.UTC(2024, 6, 15); };
const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);
// Spider export moment text "MM/DD/YY  hh:mm:ss" (or DD.MM.YYYY): UTC wall-clock ms, null when blank
export function spiderMoment(s) {
  const t = String(s ?? '').trim(); if (!t) return null;
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(t), y, mo, d;
  if (m) { mo = +m[1]; d = +m[2]; y = +m[3]; } else if ((m = /^(\d{1,2})\.(\d{1,2})\.(\d{2,4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(t))) { d = +m[1]; mo = +m[2]; y = +m[3]; } else return null;
  if (y < 100) y += 2000;
  return Date.UTC(y, mo - 1, d, +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
}

export function openExport(input) {
  let json;
  try { json = typeof input === 'string' ? JSON.parse(readFileSync(input, 'utf8').replace(/^﻿/, '')) : input; } catch (e) { return { error: 'read: ' + e.message }; }
  let project; try { ({ project } = spiderToProject(json, {})); } catch (e) { return { error: 'import: ' + e.message }; }
  const analysis = spiderAnalysis(project);
  if (!analysis || !analysis.ok) return { error: 'spider CPM: ' + (analysis ? analysis.error : 'no source') };
  // state/schedule.js displayData() under the Spider profile (CPM on screen): the day-grid CPM with the Spider bars, then ganttView.js's ctx
  const day0 = day0Of(project.startDate), base = E.solveCPM(project), r = cpmWithLOE(project, base), d = cpmForApp(project, analysis, { day0 });
  const dd0 = { S: r.S, F: r.F, makespan: r.makespan, usage: r.usage, overloads: r.overloads, kind: 'cpm', partial: null, res: r };
  const dd = d ? { ...dd0, S: { ...r.S, ...d.S }, F: { ...r.F, ...d.F }, makespan: d.makespan } : dd0;
  // the drag of the Gantt's Spider columns (state/spider.js spiderDragFill, the default drag calendar of the Gantt settings)
  const dr = computeSpiderDrag(analysis.net, { calendar: normalizeSettings({}).dragCal, adjust: !!analysis.net.options.adjust }), drag = new Map();
  analysis.net.tasks.forEach((t, i) => { if (dr.hours[i] != null) drag.set(t.code, { h: dr.hours[i], d: dr.days[i] }); });
  const ctx = { cpm: { ...dd, TF: base.TF, critical: base.critical }, early: base, unit: 'wd', day0, drag: (id) => drag.get(id), fmtDay: (t) => isoDay(day0 + t * DAY), currency: project.currency || '', compared: null, sp: (id) => analysis.byCode.get(id) };
  const fc = fieldColumns(project, SPIDER_FIELDS.map(f => f.code), ctx);
  const cols = fc.cols.filter(r => fieldSource(r, project) === 'calc');
  const src = new Map((json.activities || []).map(r => [String(r.Code), r]));
  return { json, project, analysis, ctx, day0, cols, value: fc.value, src };
}

const blank = (v) => v == null || v === '' || (typeof v === 'number' && !Number.isFinite(v));
const YES = new Set(['yes', '1', 'true']), NO = new Set(['no', '0', 'false']);
const flag = (v) => { const s = String(v).trim().toLowerCase(); return YES.has(s) ? true : NO.has(s) ? false : null; };

/** one cell: our value (row.field type) against the export text */
export function compareField(row, ours, theirs, ctx = {}) {
  const f = row.field || { type: 'text' }, code = row.code;
  if (blank(theirs)) return { ok: blank(ours) || ours === 0 || ours === false || ours === 'No', a: ours, b: '' };
  if (f.type === 'date' || f.type === 'isodate') {
    const ms = spiderMoment(theirs); if (ms == null) return { ok: false, a: ours, b: theirs };
    const isFin = /Fin/i.test(code) && new Date(ms).getUTCHours() === 0 && new Date(ms).getUTCMinutes() === 0 && new Date(ms).getUTCSeconds() === 0;
    const b = isoDay(ms - (isFin ? DAY : 0));
    const a = blank(ours) ? '' : f.type === 'date' ? isoDay(ctx.day0 + ours * DAY) : String(ours).slice(0, 10);
    return { ok: a === b, a, b };
  }
  const bf = flag(theirs);
  if (f.type === 'bool' || (bf != null && (typeof ours === 'boolean' || flag(ours) != null))) { const a = typeof ours === 'boolean' ? ours : flag(ours); return { ok: a === bf, a, b: bf }; }
  const bn = Number(String(theirs).trim());
  if ((f.num || typeof ours === 'number') && Number.isFinite(bn)) {
    const a = blank(ours) ? null : Number(ours);
    return { ok: a != null && Math.abs(a - bn) <= 1e-6 * Math.max(1, Math.abs(bn)) + (TOL_ABS[code] ?? 0.01), a, b: bn };
  }
  const a = blank(ours) ? '' : String(ours).trim(), b = String(theirs).trim();
  return { ok: a === b, a, b };
}

/** every computed column of one opened export: matched / compared per code, the first misses kept */
export function scoreExport(ex, { codes = null, keep = 3 } = {}) {
  const out = new Map();
  for (const r of ex.cols) {
    if (codes && !codes.includes(r.code)) continue;
    const s = { name: r.name, matched: 0, compared: 0, misses: [] };
    for (const a of ex.project.activities) {
      const row = ex.src.get(String(a.id)); if (!row) continue;
      if (!(r.code in row) && blank(ex.value(r, a))) continue; // the export does not carry the column and we show nothing: nothing to compare
      const c = compareField(r, ex.value(r, a), row[r.code], ex.ctx);
      s.compared++; if (c.ok) s.matched++; else if (s.misses.length < keep) s.misses.push({ id: a.id, a: c.a, b: c.b });
    }
    out.set(r.code, s);
  }
  return out;
}
