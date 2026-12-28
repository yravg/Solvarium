// RS-DESK.2 / RSF-22: build the desktop sidecar as the native Rust `solvarium-server` binary,
// replacing the ~88 MB Node 24 SEA while keeping `bundle(outfile)` available for rollback/comparison.
// Run before `cargo tauri build`:
//   node engine-rs/crates/solvarium-desktop/sidecar/build.mjs   -> binaries/solvarium-server-<triple>[.exe]
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_RS = path.resolve(HERE, '../../..');
const APP = path.resolve(HERE, '../../../../app');

export async function bundle(outfile) {
  const esbuild = createRequire(path.join(APP, 'package.json'))('esbuild');
  const { buildInfo } = await import(pathToFileURL(path.join(APP, 'buildinfo.mjs')).href);
  await esbuild.build({
    entryPoints: [path.join(HERE, 'server.mjs')], outfile, bundle: true, platform: 'node', format: 'cjs', target: 'node22', logLevel: 'error',
    banner: { js: "const __sidecarUrl = require('url').pathToFileURL(require('path').join(require('path').dirname(process.execPath), 'sidecar', 'server.mjs')).href;" },
    define: { 'import.meta.url': '__sidecarUrl', __SOLVARIUM_BUILD__: JSON.stringify(buildInfo()) },
  });
}

// The target triple Tauri expects in the externalBin name (binaries/solvarium-server-<triple>[.exe]).
const TRIPLES = { 'win32-x64': 'x86_64-pc-windows-msvc', 'darwin-arm64': 'aarch64-apple-darwin', 'darwin-x64': 'x86_64-apple-darwin', 'linux-x64': 'x86_64-unknown-linux-gnu' };

const SIDECARS = [
  { pkg: 'solvarium-server', bin: 'solvarium-server' },
  { pkg: 'solvarium-mcp', bin: 'solvarium-mcp' },
];

async function main() {
  const triple = TRIPLES[process.platform + '-' + process.arch];
  if (!triple) throw new Error('the sidecar builds on Windows x64, macOS (arm64, x64) and Linux x64, not ' + process.platform + '-' + process.arch);
  const ext = process.platform === 'win32' ? '.exe' : '';
  const binDir = path.join(HERE, '..', 'binaries');
  mkdirSync(binDir, { recursive: true });
  for (const { pkg, bin } of SIDECARS) {
    execFileSync('cargo', ['build', '--locked', '--manifest-path', path.join(ENGINE_RS, 'Cargo.toml'), '-p', pkg, '--release', '--bin', bin], { stdio: 'inherit' });
    const built = path.join(ENGINE_RS, 'target', 'release', bin + ext);
    const exe = path.join(binDir, bin + '-' + triple + ext);
    copyFileSync(built, exe);
    console.log(`sidecar (native Rust ${bin}): ${exe} (${(statSync(exe).size / 1048576).toFixed(1)} MB)`);
  }
}

if (path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e.message); process.exit(1); });
