// CadCraft IFC engine output (roadmap docs/roadmap/ifc-bim-3d.md, step 1). One pin: app/scripts/cadcraft.pin.json.
// Copies the pinned BimCraft commit's engine folder app/ifc/ (cc-ifc, Apache-2.0), its LICENSE and NOTICE, and manifold-3d (Apache-2.0,
// the file list and sha256 sums from the commit's devshell/vendor.json) into app/public/cadcraft/ (gitignored, never committed; Vite
// serves it at /cadcraft/ and copies it into dist), with cadcraft.build.json { app, repo, tag, commit }. Upstream is never edited.
// web-ifc (MPL-2.0) is an upstream test oracle only: never fetched, never copied (checkOutput refuses copyleft text and stray files).
//   node scripts/build-cadcraft.mjs           ensure the output matches the pin
//   node scripts/build-cadcraft.mjs --check   exit 0 when the output matches the pin, 1 when not (fetches nothing)
// Needs git and network on the first build; the source cache is app/.cadcraft/ (gitignored).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const OUT = join(APP, 'public', 'cadcraft');
export const STAMP = 'cadcraft.build.json';
const CACHE = join(APP, '.cadcraft'), SRC = join(CACHE, 'src');
const MANIFOLD_FILES = ['LICENSE', 'SOURCE.txt', 'manifold.js', 'manifold.wasm'];

export function validatePin(p) {
  if (!p || p.repo !== 'https://github.com/getcadcraft/bimcraft') throw new Error('cadcraft.pin.json: repo must be https://github.com/getcadcraft/bimcraft');
  if (!/^[0-9a-f]{40}$/.test(String(p.commit))) throw new Error('cadcraft.pin.json: commit must be a full sha');
  if (!/^bimcraft-v\d+\.\d+\.\d+$/.test(String(p.tag))) throw new Error('cadcraft.pin.json: tag must be bimcraft-vX.Y.Z');
  if (!Array.isArray(p.patches)) throw new Error('cadcraft.pin.json: patches must be a list (empty: upstream unmodified)');
  return p;
}

export const readPin = () => validatePin(JSON.parse(readFileSync(join(APP, 'scripts', 'cadcraft.pin.json'), 'utf8')));

/** Output paths (relative, forward slashes) that may exist: nothing else from upstream lands here. */
export const allowedFile = (f) => /^(LICENSE|NOTICE|cadcraft\.build\.json|ifc\/[a-z0-9-]+\.js|manifold-3d\/(LICENSE|SOURCE\.txt|manifold\.js|manifold\.wasm))$/.test(f);

/** Copyleft (MPL, GPL family) licence text in a file. */
export const copyleft = (text) => /SPDX-License-Identifier:\s*(MPL|GPL|LGPL|AGPL)|Mozilla Public License|GNU (Lesser |Affero )?General Public License/.test(text);

export function outputFiles(dir, base = '') {
  const out = [];
  for (const e of readdirSync(join(dir, base), { withFileTypes: true })) {
    const rel = base ? base + '/' + e.name : e.name;
    if (e.isDirectory()) out.push(...outputFiles(dir, rel)); else out.push(rel);
  }
  return out;
}

/** { ok, commit, reason }: is `dir` the engine build of the pinned commit, with only allowed, non-copyleft files? */
export function checkOutput(dir, commit) {
  if (!existsSync(join(dir, 'ifc', 'api.js'))) return { ok: false, commit: null, reason: 'no ifc/api.js in ' + dir };
  let s; try { s = JSON.parse(readFileSync(join(dir, STAMP), 'utf8')); } catch { return { ok: false, commit: null, reason: 'no readable ' + STAMP + ' in ' + dir }; }
  const c = String(s && s.commit || '');
  if (s.app !== 'cadcraft' || !/^[0-9a-f]{40}$/.test(c)) return { ok: false, commit: null, reason: STAMP + ' is malformed' };
  if (c !== commit) return { ok: false, commit: c, reason: 'built from ' + c.slice(0, 12) + ', pin is ' + commit.slice(0, 12) };
  for (const f of ['LICENSE', 'NOTICE']) if (!existsSync(join(dir, f))) return { ok: false, commit: c, reason: 'no ' + f + ' (Apache-2.0 needs it)' };
  for (const f of MANIFOLD_FILES) if (!existsSync(join(dir, 'manifold-3d', f))) return { ok: false, commit: c, reason: 'no manifold-3d/' + f };
  for (const f of outputFiles(dir)) {
    if (!allowedFile(f)) return { ok: false, commit: c, reason: 'not allowed in the output: ' + f };
    if (/\.(js|txt)$|^(LICENSE|NOTICE)$/.test(f.split('/').pop()) && copyleft(readFileSync(join(dir, f), 'utf8'))) return { ok: false, commit: c, reason: 'copyleft text in ' + f };
  }
  return { ok: true, commit: c, reason: '' };
}

