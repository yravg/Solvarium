// Wave D / scripts (Spider help: Script properties, Scripts Table, Scripts window, Script history, Script library): execute-after hooks, history, groups, files.
// Hand-computed on tiny lists; no client data. Usage: node scripts/test-script-hooks.mjs   (npm run test:script-hooks)
import * as H from '../src/workspace/logic/scriptHooks.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));

const L = [
  { id: 'a', name: 'Alpha', text: 'A', group: 'Daily', hooks: { sched: true } },
  { id: 'b', name: 'Beta', text: 'B', group: 'Daily', hooks: { sched: true, cost: true } },
  { id: 'c', name: 'Gamma', text: 'C', group: 'Weekly', hooks: { perf: true } },
  { id: 'd', name: 'Delta', text: 'D' },
];

console.log('hooks');
eq(H.TRIGGERS, ['perf', 'cost', 'sched'], 'three triggers');
eq(H.hookScripts(L, 'sched').map(s => s.id), ['a', 'b'], 'sched hooks in table order');
eq(H.hookScripts(L, 'cost').map(s => s.id), ['b'], 'cost hooks');
eq(H.hookScripts(L, 'nope').map(s => s.id), [], 'unknown trigger runs nothing');
{
  const seen = [];
  const r = H.runHooks(L, 'sched', (s) => { seen.push(s.id); return { exit: 0 }; });
  eq(seen, ['a', 'b'], 'both scripts run, in order');
  eq(r.map(x => [x.id, x.exit]), [['a', 0], ['b', 0]], 'result rows');
}
{
  const seen = [];
  const r = H.runHooks(L, 'sched', (s) => { seen.push(s.id); return { exit: s.id === 'a' ? 2 : 0 }; });
  eq(seen, ['a'], 'a failing hook (exit 2) stops the chain');
  eq(r.length, 1, 'one row');
}
{
  const guard = { busy: false }; const seen = [];
  H.runHooks(L, 'sched', (s) => { seen.push(s.id); if (s.id === 'a') H.runHooks(L, 'sched', (x) => { seen.push('inner' + x.id); return { exit: 0 }; }, { guard }); return { exit: 0 }; }, { guard });
  eq(seen, ['a', 'b'], 'a hook that triggers its own trigger does not recurse');
  eq(guard.busy, false, 'guard released');
}
{
  const guard = { busy: false };
  try { H.runHooks(L, 'sched', () => { throw new Error('x'); }, { guard }); } catch { /* the runner turns a throw into exit 2 */ }
  eq(guard.busy, false, 'guard released after a throw');
  const r = H.runHooks(L, 'sched', () => { throw new Error('boom'); });
  eq(r[0].exit, 2, 'a throw is exit 2');
}

console.log('history');
{
  let h = [];
  h = H.addHistory(h, { name: 'Alpha', text: 'A', at: '2024-07-15 09:00', exit: 0 });
  h = H.addHistory(h, { name: 'Beta', text: 'B', at: '2024-07-15 09:05', exit: 1 });
  eq(h.map(x => x.name), ['Beta', 'Alpha'], 'newest first');
  let big = []; for (let i = 0; i < 205; i++) big = H.addHistory(big, { name: 'n' + i, text: '', at: 't', exit: 0 });
  eq([big.length, big[0].name], [200, 'n204'], 'ring of 200');
  eq(H.historyRepeat(h, 1).text, 'A', 'repeat gives the script text of that row');
  eq(H.historyRepeat(h, 9), null, 'no such row');
}

console.log('groups');
eq(H.groupsOf(L), ['Daily', 'Weekly'], 'groups, sorted, empty ones left out');
eq(H.inGroup(L, 'Daily').map(s => s.id), ['a', 'b'], 'scripts of a group');
eq(H.inGroup(L, '').length, 4, 'empty group name = all');
{
  const g = H.putInGroup(L, ['d', 'c'], 'Weekly');
  eq(g.map(s => s.group || ''), ['Daily', 'Daily', 'Weekly', 'Weekly'], 'Put into group');
  eq(L[3].group, undefined, 'input untouched');
  eq(H.putInGroup(L, ['d'], '  ')[3].group, undefined, 'blank group name clears the group');
  const seen = [];
  const r = H.executeGroup(L, 'Daily', (s) => { seen.push(s.id); return { exit: s.id === 'a' ? 1 : 0 }; });
  eq(seen, ['a', 'b'], 'Execute group runs in table order');
  eq(r.exit, 1, 'worst exit of the group');
  const r2 = H.executeGroup(L, 'Daily', (s) => { seen.push('x' + s.id); return { exit: 2 }; });
  eq(r2.exit, 2, 'a failed script makes the group exit 2');
  eq(seen.slice(2), ['xa'], 'and stops the group');
  const sel = H.executeGroup(L, null, (s) => ({ exit: 0 }), { ids: ['d', 'a'] });
  eq(sel.rows.map(x => x.id), ['a', 'd'], 'multi-select runs in table order, not click order');
}

console.log('files');
eq(H.insertAt('ab', 'XY', 1), 'aXYb', 'Insert from file at the caret');
eq(H.insertAt('ab', 'XY', 99), 'abXY', 'caret past the end appends');
eq(H.loadFrom({ id: 'a', text: 'old', name: 'Alpha' }, 'new', 'C:/s/x.txt'), { id: 'a', text: 'new', name: 'Alpha', filePath: 'C:/s/x.txt' }, 'Load from file replaces the text, keeps the identity, records the path');
{
  const txt = H.fileListText([{ name: 'Alpha', filePath: 'C:/s/a.txt' }, { name: 'No file' }, { name: 'Tab\tName', filePath: 'b.txt' }]);
  eq(txt, 'Alpha\tC:/s/a.txt\nTab Name\tb.txt\n', 'library as a name + path list; scripts without a file are left out; tabs in names become blanks');
  eq(H.readFileList(txt), [{ name: 'Alpha', filePath: 'C:/s/a.txt' }, { name: 'Tab Name', filePath: 'b.txt' }], 'and back');
  const got = H.loadFileList(txt, (p) => (p === 'b.txt' ? 'BODY' : null));
  eq([got.scripts.map(s => [s.name, s.text, s.filePath]), got.missing], [[['Tab Name', 'BODY', 'b.txt']], ['Alpha']], 'load from file list: a readable file becomes a script, an unreadable one is reported');
}
eq(H.sameCode([{ id: 'a', code: 'X1' }, { id: 'b', code: 'x1' }], 'b', 'X1'), true, 'a code must be unique (case-insensitive)');
eq(H.sameCode([{ id: 'a', code: 'X1' }], 'a', 'X1'), false, 'own code is fine');

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
