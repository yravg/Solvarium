// General Report comparison for the probe harness (scripts/probe-parity.mjs, v26_material rows).
// A v26_material row holds the same raw tables as the original row plus Spider's General Report by WBS, per day and cumulative (spendrep_wbs_day(.cum).txt: material,
// cost components, CostTotal / DurSum / WorkLoadSum / VolSum per period, resources as <Res>_WorkLoadSum). The engine is the one the script window runs: the export raw
// tables are imported as text (SETFILEEXPIMP), then the run's own PROJSETSCHED line, PROJCALCSCHED / PROJCALCSCHEDRES, PROJSETSPENDREP* and PROJMAKESPENDREPWBS.
// Cells are compared by (Code, column name), numbers to 1e-9 relative, blank equals blank; a column or row on one side only is one diff.
import { readFileSync, readdirSync } from 'node:fs';

const REP = (cum) => 'PROJSETSPENDREPRESET ();\nPROJSETSPENDREPMATALL ();\nPROJSETSPENDREPCOSTALL ();\nPROJSETSPENDREPCOMMONALL ();\nPROJSETSPENDREPRESALL (WorkLoadSum);\n'
  + `PROJSETSPENDREP (PERIOD : DAY, CUMULATIVE : ${cum});\nPROJMAKESPENDREPWBS (struct_main);\n`;
const tsv = (file) => { const L = readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean).map(l => l.split('\t')); return { cols: L[0], rows: L.slice(1) }; };
const blank = (x) => x === '' || x == null;

export async function compareSpend(L, row, ctx, TOL) {
  const { createSession, memFs } = await import('../src/workspace/logic/cmdSession.js');
  const { docTable } = await import('../src/workspace/logic/docSheets.js');
  await import('../src/i18n/ws/register.js');
  const E = await import('../src/engine/engine.js');
  const raw = Object.fromEntries(readdirSync(ctx.dir).map(f => ['in/' + f, readFileSync(ctx.dir + f)]));
  const rsc = /rsc/.test(row.run_mode);
  const miss = (code, field, expected, got) => { const c = (L.f[field] = L.f[field] || [0, 0]); c[1]++; L.diffs.push({ code, field, expected, got }); };
  for (const [cum, file, tag] of [['N', 'spendrep_wbs_day.txt', 'day'], ['Y', 'spendrep_wbs_day_cum.txt', 'cum']]) {
    const s = createSession({ E, fs: memFs(raw), now: () => Date.UTC(2026, 0, 19, 9, 0) });
    const r = s.run('SETFILEEXPIMP (TEXT : in, DATEORDER : MDY);\nCREATEPROJFILE ();\n' + (row.projsetsched ? row.projsetsched.trim().replace(/;?$/, ';') + '\n' : '')
      + (rsc ? 'PROJSETSCHEDRESALL ();\nPROJCALCSCHEDRES ();\n' : 'PROJCALCSCHED ();\n') + REP(cum));
    const c = s.state.c07, d = c && c.docs[c.cur], field = 'report ' + tag;
    if (r.exit > 1 || !d) { miss('-', field, 'a report', r.exit > 1 ? r.log.filter(l => l.status !== 'ok' && l.status !== 'warn').map(l => l.command + ': ' + (l.message || '')).join(' | ').slice(0, 160) : 'no document'); continue; }
    const got = docTable(d), want = tsv(ctx.dir + '../' + file);
    const gi = new Map(got.cols.map((n, i) => [n, i])), wi = new Map(want.cols.map((n, i) => [n, i]));
    for (const n of want.cols) if (!gi.has(n)) miss('-', field, 'column ' + n, 'missing');
    for (const n of got.cols) if (!wi.has(n)) miss('-', field, 'no column ' + n, 'present');
    const gr = new Map(got.rows.map(x => [String(x[0]), x])), wr = new Map(want.rows.map(x => [String(x[0]), x]));
    for (const k of wr.keys()) if (!gr.has(k)) miss(k, field, 'row', 'missing');
    for (const k of gr.keys()) if (!wr.has(k)) miss(k, field, 'no row', 'present');
    for (const [k, w] of wr) {
      const g = gr.get(k); if (!g) continue;
      for (const n of want.cols) {
        if (!gi.has(n)) continue;
        const e = w[wi.get(n)] ?? '', v = g[gi.get(n)] ?? '';
        if (blank(e) && blank(v)) continue;
        const ok = blank(e) || blank(v) ? false : n === 'Code' || n === 'Name' ? String(v) === e : Math.abs(+v - +e) <= TOL * Math.max(1, Math.abs(+e));
        const cnt = (L.f[tag + ' ' + (n.replace(/^_\d\d_\d\d_\d\d_/, '') || n)] ||= [0, 0]); // one tally per report parameter (M, a cost component, DurSum ...)
        cnt[1]++; if (ok) cnt[0]++; else L.diffs.push({ code: k, field: tag + ' ' + n, expected: e, got: v });
      }
    }
  }
  return { n: 0, notes: [] };
}
