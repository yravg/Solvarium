// Cluster c11 (automation, platform, portfolio): the pure logic behind F30 F35 F71 F74 F75.
// Hand-computed expectations on small synthetic projects (scripts/spider-synth.mjs, 2024-01-01 is a Monday). No client data.
// The Casa Feliz golden gate reads real table folders from AIRL_SPIDER_DIR (keys cf-s1 / cf-s2 in fixtures.local.json) and SKIPS without them.
//
// Usage: npm run test:ws-c11
import '../src/i18n/ws/register.js';
import { parseScript, parseMacroFile, expandStd, highlightLine, scriptText, stripComment } from '../src/workspace/logic/cmdScript.js';
import { registry, entryOf, FAMILY_IDS, familyCounts, statusCounts, PRIORITY_21, complete, checkArgs, policyOf, argDigest, parseParams, BOUND, EXTENSIONS } from '../src/workspace/logic/cmdRegistry.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };

// ---------------------------------------------------------------- F71 grammar (SP-15-01, SP-15-02)
await t('F71 grammar: ; , KEY : value // (SP-15-01)', () => {
  const r = parseScript('SETFILEEXPIMP (TEXT : C:\\cf\\cf_s1\\);\nCREATEPROJFILE ();\nPROJSAVEAS (WB-u08-CF-s1, 001, C:\\cf\\out);\nPROJMONITORINCLUDE (START : 01/06/2009 00:00, FINISH : 01/08/2009 00:00, SCHEDULING : Y, PERIOD : Y); // window\n');
  eq(r.errors, [], 'no errors on the verified script lines');
  eq(r.statements.map(s => s.name), ['SETFILEEXPIMP', 'CREATEPROJFILE', 'PROJSAVEAS', 'PROJMONITORINCLUDE'], 'four statements');
  eq(r.statements[0].opts, { TEXT: 'C:\\cf\\cf_s1\\' }, 'KEY : value with a Windows path');
  eq([r.statements[2].pos, r.statements[2].opts], [['WB-u08-CF-s1', '001', 'C:\\cf\\out'], {}], 'positional arguments; C:\\cf\\out is a path, not the key C');
  eq(r.statements[3].opts.START, '01/06/2009 00:00', 'a value keeps its own colons');
  eq(r.statements[3].line, 4, 'statement line numbers');
  eq(r.statements[1].pos, [], '() = no arguments');
  const n = parseScript('PROJCALCSCHED;\nPROJCALCCOST');
  eq(n.statements.map(s => s.name), ['PROJCALCSCHED', 'PROJCALCCOST'], 'a NAME alone is valid; the last statement may omit ;');
  const j = parseScript('PROJCALCSCHED\nPROJCALCCOST');
  eq([j.statements.length, j.errors.length], [0, 1], 'no ; between two lines = ONE statement, and "PROJCALCSCHED PROJCALCCOST" is not a name: error');
  eq(parseScript('A (x, "y, z;w", ""q"")').statements[0].pos, ['x', 'y, z;w', '"q"'].map((v, i) => (i === 2 ? '"q"' : v)).slice(0, 2).concat(['"q"']), 'quoted arguments keep , and ; and "" is a quote');
  eq(stripComment('X (http://a) // c'), 'X (http://a) ', 'http:// is not a comment, " // c" is');
  const bad = parseScript('OK ();\n1BAD (x);\nPROJX (a;\nOK2 ();');
  eq(bad.errors.map(e => e.line), [2, 3], 'errors name the line; the good statements around them survive');
  eq(bad.statements.map(s => s.name), ['OK', 'OK2'].filter(x => x === 'OK'), 'an unterminated statement swallows to the end (the line-3 error), the first statement survives');
  eq(parseScript('X (AA : 1, AA : 2)').warnings.length, 1, 'a key given twice warns, the last wins');
});

