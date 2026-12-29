// AUD2-D3 · As-planned vs as-built (AACE 29R-03 MIP 3.1 / 3.2, observational): the baseline version's planned dates against the
// current update's actual dates, per activity matched on activity id. Where the update has no actual yet, its CPM forecast stands in
// and the row says so (state 'started' = actual start, forecast finish; 'forecast' = both forecast). Variances are signed working days
// on the activity's calendar in the update (positive = later than planned) plus calendar days. Both versions solve on the analysis CPM
// (rev.js prep, engine.solveCPM): no second calculation.
import { wdBetween } from '../../engine/engine.js';
import { prep, startIso, finishIso, wdDiff, daysBetweenIso, finishActivity, isLOE } from './rev.ts';
import { rowsMd } from './xlsx.ts';
import { wasmForensicsAsbuiltBatch } from '../../engine/analysisWasmBridge.ts';

const durWd = (r: any = undefined, a: any = undefined) => {
  const s = r.cpm.S[a.id], f = r.cpm.F[a.id];
  if (s == null || f == null || !Number.isFinite(s) || !Number.isFinite(f)) return Math.max(0, Number(a.dur) || 0);
  const cal = r.project.calendars[a.cal || r.project.defaultCal] || r.project.calendars[r.project.defaultCal];
  const d = wdBetween(cal, s, f);
  return Number.isFinite(d) ? d : Math.max(0, Number(a.dur) || 0);
};

export const MIP_ASBUILT = 'AACE 29R-03 MIP 3.1 / 3.2 (observational)';

export function asPlannedAsBuilt(base0: any = undefined, cur0: any = undefined): any {
  const base = prep(base0), cur = prep(cur0), rows = [];
  for (const a of cur.project.activities) {
    const p = base.byId.get(a.id);
    if (!p || isLOE(a) || isLOE(p)) continue;
    const state = a.status === 'Complete' ? 'actual' : a.status === 'Active' ? 'started' : 'forecast';
    const ps = startIso(base, a.id), pf = finishIso(base, a.id), bs = startIso(cur, a.id), bf = finishIso(cur, a.id);
    const v = (x: any = undefined, y: any = undefined) => { const n = wdDiff(cur, x, y, a.cal); return Number.isFinite(n) ? n : 0; };
    const fcd = pf && bf ? daysBetweenIso(pf, bf) : null;
    rows.push({ id: a.id, name: a.name, state, plannedStart: ps, plannedFinish: pf, builtStart: bs, builtFinish: bf,
      plannedDur: durWd(base, p), builtDur: durWd(cur, a), startVar: v(ps, bs), finishVar: v(pf, bf), finishVarCd: Number.isFinite(fcd) ? fcd : null });
  }
  const fa = finishActivity(base), fb = finishActivity(cur);
  const completion = { before: fa ? finishIso(base, fa) : null, after: fb ? finishIso(cur, fb) : null, wd: 0, cd: 0 };
  const cwd = completion.before && completion.after ? wdDiff(cur, completion.before, completion.after) : 0;
  const ccd = completion.before && completion.after ? daysBetweenIso(completion.before, completion.after) : 0;
  completion.wd = (Number.isFinite(cwd as any) ? cwd : 0) as number;
  completion.cd = (Number.isFinite(ccd as any) ? ccd : 0) as number;
  const slipped = rows.filter((r: any = undefined) => r.finishVar > 0).sort((x: any, y: any) => y.finishVar - x.finishVar || String(x.id).localeCompare(String(y.id)));
  if (rows.length) {
    const sorted = [...rows].sort((x: any, y: any) => String(x.id).localeCompare(String(y.id)));
    const nr = sorted.length;
    const z = new Float64Array(nr);
    const w = wasmForensicsAsbuiltBatch(
      new Float64Array(nr).fill(NaN), z, new Float64Array(sorted.map((r: any) => r.plannedDur)),
      new Float64Array(nr).fill(NaN), z, new Float64Array(sorted.map((r: any) => r.builtDur)),
      new Uint32Array(nr), new Uint32Array(nr), new Uint32Array([0]), new Int32Array(0),
      new Float64Array(sorted.map((r: any) => r.finishVar)),
    );
    if (w) {
      const nSlip = w[nr * 2];
      const wSlipped = [];
      for (let i = 0; i < nSlip; i++) wSlipped.push(sorted[w[nr * 2 + 1 + i]]);
      return { base: base.label, cur: cur.label, rows, slipped: wSlipped, completion };
    }
  }
  return { base: base.label, cur: cur.label, rows, slipped, completion };
}

export function asBuiltMd(res: any = undefined): any {
  const sg = (n: any = undefined) => (n == null ? '' : (n > 0 ? '+' : '') + n);
  const head = ['ID', 'Name', 'State', 'Planned start', 'Planned finish', 'As-built start', 'As-built finish', 'Planned dur (wd)', 'As-built dur (wd)', 'Start var (wd)', 'Finish var (wd)'];
  const body = res.rows.map((r: any = undefined) => [r.id, r.name, r.state, r.plannedStart, r.plannedFinish, r.builtStart, r.builtFinish, r.plannedDur, r.builtDur, sg(r.startVar), sg(r.finishVar)]);
  return `# As-planned vs as-built: ${res.base} vs ${res.cur}\n\n${MIP_ASBUILT}. Completion ${res.completion.before} -> ${res.completion.after}: ${sg(res.completion.wd)} wd, ${sg(res.completion.cd)} cd. `
    + `${res.slipped.length} of ${res.rows.length} activities finish later than planned. Rows in state 'started' / 'forecast' use the update's CPM forecast.\n\n` + rowsMd([head, ...body]);
}
