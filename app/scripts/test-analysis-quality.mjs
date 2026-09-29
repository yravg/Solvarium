// Quality area (F05–F11, F19, F33): logic checks on synthetic networks + the construction dataset.
import { makeCalendar, solveCPM, buildConstruction } from '../src/engine/engine.js';
import { unzipSync, strFromU8 } from 'fflate';
import { scheduleOf } from '../src/analysis/quality/schedule.js';
import { runGuards, findLoops } from '../src/analysis/quality/integrity.js';
import { runDcma14, constraintMap, drillRows, dcmaReportHtml } from '../src/analysis/quality/dcma14.js';
import { writeXlsx } from '../src/analysis/quality/xlsx.js';
import * as E from '../src/engine/engine.js';
import { makeAnalysisContext } from '../src/analysis/context.js';
import { build } from 'esbuild';
import { mkdtempSync, writeFileSync, rmSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

let fails = 0;
export const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

// Tiny project builder: rows [id, dur, preds 'A,B:SS+2', extra]
const cal = makeCalendar('wd5', 'Std', [1, 1, 1, 1, 1, 0, 0], 0, 800);
export function mk(rows, extra = {}) {
  const P = s => (s ? s.split(',').map(t => { const m = /^(\w+)(?::(FS|SS|FF|SF))?([+-]\d+)?$/.exec(t.trim()); return { id: m[1], type: m[2] || 'FS', lag: m[3] ? +m[3] : 0 }; }) : []);
  return { key: 'custom', name: 't', calendars: { wd5: cal }, defaultCal: 'wd5', resources: [], horizon: 800, dataDate: 0,
    activities: rows.map(([id, dur, preds, x]) => ({ id, name: 'Act ' + id, dur, preds: P(preds), req: {}, cal: 'wd5', ...(x || {}) })), ...extra };
}

console.log('F05 integrity guards');
{
  const loop = mk([['A', 0, ''], ['B', 3, 'A,D'], ['C', 2, 'B'], ['D', 2, 'C'], ['E', 0, 'D']]);
  const g = runGuards(loop);
  ok(g.blocked && g.blocked.reason === 'circular logic', 'loop blocks scoring');
  ok(g.loops.length === 1 && g.loops[0].join() === 'B,C,D', 'loop named B → C → D');
  ok(findLoops(mk([['A', 1, 'A']])).length === 1, 'self-link is a loop');
  const red = mk([['A', 0, ''], ['B', 2, 'A'], ['C', 2, 'B'], ['D', 2, 'C,A'], ['E', 0, 'D']]);
  const r = runGuards(red).redundant;
  ok(r.length === 1 && r[0].from === 'A' && r[0].to === 'D' && r[0].via.join() === 'B,C', 'redundant A→D via B → C');
  ok(!runGuards(red).blocked, 'no loop → scoring allowed');
  const prog = mk([['A', 0, '', { status: 'Complete', actStart: 0, actFinish: 0 }], ['B', 5, 'A', { status: 'Complete', actStart: 0, actFinish: 8 }],
    ['C', 4, 'B', { status: 'Complete', actStart: 3, actFinish: 7 }], ['D', 4, 'C', { status: 'Active', actStart: 9 }], ['E', 3, 'D', { status: 'Active', actStart: 10 }], ['F', 0, 'E']], { dataDate: 12 });
  const gp = runGuards(prog);
  ok(gp.reverse.length === 1 && gp.reverse[0].note === 'B AF after C AS · FS', 'reverse logic: C started before B finished');
  ok(gp.oos.length === 1 && gp.oos[0].to === 'E' && gp.oos[0].from === 'D', 'out of sequence: E began before D done');
  ok(gp.openEnds.noPred.join() === 'A' && gp.openEnds.noSucc.join() === 'F', 'open ends: project start and finish');
}

console.log('F06 DCMA 14-point');
{
  // 10 activities, one Start-On-or-After (soft) and one Start On (hard); a lag, an SS link, a long task.
  const p = mk([
    ['S', 0, ''], ['A', 5, 'S', { cstr: { type: 'SNET', day: 3 } }], ['B', 5, 'A', { cstr: { type: 'SO', day: 14 } }], ['C', 60, 'A'],
    ['D', 4, 'B:SS+2'], ['E', 3, 'D+3'], ['F', 2, 'E'], ['G', 2, 'F'], ['H', 2, 'S'], ['Z', 0, 'C,G,H'],
  ], { deadlineWd: 80 });
  const cpm = solveCPM(p);
  const s = scheduleOf(p, cpm);
  const res = runDcma14(s);
  const R = k => res.rows.find(r => r.key === k);
  ok(res.rows.length === 14 && res.rows.map(r => r.no).join() === '1,2,3,4,5,6,7,8,9,10,11,12,13,14', 'lists 14 checks in order');
  ok(res.rows.every(r => 'num' in r && 'den' in r && 'thr' in r && ['pass', 'warn', 'fail', 'n/c'].includes(r.result)), 'each row has num, denom, threshold, result');
  ok(R('hard').num === 1 && R('hard').ids.join() === 'B', 'Start On counted hard; Start On or After not');
  ok(R('leads').den === 11 && R('lags').num === 2, 'links denominator 11, 2 lags');
  ok(R('fs').num === 10 && R('fs').links.length === 1, 'FS share 10/11; the SS link drills down');
  ok(R('dur').ids.join() === 'C', 'C (60 wd) > 44 wd high duration');
  ok(R('float').ids.includes('H') && !R('float').ids.includes('C'), 'H high float, C on the long path is not');
  ok(R('missed').result === 'n/c' && R('bei').result === 'n/c' && /baseline/.test(R('bei').over), 'no baseline → #11/#14 not computable, named');
  ok(R('cpt').result === 'pass' && R('cpt').cpt.finishShift === 10, 'critical path test moves the finish by the inserted delay');
  ok(R('cpli').value > 1 && R('cpli').result === 'pass', 'CPLI vs deadline computed');
  const T2 = runDcma14(s, { hardPct: 50 });
  ok(R('hard').result === 'fail' && T2.rows.find(r => r.key === 'hard').result === 'pass', 'per-project threshold changes the result');
  ok(runDcma14(s).rows.find(r => r.key === 'hard').result === 'fail', 'defaults untouched for other projects');
  const cm = constraintMap(s);
  ok(cm.find(c => c.type === 'SO').cls === 'hard' && cm.find(c => c.type === 'SNET').cls === 'soft' && cm.find(c => c.type === 'SNET').n === 1, 'constraint map: SO hard, SNET soft');
  // baseline → #11 and #14
  const pb = mk([['S', 0, '', { status: 'Complete', actStart: 0, actFinish: 0, blFinish: 0 }], ['A', 3, 'S', { status: 'Complete', actStart: 0, actFinish: 5, blFinish: 3 }],
    ['B', 3, 'A', { blFinish: 6 }], ['C', 3, 'B', { blFinish: 20 }], ['Z', 0, 'C']], { dataDate: 7 });
  const rb = runDcma14(scheduleOf(pb, solveCPM(pb)));
  const m = rb.rows.find(r => r.key === 'missed'), b = rb.rows.find(r => r.key === 'bei');
  ok(m.den === 3 && m.num === 2 && m.ids.join() === 'A,B', 'missed tasks: A finished late, B not done, over 3 due');
  ok(b.num === 2 && b.den === 3 && b.fmt === '0.67', 'BEI 2/3');
}

console.log('F07 drill-down and report');
{
  const p = buildConstruction();
  const s = scheduleOf(p, solveCPM(p));
  const res = runDcma14(s);
  for (const r of res.rows.filter(r => r.result === 'fail' || r.result === 'warn')) {
    const n = typeof r.num === 'number' ? r.num : r.ids.length;
    if (r.key === 'fs') ok(drillRows(s, r).length === r.den - r.num, `#${r.no} drill-down lists the ${r.den - r.num} non-FS links`);
    else if (r.key !== 'cpt' && r.key !== 'cpli' && r.key !== 'bei') ok(drillRows(s, r).length === n, `#${r.no} drill-down rows = numerator (${n})`);
  }
  const sheets = res.rows.map(r => ({ name: String(r.no).padStart(2, '0') + ' ' + r.key, rows: [['ID', 'Name', 'Value'], ...drillRows(s, r).map(d => [d.id, d.name, d.value])] }));
  const z = unzipSync(writeXlsx(sheets));
  const wb = strFromU8(z['xl/workbook.xml']);
  ok((wb.match(/<sheet /g) || []).length === 14, 'Excel: one sheet per check');
  const s3 = strFromU8(z['xl/worksheets/sheet3.xml']);
  ok((s3.match(/<row /g) || []).length === 1 + drillRows(s, res.rows[2]).length, 'Excel row count matches the panel');
  ok(/<table>/.test(dcmaReportHtml({ name: 'x', rev: 'r', dataDate: 'd' }, res)), 'printable HTML report');
}

// Screens: bundle the quality registry (react external) and render demo + real contexts.
const here = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(here, '../node_modules/.an-quality-'));
const entry = join(tmp, 'entry.jsx');
const fwd = f => JSON.stringify(join(here, f).split(String.fromCharCode(92)).join('/'));
writeFileSync(entry, `export { default as Q } from ${fwd('../src/views/analysis/quality/index.js')};
export { renderToString } from 'react-dom/server';
export { createElement } from 'react';`);
const out = join(tmp, 'bundle.mjs');
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
const M = await import(pathToFileURL(out).href);
rmSync(tmp, { recursive: true, force: true });
export const render = (key, ctx) => { try { return M.renderToString(M.createElement(M.Q[key], { ctx })); } catch (e) { return 'THROW ' + e.stack; } };
export const ctxOf = (sub, project, extra) => makeAnalysisContext({ tab: 'assurance', subState: { assurance: sub }, go: () => {}, v: {}, E, project, cpm: project ? solveCPM(project) : null,
  startDate: '2024-06-03', datasetKey: project ? 'custom' : 'construction', realMeta: { name: 'Test', rev: 'Update 1' }, an: {}, setAn: () => {}, toast: () => {}, ...extra });

