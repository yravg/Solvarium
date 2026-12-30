// CODE-15 / T-08-14: the fast way to run the test suites. Adds speed on top of what exists: every `test:*` npm script,
// scripts/run-suites.mjs (`npm run test:fast-serial`, the old sequential gate) and the CI steps stay as they are.
//
// Discovers every scripts/test-*.mjs, sorts it into a named group (derived from the file name + OVERRIDE below, so a new
// file is picked up on its own) and runs the suites IN PARALLEL, one process each (stdin closed, its own TMPDIR),
// longest first (times remembered in node_modules/.cache/run-tests-times.json). Suites on SERIAL run afterwards, alone.
//
//   node scripts/run-tests.mjs                     the fast groups (everything except ui-browser and perf)
//   node scripts/run-tests.mjs --group engine      one group (repeat --group, or --group engine,agent)
//   node scripts/run-tests.mjs --all               every group, incl. ui-browser (needs UI_URL) and perf
//   node scripts/run-tests.mjs --changed           only suites whose import graph reaches a file changed since origin/main
//   node scripts/run-tests.mjs --list              print group -> suites and exit
//   node scripts/run-tests.mjs --json              machine-readable result on stdout (table goes to stderr)
//   node scripts/run-tests.mjs engine xer test:tia only these suites (file stem or npm script name)
//   -j N / TEST_JOBS=N                             worker processes (default: CPUs - 1, capped by free memory)
//   --timeout S                                    per-suite limit in seconds (default 900)
//   --fixture-env FILE                             JSON mapping suite names to fixture environment overrides
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync, createWriteStream, statSync, rmSync } from 'node:fs';
import { dirname, join, resolve, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import os from 'node:os';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(app, '..');
const SCRIPTS = join(app, 'scripts');

export const GROUPS = ['engine', 'agent', 'io', 'workspace', 'server', 'analysis', 'ui-browser', 'perf'];
export const FAST_GROUPS = ['engine', 'agent', 'io', 'workspace', 'server', 'analysis'];

// First matching rule wins; anything unmatched is `workspace`. Rules look at the file stem (test-<stem>.mjs).
const RULES = [
  ['ui-browser', /-ui$|^e2e-|^review-ux$|^reports(-offline)?$/],
  ['perf', /^(perf-budget|singlefile-size|bench-|scenarios-all-files$)|-(worker|scale|clash)$/],
  ['server', /^(server|security|sandbox|roles$|plan-api|plan-ui|remote-store|trial|billing|alerts|inbound-alert|deploy|netlify-auth|upload-local|offline-zip|discord|team$|onboarding|help$)|-server$|-collab$/],
  ['agent', /^(agent|autoresearch|generative|whatif-review|objective|scn-unlimited)|-(agent|wire)$/],
  ['analysis', /^(analysis-|cleanse|pl-analysis|uncertainty|timelapse|tia$|curves|lookahead|baselines|report-health|portfolio)|-(risk|tia)$/],
  ['io', /^(xer|xml|spider|xlsx|scenario-xlsx|import-dispatch|synth-fixtures|finish-date|fonts|progress-attach|pl7-)|-io$/],
  ['engine', /^(engine|cpm-|arcl|crash|accel|halfstep|logic-gen|contract|history|network|schedule-builder|timeline|project-setup|level-now|progress$|projects$|revision-diff|rcpsp-rl$|solve-auto$)|-engine$/],
];
// Exceptions to the rules above, by stem.
export const OVERRIDE = {
  analysis: 'meta',            // runs every test-analysis-*.mjs in turn (each already its own suite here) incl. the browser test-analysis-ui
  acceptance: 'workspace',     // re-runs test-engine/agent/spider-rsc/ws-c10 inside itself (its own CI step)
  'plan-ui': 'server',
  'analysis-ui': 'ui-browser',
  'models-ui': 'ui-browser',
  'simple-mode-e': 'ui-browser', // board E browser walk (needs APP_URL), named without -ui
  'agent-hub-e2e': 'ui-browser',
  'native-schedule-theme': 'ui-browser',
  'print-density': 'ui-browser',
  'print-skins': 'ui-browser',
  'projects-density': 'ui-browser',
  'projects-pin': 'ui-browser',
  'property-entry': 'ui-browser',
  'scenario-packet': 'ui-browser',
  'simple-composer': 'ui-browser',
  'specialist-print': 'ui-browser',
  'system-one': 'agent',
  'signin-ticket': 'server',
  'server-pg': 'server',       // prints a notice and passes without DATABASE_URL
  'bridge-rs': 'server',       // Rust solvarium-bridge HTTP/stdio/catalog parity against server/bridge/ (SKIP without cargo)
  'parity-interchange': 'io',  // Track 3 real-world interchange round-trip (.slv/.xer/P6 XML/MSPDI/IFC/xlsx/csv)
  'parity-risk-montecarlo': 'analysis',
};
// Suites that must not overlap another suite: run one at a time after the parallel phase.
//   autoresearch     rewrites autoresearch/train.mjs (imported by src/agent/agent.js) for a moment
//   the rest         assert tight wall-clock bounds (ms < 1 .. 250) that a loaded machine can miss
// (pl6-worker stays parallel: its spawn counters are per process and its one clock check is best-of-3 under 1 s;
//  it is the longest suite, ~3 min, so it starts first.)
export const SERIAL = ['autoresearch', 'pl3-gantt', 'pl3-gantt-ui', 'pl2-schedule', 'timeline', 'analysis-benchmark', 'analysis-montecarlo', 'benchmark', 'cpm-incremental', 'nfr-gates', 'ws-c01', 'grid-undo-modal', 'rust-io-schedgen-parity', 'rust-analysis-parity', 'simple-schedule-theme'];

// --changed: suites that scan the whole src tree (no import edge to a new file), run whenever anything under src/ changed
export const TREE = ['dead', 'safe', 'ids', 'contract', 'security', 'finish-date', 'locale-parity', 'layering'];

// first-run ordering hint (ms) for the long suites, before node_modules/.cache/run-tests-times.json exists
const LONG = { 'pl6-worker': 200000, 'generative-order': 90000, 'security-ops': 50000, 'perf-budget': 40000, 'singlefile-size': 40000, deploy: 30000, 'analysis-montecarlo': 30000, 'airl-clash': 20000, 'pl5-worker': 20000 };

export function groupOf(stem) {
  if (OVERRIDE[stem]) return OVERRIDE[stem];
  for (const [g, re] of RULES) if (re.test(stem)) return g;
  return 'workspace';
}

const pkg = JSON.parse(readFileSync(join(app, 'package.json'), 'utf8'));
// node flags of the npm script that runs exactly this file (`node --no-warnings scripts/test-x.mjs`), so a suite runs as `npm run` would
function flagsOf(file) {
  for (const line of Object.values(pkg.scripts)) {
    const m = line.trim().match(/^node((?: --[\w-]+)*) scripts\/([\w.-]+\.mjs)$/);
    if (m && m[2] === file) return m[1].trim().split(' ').filter(Boolean);
  }
  return [];
}

// Gates whose npm script runs a file not named test-*.mjs (CI steps test:dead, test:airl-clash): name -> [file, group].
// The owner-machine benchmarks (bench-psplib.mjs, bench-spider.mjs) read local datasets and stay out on purpose.
export const EXTRA = { dead: ['check-dead.mjs', 'workspace'], 'airl-clash': ['airl-clash.mjs', 'perf'] };

export function discover() {
  const files = readdirSync(SCRIPTS).filter(f => /^test-.+\.mjs$/.test(f)).map(f => [f.slice(5, -4), f, null]);
  for (const [stem, [f, g]] of Object.entries(EXTRA)) if (existsSync(join(SCRIPTS, f))) files.push([stem, f, g]);
  return files.sort((a, b) => a[0].localeCompare(b[0])).map(([stem, f, g]) =>
    ({ name: stem, file: f, group: g || groupOf(stem), serial: SERIAL.includes(stem), args: [...flagsOf(f), join('scripts', f)] }));
}

// ---- import graph (for --changed): static + dynamic imports and every string literal that names an existing source file
const CODE = /\.(m?jsx?|json|css)$/;
function edges(file) {
  let txt; try { txt = readFileSync(file, 'utf8'); } catch { return []; } // unreadable: no edges
  const out = new Set(), dir = dirname(file);
  for (const m of txt.matchAll(/['"`]([^'"`\s]+\.(?:m?jsx?|json|css))['"`]/g)) {
    const s = m[1];
    for (const base of [dir, join(app, 'src'), app, repo]) {
      const p = resolve(base, s);
      if (existsSync(p) && statSync(p).isFile()) { out.add(p); break; }
    }
  }
  for (const m of txt.matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
    for (const ext of ['', '.js', '.jsx', '.mjs', '/index.js']) {
      const p = resolve(dir, m[1] + ext);
      if (existsSync(p) && statSync(p).isFile()) { out.add(p); break; }
    }
  }
  return [...out].filter(p => CODE.test(p) && !p.includes(sep + 'node_modules' + sep));
}
function reach(entry, memo) {
  const seen = new Set([entry]), todo = [entry];
  while (todo.length) {
    const f = todo.pop();
    if (!memo.has(f)) memo.set(f, edges(f));
    for (const n of memo.get(f)) if (!seen.has(n)) { seen.add(n); todo.push(n); }
  }
  return seen;
}
function changedFiles(base) {
  const git = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' }).split('\n').filter(Boolean);
  const mb = git('merge-base', base, 'HEAD')[0];
  return [...new Set([...git('diff', '--name-only', mb), ...git('ls-files', '--others', '--exclude-standard')])].map(f => resolve(repo, f));
}

// ---- CLI (only when run directly, so other scripts can import discover() / groupOf())
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();

async function main() {
  // ---- args
  const argv = process.argv.slice(2);
  const opt = { groups: [], names: [], skip: [], jobs: Number(process.env.TEST_JOBS) || 0, timeout: 900, base: 'origin/main' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--group' || a === '-g') opt.groups.push(...argv[++i].split(','));
    else if (a === '-j' || a === '--jobs') opt.jobs = Number(argv[++i]);
    else if (a === '--timeout') opt.timeout = Number(argv[++i]);
    else if (a === '--base') opt.base = argv[++i];
    else if (a === '--fixture-env') {
      opt.fixtureEnv = argv[++i];
      if (!opt.fixtureEnv || opt.fixtureEnv.startsWith('--')) throw new Error('--fixture-env requires a JSON file');
    }
    else if (a === '--skip') opt.skip.push(...argv[++i].split(','));
    else if (a.startsWith('--')) opt[a.slice(2)] = true;
    else opt.names.push(a.replace(/^test:/, '').replace(/^test-/, '').replace(/\.mjs$/, ''));
  }
  const say = opt.json ? (s) => process.stderr.write(s + '\n') : (s) => console.log(s);
  const all = discover();
  const bad = opt.groups.filter(g => !GROUPS.includes(g) && g !== 'meta');
  if (bad.length) { say('unknown group ' + bad.join(', ') + '; groups: ' + GROUPS.join(', ')); process.exit(2); }
  const fixtureEnv = opt.fixtureEnv ? JSON.parse(readFileSync(resolve(opt.fixtureEnv), 'utf8')) : {};
  if (!fixtureEnv || typeof fixtureEnv !== 'object' || Array.isArray(fixtureEnv)) throw new Error('Fixture environment must map suite names to objects');
  for (const [name, entries] of Object.entries(fixtureEnv)) {
    if (!all.some(suite => suite.name === name) && !Object.hasOwn(pkg.scripts, name)) throw new Error('Unknown fixture suite ' + name);
    if (!entries || typeof entries !== 'object' || Array.isArray(entries)
      || Object.values(entries).some(value => typeof value !== 'string' && value !== null)) {
      throw new Error('Fixture variables for ' + name + ' must be strings or null');
    }
  }

  let suites;
  if (opt.names.length) {
    suites = [];
    for (const n of opt.names) {
      const s = all.find(x => x.name === n);
      if (s) { suites.push(s); continue; }
      const line = pkg.scripts['test:' + n]; // an npm script that is not one plain file (test:ws-c06, test:guards ...): its own line
      if (line) suites.push({ name: 'test:' + n, group: '-', serial: false, shell: line });
      else { say('✗ no suite ' + n); process.exit(2); }
    }
  } else {
    const groups = opt.groups.length ? opt.groups : opt.all ? GROUPS : FAST_GROUPS;
    suites = all.filter(s => groups.includes(s.group));
  }
  suites = suites.filter(s => !opt.skip.includes(s.name));
  if (opt.changed) {
    const changed = changedFiles(opt.base);
    const wide = changed.some(f => /(^|[\\/])(package(-lock)?\.json|vite\.config\.js)$/.test(f));
    if (!wide) {
      const memo = new Map(), set = new Set(changed);
      const src = changed.some(f => f.startsWith(join(app, 'src') + sep));
    suites = suites.filter(s => (src && TREE.includes(s.name)) || (s.file && [...reach(join(SCRIPTS, s.file), memo)].some(f => set.has(f))));
    }
    say(`--changed: ${changed.length} file(s) changed since ${opt.base}${wide ? ' (package.json / vite config: every suite)' : ''} -> ${suites.length} suite(s)`);
  }
  if (opt.list) { // with --group / --changed / names: a dry run of that selection
    const pick = opt.names.length || opt.groups.length || opt.changed || opt.all ? suites : all;
    const by = {};
    for (const s of pick) (by[s.group] ||= []).push(s.name + (s.serial ? ' (serial)' : ''));
    if (opt.json) console.log(JSON.stringify(by, null, 1));
    else for (const g of [...GROUPS, 'meta', '-']) if (by[g] || (pick === all && g !== '-')) console.log(`${g} (${(by[g] || []).length}): ${(by[g] || []).join(' ')}`);
    process.exit(0);
  }
  if (!suites.length) { say('no suites to run'); if (opt.json) console.log(JSON.stringify({ results: [], wallMs: 0, failed: [] })); process.exit(0); }

  // ---- workers: CPUs - 1, capped by free memory (~350 MB per node suite)
  const memCap = Math.max(1, Math.floor(os.freemem() / (350 * 2 ** 20)));
  const jobs = Math.max(1, opt.jobs || Math.min(os.cpus().length - 1, memCap));

  const cacheDir = join(app, 'node_modules', '.cache');
  const timesFile = join(cacheDir, 'run-tests-times.json');
  let times = {}; try { times = JSON.parse(readFileSync(timesFile, 'utf8')); } catch { /* first run: no timings yet */ }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const tmpRoot = join(process.env.TMPDIR || os.tmpdir(), 'run-tests', stamp);
  mkdirSync(tmpRoot, { recursive: true });

  function runOne(s) {
    return new Promise((done) => {
      const tmp = join(tmpRoot, s.name.replace(/[:/]/g, '_'));
      mkdirSync(tmp, { recursive: true });
      const log = join(tmpRoot, s.name.replace(/[:/]/g, '_') + '.log');
      const out = createWriteStream(log);
      const env = { ...process.env };
      for (const [key, value] of Object.entries(fixtureEnv[s.name] ?? {})) {
        if (value === null) delete env[key];
        else env[key] = value;
      }
      Object.assign(env, { TMPDIR: tmp, TEMP: tmp, TMP: tmp, FORCE_COLOR: '0' });
      const t0 = Date.now();
      const child = s.shell
        ? spawn(s.shell, { cwd: app, shell: true, env, stdio: ['ignore', 'pipe', 'pipe'] })
        : spawn(process.execPath, s.args, { cwd: app, env, stdio: ['ignore', 'pipe', 'pipe'] });
      let tail = '';
      const keep = (b) => { out.write(b); tail = (tail + b.toString()).slice(-6000); };
      child.stdout.on('data', keep); child.stderr.on('data', keep);
      const timer = setTimeout(() => { tail += '\n[run-tests] timed out after ' + opt.timeout + ' s'; child.kill('SIGKILL'); }, opt.timeout * 1000);
      child.on('close', (code, signal) => {
        clearTimeout(timer); out.end();
        const ms = Date.now() - t0;
        try { rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) { tail += '\n[run-tests] could not remove ' + tmp + ': ' + e.code; } // a browser suite on Windows can leave a locked profile; never abort the run for it
        done({ name: s.name, group: s.group, code: code ?? (signal ? 1 : 0), ok: code === 0, ms, log, tail });
      });
    });
  }

  async function pool(list, n, onDone) {
    const est = (s) => times[s.name] || LONG[s.name] || 5000;
    const q = [...list].sort((a, b) => est(b) - est(a)); // longest first
    const res = [];
    await Promise.all(Array.from({ length: Math.min(n, q.length) }, async () => {
      while (q.length) { const r = await runOne(q.shift()); res.push(r); onDone(r); }
    }));
    return res;
  }

  const par = suites.filter(s => !s.serial), ser = suites.filter(s => s.serial);
  say(`run-tests: ${suites.length} suites (${par.length} parallel on ${jobs} workers, ${ser.length} serial) · logs ${tmpRoot}`);
  const T0 = Date.now();
  let n = 0;
  const tick = (r) => say(`${r.ok ? '✓' : '✗'} [${String(++n).padStart(3)}/${suites.length}] ${r.name.padEnd(28)} ${(r.ms / 1000).toFixed(1).padStart(6)} s`);
  const results = [...await pool(par, jobs, tick), ...await pool(ser, 1, tick)];
  const wallMs = Date.now() - T0;

  for (const r of results) times[r.name] = r.ms;
  try { mkdirSync(cacheDir, { recursive: true }); writeFileSync(timesFile, JSON.stringify(times, null, 1)); } catch { /* read-only node_modules: ordering just falls back to defaults */ }

  // ---- summary
  results.sort((a, b) => a.group.localeCompare(b.group) || b.ms - a.ms);
  const failed = results.filter(r => !r.ok);
  const sumMs = results.reduce((t, r) => t + r.ms, 0);
  say('\n' + 'suite'.padEnd(30) + 'group'.padEnd(12) + 'result'.padEnd(8) + 'seconds');
  for (const r of results) say(r.name.padEnd(30) + r.group.padEnd(12) + (r.ok ? 'pass' : 'FAIL ' + r.code).padEnd(8) + (r.ms / 1000).toFixed(1).padStart(7));
  for (const r of failed) say(`\n──── ${r.name} (exit ${r.code}) · ${r.log}\n` + r.tail.trimEnd().split('\n').slice(-25).join('\n'));
  say(`\n${failed.length ? '✗ ' + failed.length + ' of ' + results.length + ' failed: ' + failed.map(r => r.name).join(', ') : '✓ all ' + results.length + ' suites passed'}` +
    ` · wall ${(wallMs / 1000).toFixed(0)} s (suites add up to ${(sumMs / 1000).toFixed(0)} s, ${jobs} workers)`);
  if (opt.json) console.log(JSON.stringify({ wallMs, jobs, failed: failed.map(r => r.name), results: results.map(({ tail, ...r }) => r) }, null, 1));
  process.exit(failed.length ? 1 : 0);
}
