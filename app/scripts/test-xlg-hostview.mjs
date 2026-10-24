// XLG-231 / XLG-237: the Field and Contract windows open on the view the add-in ribbon names (props.cmd). Pure part of
// workspace/logic/hostView.js, then every Field / Contract ribbon command (and drop-down entry) of a field window F118-F143 is
// handled by its window: a tab list or section map that holds the slug, or a window with one view only.
// Usage: node scripts/test-xlg-hostview.mjs
import { readFileSync } from 'node:fs';
import { hostView, hostPick } from '../src/workspace/logic/hostView.js';
import { COMMANDS, menuItem } from '../src/workspace/xlhost/ribbon.js';

let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && got !== undefined ? '  [got ' + JSON.stringify(got) + ']' : '')); if (!c) fails++; };

ok(hostView({ cmd: 'dash' }, ['gantt', 'dash'], 'gantt') === 'dash', 'hostView: a known cmd picks its view');
ok(hostView({ cmd: 'nope' }, ['gantt', 'dash'], 'gantt') === 'gantt', 'hostView: an unknown cmd keeps the default');
ok(hostView(undefined, ['gantt'], 'gantt') === 'gantt' && hostView({}, ['gantt'], 'log') === 'log', 'hostView: standalone (no props / no cmd) keeps the default');
ok(hostPick({ cmd: 'ld' }, { ld: 'f132-ld' }) === 'f132-ld' && hostPick({ cmd: 'x' }, { ld: 1 }) === null, 'hostPick: the value for cmd, null otherwise');
ok(hostPick({ cmd: 'constructor' }, { ld: 1 }) === null && hostPick({ cmd: 'toString' }, {}) === null, 'hostPick: inherited keys never match');
ok(hostPick(null, { a: 1 }) === null, 'hostPick: no props');

// windows that are one view: the command opens the whole window
const WHOLE = { F141: ['curves'], F142: ['feeds'] };
// slugs another window shows: the disputes (XLG-181) live in F132; F133 hands excdisp to it
const ELSEWHERE = { F133: ['excdisp'] };
const src133 = readFileSync(new URL('../src/workspace/windows/F133Window.jsx', import.meta.url), 'utf8'), src132 = readFileSync(new URL('../src/workspace/windows/F132Window.jsx', import.meta.url), 'utf8');
ok(/cmd === 'excdisp' \? <F132Window/.test(src133) && /excdisp: 'f132-disp'/.test(src132), 'F133:excdisp opens F132 on the disputes');
const isField = (f) => /^F1(1[89]|2\d|3[0-5]|4[0-3])$/.test(f);
const all = COMMANDS.filter(c => (c.tab === 'field' || c.tab === 'contract') && isField(c.feature))
  .flatMap(c => [c, ...(c.menu || []).map(m => menuItem(c, m))]).filter(c => isField(c.feature));
const seen = new Set();
for (const c of all) {
  const key = c.feature + ':' + c.cmd; if (seen.has(key)) continue; seen.add(key);
  if ((WHOLE[c.feature] || []).includes(c.cmd)) { ok(true, key + ': the window is this one view'); continue; }
  if ((ELSEWHERE[c.feature] || []).includes(c.cmd)) { ok(true, key + ': shown by another window (checked above)'); continue; }
  const src = readFileSync(new URL('../src/workspace/windows/' + c.feature + 'Window.jsx', import.meta.url), 'utf8');
  const uses = /useHostView\(props|useHostScroll\(props|hostPick\(props/.test(src);
  const lists = new RegExp("(VIEWS|TABS|SECTIONS|ACCEPT) = [\\[{][^\\n]*\\b" + c.cmd + "\\b").test(src);
  ok(uses && lists, key + ': the window reads props.cmd and lists the slug', { uses, lists });
}
ok(seen.size >= 50, 'every field / contract command checked', seen.size);

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