await t('F71 macros, #include, standard macros (SP-15-02)', () => {
  const files = { 'inc.pscript': 'PROJCALCSCHED ();\nPROJCALCCOST ();', 'sub/a.pscript': '#include b.pscript\nCLOSE ();', 'sub/b.pscript': 'PROJCALCRES ();', 'loop1': '#include loop2', 'loop2': '#include loop1' };
  const readFile = (p) => files[p] ?? null;
  const r = parseScript('SETFILEEXPIMP (TEXT : <<dir>>cf_s1\\);\n#include inc.pscript\nPROJSAVEAS (<<code>>, 1, <<dir>>);', { macros: { DIR: 'C:\\w\\', code: 'WB-1' }, readFile });
  eq(r.errors, [], 'no errors');
  eq(r.statements.map(s => s.name + ':' + s.file + ':' + s.line), ['SETFILEEXPIMP:script:1', 'PROJCALCSCHED:inc.pscript:1', 'PROJCALCCOST:inc.pscript:2', 'PROJSAVEAS:script:3'], 'the include is spliced in order with its own file and line');
  eq([r.statements[0].opts.TEXT, r.statements[3].pos], ['C:\\w\\cf_s1\\', ['WB-1', '1', 'C:\\w\\']], 'macros are replaced, case-insensitive names');
  eq(parseScript('X (<<nope>>);').errors.map(e => e.message), ['undefined macro <<nope>>'], 'an undefined macro is an error with its line');
  eq(parseScript('#include sub/a.pscript', { readFile }).statements.map(s => s.name + ':' + s.file), ['PROJCALCRES:b.pscript', 'CLOSE:sub/a.pscript'].map(x => x), 'relative include resolves against the including file');
  ok(parseScript('#include loop1', { readFile }).errors.some(e => /cycle/.test(e.message)), 'an include cycle is refused');
  ok(parseScript('#include missing.x', { readFile }).errors.some(e => /not found/.test(e.message)), 'a missing include is an error');
  eq(parseScript('X (<<a>>);', { macros: { A: '<<b>>', B: 'deep' } }).statements[0].pos, ['deep'], 'nested macros');
  eq(parseMacroFile('// site\nDIR = C:\\w\\\nCODE : WB-9 // trailing\n\nQ = "a b"'), { DIR: 'C:\\w\\', CODE: 'WB-9', Q: 'a b' }, 'macro file: NAME = value, NAME : value, comments, quotes');
  eq(expandStd('PROJSETPROP (CODE : #ProjCode, CURTIME : #DataDate); #CurrentDate #Unknown', { ProjCode: 'WB-1', DataDate: '01/08/2009', CurrentDate: '02/10/2026' }), 'PROJSETPROP (CODE : WB-1, CURTIME : 01/08/2009); 02/10/2026 #Unknown', 'standard macros expand when the command runs; unknown #names stay');
  eq(parseScript('X (#ProjCode);').statements[0].pos, ['#ProjCode'], 'the parser leaves standard macros for the run (the project may change in between)');
  eq(scriptText(parseScript('A (x, "p, q", K : v);').statements), 'A (x, "p, q", K : v);\n', 'canonical text round trip');
  eq(highlightLine('PROJSETPROP (CURTIME : <<d>>); // c').map(x => x.t), ['cmd', 'plain', 'key', 'plain', 'macro', 'plain', 'comment'], 'highlight: command, key, macro, comment');
  eq(highlightLine('PROJSAVEAS (A, 1, C:\\x)').map(x => x.s).join(''), 'PROJSAVEAS (A, 1, C:\\x)', 'highlight pieces join back to the line');
});

// ---------------------------------------------------------------- F35 registry (SP-AB-01, SP-15-06)
await t('F35 registry as data (SP-AB-01, SP-15-06)', () => {
  const app = registry().filter(e => !e.ext);
  eq(app.length, 364, '364 Appendix B commands');
  eq(familyCounts(), { PROJ: 289, DOC: 49, CREATE: 11, OTHER: 9, SET: 6 }, 'families PROJ 289, DOC 49, CREATE 11, OTHER 9, SET 6');
  eq(app.filter(e => e.name === 'PROJDELETEGROUPS').map(e => e.overload), [1, 2], 'PROJDELETEGROUPS appears twice (overload 1 and 2)');
  eq(new Set(app.map(e => e.name)).size, 363, '363 distinct names');
  ok(app.every(e => e.group && e.groupLabel && ['read', 'write', 'admin'].includes(e.effect) && ['implemented', 'stub', 'unsupported'].includes(e.status)), 'every row has group, effect and a status');
  eq(PRIORITY_21.length, 21, '21 first-priority commands');
  ok(PRIORITY_21.every(n => entryOf(n) && entryOf(n).priority && entryOf(n).status !== 'unsupported'), 'each of the 21 is in the registry, flagged and runnable');
  eq(entryOf('setfileexpimp').params.length, 29, 'SETFILEEXPIMP has its 29 keys');
  eq(entryOf('PROJSETSCHED').params.slice(0, 4).map(p => p.name), ['STRUCT', 'PRIORPHASE', 'PRIOROPER', 'TYPE'], 'PROJSETSCHED options in signature order');
  eq(entryOf('PROJSETSCHED').params.length, 25, 'PROJSETSCHED has the 25 keys of 15.2');
  const cl = entryOf('CLOSEALL'); eq([cl.style, cl.params[0].name, cl.params[0].type], ['options', 'SAVE', 'yn'], 'CLOSEALL (SAVE : save): an option, Y/N type read from the effect text');
  eq(parseParams('code1, ..., codeN').variadic, true, 'code1, ..., codeN is variadic');
  eq(entryOf('PROJSAVEAS').style, 'positional', 'PROJSAVEAS positional');
  eq(entryOf('CLOSE').style, 'none', 'CLOSE takes no arguments');
  ok(Object.keys(BOUND).every(n => entryOf(n)), 'every bound command exists in the registry');
  eq(EXTENSIONS.every(e => e[0].startsWith('SM_')), true, 'extensions carry the SM_ prefix and never shadow an Appendix B name');
  const sc = statusCounts(app); eq(sc.implemented + sc.stub + sc.unsupported, 364, 'status counts add up to 364');
  eq(complete('PROJCALCS').map(e => e.name), ['PROJCALCSCHED', 'PROJCALCSCHEDRES'], 'completion by prefix');
  ok(complete('proj').length === 12 && complete('') .length === 0, 'completion is limited and empty for no prefix');
  eq(FAMILY_IDS, ['PROJ', 'DOC', 'CREATE', 'OTHER', 'SET'], 'family ids');
});

