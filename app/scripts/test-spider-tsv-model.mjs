// EXP-001 / W-33: a project that holds Spider cost, material and structure data in the window models (F32, F17, F59, F21) writes the matching Spider tables
// when there is no carried table set to follow: cost, oper_cost, assign_cost, res_cost, mat, mat_cost, oper_mat, res_mat, assign_mat, and the OBS / RBS / MBS tables.
// Only INPUT columns are written (Plan / Total / dates of a structure are Spider's own calculation). Round trip: write -> read with readTsvSet -> the same models.
// Real-file gate (SKIPS without the probe pack): every v26 probe .sprj is decoded, written, and its input cells are compared with Spider's own export of the same probe.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { build, act } from './spider-synth.mjs';
import { spiderToProject } from '../src/io/spider.js';
import { sprjToSpiderJSON } from '../src/io/sprj.js';
import { readTsvSet, projectToTsv } from '../src/workspace/logic/spiderTsv.js';

let fail = 0;
const check = (ok, msg) => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); };
const row = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)]));
const cells = (out, t) => { const x = out.tables[t]; return x ? x.rows.map((r) => Object.fromEntries(x.fields.map((f, i) => [f, r[i]]))) : []; };

console.log('— hand-built: cost, material and structure tables, write then read —');
const sp = {
  ...build({ acts: [act('A', 16), act('B', 8)], over: { resources: [{ Code: 'R1', Name: 'Crew', Number: '1', Calen: 'CAL' }], assigns: [{ OperCode: 'A', ResCode: 'R1', Number: '1', Load: '100' }] } }),
  costs: [row({ Code: 'lab', Name: 'Labour', Cost: 1 }), row({ Code: 'inc', Name: 'Income', Cost: -1, Discount: 5, f_Capital: 'Yes' })],
  activitiesCosts: [row({ OperCode: 'A', CostCode: 'lab', Fix: 500 }), row({ OperCode: 'B', CostCode: 'lab', Hour: 12 })],
  assignsCosts: [row({ OperCode: 'A', ResCode: 'R1', CostCode: 'lab', Hour: 20 })],
  resourcesCosts: [row({ ResCode: 'R1', CostCode: 'lab', Hour: 35 })],
  materials: [row({ Code: 'cem', Name: 'Cement', Unit: 't' })], materialsCosts: [row({ MatCode: 'cem', CostCode: 'lab', Fix: 90 })],
  activitiesMaterials: [row({ OperCode: 'B', MatCode: 'cem', Fix: 12 })], resourcesMaterials: [row({ ResCode: 'R1', MatCode: 'cem', Hour: 0.5 })],
  assignsMaterials: [row({ OperCode: 'A', ResCode: 'R1', MatCode: 'cem', Hour: 2 })],
  obs: [row({ Code: 'struct_main', Name: 'Departments', RespStruct: 'Yes' })], obsCont: [row({ StructCode: 'struct_main', Code: 'D0', Name: 'Company', Level: 1 }), row({ StructCode: 'struct_main', Code: 'D1', Name: 'Site', Level: 2 })],
  obsObjects: [row({ StructCode: 'struct_main', ObjCode: 'A', ParentCode: 'D1' })],
  rbs: [row({ Code: 'struct_main', Name: 'Resource tree', RespStruct: 'Yes' })], rbsCont: [row({ StructCode: 'struct_main', Code: 'G0', Name: 'All', Level: 1 })], rbsObjects: [row({ StructCode: 'struct_main', ObjCode: 'R1', ParentCode: 'G0' })],
  mbs: [row({ Code: 'struct_main', Name: 'Material tree', RespStruct: 'Yes' })], mbsCont: [row({ StructCode: 'struct_main', Code: 'M0', Name: 'All', Level: 1 })], mbsObjects: [row({ StructCode: 'struct_main', ObjCode: 'cem', ParentCode: 'M0' })],
};
const proj = spiderToProject(sp).project;
const out = projectToTsv(proj, {});
check(!!proj.ext.F32 && !!proj.ext.F59 && !!proj.ext.F21 && out.report.source === 'spider-source', 'the Spider source with cost, material and structure data has no carry');
for (const t of ['cost', 'oper_cost', 'assign_cost', 'res_cost', 'mat', 'mat_cost', 'oper_mat', 'res_mat', 'assign_mat', 'obs', 'obs_obj', 'rbs', 'rbs_cont', 'rbs_obj', 'mbs', 'mbs_cont', 'mbs_obj'])
  check(out.tables[t] && out.tables[t].rows.length > 0, `table ${t} is written with rows (${out.tables[t] ? out.tables[t].rows.length : 'missing'})`);
