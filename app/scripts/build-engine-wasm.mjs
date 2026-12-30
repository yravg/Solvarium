// RS-WASM.1: build engine-rs/crates/solvarium-wasm for the browser into app/src/engine/wasm/pkg/ (gitignored, not committed:
// without it the app runs the JS engine; src/engine/engineApi.js loads it by default, ?engine=js opts out).
//   node scripts/build-engine-wasm.mjs [--out-dir NEW_PATH]   build for wasm32-unknown-unknown, then wasm-bindgen --target web
// Needs cargo, the wasm32-unknown-unknown target and wasm-bindgen at the crate's exact version (PATH or ~/.cargo/bin).
// Exit 2 = a tool is missing (the message says which); test-engine-wasm.mjs turns that into a SKIP.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { parseArgs } from 'node:util';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', 'engine-rs');
const { values: { 'out-dir': isolatedOut } } = parseArgs({options:{'out-dir':{type:'string'}}});
const OUT = isolatedOut === undefined ? join(here, '..', 'src', 'engine', 'wasm', 'pkg') : resolve(isolatedOut);
const tool = (name) => {
  const exe = process.platform === 'win32' ? `${name}.exe` : name, home = join(homedir(), '.cargo', 'bin', exe);
  return spawnSync(name, ['--version']).status === 0 ? name : existsSync(home) ? home : null;
};
const missing = (why) => { console.log(`MISSING  ${why}`); process.exit(2); };

const cargo = tool('cargo'), bindgen = tool('wasm-bindgen');
if (!cargo) missing('cargo (install Rust with rustup)');
const manifest = join(root, 'crates', 'solvarium-wasm', 'Cargo.toml');
if (!existsSync(manifest)) missing('solvarium-wasm crate (engine-rs not in checkout)');
const want = readFileSync(manifest, 'utf8').match(/wasm-bindgen = "=([\d.]+)"/)[1];
if (!bindgen) missing(`wasm-bindgen ${want} (cargo install wasm-bindgen-cli --version ${want} --locked, or the release binary)`);
const have = spawnSync(bindgen, ['--version'], { encoding: 'utf8' }).stdout.trim().split(' ')[1];
if (have !== want) missing(`wasm-bindgen ${want} (found ${have}; the CLI must equal the crate version)`);
const rustup = tool('rustup');
if (rustup && !spawnSync(rustup, ['target', 'list', '--installed'], { encoding: 'utf8' }).stdout.includes('wasm32-unknown-unknown')) missing('target wasm32-unknown-unknown (rustup target add wasm32-unknown-unknown)');

const run = (cmd, args) => { const r = spawnSync(cmd, args, { stdio: 'inherit' }); if (r.status !== 0) { console.log(`FAIL  ${cmd} ${args.join(' ')}`); process.exit(1); } };
run(cargo, ['build', '--manifest-path', join(root, 'Cargo.toml'), '-p', 'solvarium-wasm', '--release', '--target', 'wasm32-unknown-unknown']);
if (isolatedOut === undefined) rmSync(OUT, { recursive: true, force: true });
else if (existsSync(OUT)) throw new Error('WASM output directory already exists: ' + OUT);
run(bindgen, ['--target', 'web', '--no-typescript', '--out-dir', OUT, join(root, 'target', 'wasm32-unknown-unknown', 'release', 'solvarium_wasm.wasm')]);
console.log(`wrote  ${OUT}`);