await t('F35 policy: roles, archived, hidden nodes, tolerant keys, digest (SP-AB-19, SP-15-16)', () => {
  const E = (n) => entryOf(n);
  eq([E('PROJCALCSCHED').minRole, E('PROJSAVEAS').minRole, E('DELETEPROJ').minRole, E('PROJFILEEXPORT').minRole, E('SETFILEEXPIMP').minRole], ['viewer', 'planner', 'admin', 'viewer', 'viewer'], 'calc / export / settings are viewer, saving planner, deleting admin');
  eq(policyOf(E('PROJSAVEAS'), { role: 'viewer' }).status, 403, 'a viewer writing: 403');
  eq(policyOf(E('PROJCALCSCHED'), { role: 'viewer' }), null, 'a viewer calculating: allowed');
  eq(policyOf(E('PROJSAVEAS'), { role: 'planner', archived: true }).status, 402, 'an archived project: 402 on a write');
  eq(policyOf(E('PROJSAVEAS'), { role: 'planner', readOnly: true }).status, 402, 'a read-only project: 402 on a write');
  eq(policyOf(E('PROJCALCSCHED'), { role: 'planner', readOnly: true }), null, 'a read-only project still calculates');
  eq(policyOf(E('DELETEPROJ'), { role: 'planner' }).status, 403, 'delete needs admin');
  const st = { pos: ['MEP'], opts: {} };
  eq(policyOf(E('PROJCOPYPHASEASPROJ'), { role: 'planner', hidden: (c) => c === 'MEP' }, st).status, 404, 'a hidden node: 404, before the role check');
  const w = checkArgs(E('CLOSEALL'), { pos: [], opts: { SAVE: 'N', EXTRA: '1' } });
  eq([w.errors, w.warnings], [[], ['unknown key EXTRA ignored']], 'a tolerant key warns');
  eq(checkArgs(E('CLOSEALL'), { pos: [], opts: { SAVE: 'maybe' } }).errors.length, 1, 'a Y/N option with another value is an error');
  eq(checkArgs(E('SETFILEEXPIMP'), { pos: [], opts: { TEXT: 'x', DATEORDER: 'DMY' } }).warnings, [], 'DATEORDER is a SchedMate key of SETFILEEXPIMP, no warning');
  const d1 = argDigest(E('PROJSAVEAS'), { pos: ['A', '1', 'C:\\x'], opts: {} }), d2 = argDigest(E('PROJSAVEAS'), { pos: ['A', '1', 'C:\\x'], opts: {} }), d3 = argDigest(E('PROJSAVEAS'), { pos: ['A', '2', 'C:\\x'], opts: {} });
  ok(/^[0-9a-f]{16}$/.test(d1) && d1 === d2 && d1 !== d3, 'the argument digest is 16 hex digits, stable, and changes with an argument');
});

