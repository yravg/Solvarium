// Build gate: every app/src/**/*.js|jsx|mjs must parse with the installed esbuild (a file nothing imports can still break the build).
// Proves the check fails on a planted syntax error in a temp copy, passes on the real tree, and stays under 10 s.
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'fs';
import { tmpdir, loadavg, cpus } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { parseErrors } from './lib-parse-gate.mjs';

const src = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
let fail = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fail++; };

const tmp = mkdtempSync(join(tmpdir(), 'parse-gate-'));
try {
  mkdirSync(join(tmp, 'a'));
  writeFileSync(join(tmp, 'a', 'good.js'), 'export const x = () => { return 1; };\n');
  writeFileSync(join(tmp, 'a', 'good.jsx'), 'export const V = () => <div>{1}</div>;\n');
  ok(parseErrors(tmp).files === 2 && parseErrors(tmp).errors.length === 0, 'a clean temp tree parses (.js and .jsx)');
  writeFileSync(join(tmp, 'a', 'unclosed.js'), 'export function f() {\n  if (1) {\n    return 1;\n}\n');
  writeFileSync(join(tmp, 'a', 'dup.jsx'), 'const a = 1;\nconst a = 2;\nexport default a;\n');
  const bad = parseErrors(tmp).errors.map(e => e.file.replace(/\\/g, '/')).sort();
  ok(bad.length === 2 && bad[0].endsWith('a/dup.jsx') && bad[1].endsWith('a/unclosed.js'), 'an unclosed brace and a duplicate declaration are both reported: ' + bad.join(', '));
} finally { rmSync(tmp, { recursive: true, force: true }); }

const t0 = Date.now();
const real = parseErrors(src);
const ms = Date.now() - t0;
ok(real.files > 500, 'the real tree is walked (' + real.files + ' files)');
ok(real.errors.length === 0, 'every src file parses' + real.errors.map(e => '\n      ' + e.file + ': ' + e.message).join(''));
// wall-clock budget; on a machine already loaded past 2 per core (other builds running) the figure is reported, not judged
const busy = loadavg()[0] / cpus().length > 2;
ok(ms < 10000 || busy, (ms < 10000 ? 'under 10 s' : 'over 10 s but the machine is overloaded, not judged') + ' (' + ms + ' ms)');
process.exit(fail ? 1 : 0);
