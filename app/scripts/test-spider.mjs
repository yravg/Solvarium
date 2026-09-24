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

const DEMO = fileURLToPath(new URL('../public/uploads/spider-demo', import.meta.url));
const CACHE = 'E:/ARCHIVE/Generative Scheduler - Copy (2)/outputs/spider-import-cache';
const fixtures = [];
for (const f of ['1km_road_1.json', '1km_road_2.json']) fixtures.push(join(DEMO, f));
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
  check(real === rows - meta.skipped.length, `${name}: ${real} activities = ${rows} rows − ${meta.skipped.length} skipped${real !== project.activities.length ? ' (+1 synthetic StartDir anchor)' : ''}`);
  const ids = new Set(project.activities.map(a => a.id));
  let bad = 0, nlinks = 0;
  for (const a of project.activities) for (const p of a.preds) { if (p.spider?.lagType === 'StartDir') continue; nlinks++; if (!ids.has(p.id)) bad++; }
  const dropped = meta.warnings.filter(w => /dropped|skipped$/.test(w)).length;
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
    if (a.preds.some(p => p.spider && p.spider.lagType === 'StartDir')) why.push('StartDir date constraint');
    if (a.preds.some(p => project.activities.find(x => x.id === p.id)?.preds.some(q => q.spider?.lagType === 'StartDir'))) why.push('downstream of StartDir');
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

console.log(`\n${fail ? 'FAILED' : 'OK'}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
