// Spider Project JSON import/export tests against real Spider exports.
// The 1 km road demos ship in public/uploads/spider-demo; the optional local
// cache adds more exports when present. Missing files are skipped.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import * as SP from '../src/io/spider.js';

let fail = 0, pass = 0;
const check = (ok, msg) => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); };
const info = msg => console.log(`      ${msg}`);

const DEMO = fileURLToPath(new URL('../public/uploads/solvarium-demo', import.meta.url));
const CACHE = 'E:/ARCHIVE/Generative Scheduler - Copy (2)/outputs/spider-import-cache';
const fixtures = [];
for (const f of ['corridor_1.json', 'corridor_2.json']) fixtures.push(join(DEMO, f));
if (existsSync(CACHE)) {
  const want = ['1km_road_CPM.json', '1km_road_CPM_withCPD.json', '1km_road_RSC_advance.json'];
  for (const f of readdirSync(CACHE)) if (want.includes(f) || /^Thesis_BRIDGE/i.test(f) || /Meu/i.test(f)) fixtures.push(join(CACHE, f));
}
const present = fixtures.filter(f => existsSync(f));
console.log(`— fixtures: ${present.length}/${fixtures.length} present —`);
for (const f of fixtures) if (!existsSync(f)) info(`SKIP (missing) ${f}`);

const loaded = [];
console.log('\n— (1) parse / counts / link resolution —');
for (const f of present) {
  const name = basename(f);
  let text;
  try { text = readFileSync(f, 'utf8'); } catch (e) { check(false, `${name}: read failed ${e.message}`); continue; }
  let sp, r;
  try { sp = SP.parseSpiderJSON(text); r = SP.spiderToProject(text); } catch (e) { check(false, `${name}: import threw ${e.stack}`); continue; }
  const { project, meta } = r;
  const rows = (sp.activities || []).length;
  const real = project.activities.filter(a => !a.spider?.synthetic).length;
  check(real === rows - meta.skipped.length, `${name}: ${real} activities = ${rows} rows − ${meta.skipped.length} skipped`);
  const ids = new Set(project.activities.map(a => a.id));
  let bad = 0, nlinks = 0;
  for (const a of project.activities) for (const p of a.preds) { nlinks++; if (!ids.has(p.id)) bad++; }
  const dropped = meta.warnings.filter(w => /dropped|skipped$|f_UseInSched=No/.test(w)).length; // links with f_UseInSched=No are kept off the schedule, with a warning
  check(bad === 0 && nlinks + dropped === meta.counts.linksInFile, `${name}: ${nlinks} links resolve (${meta.counts.linksInFile} in file, ${dropped} dropped with warning)`);
  const cpm = E.solveCPM(project);
  check(cpm.ok, `${name}: solveCPM ok (makespan ${cpm.makespan} d, wd ${cpm.makespanWd}) · horizon ${project.horizon}`);
  info(`cals ${meta.calendars.map(c => `${c.code}:${c.hoursPerDay}h×${c.week.filter(Boolean).length}d${c.assumed ? '(assumed)' : ''}${c.exceptionDays ? '-' + c.exceptionDays + 'hol' : ''}`).join(', ')} · day0 ${meta.day0} · res ${project.resources.length} · skipped ${meta.skipped.map(s => s.code + '(' + s.reason + ')').join(',') || '-'}`);
  if (meta.warnings.length) info(`warnings(${meta.warnings.length}): ${meta.warnings.slice(0, 3).join(' | ')}${meta.warnings.length > 3 ? ' …' : ''}`);
  loaded.push({ name, f, text, sp, project, meta, cpm });
}