export const writeStamp = (dir, pin) => writeFileSync(join(dir, STAMP), JSON.stringify({ app: 'cadcraft', repo: pin.repo, tag: pin.tag, commit: pin.commit, builtAt: new Date().toISOString() }, null, 2) + '\n');

const fail = (msg) => { console.log('FAIL  ' + msg); process.exit(1); };
const sha256 = (b) => createHash('sha256').update(b).digest('hex');
function run(args) { const r = spawnSync('git', args, { stdio: 'inherit' }); if (r.status !== 0) fail('git ' + args.join(' ')); }

function checkout(pin) {
  const head = () => spawnSync('git', ['-C', SRC, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
  if (existsSync(join(SRC, '.git')) && head() === pin.commit) return;
  mkdirSync(CACHE, { recursive: true });
  if (!existsSync(join(SRC, '.git'))) { run(['init', '--quiet', SRC]); run(['-C', SRC, 'remote', 'add', 'origin', pin.repo]); }
  run(['-C', SRC, 'fetch', '--quiet', '--depth', '1', 'origin', pin.commit]);
  run(['-C', SRC, 'checkout', '--quiet', '--force', '--detach', pin.commit]);
  if (head() !== pin.commit) fail('checkout is at ' + head() + ', not the pin');
}

/** manifold-3d files at the version and sha256 the pinned commit lists; cached in app/.cadcraft/vendor/. */
async function manifold() {
  const lib = JSON.parse(readFileSync(join(SRC, 'devshell', 'vendor.json'), 'utf8')).libs['manifold-3d'];
  const origin = JSON.parse(readFileSync(join(SRC, 'devshell', 'app.json'), 'utf8')).origin;
  if (!lib || origin !== 'https://getcadcraft.com') fail('pinned devshell/vendor.json or app.json has no manifold-3d / origin');
  const dir = join(CACHE, 'vendor', 'manifold-3d', lib.version);
  mkdirSync(dir, { recursive: true });
  for (const name of MANIFOLD_FILES) {
    const entry = lib.files.find(([rel]) => rel === name);
    if (!entry) fail('vendor.json lists no manifold-3d/' + name);
    const [, size, hash] = entry, f = join(dir, name);
    if (existsSync(f) && statSync(f).size === size && sha256(readFileSync(f)) === hash) continue;
    const res = await fetch(`${origin}/assets/vendor/manifold-3d/${lib.version}/${name}`);
    if (!res.ok) fail('manifold-3d/' + name + ': HTTP ' + res.status);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length !== size || sha256(buf) !== hash) fail('manifold-3d/' + name + ': size or sha256 differs from the pinned vendor.json');
    writeFileSync(f + '.part', buf); renameSync(f + '.part', f);
  }
  return dir;
}

async function main() {
  let pin; try { pin = readPin(); } catch (e) { fail(e.message); }
  if (process.argv.includes('--check-dist')) {
    const staged = checkOutput(join(APP, 'dist', 'cadcraft'), pin.commit);
    if (!staged.ok) fail(staged.reason);
    console.log('OK  staged CadCraft engine at pin ' + pin.commit.slice(0, 12));
    return;
  }
  const have = checkOutput(OUT, pin.commit);
  if (process.argv.includes('--check')) { console.log(have.ok ? 'OK  CadCraft engine at pin ' + pin.commit.slice(0, 12) : 'STALE  ' + have.reason); process.exit(have.ok ? 0 : 1); }
  if (have.ok) { console.log('OK  CadCraft engine already at pin ' + pin.commit.slice(0, 12)); return; }
  console.log('CadCraft engine output: ' + have.reason);
  checkout(pin);
  const ifc = join(SRC, 'app', 'ifc'), engine = readdirSync(ifc, { withFileTypes: true });
  if (engine.some(e => !e.isFile() || !/^[a-z0-9-]+\.js$/.test(e.name))) fail('app/ifc at the pin holds more than flat .js files: re-check its import tree');
  const man = await manifold();
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(join(OUT, 'ifc'), { recursive: true }); mkdirSync(join(OUT, 'manifold-3d'));
  for (const e of engine) copyFileSync(join(ifc, e.name), join(OUT, 'ifc', e.name));
  for (const f of ['LICENSE', 'NOTICE']) copyFileSync(join(SRC, f), join(OUT, f));
  for (const f of MANIFOLD_FILES) copyFileSync(join(man, f), join(OUT, 'manifold-3d', f));
  writeStamp(OUT, pin);
  const done = checkOutput(OUT, pin.commit);
  if (!done.ok) { rmSync(OUT, { recursive: true, force: true }); fail('output check after build: ' + done.reason); }
  console.log('BUILT  CadCraft engine ' + pin.tag + ' ' + pin.commit.slice(0, 12) + ' -> app/public/cadcraft/ (' + outputFiles(OUT).length + ' files)');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
