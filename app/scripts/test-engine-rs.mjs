// The Rust engine port (engine-rs/) against the JS engine: the golden files must be current (gen-engine-golden.mjs
// --check), then cargo fmt --check, clippy -D warnings and cargo test (golden equality) on the workspace.
// The cargo steps SKIP (exit 0) when no cargo is installed (PATH or ~/.cargo/bin); the golden check always runs.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const manifest = join(here, '..', '..', 'engine-rs', 'Cargo.toml');
const exe = process.platform === 'win32' ? 'cargo.exe' : 'cargo';
const home = join(homedir(), '.cargo', 'bin', exe);

const run = (label, cmd, args) => {
  console.log(`\n— ${label} —`);
  const r = spawnSync(cmd, args, { stdio: 'inherit' });
  if (r.status !== 0) { console.log(`FAIL  ${label} (exit ${r.status ?? r.error?.message})`); process.exit(1); }
  console.log(`PASS  ${label}`);
};
run('golden files match the JS engine', process.execPath, [join(here, 'gen-engine-golden.mjs'), '--check']);
// the Rust half needs cargo; the golden check above runs on every machine
const cargo = spawnSync('cargo', ['--version']).status === 0 ? 'cargo' : existsSync(home) ? home : null;
if (!cargo) { console.log('SKIP  cargo steps: no cargo on PATH or in ~/.cargo/bin (install Rust with rustup)'); process.exit(0); }
run('cargo fmt --check', cargo, ['fmt', '--manifest-path', manifest, '--all', '--check']);
run('cargo clippy -D warnings', cargo, ['clippy', '--manifest-path', manifest, '--workspace', '--all-targets', '--', '-D', 'warnings']);
run('cargo test (golden equality)', cargo, ['test', '--manifest-path', manifest, '--workspace']);
console.log('\nengine-rs: all green');
