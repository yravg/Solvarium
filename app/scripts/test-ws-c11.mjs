// Cluster c11 (automation, platform, portfolio): the pure logic behind F30 F35 F71 F74 F75.
// Hand-computed expectations on small synthetic projects (scripts/spider-synth.mjs, 2024-01-01 is a Monday). No client data.
// The House A golden gate reads real table folders from AIRL_SPIDER_DIR (keys cf-s1 / cf-s2 in fixtures.local.json) and SKIPS without them.
//
// Usage: npm run test:ws-c11
import '../src/i18n/ws/register.js';
import { parseScript, parseMacroFile, parseMacroTable, expandStd, highlightLine, scriptText, stripComment } from '../src/workspace/logic/cmdScript.js';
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
  const s = createSession({ E }), ext = EXTENSIONS.filter(e => e[3] !== 'unsupported').map(e => e[0]);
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
  eq([r.exit, r.stats.warnings, r.stats.executed], [1, 2, 7], 'the nightly Riverside run: exit 1 with exactly 2 warnings (backward scheduling, shortened cost setting)');
  r = runDemo(MONTHLY);
  eq([r.exit, r.reports.length], [0, 1], 'the monthly control runs clean [' + r.log.filter(e => e.status !== 'ok').map(logLine).join(' / ') + ']');
  const g = goldenReplay(E);
  eq(g.map(x => [x.id, x.standIn.ok, x.real.status]), [['s1', true, 'skipped'], ['s2', true, 'skipped'], ['s3', true, 'skipped']], 'golden replay: the stand-in matches its hand-computed values; the real folders are skipped without them');
  eq(GOLDEN[0].real, { makespan: 82, finish: '2009-09-22 17:00', cost: 502094.4 }, 'the House A script 1 reference: 82 wd, 22/09/2009 17:00, R$502,094.40');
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
  const p2 = parityOf(E, 'SM_SETDUR (A, 2);\nPROJCALCSCHED ();', () => demoFs(), { project: E.buildDragFig1(), startDate: '2024-01-01' });
  eq([p2.identical, p2.exit, p2.reports], [true, [0, 0], [1, 1]], 'parity on an open project: the same script on the same project gives the same report through both doors');
});

