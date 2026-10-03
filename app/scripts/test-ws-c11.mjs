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

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