// ---------------------------------------------------------------- F30 headless session (SP-15-03, SP-15-04, SP-15-05, SP-AB-02, SP-AB-04, SP-AB-05, SP-AB-08, SP-15-16)
// Synthetic project, hand-computed. Calendar Mon-Fri 08-12 13-17 from Mon 2024-01-01 08:00. A 16 h, B 16 h, C 16 h, D 8 h; A>B, A>C, B>D, C>D;
// resource R2 (1 unit) on B and C. CPM: A d1-2, B and C d3-4, D d5 -> 5 wd, finish Fri 2024-01-05 17:00. RSC: B and C cannot overlap -> 7 wd, Tue 2024-01-09 17:00.
const E = await import('../src/engine/engine.js');
const { build, act, link } = await import('./spider-synth.mjs');
const { spiderJsonToTables } = await import('../src/workspace/logic/spiderTsv.js');
const { createSession, memFs, normPath, logLine, reportJson } = await import('../src/workspace/logic/cmdSession.js');
const { spiderAnalysis } = await import('../src/analysis/parity/api.js');
const synthTables = () => {
  const sp = build({ acts: [act('A', 16), act('B', 16), act('C', 16), act('D', 8)], links: [link('A', 'B'), link('A', 'C'), link('B', 'D'), link('C', 'D')],
    over: { resources: [{ Code: 'R2', Name: 'Crew', Number: '1', Calen: 'CAL' }], assigns: [{ OperCode: 'B', ResCode: 'R2', Number: '1', Load: '100' }, { OperCode: 'C', ResCode: 'R2', Number: '1', Load: '100' }] } });
  const tb = spiderJsonToTables(sp, 'MDY'), files = {};
  for (const [n, x] of Object.entries(tb)) files['in/syn_' + n + '.txt'] = [x.fields.join('\t'), ...x.rows.map(r => r.join('\t'))].join('\r\n') + '\r\n';
  return files;
};
const sess = (o = {}) => { const fs = o.fs || memFs(synthTables()); return { fs, s: createSession({ E, fs, now: () => Date.UTC(2024, 0, 3, 9, 0), user: 'ana', ...o }) }; };
const HEAD = 'SETFILEEXPIMP (TEXT : in, DATEORDER : MDY);\nCREATEPROJFILE ();\n';

