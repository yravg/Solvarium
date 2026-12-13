// The Rust engine port (engine-rs/) against the JS engine: the golden files must be current (gen-engine-golden.mjs
// --check), then cargo fmt --check, clippy -D warnings, cargo test (golden equality) and cargo doc -D warnings on the workspace.
// The cargo steps SKIP (exit 0) when no cargo is installed (PATH or ~/.cargo/bin); the golden check runs on Node 24 only (.nvmrc).
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const manifest = join(here, '..', '..', 'engine-rs', 'Cargo.toml');
const exe = process.platform === 'win32' ? 'cargo.exe' : 'cargo';
const home = join(homedir(), '.cargo', 'bin', exe);

const run = (label, cmd, args, env) => {
  console.log(`\n— ${label} —`);
  const r = spawnSync(cmd, args, { stdio: 'inherit', env: env ? { ...process.env, ...env } : process.env });
  if (r.status !== 0) { console.log(`FAIL  ${label} (exit ${r.status ?? r.error?.message})`); process.exit(1); }
  console.log(`PASS  ${label}`);
};
const nodeMajor = Number(process.versions.node.split('.')[0]);
if (nodeMajor === 24) run('golden files match the JS engine', process.execPath, [join(here, 'gen-engine-golden.mjs'), '--check']);
else console.log(`SKIP  golden files: they are made on Node 24 (.nvmrc, as CI); Node ${nodeMajor} sorts the RND rule differently. Run nvm use, or npx -y node@24 scripts/test-engine-rs.mjs`);
// the Rust half needs cargo
const cargo = spawnSync('cargo', ['--version']).status === 0 ? 'cargo' : existsSync(home) ? home : null;
if (!cargo) { console.log('SKIP  cargo steps: no cargo on PATH or in ~/.cargo/bin (install Rust with rustup)'); process.exit(0); }
run('cargo fmt --check', cargo, ['fmt', '--manifest-path', manifest, '--all', '--check']);
run('cargo clippy -D warnings', cargo, ['clippy', '--manifest-path', manifest, '--workspace', '--all-targets', '--', '-D', 'warnings']);
run('cargo test (golden equality)', cargo, ['test', '--manifest-path', manifest, '--workspace']);
run('cargo doc -D warnings', cargo, ['doc', '--manifest-path', manifest, '--workspace', '--no-deps', '--quiet'], { RUSTDOCFLAGS: '-D warnings' });
// PLG-062: the committed .wasm fixture must be the crate as built (SKIP without the wasm32 target)
const rustup = spawnSync(cargo.replace(/cargo(\.exe)?$/, 'rustup$1'), ['target', 'list', '--installed'], { encoding: 'utf8' });
if (!/wasm32-unknown-unknown/.test(rustup.stdout || '')) console.log('SKIP  rule-priority.wasm fixture: no wasm32-unknown-unknown target');
else {
  run('build solvarium-rule-priority for wasm32', cargo, ['build', '--manifest-path', manifest, '-p', 'solvarium-rule-priority', '--release', '--target', 'wasm32-unknown-unknown', '--quiet']);
  const built = readFileSync(join(here, '..', '..', 'engine-rs', 'target', 'wasm32-unknown-unknown', 'release', 'solvarium_rule_priority.wasm'));
  if (!built.equals(readFileSync(join(here, 'plg-fixtures', 'rule-priority.wasm')))) { console.log('FAIL  app/scripts/plg-fixtures/rule-priority.wasm is not the crate as built: rebuild it (see test-plg-wasm-rule.mjs)'); process.exit(1); }
  console.log('PASS  rule-priority.wasm fixture equals the crate build');
}
console.log('\nengine-rs: all green');
