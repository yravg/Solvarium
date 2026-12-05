// Import wave 7 (pl7-import): IMP-001 no silent loss on the XER round trip (row counts per table in vs out), PSPLIB .xer twins vs .sm.
// Synthetic checks always run; the dataset checks need AIRL_PSPLIB_XER_DIR (default: the owner's folder) and SKIP when it is missing.
// Usage: node scripts/test-pl7-import.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import * as X from '../src/io/xer.js';
import * as L from './lib-psplib-xer.mjs';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; console.log('  ✓ ' + m); };
const row = (t, o) => { t.rows.push(Object.fromEntries(t.fields.map(f => [f, o[f] == null ? '' : String(o[f])]))); return t.rows[t.rows.length - 1]; };
const counts = (px) => Object.fromEntries(Object.entries(px.tables).map(([k, t]) => [k, t.rows.length]));

console.log('IMP-001 a table the export writes keeps the source rows it has no activity for');
{
  const p = E.buildConstruction();
  const px = X.parseXER(X.projectToXER(p, E.solveCPM(p), { start: '2024-07-15' })), T = px.tables;
  const root = T.PROJWBS.rows.find(w => w.proj_node_flag === 'Y') || T.PROJWBS.rows[0];
  row(T.CURRTYPE, { curr_id: 90, curr_short_name: 'EUR', curr_type: 'Euro', curr_symbol: '€', decimal_digit_cnt: 2, base_exch_rate: 0.9 });
  row(T.PROJWBS, { wbs_id: 9001, proj_id: root.proj_id, parent_wbs_id: root.wbs_id, wbs_short_name: 'EMPTY', wbs_name: 'Node without activities', proj_node_flag: 'N', seq_num: 99 });
  const rs = row(T.RSRC, { rsrc_id: 9101, rsrc_short_name: 'SPARE', rsrc_name: 'Spare crew', rsrc_type: 'RT_Labor', def_qty_per_hr: 2, clndr_id: T.CALENDAR.rows[0].clndr_id });
  row(T.RSRCRATE, { rsrc_rate_id: 9201, rsrc_id: rs.rsrc_id, max_qty_per_hr: 2, cost_per_qty: 12.5, start_date: '2024-01-01 00:00' });
  const tr0 = T.TASKRSRC.rows[0];
  row(T.TASKRSRC, { ...tr0, taskrsrc_id: 9301, rsrc_id: rs.rsrc_id, target_qty: 0, target_qty_per_hr: 0, remain_qty: 0 }); // an assignment with no quantity
  const src = X.writeXER(px);
  const rt = X.roundTrip(src, {}), out = X.parseXER(rt.xer);
  const A = counts(px), B = counts(out);
  for (const t of ['CURRTYPE', 'PROJWBS', 'RSRC', 'RSRCRATE', 'TASKRSRC']) ok(B[t] >= A[t], t + ': ' + A[t] + ' rows in, ' + B[t] + ' out');
  ok(out.tables.PROJWBS.rows.some(w => w.wbs_name === 'Node without activities' && out.tables.PROJWBS.rows.some(q => q.wbs_id === w.parent_wbs_id)), 'the empty WBS node keeps its parent');
  const sp = out.tables.RSRC.rows.find(r => r.rsrc_short_name === 'SPARE');
  ok(sp && out.tables.RSRCRATE.rows.some(r => r.rsrc_id === sp.rsrc_id && r.cost_per_qty === '12.5'), 'the unused resource keeps its rate row, pointed at the new resource id');
  ok(sp && out.tables.TASKRSRC.rows.some(r => r.rsrc_id === sp.rsrc_id), 'the zero quantity assignment survives and points at an exported task and resource');
  ok(X.roundTrip(rt.xer, {}).ok, 'a second round trip is stable');
}

console.log('IMP-001 loss report over the PSPLIB .xer twins (dataset, SKIP when absent)');
if (!L.have()) console.log('  SKIP no dataset');
else {
  const files = L.sample(20);
  let lost = 0;
  for (const o of files) {
    const text = L.read(o.path), first = X.xerToProject(text, {});
    const xer = X.projectToXER(first.project, null, { start: first.meta.day0, source: text, taskIdMap: first.meta.taskIdMap });
    const A = counts(X.parseXER(text)), B = counts(X.parseXER(xer));
    for (const t of Object.keys(A)) if ((B[t] || 0) < A[t]) { lost++; console.log('    loss', o.name, t, A[t], '->', B[t] || 0); }
  }
  ok(lost === 0, files.length + ' dataset files: no table lost a row on import, export with source');
  const bad = files.map(o => [o.name, L.compareSm(o).bad]).filter(([, b]) => b.length);
  eq(bad.slice(0, 3), [], files.length + ' dataset files: durations, demands, precedence, links and capacities equal the .sm twin');
}
console.log('IMP-004 a binary .mpp passes the guard (io/mpp.js reads it); an unnamed OLE file gets the way round it');
{
  const { guardUpload } = await import('../src/io/uploadGuard.js');
  const ole = new Uint8Array([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1, 0, 0, 0, 0]);
  ok(guardUpload(ole, 'plan.mpp') === null && /Save As.*XML/.test(guardUpload(ole, 'renamed') || ''), 'a named .mpp passes to the reader; an OLE file with no extension says to save as XML in MS Project');
  ok(/cannot open \.bin/.test(guardUpload(ole, 'renamed.bin') || '') && /not a \.mpp schedule/.test(guardUpload(new Uint8Array([0x41, 0x42]), 'plan.mpp') || ''), 'an OLE file under another extension is refused; a non-OLE file named .mpp fails the signature check');
}
console.log(`\n✓ pl7-import suite passed (${n} checks)`);