const c = cells(out, 'cost'), oc = cells(out, 'oper_cost');
check(c.some((r) => r.Code === 'inc' && r.Cost === '-1' && r.Discount === '5' && r.f_Capital === 'Yes') && c.every((r) => r.Plan === undefined && r.Total === undefined), 'cost: input columns only (unit cost, discount, capital flag), no Plan / Total');
check(oc.length === 2 && oc.find((r) => r.OperCode === 'A').Fix === '500' && oc.find((r) => r.OperCode === 'B').Hour === '12', 'oper_cost: Fix and Hour inputs');
check(JSON.stringify(cells(out, 'mat_cost')) === JSON.stringify([{ MatCode: 'cem', CostCode: 'lab', Fix: '90' }]), 'mat_cost: the material price under the cost it came from');
const back = readTsvSet(out.files.map((f) => ({ name: f.name, bytes: f.bytes })), { dateOrder: 'MDY' });
const X = back.ok ? back.project.ext : {}, W = proj.ext, pick = (m) => (m || { entries: [] }).entries.map((e) => `${e.comp}|${e.kind}|${e.obj}|${e.fix}|${e.hour}`).sort().join();
check(back.ok && pick(X.F32) === pick(W.F32) && X.F32.components.map((k) => k.code + k.unitCost).join() === W.F32.components.map((k) => k.code + k.unitCost).join(), 'read back: F32 components and entries equal');
check(back.ok && JSON.stringify(X.F17) === JSON.stringify(W.F17), 'read back: F17 resource cost per hour equal');
check(back.ok && JSON.stringify(X.F59.materials.map((m) => [m.code, m.unit, m.price])) === JSON.stringify(W.F59.materials.map((m) => [m.code, m.unit, m.price])) && X.F59.entries.length === 3 && W.F59.entries.length === 3, 'read back: F59 materials, price and 3 consumption entries equal');
const sig = (F) => F.structures.map((s) => `${s.type}|${s.nodes.map((n) => `${n.code}>${n.parent}:${n.objs}`)}`).sort().join(';');
check(back.ok && sig(X.F21) === sig(W.F21) && X.F21.structures.length === 3, 'read back: F21 OBS / RBS / MBS nodes and members equal');

// calculated rows (COST03_per_hour shape): a rated resource on an assignment gives an oper_cost and an assign_cost row with blank inputs and no Plan / Total
const sp2 = { ...build({ acts: [act('A', 16)], over: { resources: [{ Code: 'R', Name: 'Res', Number: '1', Calen: 'CAL' }], assigns: [{ OperCode: 'A', ResCode: 'R', Number: '1', Load: '100' }] } }),
  costs: [row({ Code: 'C', Name: 'Wage', Cost: 1 })], resourcesCosts: [row({ ResCode: 'R', CostCode: 'C', Hour: 50 })] };
const out2 = projectToTsv(spiderToProject(sp2).project, {});
check(JSON.stringify(cells(out2, 'oper_cost')) === JSON.stringify([{ OperCode: 'A', CostCode: 'C', Hour: '', Fix: '' }]) && JSON.stringify(cells(out2, 'assign_cost')) === JSON.stringify([{ OperCode: 'A', ResCode: 'R', CostCode: 'C', Hour: '', Fix: '' }]), 'a rated assignment writes its calculated oper_cost / assign_cost rows (inputs blank, no Plan / Total)');
const back2 = readTsvSet(out2.files.map((f) => ({ name: f.name, bytes: f.bytes })), { dateOrder: 'MDY' });
check(back2.ok && (back2.project.ext.F32.entries || []).length === 0 && back2.project.ext.F17.res.R.costs[0].perHour === 50, 'read back: the calculated rows add no cost entry, the rate stays on the resource');

