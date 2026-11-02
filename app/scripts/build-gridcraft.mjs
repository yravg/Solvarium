// GridCraft web output for the F182 window (roadmap docs/roadmap/gridcraft-link.md, step 4).
// One upstream pin: yraverageMilestone `crafts/NOTICE.md` holds the commit. This script puts the upstream web app at that commit into
// app/public/gridcraft/ (gitignored, never committed; Vite serves it in dev and copies it into dist) and writes gridcraft.build.json next
// to it: { app, commit, source }. A deploy copies that folder; the server never compiles.
//   node scripts/build-gridcraft.mjs            ensure the output matches the pin (copy a stamped build, else trunk build)
//   node scripts/build-gridcraft.mjs --check    exit 0 when the output matches the pin, 1 when not (builds nothing)
//   node scripts/build-gridcraft.mjs --from DIR copy a stamped build (a CI artifact); same as env GRIDCRAFT_ARTIFACT
// Env: GRIDCRAFT_MILESTONE_DIR = the Milestone checkout (default ../yraverageMilstoneV2 beside this repo's root).
// Upstream is built unmodified, no patch. Needs git, cargo, the wasm32-unknown-unknown target and trunk (cargo install trunk --locked).
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const OUT = join(APP, 'public', 'gridcraft');
export const STAMP = 'gridcraft.build.json';
export const REPO = 'https://github.com/storytold/gridcraft';
const SRC = join(APP, '.gridcraft', 'src');

/** The GridCraft commit in the `| GridCraft | url | sha | licence |` row of crafts/NOTICE.md, or null. */
export function parsePin(notice) {
  const m = /^\|\s*GridCraft\s*\|[^|\n]*\|\s*([0-9a-f]{40})\s*\|/mi.exec(String(notice || ''));
  return m ? m[1].toLowerCase() : null;
}

export const milestoneDir = (env = process.env) => resolve(env.GRIDCRAFT_MILESTONE_DIR || join(APP, '..', '..', 'yraverageMilstoneV2'));

export function readPin(dir = milestoneDir()) {
  const f = join(dir, 'crafts', 'NOTICE.md');
  if (!existsSync(f)) throw new Error('Milestone crafts/NOTICE.md not found at ' + f + ' (set GRIDCRAFT_MILESTONE_DIR)');
  const pin = parsePin(readFileSync(f, 'utf8'));
  if (!pin) throw new Error('no GridCraft commit in ' + f);
  return pin;
}

/** { ok, commit, reason }: is `dir` a GridCraft build (index.html and a stamp) at the pinned commit? */
export function checkOutput(dir, pin) {
  const stamp = join(dir, STAMP);
  if (!existsSync(join(dir, 'index.html'))) return { ok: false, commit: null, reason: 'no index.html in ' + dir };
  if (!existsSync(stamp)) return { ok: false, commit: null, reason: 'no ' + STAMP + ' in ' + dir };
  let s; try { s = JSON.parse(readFileSync(stamp, 'utf8')); } catch { return { ok: false, commit: null, reason: STAMP + ' is not JSON' }; }
  const commit = String(s && s.commit || '').toLowerCase();
  if (s.app !== 'gridcraft' || !/^[0-9a-f]{40}$/.test(commit)) return { ok: false, commit: null, reason: STAMP + ' is malformed' };
  return commit === pin ? { ok: true, commit, reason: '' } : { ok: false, commit, reason: 'built from ' + commit.slice(0, 12) + ', pin is ' + pin.slice(0, 12) };
}

export const writeStamp = (dir, commit, source) => writeFileSync(join(dir, STAMP), JSON.stringify({ app: 'gridcraft', commit, source, builtAt: new Date().toISOString() }, null, 2) + '\n');

const git = (args) => spawnSync('git', args, { encoding: 'utf8' });
const cargoBin = (name) => join(homedir(), '.cargo', 'bin', process.platform === 'win32' ? name + '.exe' : name);
const tool = (name) => (spawnSync(name, ['--version']).status === 0 ? name : existsSync(cargoBin(name)) ? cargoBin(name) : null);
const fail = (msg, code = 1) => { console.log((code === 2 ? 'MISSING  ' : 'FAIL  ') + msg); process.exit(code); };

function place(from, commit, source) {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(dirname(OUT), { recursive: true });
  cpSync(from, OUT, { recursive: true });
  writeStamp(OUT, commit, source);
}

