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
import { spiderAnalysis } from './api.ts';
import { parseSpiderDate, spiderStaleExport } from '../../io/spider.js';
import { runSpiderLevel, LEVEL_FIELDS, LEVEL_DIRECTIONS } from './spiderLevel.js';
import { requireAnalysisWasm, wasmSpiderParityScoreBatch } from '../../engine/analysisWasmBridge.ts';

export const PARITY_FIELDS = ['ES', 'EF', 'LS', 'LF', 'TF', 'FF', 'crit', 'drag'];
const num = (v: any = undefined) => { const x = parseFloat(v); return Number.isFinite(x) ? x : null; };

export function spiderParity(project: any = undefined, { tolH = 0.5, drag = null }: any = {}) {
  const a = spiderAnalysis(project);
  if (!a) return null;
  if (!a.ok) return { state: 'failed', error: a.error, tolH, rows: [], fields: {}, activities: [0, 0], project: [], edits: 0, warnings: [] };
  const src = project.spiderSource;
  const srcRows = new Map((src.activities || []).map((r: any = undefined) => [String(r.Code), r]));
  const H = 3600000;
  const fields = Object.fromEntries(PARITY_FIELDS.map((f: any = undefined) => [f, [0, 0]]));
  const rows: any[] = [];
  const hasDrag = !!drag && (src.activities || []).some((r: any = undefined) => r.f_DRAGH !== undefined && r.f_DRAGH !== '');
  let exportedAny = false;
  a.net.tasks.forEach((tk: any = undefined, i: any = undefined) => {
    const x = tk.spider, row = a.rows[i] && a.byCode.get(tk.code); if (!x || !row) return;
    const raw: any = srcRows.get(tk.code) || {};
    const checks: any[] = [];
    const date = (f: any = undefined, live: any = undefined, exp: any = undefined) => {
      if (exp == null) return;
      exportedAny = true;
      const d = live == null ? Infinity : Math.abs(live - exp) / H;
      checks.push({ f, ok: d <= tolH, live, exp, d, kind: 'date' });
    };
    const hrs = (f: any = undefined, live: any = undefined, exp: any = undefined) => { exportedAny = true; const d = Math.abs(live - exp); checks.push({ f, ok: d <= tolH, live, exp, d, kind: 'hours' }); };
    date('ES', row.ES, x.ES); date('EF', row.EF, x.EF); date('LS', row.LS, x.LS); date('LF', row.LF, x.LF);
    if (raw.Reserv !== undefined || raw.AsapStart !== undefined) hrs('TF', Math.max(0, row.tfH), x.TFh);
    if (raw.f_FreeReservH !== undefined || raw.Reserv !== undefined) hrs('FF', row.freeH, x.FFh == null ? 0 : x.FFh);
    if (raw.f_Critical !== undefined || raw.Reserv !== undefined) { exportedAny = true; checks.push({ f: 'crit', ok: !!row.critical === !!x.critical, live: !!row.critical, exp: !!x.critical, d: 0, kind: 'flag' }); }
    if (hasDrag) { const live = drag[i] == null ? 0 : drag[i]; hrs('drag', live, num(raw.f_DRAGH) ?? 0); }
    for (const c of checks) { const f = fields[c.f]; f[1]++; if (c.ok) f[0]++; }
    rows.push({ code: tk.code, name: tk.name, i, checks, ok: checks.every((c: any = undefined) => c.ok), misses: checks.filter((c: any = undefined) => !c.ok) });
  });
  const obs = (src.obsCont && src.obsCont[0]) || {};
  const proj: any[] = [];
  const pdate = (f: any = undefined, live: any = undefined, exp: any = undefined) => { if (exp == null || live == null) return; proj.push({ f, ok: Math.abs(live - exp) / H <= tolH, live, exp, d: Math.abs(live - exp) / H, kind: 'date' }); };
  const parse = (s: any = undefined) => { const d = parseSpiderDate(s); return d ? d.getTime() : null; };
  const first = Math.min(...a.rows.filter((r: any = undefined) => !r.hammock && r.ES != null && r.status !== 'Complete').map((r: any = undefined) => r.ES));
  pdate('start', Number.isFinite(first) ? first : null, parse(obs.AsapStart));
  pdate('finish', a.finish, parse(obs.AsapFin));
  if (obs.DurPlan !== undefined && obs.DurPlan !== '' && a.project) { const exp = num(obs.DurPlan); if (exp != null) proj.push({ f: 'duration', ok: Math.abs(a.project.durPlanH - exp) <= tolH, live: a.project.durPlanH, exp, d: Math.abs(a.project.durPlanH - exp), kind: 'hours' }); }
  const okAct = rows.filter((r: any = undefined) => r.ok).length;
  const allOk = rows.every((r: any = undefined) => r.ok) && proj.every((p: any = undefined) => p.ok);
  const edits = a.edits || 0;
  let pct = 0;
  if (rows.length > 0) {
    const liveArr = new Float64Array(rows.length * 8), expArr = new Float64Array(rows.length * 8), presArr = new Uint8Array(rows.length * 8);
    for (let rIdx = 0; rIdx < rows.length; rIdx++) {
      for (const c of rows[rIdx].checks) {
        const fi = PARITY_FIELDS.indexOf(c.f);
        if (fi < 0) continue;
        const pos = rIdx * 8 + fi;
        presArr[pos] = c.kind === 'date' ? 1 : c.kind === 'hours' ? 2 : 3;
        liveArr[pos] = c.kind === 'flag' ? (c.live ? 1 : 0) : (c.live ?? Number.NaN);
        expArr[pos] = c.kind === 'flag' ? (c.exp ? 1 : 0) : (c.exp ?? Number.NaN);
      }
    }
    const wPar = requireAnalysisWasm('spiderParity', wasmSpiderParityScoreBatch(liveArr, expArr, presArr, tolH), new Float64Array(3));
    pct = wPar[2];
  }
  const state = !exportedAny && !proj.some((x: any = undefined) => x.f !== 'start') ? 'nothing' : a.stale ? 'stale' : edits > 0 ? 'edited' : allOk ? 'passed' : 'failed';
  const staleExport = state === 'failed' ? spiderStaleExport(src) : null;
  return { state, tolH, rows, fields, activities: [okAct, rows.length], project: proj, edits, hasDrag, warnings: a.warnings || [], staleExport, pct };
}


