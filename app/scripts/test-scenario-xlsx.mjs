// Excel scenario book (io/xlsxGantt.js scenariosToGanttWorkbook, workspace/logic/scenarioOps.js bookTables): several scenarios in one workbook,
// one Gantt sheet each in the source format, plus Summary and Changes. Synthetic cases always run; the client workbook / XER checks SKIP without the files.
// Usage: node scripts/test-scenario-xlsx.mjs
import { existsSync, readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
import * as E from '../src/engine/engine.js';
import { readGanttWorkbook, ganttToProject, projectToGanttWorkbook, scenariosToGanttWorkbook, listWorkbookSheets, addDays } from '../src/io/xlsxGantt.js';
import { bookTables, planEngine, keyDates, impactTable, scopeTable } from '../src/workspace/logic/scenarioOps.js';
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
  const row = tb.rows.find(r => r[0] && r[0].b === undefined && r[0] === 'RFD platform A'), done = i => addDays(DAY0, list[i].res.F.RFD), fl = i => Math.round((Date.parse('2027-03-01') - Date.parse(done(i))) / 864e5);
  ok(row && row[2].d === '2027-03-01' && row[3].d === '2027-03-10' && row[4].d === done(0) && row[5].v === fl(0) && /^C\d+-E\d+$/.test(row[5].f) && row[6].v === fl(0) + 9 && /^D\d+-E\d+$/.test(row[6].f), 'impact row: contract date, RFD date, completion on the levelled plan, float and RFD float as formulas with their values (' + fl(0) + ' d, ' + (fl(0) + 9) + ' d)');
  ok(row[8].d === done(1) && row[9].v === fl(1) && row[10].v === fl(1) + 9 && row[11].v === fl(1) - fl(0) && row[11].v < 0 && row[12].v === Math.max(0, -fl(1)) * 1000 && /\$B\$3/.test(row[12].f), 'second scenario: completion, float, RFD float, impact against the first (' + row[11].v + ' d), LD exposure from the rate cell');
  const sb = tb.rows.find(r => r[0] && r[0].b === 'Standby days'), sc2 = tb.rows.find(r => r[0] && r[0].b === 'Standby cost'), tot = tb.rows.find(r => r[0] && r[0].b === 'Total exposure');
  ok(sb && sb[7] === 0 && sb[12] === fl(0) - fl(1) && sc2[12].v === (fl(0) - fl(1)) * 500 && /\*\$B\$4$/.test(sc2[12].f) && tot[12].v === sc2[12].v + Math.max(0, -fl(1)) * 1000, 'standby: the days a scenario ends after the first (' + sb[12] + ' d, editable), cost from the standby rate cell, total exposure = LD + standby');
  ok(tb.rows.some(r => r[0] && r[0].b === 'Notes') && tb.rows.some(r => r[0] === 'Slow tie-in' && /D1/.test(r[1])) && tb.merges.length === 2, 'notes describe each scenario by its edits; one merged heading per scenario');
  const sc = scopeTable(list[0], keys, { day0: DAY0, addDays, plan: 'AIRL' });
  ok(sc.rows.some(r => r[0] === 'HLV' && r[1] === 3 && r[2].d && r[3].d) && sc.rows.some(r => r[0] === 'RFD platform A' && r[3] === 'Company to contractor'), 'scope sheet: activities and dates per WBS, key dates with contract date and party');
  const tables = [tb, sc, ...bookTables(list, p => ({ makespan: 1, finish: '', critical: 0, cost: null }))];
  const out = scenariosToGanttWorkbook(list, { day0: DAY0, title: base.name, tables });
  const sx = sheetXml(out.buf, 'Impact summary'), st = strFromU8(pkgOf(out.buf)['xl/styles.xml']), xfs = st.match(/<cellXfs[\s\S]*<\/cellXfs>/)[0].match(/<xf\b/g).length;
  const dcell = sx.match(/<c r="C\d+" s="(\d+)"><v>(\d+)<\/v><\/c>/);
  ok(out.sheets[0] === 'Impact summary' && out.sheets[1] === 'Scope and key dates' && /<f>C\d+-E\d+<\/f><v>-?\d+<\/v>/.test(sx) && /<mergeCell ref="E6:H6"\/>/.test(sx) && /<cols>/.test(sx), 'workbook: Impact summary first, formulas with cached values, merged headings, column widths');
  ok(dcell && +dcell[1] < xfs && new RegExp('<xf numFmtId="15"').test(st.match(/<cellXfs[\s\S]*<\/cellXfs>/)[0].split('<xf ')[+dcell[1] + 1].replace(/^/, '<xf ')) && +dcell[2] === Math.round(Date.parse('2027-03-01') / 864e5) + 25569, 'date cells are Excel dates in a date style');
  ok(JSON.stringify(spansOf(out.buf, 'Open schedule')) === JSON.stringify(expected(base, l0, DAY0)) && dupCells(sx) === 0, 'the Gantt sheets carry the levelled dates');
  const buf0 = projectToGanttWorkbook(base, l0, { day0: DAY0, title: base.name, dateEnd: addDays(DAY0, 150) }), g = ganttToProject(readGanttWorkbook(buf0));
  const t2 = scenariosToGanttWorkbook([{ name: 'Open schedule', project: g.project, res: E.solveCPM(g.project) }], { day0: g.meta.day0, meta: g.meta, template: buf0, tables: [tb], strictTemplate: true });
  const s2 = sheetXml(t2.buf, 'Impact summary'), st2 = strFromU8(pkgOf(t2.buf)['xl/styles.xml']), d2 = s2.match(/<c r="C\d+" s="(\d+)"><v>\d+<\/v><\/c>/);
  ok(t2.template && d2 && /numFmtId="15"/.test(st2.match(/<cellXfs[\s\S]*<\/cellXfs>/)[0].split('<xf ')[+d2[1] + 1]) && +st2.match(/<cellXfs count="(\d+)"/)[1] === st2.match(/<cellXfs[\s\S]*<\/cellXfs>/)[0].match(/<xf\b/g).length, 'into the imported workbook: the same sheet with a date style added to its styles');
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
