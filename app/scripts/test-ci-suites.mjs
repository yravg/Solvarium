// QA-20: every `test:*` npm script is a step of .github/workflows/test.yml or is listed in NOT_IN_CI with a reason;
// the FAST gate (`npm test`) names only real scripts; NOT_IN_CI holds no stale or contradicting entries.
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { FAST, NOT_IN_CI } from './ci-suites.mjs';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(app, 'package.json'), 'utf8'));
const yml = readFileSync(join(app, '..', '.github', 'workflows', 'test.yml'), 'utf8');
let fail = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fail++; };

const tests = Object.keys(pkg.scripts).filter(n => n.startsWith('test:'));
const stepped = new Set([...yml.matchAll(/npm run ([\w:.-]+)/g)].map(m => m[1]));
const fileOf = (n) => ((pkg.scripts[n] || '').match(/scripts\/[\w./-]+\.mjs/) || [])[0];
const inCi = (n) => stepped.has(n) || (!!fileOf(n) && pkg.scripts[n].trim() === 'node ' + fileOf(n) && yml.includes(fileOf(n)));

const missing = tests.filter(n => !inCi(n) && !NOT_IN_CI[n]);
ok(missing.length === 0, 'every test:* script runs in CI or is on NOT_IN_CI' + (missing.length ? ': missing ' + missing.join(', ') : ' (' + tests.length + ' scripts)'));
const both = Object.keys(NOT_IN_CI).filter(inCi);
ok(both.length === 0, 'NOT_IN_CI holds no script that CI runs' + (both.length ? ': ' + both.join(', ') : ''));
const stale = Object.keys(NOT_IN_CI).filter(n => !pkg.scripts[n]);
ok(stale.length === 0, 'NOT_IN_CI names only existing scripts' + (stale.length ? ': ' + stale.join(', ') : ''));
ok(Object.values(NOT_IN_CI).every(r => typeof r === 'string' && r.length > 10), 'every NOT_IN_CI entry says why');
const badFast = FAST.filter(n => !pkg.scripts[n]);
ok(badFast.length === 0, 'FAST names only existing scripts' + (badFast.length ? ': ' + badFast.join(', ') : ''));
const fastOut = FAST.filter(n => !inCi(n));
ok(fastOut.length === 0, 'every FAST suite is also a CI step' + (fastOut.length ? ': ' + fastOut.join(', ') : ''));
ok(pkg.scripts.test === 'node scripts/run-suites.mjs', 'npm test runs the FAST gate (scripts/run-suites.mjs)');
const ghost = [...stepped].filter(n => !pkg.scripts[n]);
ok(ghost.length === 0, 'test.yml runs no missing npm script' + (ghost.length ? ': ' + ghost.join(', ') : ''));
// CLAUDE.md names test:generative as a must-stay-green gate: it must be a CI step (the review found it was not)
ok(stepped.has('test:generative') && stepped.has('test:agent-apply') && stepped.has('test:network'), 'test:generative, test:agent-apply, test:network are CI steps');

console.log(fail ? '✗ ' + fail + ' check(s) failed' : 'all passed');
process.exit(fail ? 1 : 0);