// ---------------------------------------------------------------------------------------------------------------------------
// The same card for a file Spider calculated WITH resource levelling (an RSC export: its Start / Fin are the levelled dates): the levelled plan
// of this engine against the exported start and finish of every activity (0.5 h), and the project finish and duration.
// The priority field is a Spider run option that no export records, so the variants are tried in this fixed order (AlapFin ascending first = least
// float, the default) until one reproduces the file; the best one is reported with the option it used. o.run: a levelling of this source already in hand
// (the plan on screen) is judged alone, nothing is levelled again. -> { state, options, rows (each with rcTfH, the run's resource-constrained float, and tfH, the stored Reserv), fields, activities, project, pct } | null
export function spiderParityRsc(project: any = undefined, { tolH = 0.5, run: given = null }: any = {}) {
  const a = spiderAnalysis(project);
  if (!a || !a.ok) return null;
  // the ten variants, then the state of an earlier levelling that the file itself carries (a project levelled before it was exported: its Alap / Asap dates)
  const order = [{ field: 'alapFinish', direction: 'asc' }, ...LEVEL_FIELDS.flatMap((field: any = undefined) => LEVEL_DIRECTIONS.map((direction: any = undefined) => ({ field, direction }))).filter((v: any = undefined) => !(v.field === 'alapFinish' && v.direction === 'asc')),
    { field: 'exportedAlapStart', direction: 'asc', allowExported: true }, { field: 'exportedAsapStart', direction: 'asc', allowExported: true }];
  const H = 3600000;
  let best: any = null;
  const mine = given && given.ok && given.source === project.spiderSource ? given : null;
  for (const o of mine ? [null] : order) {
    const run = mine || runSpiderLevel(project, o as any);
    if (!run.ok) continue;
    const fields: Record<string, any> = { ES: [0, 0], EF: [0, 0] }, rows: any[] = [];
    run.net.tasks.forEach((tk: any = undefined, i: any = undefined) => {
      const x = tk.spider, r = run.rows.get(tk.code); if (!x || !r) return;
      const checks: any[] = [];
      for (const [f, live, exp] of [['ES', r.S, x.ES], ['EF', r.F, x.EF]]) { // like with like: x.ES is AsapStart, the resume point of an activity in progress, not r.start (its actual start, AUD2-B3)
        if (exp == null) continue;
        const d = Math.abs(live - exp) / H;
        checks.push({ f, ok: d <= tolH, live, exp, d, kind: 'date' });
        fields[f][1]++; if (d <= tolH) fields[f][0]++;
      }
      if (checks.length) rows.push({ code: tk.code, name: tk.name, i, rcTfH: r.rcTfH, tfH: x.TFh, checks, ok: checks.every((c: any = undefined) => c.ok), misses: checks.filter((c: any = undefined) => !c.ok) });
    });
    const obs = (project.spiderSource.obsCont && project.spiderSource.obsCont[0]) || {};
    const proj: any[] = [];
    const fin = parseSpiderDate(obs.AsapFin); if (fin) proj.push({ f: 'finish', ok: Math.abs(run.finish - fin.getTime()) / H <= tolH, live: run.finish, exp: fin.getTime(), kind: 'date' });
    const dur = parseFloat(obs.DurPlan); if (Number.isFinite(dur)) proj.push({ f: 'duration', ok: Math.abs(run.summary.durPlanH - dur) <= tolH, live: run.summary.durPlanH, exp: dur, kind: 'hours' });
    const okAct = rows.filter((r: any = undefined) => r.ok).length;
    const res = { options: run.options, rows, fields, project: proj, activities: [okAct, rows.length], pct: rows.length ? Math.floor((1000 * okAct) / rows.length) / 10 : 0, allOk: rows.length > 0 && rows.every((r: any = undefined) => r.ok) && proj.every((p: any = undefined) => p.ok) };
    if (!best || okAct > best.activities[0] || (okAct === best.activities[0] && res.project.filter((p: any) => p.ok).length > best.project.filter((p: any = undefined) => p.ok).length)) best = res;
    if (res.allOk) break;
  }
  if (!best) return null;
  const edits = a.edits || 0;
  const state = !best.rows.length ? 'nothing' : a.stale ? 'stale' : edits > 0 ? 'edited' : best.allOk ? 'passed' : 'failed';
  return { mode: 'rsc', state, tolH, edits, hasDrag: false, warnings: a.warnings || [], ...best };
}

// the one verdict the shell badge and the banners use: passed when the CPM OR the levelled plan reproduces the file (a file calculated with resource
// levelling is judged on its levelled plan). Cached per project object: the levelled trial runs up to twelve levellings.
const overall = new WeakMap();
export function spiderParityState(project: any = undefined): any {
  if (!project || !project.spiderSource) return null;
  if (overall.has(project)) return overall.get(project);
  const cpm = spiderParity(project);
  let out = cpm ? { state: cpm.state, mismatches: cpm.rows.filter((r: any = undefined) => !r.ok).length, mode: 'cpm' } : null;
  if (cpm && cpm.state === 'failed') {
    const rsc = spiderParityRsc(project);
    if (rsc && rsc.state === 'passed') out = { state: 'passed', mismatches: 0, mode: 'rsc' };
  }
  overall.set(project, out);
  return out;
}