console.log("F05–F07 Quality screen");
{
  const h = render('quality', ctxOf('quality', null));
  ok(h.includes('data-testid="quality-screen"') && h.includes('A1070 AF after A1080 AS · FS') && h.includes("Screed drying") && /9(<!-- -->)? pass/.test(h), 'demo renders the artboard values');
  const p = buildConstruction();
  const r = render('quality', ctxOf('quality', p));
  ok(r.includes('DCMA 14-point · Update 1') && !r.includes('Screed drying') && (r.match(/data-testid="dcma-\d+"/g) || []).length === 14, 'real project: 14 computed rows');
  const loop = mk([['A', 0, ''], ['B', 3, 'A,D'], ['C', 2, 'B'], ['D', 2, 'C'], ['E', 0, 'D']]);
  const lh = render('quality', ctxOf('quality', loop));
  ok(lh.includes('data-testid="quality-blocked"') && lh.includes('B → C → D') && !lh.includes('data-testid="dcma-1"'), 'looped network: not scored, loop named');
  const p2 = buildConstruction(); p2.assurance = { thresholds: { hardPct: 99 } };
  const oh = render('quality', ctxOf('quality', p2));
  ok(oh.includes('1 override') && oh.includes('≤ 99%'), 'saved threshold shows as override');
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
