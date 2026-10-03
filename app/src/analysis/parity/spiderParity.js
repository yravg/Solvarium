// The in-app Spider parity check: the live minute calculation against the values Spider itself exported into the file.
//
//   spiderParity(project, { tolH = 0.5, drag })  -> null (no Spider source)
//                                                   | { state, tolH, rows, fields, activities, project, edits, warnings }
//   PARITY_FIELDS
//
// Per activity: ES / EF / LS / LF (early / late dates), TF (total float, hours, Spider writes it clipped at 0), FF (free float, hours), critical, and DRAG
// (hours, when the export carries `f_DRAGH`). Per project: start, finish, duration (obsCont.AsapStart / AsapFin / DurPlan, the working time with an activity
// executing). A value the file does not carry is not checked (a date), or counts as 0 the way Spider writes a zero (TF, FF). Tolerance 0.5 h.
//
// state: 'passed' (every checked value within the tolerance), 'failed', 'edited' (the open project was edited after the import: the exported values
// describe the file before the edits, so a difference is expected and nothing is claimed), 'stale' (the Spider source no longer describes the project),
// 'nothing' (the file carries no exported values to compare with). The same numbers are what scripts/test-spider-golden.mjs scores on the owner's exports.
//
// `drag`: hours per task index (computeSpiderDrag(net).hours), optional; without it the drag column is left out and said so.
import { spiderAnalysis } from './api.js';
import { parseSpiderDate } from '../../io/spider.js';

export const PARITY_FIELDS = ['ES', 'EF', 'LS', 'LF', 'TF', 'FF', 'crit', 'drag'];
const num = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : null; };

export function spiderParity(project, { tolH = 0.5, drag = null } = {}) {
  const a = spiderAnalysis(project);
  if (!a) return null;
  if (!a.ok) return { state: 'failed', error: a.error, tolH, rows: [], fields: {}, activities: [0, 0], project: [], edits: 0, warnings: [] };
  const src = project.spiderSource;
  const srcRows = new Map((src.activities || []).map(r => [String(r.Code), r]));
  const H = 3600000;
  const fields = Object.fromEntries(PARITY_FIELDS.map(f => [f, [0, 0]]));
  const rows = [];
  const hasDrag = !!drag && (src.activities || []).some(r => r.f_DRAGH !== undefined && r.f_DRAGH !== '');
  let exportedAny = false;
  a.net.tasks.forEach((tk, i) => {
    const x = tk.spider, row = a.rows[i] && a.byCode.get(tk.code); if (!x || !row) return;
    const raw = srcRows.get(tk.code) || {};
    const checks = [];
    const date = (f, live, exp) => {
      if (exp == null) return;
      exportedAny = true;
      const d = live == null ? Infinity : Math.abs(live - exp) / H;
      checks.push({ f, ok: d <= tolH, live, exp, d, kind: 'date' });
    };
    const hrs = (f, live, exp) => { exportedAny = true; const d = Math.abs(live - exp); checks.push({ f, ok: d <= tolH, live, exp, d, kind: 'hours' }); };
    date('ES', row.ES, x.ES); date('EF', row.EF, x.EF); date('LS', row.LS, x.LS); date('LF', row.LF, x.LF);
    if (raw.Reserv !== undefined || raw.AsapStart !== undefined) hrs('TF', Math.max(0, row.tfH), x.TFh);
    if (raw.f_FreeReservH !== undefined || raw.Reserv !== undefined) hrs('FF', row.freeH, x.FFh == null ? 0 : x.FFh);
    if (raw.f_Critical !== undefined || raw.Reserv !== undefined) { exportedAny = true; checks.push({ f: 'crit', ok: !!row.critical === !!x.critical, live: !!row.critical, exp: !!x.critical, d: 0, kind: 'flag' }); }
    if (hasDrag) { const live = drag[i] == null ? 0 : drag[i]; hrs('drag', live, num(raw.f_DRAGH) ?? 0); }
    for (const c of checks) { const f = fields[c.f]; f[1]++; if (c.ok) f[0]++; }
    rows.push({ code: tk.code, name: tk.name, i, checks, ok: checks.every(c => c.ok), misses: checks.filter(c => !c.ok) });
  });
  const obs = (src.obsCont && src.obsCont[0]) || {};
  const proj = [];
  const pdate = (f, live, exp) => { if (exp == null || live == null) return; proj.push({ f, ok: Math.abs(live - exp) / H <= tolH, live, exp, d: Math.abs(live - exp) / H, kind: 'date' }); };
  const parse = (s) => { const d = parseSpiderDate(s); return d ? d.getTime() : null; };
  const first = Math.min(...a.rows.filter(r => !r.hammock && r.ES != null).map(r => r.ES));
  pdate('start', Number.isFinite(first) ? first : null, parse(obs.AsapStart));
  pdate('finish', a.finish, parse(obs.AsapFin));
  if (obs.DurPlan !== undefined && obs.DurPlan !== '' && a.project) { const exp = num(obs.DurPlan); if (exp != null) proj.push({ f: 'duration', ok: Math.abs(a.project.durPlanH - exp) <= tolH, live: a.project.durPlanH, exp, d: Math.abs(a.project.durPlanH - exp), kind: 'hours' }); }
  const okAct = rows.filter(r => r.ok).length;
  const allOk = rows.every(r => r.ok) && proj.every(p => p.ok);
  const edits = a.edits || 0;
  const state = !exportedAny && !proj.some(x => x.f !== 'start') ? 'nothing' : a.stale ? 'stale' : edits > 0 ? 'edited' : allOk ? 'passed' : 'failed';
  return { state, tolH, rows, fields, activities: [okAct, rows.length], project: proj, edits, hasDrag, warnings: a.warnings || [], pct: rows.length ? Math.floor((1000 * okAct) / rows.length) / 10 : 0 };
}