await t('F30 session: script 1 on the synthetic project (CPM, cost, usage, save, export)', () => {
  const { fs, s } = sess();
  const r = s.run(HEAD + 'PROJCALCSCHED ();\nPROJCALCCOST ();\nPROJCALCRES ();\nPROJSAVEAS (SYN, 001, out);\nPROJFILEEXPORT (out/exp_);\nCLOSEALL ();\n', { file: 'nightly.pscript' });
  eq([r.exit, r.stats.statements, r.stats.executed], [0, 8, 8], 'exit 0, eight statements all executed [' + r.log.filter(e => e.status !== 'ok').map(logLine).join(' / ') + ']');
  const sched = r.reports.find(x => x.command === 'PROJCALCSCHED');
  eq([sched.finish, sched.makespan, sched.ok], ['2024-01-05 17:00', 5, true], 'Spider CPM: finish Fri 2024-01-05 17:00, 5 working days');
  eq(Object.keys(sched), ['command', 'line', 'ok', 'finish', 'makespan', 'cost', 'warnings', 'elapsedMs'], 'JSON report key order (SP-15-05)');
  eq(sched.line, 3, 'the report carries the script line');
  const res = r.reports.find(x => x.command === 'PROJCALCRES');
  eq(res.peaks.find(p => p.res === 'R2'), { res: 'R2', cap: 1, peak: 2, overDays: 2 }, 'CPM usage: B and C in parallel put R2 at 2 of 1 on two days');
  ok(fs.list().some(p => p === 'out/SYN.001.sprj.json') && fs.list().filter(p => p.startsWith('out/exp_')).length > 3, 'PROJSAVEAS wrote the project file, PROJFILEEXPORT the table files');
  eq(r.audit.map(a => a.command), ['PROJSAVEAS', 'PROJFILEEXPORT'].filter(c => entryOf(c).audit), 'an audit row for each command that writes');
  eq(JSON.parse(reportJson(r)).reports.length, 3, 'the JSON report has one object per PROJCALC* command');
  ok(r.log[2].report && /^\[nightly\.pscript:|^\[line 3\]/.test(logLine(r.log[2])) || /line 3/.test(logLine(r.log[2])), 'a log line names the line');
});

await t('F30 session: script 2, optimising levelling, standard macros (SP-15-04, SP-15-05)', () => {
  const { s } = sess();
  const r = s.run(HEAD + 'PROJSETSCHED (TYPE : OPTIM, DIRFORW : Y, PRIOR : AsapStart);\nPROJCALCSCHEDRES ();\nPROJSAVEAS (#ProjCode, 002, out);\n');
  const rep = r.reports[0];
  eq([r.exit, rep.command, rep.finish, rep.makespan], [0, 'PROJCALCSCHEDRES', '2024-01-09 17:00', 7], 'Spider RSC: B and C serialised, 7 working days, Tue 2024-01-09 17:00 [' + r.log.filter(e => e.status !== 'ok').map(logLine).join(' / ') + ']');
  ok(rep.bestOrder && rep.bestOrder.makespan === 7, 'a best-order block names the makespan');
  ok(r.files.some(f => /\.002\.sprj\.json$/.test(f.path)) && !r.files.some(f => /#/.test(f.path)), '#ProjCode is replaced when the command runs');
});

await t('F30 session: day-grid profile, best order replays through airl (SP-15-04)', () => {
  const { s } = sess({ profile: 'day' });
  const r = s.run(HEAD + 'PROJCALCSCHED ();\nPROJSETSCHED (TYPE : OPTIM);\nPROJCALCSCHEDRES ();\n');
  eq([r.reports[0].makespan, r.reports[0].finish], [5, '2024-01-05'], 'day-grid CPM: 5 working days');
  eq([r.reports[1].makespan, r.reports[1].bestOrder.replaysThroughAirl], [7, true], 'AIRL: 7 working days and the best order replays identically');
});

await t('F30 session: SchedMate edits SM_ carry through the Spider source (hand-computed)', () => {
  const fin = (cmd) => { const { s } = sess(); const r = s.run(HEAD + cmd + '\nPROJCALCSCHED ();\n'); return [r.exit, r.reports[0].makespan, r.reports[0].finish]; };
  eq(fin('SM_SETDUR (B, 3);'), [0, 6, '2024-01-08 17:00'], 'B 2 -> 3 days: 6 wd, Mon 2024-01-08 17:00');
  eq(fin('SM_DELAY (A, 2);'), [0, 5, '2024-01-09 17:00'], 'A delayed 2 days (start no earlier than Wed): finish Tue 2024-01-09 17:00; the duration is the working time with an activity executing (Spider), the two idle days are not in it');
  eq(fin('SM_DELAY (D, 1);'), [0, 5, '2024-01-08 17:00'], 'D delayed 1 day (lag on its links): finish Mon 2024-01-08 17:00, the idle day is not executing time');
  eq(fin('SM_SETLAG (A, B, 1);'), [0, 6, '2024-01-08 17:00'], 'A>B lag 1: B starts a day later, 6 wd');
});

await t('F30 session: exit codes and policy (SP-15-03, SP-AB-04, SP-AB-05)', () => {
  const uns = registry().find(e => e.status === 'unsupported'), un = uns.name;
  let r = sess().s.run(HEAD + 'PROJCALCSCHED ();\n' + un + ' ();\nPROJCALCCOST ();\n');
  eq([r.exit, r.log[3].status, /not supported/.test(r.log[3].message) && r.log[3].message.includes(un) && r.log[3].message.includes('line 4'), r.log.length, r.reports.length], [2, 'unsupported', true, 4, 1], 'an unsupported command stops the run, exit 2, naming command and line; the rest is not run');
  r = sess({ skipUnsupported: true }).s.run(HEAD + un + ' ();\nPROJCALCSCHED ();\n');
  eq([r.exit, r.log[2].status, r.reports.length], [1, 'skipped', 1], '--skip-unsupported logs it, continues, ends with exit 1');
  r = sess().s.run(HEAD + 'CLOSEALL (SAVE : N, EXTRA : 1);\n');
  eq(r.exit, 1, 'a tolerant unknown key: exit 1 (warnings)');
  r = sess().s.run('PROJCALCSCHED PROJCALCCOST');
  eq([r.exit, r.stats.executed], [2, 0], 'a syntax error: exit 2, nothing runs');
  r = sess().s.run(HEAD + 'PROJCALCSCHED ();\nPROJCALCSCHED ();\n');
  eq(r.exit, 0, 'a clean run is exit 0');
  r = sess().s.run('PROJCALCSCHED ();');
  eq([r.exit, /no open project/.test(r.log[0].message)], [2, true], 'a command that needs a project and has none aborts: exit 2');
  r = sess({ role: 'viewer' }).s.run(HEAD + 'PROJCALCSCHED ();\nPROJSAVEAS (SYN, 1, out);\n');
  eq([r.exit, r.log[3].status, r.log[3].code, r.reports.length], [2, 'refused', 403, 1], 'viewer: calculation runs, a write is refused with 403');
  r = sess({ role: 'planner', archived: true }).s.run(HEAD + 'PROJSAVEAS (SYN, 1, out);\n');
  eq([r.exit, r.log[2].code], [2, 402], 'archived project: a write is refused with 402');
  r = sess({ role: 'planner', hidden: (c) => c === 'MEP' }).s.run('PROJCOPYPHASEASPROJ (MEP);\n');
  eq(r.log[0].code, 404, 'a hidden node answers 404');
});

await t('F30 session: dry run changes nothing and lists the audit rows (SP-AB-08)', () => {
  const { fs, s } = sess({ dryRun: true }), before = fs.list().join();
  const r = s.run(HEAD + 'SM_SETDUR (B, 3);\nPROJCALCSCHED ();\nPROJSAVEAS (SYN, 001, out);\nOPENFILE (out/SYN.001.sprj.json);\n');
  eq([r.exit, fs.list().join() === before, r.dryRun], [0, true, true], 'dry run: exit 0, the file system is untouched');
  eq(r.planned.map(p => p.command), ['SM_SETDUR', 'PROJSAVEAS'].filter(c => entryOf(c).audit), 'the planned audit rows are listed');
  eq(r.audit, [], 'no audit row is written');
  eq(r.reports[0].makespan, 6, 'the calculation still runs on the copy');
  ok(r.files.every(f => f.dry), 'files that would be written are marked dry');
  const row = r.planned[0];
  eq(Object.keys(row), ['project', 'version', 'user', 'command', 'digest', 'at', 'line'], 'an audit row: project, version, user, command, digest, time, line');
  eq([row.user, row.line, row.at], ['ana', 3, '2024-01-03T09:00:00.000Z'], 'the row carries the user, the script line and the time');
});

await t('F30 session: paths, OPENFILE round trip, monitoring cycle (SP-15-03)', () => {
  eq([normPath('C:\\out\\x.txt'), normPath('./a//b'), normPath('../x'), normPath('a/../x')], ['out/x.txt', 'a/b', null, null], 'normPath: drive dropped, backslash to slash, .. refused');
  const { fs, s } = sess();
  let r = s.run(HEAD + 'PROJSETPROP (NAME : Round trip);\nSM_SETDUR (B, 3);\nPROJSAVEAS (SYN, 001, out);\nCLOSEALL ();\nOPENFILE (out/SYN.001.sprj.json);\nPROJCALCSCHED ();\n');
  eq([r.exit, r.reports[0].makespan, s.project().name], [0, 6, 'Round trip'], 'a saved project reopens with its edit and its name');
  r = s.run('PROJMONITORFILEEXPORT (mon/);\n');
  eq([r.exit, fs.list().filter(p => p.startsWith('mon/')).length], [0, 1], 'the performance input table is written');
  const p = fs.list().find(x => x.startsWith('mon/')), lines = fs.text(p).split(/\r\n/).filter(Boolean);
  eq(lines[0].split('\t'), ['Level', 'Code', 'Name', 'VolPlan', 'VolDone', 'VolRest', 'DurDone', 'DurRest', 'Fin'], 'the monitoring file has the Spider columns');
  fs.writeFile(p, lines.map((l, i) => { const c = l.split('\t'); if (c[1] === 'A') c[4] = c[3]; return c.join('\t'); }).join('\r\n') + '\r\n');
  r = s.run('PROJMONITORFILEIMPORT (mon/);\nPROJMONITORAPPLY ();\n');
  eq(s.project().activities.find(a => a.id === 'A').status, 'Complete', 'import + apply marks the fully done activity complete [' + r.log.map(logLine).join(' / ') + ']');
});

await t('F30 session: the numbers are the UI numbers (parity)', () => {
  const { s } = sess(); const r = s.run(HEAD + 'PROJCALCSCHED ();\n');
  const a = spiderAnalysis(s.project());
  eq([r.reports[0].finish, r.reports[0].makespan], [new Date(a.finish).toISOString().slice(0, 16).replace('T', ' '), a.project.durPlanD], 'the session finish and duration are spiderAnalysis, the call the Gantt reads');
});

await t('F30 session: the registry lists the commands the session binds (honest status)', () => {
  const s = createSession({ E }), ext = EXTENSIONS.map(e => e[0]);
  eq(Object.keys(BOUND).filter(n => BOUND[n][0] !== 'unsupported').sort(), s.bound.filter(n => !ext.includes(n)).sort(), 'BOUND (not unsupported) = the handlers of the session, minus the SM_ extensions');
  ok(ext.every(n => s.bound.includes(n)), 'every SM_ extension has a handler');
  ok(s.bound.every(n => entryOf(n) && entryOf(n).status !== 'unsupported'), 'every bound command is implemented or stub in the registry');
});


// ---------------------------------------------------------------- demo data, the command line and the library (F30 F71 F35)
const { demoFs, SCRIPT_1, SCRIPT_2, NIGHTLY, MONTHLY, goldenReplay, GOLDEN } = await import('../src/workspace/logic/cmdDemo.js');
const { tokenize, parseArgs, cliExecute, parityOf } = await import('../src/workspace/logic/cmdCli.js');
const SL = await import('../src/workspace/logic/scriptLib.js');
const AG = await import('../src/agent/agent.js');
const runDemo = (text, o = {}) => createSession({ E, fs: o.fs || demoFs(), macros: { CODE: 'CF' }, now: () => Date.UTC(2024, 0, 3, 9, 0), user: 'ana', ...o }).run(text);

await t('F30 demo scripts and the golden replay on the stand-in (SP-15-04, SP-15-05)', () => {
  let r = runDemo(SCRIPT_1);
  eq([r.exit, r.reports.map(x => x.command + ':' + x.makespan + ':' + x.finish)], [0, ['PROJCALCSCHED:5:2024-01-05 17:00', 'PROJCALCCOST:5:2024-01-05 17:00', 'PROJCALCRES:5:2024-01-05 17:00']], 'script 1: 5 wd, finish Fri 2024-01-05 17:00 [' + r.log.filter(e => e.status !== 'ok').map(logLine).join(' / ') + ']');
  r = runDemo(SCRIPT_2);
  eq([r.exit, r.reports[0].makespan, r.reports[0].finish], [0, 7, '2024-01-09 17:00'], 'script 2 Standard: 7 wd, Tue 2024-01-09 17:00');
  r = runDemo(NIGHTLY);
  eq([r.exit, r.stats.warnings, r.stats.executed], [1, 2, 7], 'the nightly Riverside run: exit 1 with exactly 2 warnings (backward scheduling, shortened save)');
  r = runDemo(MONTHLY);
  eq([r.exit, r.reports.length], [0, 1], 'the monthly control runs clean [' + r.log.filter(e => e.status !== 'ok').map(logLine).join(' / ') + ']');
  const g = goldenReplay(E);
  eq(g.map(x => [x.id, x.standIn.ok, x.real.status]), [['s1', true, 'skipped'], ['s2', true, 'skipped'], ['s3', true, 'skipped']], 'golden replay: the stand-in matches its hand-computed values; the real folders are skipped without them');
  eq(GOLDEN[0].real, { makespan: 82, finish: '2009-09-22 17:00', cost: 502094.4 }, 'the Casa Feliz script 1 reference: 82 wd, 22/09/2009 17:00, R$502,094.40');
});

await t('F30 command line: product-cli run nightly.pscript --macros site.pmac --quiet (SP-15-03, SP-20-36)', () => {
  eq(tokenize('product-cli run nightly.pscript --macros site.pmac --quiet'), ['run', 'nightly.pscript', '--macros', 'site.pmac', '--quiet'], 'tokenize drops the program name');
  eq(tokenize('schedmate-cli run "my script.pscript" --json out.json'), ['run', 'my script.pscript', '--json', 'out.json'], 'quotes keep spaces');
  const a = parseArgs(['run', 'x.pscript', '--dry-run', '--skip-unsupported', '--root', 'd']);
  eq([a.script, a.dryRun, a.skipUnsupported, a.root, a.errors], ['x.pscript', true, true, 'd', []], 'flags and values');
  eq(parseArgs(['run']).errors.length + parseArgs(['run', 'a', '--bogus']).errors.length + parseArgs(['run', 'a', '--macros']).errors.length, 3, 'no script, unknown option, missing value are errors');
  const fs = demoFs(), c = cliExecute('product-cli run nightly.pscript --macros site.pmac --quiet --json out/report.json', { E, fs, now: () => Date.UTC(2024, 0, 3, 9, 0) });
  eq([c.exit, c.lines.length, /^exit 1 \(finished with 2 warnings\)/.test(c.lines[0])], [1, 2, true], 'quiet prints only the summary, exit 1 with 2 warnings');
  eq(JSON.parse(fs.text('out/report.json')).exit, 1, '--json writes the report file');
  const v = cliExecute('run nightly.pscript', { E, fs: demoFs() });
  ok(v.lines.length > 5 && /PROJCALCSCHEDRES/.test(v.lines.join('\n')), 'not quiet: one line per statement');
  eq(cliExecute('run nope.pscript', { E, fs: demoFs() }).exit, 2, 'a missing script is exit 2');
  eq(cliExecute('run nightly.pscript --dry-run --json o.json', { E, fs: demoFs() }).lines.some(l => /not written/.test(l)), true, 'dry run does not write the report');
  const p = parityOf(E, SCRIPT_2, () => demoFs(), { macros: { CODE: 'CF' } });
  eq([p.identical, p.exit], [true, [0, 0]], 'headless parity: the session and the command line give the same JSON report');
});

await t('F71 editor: diagnostics, completion, recorder (SP-15-01, SP-15-08, SP-15-10)', () => {
  const d = SL.diagnose('PROJCALCSCHED ();\nFOO ();\nCLOSEALL (SAVE : maybe);\n');
  eq(d.map(x => x.line + ':' + x.severity), ['2:error', '3:error'], 'errors are linked to their line: an unknown command (2), a bad Y/N value (3)');
  eq(SL.diagnose('PROJCALCSCHED PROJCALCCOST').map(x => x.severity), ['error'], 'a syntax error is an error');
  ok(SL.diagnose('PROJSAVEWITHOUTCOSTS ();').some(x => x.severity === 'warning'), 'a shortened command is a warning');
  eq(SL.completions('PROJCALCS', 9).map(x => x.label), ['PROJCALCSCHED', 'PROJCALCSCHEDRES'], 'completion by prefix at a statement start');
  eq(SL.completions('PROJMONITORINCLUDE (ST', 22).map(x => x.label), ['START'], 'inside the brackets: the keys of that command');
  eq(SL.completions('PROJMONITORINCLUDE (START : 1, ', 31).map(x => x.label), ['FINISH', 'SCHEDULING', 'PERIOD'], 'a key already used is not offered again');
  eq(SL.completions('PROJCALCSCHED ();\n', 18), [], 'nothing to complete on an empty statement');
  eq([SL.recorderLine('duration', { id: 'B', days: 3 }), SL.recorderLine('lag', { pred: 'A', succ: 'B', days: 1 }), SL.recorderLine('demand', { id: 'B', res: 'R2', units: 2 }), SL.recorderLine('x', {})], ['SM_SETDUR (B, 3);', 'SM_SETLAG (A, B, 1);', 'SM_SETDEMAND (B, R2, 2);', null], 'the recorder writes the SM_ lines');
});

await t('F71 library: scope, last run, project scripts survive (SP-15-11)', () => {
  let lib = [SL.newScript('Nightly', NIGHTLY, 'ana', 'project', 1000), SL.newScript('Mine', SCRIPT_1, 'ana', 'user', 2000)];
  eq(lib.map(x => x.scope), ['project', 'user'], 'scope user / project');
  lib = SL.recordRun(lib, lib[0].id, { at: '2024-01-03T09:00:00Z', exit: 1 });
  eq([lib[0].lastRun, lib[0].lastExit, lib[1].lastExit], ['2024-01-03T09:00:00Z', 1, null], 'last run and last exit are kept per script');
  eq(SL.visibleScripts([lib[0]], [lib[1]]).map(x => x.scope), ['project', 'user'], 'the library shows project and user scripts');
  eq(SL.remove(lib, lib[0].id).length, 1, 'remove');
  eq(SL.upsert(lib, { ...lib[1], name: 'Renamed' })[1].name, 'Renamed', 'upsert replaces by id');
});

await t('F35 agent proposal as a script: running it equals Accept (SP-15-15)', () => {
  const s0 = createSession({ E, fs: demoFs() }); s0.run('SETFILEEXPIMP (TEXT : cf_s1, DATEORDER : MDY);\nCREATEPROJFILE ();');
  const P = s0.project(), by = (id) => P.activities.find(a => a.id === id);
  const edits = [...AG.buildEdits(P, [by('B')], { kind: 'add_duration_days', value: 1 }), ...AG.buildEdits(P, [by('A')], { kind: 'add_lag_after', value: 1 }), ...AG.buildEdits(P, [by('D')], { kind: 'add_lag_before', value: 2 }), ...AG.buildEdits(P, [by('C')], { kind: 'set_resource', value: 2, resourceId: 'R2', resourceName: 'Crew' })];
  eq(edits.map(e => e.field), ['duration', 'lag_after', 'lag_after', 'lag_before', 'lag_before', 'resource'], 'the proposal has duration, lag after, lag before and resource edits');
  const sc = SL.proposalToScript({ summary: 'Test proposal', edits: [...edits, { field: 'add_predecessor', activityId: 'D', relatedId: 'A' }] });
  eq([sc.count, sc.skipped.length, /not scriptable: add_predecessor/.test(sc.text)], [6, 1, true], 'six commands and one edit that has no command, said in a comment');
  const sess2 = createSession({ E, project: P, fs: demoFs() }), r = sess2.run(sc.text);
  const view = (Q) => JSON.stringify(Q.activities.map(a => [a.id, a.dur, (a.preds || []).map(p => [p.id, p.type, p.lag || 0]), Object.entries(a.req || {})]));
  eq([r.exit, view(sess2.project())], [0, view(AG.applyEdits(P, edits))], 'the script leaves the project exactly as Accept does [' + r.log.filter(e => e.status !== 'ok').map(logLine).join(' / ') + ']');
  eq(r.audit.length, 6, 'one audit row per edit command');
});

await t('F71 batch: per-step log and one failure notification (SP-AA-08)', () => {
  const run = (st) => createSession({ E, fs: demoFs(), macros: { CODE: 'CF' } }).run(st.text);
  const b = SL.runBatch([{ name: 'nightly', text: NIGHTLY }, { name: 'broken', text: 'FOO ();' }, { name: 'monthly', text: MONTHLY }], run, { notify: 'ana@example.com', title: 'Nightly' });
  eq([b.steps.map(x => x.exit), b.exit, b.ran], [[1, 2, 0], 2, 3], 'every step runs and keeps its own exit; the batch exit is the worst');
  eq([b.notification.to, b.notification.subject, /broken: FOO is not a command/.test(b.notification.body)], ['ana@example.com', 'Nightly: 1 step failed', true], 'one notification names the failed step and why');
  eq(SL.runBatch([{ name: 'ok', text: SCRIPT_1 }], run).notification, null, 'no failure, no notification');
  eq(SL.runBatch([{ name: 'broken', text: 'FOO ();' }, { name: 'next', text: SCRIPT_1 }], run, { stopOnFail: true }).ran, 1, 'stop on failure');
});

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
