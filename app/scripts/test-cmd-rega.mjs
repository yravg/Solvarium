// Script registry, first half (A..M by command name): the document, project and portfolio commands that had app logic but no script binding, the
// reason line of those that stay unsupported, and the F70 console message. Hand-computed on small synthetic projects. No client data.
// Usage: node scripts/test-cmd-rega.mjs   (npm run test:cmd-rega)
import '../src/i18n/ws/register.js';
import * as E from '../src/engine/engine.js';
import { createSession, memFs } from '../src/workspace/logic/cmdSession.js';
import { entryOf, registry } from '../src/workspace/logic/cmdRegistry.js';
import { executeCommand } from '../src/workspace/logic/cmdRef.js';
import { WHY_A } from '../src/workspace/logic/cmdWhyA.js';
import { existsSync, readFileSync } from 'node:fs';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 5).join(' | ')); } };

const START = '2024-07-15';
const chain = () => {
  const H = 90, cal = E.makeCalendar('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], 0, H);
  const mk = (id, dur, preds) => ({ id, name: 'Act ' + id, dur, preds, req: {}, crash: null, cal: 'all7', wbs: 'Build' });
  return { key: 'custom', name: 't', unit: 'd', horizon: H, defaultCal: 'all7', calendars: { all7: cal }, resources: [],
    activities: [mk('A', 5, []), mk('B', 4, [{ id: 'A', type: 'FS', lag: 0 }]), mk('C', 3, [{ id: 'B', type: 'FS', lag: 0 }])], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '£' };
};
const sess = (o = {}) => { const fs = o.fs || memFs(); return { fs, s: createSession({ E, fs, now: () => Date.UTC(2024, 6, 15, 9, 0), user: 'ana', project: o.empty ? undefined : chain(), code: o.empty ? undefined : 'P', ver: '1', startDate: START, ...o.env }) }; };
const run = (src, o) => { const x = sess(o); x.r = x.s.run(src); return x; };
const bad = (r) => r.log.filter(l => l.status !== 'ok').map(l => l.status + ':' + (l.message || l.warnings.join(';'))).join(' | ');
const durs = (x) => x.s.state.project.activities.map(a => a.id + a.dur).join(',');
const c07 = (x) => x.s.state.c07;
const ids = (d) => d.rows.map(r => r.ID).join(',');

// ---------------------------------------------------------------- the registry
await t('registry: every A..M command is bound or unsupported with a one-line reason of its own', () => {
  const a2m = registry().filter(e => !e.ext && e.name[0] <= 'M');
  const un = a2m.filter(e => e.status === 'unsupported');
  ok(a2m.length > 50, 'the A..M half has ' + a2m.length + ' entries');
  eq(un.filter(e => !WHY_A[e.name]).map(e => e.name), [], 'every unsupported A..M command has a reason in cmdWhyA.js');
  eq(un.filter(e => /no script binding yet/.test(e.statusNote)).map(e => e.name), [], 'no A..M command keeps the generic "no script binding yet"');
  eq(Object.keys(WHY_A).filter(n => !un.some(e => e.name === n)), [], 'a command bound later has no stale reason');
  for (const n of ['CREATEPROJNEW', 'DELETEPROJ', 'CREATEPORTFOLIOJSON', 'DOCSAVE', 'DOCCLOSE', 'DOCSHOW', 'DOCAPPLYCURRPROJ', 'DOCSETMERGE', 'DOCSETCOMPAREFIELD', 'DOCSETCOMPAREFIELDALL', 'DOCSETCONNECTINGFIELDS',
    'DOCCLEARCONNECTINGFIELDS', 'DOCSETTRANSFERFIELDS', 'DOCCLEARTRANSFERFIELDS', 'DOCFIELDSETPROP', 'DOCADDROWSDOC', 'DOCADDCOLUMNDOC', 'DOCAPPLYDOC', 'DOCAPPLYPROJ']) ok(entryOf(n).status === 'implemented', n + ' is implemented');
  ok(entryOf('DOCSETCOMPARE').status === 'stub', 'DOCSETCOMPARE keeps BASELINE and says it is not applied (stub)');
  const f = new URL('../../docs/prds/spider-commands-status.md', import.meta.url), txt = existsSync(f) ? readFileSync(f, 'utf8') : '';
  ok(txt.length > 0, 'docs/prds/spider-commands-status.md exists');
  eq(a2m.filter(e => !txt.includes('| ' + e.name + ' |')).map(e => e.name), [], 'the generated table has a row for every A..M command');
});
await t('an unsupported command stops the run with its own reason; --skip-unsupported goes on', () => {
  let x = run('DOCPRINT ();');
  ok(x.r.exit === 2 && x.r.log[0].status === 'unsupported' && x.r.log[0].message.includes(WHY_A.DOCPRINT), 'DOCPRINT: exit 2 with the reason line');
  x = run('DOCPRINT ();', { env: { skipUnsupported: true } });
  eq([x.r.exit, x.r.log[0].status], [1, 'skipped'], 'skipped with a warning');
});

// ---------------------------------------------------------------- documents of the project
const DOC = 'PROJTABDOCCOPY (activities);\n';
await t('DOCSHOW / DOCCLOSE / DOCSAVE: show the current document, close it, keep it with the project', () => {
  let x = run('DOCSHOW ();');
  ok(x.r.exit === 2 && /no current document/.test(bad(x.r)), 'DOCSHOW with no document stops the run');
  x = run(DOC + 'DOCSHOW ();\nDOCSAVE ();\nDOCCLOSE ();\nDOCSHOW ();');
  eq(x.r.log.map(l => l.status), ['ok', 'ok', 'ok', 'ok', 'error'], 'copy, show, save, close ok; show after close fails');
  eq(x.s.state.project.ext.F70.docs.map(d => d.code + ':' + d.rows.length), ['ACTIVITIES:3'], 'DOCSAVE puts the document into ext.F70.docs of the project');
  x = run(DOC + 'DOCSAVE ();\nDOCSAVE ();');
  eq(x.s.state.project.ext.F70.docs.length, 1, 'saving twice replaces the document, it does not duplicate it');
});
await t('DOCAPPLYCURRPROJ: the document goes back to the activity table', () => {
  const x = run(DOC + 'DOCRUNFORMULA (NEWDUR = DUR * 2);\nDOCAPPLYCURRPROJ ();');
  eq(bad(x.r), '', 'no warnings or errors');
  eq(durs(x), 'A10,B8,C6', 'NEWDUR is applied to the durations');
});
await t('DOCSETTRANSFERFIELDS / DOCCLEARTRANSFERFIELDS: only the listed fields of the source document are transferred', () => {
  let x = run(DOC + 'DOCRUNFORMULA (NEWDUR = DUR * 2);\nDOCSETTRANSFERFIELDS (NAME);\nDOCAPPLYCURRPROJ ();');
  eq(durs(x), 'A5,B4,C3', 'NEWDUR is not in the transfer list: durations stay');
  x = run(DOC + 'DOCRUNFORMULA (NEWDUR = DUR * 2);\nDOCSETTRANSFERFIELDS (NAME);\nDOCCLEARTRANSFERFIELDS ();\nDOCAPPLYCURRPROJ ();');
  eq(durs(x), 'A10,B8,C6', 'after DOCCLEARTRANSFERFIELDS every field takes part again');
  x = run(DOC + 'DOCSETTRANSFERFIELDS ();');
  ok(x.r.exit === 2, 'DOCSETTRANSFERFIELDS with no field is an error');
});

// ---------------------------------------------------------------- two documents by key ID (D1 is the current one)
// D1: A 1 'a' / B 2 'b'.  D2: B 9 'bb' EXTRA x / C 3 'cc' EXTRA y.
const jdoc = (title, columns, rows) => JSON.stringify({ title, columns, rows });
const two = (script, o = {}) => {
  const x = sess({ empty: false, ...o });
  x.fs.writeFile('d1.json', jdoc('D1', ['ID', 'DUR', 'NOTE'], [{ ID: 'A', DUR: 1, NOTE: 'a' }, { ID: 'B', DUR: 2, NOTE: 'b' }]));
  x.fs.writeFile('d2.json', jdoc('D2', ['ID', 'DUR', 'NOTE', 'EXTRA'], [{ ID: 'B', DUR: 9, NOTE: 'bb', EXTRA: 'x' }, { ID: 'C', DUR: 3, NOTE: 'cc', EXTRA: 'y' }]));
  x.r = x.s.run('CREATEDOCJSON (d2.json);\nCREATEDOCJSON (d1.json);\n' + script);
  return x;
};
const cell = (d, id, f) => (d.rows.find(r => r.ID === id) || {})[f];
await t('DOCSETMERGE: the four switches decide what DOCMERGEDOC transfers', () => {
  let x = two('DOCMERGEDOC (D2);'), d = c07(x).docs.D1;
  eq([bad(x.r), ids(d), d.fields.map(f => f.code).join(','), cell(d, 'B', 'DUR'), cell(d, 'B', 'EXTRA'), cell(d, 'C', 'NOTE')], ['', 'A,B,C', 'ID,DUR,NOTE,EXTRA', 9, 'x', 'cc'], 'default: everything (as before)');
  x = two('DOCSETMERGE (NEWROW : N);\nDOCMERGEDOC (D2);'); d = c07(x).docs.D1;
  eq([bad(x.r), ids(d), cell(d, 'B', 'DUR')], ['', 'A,B', 9], 'NEWROW N: no new rows, existing ones still change');
  x = two('DOCSETMERGE (NEWCOL : N);\nDOCMERGEDOC (D2);'); d = c07(x).docs.D1;
  eq([d.fields.map(f => f.code).join(','), ids(d)], ['ID,DUR,NOTE', 'A,B,C'], 'NEWCOL N: no new column, new rows come');
  x = two('DOCSETMERGE (EXISTROWEXISTCOL : N);\nDOCMERGEDOC (D2);'); d = c07(x).docs.D1;
  eq([cell(d, 'B', 'DUR'), cell(d, 'B', 'NOTE'), cell(d, 'B', 'EXTRA')], [2, 'b', 'x'], 'EXISTROWEXISTCOL N: B keeps DUR and NOTE, the new column is still filled');
  x = two('DOCSETMERGE (EXISTROWNEWCOL : N);\nDOCMERGEDOC (D2);'); d = c07(x).docs.D1;
  eq([cell(d, 'B', 'DUR'), cell(d, 'B', 'EXTRA'), cell(d, 'C', 'EXTRA')], [9, '', 'y'], 'EXISTROWNEWCOL N: B gets no value in the new column, the new row C does');
  x = two('DOCSETMERGE (NEWROW : X);');
  ok(x.r.exit === 2 && /Y or N/.test(bad(x.r)), 'a value that is not Y or N is an error');
});
await t('DOCSETTRANSFERFIELDS with a merge: only the listed fields of the other document come', () => {
  const x = two('DOCSETTRANSFERFIELDS (DUR);\nDOCMERGEDOC (D2);'), d = c07(x).docs.D1;
  eq([bad(x.r), d.fields.map(f => f.code).join(','), cell(d, 'B', 'DUR'), cell(d, 'B', 'NOTE'), cell(d, 'C', 'DUR'), cell(d, 'C', 'NOTE')], ['', 'ID,DUR,NOTE', 9, 'b', 3, ''], 'DUR moves, NOTE stays, a new row carries DUR only');
});
await t('DOCSETCOMPAREFIELD / DOCSETCOMPAREFIELDALL: compare only the selected fields', () => {
  let x = two('DOCCOMPAREDOC (D2);');
  eq(c07(x).cmp.changed.map(c => c.key + '.' + c.field), ['B.DUR', 'B.NOTE'], 'all shared fields by default');
  x = two('DOCSETCOMPAREFIELD (NOTE);\nDOCCOMPAREDOC (D2);');
  eq(c07(x).cmp.changed.map(c => c.key + '.' + c.field), ['B.NOTE'], 'only NOTE');
  x = two('DOCSETCOMPAREFIELD (NOTE);\nDOCSETCOMPAREFIELDALL ();\nDOCCOMPAREDOC (D2);');
  eq(c07(x).cmp.changed.length, 2, 'ALL puts every field back');
  x = two('DOCSETCOMPAREFIELD (NOPE);');
  ok(x.r.exit === 2 && /NOPE/.test(bad(x.r)), 'an unknown field is an error');
});
await t('DOCSETCOMPARE: BASELINE is kept and reported as not applied', () => {
  const x = two('DOCSETCOMPARE (BASELINE : Y);');
  eq([x.r.exit, c07(x).cmpOpts], [1, { baseline: true }], 'exit 1 (a shortened command) and the option is in the session');
});
await t('DOCSETCONNECTINGFIELDS / DOCCLEARCONNECTINGFIELDS: several fields connect the rows', () => {
  const x = sess({ empty: false });
  x.fs.writeFile('x.json', jdoc('X', ['ID', 'GRP', 'V'], [{ ID: 'A', GRP: 'g1', V: 1 }, { ID: 'A', GRP: 'g2', V: 2 }]));
  x.fs.writeFile('y.json', jdoc('Y', ['ID', 'GRP', 'V'], [{ ID: 'A', GRP: 'g2', V: 20 }, { ID: 'A', GRP: 'g1', V: 10 }]));
  let r = x.s.run('CREATEDOCJSON (y.json);\nCREATEDOCJSON (x.json);\nDOCSETCONNECTINGFIELDS (ID, GRP);\nDOCCOMPAREDOC (Y);');
  eq([bad(r), c07(x).cmp.changed.map(c => c.key + '=' + c.a + '>' + c.b)], ['', ['A | g1=1>10', 'A | g2=2>20']], 'compare pairs the rows by ID and GRP');
  r = x.s.run('DOCMERGEDOC (Y);');
  eq(c07(x).docs.X.rows.map(r => r.GRP + r.V).join(','), 'g110,g220', 'merge pairs them the same way: no new rows');
  r = x.s.run('DOCCLEARCONNECTINGFIELDS ();');
  eq(c07(x).docs.X.connect, [], 'cleared');
  r = x.s.run('DOCSETCONNECTINGFIELDS (V);');
  eq([c07(x).docs.X.connect, c07(x).docs.X.key], [['V'], 'V'], 'one connecting field is the key field too (ASSUMED)');
  r = x.s.run('DOCSETCONNECTINGFIELDS (NOPE);');
  ok(r.exit === 2, 'an unknown field is an error');
});
await t('DOCFIELDSETPROP: NAME and TYPE of a field', () => {
  let x = two('DOCFIELDSETPROP (DUR, NAME, Duration);'), d = c07(x).docs.D1;
  eq([bad(x.r), d.fields.find(f => f.code === 'DUR').name], ['', 'Duration'], 'NAME');
  x = two('DOCFIELDSETPROP (DUR, TYPE, TEXT);'); d = c07(x).docs.D1;
  eq(d.fields.find(f => f.code === 'DUR').type, 'TEXT', 'TYPE');
  x = two('DOCFIELDSETPROP (DUR, COLOR, red);');
  ok(x.r.exit === 2 && /NAME/.test(bad(x.r)), 'another property is refused and the message lists NAME');
  x = two('DOCFIELDSETPROP (NOPE, NAME, x);');
  ok(x.r.exit === 2, 'an unknown field is an error');
});
await t('DOCADDROWSDOC: only the rows that D1 does not have', () => {
  let x = two('DOCADDROWSDOC (D2, 1, storage);'), d = c07(x).docs.D1;
  eq([bad(x.r), ids(d), cell(d, 'B', 'DUR'), d.fields.length, cell(d, 'C', 'NOTE')], ['', 'A,B,C', 2, 3, 'cc'], 'C comes with its values, B is not touched, no new column');
  x = two('DOCADDROWSDOC (D2, 7, storage);');
  ok(x.r.exit === 2 && /version 7/.test(bad(x.r)), 'a version that does not exist is an error');
  x = two('DOCADDROWSDOC (NOPE, 1, storage);');
  ok(x.r.exit === 2 && /NOPE/.test(bad(x.r)), 'an unknown document is an error');
});
await t('DOCADDCOLUMNDOC: a column of the other document, joined by the key', () => {
  let x = two('DOCADDCOLUMNDOC (D2, 1, storage, EXTRA, Extra col, XTRA);'), d = c07(x).docs.D1;
  eq([bad(x.r), d.fields.map(f => f.code + ':' + f.name).join(','), cell(d, 'B', 'XTRA'), cell(d, 'A', 'XTRA'), ids(d)], ['', 'ID:ID,DUR:DUR,NOTE:NOTE,XTRA:Extra col', 'x', '', 'A,B'], 'XTRA filled for B, blank for A, no row added');
  x = two('DOCADDCOLUMNDOC (D2, 1, storage, EXTRA, Extra col);');
  ok(x.r.exit === 2, 'columns come in threes (code, name, new code)');
  x = two('DOCADDCOLUMNDOC (D2, 1, storage, EXTRA, Extra col, NOTE);');
  ok(x.r.exit === 2 && /NOTE/.test(bad(x.r)), 'a new code that exists is an error');
  x = two('DOCADDCOLUMNDOC (D2, 1, storage, NOPE, n, N2);');
  ok(x.r.exit === 2 && /NOPE/.test(bad(x.r)), 'a column the other document lacks is an error');
});
await t('DOCAPPLYDOC: the current document goes into the named one', () => {
  const x = two('DOCAPPLYDOC (D2, 1, storage);'), d2 = c07(x).docs.D2, d1 = c07(x).docs.D1;
  eq([bad(x.r), ids(d2), cell(d2, 'B', 'DUR'), cell(d2, 'A', 'NOTE'), ids(d1), c07(x).cur], ['', 'B,C,A', 2, 'a', 'A,B', 'D1'], 'D2 takes B and A from D1; D1 and the current document stay');
});
await t('DOCAPPLYPROJ: the document goes into a stored project file', () => {
  const x = run(DOC + 'DOCRUNFORMULA (NEWDUR = DUR * 3);\nPROJSAVEAS (STO, 1, storage);\nDOCAPPLYPROJ (STO, 1, storage);');
  const file = JSON.parse(x.fs.text('storage/STO.1.sprj.json'));
  eq([bad(x.r), file.project.activities.map(a => a.id + a.dur).join(','), durs(x)], ['', 'A15,B12,C9', 'A5,B4,C3'], 'the file has the new durations, the open project does not');
  const y = run(DOC + 'DOCAPPLYPROJ (NOPE, 1, storage);');
  ok(y.r.exit === 2 && /NOPE/.test(bad(y.r)), 'a project file that does not exist is an error');
});

await t('connecting fields: a deleted field leaves the list; a field the other document lacks is an error; NAME needs a value', () => {
  let x = two('DOCSETCONNECTINGFIELDS (ID, NOTE);\nDOCDELFIELD (NOTE);');
  eq(c07(x).docs.D1.connect, ['ID'], 'DOCDELFIELD takes the field out of the connecting fields');
  x = sess({ empty: false });
  x.fs.writeFile('p.json', jdoc('P', ['ID', 'G', 'V'], [{ ID: 'A', G: 'g', V: 1 }]));
  x.fs.writeFile('q.json', jdoc('Q', ['ID', 'V'], [{ ID: 'A', V: 2 }]));
  x.r = x.s.run('CREATEDOCJSON (q.json);\nCREATEDOCJSON (p.json);\nDOCSETCONNECTINGFIELDS (ID, G);\nDOCCOMPAREDOC (Q);');
  ok(x.r.exit === 2 && /G is not in both/.test(bad(x.r)), 'compare with a document that lacks a connecting field is an error: ' + bad(x.r));
  x = two('DOCFIELDSETPROP (DUR, NAME);');
  ok(x.r.exit === 2 && /NAME needs a value/.test(bad(x.r)), 'DOCFIELDSETPROP NAME with no value is an error, not the name "undefined"');
});
await t('DOCAPPLYPROJ: a dry run writes nothing to the storage', () => {
  const fs = memFs();
  run(DOC + 'DOCRUNFORMULA (NEWDUR = DUR * 3);\nPROJSAVEAS (STO, 1, storage);', { fs });
  const before = fs.text('storage/STO.1.sprj.json');
  const x = run(DOC + 'DOCRUNFORMULA (NEWDUR = DUR * 3);\nDOCAPPLYPROJ (STO, 1, storage);', { fs, env: { dryRun: true } });
  ok(x.r.exit === 0 && fs.text('storage/STO.1.sprj.json') === before, 'the stored file is as it was');
});

// ---------------------------------------------------------------- projects and portfolios
await t('CREATEPROJNEW: an empty project becomes the current one', () => {
  const x = run('CREATEPROJNEW (NEW1, 2, storage);\nPROJSAVE ();', { empty: true }), P = x.s.state.project;
  eq([bad(x.r), x.s.state.code, x.s.state.ver, P.name, P.activities.length, P.startDate], ['', 'NEW1', '2', 'NEW1', 1, '2024-07-15'], 'code NEW1 version 2, one root milestone, day 0 = today');
  ok(x.fs.text('storage/NEW1.2.sprj.json') != null, 'PROJSAVE writes it under its code and version');
  const y = run('CREATEPROJNEW (P, 1, storage);');
  ok(y.r.exit === 2 && /open/.test(bad(y.r)), 'a code that is already open is an error');
  const z = run('CREATEPROJNEW ();', { empty: true });
  ok(z.r.exit === 2, 'no code is an error');
});
await t('DELETEPROJ: a project file leaves the storage (admin only)', () => {
  const fs = memFs();
  let x = run('PROJSAVEAS (X, 1, storage);\nDELETEPROJ (X, 1, storage);', { fs });
  eq([/still open/.test(bad(x.r)), fs.text('storage/X.1.sprj.json')], [true, null], 'deleted; the open copy stays in the session and the run says so');
  x = run('DELETEPROJ (X, 1, storage);', { fs });
  ok(x.r.exit === 2 && /storage\/X\.1/.test(bad(x.r)), 'a file that is not there is an error naming the path');
  x = run('PROJSAVEAS (Y, 1, storage);', { fs }); x = run('DELETEPROJ (Y, 1, storage);', { fs, env: { dryRun: true } });
  ok(fs.text('storage/Y.1.sprj.json') != null && x.r.planned.length === 1, 'a dry run deletes nothing and lists the audit row');
  x = run('DELETEPROJ (Y, 1, storage);', { fs, env: { role: 'planner' } });
  eq([x.r.log[0].status, x.r.log[0].code], ['refused', 403], 'a planner is refused');
});
await t('CREATEPORTFOLIOJSON: reopen a portfolio file written by PROJPORTFOLIOCONSOLIDATE', () => {
  const fs = memFs();
  let x = run('PROJSAVEAS (M1, 1, storage);\nCREATEPORTFOLIONEW (PF, 1, storage);\nPROJADDPROJ (M1, 1);\nPROJPORTFOLIOCONSOLIDATE ();', { fs });
  eq(bad(x.r), '', 'the portfolio file is written');
  x = run('CREATEPORTFOLIOJSON (storage/PF.1.portfolio.json);\nPROJPORTFOLIOCONSOLIDATE ();', { fs, empty: true });
  const pf = x.s.state.portfolio;
  eq([bad(x.r), pf.code, pf.ver, pf.members.map(m => m.id + ':' + m.status)], ['', 'PF', '1', ['M1:ok']], 'code, version and the member read again from its file');
  x = run('CREATEPORTFOLIOJSON (nope.json);', { fs, empty: true });
  ok(x.r.exit === 2 && /nope\.json/.test(bad(x.r)), 'a file that is not there is an error');
  fs.writeFile('other.json', '{"kind":"x"}'); x = run('CREATEPORTFOLIOJSON (other.json);', { fs, empty: true });
  ok(x.r.exit === 2, 'a file that is not a portfolio is an error');
});

// ---------------------------------------------------------------- F70 console message
await t('executeCommand: a command a script session runs says so instead of "no script binding yet"', () => {
  const r = executeCommand('PROJTRUNCATE', [], {});
  ok(!r.ok && r.screenOnly && /script session/.test(r.error) && !/no script binding yet/.test(r.error), 'PROJTRUNCATE: ' + r.error);
  const g = executeCommand('PROJGANTTSORTINSIDEGROUPS', [], {});
  ok(!g.ok && /Gantt/.test(g.error) && /no script binding yet/.test(g.error), 'a command no script runs keeps the old line: ' + g.error);
  ok(executeCommand('DOCSHOW', [], { state: { docs: { D: { code: 'D', fields: [], rows: [] } }, cur: 'D', books: {} } }).ok, 'DOCSHOW runs from the console now');
});

console.log('\n' + passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
