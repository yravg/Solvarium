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

console.log(`
${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
