// PRD 18.13 (workflow finmat): materials, financing instalments and Time x Location layouts of a Spider file reach the model windows.
// Synthetic tables only. SHAPES ASSUMED (no real export is available here):
//  - financing instalment = an activitiesCosts row whose Fix is NEGATIVE on a cost component (money in); the PRD names "8 FINANCING instalments of -514,574".
//    The component becomes a funding component (F32 funding: true) and each such row one F64 tranche linked to its activity, dated from the activity's Start.
//  - Time x Location = a `layouts` row (Code, Name, Source) whose Name says time x location / time-location / LOB; only its code and name are kept (F72).
import { spiderModelExt, SPIDER_IMPORT_MAP } from '../src/io/spiderModel.js';
import * as FN from '../src/workspace/logic/finance.js';

let fail = 0;
const check = (ok, msg) => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); };
const row = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)]));
const acts = ['M1', 'M2', 'M3', 'W1'];
const project = { name: 'Synth', activities: acts.map(id => ({ id, name: 'Act ' + id })), resources: [{ id: 'R1' }] };
const sp = {
  activities: [row({ Code: 'M1', Start: '04/01/22  08:00:00' }), row({ Code: 'M2', Start: '05/02/22  08:00:00' }), row({ Code: 'M3' }), row({ Code: 'W1', Start: '04/01/22  08:00:00' })],
  costs: [row({ Code: 'Fin', Name: 'Financing', Cost: 1 }), row({ Code: 'Lab', Name: 'Labour', Cost: 1 })],
  activitiesCosts: [
    row({ OperCode: 'M1', CostCode: 'Fin', Fix: -514574 }), row({ OperCode: 'M2', CostCode: 'Fin', Fix: -514574 }), row({ OperCode: 'M3', CostCode: 'Fin', Fix: -514574 }),
    row({ OperCode: 'W1', CostCode: 'Lab', Fix: 1000 }),
  ],
  materials: [row({ Code: 'Cem', Name: 'Cement', Unit: 'kg' })],
  materialsCosts: [row({ MatCode: 'Cem', Fix: 2 })],
  activitiesMaterials: [row({ OperCode: 'W1', MatCode: 'Cem', Fix: 50 })],
  layouts: [row({ Code: '590', Name: 'Time x Location', Source: 'x' }), row({ Code: '10', Name: 'Gantt main', Source: 'y' })],
};

const { ext, report } = spiderModelExt(sp, project);
console.log('— materials —');
check(ext.F59 && ext.F59.materials.length === 1 && ext.F59.entries.length === 1 && ext.F59.materials[0].price === 2, 'F59 material, its price and its consumption on an activity');
console.log('— financing instalments —');
const comps = Object.fromEntries(ext.F32.components.map(c => [c.code, c]));
check(comps.Fin && comps.Fin.funding === true && comps.Lab && comps.Lab.funding === false, 'a component whose entries are all negative is a funding component, a labour one is not');
const f64 = ext.F64 && FN.normalizeFunding(ext.F64);
check(f64 && f64.tranches.length === 3, 'one F64 tranche per negative entry');
check(f64 && f64.tranches.every(t => t.amount === 514574) && f64.tranches.map(t => t.act).join() === 'M1,M2,M3', 'amounts are positive money in, linked to their activities');
check(f64 && f64.tranches[0].date === '2022-04-01' && f64.tranches[1].date === '2022-05-02', 'tranche date from the activity Start (month first, as the export writes it)');
check(f64 && f64.tranches[2].date === '' , 'no Start: no date is guessed (the window shows it as undated)');
check(!spiderModelExt({ ...sp, activitiesCosts: [sp.activitiesCosts[3]] }, project).ext.F64, 'no negative entry: no funding model');
console.log('— Time x Location —');
check(ext.F72 && ext.F72.spiderLayouts.length === 1 && ext.F72.spiderLayouts[0].code === '590' && ext.F72.spiderLayouts[0].name === 'Time x Location', 'only the time-location layout is kept (code, name)');
check(!spiderModelExt({ layouts: [sp.layouts[1]] }, project).ext.F72, 'a Gantt layout alone makes no F72 record');
check(SPIDER_IMPORT_MAP.layouts.status === 'imported' && /F72/.test(SPIDER_IMPORT_MAP.layouts.target), 'import map says where layouts go');
check(['financing', 'layouts'].every(k => report.imported.includes(k)), 'the report lists financing and layouts as imported');
console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