console.log('\n— (2) CPM vs Spider dates (*_CPM*.json) —');
for (const L of loaded.filter(x => /_CPM/i.test(x.name))) {
  const { name, project, meta, cpm } = L;
  const sd = meta.spiderDates;
  const starts = Object.values(sd).map(d => d.startDay).filter(v => v !== null);
  const fins = Object.values(sd).map(d => d.finDay).filter(v => v !== null);
  const spiderSpan = Math.max(...fins) - Math.min(...starts) + 1;
  let match = 0, matchES = 0, matchS = 0, n = 0; const reasons = {}; const worst = [];
  for (const a of project.activities) {
    const s = sd[a.id]; if (!s || s.startDay === null || s.synthetic) continue;
    n++;
    // Spider's Start is the ES timestamp (may sit on a pred's finish time on a non-working day),
    // so accept a match on either the raw ES or the snapped S.
    const dES = cpm.ES[a.id] - s.startDay, dS = cpm.S[a.id] - s.startDay;
    if (Math.abs(dES) <= 1) matchES++;
    if (Math.abs(dS) <= 1) matchS++;
    const diff = Math.abs(dES) <= Math.abs(dS) ? dES : dS;
    if (Math.abs(diff) <= 1) { match++; continue; }
    const why = [];
    if (a.preds.some(p => p.spider && p.spider.lagType === 'Volume')) why.push('volume lag');
    if (s.alap && s.alap !== 'ASAP') why.push('ALAP');
    if (a.preds.some(p => !project.activities.find(x => x.id === p.id))) why.push('dropped pred');
    // StartDir / FinDir are SNET / FNLT date constraints on the activity itself now (no synthetic anchor link)
    if (a.cstr) why.push('StartDir/FinDir date constraint');
    if (a.preds.some(p => project.activities.find(x => x.id === p.id)?.cstr)) why.push('downstream of a date constraint');
    if (meta.skipped.length && a.preds.length === 0) why.push('hammock/switch in file');
    if (project.activities.some(x => x.cal !== project.defaultCal)) why.push('multi-calendar');
    if (!why.length) why.push('duration rounding / sub-day times');
    for (const w of why) reasons[w] = (reasons[w] || 0) + 1;
    worst.push({ id: a.id, ours: cpm.S[a.id], spider: s.startDay, diff });
  }
  const pct = n ? (100 * match / n).toFixed(1) : 'n/a';
  info(`${name}: makespan ours ${cpm.makespan} d (calendar days, elapsed) vs Spider span ${spiderSpan} d (max Fin − min Start + 1) · start within ±1 d: ${match}/${n} = ${pct}% (ES ${matchES}, snapped S ${matchS})`);
  const top = Object.entries(reasons).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k}×${v}`).join(', ');
  if (top) info(`   mismatch reasons: ${top}`);
  worst.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
  if (worst.length) info(`   largest: ${worst.slice(0, 5).map(w => `${w.id} ours ${w.ours} / spider ${w.spider} (${w.diff > 0 ? '+' : ''}${w.diff})`).join('; ')}`);
  check(n > 0 && Number.isFinite(cpm.makespan), `${name}: comparison computed`);

  if (/withCPD/i.test(name)) {
    const tbl = E.computeDragTable(project, { mode: 'cpm' });
    const hpd = meta.calendars[0]?.hoursPerDay || 8;
    const spiderDrag = project.activities.filter(a => sd[a.id]?.dragH !== null && sd[a.id]?.dragH !== undefined).map(a => ({ id: a.id, dragD: sd[a.id].dragH / hpd })).sort((a, b) => b.dragD - a.dragD);
    const ours = Object.fromEntries(tbl.rows.map(r => [r.id, r.dragWd]));
    info(`   drag (top 5 by Spider f_DRAGH, Spider d vs ours wd): ${spiderDrag.slice(0, 5).map(x => `${x.id} ${x.dragD.toFixed(2)}/${ours[x.id] ?? '-'}`).join('; ')}`);
    info(`   drag (top 5 ours): ${tbl.rows.slice(0, 5).map(r => `${r.id} ${r.dragWd}/${sd[r.id]?.dragH !== null && sd[r.id]?.dragH !== undefined ? (sd[r.id].dragH / hpd).toFixed(2) : '-'}`).join('; ')}`);
  }
}

console.log('\n— (3) roundTrip on 1km_road_CPM.json —');
{
  const L = loaded.find(x => x.name === '1km_road_CPM.json');
  if (!L) info('SKIP: fixture missing');
  else {
    const rt = SP.roundTrip(L.text);
    check(rt.mismatches === 0, `roundTrip mismatches = ${rt.mismatches} (activities ${rt.activities.length}, links ${rt.links.length}, durations ${rt.durations.length}, lags ${rt.lags.length}, wbs ${rt.wbs.length})`);
    if (rt.mismatches) info(JSON.stringify({ a: rt.activities.slice(0, 3), l: rt.links.slice(0, 3), d: rt.durations.slice(0, 3), g: rt.lags.slice(0, 3), w: rt.wbs.slice(0, 3) }));
    const m1 = E.solveCPM(rt.first.project).makespan, m2 = E.solveCPM(rt.second.project).makespan;
    check(m1 === m2, `roundTrip CPM makespan ${m1} → ${m2}`);
    const back = SP.parseSpiderJSON(rt.json);
    check(rt.json.charCodeAt(0) === 0xFEFF && ['project', 'activities', 'links', 'calendars', 'resources', 'assigns', 'wbsCont', 'wbsObjects'].every(k => k in back), 'export has BOM + required top-level tables');
    check(/^\d\d\/\d\d\/\d\d  \d\d:\d\d:\d\d$/.test(back.activities[0].Start), `export date format ${back.activities[0].Start}`);
  }
}

console.log('\n— (4) buildConstruction → export → import —');
{
  const p = E.buildConstruction();
  const cpm = E.solveCPM(p);
  const json = SP.projectToSpiderJSON(p, cpm, { hoursPerDay: 8 });
  const { project: p2, meta } = SP.spiderToProject(json, { horizon: p.horizon });
  const diff = SP.diffProjects(p, p2);
  check(diff.mismatches === 0, `construction export→import identical activities/links/durations/lags (mismatches ${diff.mismatches})`);
  if (diff.mismatches) info(JSON.stringify(diff).slice(0, 600));
  const cpm2 = E.solveCPM(p2);
  check(cpm.makespan === cpm2.makespan, `construction CPM makespan ${cpm.makespan} → ${cpm2.makespan} (day0 ${meta.day0}, cal ${meta.calendars.map(c => c.code + ':' + c.week.filter(Boolean).length + 'd').join(',')})`);
  check(p2.resources.length === p.resources.length && p2.activities.every(a => JSON.stringify(a.req) === JSON.stringify(p.activities.find(x => x.id === a.id).req)), 'construction resources + assignments preserved');
  const tab = SP.projectToSpiderTabText(p);
  check(tab.startsWith('OPER\r\nCode\tName\tDurPlan') && tab.includes('LINK\r\nPredCode\tSuccCode\tTypeSF\tLagType\tLag\tLagUnit'), 'tab-text OPER/LINK tables');
  const j30 = E.buildJ30();
  const j30b = SP.spiderToProject(SP.projectToSpiderJSON(j30, E.solveCPM(j30)), { horizon: j30.horizon }).project;
  check(E.solveCPM(j30b).makespan === E.solveCPM(j30).makespan && E.solveCPM(j30).makespan === 38, `j30 export→import CPM ${E.solveCPM(j30b).makespan} (=38)`);
}

// ---------------------------------------------------------------- (W-31) everything the file holds reaches the window models
console.log('\n— (W-31) tables beyond the schedule reach the window models —');
{
  const M = await import('../src/io/spiderModel.js');
  const KNOW = (await import('../src/io/sprjKnowledge.js')).default;
  const miss = KNOW.keys.filter(k => !M.SPIDER_IMPORT_MAP[k]);
  check(miss.length === 0, `every one of the ${KNOW.keys.length} JSON tables has a target or a stated reason (${miss.slice(0, 5).join(', ') || 'none missing'})`);
  check(Object.values(M.SPIDER_IMPORT_MAP).every(v => v.status === 'imported' || v.status === 'schedule' || (v.status === 'parked' && v.why)), 'a parked table always says why');

  const row = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)]));
  const syn = {
    project: { Code: 'S', Name: 'Synth', Version: '1', CurTime: '1577865600' },
    calendars: [row({ Code: '1', Name: 'Std', Main: 'Main', WeekCode: 'w' })], weeks: [row({ Code: 'w', Name: 'W', Mon: 8, Tue: 8, Wed: 8, Thu: 8, Fri: 8, Sat: 0, Sun: 0 })],
    days: ['1', '2', '3', '4', '5'].map(d => row({ WeekCode: 'w', DayNumber: d, Start: '8:00', Fin: '16:00' })), excepts: [], calendarsExcepts: [],
    activities: [row({ Code: 'A', Name: 'Dig', Calen: '1', DPH: 'Duration', DurPlan: 80, DurPlanD: 10, Start: '01/01/20  08:00:00', Fin: '01/14/20  16:00:00' }), row({ Code: 'B', Name: 'Pour', Calen: '1', DPH: 'Duration', DurPlan: 40, DurPlanD: 5, Start: '01/15/20  08:00:00', Fin: '01/21/20  16:00:00' })],
    links: [row({ PredCode: 'A', SuccCode: 'B', TypeSF: 'FS' })],
    resources: [row({ Code: 'crane', Name: 'Crane', Calen: '1', Number: 2 }), row({ Code: 'man', Name: 'Man', Calen: '1', Number: 4 })],
    assigns: [row({ OperCode: 'A', ResCode: 'crane', Number: 1, TeamCode: '2' }), row({ OperCode: 'A', ResCode: 'man', Number: 2, TeamCode: '1' })],
    costs: [row({ Code: 'lab', Name: 'Labour', Cost: 1, f_UseInSched: 'Yes', f_UseInRisk: 'Yes' }), row({ Code: 'fund', Name: 'Funding', Cost: -2 })],
    activitiesCosts: [row({ OperCode: 'A', CostCode: 'lab', Fix: 500, Plan: 9999 }), row({ OperCode: 'B', CostCode: 'lab', Plan: 777 }), row({ OperCode: 'ghost', CostCode: 'lab', Fix: 1 })],
    resourcesCosts: [row({ ResCode: 'man', CostCode: 'lab', Hour: 12.5 })],
    materials: [row({ Code: 'cem', Name: 'Cement', Unit: 'bag' }), row({ Code: 'sand', Name: 'Sand' })],
    materialsCosts: [row({ MatCode: 'cem', CostCode: 'lab', Fix: 7 }), row({ MatCode: 'cem', CostCode: 'fund', Fix: 1 })],
    resourcesMaterials: [row({ ResCode: 'crane', MatCode: 'sand', Hour: 3 })], activitiesMaterials: [row({ OperCode: 'B', MatCode: 'cem', Fix: 40 })],
    costCenters: [row({ Code: 'E', Name: 'Expenses', IncSpend: 'Yes', IncProf: 'No' })],
    costCentersCont: [row({ CentCode: 'E', ObjCode: 'lab', ObjType: 'C' }), row({ CentCode: 'E', ObjCode: 'cem', ObjType: 'M' })],
    resCenters: [row({ Code: 'G1', Name: 'People' })], resCentersCont: [row({ CentCode: 'G1', ObjCode: 'man' })],
    userFields: [row({ Code: 'Zone', Name: 'Zone', Type: 'Text' }), row({ Code: 'Qty', Name: 'Qty', Type: 'Numerical', f_UseInRisk: 'Yes' })],
    userFieldsValues: [row({ Code: 'Zone', ObjCode: 'A', Value: 'N', ObjType: 'O' }), row({ Code: 'Qty', ObjCode: 'B', Value: '12.5', ObjType: 'O' }), row({ Code: 'Qty', ObjCode: 'crane', Value: '3', ObjType: 'R' })],
    fieldsEnumerableValues: [row({ Code: 'Unit', Value: 'm3', ObjType: 'O' })],
    teams: [row({ OperCode: 'A', Code: '1', Name: 'Day crew', UnitPercent: 'Unit of volume', Fixed: 'No' }), row({ OperCode: 'A', Code: '2', Name: 'Lift', Fixed: 'Yes' })],
    obs: [row({ Code: 'struct_main', Name: 'Org' })], obsCont: [row({ StructCode: 'struct_main', Code: 'top', Name: 'Company', Level: 1 }), row({ StructCode: 'struct_main', Code: 'p1', Name: 'People', Level: 2 }), row({ StructCode: 'struct_main', Code: 'p2', Name: 'Plant', Level: 2 })],
    obsObjects: [row({ StructCode: 'struct_main', ObjCode: 'man', ParentCode: 'p1' }), row({ StructCode: 'struct_main', ObjCode: 'crane', ParentCode: 'p2' }), row({ StructCode: 'struct_main', ObjCode: 'A', ParentCode: 'p1' })],
    mbs: [row({ Code: 'struct_main', Name: 'Mat' })], mbsCont: [row({ StructCode: 'struct_main', Code: 'all', Name: 'All materials', Level: 1 })], mbsObjects: [row({ StructCode: 'struct_main', ObjCode: 'cem', ParentCode: 'all' })],
    performance: [row({ OperCode: 'A', OperName: 'A', f_InputTime: '01/13/20  21:39:39', Type: 'A', Start: '01/01/20  08:00:00', Fin: '01/06/20  18:00:00', Vol: '40', Unit: 'm2', DPH: 'Productivity', Dur: '40', NumDaysFact: '4', WorkLoadFact: '440', CostFact: '1500.5' }),
      row({ OperCode: 'A', ResCode: 'crane', f_InputTime: '01/13/20  21:39:39', Type: 'A_cr', Start: '01/02/20  08:00:00', Fin: '01/06/20  18:00:00', WorkLoadFact: '40', CostFact: '99' }),
      row({ OperCode: 'ghost', f_InputTime: '01/13/20  21:39:39', Start: '01/01/20  08:00:00', Fin: '01/06/20  18:00:00', CostFact: '5' })],
    users: [row({ Code: 'Admin', Name: 'Boss', RightCode: 'Admin' })], accessRights: [row({ Code: 'Admin', Name: 'All rights' })],
  };
  const { project: P, meta: PM } = SP.spiderToProject(JSON.parse(JSON.stringify(syn)));
  const X = P.ext || {};
  const f32 = X.F32;
  check(!!f32 && ['TD', 'FX', 'RES'].every(id => f32.components.some(c => c.id === id)), 'F32 keeps the three default components');
  const lab = f32 && f32.components.find(c => c.id === 'sp_lab');
  check(lab && lab.name === 'Labour' && lab.unitCost === 1 && lab.sched === true && lab.risk === true && !lab.funding, 'F32 component from `costs` (name, unit cost, scheduling and risk flags)');
  check(f32 && f32.components.find(c => c.id === 'sp_fund').funding === true, 'F32 negative unit cost marks a funding component');
  const ent = f32 ? f32.entries : [];
  check(ent.length === 1 && ent[0].kind === 'activity' && ent[0].obj === 'A' && ent[0].fix === 500, 'F32 entries: only the cost INPUT (Fix) of a known activity, never the calculated Plan');
  const man = (X.F17 && X.F17.res && X.F17.res.man) || {};
  check(man.costs && man.costs.length === 1 && man.costs[0].perHour === 12.5, 'F17 resource cost per hour by component');
  check(P.resources.find(r => r.id === 'man').rate === 100, 'the day-grid resource rate is unchanged (12.5 x 8)');
  const f59 = X.F59;
  const cem = f59 && f59.materials.find(m => m.id === 'sp_cem');
  check(cem && cem.unit === 'bag' && cem.price === 8, 'F59 material: unit and price (sum of the Fix of its cost components)');
  check(f59 && f59.materials.length === 2 && f59.entries.some(e => e.mat === 'sp_sand' && e.kind === 'resource' && e.obj === 'crane' && e.mode === 'hour' && e.rate === 3), 'F59 resource-hour consumption entry');
  check(f59 && f59.entries.some(e => e.mat === 'sp_cem' && e.kind === 'activity' && e.obj === 'B' && e.mode === 'fixed' && e.qty === 40), 'F59 activity fixed consumption entry');
  const f58 = X.F58, cen = f58 && f58.centres.find(c => c.code === 'E');
  check(cen && cen.incSpend === true && cen.incProfit === false && cen.members.some(m => m.type === 'component' && m.id === 'sp_lab') && cen.members.some(m => m.type === 'material' && m.id === 'sp_cem'), 'F58 centre with component and material members');
  check(man.pool === 'People', 'F17 resource group (resource centre) in the pool column');
  const f49 = X.F49;
  check(f49 && f49.fields.map(f => f.code + ':' + f.type).join() === 'Zone:text,Qty:number' && f49.fields[1].useInRisk === true, 'F49 user fields with type and risk flag');
  check(f49 && f49.values.A.Zone === 'N' && f49.values.B.Qty === 12.5 && !f49.values.crane, 'F49 activity values (typed); resource values are not activity values');
  check(f49 && f49.enums && f49.enums.Unit && f49.enums.Unit.join() === 'm3', 'F49 enumerated values of a standard field are kept');
  const t51 = X.F51 && X.F51.teams && X.F51.teams.A;
  check(t51 && t51['1'].name === 'Day crew' && t51['2'].fixed === true, 'F51 teams of an activity');
  check(X.F11 && X.F11.asg['A|r|crane'].team === '2' && X.F11.asg['A|r|man'].team === '1', 'F11 assignment team');
  { // performance actuals -> the F34 archive (one period per input time), which F46 reads as the actual cost
    const ar = X.F34 && X.F34.archive;
    check(ar && ar.length === 1 && ar[0].start === '2020-01-01' && ar[0].finish === '2020-01-06', 'F34 archive: one period per input time, dates from Start / Fin');
    const f = ar && ar[0].rows;
    check(f && f.length === 1 && f[0].id === 'A' && f[0].actualCost === 1500.5 && f[0].volDone === 40 && f[0].workload === 440, 'F34 fact of the activity row only (no resource rows, no unknown activity): actual cost, volume, workload');
    check(PM.modelImport.imported.includes('performance'), 'performance is reported as imported');
  }
  const st = (X.F21 && X.F21.structures) || [];
  const obs = st.find(s => s.type === 'OBS'), mbs = st.find(s => s.type === 'MBS');
  check(obs && obs.name === 'Org' && obs.nodes.length === 3 && obs.nodes.find(n => n.code === 'p1').parent === 'top' && obs.nodes.find(n => n.code === 'top').parent == null, 'F21 OBS tree rebuilt from Level');
  check(obs && obs.nodes.find(n => n.code === 'p1').objs.join() === 'man,A' && obs.nodes.find(n => n.code === 'p2').objs.join() === 'crane', 'F21 resources kept as the objects of their OBS node');
  { // F21 shows the non-activity members (resources, materials) of an imported node
    const ST = await import('../src/workspace/logic/structures.js'), n1 = obs.nodes.find(n => n.code === 'p1');
    check(JSON.stringify(ST.nodeObjects(P, n1)) === JSON.stringify([{ code: 'man', name: 'Man', type: 'resource' }]), 'F21 node objects: the resource of an OBS node (activities are shown as activities)');
    check(JSON.stringify(ST.nodeObjects(P, mbs.nodes[0])) === JSON.stringify([{ code: 'cem', name: 'Cement', type: 'material' }]), 'F21 node objects: the material of an MBS node');
  }
  check(obs && P.activities.find(a => a.id === 'A').struct[obs.code] === 'p1', 'F21 an activity in an additional structure becomes its member');
  check(mbs && mbs.nodes[0].objs.join() === 'cem', 'F21 MBS holds the material');
  check(PM.modelImport && PM.modelImport.imported.includes('costs') && PM.modelImport.imported.includes('teams') && PM.modelImport.imported.includes('users'), 'meta.modelImport lists what was loaded and what stays parked');
  const bare = JSON.parse(JSON.stringify(syn)); for (const k of M.EXTRA_KEYS) delete bare[k];
  const { project: Q } = SP.spiderToProject(bare);
  check(!Q.ext || !Q.ext.F32, 'a file without those tables gets no model data');
  check(E.solveCPM(P).makespan === E.solveCPM(Q).makespan && JSON.stringify(P.activities.map(a => [a.id, a.dur, a.preds, a.req])) === JSON.stringify(Q.activities.map(a => [a.id, a.dur, a.preds, a.req])), 'the schedule model is identical with and without them');
  const big = JSON.parse(JSON.stringify(syn)); big.activitiesCosts = Array.from({ length: 30000 }, (_, i) => row({ OperCode: 'A', CostCode: 'lab', Fix: i + 1 }));
  const { project: G, meta: GM } = SP.spiderToProject(big);
  check(JSON.stringify(G.ext || {}).length < M.MODEL_EXT_MAX_CHARS * 2 && GM.warnings.some(w => /too large/.test(w)), 'size guard drops an over-large model table with a warning');

  // Cyrillic: Spider writes cp1251 bytes that arrive read as cp1252 (JSON export and .sprj alike); names are repaired on import, accented Latin text is left alone
  {
    const moji = (s) => [...s].map(c => { const n = c.charCodeAt(0); return String.fromCharCode(n === 0x401 ? 0xA8 : n === 0x451 ? 0xB8 : n - 0x410 + 0xC0); }).join('');
    const cy = JSON.parse(JSON.stringify(syn));
    cy.activities[0].Name = moji('Дорога') + ' 1'; cy.resources[0].Name = moji('Кран'); cy.obsCont[0].Name = moji('Компания'); cy.activities[1].Name = 'Café Übergang';
    const { project: C } = SP.spiderToProject(cy);
    check(C.activities[0].name === 'Дорога 1' && C.resources[0].name === 'Кран', 'cp1251 mojibake in activity and resource names is repaired');
    check(C.ext.F21.structures.find(s => s.type === 'OBS').nodes[0].name === 'Компания', 'cp1251 mojibake in OBS node names is repaired');
    check(C.activities[1].name === 'Café Übergang', 'accented Latin text is left alone');
    const demo = join(DEMO, '1km_road_1.json');
    if (existsSync(demo)) {
      const { project: D } = SP.spiderToProject(readFileSync(demo, 'utf8')), s = JSON.stringify(D.ext || {});
      check(/[Ѐ-ӿ]/.test(s) && !/[À-ÿ]{2,}/.test(s), 'the shipped demo: Russian structure and user-field names read as Cyrillic');
    }
  }

  // the same tables as a Spider TSV set (spiderTsv.js) reach the same models; TSV table names are written by hand here
  {
    const T = await import('../src/workspace/logic/spiderTsv.js'), S = await import('../src/workspace/logic/spiderSchema.js');
    const MODEL_TSV = { oper_cost: 'activitiesCosts', assign_cost: 'assignsCosts', res_cost: 'resourcesCosts', mat: 'materials', mat_cost: 'materialsCosts', res_mat: 'resourcesMaterials', oper_mat: 'activitiesMaterials',
      costcenter: 'costCenters', costcenter_cont: 'costCentersCont', rescenter: 'resCenters', rescenter_cont: 'resCentersCont', userfield: 'userFields', field: 'userFieldsValues', enumvalue: 'fieldsEnumerableValues',
      assignteam: 'teams', obs: 'obs', obs_obj: 'obsObjects', mbs: 'mbs', mbs_cont: 'mbsCont', mbs_obj: 'mbsObjects', user: 'users' };
    const toTable = Object.fromEntries([...Object.entries(S.JSON_TABLE), ...Object.entries(MODEL_TSV).map(([t, j]) => [j, t])]);
    const files = [];
    for (const [key, val] of Object.entries(syn)) {
      const table = toTable[key]; if (!table) continue;
      const rows = Array.isArray(val) ? val : [val]; if (!rows.length) continue;
      const fields = [...new Set(rows.flatMap(r => Object.keys(r)))];
      files.push({ name: table + '.txt', bytes: new TextEncoder().encode([fields.join('\t'), ...rows.map(r => fields.map(f => r[f] ?? '').join('\t'))].join('\r\n') + '\r\n') });
    }
    const R = T.readTsvSet(files), X2 = (R.project && R.project.ext) || {};
    check(R.ok, 'TSV set reads' + (R.ok ? '' : ': ' + R.error));
    check(X2.F32 && X2.F32.components.some(c => c.id === 'sp_lab') && X2.F32.entries.length === 1, 'TSV: F32 components and cost entries');
    check(X2.F17 && X2.F17.res.man && X2.F17.res.man.costs[0].perHour === 12.5 && X2.F17.res.man.pool === 'People', 'TSV: F17 rate per hour and resource group');
    check(X2.F59 && X2.F59.materials.length === 2 && X2.F59.entries.length === 2, 'TSV: F59 materials and consumption');
    check(X2.F58 && X2.F58.centres.length === 1 && X2.F58.centres[0].members.length === 2, 'TSV: F58 cost centre members');
    check(X2.F49 && X2.F49.fields.length === 2 && X2.F49.values.A.Zone === 'N', 'TSV: F49 user fields and values');
    check(X2.F51 && X2.F51.teams.A['1'].name === 'Day crew' && X2.F11 && X2.F11.asg['A|r|crane'].team === '2', 'TSV: F51 teams and F11 assignment team');
    check(X2.F21 && X2.F21.structures.some(s => s.type === 'OBS' && s.nodes.length === 3) && X2.F21.structures.some(s => s.type === 'MBS'), 'TSV: F21 OBS and MBS');
    check(R.report && R.report.rows.find(r => r.table === 'mat').note.includes('window models'), 'TSV: the report says the table was loaded into the models');
  }

  const d1 = join(DEMO, '1km_road_1.json');
  if (existsSync(d1)) {
    const { project: D, meta: DM } = SP.spiderToProject(readFileSync(d1, 'utf8'));
    const x = D.ext;
    check(x.F32.components.length === 3 + 6, 'demo: 6 cost components');
    check(x.F59.materials.length === 8, 'demo: 8 materials');
    check(x.F58.centres.length === 2, 'demo: 2 cost centres');
    check(x.F49.fields.length === 2 && Object.keys(x.F49.values).length > 0, 'demo: user fields and values');
    check(Object.keys(x.F51.teams).length > 5, 'demo: teams per activity');
    check(x.F21.structures.some(s => s.type === 'OBS') && x.F21.structures.some(s => s.type === 'MBS'), 'demo: OBS and MBS structures');
    check(DM.modelImport.imported.length >= 10, `demo: ${DM.modelImport.imported.length} tables loaded into models`);
    info(`demo ext chars ${JSON.stringify(x).length}`);
  }
}

console.log(`\n${fail ? 'FAILED' : 'OK'}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
