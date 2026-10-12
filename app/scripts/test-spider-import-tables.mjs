// W-31 / W-32: the Spider tables the PRD called "parked" (costs, cost centres, materials, user fields, teams) reach the window models, for a JSON export and for a
// native .sprj (the decoder emits the same JSON shape, spiderToProject loads it). Hand-built tables with invented names; the .sprj gate reads the probe pack
// (AIRL_SPRJ_DIR, same default as test-sprj.mjs) and SKIPS without it. Nothing from a real file is copied into the repo.
// ASSUMED: an enumerated value of a user field that holds control characters or is longer than 200 characters is decoder noise, not a value (seen in one real .sprj).
// The hand-built noise check below is the CI guard for that rule. The probe pack has no .sprj with a noisy dictionary: the real-file regression only shows with AIRL_SPRJ_DIR on the owner's folder that holds one.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { spiderModelExt, SPIDER_IMPORT_MAP } from '../src/io/spiderModel.js';
import { sprjToSpiderJSON } from '../src/io/sprj.js';
import { spiderToProject } from '../src/io/spider.js';

let fail = 0;
const check = (ok, msg) => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); };
const row = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)]));
const project = { name: 'Synth', activities: [{ id: 'A', name: 'Dig' }, { id: 'B', name: 'Pour' }], resources: [{ id: 'crane' }] };

console.log('— PRD table list on hand-built tables —');
const sp = {
  costs: [row({ Code: 'lab', Name: 'Labour', Cost: 1 })],
  activitiesCosts: [row({ OperCode: 'A', CostCode: 'lab', Fix: 500 })],
  assignsCosts: [row({ OperCode: 'A', ResCode: 'crane', CostCode: 'lab', Hour: 20 })],
  resourcesCosts: [row({ ResCode: 'crane', CostCode: 'lab', Hour: 35 })],
  costCenters: [row({ Code: 'CC1', Name: 'Site' })], costCentersCont: [row({ CentCode: 'CC1', ObjType: 'C', ObjCode: 'lab' })],
  materials: [row({ Code: 'cem', Name: 'Cement', Unit: 't' })], materialsCosts: [row({ MatCode: 'cem', Fix: 90 })],
  activitiesMaterials: [row({ OperCode: 'B', MatCode: 'cem', Fix: 12 })],
  userFields: [row({ Code: 'Zone', Name: 'Zone', Type: 'Enumerable' })],
  userFieldsValues: [row({ Code: 'Zone', ObjCode: 'A', ObjType: 'O', Value: 'North' })],
  fieldsEnumerableValues: [row({ Code: 'Zone', Value: 'North', ObjType: 'O' }), row({ Code: 'Zone', Value: 'South', ObjType: 'O' })],
  teams: [row({ OperCode: 'A', Code: '1', Name: 'Day crew' })],
  assigns: [row({ OperCode: 'A', ResCode: 'crane', TeamCode: '1' })],
};
const { ext, report } = spiderModelExt(sp, project);
check(ext.F32 && ext.F32.entries.length === 2 && ext.F32.components.some(c => c.code === 'lab'), 'F32: component and its activity + assignment entries');
check(ext.F17 && ext.F17.res.crane.costs[0].perHour === 35, 'F17: resource cost per hour');
check(ext.F58 && ext.F58.centres[0].code === 'CC1' && ext.F58.centres[0].members.length === 1, 'F58: cost centre with its member');
check(ext.F59 && ext.F59.materials[0].price === 90 && ext.F59.entries.length === 1, 'F59: material, price and consumption');
check(ext.F49 && ext.F49.fields[0].options.length === 2 && ext.F49.values.A.Zone === 'North', 'F49: user field, enumerated values, value on the activity');
check(ext.F51 && ext.F51.teams.A['1'].name === 'Day crew' && ext.F11.asg['A|r|crane'].team === '1', 'F51 teams and the team of the assignment');

console.log('— structures of a native .sprj: the decoder gives the node rows no StructCode —');
const nat = spiderModelExt({ obs: [row({ Code: 'struct_main', Name: 'Structure Main' })], obsCont: [row({ Code: 'P1', Name: 'Project 1', Level: 1 }), row({ Code: 'D1', Name: 'Site', Level: 2 })], obsObjects: [row({ StructCode: 'struct_main', ObjCode: 'A', ParentCode: 'D1' })] }, project);
check(nat.ext.F21 && nat.ext.F21.structures.length === 1 && nat.ext.F21.structures[0].nodes.map(n => n.code).join() === 'P1,D1' && nat.ext.F21.structures[0].nodes[1].objs.join() === 'A', 'F21: OBS nodes without a StructCode belong to the main structure');

console.log('— Spider change log (actionsLog) —');
const logged = spiderModelExt({ ...sp, actionsLog: [row({ ActionTime: '01/13/20  22:47:39', Person: 'Admin', ActionName: 'Transfer actual data into the project' }), row({ ActionTime: '01/13/20  21:54:12', Person: 'Ann', ActionName: 'Properties changed' })] }, project);
check(logged.ext.F31 && logged.ext.F31.spiderLog.length === 2 && logged.ext.F31.spiderLog[0].time === '2020-01-13T22:47:39' && logged.ext.F31.spiderLog[1].person === 'Ann', 'F31: the Spider change log is kept (time as ISO, person, action)');
check(SPIDER_IMPORT_MAP.actionsLog.status === 'imported' && !logged.report.parked.includes('actionsLog'), 'actionsLog is imported, not parked');
const bigLog = spiderModelExt({ actionsLog: Array.from({ length: 1000 }, (_, i) => row({ ActionTime: '01/13/20  22:47:39', Person: 'A', ActionName: 'a'.repeat(300) + i })) }, project);
check(bigLog.ext.F31 && bigLog.ext.F31.spiderLog.length === 500 && bigLog.report.warnings.some(w => /F31.*500 of 1000/.test(w)), 'a long log keeps the newest 500 rows and says so');

