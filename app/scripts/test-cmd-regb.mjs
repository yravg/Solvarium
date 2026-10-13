// Script commands N..Z that were unsupported (parity/w4-regB): the General Report ("spend report") family and the commands bound over logic the app already has.
// Spend report ground truth: Spider GUI exports of probe MAT01 (scripts/fixtures/regb-mat01: raw tables in, spendrep_wbs_day(.cum).txt out).
// Hand-computed expectations elsewhere on small synthetic projects. No client data. Usage: node scripts/test-cmd-regb.mjs
import '../src/i18n/ws/register.js';
import * as E from '../src/engine/engine.js';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createSession, memFs } from '../src/workspace/logic/cmdSession.js';
import { entryOf } from '../src/workspace/logic/cmdRegistry.js';
import { docTable } from '../src/workspace/logic/docSheets.js';
import * as ST from '../src/workspace/logic/structures.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 5).join(' | ')); } };

const FIX = fileURLToPath(new URL('./fixtures/regb-mat01/', import.meta.url));
const raw = () => Object.fromEntries(readdirSync(FIX + 'raw').map(f => ['in/' + f, readFileSync(FIX + 'raw/' + f)]));
const tsv = (f) => { const L = readFileSync(FIX + f, 'utf8').split(/\r?\n/).filter(Boolean).map(l => l.split('\t')); return { cols: L[0], rows: L.slice(1) }; };
const sameNum = (a, b) => (a === '' || a == null || b === '' || b == null) ? (a === '' || a == null) && (b === '' || b == null) : Math.abs(+a - +b) <= 1e-9 * Math.max(1, Math.abs(+b));
const sameTable = (got, want) => got.cols.length === want.cols.length && got.cols.every((c, i) => c === want.cols[i]) && got.rows.length === want.rows.length
  && got.rows.every((r, i) => r.every((v, j) => (j < 2 ? String(v) === want.rows[i][j] : sameNum(v, want.rows[i][j] === undefined ? '' : want.rows[i][j]))));
const SETUP = 'SETFILEEXPIMP (TEXT : in, DATEORDER : MDY);\nCREATEPROJFILE ();\nPROJCALCSCHED ();\n';
const REP = (cum) => 'PROJSETSPENDREPRESET ();\nPROJSETSPENDREPMATALL ();\nPROJSETSPENDREPCOSTALL ();\nPROJSETSPENDREPCOMMONALL ();\nPROJSETSPENDREPRESALL (WorkLoadSum);\n'
  + `PROJSETSPENDREP (PERIOD : DAY, CUMULATIVE : ${cum});\nPROJMAKESPENDREPWBS (struct_main);\n`;
const sess = () => createSession({ E, fs: memFs(raw()), now: () => Date.UTC(2026, 0, 19, 9, 0) });
const curDoc = (s) => { const c = s.state.c07; return c && c.docs[c.cur]; };

await t('spend report (General Report by WBS): MAT01 day / cumulative against the Spider export', () => {
  for (const [cum, file] of [['N', 'spendrep_wbs_day.txt'], ['Y', 'spendrep_wbs_day_cum.txt']]) {
    const s = sess(), r = s.run(SETUP + REP(cum));
    ok(r.exit === 0, 'script exits 0 (' + file + ')' + (r.exit ? ' ' + JSON.stringify(r.log.filter(l => l.status !== 'ok').map(l => l.command + ': ' + l.message)) : ''));
    const d = curDoc(s);
    ok(!!d, 'the report is the current document');
    if (d) { const got = docTable(d); ok(sameTable(got, tsv(file)), 'cells equal ' + file + (sameTable(got, tsv(file)) ? '' : '\n' + JSON.stringify(got.cols) + '\n' + JSON.stringify(got.rows))); }
  }
});

await t('spend report commands are bound, not unsupported', () => {
  for (const n of ['PROJSETSPENDREP', 'PROJSETSPENDREPRESET', 'PROJSETSPENDREPMATALL', 'PROJSETSPENDREPCOSTALL', 'PROJSETSPENDREPCOMMONALL', 'PROJSETSPENDREPRESALL', 'PROJMAKESPENDREPWBS'])
    ok(entryOf(n).status !== 'unsupported', n + ' status ' + entryOf(n).status);
});

