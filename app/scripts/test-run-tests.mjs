// CODE-15 / T-08-14: scripts/run-tests.mjs (the parallel grouped runner) covers every suite and adds nothing that changes results.
//   node scripts/test-run-tests.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { discover, groupOf, GROUPS, FAST_GROUPS, OVERRIDE, SERIAL, TREE, EXTRA } from './run-tests.mjs';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(app, 'package.json'), 'utf8'));
let fail = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fail++; };
const runner = (...a) => spawnSync(process.execPath, [join(app, 'scripts', 'run-tests.mjs'), ...a], { cwd: app, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000 });

console.log('discovery');
const files = readdirSync(join(app, 'scripts')).filter(f => /^test-.+\.mjs$/.test(f));
const all = discover();
ok(files.every(f => all.some(s => s.file === f)), 'every scripts/test-*.mjs is discovered (' + files.length + ' files)');
ok(all.every(s => GROUPS.includes(s.group) || s.group === 'meta'), 'every suite lands in one of the ' + GROUPS.length + ' groups (or meta)');
ok(GROUPS.length === 8 && GROUPS.every(g => all.some(s => s.group === g)), 'eight named groups, none empty: ' + GROUPS.join(', '));
ok(groupOf('xer-brand-new') === 'io' && groupOf('server-brand-new') === 'server' && groupOf('brand-new-ui') === 'ui-browser' && groupOf('zz-unknown') === 'workspace', 'a new file is grouped by its name, unknown names fall into workspace');
const known = new Set(all.map(s => s.name));
for (const [label, names] of [['OVERRIDE', Object.keys(OVERRIDE)], ['SERIAL', SERIAL], ['TREE', TREE], ['EXTRA', Object.keys(EXTRA)]]) {
  const stale = names.filter(n => !known.has(n));
  ok(stale.length === 0, label + ' names only existing suites' + (stale.length ? ': ' + stale.join(', ') : ''));
}
// each npm test:* script that runs exactly one file of the fast groups is reached by the runner
const plain = Object.entries(pkg.scripts).filter(([k, v]) => k.startsWith('test:') && /^node (--[\w-]+ )*scripts\/[\w.-]+\.mjs$/.test(v.trim()));
const missed = plain.filter(([, v]) => !all.some(s => v.trim().endsWith('scripts/' + s.file)) && !/bench-(psplib|spider)|probe-parity|ui-props|licence-list|run-(tests|suites)\.mjs/.test(v));
ok(missed.length === 0, 'every single-file test:* npm script is a runner suite' + (missed.length ? ': ' + missed.map(m => m[0]).join(', ') : ''));
const flags = all.find(s => s.name === 'trial');
ok(flags && flags.args[0] === '--no-warnings', 'a suite runs with the node flags of its npm script (test:trial: --no-warnings)');

console.log('npm scripts');
ok(GROUPS.every(g => pkg.scripts['test:g:' + g] === 'node scripts/run-tests.mjs --group ' + g), 'test:g:<group> aliases for all eight groups');
ok(pkg.scripts.test === 'node scripts/run-suites.mjs' && pkg.scripts['test:fast-serial'] === 'node scripts/run-suites.mjs', 'npm test and test:fast-serial keep the sequential FAST gate');
ok(pkg.scripts['test:fast'] === 'node scripts/run-tests.mjs', 'test:fast runs the fast groups in parallel');
ok(FAST_GROUPS.every(g => GROUPS.includes(g)) && !FAST_GROUPS.includes('ui-browser') && !FAST_GROUPS.includes('perf'), 'the fast groups leave out ui-browser and perf');

console.log('runner');
const ls = runner('--list', '--json');
const by = JSON.parse(ls.stdout || '{}');
ok(ls.status === 0 && Object.values(by).flat().length === all.length, '--list --json prints every suite once (' + all.length + ')');
const one = runner('--group', 'engine', '--list', '--json');
ok(Object.keys(JSON.parse(one.stdout || '{}')).join() === 'engine', '--group engine --list selects that group only');
const bad = runner('--group', 'nope');
ok(bad.status === 2, 'an unknown group exits 2');
const r = runner('logic-gen', 'test:timeline', '-j', '2', '--json');
let out = {}; try { out = JSON.parse(r.stdout); } catch { /* checked below */ }
ok(r.status === 0 && out.results?.length === 2 && out.results.every(x => x.ok) && out.failed.length === 0, 'two suites by name (stem and npm name) run and pass, exit 0');
ok(/suite\s+group\s+result\s+seconds/.test(r.stderr) && /✓ all 2 suites passed/.test(r.stderr), 'one summary table on stderr with --json');
const f = runner('test:no-such-suite');
ok(f.status === 2, 'an unknown suite name exits 2');

console.log(fail ? '✗ ' + fail + ' check(s) failed' : 'all passed');
process.exit(fail ? 1 : 0);
