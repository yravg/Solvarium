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

console.log('uploadGuard (T-12-03)');
{
  const { guardUpload, sizeProblem, MAX_UPLOAD_BYTES } = await import('../src/io/uploadGuard.js');
  const enc = (t) => new TextEncoder().encode(t);
  const exe = new Uint8Array([0x4D, 0x5A, 0x90, 0, 3, 0, 0, 0]);
  ok(/named \.xer but its content/.test(guardUpload(exe, 'plan.xer') || ''), 'renamed .exe as .xer is refused, naming the reason');
  ok(/named \.sm/.test(guardUpload(exe, 'plan.sm') || ''), 'renamed .exe as .sm is refused (binary)');
  ok(/cannot open \.exe/.test(guardUpload(exe, 'setup.exe') || ''), 'an .exe is refused as unsupported');
  ok(/empty/.test(guardUpload(new Uint8Array(0), 'a.xer') || ''), 'an empty file is refused');
  ok(/up to 50 MB/.test(sizeProblem(MAX_UPLOAD_BYTES + 1) || '') && sizeProblem(12e6) === null, 'over the size limit is refused; the 11.2 MB largest fixture fits');
  ok(guardUpload(enc('ERMHDR\t19.12'), 'p.xer') === null, 'a P6 .xer passes');
  ok(guardUpload(enc('\uFEFFERMHDR\t8.0'), 'p.xer') === null, 'a P6 .xer with a BOM passes');
  ok(guardUpload(new Uint8Array([0x50, 0x4B, 3, 4, 0]), 'g.xlsx') === null && guardUpload(new Uint8Array([0x50, 0x4B, 3, 4]), 'g.xlsm') === null, 'an .xlsx/.xlsm zip passes');
  ok(guardUpload(enc('{"activities":[]}'), 's.json') === null && guardUpload(enc('<?xml version="1.0"?><P/>'), 'p.xml') === null, 'Spider .json and .xml pass');
  ok(guardUpload(enc('jobs (incl. supersource/sink ):  32'), 'j30.sm') === null, 'a PSPLIB .sm passes');
  ok(/named \.xlsx/.test(guardUpload(enc('hello'), 'fake.xlsx') || ''), 'a text file renamed .xlsx is refused');
}

console.log('App shell split (T-08-01)');
{
  const { readFileSync, readdirSync } = await import('fs');
  const dir = new URL('../src/', import.meta.url);
  const app = readFileSync(new URL('App.jsx', dir), 'utf8');
  const mods = readdirSync(new URL('state/', dir)).map(f => [f, readFileSync(new URL('state/' + f, dir), 'utf8')]);
  const lines = (s) => s.split('\n').length;
  ok(lines(app) <= 800 && mods.every(([, s]) => lines(s) <= 800), 'App.jsx and every src/state module stay at or under 800 lines (App ' + lines(app) + ')');
  // Each group's methods are bound onto the instance: a name defined twice would silently replace the other.
  const names = mods.flatMap(([f, s]) => [...s.matchAll(/^  (?:async )?([A-Za-z_$][\w$]*)\(/gm)].map(m => m[1] + ' (' + f + ')'));
  const classNames = [...app.matchAll(/^  (?:async )?([A-Za-z_$][\w$]*)(?:\(| = )/gm)].map(m => m[1]);
  const seen = new Map(), dup = [];
  for (const n of names) { const k = n.split(' ')[0]; if (seen.has(k) || classNames.includes(k)) dup.push(n); seen.set(k, n); }
  ok(names.length > 100 && dup.length === 0, names.length + ' state methods, no name defined twice' + (dup.length ? ' — ' + dup.join(', ') : ''));
  const groups = [...app.matchAll(/import \{ (\w+) \} from '\.\/state\/\w+\.jsx?';/g)].map(m => m[1]).filter(g => g !== 'mixin');
  const mixed = (app.match(/_mixins = mixin\(this, ([^)]*)\)/) || [, ''])[1].split(', ');
  ok(groups.length >= 10 && groups.every(g => mixed.includes(g)), 'every imported state group is mixed into App (' + groups.length + ')');
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