// ---------------------------------------------------------------- synthetic chain project (hand computed)
// 7-day calendar from Monday 2024-07-15 (day 0). A 5 d (1 x R at 800 / day), B 4 after A, C 3 after B, D 5 alone. CPM finish 12 wd; cost A 4000.
const START = '2024-07-15';
const chain = () => {
  const H = 90, cal = E.makeCalendar('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], 0, H);
  const mk = (id, dur, preds, more = {}) => ({ id, name: 'Act ' + id, dur, preds, req: {}, crash: null, cal: 'all7', ...more });
  return { key: 'custom', name: 't', unit: 'd', horizon: H, defaultCal: 'all7', calendars: { all7: cal }, resources: [{ id: 'R', name: 'Crew', cap: 5, rate: 800 }],
    activities: [mk('A', 5, [], { req: { R: 1 } }), mk('B', 4, [{ id: 'A', type: 'FS', lag: 0 }]), mk('C', 3, [{ id: 'B', type: 'FS', lag: 0 }]), mk('D', 5, [])],
    dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '£' };
};
const upd = (p, id, patch) => ({ ...p, activities: p.activities.map(a => (a.id === id ? { ...a, ...patch } : a)) });
const ssn = (p, o = {}) => { const fs = o.fs || memFs(); return { fs, s: createSession({ E, fs, now: () => Date.UTC(2024, 6, 15, 9, 0), user: 'ana', project: p, code: o.code || 'P', ver: o.ver || '1', startDate: START }) }; };
const lastLog = (r) => r.log[r.log.length - 1];
const repOf = (r, name) => r.reports.find(x => x.command === name);
const saved = (fs, code, ver, p) => ssn(p, { fs, code, ver }).s.run(`PROJSAVEAS (${code}, ${ver}, storage);`);

// a session aborts on its first error and keeps counting warnings, so every case that expects one runs in a session of its own
const go = (fs, script, o = {}) => { const s = o.bare ? createSession({ E, fs, now: () => 0 }) : ssn(o.project || chain(), { fs, code: o.code, ver: o.ver }).s; return { s, r: s.run(script) }; };
const why = (r) => JSON.stringify(r.log.filter(l => l.status !== 'ok').map(l => l.command + ': ' + (l.message || l.warnings.join(' '))));
const fails2 = (fs, script, re, msg, o) => { const { r } = go(fs, script, o); ok(r.exit === 2 && re.test(lastLog(r).message), msg + (r.exit === 2 ? '' : ' [exit ' + r.exit + ']')); };

await t('session: SAVEALL, PROJVERINC, OPENPROJ (-1 = last version), PROJOPENPROJ, OPENDOC / SETCURRDOC', () => {
  for (const n of ['SAVEALL', 'PROJVERINC', 'OPENPROJ', 'PROJOPENPROJ', 'OPENDOC', 'SETCURRDOC']) ok(entryOf(n).status !== 'unsupported', n + ' is bound');
  const fs = memFs(), a = go(fs, 'PROJSAVEAS (BASE, 1, storage);\nSAVEALL ();');
  eq(fs.list().filter(f => f.endsWith('.sprj.json')), ['storage/BASE.1.sprj.json', 'storage/P.1.sprj.json'], 'SAVEALL writes every open project, not only the current one');
  const b = go(memFs(), 'PROJSAVEAS (BASE, 1, storage);\nPROJVERINC ();\nPROJSAVE ();');
  ok(b.r.exit === 0 && b.s.state.ver === '2', 'PROJVERINC raises the version by 1' + (b.r.exit ? why(b.r) : ''));
  ok(b.s.state.open.BASE.ver === '2', 'the open entry carries the new version');
  fails2(memFs(), 'PROJVERINC ();', /whole number/, 'a version that is not a number cannot be raised', { ver: 'x1' });
  // OPENPROJ
  saved(fs, 'OPEN', 1, chain()); saved(fs, 'OPEN', 3, upd(chain(), 'A', { dur: 9 })); saved(fs, 'OPEN', 10, upd(chain(), 'A', { dur: 2 }));
  const t1 = go(fs, 'OPENPROJ (OPEN, 3, storage);\nPROJCALCSCHED ();', { bare: true });
  ok(t1.r.exit === 0 && t1.s.state.ver === '3' && t1.s.state.project.activities[0].dur === 9, 'OPENPROJ (OPEN, 3) opens version 3' + (t1.r.exit ? why(t1.r) : ''));
  const t2 = go(fs, 'OPENPROJ (OPEN, -1, storage);', { bare: true });
  eq(t2.s.state.project && [t2.s.state.ver, t2.s.state.project.activities[0].dur], ['10', 2], 'ver -1 opens the last version (10 is later than 3: numeric order)');
  fails2(fs, 'OPENPROJ (NOPE, -1, storage);', /NOPE/, 'no file of that project is an error naming it', { bare: true });
  // PROJOPENPROJ: a member of the portfolio becomes the current project
  const t4 = go(fs, 'CREATEPORTFOLIONEW (PF, 1);\nPROJADDPROJ (OPEN, 3, storage);\nPROJOPENPROJ (OPEN);', { bare: true });
  ok(t4.r.exit === 0 && t4.s.state.code === 'OPEN' && t4.s.state.ver === '3' && t4.s.state.project.activities[0].dur === 9, 'PROJOPENPROJ opens the portfolio member' + (t4.r.exit ? why(t4.r) : ''));
  fails2(fs, 'CREATEPORTFOLIONEW (PF, 1);\nPROJADDPROJ (OPEN, 3, storage);\nPROJOPENPROJ (ZZZ);', /ZZZ/, 'a project that is not in the portfolio is an error', { bare: true });
  // documents live in the session: OPENDOC / SETCURRDOC make one current
  const t5 = go(fs, 'CREATEDOCNEW (D1, 1);\nCREATEDOCNEW (D2, 1);\nSETCURRDOC (D1, 1, storage);', { bare: true });
  ok(t5.r.exit === 0 && t5.s.state.c07.cur === 'D1', 'SETCURRDOC makes a session document current');
  const t6 = go(fs, 'CREATEDOCNEW (D1, 1);\nCREATEDOCNEW (D2, 1);\nOPENDOC (D1, -1, storage);', { bare: true });
  ok(t6.r.exit === 0 && t6.s.state.c07.cur === 'D1', 'OPENDOC (ver -1) opens the document');
  fails2(fs, 'CREATEDOCNEW (D1, 1);\nOPENDOC (D9, 1, storage);', /D9/, 'a document that is not there is an error', { bare: true });
  fails2(fs, 'CREATEDOCNEW (D1, 1);\nSETCURRDOC (D1, 7, storage);', /version/, 'a version the document does not have is an error', { bare: true });
});

await t('risk versions: PROJSETOPTPROJ / PROJSETPESSPROJ / PROJCALCRISK / PROJDELRISK, hand computed', () => {
  const fs = memFs(); saved(fs, 'OPT', 1, upd(chain(), 'A', { dur: 3 })); saved(fs, 'PES', 1, upd(upd(chain(), 'A', { dur: 8 }), 'D', { dur: 14 }));
  fails2(fs, 'PROJCALCRISK ();', /optimistic|pessimistic/i, 'no optimistic / pessimistic version: PROJCALCRISK says so');
  const { r } = go(fs, 'PROJSETOPTPROJ (OPT, 1, storage);\nPROJSETPESSPROJ (PES, 1, storage);\nPROJSETPROBPROJ (P, 1, storage);\nPROJCALCRISK ();');
  ok(r.exit === 1, 'script runs (exit 1: PROJSETPROBPROJ is a stub and warns) ' + (r.exit === 2 ? why(r) : ''));
  const k = repOf(r, 'PROJCALCRISK') && repOf(r, 'PROJCALCRISK').risk;
  // opt: A 3 -> A + B + C = 3 + 4 + 3 = 10 wd; ML 5 + 4 + 3 = 12; pes: A 8 -> 8 + 4 + 3 = 15 (D 14 is shorter). Cost = A duration x 800.
  eq(k && [k.opt.wd, k.exp.wd, k.pes.wd], [10, 12, 15], 'finish in working days of the three versions');
  eq(k && [k.opt.cost, k.exp.cost, k.pes.cost], [2400, 4000, 6400], 'cost of the three versions: 3, 5 and 8 days of the crew at 800');
  const q = go(fs, 'PROJSETOPTPROJ (OPT, 1, storage);');
  const f60 = q.s.state.project.ext.F60;
  eq([f60.opt.durs, f60.pes.durs], [{ A: 3 }, {}], 'only the activities whose duration differs are stored as overrides (F60)');
  const d = go(fs, 'PROJSETOPTPROJ (OPT, 1, storage);\nPROJCALCRISK ();\nPROJDELRISK ();');
  ok(d.r.exit === 0 && d.s.state.riskResult === null && d.s.state.project.ext.F60.opt.durs.A === 3, 'PROJDELRISK clears the kept result, the version stays' + (d.r.exit ? why(d.r) : ''));
  saved(fs, 'SAME', 1, chain());
  const re = go(fs, 'PROJSETOPTPROJ (OPT, 1, storage);\nPROJSETOPTPROJ (SAME, 1, storage);');
  eq(re.s.state.project.ext.F60.opt.durs, {}, 'a second PROJSETOPTPROJ replaces the overrides of the first, it does not add to them');
  fails2(fs, 'PROJSETOPTPROJ (NOPE, 1, storage);', /NOPE/, 'a version file that is not there is an error');
  const w = go(fs, 'PROJSETOPTPROJ (PES, 1, storage);\nPROJCALCRISK ();');
  ok(w.r.exit === 1 && /A: optimistic 8 above most likely 5/.test(lastLog(w.r).warnings.join(' ')), 'an optimistic duration above the most likely one is a warning: ' + lastLog(w.r).warnings.join(' | '));
});

await t('compare: PROJCOMPAREPROJ / BASEPROJ / PREVPROJ / PROJDELCOMPARE', () => {
  const fs = memFs(); saved(fs, 'OLD', 1, upd(chain(), 'A', { dur: 8 }));
  const a = go(fs, 'PROJCOMPAREPROJ (OLD, 1, storage);');
  const c = repOf(a.r, 'PROJCOMPAREPROJ') && repOf(a.r, 'PROJCOMPAREPROJ').compare;
  ok(a.r.exit === 0 && !!c, 'the comparison runs and reports ' + (a.r.exit ? why(a.r) : ''));
  ok(c && c.rows.some(x => x.id === 'A' && /dur/i.test(x.field) && String(x.a).includes('8') && String(x.b).includes('5')), 'A: duration 8 (the compared project) against 5 (the current one) ' + (c ? JSON.stringify(c.rows.slice(0, 4)) : ''));
  const d = go(fs, 'PROJCOMPAREPROJ (OLD, 1, storage);\nPROJDELCOMPARE ();'); ok(d.r.exit === 0 && !d.s.state.compare, 'PROJDELCOMPARE undoes the comparison');
  fails2(fs, 'PROJCOMPAREBASEPROJ ();', /baseline/i, 'no baseline: PROJCOMPAREBASEPROJ says PROJSETBASEPROJ first');
  const e = go(fs, 'PROJSETBASEPROJ (OLD, 1, storage);\nPROJCOMPAREBASEPROJ ();'); ok(e.r.exit === 0 && repOf(e.r, 'PROJCOMPAREBASEPROJ').compare.total > 0, 'with a baseline the comparison runs against it ' + (e.r.exit ? why(e.r) : ''));
  fails2(fs, 'PROJCOMPAREPREVPROJ ();', /preceding|previous/i, 'no previous version: PROJCOMPAREPREVPROJ says PROJSETPRECPROJ first');
  const f = go(fs, 'PROJSETPRECPROJ (OLD, 1, storage);\nPROJCOMPAREPREVPROJ ();'); ok(f.r.exit === 0 && repOf(f.r, 'PROJCOMPAREPREVPROJ').compare.total > 0, 'with a previous version the comparison runs against it ' + (f.r.exit ? why(f.r) : ''));
  fails2(fs, 'PROJCOMPAREPROJ (NOPE, 1, storage);', /NOPE/, 'a project file that is not there is an error');
});

await t('Performance Input table: JSON / document export and import, REMOVEOPER', () => {
  const fs = memFs(), PRE = 'PROJCALCSCHED ();\nPROJMONITORINCLUDE (START : 15/07/2024, FINISH : 31/07/2024);\n';
  let g = go(fs, PRE + 'PROJMONITORJSONEXPORT (out);');
  ok(g.r.exit === 0 && fs.list().includes('out/P_monit.json'), 'PROJMONITORJSONEXPORT writes <project>_monit.json ' + (g.r.exit ? why(g.r) : ''));
  const j = JSON.parse(fs.text('out/P_monit.json'));
  eq([j.kind, j.rows.map(x => x.code)], ['schedmate-monitor', ['A', 'B', 'C', 'D']], 'the file holds the four activities of the table');
  g = go(fs, PRE + 'PROJMONITORREMOVEOPER (D, B);\nPROJMONITORJSONEXPORT (out);');
  eq(JSON.parse(fs.text('out/P_monit.json')).rows.map(x => x.code), ['A', 'C'], 'PROJMONITORREMOVEOPER takes activities out of the table');
  g = go(fs, PRE + 'PROJMONITORREMOVEOPER (ZZ);'); ok(lastLog(g.r).status === 'warn' && /ZZ/.test(lastLog(g.r).warnings.join(' ')), 'a code that is not in the table is a warning');
  // edit the file (3 of 5 days of A done), then import it: the rows come back with the edit
  const edited = JSON.parse(fs.text('out/P_monit.json')); edited.rows = edited.rows.map(x => (x.code === 'A' ? { ...x, volDone: 3 } : x)); fs.writeFile('out/P_monit.json', JSON.stringify(edited));
  g = go(fs, PRE + 'PROJMONITORJSONIMPORT (out);');
  ok(g.r.exit === 0 && g.s.state.monitor.rows.length === 2 && g.s.state.monitor.rows[0].volDone === 3, 'PROJMONITORJSONIMPORT reads the table back into the session ' + (g.r.exit ? why(g.r) : ''));
  fails2(fs, PRE + 'PROJMONITORJSONIMPORT (nowhere);', /not found/, 'a missing file is an error');
  fs.writeFile('out/P_monit.json', '{"x":1}'); fails2(fs, PRE + 'PROJMONITORJSONIMPORT (out);', /Performance Input/, 'a JSON file that is not a Performance Input table is an error');
  // document form: the table becomes a document, the import reads the document back
  g = go(fs, PRE + 'PROJMONITORREMOVEOPER (B, D);\nPROJMONITORDOCEXPORT (out);');
  ok(g.r.exit === 0 && g.s.state.c07.cur === 'MONIT_P', 'PROJMONITORDOCEXPORT makes the table the current document MONIT_P ' + (g.r.exit ? why(g.r) : ''));
  g = go(fs, PRE + 'PROJMONITORDOCEXPORT (out);\nPROJMONITORREMOVEOPER (B, D);\nPROJMONITORDOCIMPORT (MONIT_P);');
  ok(g.r.exit === 0 && g.s.state.monitor.rows.map(x => x.code).join() === 'A,B,C,D', 'PROJMONITORDOCIMPORT reads the exported rows ' + (g.r.exit ? why(g.r) : ''));
  fails2(fs, PRE + 'PROJMONITORDOCIMPORT (NOPE);', /NOPE/, 'a document that is not there is an error');
  g = go(fs, 'PROJSETMONITORFILEIMPORT (DURATION : Y, COST : N);'); ok(g.r.exit === 1 && /not used/.test(lastLog(g.r).warnings.join(' ')), 'PROJSETMONITORFILEIMPORT keeps the options and says the apply rules do not use them');
  fails2(fs, 'PROJSETMONITORFILEIMPORT (DURATION : maybe);', /Y or N/, 'an option that is not Y or N is an error');
});

await t('PROJTABFILEEXPORT writes a project table as CSV, like PROJTABTEXTEXPORT', () => {
  ok(entryOf('PROJTABFILEEXPORT').status === 'implemented', 'PROJTABFILEEXPORT is implemented');
  const fs = memFs(), g = go(fs, 'PROJTABFILEEXPORT (links);');
  ok(g.r.exit === 0 && g.r.files.length === 1, 'one file is written ' + (g.r.exit ? why(g.r) : ''));
  const f = g.r.files[0], text = f && fs.text(f.name || f.path || f);
  const lines = String(text).split(String.fromCharCode(10)).map(l => l.trim()).filter(Boolean);
  ok(lines.length === 3, 'header plus the two links of the chain (' + lines.length + ' lines)');
  fails2(memFs(), 'PROJTABFILEEXPORT (nope);', /unknown table/, 'an unknown table is an error');
});

// ---------------------------------------------------------------- structures (ASSUMED semantics: the PRD text of these commands is cut off)
const strP = () => {
  let p = chain(); p = upd(upd(upd(p, 'A', { wbs: 'Ph1' }), 'B', { wbs: 'Ph1' }), 'C', { wbs: 'Ph1 / Sub' });
  p = ST.newPhase(p, { at: 'Ph1', name: 'Ph2' }).project; // empty top-level phase, outline code 2
  p = ST.addStructure(p, { name: 'Org', type: 'OBS' }).project;
  p = ST.addNode(p, 'struct_obs1', { name: 'Team 1' }).project; p = ST.addNode(p, 'struct_obs1', { name: 'Team 2' }).project; // OBS1, OBS2
  return ST.assignMember(ST.assignMember(p, 'struct_obs1', 'A', 'OBS1').project, 'struct_obs1', 'B', 'OBS1').project;
};
const strRun = (script) => {
  const g = go(memFs(), script, { project: strP() }), P = g.s.state.project, act = (id) => P.activities.find(a => a.id === id);
  return { ...g, P, wbs: (id) => act(id).wbs, own: (id) => (act(id).struct || {}).struct_obs1, nodes: () => ST.structureList(P).find(s => s.code === 'struct_obs1').nodes };
};

await t('structures: PROJMOVEOBJECTS / PROJEXCLUDEOBJECTS on the main WBS and a manual structure', () => {
  for (const n of ['PROJMOVEOBJECTS', 'PROJEXCLUDEOBJECTS']) ok(entryOf(n).status !== 'unsupported', n + ' is bound');
  let g = strRun('PROJMOVEOBJECTS (A, D, 2, struct_main, WBS);');
  ok(g.r.exit === 0 && g.wbs('A') === 'Ph2' && g.wbs('D') === 'Ph2' && g.wbs('B') === 'Ph1', 'objects move to the destination phase (outline code 2) ' + (g.r.exit ? why(g.r) : ''));
  g = strRun('PROJEXCLUDEOBJECTS (B, struct_main, WBS);'); ok(g.r.exit === 0 && g.wbs('B') === undefined && g.wbs('A') === 'Ph1', 'an excluded object leaves the main WBS');
  g = strRun('PROJMOVEOBJECTS (A, OBS2, struct_obs1, OBS);'); ok(g.r.exit === 0 && g.own('A') === 'OBS2' && g.own('B') === 'OBS1', 'objects move to a node of a manual structure');
  g = strRun('PROJEXCLUDEOBJECTS (A, struct_obs1, OBS);'); ok(g.r.exit === 0 && g.own('A') === undefined && g.own('B') === 'OBS1', 'an excluded object leaves the manual structure');
  for (const [sc, re, m] of [['PROJMOVEOBJECTS (A, 9, struct_main, WBS);', /no group 9/, 'a destination group that is not there'], ['PROJMOVEOBJECTS (ZZ, 2, struct_main, WBS);', /no object ZZ/, 'an object that is not there'],
    ['PROJMOVEOBJECTS (A, 2, struct_main, OBS);', /is a WBS, not OBS/, 'a type that does not fit the structure'], ['PROJMOVEOBJECTS (A, 2, nope, WBS);', /no structure nope/, 'a structure that is not there'],
    ['PROJMOVEOBJECTS (A, B, struct_rbs, RBS);', /derived/, 'a structure that is derived from resources']]) {
    const e = strRun(sc); ok(e.r.exit === 2 && re.test(lastLog(e.r).message), m + ' is an error' + (e.r.exit === 2 ? '' : ' [exit ' + e.r.exit + ']'));
  }
});

await t('structures: PROJDELETEGROUPS / PROJEXCLUDEGROUPS', () => {
  for (const n of ['PROJDELETEGROUPS', 'PROJEXCLUDEGROUPS']) ok(entryOf(n).status !== 'unsupported', n + ' is bound');
  let g = strRun('PROJDELETEGROUPS (2, struct_main, WBS);'); ok(g.r.exit === 0 && !ST.mainTree(g.P).nodes.some(x => x.code === '2'), 'an empty phase is deleted ' + (g.r.exit ? why(g.r) : ''));
  g = strRun('PROJDELETEGROUPS (1, struct_main, WBS);'); ok(g.r.exit === 2 && /still holds/.test(lastLog(g.r).message), 'a phase with objects is not deleted');
  g = strRun('PROJEXCLUDEGROUPS (1, struct_main, WBS);');
  ok(g.r.exit === 0 && ST.mainTree(g.P).nodes.map(x => x.code).join() === '2' && g.wbs('A') === undefined && g.wbs('C') === undefined, 'an excluded phase leaves with its sub-phases, its objects stay in the project outside any phase ' + (g.r.exit ? why(g.r) : ''));
  g = strRun('PROJEXCLUDEGROUPS (OBS1, struct_obs1, OBS);');
  eq([g.r.exit, g.nodes().map(x => x.code), g.own('A')], [0, ['OBS2'], undefined], 'an excluded node leaves a manual structure and frees its members');
  g = strRun('PROJDELETEGROUPS (OBS2, struct_obs1, OBS);'); eq([g.r.exit, g.nodes().map(x => x.code)], [0, ['OBS1']], 'an empty node is deleted from a manual structure');
  g = strRun('PROJDELETEGROUPS (OBS1, struct_obs1, OBS);'); ok(g.r.exit === 2 && /still holds/.test(lastLog(g.r).message), 'a node with members is not deleted');
  g = strRun('PROJDELETEGROUPS (7, struct_main, WBS);'); ok(g.r.exit === 2 && /no group 7/.test(lastLog(g.r).message), 'a group that is not there is an error');
});

await t('structures: PROJMOVEGROUPSLEVELSAME / PROJMOVEGROUPSLEVELLOWER', () => {
  for (const n of ['PROJMOVEGROUPSLEVELSAME', 'PROJMOVEGROUPSLEVELLOWER']) ok(entryOf(n).status !== 'unsupported', n + ' is bound');
  let g = strRun('PROJMOVEGROUPSLEVELLOWER (2, 1, struct_main, WBS);');
  ok(g.r.exit === 0 && ST.mainTree(g.P).nodes.find(x => x.code === '2').parent === '1', 'LOWER makes the group a child of the destination ' + (g.r.exit ? why(g.r) : ''));
  g = strRun('PROJMOVEGROUPSLEVELSAME (1.1, 2, struct_main, WBS);');
  const n11 = ST.mainTree(g.P).nodes.find(x => x.code === '1.1');
  ok(g.r.exit === 0 && n11 && n11.parent === null && g.wbs('C') === 'Sub', 'SAME puts the group at the level of the destination (here the top), its objects follow ' + (g.r.exit ? why(g.r) : ''));
  g = strRun('PROJMOVEGROUPSLEVELLOWER (1, 1.1, struct_main, WBS);'); ok(g.r.exit === 2 && /inside itself/.test(lastLog(g.r).message), 'a group cannot move inside itself');
  g = strRun('PROJMOVEGROUPSLEVELLOWER (OBS2, OBS1, struct_obs1, OBS);'); eq([g.r.exit, g.nodes().map(x => x.parent)], [0, [null, 'OBS1']], 'LOWER on a manual structure sets the parent node');
  g = strRun('PROJMOVEGROUPSLEVELLOWER (OBS2, OBS1, struct_obs1, OBS);\nPROJMOVEGROUPSLEVELSAME (OBS2, OBS1, struct_obs1, OBS);'); eq([g.r.exit, g.nodes().map(x => x.parent)], [0, [null, null]], 'SAME on a manual structure gives the group the parent of the destination');
  g = strRun('PROJMOVEGROUPSLEVELLOWER (OBS2, OBS1, struct_obs1, OBS);\nPROJMOVEGROUPSLEVELLOWER (OBS1, OBS2, struct_obs1, OBS);'); ok(g.r.exit === 2 && /inside itself/.test(lastLog(g.r).message), 'a node cannot move below its own child');
});

await t('structures: PROJSTRUCTCREATECODES / PROJSTRUCTUPDATECODES (structure by fields)', () => {
  for (const n of ['PROJSTRUCTCREATECODES', 'PROJSTRUCTUPDATECODES']) ok(entryOf(n).status !== 'unsupported', n + ' is bound');
  const by = (g, code) => ST.structureList(g.P).find(x => x.code === code);
  let g = strRun('PROJSTRUCTCREATECODES (, BYST, By status, OBS, status);');
  const s = g.r.exit === 0 && by(g, 'BYST');
  ok(s && s.kind === 'fields' && s.type === 'OBS' && s.name === 'By status' && s.byFields.fields.join() === 'status', 'a structure by fields with the given code, name, type and fields ' + (g.r.exit ? why(g.r) : ''));
  ok(s && ST.treeOf(g.P, s).nodes.map(x => x.name).join() === 'NotStart', 'its tree groups the activities by the field');
  g = strRun('PROJSTRUCTCREATECODES (, BYST, By status, OBS, status);\nPROJSTRUCTUPDATECODES (BYST, OBS, mainRes, status);');
  eq([g.r.exit, (by(g, 'BYST') || { byFields: {} }).byFields.fields], [0, ['mainRes', 'status']], 'update replaces the field list');
  g = strRun('PROJSTRUCTCREATECODES (, BYST, By status, OBS, status);\nPROJSTRUCTUPDATECODES (BYST, OBS);'); ok(g.r.exit === 0 && by(g, 'BYST').byFields.fields.join() === 'status', 'an empty field list keeps the fields (the structure is rebuilt from them)');
  for (const [sc, re, m] of [['PROJSTRUCTCREATECODES (, BYST, X, OBS, nofield);', /field "nofield"/, 'a field that is not there'], ['PROJSTRUCTCREATECODES (, BYST, X, OBS);', /at least one field/, 'no field at all'],
    ['PROJSTRUCTCREATECODES (, struct_rbs, X, OBS, status);', /already/, 'a code that is taken'], ['PROJSTRUCTCREATECODES (, B1, X, QBS, status);', /structure type/, 'a type that is not WBS, OBS, RBS, MBS or PBS'],
    ['PROJSTRUCTCREATECODES (nope, B1, X, OBS, status);', /no structure nope/, 'a source structure that is not there'], ['PROJSTRUCTUPDATECODES (struct_obs1, OBS, status);', /not a structure by fields/, 'a structure that is not by fields']]) {
    const e = strRun(sc); ok(e.r.exit === 2 && re.test(lastLog(e.r).message), m + ' is an error' + (e.r.exit === 2 ? '' : ' [exit ' + e.r.exit + '] ' + why(e.r)));
  }
});

// ---------------------------------------------------------------- spend report: the other row sets (ASSUMED layouts; the numbers come from the engine verified on MAT01)
await t('spend report: PROJMAKESPENDREPOPER / PHASE / OBS / RES and PROJSETSPENDREPPAR', () => {
  for (const n of ['PROJMAKESPENDREPOPER', 'PROJMAKESPENDREPPHASE', 'PROJMAKESPENDREPOBS', 'PROJMAKESPENDREPRES', 'PROJSETSPENDREPPAR']) ok(entryOf(n).status !== 'unsupported', n + ' is bound');
  const rep = (make) => { const g = go(memFs(), 'PROJSETSPENDREPRESET ();\nPROJSETSPENDREPCOMMON (DurSum, WorkLoadSum);\nPROJSETSPENDREP (PERIOD : DAY);\n' + make, { project: strP() }), d = curDoc(g.s); return { g, tab: d && docTable(d), codes: d ? docTable(d).rows.map(r => r[0]) : [] }; };
  const days = (tab, row, col) => tab.rows[row].slice(2).filter((v, i) => tab.cols[i + 2].endsWith(col) && v !== '').length;
  let r = rep('PROJMAKESPENDREPOPER (A, D);');
  ok(r.g.r.exit === 0, 'OPER runs ' + (r.g.r.exit ? why(r.g.r) : '')); eq(r.codes, ['A', 'R', 'D'], 'OPER: a row per activity, with the assignment rows of that activity');
  if (r.tab) eq([days(r.tab, 0, '_DurSum'), days(r.tab, 2, '_DurSum')], [5, 5], 'A and D each occupy their 5 working days');
  r = rep('PROJMAKESPENDREPRES (R);'); eq(r.codes, ['R'], 'RES: a row per resource'); if (r.tab) eq(days(r.tab, 0, '_WorkLoadSum'), 5, 'R works on A for 5 days');
  r = rep('PROJMAKESPENDREPPHASE (2, 1.1, struct_main);'); eq(r.codes, ['2', '1.1', 'C'], 'PHASE: the chosen phases, each with its activities');
  r = rep('PROJMAKESPENDREPOBS (struct_obs1);'); eq(r.codes, ['OBS1', 'A', 'R', 'B', 'OBS2'], 'OBS: the nodes of the OBS with their activities');
  for (const [sc, re, m] of [['PROJMAKESPENDREPOBS (struct_main);', /is a WBS, not OBS/, 'OBS on the WBS'], ['PROJMAKESPENDREPOPER (ZZ);', /no activity ZZ/, 'an activity that is not there'], ['PROJMAKESPENDREPRES (ZZ);', /no resource ZZ/, 'a resource that is not there'],
    ['PROJMAKESPENDREPPHASE (9, struct_main);', /no group 9/, 'a phase that is not there'], ['PROJMAKESPENDREPOPER ();', /at least one/, 'no code at all']]) {
    const e = rep(sc); ok(e.g.r.exit === 2 && re.test(lastLog(e.g.r).message), m + ' is an error' + (e.g.r.exit === 2 ? '' : ' [exit ' + e.g.r.exit + ']'));
  }
  // PROJSETSPENDREPPAR sets the same parameters one by one
  const viaPar = go(memFs(), 'PROJSETSPENDREPRESET ();\nPROJSETSPENDREPPAR (COMMON : DurSum, RES : R);\nPROJSETSPENDREP (PERIOD : DAY);\nPROJMAKESPENDREPOPER (A);', { project: strP() });
  const viaSet = go(memFs(), 'PROJSETSPENDREPRESET ();\nPROJSETSPENDREPCOMMON (DurSum);\nPROJSETSPENDREPRES (R);\nPROJSETSPENDREP (PERIOD : DAY);\nPROJMAKESPENDREPOPER (A);', { project: strP() });
  ok(viaPar.r.exit === 0 && JSON.stringify(docTable(curDoc(viaPar.s))) === JSON.stringify(docTable(curDoc(viaSet.s))), 'PAR (COMMON, RES) gives the table of the single commands ' + (viaPar.r.exit ? why(viaPar.r) : ''));
  const w = go(memFs(), 'PROJSETSPENDREPPAR (BASELINE : x);', { project: strP() }); ok(w.r.exit === 1 && /BASELINE/.test(lastLog(w.r).warnings.join(' ')), 'a PAR key the report does not use is a warning');
});

await t('PROJIMPORTFACT reads the performance archive of another project version', () => {
  ok(entryOf('PROJIMPORTFACT').status !== 'unsupported', 'PROJIMPORTFACT is bound');
  const per = (id, start) => ({ id, start, finish: start, fromVer: null, toVer: null, rows: [{ id: 'A', volDone: 1 }] });
  const withArchive = (p, archive) => ({ ...p, ext: { ...(p.ext || {}), F34: { plan: {}, input: { periodEnd: '', volMode: 'cum', ids: [], rows: {} }, archive } } });
  const fs = memFs(); saved(fs, 'SRC', 1, withArchive(chain(), [per(1, '2024-07-15'), per(2, '2024-07-22')]));
  let g = go(fs, 'PROJIMPORTFACT (SRC, 1, storage);', { project: withArchive(chain(), [per(1, '2024-07-15')]) });
  const arch = g.s.state.project.ext.F34.archive;
  ok(g.r.exit === 0 && arch.length === 2 && arch.map(x => x.start).join() === '2024-07-15,2024-07-22' && arch.map(x => x.id).join() === '1,2', 'periods the open project does not have are added, the ones it has are kept ' + (g.r.exit ? why(g.r) : ''));
  g = go(fs, 'PROJIMPORTFACT (SRC, 1, storage);'); ok(g.r.exit === 0 && g.s.state.project.ext.F34.archive.length === 2, 'a project without an archive takes the archive of the source');
  g = go(fs, 'PROJIMPORTFACT (SRC, 1, storage);\nPROJIMPORTFACT (SRC, 1, storage);'); ok(g.s.state.project.ext.F34.archive.length === 2, 'importing twice adds nothing');
  fails2(fs, 'PROJIMPORTFACT (NOPE, 1, storage);', /not found/, 'a project that is not there is an error');
  saved(fs, 'EMPTY', 1, chain()); g = go(fs, 'PROJIMPORTFACT (EMPTY, 1, storage);'); ok(g.r.exit === 1 && /no performance archive/.test(lastLog(g.r).warnings.join(' ')), 'a source without an archive is a warning');
});

await t('reference books: PROJAPPLYREFALL applies every loaded book, PROJUPDATEREF raises their version', () => {
  for (const n of ['PROJAPPLYREFALL', 'PROJUPDATEREF']) ok(entryOf(n).status === 'implemented', n + ' is implemented');
  const books = () => ({ B1: { code: 'B1', version: '1', rules: [{ id: '^A$', field: 'dur', op: 'add', value: 2 }] }, B2: { code: 'B2', version: 'A', rules: [{ id: '^A$', field: 'dur', op: 'mul', value: 2 }] } });
  const withBooks = (b) => { const s = ssn(chain()).s; s.state.c07 = { docs: {}, cur: null, books: b, cmp: null, copy: null, copyOptions: {}, fileOptions: {} }; return s; };
  let s = withBooks(books()), r = s.run('PROJAPPLYREFALL ();');
  ok(r.exit === 0 && s.state.project.activities.find(x => x.id === 'A').dur === 14, 'the books apply in the order they were loaded: (5 + 2) x 2 = 14 ' + (r.exit ? why(r) : ''));
  s = withBooks({}); r = s.run('PROJAPPLYREFALL ();'); ok(r.exit === 2 && /no reference book/.test(lastLog(r).message), 'no book loaded is an error');
  s = withBooks({ ...books(), BAD: { code: 'BAD', rules: [] } }); r = s.run('PROJAPPLYREFALL ();'); ok(r.exit === 2 && /plan gate/.test(lastLog(r).message) && s.state.project.activities.find(x => x.id === 'A').dur === 5, 'a book that fails the plan gate stops the run and applies nothing');
  s = withBooks(books()); r = s.run('PROJUPDATEREF (B1, B2);');
  eq([r.exit, s.state.c07.books.B1.version, s.state.c07.books.B2.version], [0, '2', 'A.1'], 'PROJUPDATEREF counts a numeric version up and gives a text version ".1"');
  s = withBooks(books()); r = s.run('PROJUPDATEREF (NOPE);'); ok(r.exit === 2 && /no reference book NOPE/.test(lastLog(r).message), 'a book that is not there is an error');
});

await t('structures: PROJSETSTRUCTCREATECODES settings (FILTER applies, SKIPBLANK / SHORTNAMES are named)', () => {
  ok(entryOf('PROJSETSTRUCTCREATECODES').status !== 'unsupported', 'PROJSETSTRUCTCREATECODES is bound');
  const withFilter = () => { const p = strP(); return { ...p, ext: { ...p.ext, F24: { saved: [{ name: 'LONG', def: { conds: [{ field: 'dur', op: '>', value: '3' }] } }] } } }; };
  const run = (script, p) => { const g = go(memFs(), script, { project: p || withFilter() }), P = g.s.state.project; return { ...g, tree: () => { const s = ST.structureList(P).find(x => x.code === 'BYST'); return s && ST.treeOf(P, s).nodes.map(n => n.name + ':' + n.acts.join('')); } }; };
  let g = run('PROJSETSTRUCTCREATECODES (FILTER : LONG);\nPROJSTRUCTCREATECODES (, BYST, By status, OBS, status);');
  eq([g.r.exit, g.tree()], [0, ['NotStart:ABD']], 'only the activities that pass the saved filter are members');
  g = run('PROJSTRUCTCREATECODES (, BYST, By status, OBS, status);'); eq(g.tree(), ['NotStart:ABCD'], 'without the setting every activity is a member');
  g = run('PROJSETSTRUCTCREATECODES (SKIPBLANK : Y, SHORTNAMES : Y);\nPROJSTRUCTCREATECODES (, BYST, By status, OBS, status);');
  ok(g.r.exit === 1 && /SKIPBLANK/.test(g.r.log.map(l => l.warnings.join(' ')).join(' ')) && /SHORTNAMES/.test(g.r.log.map(l => l.warnings.join(' ')).join(' ')), 'SKIPBLANK : Y and SHORTNAMES : Y are named in a warning, the structure is still built');
  g = run('PROJSETSTRUCTCREATECODES (SKIPBLANK : maybe);'); ok(g.r.exit === 2 && /Y or N/.test(lastLog(g.r).message), 'a setting that is not Y or N is an error');
  g = run('PROJSETSTRUCTCREATECODES (FILTER : NOPE);\nPROJSTRUCTCREATECODES (, BYST, By status, OBS, status);'); ok(g.r.exit === 2 && /no saved filter NOPE/.test(lastLog(g.r).message), 'a filter that is not saved is an error when the structure is built');
});

// a big project: the period grid reads the first and last working day without spreading 150 000 days into Math.min (RangeError)
await t('spend report: a project with 150 000 activity days reports', () => {
  const p = chain(), many = Array.from({ length: 1700 }, (_, i) => ({ id: 'X' + i, name: 'X' + i, dur: 90, preds: [], req: {}, crash: null, cal: 'all7' }));
  const g = go(memFs(), 'PROJSETSPENDREPRESET ();\nPROJSETSPENDREPCOMMON (DurSum);\nPROJSETSPENDREP (PERIOD : YEAR);\nPROJMAKESPENDREPOPER (X0);', { project: { ...p, activities: many } });
  ok(g.r.exit === 0, 'the report of 1700 x 90 days runs' + (g.r.exit ? ' ' + why(g.r) : ''));
});

// Object.prototype names are not fields: a structure made on one would break its tree on every read
await t('structures: a field named like an Object member is refused', () => {
  const g = strRun('PROJSTRUCTCREATECODES (, BYX, X, OBS, constructor);');
  ok(g.r.exit === 2 && /field "constructor"/.test(lastLog(g.r).message), 'constructor is not a field' + (g.r.exit === 2 ? '' : ' [exit ' + g.r.exit + ']'));
});

// ---------------------------------------------------------------- S-02: PLAN / ACTUAL, FROMTO + DATEFROM / DATETO, the DEPT / PROJ / MAT makers
await t('spend report options: PLAN, ACTUAL and FROMTO are applied; the defaults change nothing', () => {
  const P = upd({ ...chain(), dataDate: 5 }, 'A', { status: 'Complete', actStart: 0, actFinish: 5 }); // A is done on days 0..4 (2024-07-15..19): actual; the rest runs from the data date (07-20): plan
  const rep = (opts, make = 'PROJMAKESPENDREPWBS (struct_main);') => { const g = go(memFs(), 'PROJSETSPENDREPRESET ();\nPROJSETSPENDREPCOMMON (DurSum);\nPROJSETSPENDREP (PERIOD : DAY, ' + opts + ');\n' + make, { project: P }), d = curDoc(g.s); return { g, tab: d && docTable(d) }; };
  const base = rep('CUMULATIVE : N'), same = rep('CUMULATIVE : N, FROMTO : N, ACTUAL : Y, PLAN : Y, DATEFROM : 2024-07-17, DATETO : 2024-07-18');
  ok(base.g.r.exit === 0 && JSON.stringify(base.tab) === JSON.stringify(same.tab), 'ACTUAL Y, PLAN Y, FROMTO N (dates ignored) give the table of no option at all');
  const days = (r) => r.tab.cols.slice(2).map(c => c.slice(1, 9));
  const act = rep('ACTUAL : Y, PLAN : N'), plan = rep('ACTUAL : N, PLAN : Y');
  ok(act.g.r.exit === 0 && plan.g.r.exit === 0, 'ACTUAL / PLAN run' + (act.g.r.exit ? ' ' + why(act.g.r) : ''));
  eq([days(act)[0], days(act).pop()], ['07_15_24', '07_19_24'], 'ACTUAL only: the days before the data date');
  eq([days(plan)[0], days(plan).pop()], ['07_20_24', '07_26_24'], 'PLAN only: the days from the data date');
  eq(days(base).length, days(act).length + days(plan).length, 'the two halves add up to the whole report');
  const both = rep('ACTUAL : N, PLAN : N'); ok(both.g.r.exit === 2 && /ACTUAL and PLAN/.test(lastLog(both.g.r).message), 'ACTUAL N and PLAN N together is an error: ' + (both.g.r.exit === 2 ? '' : 'exit ' + both.g.r.exit));
  const r1 = rep('FROMTO : Y, DATEFROM : 2024-07-17, DATETO : 2024-07-18'), r2 = rep('FROMTO : Y, DATEFROM : 17/07/2024, DATETO : 18/07/2024');
  eq(r1.tab && days(r1), ['07_17_24', '07_18_24'], 'FROMTO Y: only the days of the range (ISO dates)');
  ok(r2.tab && JSON.stringify(r1.tab) === JSON.stringify(r2.tab), 'dd/mm/yyyy dates give the same table');
  eq(rep('FROMTO : Y, DATEFROM : 2024-07-25').tab.cols.slice(2).map(c => c.slice(1, 9)).slice(0, 2), ['07_25_24', '07_26_24'], 'one bound only: the other side is open');
  for (const [o, re, m] of [['FROMTO : Y', /DATEFROM or DATETO/, 'FROMTO Y with no date'], ['FROMTO : Y, DATEFROM : 2024-07-20, DATETO : 2024-07-18', /before/, 'from after to'],
    ['FROMTO : Y, DATEFROM : soon', /DATEFROM/, 'a date that is none'], ['FROMTO : Y, DATEFROM : 31/02/2024', /DATEFROM/, 'a day that does not exist']]) {
    const e = rep(o); ok(e.g.r.exit === 2 && re.test(lastLog(e.g.r).message), m + ' is an error' + (e.g.r.exit === 2 ? '' : ' [exit ' + e.g.r.exit + ']'));
  }
  const w = rep('USERFIELDS : Y'); ok(w.g.r.exit === 1 && /USERFIELDS/.test(w.g.r.log.flatMap(l => l.warnings || []).join(' ')), 'USERFIELDS Y is still named in a warning (kept, not applied)');
  const n = rep('USERFIELDS : N'); ok(n.g.r.exit === 0, 'USERFIELDS N is the default: no warning');
});

await t('spend report: PROJMAKESPENDREPDEPT / PROJ / MAT', () => {
  for (const n of ['PROJMAKESPENDREPDEPT', 'PROJMAKESPENDREPPROJ', 'PROJMAKESPENDREPMAT']) ok(entryOf(n).status !== 'unsupported', n + ' is bound');
  const rep = (make) => { const g = go(memFs(), 'PROJSETSPENDREPRESET ();\nPROJSETSPENDREPCOMMON (DurSum);\nPROJSETSPENDREP (PERIOD : DAY);\n' + make, { project: strP() }), d = curDoc(g.s); return { g, tab: d && docTable(d), codes: d ? docTable(d).rows.map(r => r[0]) : [] }; };
  eq(rep('PROJMAKESPENDREPDEPT (OBS1, struct_obs1);').codes, ['OBS1', 'A', 'R', 'B'], 'DEPT: the chosen department of an OBS with its activities and assignments');
  eq(rep('PROJMAKESPENDREPDEPT (OBS2, struct_obs1);').codes, ['OBS2'], 'a department with no work is a row of its own (blank rows are kept unless DELBLANKROW)');
  for (const [sc, re, m] of [['PROJMAKESPENDREPDEPT (OBS1, struct_main);', /is a WBS, not OBS/, 'DEPT on the WBS'], ['PROJMAKESPENDREPDEPT (ZZ, struct_obs1);', /no group ZZ/, 'a department that is not there'], ['PROJMAKESPENDREPDEPT (struct_obs1);', /at least one/, 'no department at all'],
    ['PROJMAKESPENDREPPROJ (ZZ);', /project "ZZ" is not the open project/, 'a project that is not open'], ['PROJMAKESPENDREPPROJ ();', /at least one/, 'no project code'], ['PROJMAKESPENDREPMAT (ZZ);', /material "ZZ" is not in the project/, 'a material that is not there']]) {
    const e = rep(sc); ok(e.g.r.exit === 2 && re.test(lastLog(e.g.r).message), m + ' is an error: ' + (e.g.r.exit === 2 ? '' : 'exit ' + e.g.r.exit + ' ') + (lastLog(e.g.r).message || ''));
  }
  const pj = rep('PROJMAKESPENDREPPROJ (P);'), wbs = rep('PROJMAKESPENDREPWBS (struct_main);');
  eq(pj.codes, ['P'], 'PROJ: one row for the open project');
  ok(pj.tab && wbs.tab && pj.tab.cols.every((c, i) => c === wbs.tab.cols[i]), 'PROJ has the period columns of the WBS report');
  // MAT on the MAT01 export: the row of material M carries the consumption of the project row of the Spider export, and no other column
  const s = sess(), r = s.run(SETUP + 'PROJSETSPENDREPRESET ();\nPROJSETSPENDREPMATALL ();\nPROJSETSPENDREPCOMMONALL ();\nPROJSETSPENDREP (PERIOD : DAY);\nPROJMAKESPENDREPMAT (M);\n'), d = curDoc(s);
  ok(r.exit === 0 && !!d, 'MAT runs on MAT01' + (r.exit ? ' ' + why(r) : ''));
  if (d) {
    const got = docTable(d), want = tsv('spendrep_wbs_day.txt'), g = new Map(got.cols.map((c, i) => [c, i])), w = new Map(want.cols.map((c, i) => [c, i]));
    eq(got.rows.map(x => x[0]), ['M'], 'MAT: a row per chosen material');
    const mcols = want.cols.filter(c => /_M$/.test(c));
    ok(mcols.length > 0 && mcols.every(c => g.has(c) && sameNum(got.rows[0][g.get(c)], want.rows[0][w.get(c)])), 'the M cells equal the Spider project row (' + mcols.length + ' columns)');
    ok(got.cols.filter(c => !/^Code$|^Name$|_M$/.test(c)).every(c => got.rows[0][g.get(c)] === ''), 'every other column of a material row is blank (ASSUMED)');
  }
});

console.log(`
${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