/** A directory that holds a build at the pin: a stamped CI artifact, or Milestone's own build whose checkout sits at the pin. */
function findCopy(pin, from) {
  for (const d of [from, process.env.GRIDCRAFT_ARTIFACT].filter(Boolean)) {
    const r = checkOutput(resolve(d), pin);
    if (r.ok) return { dir: resolve(d), source: 'artifact' };
    console.log('skip artifact ' + d + ': ' + r.reason);
  }
  const mil = join(milestoneDir(), 'crafts', 'gridcraft'), srcGit = join(milestoneDir(), '.crafts-src', 'gridcraft');
  if (existsSync(join(mil, 'index.html')) && existsSync(join(srcGit, '.git'))) {
    const head = git(['-C', srcGit, 'rev-parse', 'HEAD']).stdout.trim();
    if (head === pin) return { dir: mil, source: 'milestone' };
    console.log('skip Milestone crafts/gridcraft: its checkout is at ' + head.slice(0, 12));
  } else if (existsSync(join(mil, 'index.html'))) console.log('skip Milestone crafts/gridcraft: no .crafts-src checkout to prove its commit');
  return null;
}

function trunkBuild(pin) {
  if (!tool('git')) fail('git', 2);
  const cargo = tool('cargo'); if (!cargo) fail('cargo (install Rust with rustup)', 2);
  const rustup = tool('rustup'), targets = rustup ? spawnSync(rustup, ['target', 'list', '--installed'], { encoding: 'utf8' }).stdout || '' : '';
  if (!targets.includes('wasm32-unknown-unknown')) fail('the wasm32-unknown-unknown target (rustup target add wasm32-unknown-unknown)', 2);
  const trunk = tool('trunk'); if (!trunk) fail('trunk (cargo install trunk --locked)', 2);
  mkdirSync(SRC, { recursive: true });
  const run = (cmd, args, cwd, env) => { const r = spawnSync(cmd, args, { cwd, env: env || process.env, stdio: 'inherit' }); if (r.status !== 0) fail(cmd + ' ' + args.join(' ')); };
  if (!existsSync(join(SRC, '.git'))) { run('git', ['init', '--quiet', SRC]); run('git', ['-C', SRC, 'remote', 'add', 'origin', REPO]); }
  run('git', ['-C', SRC, 'fetch', '--quiet', '--depth', '1', 'origin', pin]);
  run('git', ['-C', SRC, 'checkout', '--quiet', '--force', '--detach', pin]);
  const env = { ...process.env, PATH: dirname(cargoBin('cargo')) + (process.platform === 'win32' ? ';' : ':') + process.env.PATH };
  if (env.NO_COLOR) env.NO_COLOR = 'true'; // trunk reads NO_COLOR as a bool and rejects NO_COLOR=1
  run(trunk, ['build', '--release'], join(SRC, 'apps', 'gridcraft-web'), env);
  const dist = join(SRC, 'dist', 'web');
  if (!existsSync(join(dist, 'index.html'))) fail('no index.html in ' + dist + ' after the trunk build');
  const head = git(['-C', SRC, 'rev-parse', 'HEAD']).stdout.trim();
  if (head !== pin) fail('checkout is at ' + head + ', not the pin');
  place(dist, head, 'trunk');
}

function main() {
  const argv = process.argv.slice(2), fi = argv.indexOf('--from');
  let pin; try { pin = readPin(); } catch (e) { fail(e.message); }
  const have = checkOutput(OUT, pin);
  if (argv.includes('--check')) { console.log(have.ok ? 'OK  GridCraft output at pin ' + pin.slice(0, 12) : 'STALE  ' + have.reason); process.exit(have.ok ? 0 : 1); }
  if (have.ok) { console.log('OK  GridCraft output already at pin ' + pin.slice(0, 12)); return; }
  console.log('GridCraft output: ' + have.reason);
  const copy = findCopy(pin, fi >= 0 ? argv[fi + 1] : null);
  if (copy) place(copy.dir, pin, copy.source); else trunkBuild(pin);
  const done = checkOutput(OUT, pin);
  if (!done.ok) fail('output check after build: ' + done.reason);
  console.log('BUILT  GridCraft ' + pin.slice(0, 12) + ' -> app/public/gridcraft/');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