console.log('— unreadable enumerated values —');
const noisy = { ...sp, fieldsEnumerableValues: [...sp.fieldsEnumerableValues, row({ Code: 'Zone', Value: '\x01\x00\x10Code\x02' }), row({ Code: 'Zone', Value: 'x'.repeat(201) })] };
const n = spiderModelExt(noisy, project);
check(n.ext.F49 && n.ext.F49.fields[0].options.map(o => o.value).join() === 'North,South', 'noise (control characters, over 200 characters) is not a value; the real ones stay');
check(n.report.warnings.some(w => /F49.*2 .*skipped/.test(w)), 'a warning counts the skipped values');
check(!spiderModelExt(sp, project).report.warnings.some(w => /F49/.test(w)), 'clean values: no warning');

console.log('— tables that stay parked —');
const why = (k) => SPIDER_IMPORT_MAP[k] && SPIDER_IMPORT_MAP[k].status === 'parked' && SPIDER_IMPORT_MAP[k].why;
check(!/time-phased/.test(why('assignsResourcesSkills')) && /skill/i.test(why('assignsResourcesSkills')), 'assignsResourcesSkills says why it is parked (skill assignment, not "time-phased")');
check(['structure_3', 'structure_5', 'structure_6'].every((k) => /root row/.test(why(k))), 'structure_3 / 5 / 6 (decoder tables outside the Spider JSON key list) are in the map and say what they are');
check(/Monte Carlo/.test(why('monteCarlo')) && /trend/.test(why('trendsProbability')), 'monteCarlo and trends say they are Spider\'s own results (F43 / F62 compute theirs)');
const counts = {}; for (const v of Object.values(SPIDER_IMPORT_MAP)) counts[v.status] = (counts[v.status] || 0) + 1;
check(counts.schedule === 19 && counts.imported === 41 && counts.parked === 105, `import map totals 19 / 41 / 105 (docs/prds/spider-import-map.md: the 161 Spider JSON keys, the change log and the three decoder tables structure_3 / 5 / 6), got ${counts.schedule} / ${counts.imported} / ${counts.parked}`);

console.log('— real .sprj files —');
const DIR = process.env.AIRL_SPRJ_DIR || 'E:/devReference/Spider Import/Grok files/Spider-Probes-Pack/Spider-Probes-Pack';
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.sprj$/i.test(f) ? [p] : []; });
if (!existsSync(DIR)) console.log(`SKIP  no .sprj folder at ${DIR}`);
else {
  const files = walk(DIR), bad = [], unmapped = new Set(), parkedWithData = new Map();
  for (const f of files) {
    const j = sprjToSpiderJSON(new Uint8Array(readFileSync(f)), { name: f });
    if (j._decoder.status === 'ERROR') continue;
    for (const [k, v] of Object.entries(j)) if (Array.isArray(v) && v.length) { if (!SPIDER_IMPORT_MAP[k]) unmapped.add(k); else if (SPIDER_IMPORT_MAP[k].status === 'parked') parkedWithData.set(k, (parkedWithData.get(k) || 0) + 1); }
    const r = spiderToProject(j), X = r.project.ext || {}, rows = (k) => (j[k] || []).length, uniq = (k, c) => new Set((j[k] || []).map(x => x[c])).size;
    if (rows('userFields') && !(X.F49 && X.F49.fields.length === rows('userFields'))) bad.push(`${f}: ${rows('userFields')} user fields decoded, F49 has ${X.F49 ? X.F49.fields.length : 'none'}`);
    if (rows('costCenters') && !(X.F58 && X.F58.centres.length === rows('costCenters'))) bad.push(`${f}: cost centres`);
    if (rows('materials') && !(X.F59 && X.F59.materials.length === uniq('materials', 'Code'))) bad.push(`${f}: materials`);
    if (rows('costs') && !(X.F32 && X.F32.components.filter(c => c.id.startsWith('sp_')).length === uniq('costs', 'Code'))) bad.push(`${f}: cost components`);
    if (rows('teams') && !(X.F51 && Object.keys(X.F51.teams).length)) bad.push(`${f}: teams`);
    if (r.meta.warnings.some(w => /too large/.test(w))) bad.push(`${f}: a model piece was dropped as too large`);
  }
  check(!unmapped.size, `every table the decoder fills is in the import map (W-31 / W-32)${unmapped.size ? ' — missing: ' + [...unmapped].join(', ') : ''}`);
  console.log('INFO  parked tables that hold rows in the probe pack (files): ' + [...parkedWithData].sort((a, b) => b[1] - a[1]).map(([k, c]) => `${k} ${c}`).join(', '));
  check(files.length > 0 && !bad.length, `${files.length} real .sprj files: user fields, cost centres, materials, costs and teams reach the models${bad.length ? ' — ' + bad.slice(0, 3).join(' | ') : ''}`);
}
console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