console.log("— real probes: input cells equal Spider's own export —");
const DIR = process.env.AIRL_SPRJ_DIR || 'E:/devReference/Spider Import/Grok files/Spider-Probes-Pack/Spider-Probes-Pack';
if (!existsSync(DIR)) console.log(`SKIP  no probe pack at ${DIR}`);
else {
  const KEY = { cost: ['Code'], oper_cost: ['OperCode', 'CostCode'], assign_cost: ['OperCode', 'ResCode', 'CostCode'], res_cost: ['ResCode', 'CostCode'], mat: ['Code'], oper_mat: ['OperCode', 'MatCode'], res_mat: ['ResCode', 'MatCode'], assign_mat: ['OperCode', 'ResCode', 'MatCode'],
    obs: ['Code'], rbs: ['Code'], mbs: ['Code'], rbs_cont: ['StructCode', 'Code'], mbs_cont: ['StructCode', 'Code'], obs_obj: ['StructCode', 'ObjCode'], rbs_obj: ['StructCode', 'ObjCode'], mbs_obj: ['StructCode', 'ObjCode'] };
  const num = (v) => (v !== '' && Number.isFinite(Number(v)) ? String(Number(v)) : v);
  const readRaw = (file) => { const [h, ...rs] = readFileSync(file, 'latin1').split(/\r?\n/).filter(Boolean); const f = h.split('\t'); return rs.map((l) => { const c2 = l.split('\t'); return Object.fromEntries(f.map((k, i) => [k, c2[i] ?? ''])); }); };
  let probes = 0, compared = 0, cellsSeen = 0; const bad = [];
  for (const probe of readdirSync(join(DIR, 'exports'))) {
    const spr = join(DIR, 'sprj', 'v26', probe + '.001.sprj'); if (!existsSync(spr)) continue;
    const runs = readdirSync(join(DIR, 'exports', probe)).filter((r) => existsSync(join(DIR, 'exports', probe, r, 'raw', 'oper.txt'))), run = runs.find((r) => /^v26/.test(r)) || runs[0]; if (!run) continue; // Spider 26 writes the RBS and the MBS tables
    const j = sprjToSpiderJSON(new Uint8Array(readFileSync(spr)), { name: spr }); if (j._decoder.status === 'ERROR') continue;
    const o = projectToTsv(spiderToProject(j).project, {}); probes++;
    for (const t of Object.keys(KEY)) {
      const rawFile = join(DIR, 'exports', probe, run, 'raw', t + '.txt'), real = (existsSync(rawFile) ? readRaw(rawFile) : []).filter((r) => !/^(oper|assign)_mat$/.test(t) || r.Fix || r.Hour), mine = cells(o, t); // oper_cost / assign_cost: every row, the calculated ones too (a rate on the resource reaches every assignment, Plan / Total not written); the material tables: only a row with an input
      if (!real.length && !mine.length) continue; compared++;
      const k = (r) => KEY[t].map((c2) => r[c2] ?? '').join('|'), want = new Map(real.map((r) => [k(r), r]));
      if (mine.length !== real.length) bad.push(`${probe} ${t}: ${mine.length} rows, Spider ${real.length}`);
      for (const r of mine) {
        const w = want.get(k(r)); if (!w) { bad.push(`${probe} ${t}: row ${k(r)} not in Spider's export`); continue; }
        for (const [col, v] of Object.entries(r)) { cellsSeen++; if (num(v) !== num(w[col] ?? '')) bad.push(`${probe} ${t}.${col} ${k(r)}: ${v} vs Spider ${w[col]}`); }
      }
    }
  }
  check(probes > 0 && compared > 0, `${probes} probes with an export, ${compared} cost / material / structure tables compared, ${cellsSeen} cells`);
  check(!bad.length, `every written row and input cell equals Spider's own export${bad.length ? ' - ' + bad.length + ': ' + bad.slice(0, +process.env.SHOW_BAD || 4).join(' | ') : ''}`);
}
console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