await t('F71 editor: diagnostics, completion, recorder (SP-15-01, SP-15-08, SP-15-10)', () => {
  const d = SL.diagnose('PROJCALCSCHED ();\nFOO ();\nCLOSEALL (SAVE : maybe);\n');
  eq(d.map(x => x.line + ':' + x.severity), ['2:error', '3:error'], 'errors are linked to their line: an unknown command (2), a bad Y/N value (3)');
  eq(SL.diagnose('PROJCALCSCHED PROJCALCCOST').map(x => x.severity), ['error'], 'a syntax error is an error');
  ok(SL.diagnose('SETCOPYPROJ (CMULT : 2);').some(x => x.severity === 'warning'), 'a shortened command is a warning');
  eq(SL.completions('PROJCALCS', 9).map(x => x.label), ['PROJCALCSCHED', 'PROJCALCSCHEDRES'], 'completion by prefix at a statement start');
  eq(SL.completions('PROJMONITORINCLUDE (ST', 22).map(x => x.label), ['START'], 'inside the brackets: the keys of that command');
  eq(SL.completions('PROJMONITORINCLUDE (START : 1, ', 31).map(x => x.label), ['FINISH', 'SCHEDULING', 'PERIOD'], 'a key already used is not offered again');
  eq(SL.completions('PROJCALCSCHED ();\n', 18), [], 'nothing to complete on an empty statement');
  { // syntax highlighting: the command at a statement start, comments, strings, macros and #include
    const hl = SL.highlightLines('PROJCALCSCHED (<<CODE>>, "a;b"); // x\n#include "m.pmac"\nSETFILEEXPIMP (TEXT : cf);');
    eq(hl[0].map(s => [s.c, s.x]), [['k', 'PROJCALCSCHED'], ['', ' ('], ['m', '<<CODE>>'], ['', ', '], ['s', '"a;b"'], ['', '); '], ['c', '// x']], 'command, macro, string and comment are separate spans');
    eq([hl[1][0].c, hl[2][0].c, hl[2].map(s => s.x).join('')], ['m', 'k', 'SETFILEEXPIMP (TEXT : cf);'], '#include is a macro-coloured line; the next statement starts with its command; the spans join back into the line');
    eq(SL.highlightLines('A;\n\nB;').length, 3, 'one entry per line, empty lines kept');
    const cm = SL.completions('PROJCALCSCHED', 13)[0]; ok(cm && /PROJCALCSCHED/.test(cm.detail) && cm.effect != null && cm.desc, 'a command completion carries the signature, the description and the effect');
  }
  { // the Record toggle: the difference between the schedule before and after the user's edit, as SM_ lines, in activity order
    const A = (id, dur, preds = [], req = {}) => ({ id, dur, preds, req });
    const b = { activities: [A('A', 2), A('B', 3, [{ id: 'A', type: 'FS', lag: 0 }], { R1: 1 }), A('C', 4, [{ id: 'B', type: 'FS', lag: 1 }])] };
    const a = { activities: [A('A', 2), A('B', 5, [{ id: 'A', type: 'FS', lag: 2 }], { R1: 3 }), A('C', 4, [{ id: 'B', type: 'FS', lag: 1 }])] };
    eq(SL.diffToLines(b, a), { lines: ['SM_SETDUR (B, 5);', 'SM_SETLAG (A, B, 2);', 'SM_SETDEMAND (B, R1, 3);'], skipped: 0 }, 'a duration, a lag and a demand edit become three lines');
    eq(SL.diffRows(b, a).rows, [{ kind: 'duration', id: 'B', before: 3, after: 5 }, { kind: 'lag', id: 'B', pred: 'A', before: 0, after: 2 }, { kind: 'demand', id: 'B', res: 'R1', before: 1, after: 3 }], 'the before / after rows of the same edits (the proposal card)');
    eq(SL.diffToLines(b, b), { lines: [], skipped: 0 }, 'no edit, no line');
    const c = { activities: [...b.activities, A('D', 1)] }, d2 = { activities: b.activities.filter(x => x.id !== 'C') };
    eq([SL.diffToLines(b, c).skipped, SL.diffToLines(b, d2).skipped], [1, 1], 'an added or removed activity has no command and is counted as skipped');
    eq(SL.diffToLines(b, { activities: [A('A', 2), A('B', 3, [{ id: 'A', type: 'FS', lag: 0 }], { R1: 1, R2: 2 }), A('C', 4, [{ id: 'B', type: 'FS', lag: 1 }])] }).lines, ['SM_SETDEMAND (B, R2, 2);'], 'a new demand line');
  }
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

// ---------------------------------------------------------------- F75 portfolio (SP-17-22, SP-16-05, SP-11-26, SP-16-06, SP-AB-17)
const PF = await import('../src/workspace/logic/portfolio.js');
const PD = await import('../src/workspace/logic/portfolioDemo.js');
// fig1: A3 B5 C2 D4 (B after A, C after B, D SS after B) on a continuous calendar: A 0-3, B 3-8, C 8-10, D 3-7 -> 10 days; four laborers on every activity
const fig = (start = '2024-01-01') => { const p = E.buildDragFig1(); p.resources = [{ id: 'LAB', name: 'Laborers', cap: 8, rate: 100 }]; p.activities = p.activities.map(a => ({ ...a, req: { LAB: 4 } })); return { ...p, startDate: start }; };

await t('F75 member read: dates, cost, load, health (SP-17-22)', () => {
  const f = PF.readFacts(E, fig(), { id: 'x', name: 'X', version: 'Update 2', progress: 50 });
  eq([f.status, f.start, f.finish, f.makespan], ['ok', '2024-01-01', '2024-01-10', 10], 'start Mon 1 Jan, 10 days, last day 10 Jan');
  eq(f.load.LAB, { name: 'Laborers', total: 56, peak: 8, cap: 8, from: '2024-01-01', to: '2024-01-10', float: 0 }, 'laborer days: A 12 + B 20 + C 8 + D 16 = 56, peak 8 of 8');
  eq([f.health, f.overloads, f.cost, f.dataDate, f.version], ['good', 0, 102400, '2024-01-01', 'Update 2'], 'no overload = good; cost = 10 days x 10,000 + idle laborers 24 unit-days x 100 (usage 4,4,4,8,8,8,8,4,4,4 against peak 8); data date = start');
  const failed = PF.readMember(E, { id: 'y', name: 'Y', version: 'Update 9' }, () => { throw new Error('file damaged'); });
  eq([failed.status, failed.error, failed.version], ['failed', 'file damaged', 'Update 9'], 'a read that fails is a row, not a crash');
});

await t('F75 PBS: any depth, cycles refused, roll-up (SP-16-05)', () => {
  let p = PF.newProgramme('P');
  for (let i = 0; i < 3000; i++) p = PF.addNode(p, { id: 'n' + i, name: 'N' + i, parent: i ? 'n' + (i - 1) : null }).prog;
  eq([p.pbs.length, PF.depthOf(p, 'n2999')], [3000, 2999], '3000 nested levels, no cap');
  eq(PF.pbsRows(p).length, 3000, 'rows walk the whole chain without recursion');
  eq(PF.moveNode(p, 'n0', 'n2999').ok, false, 'a node cannot move under its own descendant');
  eq(PF.addNode(p, { id: 'z', name: 'Z', parent: 'nope' }).ok, false, 'unknown parent refused');
  let q = PF.newProgramme('Q'); q = PF.addNode(q, { id: 'a', name: 'A', parent: null }).prog;
  q.members = [{ id: 'x', name: 'X' }, { id: 'y', name: 'Y' }]; q = PF.assignMember(q, 'x', 'a').prog; q = PF.assignMember(q, 'y', 'a').prog;
  const facts = { x: PF.readFacts(E, fig(), { id: 'x', name: 'X' }), y: { status: 'failed', error: 'e' } };
  const rows = PF.pbsRows(q, facts);
  eq(rows.map(r => [r.kind, r.id, r.depth]), [['node', 'a', 0], ['member', 'x', 1], ['member', 'y', 1]], 'node, then its members');
  eq(rows[0].roll, { members: 2, failed: 1, cost: 102400, start: '2024-01-01', finish: '2024-01-10' }, 'the node rolls up what could be read and counts the failed member');
});

await t('F75 cross-project links and shared levelling (SP-11-26, SP-16-06)', () => {
  let p = PF.newProgramme('P'); p.members = [{ id: 'x', name: 'X' }, { id: 'y', name: 'Y' }];
  const facts = { x: PF.readFacts(E, fig(), { id: 'x' }), y: PF.readFacts(E, fig(), { id: 'y' }) };
  const fs = PF.addLink(p, { from: { member: 'x', activity: 'C' }, to: { member: 'y', activity: 'A' }, type: 'FS', lag: 2 }, facts);
  eq(fs.ok, true, 'link accepted');
  eq(PF.programmeDates(fs.prog, facts).dates.y, { offset: 12, start: '2024-01-13', finish: '2024-01-22' }, 'FS+2: C of X finishes at day 10, A of Y may start at day 12');
  eq(PF.addLink(fs.prog, { from: { member: 'y', activity: 'A' }, to: { member: 'x', activity: 'A' } }, facts).ok, false, 'the reverse link would close a loop');
  eq(PF.addLink(p, { from: { member: 'x', activity: 'C' }, to: { member: 'x', activity: 'A' } }).ok, false, 'a link joins two different projects');
  eq(PF.addLink(p, { from: { member: 'x', activity: 'C' }, to: { member: 'y', activity: 'ZZ' } }, facts).ok, false, 'an unknown activity is refused');
  const ff = PF.addLink(p, { from: { member: 'x', activity: 'C' }, to: { member: 'y', activity: 'A' }, type: 'FF', lag: 0 }, facts).prog;
  eq(PF.programmeDates(ff, facts).dates.y.offset, 7, 'FF: C of X finishes day 10, A of Y (3 days) must finish day 10 so it starts day 7');
  const ss = PF.addLink(p, { from: { member: 'x', activity: 'B' }, to: { member: 'y', activity: 'B' }, type: 'SS', lag: -1 }, facts).prog;
  eq(PF.programmeDates(ss, facts).dates.y.offset, 0, 'a link never pulls a member earlier than its own start');
  // shared pool: X profile [4,4,4,8,8,8,8,4,4,4]; Y (priority 2) needs 4 where X <= 4 and 8 only after X is done: earliest offset 7
  const sh = { ...p, priority: { x: 1, y: 2 }, sharedLevelling: true };
  const lv = PF.sharedLevel(sh, facts);
  eq(lv.placements.map(x => [x.member, x.offset, x.delay]), [['x', 0, 0], ['y', 7, 7]], 'the higher priority keeps its dates, the other waits 7 days');
  eq([lv.over, lv.dates.y.finish], [0, '2024-01-17'], 'no day over the pool capacity; Y finishes 17 Jan');
  eq(PF.sharedLevel({ ...sh, priority: { x: 2, y: 1 } }, facts).placements.map(x => [x.member, x.offset]), [['y', 0], ['x', 7]], 'priority decides who waits');
  eq(PF.sharedLevel({ ...fs.prog, priority: { x: 1, y: 2 } }, facts).placements.map(x => [x.member, x.offset, x.delay]), [['x', 0, 0], ['y', 12, 0]], 'a link that already pushes Y past the conflict leaves nothing to level');
  eq(PF.ganttRows({ ...sh, sharedLevelling: false }, facts).map(r => r.offset), [0, 0], 'toggle off: both on their own dates');
  eq(PF.ganttRows(sh, facts).map(r => r.offset), [0, 7], 'toggle on: Y moved');
});

await t('F75 dashboard, report, portfolio commands (SP-AB-17)', () => {
  const load = PD.demoLoader(E), prog = PD.demoProgramme();
  const facts = Object.fromEntries(prog.members.map(m => [m.id, PF.readMember(E, m, load)]));
  eq(Object.values(facts).map(f => f.status), ['ok', 'ok', 'ok', 'failed'], 'the Riverside programme: three read, one failed read');
  eq([facts.depot.makespan, facts.depot.cost, facts.depot.finish], [129, 1122350, '2024-11-20'], 'Depot: 129 days, 1,122,350, last day 20 Nov 2024');
  const d = PF.dashboard(prog, facts);
  eq([d.read, d.failed, d.members, d.rows.map(r => r.status)], [3, 1, 4, ['ok', 'ok', 'ok', 'failed']], 'the failed row stays in the tiles');
  eq(d.cost.sum, facts.depot.cost + facts.road.cost + facts.land.cost, 'cost = the three read members');
  ok(d.cost.from.every(c => c.version && c.dataDate), 'every figure cites version and data date');
  eq(d.rows[3], { id: 'util', name: 'Riverside Utilities', status: 'failed', version: 'Update 4', dataDate: '2024-10-01', error: 'version file Update 4 could not be read (checksum mismatch)' }, 'failed read: version and data date kept, no figure');
  eq(PF.dashboard(prog, facts).load.LAB.from.length, 3, 'laborer load cites the three members that read it (Depot, Road works, Landscape each declare LAB)');
  const g = PF.ganttRows(prog, facts);
  eq(g.map(r => r.id), ['depot', 'road', 'land', 'util'], 'rows follow priority, unranked last');
  eq([g[2].start, g[2].finish, g[2].offset], ['2024-11-21', '2024-12-05', 17], 'the link Depot handover -> Landscape start pushes Landscape 17 days: 21 Nov to 5 Dec');
  eq(g[0].milestones.map(m => [m.id, m.date]).slice(-1), [['A30', '2024-11-21']], 'a milestone marker is a zero-duration activity at its date');
  const csv = PF.reportCsv(PF.reportRows(prog, facts)).split('\r\n');
  eq(csv[0], PF.CSV_HEAD.join(','), 'CSV header');
  eq(csv.length, 6, 'header + 4 rows + trailing line');
  ok(/failed read/.test(csv[4]) && /could not be read/.test(csv[4]), 'the failed-read row is in the CSV with its reason');
  eq(PF.reportCsv([{ member: 'Road, "A"', pbs: '', version: '', dataDate: '', start: '', finish: '', health: '', cost: '', progress: '', priority: '', note: '' }]).split('\r\n')[1].slice(0, 13), '"Road, ""A"""', 'CSV quoting');
  ok(/<table>/.test(PF.reportHtml(prog, facts)) && /A4/.test(PF.reportHtml(prog, facts)), 'the PDF page is print-ready HTML');
  eq(PF.consolidate([facts.depot, { status: 'failed' }]).failed, 1, 'consolidate counts failed');
});

await t('F75 health score, trend, rounds, top risk on every row (SP-17-22, SP-16-06)', () => {
  const f = PF.readFacts(E, fig(), { id: 'x', name: 'X', prevScore: 60, rounds: [2, 3] });
  eq([f.score, f.level, f.topRisk.no], [67.9, 'L3', 1], 'score = the scorecard composite of the member (fig1: 67.9, L3); top risk = the first failing headline check (#1 logic)');
  ok(/D/.test(f.topRisk.text) && /1\/4/.test(f.topRisk.text), 'the top risk names the activity and the count: ' + f.topRisk.text);
  eq([f.trend, f.rounds], [7.9, [2, 3]], 'trend = score minus the previous update score; rounds as recorded');
  eq(PF.readFacts(E, fig(), { id: 'x' }).trend, null, 'no earlier update: no trend');
  let p = PF.newProgramme('P'); p.members = [{ id: 'x', name: 'X', prevScore: 60, rounds: [2, 3] }, { id: 'y', name: 'Y', rounds: [1, 2] }];
  const facts = { x: PF.readMember(E, p.members[0], () => fig()), y: { status: 'failed', error: 'e' } };
  const g = PF.ganttRows(p, facts);
  eq([g[0].score, g[0].level, g[0].trend, g[0].rounds, g[0].topRisk.no], [67.9, 'L3', 7.9, [2, 3], 1], 'Gantt row carries score, level, trend, rounds, top risk');
  const rows = PF.reportRows(p, facts);
  eq(rows[0].score, '67.9 L3', 'report score cell'); eq(rows[0].rounds, '2 / 3', 'report rounds cell'); eq(rows[0].trend, '+7.9', 'report trend cell');
  ok(/logic/i.test(rows[0].topRisk), 'report top risk cell');
  ok(rows[0].nextMs !== undefined, 'report next milestone cell');
  ok(['Score', 'Trend', 'Rounds', 'Top risk', 'Next milestone'].every(h => PF.CSV_HEAD.includes(h)), 'CSV header carries score, trend, rounds, top risk, next milestone');
  eq(PF.reportCsv(rows).split('\r\n')[0], PF.CSV_HEAD.join(','), 'CSV header = CSV_HEAD');
  const sum = PF.programmeScore(p, facts);
  eq([sum.score, sum.level, sum.rounds, sum.read, sum.failed], [67.9, 'L3', [2, 3], 1, 1], 'programme line: mean score of the read members, rounds summed over members read');
});

await t('F75 link kind scheduled vs carried and TF (SP-16-05)', () => {
  let p = PF.newProgramme('P'); p.members = [{ id: 'x', name: 'X' }, { id: 'y', name: 'Y' }];
  const facts = { x: PF.readFacts(E, fig(), { id: 'x' }), y: PF.readFacts(E, fig(), { id: 'y' }) };
  const sc = PF.addLink(p, { from: { member: 'x', activity: 'C' }, to: { member: 'y', activity: 'A' }, type: 'FS', lag: 2 }, facts).prog;
  eq(sc.links[0].kind, 'scheduled', 'default kind = scheduled');
  const ca = PF.addLink(p, { from: { member: 'x', activity: 'C' }, to: { member: 'y', activity: 'A' }, type: 'FS', lag: 2, kind: 'carried' }, facts).prog;
  eq(ca.links[0].kind, 'carried', 'carried kind kept');
  eq(PF.addLink(p, { from: { member: 'x', activity: 'C' }, to: { member: 'y', activity: 'A' }, kind: 'bogus' }, facts).ok, false, 'unknown kind refused');
  eq(PF.programmeDates(sc, facts).dates.y.offset, 12, 'scheduled link moves the target (+12)');
  eq(PF.programmeDates(ca, facts).dates.y.offset, 0, 'carried link is kept, not calculated: the target does not move');
  const rev = PF.addLink(ca, { from: { member: 'y', activity: 'A' }, to: { member: 'x', activity: 'A' }, kind: 'carried' }, facts);
  eq(rev.ok, true, 'a carried link never closes a scheduling loop');
  eq(PF.linkRows(sc, facts).map(r => [r.kind, r.offset, r.tf, r.drives]), [['scheduled', 12, 0, true]], 'scheduled link: needed offset 12, TF 0 d, drives the target');
  eq(PF.linkRows(ca, facts).map(r => [r.kind, r.offset, r.tf, r.drives]), [['carried', 12, -12, false]], 'carried link: would need 12, the target is at 0 so TF = -12 d, does not drive');
  eq(PF.setLinkKind(ca, ca.links[0].id, 'scheduled').prog.links[0].kind, 'scheduled', 'setLinkKind carried -> scheduled');
  const one = PF.setLinkKind(rev.prog, rev.prog.links[0].id, 'scheduled').prog;
  eq(PF.setLinkKind(one, one.links[1].id, 'scheduled').ok, false, 'making the reverse link scheduled would close a loop: refused');
  eq(PF.setLinkKind(ca, ca.links[0].id, 'x').ok, false, 'unknown kind refused');
  const withBase = { ...sc, sharedLevelling: true, priority: { x: 1, y: 2 } };
  eq(PF.linkRows(withBase, facts)[0].tf >= 0, true, 'under shared levelling the TF reads from the placed dates (never negative for a scheduled link)');
});

await t('F75 shared levelling reserves per pool (SP-16-05)', () => {
  let p = PF.newProgramme('P'); p.members = [{ id: 'x', name: 'X' }, { id: 'y', name: 'Y' }];
  const low = () => { const q = fig(); q.activities = q.activities.map(a => ({ ...a, req: { LAB: 2 } })); return q; }; // Y: 2 laborers on every activity, peak 4
  const facts = { x: PF.readFacts(E, fig(), { id: 'x' }), y: PF.readFacts(E, low(), { id: 'y' }) };
  const sh = { ...p, priority: { x: 1, y: 2 }, sharedLevelling: true };
  eq(PF.sharedLevel(sh, facts).placements.map(q => [q.member, q.offset]), [['x', 0], ['y', 7]], 'no reserve: Y waits 7 days (X peaks at 8 on days 3-6)');
  const t0 = PF.poolTable(sh, facts);
  eq(t0.length, 1, 'one pool: LAB');
  eq([t0[0].pool, t0[0].cap, t0[0].reserve, t0[0].peaks, t0[0].result], ['LAB', 8, null, { x: 8, y: 4 }, 'ok'], 'cap 8 (largest a member declares), no reserve, peak per project, result ok (no day over)');
  const r = PF.setReserve(sh, 'LAB', 'x', 3, facts);
  eq(r.ok, true, 'reserve accepted');
  eq(PF.poolTable(r.prog, facts)[0].reserve, { member: 'x', units: 3 }, 'reserve row: 3 units held for X');
  const lv = PF.sharedLevel(r.prog, facts);
  eq(lv.placements.map(q => [q.member, q.offset]), [['x', 0], ['y', 10]], 'every project but X sees 8 - 3 = 5 units: Y (2 + X 4 = 6 > 5 on days 0-2) waits until X is done: offset 10');
  eq(PF.poolTable(r.prog, facts)[0].heldFor, 'x', 'the table says who the units are held for');
  eq(PF.setReserve(sh, 'LAB', 'x', 9, facts).ok, false, 'a reserve above the capacity is refused');
  eq(PF.setReserve(sh, 'NOPE', 'x', 1, facts).ok, false, 'an unknown pool is refused');
  eq(PF.setReserve(sh, 'LAB', 'zz', 1, facts).ok, false, 'an unknown member is refused');
  eq(PF.setReserve(r.prog, 'LAB', 'x', 0, facts).prog.reserves, {}, 'reserve 0 clears it');
  eq(PF.poolTable({ ...sh, sharedLevelling: false }, facts)[0].result, 'over', 'without the toggle the members sit on their own dates: X 8 + Y 4 on days 3-6 is over the pool');
});

await t('F75 dashboard overload tile and latest finish (SP-16-06)', () => {
  const load = PD.demoLoader(E), prog = PD.demoProgramme();
  const facts = Object.fromEntries(prog.members.map(m => [m.id, PF.readMember(E, m, load)]));
  const d = PF.dashboard(prog, facts);
  eq(d.overload.sum, Object.values(facts).filter(f => f.status === 'ok').reduce((s, f) => s + f.overloads, 0), 'overload res-days = sum of the members read');
  ok(d.rows.filter(r => r.status === 'ok').every(r => r.overloads != null), 'each ok row carries its overload');
  eq(d.latestFinish.date, PF.consolidate(Object.values(facts)).finish, 'latest finish tile = consolidated finish');
  ok(typeof d.latestFinish.member === 'string', 'names the project that finishes last');
});

await t('F75 portfolio commands in a script never change a member (SP-AB-17)', () => {
  const p = fig(); const mem = memFs({});
  const sess = createSession({ E, fs: mem, user: 'u', project: p, code: 'FIG', ver: '1' });
  const r = sess.run('PROJSAVEAS (FIG, 1, storage);\nCREATEPORTFOLIONEW (PRG, 1, storage);\nPROJADDPROJ (FIG, 1, storage);\nPROJADDPROJ (GONE, 1, storage);\nPROJPORTFOLIOCONSOLIDATE ();\nPROJPORTFOLIOCONSOLIDATENEW ();');
  eq([r.exit, r.stats.warnings, r.reports.length], [1, 1, 2], 'exit 1: the unreadable member is a warning, the two consolidations report');
  eq([r.reports[0].finish, r.reports[0].makespan, r.reports[0].cost, r.reports[0].portfolio], ['2024-01-10', 10, 102400, { members: 2, failed: 1 }], 'span 10 days to 10 Jan, cost of the member read, one failed');
  const files = r.files.map(f => f.path).sort();
  eq(files, ['storage/FIG.1.sprj.json', 'storage/PRG.1.portfolio.json', 'storage/PRG.2.portfolio.json'], 'a consolidation writes the portfolio file (next version for NEW); the member file was written once, by PROJSAVEAS');
  const dist = createSession({ E, fs: memFs({}), user: 'u' }).run('PROJPORTFOLIODISTRIBUTECURR ();');
  eq([dist.exit, dist.log[0].status], [2, 'error'], 'distribute without a portfolio: an error, not a silent pass');
  const viewer = createSession({ E, fs: memFs({}), role: 'viewer', user: 'v' }).run('CREATEPORTFOLIONEW (X, 1, storage);');
  eq([viewer.exit, viewer.log[0].code], [2, 403], 'a viewer cannot start a portfolio');
});

// ---------------------------------------------------------------- F74 access (SP-05-31, SP-16-01, SP-AA-21, SP-01-10, SP-19-10, SP-04-15, SP-AB-18, SP-16-03, SP-16-04, SP-04-16)
const AC = await import('../src/workspace/logic/access.js');
const depot = E.buildConstruction();
await t('F74 rights: most specific grant wins, role is the default (SP-05-31, SP-16-01)', () => {
  const o = AC.demoOrg();
  eq([AC.levelOf(o, 'u1', 'Envelope', 'cost'), AC.levelOf(o, 'u2', 'Envelope', 'schedule'), AC.levelOf(o, 'u3', 'Envelope', 'schedule')], ['write', 'write', 'read'], 'admin and planner write, viewer reads, with no grant');
  eq([AC.levelOf(o, 'u2', 'Externals & handover', 'schedule'), AC.levelOf(o, 'u2', 'Externals & handover', 'cost')], ['read', 'write'], 'a grant on node + group beats the role; other groups keep the role');
  eq([AC.levelOf(o, 'u3', 'Internals & MEP', 'schedule'), AC.levelOf(o, 'u3', 'Superstructure', 'cost'), AC.levelOf(o, 'u3', 'Superstructure', 'schedule')], ['none', 'none', 'read'], 'node * group beats the role, a node grant is more specific than the group grant');
  eq([AC.levelOf(o, 'u5', 'Envelope', 'schedule'), AC.levelOf(o, 'u5', 'Superstructure', 'schedule')], ['read', 'none'], 'exact node beats * node');
  const nodes = [...new Set(depot.activities.map(a => a.wbs))];
  eq(AC.visibleNodes(o, 'u3', nodes).includes('Internals & MEP'), false, 'a node where every group is none is hidden');
  eq(AC.visibleNodes(o, 'u5', nodes), ['Envelope'], 'a user with only one node granted sees one node');
  eq(AC.matrix(o, ['Envelope']).find(r => r.user === 'u3').cells.map(c => c.level + '/' + c.source), ['read/role', 'none/grant', 'read/role', 'read/role'], 'the matrix says where each cell comes from');
});
await t('F74 viewer mode: 404 for hidden nodes, 403 for writes (SP-16-01, SP-AA-21)', () => {
  const o = AC.demoOrg(), a = depot.activities.find(x => x.wbs === 'Internals & MEP').id, e = depot.activities.find(x => x.wbs === 'Envelope').id;
  eq(AC.checkAccess(o, 'u3', depot, { activityId: a, write: false }), { ok: false, status: 404, reason: 'activity ' + a + ' does not exist' }, 'a hidden node is 404, never 403 (it does not exist for this user)');
  eq(AC.checkAccess(o, 'u3', depot, { activityId: a, write: true }).status, 404, '404 is checked before the write right');
  eq(AC.checkAccess(o, 'u3', depot, { activityId: e, write: true }).status, 403, 'a viewer writing a visible node: 403');
  eq(AC.checkAccess(o, 'u2', depot, { activityId: depot.activities.find(x => x.wbs === 'Externals & handover').id, group: 'schedule', write: true }).status, 403, 'a planner with a read grant on schedule: 403');
  eq(AC.checkAccess(o, 'u1', depot, { activityId: e, write: true }).ok, true, 'an admin writes');
  // the script session obeys the same rights
  const proj = { ...depot, startDate: '2024-07-15' };
  const run = (who, text) => createSession({ E, fs: memFs({}), user: who, role: o.users.find(u => u.id === who).role, project: proj, code: 'D', hidden: AC.hiddenFor(o, who, proj), guard: AC.guardFor(o, who, proj) }).run(text);
  eq(run('u3', 'SM_SETDUR (' + a + ', 3);').log[0].code, 404, 'script: hidden node 404 (the viewer role would be 403, 404 comes first)');
  eq(run('u2', 'SM_SETDUR (' + depot.activities.find(x => x.wbs === 'Externals & handover').id + ', 3);').log[0].code, 403, 'script: the grant refuses a planner');
  eq(run('u2', 'SM_SETDUR (' + e + ', 3);').exit, 0, 'script: a planner with write runs it');
});
await t('F74 users, invites, notifications, chat, security (SP-01-10, SP-19-10, SP-04-15, SP-AB-18, SP-16-03, SP-16-04, SP-04-16)', () => {
  let o = AC.demoOrg(); const T = Date.parse('2024-08-13T09:00:00Z');
  eq(AC.setGrant(o, { user: 'u3', node: 'Envelope', group: 'schedule', level: 'write' }, 'u2', T).status, 403, 'a planner cannot grant');
  const g = AC.setGrant(o, { user: 'u3', node: 'Envelope', group: 'schedule', level: 'write' }, 'u1', T); eq([g.ok, AC.levelOf(g.org, 'u3', 'Envelope', 'schedule'), g.org.audit.length], [true, 'write', o.audit.length + 1], 'an admin grants; one audit row');
  eq(AC.setRole(o, 'u1', 'viewer', 'u1', T).status, 409, 'the last admin keeps the role');
  eq(AC.invite(o, { email: 'nope', role: 'viewer' }, 'u1', T).status, 400, 'a bad address is refused');
  eq(AC.invite(o, { email: 'ben@riverside.example', role: 'viewer' }, 'u1', T).status, 409, 'an existing user is not invited again');
  eq(AC.invite(o, { email: 'FAY@riverside.example', role: 'viewer' }, 'u1', T).status, 409, 'a pending invitation is not repeated (case-insensitive)');
  const iv = AC.invite(o, { email: 'gus@riverside.example', role: 'viewer' }, 'u1', T); o = iv.org;
  const ac = AC.acceptInvite(o, iv.invite.token, 'Gus', T); eq([ac.ok, ac.user.role, ac.org.users.length], [true, 'viewer', 6], 'the link creates the user with the invited role');
  eq(AC.acceptInvite(ac.org, iv.invite.token, 'Gus', T).status, 404, 'a link works once');
  const pv = AC.previewNotification(AC.demoOrg(), { to: 'all', subject: 'Update 3 is out', body: 'b' });
  eq([pv.send.map(x => x.id), pv.skipped], [['u1', 'u2', 'u3', 'u5'], [{ id: 'u4', name: 'Dewi Putri', reason: 'no e-mail address' }]], 'recipients without e-mail are listed and skipped');
  eq(AC.previewNotification(AC.demoOrg(), { to: 'all', subject: 's', node: 'Internals & MEP' }).skipped.map(s => [s.id, s.reason]), [['u3', 'cannot see Internals & MEP'], ['u4', 'no e-mail address'], ['u5', 'cannot see Internals & MEP']], 'a notice about a node skips people who cannot see it');
  const org0 = AC.demoOrg(), no = AC.sendNotifications(org0, pv, { by: 'u1', now: T });
  eq([no.ok, no.status], [false, 409], 'nothing is sent without the confirmation');
  const sent = AC.sendNotifications(org0, pv, { by: 'u1', now: T, confirmed: true, transport: () => true });
  eq([sent.ok, sent.sent.length, sent.org.mail.length, sent.org.audit.length - org0.audit.length], [true, 4, 4, 4], 'four mails, four audit rows');
  eq(AC.sendNotifications(org0, pv, { by: 'u3', now: T, confirmed: true }).status, 403, 'a viewer does not send');
  eq(AC.sendNotifications(org0, pv, { by: 'u1', now: T, confirmed: true }).org.audit.slice(-1)[0].detail, 'Update 3 is out (not sent: no mail contract)', 'without a transport the log says it was not sent');
  const e = depot.activities.find(x => x.wbs === 'Envelope').id, m = depot.activities.find(x => x.wbs === 'Internals & MEP').id;
  eq(AC.postMessage(org0, { user: 'u1', activityId: e, text: 'hi' }, depot, T).status, 409, 'chat is off by default');
  const on = AC.setChat(org0, true, 'u1', T).org;
  eq(AC.postMessage(on, { user: 'u3', activityId: e, text: 'hi' }, depot, T).status, 403, 'a viewer reads notes but cannot post');
  eq(AC.postMessage(on, { user: 'u3', activityId: m, text: 'hi' }, depot, T).status, 404, 'a hidden node has no thread for this user');
  const posted = AC.postMessage(on, { user: 'u1', activityId: m, text: 'check the ducts' }, depot, T).org;
  eq([AC.visibleThreads(posted, 'u1').length, AC.visibleThreads(posted, 'u3').length, AC.visibleThreads(org0, 'u1').length], [1, 0, 0], 'threads follow the access rights; none while chat is off');
  const sc = AC.securityCard(AC.demoOrg()); eq(sc.filter(x => !x.ok).map(x => x.id), ['admins', 'domains', 'contact', 'invites'], 'the security card flags one admin, an outside domain, a user without e-mail, a pending invite');
  eq(AC.auditCsv(AC.demoOrg()).split('\r\n')[0], 'At,User,Action,Target,Detail', 'audit CSV');
  // starts and finishes of a period, as each person may see them (hand-computed: X 5..7, Y 6..7, Z a milestone on 8; finish = last day F-1, a milestone finishes on F)
  const hp = { activities: [{ id: 'X', name: 'Dig', dur: 3, wbs: 'N1' }, { id: 'Y', name: 'Pour', dur: 2, wbs: 'N2' }, { id: 'Z', name: 'Done', dur: 0, wbs: 'N1' }] }, hc = { S: { X: 5, Y: 6, Z: 8 }, F: { X: 8, Y: 8, Z: 8 } };
  eq(AC.periodEvents(hp, hc, 5, 8).map(e => e.day + e.event[0] + e.id), ['5sX', '6sY', '7fX', '7fY', '8fZ'], 'a period lists starts and finishes by day, a milestone only finishes');
  eq(AC.periodEvents(hp, hc, 6, 7).map(e => e.day + e.event[0] + e.id), ['6sY', '7fX', '7fY'], 'the period bounds are inclusive');
  const ho = { ...AC.newOrg('H'), users: [{ id: 'a', name: 'A', email: 'a@h.example', role: 'admin' }, { id: 'b', name: 'B', email: 'b@h.example', role: 'viewer' }], grants: [{ user: 'b', node: 'N2', group: '*', level: 'none' }] };
  const pa = AC.personalNotice(ho, 'a', 'Hello', AC.periodEvents(hp, hc, 6, 7), (d) => 'd' + d), pb = AC.personalNotice(ho, 'b', 'Hello', AC.periodEvents(hp, hc, 6, 7), (d) => 'd' + d);
  eq([pa.count, pb.count], [3, 1], 'a person gets only the activities of the nodes they can see');
  eq(pb.body, 'Hello\n\n- d7: X Dig finishes', 'the exact message');
  eq(AC.personalNotice(ho, 'b', 'Hello', AC.periodEvents(hp, hc, 6, 6), (d) => 'd' + d).body, null, 'nothing to report: no message');
  eq(AC.GATED.map(([n]) => entryOf(n).name), ['DOCCLOSE', 'PROJTABDOCCOPY', 'SM_NOTIFY', 'PROJTABUPLOADTOWEB'], 'Close, Copy as new document, Send notifications, Upload to WEB are listed in the registry');
  eq(['DOCCLOSE', 'SM_NOTIFY', 'PROJTABUPLOADTOWEB'].map(n => entryOf(n).status), ['implemented', 'unsupported', 'unsupported'], 'Close runs from a script (it closes the current document); Send notifications and Upload to WEB do not run from a script (the Organisation window shows them disabled; Copy as new document runs from c07)');
});

await t('F71 macro table: standard macros, own macros with their source, bad lines (SP-15-08)', () => {
  const mt = parseMacroTable('// site\nDIR = C:\\w\\\nCODE : WB-9 // trailing\nthis is not a macro\nQ = "a b"\nCODE = CF', { std: { CurrentDate: '01/06/2024', DataDate: '15/07/2024', ProjCode: 'DEMO-RIV' }, source: 'window' });
  eq(mt.rows.map(r => [r.name, r.value, r.source]), [['CURRENTDATE', '01/06/2024', 'standard'], ['DATADATE', '15/07/2024', 'standard'], ['PROJCODE', 'DEMO-RIV', 'standard'], ['DIR', 'C:\\w\\', 'window'], ['CODE', 'CF', 'window'], ['Q', 'a b', 'window']], 'standard macros first, then each own macro (the last definition of CODE wins) with its source');
  eq(mt.errors.map(e => [e.line, e.text]), [[4, 'this is not a macro']], 'a line that is not NAME = value is an error with its line number');
  eq(parseMacroTable('X = 1', { source: 'option' }).rows.filter(r => r.source !== 'standard').map(r => r.source), ['option'], 'the source label is the caller\'s (window, option, file)');
  eq(parseMacroTable('', {}).rows.length, 3, 'an empty text leaves the three standard macros, with no value until the project gives them');
  eq(parseMacroTable('X = 1').rows.find(r => r.name === 'DATADATE').value, '', 'a standard macro without a value shows empty');
});

await t('F35 registry JSON, coverage and `commands` in the command line, policy transcript (SP-AB-01, SP-15-06)', async () => {
  const CV = await import('../src/workspace/logic/cmdCoverage.js'), { cliExecute, parseArgs } = await import('../src/workspace/logic/cmdCli.js'), { memFs: mfs } = await import('../src/workspace/logic/cmdSession.js');
  const Ex = await import('../src/engine/engine.js');
  const cov = CV.coverage(), sc = statusCounts(registry().filter(e => !e.ext));
  eq([cov.total, cov.implemented + cov.stub + cov.unsupported], [364, 364], 'the Appendix B rows: 364, every one has a status');
  eq([cov.implemented, cov.stub, cov.unsupported], [sc.implemented, sc.stub, sc.unsupported], 'the coverage counts are the registry counts');
  eq(Object.values(cov.byFamily).reduce((s, f) => s + f.total, 0), 364, 'the families add up');
  eq(Object.values(cov.byGroup).reduce((s, f) => s + f.total, 0), 364, 'the groups add up');
  eq([cov.priority.total, cov.priority.implemented + cov.priority.stub + cov.priority.unsupported], [21, 21], 'the priority-21 commands are counted apart');
  eq(cov.percent, Math.round(1000 * (cov.implemented + cov.stub) / 364) / 10, 'percent = (implemented + shortened) of the 364');
  const lines = CV.coverageLines(cov);
  ok(/364/.test(lines[0]) && lines.some(l => /^PROJ\b/.test(l)) && lines.some(l => /priority/i.test(l)), 'the report lines name the total, every family and the priority 21');
  const rj = JSON.parse(CV.registryJson());
  eq(rj.length, registry().length, 'registry JSON: one object per row, the overloaded command twice');
  ok(rj.every(r => r.name && r.family && r.group && r.status && r.minRole && r.effect && Array.isArray(r.params)), 'each row carries name, family, group, status, role, effect, params');
  eq(rj.find(r => r.name === 'PROJCALCSCHED').status, entryOf('PROJCALCSCHED').status, 'and the real status');
  eq(parseArgs(['commands', '--coverage']).cmd, 'commands', 'parseArgs knows the commands command');
  eq(parseArgs(['commands', '--coverage']).errors, [], 'with no script needed');
  const fs0 = mfs({});
  const c1 = cliExecute(['commands', '--coverage'], { E: Ex, fs: fs0 });
  eq([c1.exit, c1.lines[0]], [0, lines[0]], 'schedmate commands --coverage prints the report, exit 0');
  const c2 = cliExecute(['commands'], { E: Ex, fs: fs0 });
  eq([c2.exit, c2.lines.length > 364], [0, true], 'schedmate commands lists the rows');
  const c3 = cliExecute(['commands', '--json', 'registry.json'], { E: Ex, fs: fs0 });
  eq([c3.exit, JSON.parse(new TextDecoder().decode(fs0.readFile('registry.json'))).length], [0, registry().length], 'commands --json writes the registry file');
  eq(cliExecute(['commands', '--bogus'], { E: Ex, fs: fs0 }).exit, 2, 'an unknown option is still exit 2');
  const pt = CV.policyTranscript(Ex);
  eq(pt.map(x => x.exit), [2, 1, 1], 'policy transcript: unsupported stops with exit 2, --skip-unsupported gives exit 1, a tolerant key gives exit 1');
  ok(/PROJTABUPLOADTOWEB UNSUPPORTED/.test(pt[0].lines.join('\n')) && /Export, line 2/.test(pt[0].lines.join('\n')), 'the stop names the command, its group and the line');
  ok(/skipped/.test(pt[1].lines.join('\n')) && /--skip-unsupported/.test(pt[1].cmd), 'the skip run logs the command as skipped');
  ok(/unknown key BOGUSKEY ignored/.test(pt[2].lines.join('\n')), 'the tolerant key warns and the run goes on');
});

await t('F71 macro sources, Copy CLI line, delete by typed code (SP-15-08, SP-15-09)', async () => {
  const { macroSources, deleteConfirmed } = await import('../src/workspace/logic/cmdScript.js'), { cliLine } = await import('../src/workspace/logic/cmdCli.js');
  const ms = macroSources({ window: 'CODE = CF\nQ = 2', option: 'CODE = DEMO\nDIR = C:\\w', std: { DataDate: '15/07/2024' } });
  eq(ms.rows.filter(r => r.source !== 'standard').map(r => [r.name, r.value, r.source]), [['CODE', 'CF', 'window'], ['DIR', 'C:\\w', 'option'], ['Q', '2', 'window']], 'an own macro shows its value and where it comes from; the window overrides the option text (CODE = CF)');
  eq(ms.map, { CODE: 'CF', DIR: 'C:\\w', Q: '2' }, 'the map a run uses');
  eq(ms.rows.find(r => r.name === 'DATADATE').value, '15/07/2024', 'a standard macro shows the value it has now');
  eq(macroSources({ window: 'bad line\nX = 1', option: 'worse' }).errors.map(e => [e.where, e.line]), [['option', 1], ['window', 1]], 'a line that is not NAME = value is an error, with where it is');
  eq(macroSources({}).rows.length, 3, 'only the standard macros without any text');
  eq(cliLine({ script: 'nightly.pscript', macros: 'site.pmac', dryRun: true }), 'schedmate-cli run nightly.pscript --macros site.pmac --dry-run', 'Copy CLI line: the command that gives the same run');
  eq(cliLine({ script: 'my script.pscript' }), 'schedmate-cli run "my script.pscript"', 'a name with a space is quoted');
  eq(cliLine({ script: 'a.pscript', role: 'viewer', quiet: true }), 'schedmate-cli run a.pscript --quiet --role viewer', 'role and quiet');
  eq([deleteConfirmed('DEMO-RIV', 'DEMO-RIV'), deleteConfirmed(' demo-riv ', 'DEMO-RIV'), deleteConfirmed('DEMO', 'DEMO-RIV'), deleteConfirmed('', ''), deleteConfirmed('x', '')], [true, false, false, false, false], 'delete needs the project code typed exactly; no code, no delete');
});

await t('F30 console toggles rewrite the command line (SP-15-03)', async () => {
  const { toggleFlag, hasFlag } = await import('../src/workspace/logic/cmdCli.js');
  const L = 'product-cli run nightly.pscript --macros site.pmac';
  eq(hasFlag(L, '--quiet'), false, 'no --quiet yet');
  eq(toggleFlag(L, '--quiet', true), L + ' --quiet', 'on: appended');
  eq(hasFlag(toggleFlag(L, '--quiet', true), '--quiet'), true, 'and found');
  eq(toggleFlag(L + ' --quiet', '--quiet', false), L, 'off: removed, the rest untouched');
  eq(toggleFlag(L, '--quiet', true), toggleFlag(toggleFlag(L, '--quiet', true), '--quiet', true), 'on twice = on once');
  eq(toggleFlag(L, '--json', true, 'out/report.json'), L + ' --json out/report.json', 'a flag with a value');
  eq(toggleFlag(L + ' --json out/report.json', '--json', false), L, 'removing it takes its value too');
  eq(toggleFlag('schedmate-cli run "my script.pscript"', '--dry-run', true), 'schedmate-cli run "my script.pscript" --dry-run', 'a quoted argument keeps its quotes');
  eq(cliExecute(toggleFlag('product-cli run nightly.pscript', '--dry-run', true), { E, fs: demoFs() }).result.dryRun, true, 'the rewritten line runs as a dry run');
});

await t('F30 token panel logic: masking, role choices, the suites from package.json (SP-15-14, SP-16-07)', async () => {
  const TA = await import('../src/workspace/logic/tokenApi.js'), fsx = await import('node:fs');
  eq(TA.maskToken('smt_0123456789abcdef'), 'smt_\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022', 'a token is masked after its prefix, whatever its length');
  eq(TA.maskToken(''), '', 'nothing to mask');
  eq([TA.roleChoices('admin'), TA.roleChoices('planner'), TA.roleChoices('viewer'), TA.roleChoices('x')], [['viewer', 'planner', 'admin'], ['viewer', 'planner'], ['viewer'], ['viewer']], 'a token may carry a role up to the member\'s own');
  const pkg = JSON.parse(fsx.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const su = TA.suitesFrom(pkg.scripts);
  eq(su.length, Object.keys(pkg.scripts).filter(k => k.startsWith('test:')).length, 'one row per test: script of package.json (read, not typed in)');
  ok(su.length > 30 && su.some(s => s.id === 'test:engine') && su.some(s => s.id === 'test:ws-c11'), 'the real list: ' + su.length + ' suites, the engine and this cluster among them');
  eq(su.find(s => s.id === 'test:engine'), { id: 'test:engine', name: 'engine', cmd: 'npm run test:engine', kind: 'node' }, 'a row: id, short name, command, kind');
  eq(su.find(s => s.id === 'test:ws-c11-ui').kind, 'browser', 'a -ui suite needs a browser');
  eq(TA.suitesFrom({ 'test:a': 'node x', build: 'vite' }).map(s => s.id), ['test:a'], 'only test: scripts');
});

await t('F74 period filter, project and node chat threads, user folder (SP-04-15, SP-AB-18)', () => {
  const hp = { activities: [{ id: 'X', name: 'Dig', dur: 3, wbs: 'N1' }, { id: 'Y', name: 'Pour', dur: 2, wbs: 'N2' }, { id: 'Z', name: 'Done', dur: 0, wbs: 'N1' }] }, hc = { S: { X: 5, Y: 6, Z: 8 }, F: { X: 8, Y: 8, Z: 8 } };
  eq(AC.periodEvents(hp, hc, 5, 8, 'starts').map(e => e.day + e.event[0] + e.id), ['5sX', '6sY'], 'Starts only');
  eq(AC.periodEvents(hp, hc, 5, 8, 'finishes').map(e => e.day + e.event[0] + e.id), ['7fX', '7fY', '8fZ'], 'Finishes only');
  eq(AC.periodEvents(hp, hc, 5, 8, 'both').length, 5, 'Both = the default');
  const org = { ...AC.newOrg('H'), users: [{ id: 'a', name: 'A', email: 'a@h.example', role: 'admin' }, { id: 'b', name: 'B', email: 'b@h.example', role: 'viewer' }], chat: { enabled: true, threads: [] } };
  const n = AC.postMessage(org, { user: 'a', node: 'N1', text: 'node note' }, hp, 1);
  eq([n.ok, n.org.chat.threads[0].scope, n.org.chat.threads[0].node, n.org.chat.threads[0].activityId], [true, 'node', 'N1', null], 'a node thread');
  const pr = AC.postMessage(n.org, { user: 'a', scope: 'project', text: 'all hands' }, hp, 2);
  eq([pr.ok, pr.org.chat.threads[1].scope, pr.org.chat.threads[1].node], [true, 'project', '*'], 'a project thread');
  eq(AC.postMessage(pr.org, { user: 'a', node: 'N1', text: 'again' }, hp, 3).org.chat.threads.length, 2, 'the same node reuses its thread');
  eq(AC.postMessage(org, { user: 'b', node: 'N1', text: 'x' }, hp, 1).status, 403, 'a viewer reads notes but cannot post to a node');
  eq(AC.postMessage(org, { user: 'b', scope: 'project', text: 'x' }, hp, 1).status, 403, 'nor to the project');
  eq(AC.postMessage(org, { user: 'a', node: 'NOPE', text: 'x' }, hp, 1).status, 404, 'an unknown node has no thread');
  eq(AC.visibleThreads(pr.org, 'b').map(x => x.scope), ['node', 'project'], 'a viewer sees them (read access)');
  const hid = { ...pr.org, grants: [{ user: 'b', node: 'N1', group: '*', level: 'none' }] };
  eq(AC.visibleThreads(hid, 'b').map(x => x.scope), ['project'], 'a node the user cannot see keeps its thread hidden, the project thread stays');
  const f = AC.setUserField(org, 'b', { folder: 'D:\\Mail\\out' }, 'a', 5);
  eq([f.ok, f.org.users[1].folder, f.org.audit.slice(-1)[0].action], [true, 'D:\\Mail\\out', 'user-field'], 'admin sets the remote folder, audited');
  eq(AC.setUserField(org, 'b', { folder: 'x' }, 'b', 5).status, 403, 'a viewer cannot');
  eq(AC.setUserField(org, 'zz', { folder: 'x' }, 'a', 5).status, 404, 'unknown user');
  const card = AC.securityCard(org, { exportEncrypted: true }).find(x => x.id === 'exports');
  ok(card && card.ok && /set/.test(card.text) && !/not set/.test(card.text), 'security card: export passphrase item reads "set"');
  ok(/not set/.test(AC.securityCard(org).find(x => x.id === 'exports').text), 'and "not set" without one');
});

await t('F74 users table fields: addresses, notify flags, distribution stamps (W-66)', () => {
  const org = { ...AC.newOrg('H'), users: [{ id: 'a', name: 'A', email: 'a@h.example', role: 'admin' }, { id: 'b', name: 'B', email: 'b@h.example', role: 'viewer', notify: true }, { id: 'c', name: 'C', email: 'c@h.example', role: 'viewer' }] };
  const r = AC.setUserField(org, 'c', { email: 'c2@h.example', addressIn: 'in@h.example', addressOut: 'out@h.example', notify: false, sendWhole: true, remote: false, openPortfolio: true, notes: 'n', lastSent: '2024-08-12', lastReceived: '2024-08-13T09:30' }, 'a', 5);
  const u = r.ok && r.org.users[2];
  eq(u && [u.email, u.addressIn, u.addressOut, u.notify, u.sendWhole, u.remote, u.openPortfolio, u.notes, u.lastSent, u.lastReceived], ['c2@h.example', 'in@h.example', 'out@h.example', false, true, false, true, 'n', '2024-08-12', '2024-08-13T09:30'], 'all fields stored');
  eq(org.users[2].email, 'c@h.example', 'the input org is not mutated');
  const row = r.org.audit.slice(-1)[0];
  ok(row.action === 'user-field' && !/@/.test(JSON.stringify(row)) && /email/.test(row.detail), 'audit names the fields and never an address');
  const bad = (patch, m) => { const x = AC.setUserField(org, 'c', patch, 'a', 5); eq([x.ok, x.status], [false, 400], m); };
  bad({ email: 'nope' }, 'an invalid e-mail is refused'); bad({ addressIn: 'a b@h.example' }, 'an invalid in-address is refused'); bad({ addressOut: 'x@y' }, 'an invalid out-address is refused');
  bad({ notify: 'yes' }, 'a flag must be a boolean'); bad({ lastSent: 'tomorrow' }, 'a stamp must be a date'); bad({ lastSent: '2024-13-40' }, 'an impossible date is refused'); bad({ role: 'admin' }, 'a field the table does not edit is refused (roles go through setRole)');
  bad({ email: 'ok@h.example', notify: 3 }, 'one bad field refuses the whole patch');
  const e = AC.setUserField(org, 'c', { email: '', addressIn: '', lastSent: '' }, 'a', 6);
  eq([e.ok, e.org.users[2].email, e.org.users[2].lastSent], [true, '', ''], 'empty clears');
  eq(AC.setUserField(org, 'c', { notify: false }, 'b', 5).status, 403, 'a viewer cannot');
  const off = AC.setUserField(org, 'c', { notify: false }, 'a', 5).org;
  const pv = AC.previewNotification(off, { to: 'all', subject: 's' });
  eq([pv.send.map(x => x.id), pv.skipped.map(x => x.id + ':' + x.reason)], [['a', 'b'], ['c:notify is off']], 'a user with notify off is skipped by the preview; undefined counts as on');
});

await t('F74 notice triggers: start / finish rules make pending notices only (W-67)', () => {
  // Evaluation rule (no Spider spec beyond the PRD sentence; this is SchedMate's own, stated here and in HANDOFF.md):
  //   event 'starts' of activity a (dur > 0) is due at data date D when a has actStart and D - actStart in [0, N] (basis actual),
  //   or has none and planned start S with S - D in [0, N] (basis planned). 'finishes': last day = F - 1 (milestone F), same with actFinish / F.
  //   One notice per rule + activity + event, ever (key rule|id|event), whichever basis fires first. Recipients: rule.to ('all' | ids) that can see the node and do not have notify off.
  //   Nothing is sent; a notice stays pending until a planner or admin marks it sent.
  const proj = { activities: [{ id: 'X', name: 'Dig', dur: 3, wbs: 'N1' }, { id: 'Y', name: 'Pour', dur: 2, wbs: 'N2' }, { id: 'Z', name: 'Done', dur: 0, wbs: 'N1' }, { id: 'W', name: 'Wall', dur: 4, wbs: 'N1', actStart: 2 }, { id: 'V', name: 'Vent', dur: 2, wbs: 'N1', actStart: 1, actFinish: 3 }] };
  const cpm = { S: { X: 5, Y: 6, Z: 8, W: 2, V: 1 }, F: { X: 8, Y: 8, Z: 8, W: 6, V: 3 } };
  const base = { ...AC.newOrg('H'), users: [{ id: 'a', name: 'A', email: 'a@h.example', role: 'admin' }, { id: 'b', name: 'B', email: 'b@h.example', role: 'viewer' }, { id: 'c', name: 'C', email: 'c@h.example', role: 'viewer', notify: false }], grants: [{ user: 'b', node: 'N2', group: '*', level: 'none' }] };
  eq(AC.setNoticeRule(base, { id: 'r1', on: 'weekly', within: 2 }, 'a', 1).status, 400, 'on must be starts / finishes / both');
  eq(AC.setNoticeRule(base, { id: 'r1', on: 'both', within: -1 }, 'a', 1).status, 400, 'within is a whole number of days >= 0');
  eq(AC.setNoticeRule(base, { id: 'r1', on: 'both', within: 1.5 }, 'a', 1).status, 400, 'not 1.5');
  eq(AC.setNoticeRule(base, { id: 'r1', on: 'both', within: 2 }, 'b', 1).status, 403, 'a viewer cannot');
  const withRule = AC.setNoticeRule(base, { id: 'r1', on: 'both', within: 2, to: 'all' }, 'a', 1).org;
  eq(withRule.noticeRules, [{ id: 'r1', on: 'both', within: 2, to: 'all' }], 'the rule is stored');
  const due = AC.dueNotices(withRule, proj, cpm, 4);
  eq(due.map(n => n.day + n.event[0] + n.activity + n.basis[0]), ['2sWa', '2fVa', '5sXp', '5fWp', '6sYp'], 'data date 4, N = 2: hand-computed (V start 3 days ago, X / Y finish and Z are > 2 days away, Z has no start)');
  eq(due.map(n => n.key), ['r1|W|starts', 'r1|V|finishes', 'r1|X|starts', 'r1|W|finishes', 'r1|Y|starts'], 'keys = rule|activity|event');
  eq(due.map(n => n.to.join('')), ['ab', 'ab', 'ab', 'ab', 'a'], 'recipients: b cannot see N2, c has notify off');
  const r = AC.runNoticeRules(withRule, proj, cpm, 4, 'a', 9);
  eq([r.ok, r.created.length, r.org.notices.length, r.org.notices.every(n => n.status === 'pending')], [true, 5, 5, true], 'run creates 5 pending notices');
  ok(!/@/.test(JSON.stringify(r.org.notices)) && !r.org.mail.length, 'no address in a notice and no mail was logged or sent');
  eq(AC.runNoticeRules(r.org, proj, cpm, 4, 'a', 10).created.length, 0, 'idempotent: the same data date creates nothing new');
  const r5 = AC.runNoticeRules(r.org, proj, cpm, 5, 'a', 11);
  eq(r5.created.map(n => n.key), ['r1|X|finishes', 'r1|Y|finishes'], 'data date 5: X and Y finish on day 7 and enter the window; Z (day 8) is 3 days away; the rest is already issued');
  const proj2 = { activities: proj.activities.map(a => (a.id === 'W' ? { ...a, actFinish: 5 } : a)) };
  eq(AC.runNoticeRules(r5.org, proj2, cpm, 5, 'a', 12).created.length, 0, 'W finishes was issued as planned; its actual finish does not make a second notice');
  eq(AC.runNoticeRules(r.org, proj, cpm, 4, 'b', 10).status, 403, 'a viewer cannot run rules');
  const s = AC.setNoticeRule(base, { id: 'r2', on: 'starts', within: 0, to: ['b'] }, 'a', 1).org;
  eq(AC.dueNotices(s, proj, cpm, 5).map(n => n.key + ':' + n.to.join('')), ['r2|X|starts:b'], 'on starts, N = 0, to one user: only X starts today');
  eq(AC.dueNotices(s, proj, cpm, 99).length, 0, 'far from every event: nothing due');
  ok(AC.noticeText(due[2], d => 'day ' + d) === 'X Dig starts (planned) on day 5', 'notice text');
  const m = AC.markNoticeSent(r.org, 'r1|X|starts', 'a', 20);
  eq([m.ok, m.org.notices.find(n => n.key === 'r1|X|starts').status, m.org.notices.filter(n => n.status === 'pending').length, m.org.audit.slice(-1)[0].action], [true, 'sent', 4, 'notice-sent'], 'mark sent flips one notice, audited');
  eq([AC.markNoticeSent(r.org, 'nope', 'a', 20).status, AC.markNoticeSent(r.org, 'r1|X|starts', 'b', 20).status], [404, 403], 'unknown key 404, viewer 403');
  eq(AC.runNoticeRules(m.org, proj, cpm, 4, 'a', 21).created.length, 0, 'a sent notice is never recreated');
});

await t('F74 areas and GRP-002 distribution / consolidation previews (stored data, nothing sent)', () => {
  // Rules (SchedMate's own; the Spider PRD gives no wire format): distribution goes to a user's address OUT, consolidation comes from address IN. A user with notify off, no valid address, or
  // (consolidation) no write right anywhere is skipped with the reason. Distribution is the user's visible nodes, or the whole plan when sendWhole is on (then `exposes` counts the activities the user cannot see).
  // Conflict report: a node where two or more users that would be consolidated can write the schedule. An area = conditions on activity fields (= <> < <= > >=); an unknown field matches nothing and is named.
  const proj = { activities: [{ id: 'X', name: 'Dig', dur: 3, wbs: 'N1' }, { id: 'Y', name: 'Pour', dur: 9, wbs: 'N2' }, { id: 'Z', name: 'Done', dur: 5, wbs: 'N1' }] };
  const mk = (o) => ({ ...AC.newOrg('H'), ...o });
  const org = mk({ users: [
    { id: 'a', name: 'A', email: 'a@h.example', role: 'admin', addressOut: 'a-out@h.example', addressIn: 'a-in@h.example' },
    { id: 'b', name: 'B', email: 'b@h.example', role: 'planner', addressOut: 'b-out@h.example', addressIn: 'b-in@h.example' },
    { id: 'c', name: 'C', email: 'c@h.example', role: 'viewer', addressOut: 'c-out@h.example', sendWhole: true },
    { id: 'd', name: 'D', email: 'd@h.example', role: 'viewer', addressOut: 'd-out@h.example', notify: false },
    { id: 'e', name: 'E', email: 'e@h.example', role: 'planner' },
    { id: 'f', name: 'F', email: 'f@h.example', role: 'viewer', addressOut: 'bad address' }],
    grants: [{ user: 'c', node: 'N2', group: '*', level: 'none' }, { user: 'b', node: 'N2', group: '*', level: 'none' }] });
  const dp = AC.distributionPreview(org, proj), by = (id) => dp.find(r => r.id === id);
  eq(dp.map(r => r.id + ':' + r.status), ['a:send', 'b:send', 'c:send', 'd:skip', 'e:skip', 'f:skip'], 'distribution: who would get a package');
  eq([by('a').nodes, by('a').activities, by('b').nodes, by('b').activities], [['N1', 'N2'], 3, ['N1'], 2], 'part = the nodes the user sees');
  eq([by('c').scope, by('c').activities, by('c').exposes], ['whole', 3, 1], 'send whole = the full plan, and exposes counts what the user cannot see (N2)');
  eq([by('d').reason, by('e').reason, by('f').reason], ['notify is off', 'no address out', 'address out is not valid'], 'skip reasons');
  eq(by('a').to, 'a-out@h.example', 'the preview shows the target address (stored data, shown to the admin only)');
  const cp = AC.consolidationPreview(org, proj);
  eq(cp.users.map(r => r.id + ':' + r.status + (r.reason ? ':' + r.reason : '')), ['a:receive', 'b:receive', 'c:skip:no address in', 'd:skip:no address in', 'e:skip:no address in', 'f:skip:no address in'], 'consolidation: who would be read back');
  eq(cp.users[1].nodes, ['N1'], 'a planner merges back only into nodes with write');
  eq(cp.conflicts, [{ node: 'N1', users: ['a', 'b'] }], 'conflict report: N1 is writable by both receiving users (N2 only by a)');
  const ro = AC.consolidationPreview(mk({ users: [{ id: 'v', name: 'V', email: 'v@h.example', role: 'viewer', addressIn: 'v@h.example' }] }), proj);
  eq(ro.users[0].reason, 'no write right', 'a viewer with an address in is skipped: nothing to merge back');
  // recording: stored stamps and a log row, only for eligible users, planner / admin only
  const rec = AC.recordDistribution(org, 'sent', ['a', 'b'], proj, 'a', Date.parse('2024-08-12T09:30:00Z'));
  eq([rec.ok, rec.org.users[0].lastSent, rec.org.users[1].lastSent, rec.org.distributions.length, rec.org.audit.slice(-1)[0].action], [true, '2024-08-12T09:30', '2024-08-12T09:30', 1, 'distribution'], 'sent stamps the users and logs one row');
  ok(!/@/.test(JSON.stringify(rec.org.distributions)) && !/@/.test(rec.org.audit.slice(-1)[0].detail) && !rec.org.mail.length, 'no address in the log or audit, nothing mailed');
  eq(AC.recordDistribution(org, 'sent', ['d'], proj, 'a', 1).status, 400, 'a skipped user cannot be recorded as sent');
  eq(AC.recordDistribution(org, 'received', ['c'], proj, 'a', 1).status, 400, 'nor as received');
  eq(AC.recordDistribution(org, 'sent', ['a'], proj, 'c', 1).status, 403, 'a viewer cannot record');
  eq(AC.recordDistribution(org, 'later', ['a'], proj, 'a', 1).status, 400, 'kind is sent or received');
  eq(AC.recordDistribution(org, 'received', ['b'], proj, 'a', Date.parse('2024-08-13T10:00:00Z')).org.users[1].lastReceived, '2024-08-13T10:00', 'received stamps lastReceived');
  // areas
  const ar = AC.setArea(org, { code: 'LONG', name: 'Long work', conds: [{ field: 'dur', cond: '>=', bound: 5 }, { field: 'wbs', cond: '=', bound: 'N1' }] }, 'a', 7);
  eq([ar.ok, ar.org.areas.length, ar.org.audit.slice(-1)[0].action], [true, 1, 'area'], 'admin adds an area, audited');
  eq(AC.setArea(org, { code: 'LONG', conds: [] }, 'b', 7).status, 403, 'only an admin');
  eq(AC.setArea(org, { code: '', conds: [] }, 'a', 7).status, 400, 'a code is required');
  eq(AC.setArea(org, { code: 'Q', conds: [{ field: 'dur', cond: '~', bound: 1 }] }, 'a', 7).status, 400, 'an unknown condition is refused');
  eq(AC.setArea(org, { code: 'Q', conds: [{ field: 'dur', cond: '>', bound: 'x' }] }, 'a', 7).status, 400, 'a numeric comparison needs a number');
  const ax = AC.setArea(ar.org, { code: 'LONG', name: 'Long 2', conds: [{ field: 'dur', cond: '>', bound: 8 }] }, 'a', 8);
  eq([ax.org.areas.length, ax.org.areas[0].name], [1, 'Long 2'], 'same code replaces');
  const withUnk = AC.setArea(ar.org, { code: 'EXP', name: 'Expenses', conds: [{ field: 's_sum_E', cond: '<=', bound: 100 }] }, 'a', 9).org;
  const rep = AC.areaReport(withUnk, proj);
  eq(rep.map(r => [r.code, r.activities, r.nodes, r.unknown]), [['LONG', 1, ['N1'], []], ['EXP', 0, [], ['s_sum_E']]], 'area report: Z is the only long N1 activity; an unknown field matches nothing and is named');
  eq(rep[0].users.map(u => u.id + ':' + u.sees), ['a:1', 'b:1', 'c:1', 'd:1', 'e:1', 'f:1'], 'who sees the area activities (hidden nodes count 0)');
  const hidden = AC.areaReport(AC.setArea(org, { code: 'P', conds: [{ field: 'name', cond: '=', bound: 'Pour' }] }, 'a', 1).org, proj)[0];
  eq(hidden.users.filter(u => u.sees === 0).map(u => u.id), ['b', 'c'], 'b and c are denied N2, so they see none of the Pour area');
  eq(AC.nodeGrants(org), [{ node: 'N2', grants: [{ user: 'c', group: '*', level: 'none' }, { user: 'b', group: '*', level: 'none' }] }], 'per-node grants listed by node');
  eq([AC.removeArea(ax.org, 'LONG', 'a', 9).org.areas.length, AC.removeArea(ax.org, 'LONG', 'b', 9).status, AC.removeArea(ax.org, 'NOPE', 'a', 9).status], [0, 403, 404], 'remove: admin only, unknown 404');
  eq(org.areas, undefined, 'the input org is never mutated');
});

await t('F74 export encryption: AES-GCM with a PBKDF2 key, the passphrase is never stored (SP-04-16)', async () => {
  const X = await import('../src/workspace/logic/exportCrypt.js');
  eq(X.checkPassphrase('short').ok, false, 'a passphrase of 7 characters is refused');
  eq(X.checkPassphrase('long enough').ok, true, 'eight characters or more is accepted');
  const env = await X.encryptText('correct horse', 'At,User\r\n2024,marker-plaintext-u1\r\n');
  eq([env.format, env.alg, env.kdf, env.hash], ['schedmate-encrypted', 'AES-GCM', 'PBKDF2', 'SHA-256'], 'the envelope names its algorithms');
  ok(env.iterations >= 200000, 'PBKDF2 iterations are ' + env.iterations);
  ok(!JSON.stringify(env).includes('marker-plaintext') && !JSON.stringify(env).includes('correct horse'), 'neither the text nor the passphrase is in the envelope');
  eq(await X.decryptEnvelope('correct horse', env), 'At,User\r\n2024,marker-plaintext-u1\r\n', 'round trip');
  let bad = null; try { await X.decryptEnvelope('wrong horse!', env); } catch (e) { bad = e.message; }
  ok(bad && /passphrase/.test(bad), 'a wrong passphrase fails: ' + bad);
  const env2 = await X.encryptText('correct horse', 'At,User\r\n2024,marker-plaintext-u1\r\n');
  ok(env2.salt !== env.salt && env2.iv !== env.iv && env2.data !== env.data, 'fresh salt and iv every time');
  let tam = null; try { await X.decryptEnvelope('correct horse', { ...env, data: env.data.slice(0, -4) + (env.data.slice(-4) === 'AAAA' ? 'BBBB' : 'AAAA') }); } catch (e) { tam = e.message; }
  ok(tam, 'a changed ciphertext is detected (GCM tag)');
  eq(X.isEnvelope(env) && !X.isEnvelope({ a: 1 }) && !X.isEnvelope(null), true, 'isEnvelope');
  eq([X.hasPassphrase(), X.setPassphrase('abcdefgh').ok, X.hasPassphrase()], [false, true, true], 'the passphrase lives in memory for the session');
  eq(X.setPassphrase('abc').ok, false, 'too short: kept as before'); X.clearPassphrase(); eq(X.hasPassphrase(), false, 'cleared');
  for (const k of Object.keys(globalThis.localStorage || {})) ok(!/pass/i.test(k), 'no storage key for a passphrase');
  const s = await X.encryptWithSession('plain text'); eq(s, null, 'no passphrase set: no encryption');
  X.setPassphrase('abcdefgh'); const s2 = await X.encryptWithSession('plain text'); eq(await X.decryptEnvelope('abcdefgh', s2), 'plain text', 'encryptWithSession uses the set passphrase'); X.clearPassphrase();
});

await t('F74 viewer mode app-wide (SP-05-31, SP-16-01)', async () => {
  const V = await import('../src/workspace/logic/viewerMode.js'), R = await import('../src/projects/role.js');
  eq(V.VIEW_ONLY_CONTROLS.map(c => c.key), ['level', 'optimize', 'accept', 'save-version', 'export'], 'the five controls the board disables: Level, Optimize, Accept, Save version, Export');
  ok(V.VIEW_ONLY_CONTROLS.every(c => c.label && c.reason), 'each carries a label and the reason shown as its title');
  eq([V.isViewOnly('viewer'), V.isViewOnly('editor'), V.isViewOnly('owner')], [true, false, false], 'only the viewer role is read-only');
  eq(V.viewerBanner(), null, 'no banner for an owner');
  V.viewAs('Maya Chen'); eq([R.getRole(), V.viewerBanner().who, V.viewerBanner().role], ['viewer', 'Maya Chen', 'viewer'], 'view as: the app role becomes viewer and the banner names the person');
  V.leaveViewer(); eq([R.getRole(), V.viewerBanner()], ['owner', null], 'leaving restores the previous role');
  R.setRole('viewer'); eq(V.viewerBanner().who, null, 'a viewer from the server has a banner without a name'); R.setRole('owner');
  V.viewAs('A'); V.viewAs('B'); V.leaveViewer(); eq(R.getRole(), 'owner', 'entering twice keeps the first role to return to');
});

// ---------------------------------------------------------------- F30 command line, hosted API, bindings (SP-15-03, SP-20-36, SP-15-14, SP-16-07, SP-15-13)
const { spawnSync } = await import('node:child_process');
const { mkdtempSync, writeFileSync, mkdirSync, existsSync, readFileSync, statSync, readdirSync, rmSync } = await import('node:fs');
const { tmpdir } = await import('node:os');
const { join, dirname } = await import('node:path');
const { fileURLToPath } = await import('node:url');
const APP = join(dirname(fileURLToPath(import.meta.url)), '..');
const HA = await import('../src/workspace/logic/hostedApi.js');
const SA = await import('../src/workspace/logic/scriptApi.js');
const CLIX = await import('../src/workspace/logic/cmdCli.js');
const { demoFiles } = await import('../src/workspace/logic/cmdDemo.js');
const { spiderFixture } = await import('./fixtures.mjs');
const dirOf = (fsm) => { const d = mkdtempSync(join(tmpdir(), 'c11-')); for (const p of fsm.list()) { mkdirSync(dirname(join(d, p)), { recursive: true }); writeFileSync(join(d, p), fsm.text(p)); } return d; };
const cli = (args) => spawnSync('node', ['--no-warnings', 'scripts/schedmate-cli.mjs', ...args], { cwd: APP, encoding: 'utf8' });

await t('F30 command line: product-cli run nightly.pscript --macros site.pmac --quiet (SP-15-03, SP-20-36)', () => {
  const d = dirOf(demoFs());
  try {
    const r = cli(['run', 'nightly.pscript', '--macros', 'site.pmac', '--quiet', '--root', d, '--json', 'report.json']);
    eq(r.status, 1, 'the real process exits 1: the nightly run finishes with two warnings');
    ok(/exit 1 \(finished with 2 warnings\)/.test(r.stdout) && !/\[line/.test(r.stdout), '--quiet prints the exit line and no log lines');
    const rep = JSON.parse(readFileSync(join(d, 'report.json'), 'utf8'));
    eq([rep.exit, rep.stats.warnings], [1, 2], 'the JSON report is written under --root');
    eq(cli(['run', 'nope.pscript', '--root', d]).status, 2, 'a missing script exits 2');
    eq(cli(['run', '../x.pscript', '--root', d]).status, 2, 'a path outside --root is refused: exit 2');
    eq(cli(['run', 'nightly.pscript', '--macros', 'site.pmac', '--root', d, '--dry-run', '--json', 'dry.json']).status, 1, 'a dry run gives the same exit');
    ok(!existsSync(join(d, 'dry.json')), 'and writes no report');
    eq(cli(['bogus']).status, 2, 'an unknown command exits 2');
    eq(cli(['run', 'nightly.pscript', '--role', 'boss']).status, 2, 'a bad option exits 2');
    const v = cli(['run', 'monthly.pscript', '--macros', 'site.pmac', '--root', d, '--role', 'viewer']);
    eq(v.status, 2, 'a viewer role is refused on the first writing command: exit 2');
  } finally { rmSync(d, { recursive: true, force: true }); }
  eq(CLIX.tokenize('product-cli run nightly.pscript --macros site.pmac --quiet'), ['run', 'nightly.pscript', '--macros', 'site.pmac', '--quiet'], 'the command line of the screen parses the same');
});

await t('F30 hosted run: roles, 402, bad requests (SP-15-14, SP-16-07)', () => {
  const files = demoFiles('cf_s1'), body = (o) => ({ script: SCRIPT_1, files, ...o });
  const ok1 = HA.hostedRun({ E, role: 'admin', body: body() });
  eq([ok1.status, ok1.body.exit, ok1.body.reports.length], [200, 0, 3], 'the same script as the console: 200, exit 0, three reports');
  eq(ok1.body.reports[0].finish, '2024-01-05 17:00', 'the same Spider CPM answer');
  ok(Object.keys(ok1.body.files).some(p => p.startsWith('storage/')) && !Object.keys(ok1.body.files).some(p => p.startsWith('cf_s1/')), 'files the script wrote come back; the input files do not');
  const viewer = HA.hostedRun({ E, role: 'viewer', body: body() });
  eq([viewer.status, viewer.body.code, viewer.body.exit], [403, 'forbidden', 2], 'a viewer: 403 at the first writing command, with the report up to it');
  const arch = HA.hostedRun({ E, role: 'admin', project: { id: 1, archived: true }, body: body() });
  eq([arch.status, arch.body.code], [402, 'entitlement_project_archived'], 'archived project: 402');
  eq(HA.hostedRun({ E, role: 'admin', project: { id: 1, readOnly: true }, body: body() }).body.code, 'entitlement_project_read_only', 'beyond the plan limit: read-only code');
  eq(HA.hostedRun({ E, role: 'admin', body: body({ dryRun: true }) }).body.files, {}, 'a dry run returns no file');
  eq(HA.hostedRun({ E, role: 'admin', body: { script: ' ' } }).status, 400, 'no script: 400');
  eq(HA.hostedRun({ E, role: 'admin', body: body({ files: { 'a/../../x': 'y' } }) }).status, 400, 'a path that climbs out: 400');
  eq(HA.hostedRun({ E, role: 'admin', body: body({ profile: 'x' }) }).status, 400, 'a bad profile: 400');
  const g1 = HA.hostedRun({ E, role: 'admin', body: body({ files: { 'in/plan.xer': 'MZ not a P6 file' } }) });
  ok(g1.status === 400 && g1.body.code === 'upload_refused' && /.xer/.test(g1.body.error), 'upload guard: a file named .xer that is not P6 text is refused with the reason (400)');
  eq(HA.hostedRun({ E, role: 'admin', body: body({ files: { 'in/tool.exe': 'MZ' } }) }).body.code, 'upload_refused', 'upload guard: an unsupported extension is refused');
  eq(HA.hostedRun({ E, role: 'admin', body: body({ files: { 'in/empty.xer': '' } }) }).body.code, 'upload_refused', 'upload guard: an empty file is refused');
  ok(HA.hostedRun({ E, role: 'admin', body: body({ files: { 'in/plan.xer': 'ERMHDR 20.12' } }) }).body.code !== 'upload_refused', 'upload guard: a file with a P6 header passes the guard');
  eq([HA.effectiveRole('admin', 'viewer'), HA.effectiveRole('viewer', 'admin'), HA.effectiveRole('planner', null), HA.effectiveRole('planner', 'planner')], ['viewer', 'viewer', 'planner', 'planner'], 'a token only lowers the role');
  eq([HA.roleOf('owner'), HA.roleOf('editor'), HA.roleOf('viewer'), HA.roleOf('x')], ['admin', 'planner', 'viewer', null], 'server roles map to workspace roles');
  const oa = HA.openApi();
  eq([oa.openapi, oa.paths['/api/orgs/{org}/scripts/run'].post.responses['402'] != null, Object.keys(oa.paths['/api/orgs/{org}/members/{id}']).sort()], ['3.0.3', true, ['delete', 'put']], 'the OpenAPI listing carries the run route with its 402 and the methods of a path');
  eq(HA.ROUTES.filter(r => r.path === '/api/orgs/:org/scripts/run').length, 1, 'the hosted route is listed once');
  eq(HA.shapeOf('^\\/api\\/orgs\\/([\\w-]+)\\/plan\\/(archive|unarchive)$'), HA.shapeOf('/api/orgs/:org/plan/:action'), 'regexp and path shapes compare');
});

await t('F30 bindings: JS ES-module, Python wrapper, regression harness (SP-15-13)', () => {
  const r = SA.run(SCRIPT_1, { E, files: demoFiles('cf_s1') });
  eq([r.exit, r.reports.length], [0, 3], 'run(scriptText, options) gives the session result');
  const bare = fig(); delete bare.startDate;
  eq(SA.command('PROJCALCSCHED', [], { E, project: bare }).status, 'error', 'an open app project has no date of its own: without a start date the calculation says so');
  const dated = SA.command('PROJCALCSCHED', [], { E, project: bare, startDate: '2024-01-01' });
  eq([dated.status, 'startDate' in bare], ['ok', false], 'the KPI start date makes it run, and the project passed in is not touched');
  const one = SA.command('PROJCALCSCHED', [], { E, files: demoFiles('cf_s1'), project: undefined });
  eq(one.status, 'error', 'command(name, args) with no project open: one log entry that says so');
  const sc = SA.command('SETFILEEXPIMP', ['TEXT : cf_s1', 'DATEORDER : MDY'], { E, files: demoFiles('cf_s1') });
  eq(sc.status, 'ok', 'command(name, args) takes Spider "key : value" options');
  ok(/import \{ run, command \} from '\.\/scriptApi\.js'/.test(HA.jsSample()), 'the JS sample imports the module that exists');
  eq(HA.REGRESSION.map(x => x.id), ['R1', 'R2', 'R3', 'R4', 'R5', 'R6'], 'six regression scripts');
  const py = spawnSync('python3', ['--version'], { encoding: 'utf8' });
  if (py.status !== 0) { console.log('  - SKIP: python3 not installed'); return; }
  const d = dirOf(demoFs()), wrap = join(d, 'wrapper.py');
  try {
    writeFileSync(wrap, HA.pythonSample().replace('if __name__ == "__main__":', 'if False:'));
    const probe = spawnSync('python3', ['-c', 'import sys, json; sys.path.insert(0, ' + JSON.stringify(d) + '); import wrapper; r = wrapper.run("nightly.pscript", macros="site.pmac", root=' + JSON.stringify(d) + '); print(json.dumps([r["exit"], len(r["reports"]), r["stats"]["warnings"]]))'], { cwd: APP, encoding: 'utf8' });
    eq(probe.stdout.trim(), '[1, 2, 2]', 'the Python wrapper runs the CLI and returns the JSON report: exit 1, 2 reports (PROJCALCSCHEDRES, PROJCALCCOST), 2 warnings [' + probe.stderr.trim().slice(0, 200) + ']');
  } finally { rmSync(d, { recursive: true, force: true }); }
});

await t('F30 headless parity and the optional House A gate (SP-15-05)', () => {
  const p = CLIX.parityOf(E, SCRIPT_1, () => demoFs(), {});
  eq(p.identical, true, 'the window run and the command-line run give the same JSON report');
  const dir = process.env.AIRL_SPIDER_DIR;
  const keys = ['cf-s1', 'cf-s2'];
  if (!dir) { console.log('  - SKIP: the real House A gate needs AIRL_SPIDER_DIR and cf-s1 / cf-s2 in scripts/fixtures.local.json'); return; }
  const real = {};
  for (const k of keys) {
    const path = spiderFixture(k);
    if (!existsSync(path) || !statSync(path).isDirectory()) { console.log('  - SKIP: ' + k + ' is not mapped to a table folder'); continue; }
    const init = {}; for (const f of readdirSync(path)) init['cf_s1/' + f] = readFileSync(join(path, f));
    real[k] = { fs: memFs(init) };
  }
  for (const row of goldenReplay(E, real)) if (row.real && row.real.status !== 'skipped') ok(row.real.status === 'pass', 'real ' + row.id + ' replays to ' + row.expected.makespan + ' wd, ' + row.expected.finish + ' (got ' + JSON.stringify(row.real.actual) + ')');
});

await t('F30 SM_FIXSKILLS runs clean on the stand-in', () => {
  const r = createSession({ E, fs: demoFs(), macros: { CODE: 'CF' }, user: 'u' }).run(SCRIPT_1.replace('PROJCALCSCHED ();', 'SM_FIXSKILLS ();\nPROJCALCSCHED ();'));
  eq([r.exit, r.log.filter(e => e.command === 'SM_FIXSKILLS').map(e => e.status)], [0, ['ok']], 'SM_FIXSKILLS: ok, exit 0');
});

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
