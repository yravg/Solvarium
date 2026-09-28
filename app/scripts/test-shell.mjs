// Shell helpers: predecessor text, P6 date format, next-step picker. Usage: npm run test:shell
import { parsePredText, describeLinks } from '../src/util/preds.js';
import { fmtDayP6, pickNextAction } from '../src/util/shell.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const ids = new Set(['A1', 'A2', 'A3', 'A4', 'HU1120']);
const p = (t, self = 'A1') => parsePredText(t, self, ids, 'A');

console.log('parsePredText');
ok(eq(p('A4SS+3').links, [{ id: 'A4', type: 'SS', lag: 3 }]), 'A4SS+3 → SS +3');
ok(eq(p('A2').links, [{ id: 'A2', type: 'FS', lag: 0 }]), 'bare id → FS 0');
ok(eq(p('3').links, [{ id: 'A3', type: 'FS', lag: 0 }]), 'bare number takes the prefix');
ok(eq(p('A4 FF - 2').links, [{ id: 'A4', type: 'FF', lag: -2 }]), 'spaces + negative lag');
ok(eq(p('A2, A3sf').links.map(l => l.type), ['FS', 'SF']), 'list + lower-case type');
ok(eq(p('A99').errors, ['unknown predecessor A99']), 'unknown id');
ok(eq(p('A1').errors, ['links to itself']), 'self link');
ok(eq(p('x!y').errors, ['cannot parse "x!y"']), 'garbage token');
ok(eq(p('HU1120FS+1').links, [{ id: 'HU1120', type: 'FS', lag: 1 }]), 'P6-style id');
ok(eq(p('').links, []) && p('').errors.length === 0, 'empty cell');
ok(describeLinks(p('A4SS+3, A2').links) === 'A4 · Start-to-Start · +3 d; A2 · Finish-to-Start', 'describeLinks');

console.log('fmtDayP6');
ok(fmtDayP6(Date.UTC(2024, 6, 15)) === '15-Jul-24', '15-Jul-24');
ok(fmtDayP6(Date.UTC(2025, 0, 3)) === '03-Jan-25', '03-Jan-25');

console.log('pickNextAction');
const base = { kind: 'cpm', overN: 0, penalty: 0, gap: 0, hasDeadline: true };
ok(pickNextAction({ ...base, overN: 29 }) === 'level', 'CPM + overload → level');
ok(pickNextAction({ ...base, overN: 29, penalty: 5000 }) === 'level', 'overload beats deadline');
ok(pickNextAction({ ...base, kind: 'leveled', penalty: 5000, gap: 8 }) === 'accelerate', 'deadline beats optimize');
ok(pickNextAction({ ...base, kind: 'leveled', gap: 8 }) === 'optimize', 'leveled with gap → optimize');
ok(pickNextAction({ ...base, kind: 'optimized', gap: 8 }) === null, 'optimized → nothing');
ok(pickNextAction({ ...base, kind: 'leveled', gap: 0 }) === null, 'leveled without gap → nothing');
ok(pickNextAction({ ...base, kind: 'busy', overN: 9 }) === null, 'busy → nothing');
ok(pickNextAction({ ...base, kind: 'leveled', hasDeadline: false, penalty: 0, gap: 3 }) === 'optimize', 'no deadline → never accelerate');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
