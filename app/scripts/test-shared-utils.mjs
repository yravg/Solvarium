// CODE-17: one shared module per basic helper (util/csv.js, util/dates.js, util/money.js, util/download.js). The helpers give what the
// local copies gave, and no module keeps its own copy of csvCell / isoOf / addDays / a browser download.
import { readFileSync, readdirSync } from 'node:fs';
import { csvCell, csvText } from '../src/util/csv.js';
import { isoOfMs, isoOfDay, isoAddDays, utcOfIso, DAY_MS } from '../src/util/dates.js';
import { r2, fmtMoney, centsText } from '../src/util/money.js';
import { downloadFile } from '../src/util/download.js';
import { fmtMoney as ctxMoney, r2 as ctxR2 } from '../src/workspace/logic/ctx.js';
import { addDays as storeAddDays } from '../src/projects/store.js';
import { addDaysIso } from '../src/analysis/forensics/rev.js';

let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) fails++; console.log((c ? '  ok   ' : '  FAIL ') + m); };

console.log('csv');
ok(csvCell('a') === 'a' && csvCell(null) === '' && csvCell(3) === '3', 'plain cells unquoted; null is empty');
ok(csvCell('a,b') === '"a,b"' && csvCell('say "x"') === '"say ""x"""' && csvCell('l1\nl2') === '"l1\nl2"', 'comma, quote and LF quoted');
ok(csvCell('l1\rl2') === '"l1\rl2"', 'a CR is quoted too (the copies that missed it broke the row in Excel)');
ok(csvCell('=1+2') === "'=1+2" && csvCell('@SUM(A1)') === "'@SUM(A1)" && csvCell('+x') === "'+x" && csvCell('-cmd') === "'-cmd", 'a text cell that starts with = + - @ is prefixed with a quote (CSV injection)');
ok(csvCell('-2') === '-2' && csvCell(-2) === '-2' && csvCell('+1.5') === '+1.5' && csvCell('=a,b') === `"'=a,b"`, 'plain numbers stay; a prefixed cell is still quoted');
ok(csvText([['a', 'b'], ['1', 'x,y']]) === 'a,b\r\n1,"x,y"\r\n' && csvText([['a']], { bom: true, trailing: false }) === '\uFEFFa', 'csvText: CRLF, trailing line end, BOM option');

console.log('dates');
ok(isoOfMs(Date.UTC(2024, 6, 15)) === '2024-07-15' && utcOfIso('2024-07-15') === Date.UTC(2024, 6, 15) && utcOfIso('nope') === null, 'ISO <-> UTC ms');
ok(isoAddDays('2024-02-27', 3) === '2024-03-01' && isoAddDays('2024-07-15', -1) === '2024-07-14', 'isoAddDays crosses months, goes back');
ok(isoOfDay(Date.UTC(2024, 6, 15), 10) === '2024-07-25' && isoOfDay(0, null) === '' && DAY_MS === 86400000, 'isoOfDay; a missing day is empty');
ok(storeAddDays === isoAddDays && addDaysIso === isoAddDays, 'projects/store addDays and forensics addDaysIso are the shared helper');

console.log('money');
ok(r2(1.005) === 1.01 && r2(-1.005) === -1.01 && r2('x') === 0, 'r2: half away from zero, float noise immune');
ok(fmtMoney(1234.5) === '1,234.50' && fmtMoney(-2) === '-2.00' && fmtMoney(null) === '–' && fmtMoney(1234.5, 0) === '1,235', 'fmtMoney');
ok(ctxMoney === fmtMoney && ctxR2 === r2, 'workspace/logic/ctx.js re-exports the shared money helpers');
ok(centsText(123456) === '1,234.56' && centsText(5) === '0.05', 'centsText');

console.log('download');
ok(downloadFile('a.csv', 'x') === undefined, 'a no-op outside the DOM');

console.log('no local copies');
{
  const root = new URL('../src/', import.meta.url);
  const files = readdirSync(root, { recursive: true }).map(f => String(f).replace(/\\/g, '/')).filter(f => /\.(js|jsx)$/.test(f) && !f.startsWith('util/'));
  // engine/engine.js and io/xer.js are frozen (engine rule / owner of the XER writer): their copies stay until those files are split (CODE-11)
  const FROZEN = new Set(['engine/engine.js', 'io/xer.js']);
  const BAD = [
    [/const csvCell = \(v\) => \{ const s = String/, 'csvCell'],
    [/=> new Date\(Date\.parse\((iso|startISO) \+ 'T00:00:00Z'\) \+ (n|d) \* (DAY|86400000|864e5)\)\.toISOString\(\)\.slice\(0, 10\)/, 'addDays / isoOf'],
    [/^(export )?function download\(name, /m, 'browser download'],
    [/const money = \(c\) => \(c \/ 100\)\.toLocaleString/, 'money'],
  ];
  const bad = [];
  for (const f of files) {
    if (FROZEN.has(f)) continue;
    const t = readFileSync(new URL(f, root), 'utf8');
    for (const [re, what] of BAD) if (re.test(t)) bad.push(f + ' ' + what);
  }
  ok(!bad.length, files.length + ' modules: no local copy of the shared helpers' + (bad.length ? ' -> ' + bad.join('; ') : ''));
}
console.log(fails ? `\n${fails} of ${n} FAILED` : `\nall ${n} passed`);
process.exit(fails ? 1 : 0);
