// Excel scenario book (io/xlsxGantt.js scenariosToGanttWorkbook, workspace/logic/scenarioOps.js bookTables): several scenarios in one workbook,
// one Gantt sheet each in the source format, plus Summary and Changes. Synthetic cases always run; the client workbook / XER checks SKIP without the files.
// Usage: node scripts/test-scenario-xlsx.mjs
import { existsSync, readFileSync } from 'node:fs';
import { unzipSync, strFromU8, strToU8, zipSync } from 'fflate';
import * as E from '../src/engine/engine.js';
import { readGanttWorkbook, ganttToProject, projectToGanttWorkbook, scenariosToGanttWorkbook, listWorkbookSheets, addDays } from '../src/io/xlsxGantt.js';
import { bookTables, planEngine, keyDates, impactTable, scopeTable, weatherPairs, scenarioBook } from '../src/workspace/logic/scenarioOps.js';
import { promptScenarios } from '../src/workspace/logic/optRun.js';
import { levelAroundLOE } from '../src/workspace/logic/loeLoading.js';
import { xerToProject } from '../src/io/xer.js';
import { clientFixture, SYNTHETIC } from './fixtures.mjs';

let pass = 0, fail = 0, skip = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };
const pkgOf = buf => unzipSync(new Uint8Array(buf));
const sheetXml = (buf, name) => { // the sheet part behind a tab name
  const p = pkgOf(buf), wb = strFromU8(p['xl/workbook.xml']), rels = strFromU8(p['xl/_rels/workbook.xml.rels']);
  const tag = [...wb.matchAll(/<sheet\b[^>]*>/g)].map(m => m[0]).find(s => s.includes(`name="${name}"`));
  const rid = tag.match(/r:id="([^"]+)"/)[1], target = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map(m => m[0]).find(s => s.includes(`Id="${rid}"`)).match(/Target="([^"]+)"/)[1];
  return strFromU8(p['xl/' + target.replace(/^\/?xl\//, '')]);
};
const dupCells = sx => { const c = [...sx.matchAll(/<c r="([A-Z]+\d+)"/g)].map(m => m[1]); return c.length - new Set(c).size; };
const colN = s => { let n = 0; for (const ch of s) n = n * 26 + ch.charCodeAt(0) - 64; return n; };
const mergeClash = sx => { // merged ranges of one row that overlap
  const byRow = new Map(); let bad = 0;
  for (const m of sx.matchAll(/<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)\2"\/>/g)) { const r = byRow.get(m[2]) || []; r.push([colN(m[1]), colN(m[3])]); byRow.set(m[2], r); }
  for (const r of byRow.values()) { r.sort((a, b) => a[0] - b[0]); for (let i = 1; i < r.length; i++) if (r[i][0] <= r[i - 1][1]) bad++; }
  return bad;
};
const spansOf = (buf, sheet) => readGanttWorkbook(buf, { sheet }).rows.filter(r => r.kind === 'vessel').flatMap(r => r.spans.map(s => r.label + '|' + s.label + '|' + s.start + '|' + s.end)).sort();
const expected = (project, res, day0) => project.activities.filter(a => a.id !== 'START' && a.dur > 0).map(a => (a.wbs || '') + '|' + a.name + '|' + addDays(day0, res.S[a.id]) + '|' + addDays(day0, res.F[a.id] - 1)).sort();
const clone = p => ({ ...p, activities: p.activities.map(a => ({ ...a, preds: a.preds.map(l => ({ ...l })), req: { ...a.req } })) });

// a small vessel project: two vessels, bars in sequence (no overlap on a row), continuous calendar
const DAY0 = '2027-01-04', H = 200;
const vessel = () => ({ key: 'custom', name: 'Synthetic offshore campaign', unit: 'd', horizon: H, defaultCal: 'all7',
  calendars: { all7: E.makeCalendar('all7', 'Continuous', [1, 1, 1, 1, 1, 1, 1], 0, H) },
  resources: [{ id: 'HLV', name: 'HLV', cap: 1, rate: 0, color: '#4472C4' }, { id: 'DSV', name: 'DSV', cap: 1, rate: 0, color: '#70AD47' }],
  activities: [
    { id: 'START', name: 'Project start (day 0)', dur: 0, preds: [], req: {}, cal: 'all7', crash: null, wbs: 'Milestones' },
    { id: 'H1', name: 'Jacket A install', dur: 10, preds: [{ id: 'START', type: 'FS', lag: 5 }], req: { HLV: 1 }, cal: 'all7', crash: null, wbs: 'HLV' },
    { id: 'H2', name: 'Topside A lift', dur: 6, preds: [{ id: 'H1', type: 'FS', lag: 2 }], req: { HLV: 1 }, cal: 'all7', crash: null, wbs: 'HLV' },
    { id: 'D1', name: 'Riser tie-in A', dur: 12, preds: [{ id: 'H2', type: 'FS', lag: 0 }], req: { DSV: 1 }, cal: 'all7', crash: null, wbs: 'DSV' },
    { id: 'D2', name: 'Hook-up A', dur: 8, preds: [{ id: 'D1', type: 'FS', lag: 1 }], req: { DSV: 1 }, cal: 'all7', crash: null, wbs: 'DSV' },
  ], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: 'USD' });

console.log('— fresh scenario book —');
{
  const sample = vessel(), book = pkgOf(projectToGanttWorkbook(sample, E.solveCPM(sample), { day0: DAY0 }));
  book['xl/styles.xml'] = strToU8(strFromU8(book['xl/styles.xml']).replaceAll('patternType="solid"', 'patternType="lightUp"'));
  const sheetPart = "xl/worksheets/sheet1.xml"; book[sheetPart] = strToU8(strFromU8(book[sheetPart]).replace(/<mergeCells[^>]*>[\s\S]*?<\/mergeCells>/g, ""));
  const hatch = readGanttWorkbook(zipSync(book)).rows.flatMap(r => r.spans).find(s => s.label === 'Jacket A install');
  ok(hatch?.days === 10 && !hatch.merged, 'unmerged hatched activity retains all its days');
  const base = vessel(), fast = clone(base), late = clone(base);
  fast.activities[1].dur = 7; late.activities[3].preds[0].lag = 9;
  const list = [['Open schedule', base], ['Fast jacket', fast], ['DSV late: 9 d wait / standby [rev]', late], ['Fast jacket', fast]].map(([name, project]) => ({ name, project, res: E.solveCPM(project), base: base.activities }));
  const solve = p => { const r = list.find(e => e.project === p).res; return { makespan: r.makespan, finish: addDays(DAY0, r.makespan - 1), critical: r.critical.size, cost: null }; };
  const tables = bookTables(list, solve, 'd');
  ok(tables[0].name === 'Summary' && tables[0].rows.length === 5 && tables[0].rows[2][7] === -3 && tables[0].rows[3][7] === 9 && tables[0].rows[1][7] === '', 'Summary: one row per scenario, change against the first (−3 d, +9 d)');
  ok(tables[1].rows.length === 1 + 3 && tables[1].rows.some(r => r[1] === 'H1' && r[4] === 'dur' && r[5] === 10 && r[6] === 7) && tables[1].rows.some(r => r[4].startsWith('lag ') && r[6] === 9), 'Changes: one row per edit with before and after');
  const out = scenariosToGanttWorkbook(list, { day0: DAY0, title: base.name, tables });
  ok(out.template === false && out.sheets.length === 6 && out.sheets[0] === 'Summary' && out.sheets[1] === 'Changes', 'fresh workbook: Summary, Changes, then one sheet per scenario');
  ok(new Set(out.sheets.map(s => s.toLowerCase())).size === 6 && out.sheets.every(s => s.length <= 31 && !/[[\]:*?/\\]/.test(s)) && out.sheets[5] === 'Fast jacket 2', 'sheet names: unique, at most 31 characters, no forbidden character');
  ok(JSON.stringify(listWorkbookSheets(out.buf).map(s => s.name)) === JSON.stringify(out.sheets), 'the workbook lists the same tabs in the same order');
  let good = true; for (let i = 0; i < list.length; i++) good = good && JSON.stringify(spansOf(out.buf, out.sheets[i + 2])) === JSON.stringify(expected(list[i].project, list[i].res, DAY0));
  ok(good, 'every scenario sheet reads back with the bars on its own CPM dates');
  const dims = out.sheets.slice(2).map(n => sheetXml(out.buf, n).match(/<dimension ref="A1:([A-Z]+)/)[1]);
  ok(new Set(dims).size === 1, 'all scenario sheets share one date axis (' + dims[0] + ')');
  ok(strFromU8(pkgOf(out.buf)['[Content_Types].xml']).split('worksheet+xml').length - 1 === 6, 'six worksheet parts declared');
  const one = projectToGanttWorkbook(base, list[0].res, { day0: DAY0, title: base.name });
  ok(JSON.stringify(spansOf(one, 'REV')) === JSON.stringify(expected(base, list[0].res, DAY0)), 'the single-schedule export is unchanged in content');
}

console.log('— bars that overlap on one row —');
{
  const p = E.buildConstruction(), res = E.solveCPM(p);
  const sx = sheetXml(projectToGanttWorkbook(p, res, { day0: '2024-07-15' }), 'REV');
  ok(dupCells(sx) === 0 && mergeClash(sx) === 0, 'construction demo (WBS rows with parallel activities): no cell written twice, no overlapping merge');
  const bars = (sx.match(/t="inlineStr"/g) || []).length;
  ok(bars >= p.activities.filter(a => a.dur > 0).length, 'every activity still has its bar (' + bars + ' text cells)');
}

console.log('— into the imported workbook —');
{
  const src = vessel(), buf0 = projectToGanttWorkbook(src, E.solveCPM(src), { day0: DAY0, title: src.name, dateEnd: addDays(DAY0, 120) });
  const { project, meta } = ganttToProject(readGanttWorkbook(buf0));
  const sc = clone(project); sc.activities.find(a => a.name === 'Topside A lift').dur += 4;
  const far = clone(project); far.activities.find(a => a.name === 'Hook-up A').dur += 400;
  far.horizon = 700; far.calendars = { all7: E.makeCalendar('all7', 'Continuous', [1, 1, 1, 1, 1, 1, 1], meta.day0Weekday || 0, 700) };
  const list = [{ name: 'Open schedule', project, res: E.solveCPM(project) }, { name: 'REV', project: sc, res: E.solveCPM(sc) }];
  const tables = [{ name: 'Summary', rows: [['Scenario', 'Finish'], ['Open schedule', 1]] }];
  const out = scenariosToGanttWorkbook(list, { day0: meta.day0, meta, template: buf0, tables });
  ok(out.template === true && JSON.stringify(out.sheets) === JSON.stringify(['Summary', 'Open schedule', 'REV 2']), 'scenario sheets are added to the source workbook; a name already used gets a number');
  ok(sheetXml(out.buf, 'REV') === sheetXml(buf0, 'REV'), 'the source sheet is byte for byte what it was');
  ok(JSON.stringify(spansOf(out.buf, 'REV 2')) === JSON.stringify(spansOf(projectToGanttWorkbook(sc, list[1].res, { day0: meta.day0, meta }), 'REV')) && JSON.stringify(spansOf(out.buf, 'Open schedule')) === JSON.stringify(spansOf(buf0, 'REV')), 'each added sheet reads back with its scenario dates');
  ok(spansOf(out.buf, 'REV 2').join() !== spansOf(out.buf, 'Open schedule').join(), 'the edited scenario differs from the open schedule');
  const p = pkgOf(out.buf), wb = strFromU8(p['xl/workbook.xml']);
  const ids = [...wb.matchAll(/\bsheetId="(\d+)"/g)].map(m => m[1]), rids = [...wb.matchAll(/r:id="([^"]+)"/g)].map(m => m[1]);
  ok(new Set(ids).size === ids.length && new Set(rids).size === rids.length && rids.every(r => strFromU8(p['xl/_rels/workbook.xml.rels']).includes(`Id="${r}"`)), 'sheet ids and relationship ids are unique and resolve');
  ok(!/r:id=|codeName=|tabSelected=|<drawing|<legacyDrawing/.test(sheetXml(out.buf, 'REV 2')), 'a copy carries no drawing, code name or selected-tab state');
  const warnings = [], fb = scenariosToGanttWorkbook([list[0], { name: 'Far', project: far, res: E.solveCPM(far) }], { day0: meta.day0, meta, template: buf0, warnings });
  ok(fb.template === false && warnings.length === 1 && /date header/.test(warnings[0]) && fb.sheets.join() === 'Open schedule,Far', 'a scenario past the date header of the workbook: fresh workbook and a warning');
}

console.log('— levelled plans, impact summary —');
{
  ok(planEngine() === 'airl' && planEngine('cpm') === 'cpm' && planEngine('spider', false) === 'airl' && planEngine('spider', true) === 'spider' && planEngine('x', true) === 'airl', 'scenario plan engine: AIRL unless CPM is chosen; Spider RSC only with a Spider source');
  const base = vessel();
  base.activities.push({ id: 'H3', name: 'Jacket B install', dur: 9, preds: [{ id: 'START', type: 'FS', lag: 5 }], req: { HLV: 1 }, cal: 'all7', crash: null, wbs: 'HLV' },
    { id: 'RFD', name: 'Ready for drilling', dur: 0, preds: [{ id: 'D2', type: 'FS', lag: 0 }], req: {}, cal: 'all7', crash: null, wbs: 'Milestones', cstr: { type: 'FNLT', day: 60 } });
  base.activities.find(a => a.id === 'D1').preds.push({ id: 'H3', type: 'FS', lag: 0 });
  const slow = clone(base); slow.activities.find(a => a.id === 'D1').dur = 20;
  const lev = p => levelAroundLOE(E, p, E.makeOrder(p, 'LST')), cpm = E.solveCPM(base), l0 = lev(base), l1 = lev(slow);
  ok(l0.ok && l0.makespan > cpm.makespan, 'one HLV, two jackets at once: the levelled plan (' + l0.makespan + ' d) ends after the CPM (' + cpm.makespan + ' d)');
  const list = [{ name: 'Open schedule', project: base, res: l0, base: base.activities }, { name: 'Slow tie-in', project: slow, res: l1, base: base.activities }];
  const fall = keyDates(base, null, DAY0, addDays);
  ok(fall.length === 1 && fall[0].act === 'RFD' && fall[0].contract === addDays(DAY0, 60), 'key dates without a contract register: the finish-constrained activities, the constraint as contract date');
  const keys = keyDates(base, { milestones: [{ id: 'm1', name: 'RFD platform A', act: 'RFD', contract: '2027-03-01', rfd: '2027-03-10', ld: 'Company to contractor' }, { id: 'm2', name: 'gone', act: 'ZZ', contract: '2027-03-01' }] }, DAY0, addDays);
  ok(keys.length === 1 && keys[0].name === 'RFD platform A' && keys[0].party === 'Company to contractor' && keys[0].rfd === '2027-03-10' && fall[0].rfd === null, 'key dates from the contract register: milestones tied to an activity of the schedule');
  const tb = impactTable(list, keys, { day0: DAY0, addDays, rate: 1000, standbyRate: 500, title: base.name, plan: 'AIRL' });
  // columns: Key date, Activity, Location, Wellhead, Contract date, RFD date, then scenario 0 [Completion, Float, RFD float, LD], scenario 1 [Completion, Float, RFD float, Impact, RFD impact, LD]
  const row = tb.rows.find(r => r[0] && r[0].b === undefined && r[0] === 'RFD platform A'), done = i => addDays(DAY0, list[i].res.F.RFD), fl = i => Math.round((Date.parse('2027-03-01') - Date.parse(done(i))) / 864e5);
  ok(row && row[2] === 'Milestones' && row[3] === '' && row[4].d === '2027-03-01' && row[5].d === '2027-03-10' && row[6].d === done(0) && row[7].v === fl(0) && /^E\d+-G\d+$/.test(row[7].f) && row[8].v === fl(0) + 9 && /^F\d+-G\d+$/.test(row[8].f), 'impact row: a one-level WBS is the location, no wellhead, contract date, RFD date, completion on the levelled plan, float and RFD float as formulas with their values (' + fl(0) + ' d, ' + (fl(0) + 9) + ' d)');
  ok(row[10].d === done(1) && row[11].v === fl(1) && row[12].v === fl(1) + 9 && row[13].v === fl(1) - fl(0) && row[13].v < 0 && /^\$G\d+-K\d+$/.test(row[13].f) && row[14].v === fl(1) - fl(0) && /^M\d+-I\d+$/.test(row[14].f) && row[15].v === Math.max(0, -fl(1)) * 1000 && /\$B\$3/.test(row[15].f), 'second scenario: completion, float, RFD float, CD impact against the first (' + row[13].v + ' d), RFD impact, LD exposure from the rate cell');
  const sb = tb.rows.find(r => r[0] && r[0].b === 'Standby days'), sc2 = tb.rows.find(r => r[0] && r[0].b === 'Standby cost'), tot = tb.rows.find(r => r[0] && r[0].b === 'Total exposure');
  ok(sb && sb[9] === 0 && sb[15] === fl(0) - fl(1) && sc2[15].v === (fl(0) - fl(1)) * 500 && /\*\$B\$4$/.test(sc2[15].f) && tot[15].v === sc2[15].v + Math.max(0, -fl(1)) * 1000, 'standby: the days a scenario ends after the first (' + sb[15] + ' d, editable), cost from the standby rate cell, total exposure = LD + standby');
  ok(tb.rows.some(r => r[0] && r[0].b === 'Notes') && tb.rows.some(r => r[0] === 'Scenario #2: Slow tie-in' && /D1/.test(r[1])) && tb.merges.length === 2, 'notes describe each scenario by its edits ("Scenario #n: name"); one merged heading per scenario');
  const hdr = tb.rows[6];
  ok(!hdr.some(c => c && /SIMOP|Affected|Load-out|comparison/i.test(c.b || c)) && hdr.length === 16, 'backward compatibility: no variant, load-out, SIMOP or note gives no extra block (' + hdr.length + ' columns)');
  const sc = scopeTable(list[0], keys, { day0: DAY0, addDays, plan: 'AIRL' });
  ok(sc.rows.some(r => r[0] === 'HLV' && r[1] === 3 && r[2].d && r[3].d) && sc.rows.some(r => r[0] === 'RFD platform A' && r[3] === 'Company to contractor'), 'scope sheet: activities and dates per WBS, key dates with contract date and party');
  const tables = [tb, sc, ...bookTables(list, p => ({ makespan: 1, finish: '', critical: 0, cost: null }))];
  const out = scenariosToGanttWorkbook(list, { day0: DAY0, title: base.name, tables });
  const sx = sheetXml(out.buf, 'Impact summary'), st = strFromU8(pkgOf(out.buf)['xl/styles.xml']), xfs = st.match(/<cellXfs[\s\S]*<\/cellXfs>/)[0].match(/<xf\b/g).length;
  const dcell = sx.match(/<c r="E\d+" s="(\d+)"><v>(\d+)<\/v><\/c>/);
  ok(out.sheets[0] === 'Impact summary' && out.sheets[1] === 'Scope and key dates' && /<f>E\d+-G\d+<\/f><v>-?\d+<\/v>/.test(sx) && /<mergeCell ref="G6:J6"\/>/.test(sx) && /<cols>/.test(sx), 'workbook: Impact summary first, formulas with cached values, merged headings, column widths');
  ok(dcell && +dcell[1] < xfs && new RegExp('<xf numFmtId="15"').test(st.match(/<cellXfs[\s\S]*<\/cellXfs>/)[0].split('<xf ')[+dcell[1] + 1].replace(/^/, '<xf ')) && +dcell[2] === Math.round(Date.parse('2027-03-01') / 864e5) + 25569, 'date cells are Excel dates in a date style');
  ok(JSON.stringify(spansOf(out.buf, 'Open schedule')) === JSON.stringify(expected(base, l0, DAY0)) && dupCells(sx) === 0, 'the Gantt sheets carry the levelled dates');
  const buf0 = projectToGanttWorkbook(base, l0, { day0: DAY0, title: base.name, dateEnd: addDays(DAY0, 150) }), g = ganttToProject(readGanttWorkbook(buf0));
  const t2 = scenariosToGanttWorkbook([{ name: 'Open schedule', project: g.project, res: E.solveCPM(g.project) }], { day0: g.meta.day0, meta: g.meta, template: buf0, tables: [tb], strictTemplate: true });
  const s2 = sheetXml(t2.buf, 'Impact summary'), st2 = strFromU8(pkgOf(t2.buf)['xl/styles.xml']), d2 = s2.match(/<c r="E\d+" s="(\d+)"><v>\d+<\/v><\/c>/);
  ok(t2.template && d2 && /numFmtId="15"/.test(st2.match(/<cellXfs[\s\S]*<\/cellXfs>/)[0].split('<xf ')[+d2[1] + 1]) && +st2.match(/<cellXfs count="(\d+)"/)[1] === st2.match(/<cellXfs[\s\S]*<\/cellXfs>/)[0].match(/<xf\b/g).length, 'into the imported workbook: the same sheet with a date style added to its styles');
}

console.log('— the owner\'s case impact layout: location / wellhead, weather variants, load-out, SIMOP, notes —');
{
  const base = vessel();
  base.activities.find(a => a.id === 'D1').wbs = 'G1/61 / PLTB'; base.activities.find(a => a.id === 'D2').wbs = 'G1/61 / PLTB';
  base.activities.push({ id: 'RFD', name: 'Ready for drilling', dur: 0, preds: [{ id: 'D2', type: 'FS', lag: 0 }], req: {}, cal: 'all7', crash: null, wbs: 'G1/61 / PLTB' },
    { id: 'LO1', name: 'LO complete PLTB', dur: 0, preds: [{ id: 'H1', type: 'FS', lag: 0 }], req: {}, cal: 'all7', crash: null, wbs: 'G1/61 / PLTB' });
  const slow = clone(base); slow.activities.find(a => a.id === 'D1').dur = 20;
  const wet = clone(base); wet.activities.find(a => a.id === 'D2').dur = 13; // the weather variant of the open schedule: hook-up 5 d longer
  const sw = clone(slow); // the weather variant of the slow scenario: nothing moves
  const cpm = p => E.solveCPM(p);
  const list = [{ id: 'o', name: 'Open schedule', project: base, res: cpm(base), base: base.activities, simop: 'Potential SIMOPS DSV and PLB', note: 'Seamless transition after the pipelay campaign.' },
    { id: 's2', name: 'Slow tie-in', project: slow, res: cpm(slow), base: base.activities, note: 'Two more weeks on the tie-in.' },
    { id: 'w1', name: 'Rainy season', project: wet, res: cpm(wet), base: base.activities, variantOf: 'o', variant: 'weather' },
    { id: 'w2', name: 'Slow tie-in WITH MONSOON', project: sw, res: cpm(sw), base: base.activities }];
  const pairs = weatherPairs(list);
  ok(pairs.length === 2 && pairs[0].base.id === 'o' && pairs[0].weather.id === 'w1' && pairs[1].base.id === 's2' && pairs[1].weather.id === 'w2', 'weather variants: by variantOf, or by a name ending in "with monsoon" / "monsoon" / "WOW" that matches another scenario');
  ok(weatherPairs([list[0], list[1]]).every(p => !p.weather) && weatherPairs([list[0], { id: 'x', name: 'Monsoon', project: base, res: list[0].res }]).length === 2, 'no variant without a parent: a lone "Monsoon" scenario is its own column');
  const keys = keyDates(base, { milestones: [{ id: 'm1', name: 'RFD PLTB', act: 'RFD', contract: '2027-03-01', rfd: '2027-03-10' }, { id: 'm2', name: 'Topside A', act: 'H2', contract: '2027-02-01', location: 'G2/61', wellhead: 'WP59', loadout: '2027-01-20' }] }, DAY0, addDays);
  ok(keys[0].location === 'G1/61' && keys[0].wellhead === 'PLTB' && keys[0].loadout === 'LO1' && keys[1].location === 'G2/61' && keys[1].wellhead === 'WP59' && keys[1].loadout === '2027-01-20', 'location = WBS level 1, wellhead = WBS leaf, load-out = the "LO complete" activity of that WBS; the register row overrides all three');
  const fall = keyDates({ ...base, activities: base.activities.map(a => (a.id === 'RFD' ? { ...a, cstr: { type: 'FNLT', day: 60 } } : a)) }, null, DAY0, addDays);
  ok(fall.length === 1 && fall[0].location === 'G1/61' && fall[0].wellhead === 'PLTB' && fall[0].loadout === 'LO1', 'the same without a register (finish-constrained activity)');
  const tb = impactTable(list, keys, { day0: DAY0, addDays, rate: 1000, standbyRate: 500, title: base.name, plan: 'CPM' });
  const H = tb.rows[6].map(c => (c && c.b) || c || ''), G = tb.rows[5].map(c => (c && c.b) || c || '');
  const txt = H.join('|');
  // Key date | Activity | Location | Wellhead | Contract date | RFD date | S0: Completion, Float, RFD float, LD | S1: Completion, Float, RFD float, CD impact, RFD impact, LD | SIMOP: S0, S1 | Weather S0: Affected, Standby (d), Completion, Float, RFD float | Weather S1: same | Load-out: Original, S1 | LD comparison: S0 without, S0 with, S1 without, S1 with
  ok(H.length === 34 && H.slice(0, 6).join('|') === 'Key date|Activity|Location|Wellhead|Contract date|RFD date' && G[16] === 'SIMOP activity' && H[16] === 'Open schedule' && H[17] === 'Slow tie-in' && G[18] === 'Weather · Rainy season' && H.slice(18, 23).join('|') === 'Affected|Standby (d)|Completion|Float (d)|RFD float (d)' && G[23] === 'Weather · Slow tie-in WITH MONSOON' && G[28] === 'Load-out complete' && H[28] === 'Original' && H[29] === 'Slow tie-in' && G[30] === 'LD exposure comparison' && H.slice(30).join('|') === 'Open schedule without weather|Open schedule with weather|Slow tie-in without weather|Slow tie-in with weather', 'columns in the order of the owner\'s sheet (' + H.length + '): ' + txt);
  const r0 = tb.rows[7], r1 = tb.rows[8], done = (i, id) => addDays(DAY0, list[i].res.F[id]), fl = (i, c) => Math.round((Date.parse(c) - Date.parse(done(i, 'RFD'))) / 864e5);
  ok(r0[0] === 'RFD PLTB' && r0[2] === 'G1/61' && r0[3] === 'PLTB' && r1[2] === 'G2/61' && r1[3] === 'WP59', 'location and wellhead on every key date row');
  ok(r0[16] === 'Potential SIMOPS DSV and PLB' && r0[17] === '' && tb.merges.includes('Q8:Q9') && !tb.merges.includes('R8:R9'), 'SIMOP note of a scenario in its column, merged over the key date rows');
  const shift = Math.round((Date.parse(done(2, 'RFD')) - Date.parse(done(0, 'RFD'))) / 864e5);
  ok(shift === 5 && r0[18] === 'Affected' && r0[19] === 5 && r0[20].d === done(2, 'RFD') && r0[21].f === 'E8-U8' && r0[21].v === fl(2, '2027-03-01') && r0[22].f === 'F8-U8' && r0[22].v === fl(2, '2027-03-10') && tb.merges.includes('T8:T9'), 'weather variant: Affected when the key date moved, standby days = the largest shift (' + shift + ' d, one editable merged cell), completion and floats of the variant');
  ok(r1[18] === 'Not Affected' && r0[23] === 'Not Affected' && r1[23] === 'Not Affected' && r0[24] === 0 && r0[25].d === done(3, 'RFD') && r0[26].f === 'E8-Z8', 'a key date that did not move is Not Affected; a variant that moves nothing has 0 standby days');
  ok(r0[28].d === done(0, 'LO1') && r0[29].d === done(1, 'LO1') && r1[28].d === '2027-01-20' && r1[29].d === '2027-01-20', 'load-out complete: the activity\'s finish per scenario, or the register date');
  const ld = (c, f) => 'MAX(0,-' + f + ')*$B$3';
  ok(r0[30].f === ld(0, 'H8') && r0[31].f === ld(0, 'V8') && r0[32].f === ld(0, 'L8') && r0[33].f === ld(0, 'AA8') && r0[31].v === Math.max(0, -fl(2, '2027-03-01')) * 1000 && r0[33].v === Math.max(0, -fl(3, '2027-03-01')) * 1000, 'LD exposure comparison: without / with weather per scenario, formulas on the float columns, cached values');
  const totLD = tb.rows.find(r => r[0] && r[0].b === 'Total LD exposure'), sbc = tb.rows.find(r => r[0] && r[0].b === 'Standby cost');
  ok(totLD[30].f === 'SUM(AE8:AE9)' && totLD[33].f === 'SUM(AH8:AH9)' && totLD[31].v === r0[31].v + (r1[31].v || 0) && sbc[19].f === 'T8*$B$4' && sbc[19].v === 2500 && sbc[24].v === 0, 'totals: SUM under every LD comparison column, weather standby cost = standby days x the standby rate cell');
  const notes = tb.rows.slice(tb.rows.findIndex(r => r[0] && r[0].b === 'Notes') + 1);
  ok(notes[0][0] === 'Scenario #1: Open schedule' && /^Seamless transition after the pipelay campaign\. Reference\./.test(notes[0][1]) && notes[1][0] === 'Scenario #2: Slow tie-in' && /^Two more weeks on the tie-in\. 1 edit: D1 dur 12 > 20/.test(notes[1][1]) && notes[2][0] === 'Scenario #3: Rainy season' && /Weather variant of Open schedule/.test(notes[2][1]), 'notes: "Scenario #n: name" with the planner\'s description, then the edits; a variant names its parent');
  const out = scenariosToGanttWorkbook(list, { day0: DAY0, title: base.name, tables: [tb] }), sx = sheetXml(out.buf, 'Impact summary');
  ok(dupCells(sx) === 0 && mergeClash(sx) === 0 && /<mergeCell ref="T8:T9"\/>/.test(sx) && /<f>MAX\(0,-V8\)\*\$B\$3<\/f>/.test(sx) && tb.widths.length === 34, 'the sheet writes with no cell twice, no overlapping merge, a width per column');
}

console.log('— the book from any creator: a scenario the chat agent made, the pure book builder —');
{
  const base = vessel();
  base.activities.push({ id: 'RFD', name: 'Ready for drilling', dur: 0, preds: [{ id: 'D2', type: 'FS', lag: 0 }], req: {}, cal: 'all7', crash: null, wbs: 'Milestones', cstr: { type: 'FNLT', day: 60 } });
  const x = promptScenarios(base, 'Compare: set the duration of #D1 to 20 days vs add 2 days to the duration of #D2', (p) => { const r = E.solveCPM(p); return { makespan: r.makespan, res: r }; });
  ok(x.scenarios.length === 2 && x.scenarios[0].prompt === 'set the duration of #D1 to 20 days', 'the chat agent makes two scenarios from one request');
  // the entry shape chatWire.js stores (creator agent, note = the what-if sentence) next to a planner's fork; neither came from F80
  const agent = x.scenarios.map((s, i) => ({ id: 'a' + i, name: s.name, creator: 'agent', prompt: s.prompt, note: s.prompt, project: s.project, base: base.activities, res: E.solveCPM(s.project) }));
  const entries = [{ id: 'o', name: 'Open schedule', project: base, res: E.solveCPM(base), base: base.activities }, ...agent];
  const tables = scenarioBook(entries, { keys: keyDates(base, null, DAY0, addDays), day0: DAY0, addDays, rate: 1000, standbyRate: 500, title: base.name, plan: 'CPM', unit: 'd',
    solve: (p) => { const r = entries.find(e => e.project === p).res; return { makespan: r.makespan, finish: addDays(DAY0, r.makespan - 1), critical: r.critical.size, cost: null }; } });
  ok(tables.map(t => t.name).join() === 'Impact summary,Scope and key dates,Summary,Changes', 'scenarioBook(entries, opts) is the whole book: the four tables in order, with no window');
  const tb = tables[0], row = tb.rows[7], d = i => addDays(DAY0, entries[i].res.F.RFD);
  ok(row[0] === 'Ready for drilling' && row[6].d === d(0) && row[10].d === d(1) && row[16].d === d(2) && row[13].v === -8 && row[19].v === -2, 'the agent scenarios take the same columns as a planner\'s fork (CD impact −8 d and −2 d)');
  const notes = tb.rows.slice(tb.rows.findIndex(r => r[0] && r[0].b === 'Notes') + 1);
  ok(notes[1][0] === 'Scenario #2: set the duration of #D1 to 20 days' && /^set the duration of #D1 to 20 days\. 1 edit: D1 dur 12 > 20/.test(notes[1][1]) && /^add 2 days to the duration of #D2\. 1 edit/.test(notes[2][1]), 'notes: the what-if sentence the agent was given, then the edits');
  ok(tables[2].rows[2][0] === x.scenarios[0].name && tables[2].rows[2][2] === 'agent' && tables[3].rows.length === 3, 'Summary names the creator "agent"; Changes lists one edit per agent scenario');
}

console.log('— client files —');
{
  const rev = clientFixture('xlsx-client-a-rev08b');
  if (SYNTHETIC || !existsSync(rev)) { skip++; console.log('SKIP  client Excel Gantt missing'); }
  else {
    const raw = readFileSync(rev), g = readGanttWorkbook(raw), { project, meta } = ganttToProject(g);
    const sc = clone(project), a = sc.activities.find(x => x.dur > 3); a.dur -= 2;
    const list = [{ name: 'Open schedule', project, res: E.solveCPM(project) }, { name: 'What-if A', project: sc, res: E.solveCPM(sc), base: project.activities }];
    const out = scenariosToGanttWorkbook(list, { day0: meta.day0, meta, template: raw, tables: bookTables(list, p => ({ makespan: E.solveCPM(p).makespan, finish: '', critical: 0, cost: null })), strictTemplate: true });
    ok(out.template && sheetXml(out.buf, g.sheetName) === sheetXml(raw, g.sheetName), 'client workbook: source sheet untouched, ' + out.sheets.length + ' sheets added');
    const before = spansOf(raw, g.sheetName), open = spansOf(out.buf, 'Open schedule'), wi = spansOf(out.buf, 'What-if A');
    ok(JSON.stringify(open) === JSON.stringify(before), 'client workbook: the open-schedule copy reads back equal to the source sheet (' + before.length + ' bars)');
    ok(wi.length === before.length && wi.join() !== before.join() && dupCells(sheetXml(out.buf, 'What-if A')) === 0, 'client workbook: the what-if copy has every bar, moved dates, no cell written twice');
    ok(!!pkgOf(out.buf)['xl/vbaProject.bin'] === !!pkgOf(raw)['xl/vbaProject.bin'], 'client workbook: macros kept as they were');
  }
  for (const f of ['xer-client-d', 'xer-client-a'].map(clientFixture)) {
    if (SYNTHETIC || !existsSync(f)) { skip++; console.log('SKIP  client XER missing'); continue; }
    const r = xerToProject(readFileSync(f, 'latin1')), project = r.project, day0 = r.meta.day0 || project.startDate;
    const sc = clone(project); const a = sc.activities.find(x => x.dur > 10); a.dur += 10;
    const list = [{ name: 'Open schedule', project, res: E.solveCPM(project) }, { name: 'Slip 10 d', project: sc, res: E.solveCPM(sc), base: project.activities }];
    const out = scenariosToGanttWorkbook(list, { day0, title: 'P6 schedule' });
    const bad = out.sheets.map(n => sheetXml(out.buf, n)).reduce((n, sx) => n + dupCells(sx) + mergeClash(sx), 0);
    ok(out.sheets.length === 2 && bad === 0, 'P6 schedule of ' + project.activities.length + ' activities: two scenario sheets, no cell written twice, no overlapping merge (' + Math.round(out.buf.byteLength / 1024) + ' KB)');
  }
}

console.log(`\n${pass} passed, ${fail} failed, ${skip} skipped`);
process.exit(fail ? 1 : 0);
