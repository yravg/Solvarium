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
const UNIVERSAL_MAC = 'universal-apple-darwin';
const MAC_ARCH_TRIPLES = ['aarch64-apple-darwin', 'x86_64-apple-darwin'];

const SIDECARS = [
  { pkg: 'solvarium-server', bin: 'solvarium-server' },
  { pkg: 'solvarium-mcp', bin: 'solvarium-mcp' },
];

function parseTarget(argv) {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--target' && argv[i + 1]) return argv[i + 1];
    if (argv[i].startsWith('--target=')) return argv[i].slice('--target='.length);
    if (argv[i] === '--universal') return UNIVERSAL_MAC;
  }
  return process.env.SOLVARIUM_SIDECAR_TARGET || '';
}

function buildOne({ pkg, bin, triple, explicitTarget, binDir }) {
  const ext = triple.includes('windows') ? '.exe' : '';
  const cargoArgs = ['build', '--locked', '--manifest-path', path.join(ENGINE_RS, 'Cargo.toml'), '-p', pkg, '--release', '--bin', bin];
  if (explicitTarget) cargoArgs.push('--target', triple);
  execFileSync('cargo', cargoArgs, { stdio: 'inherit' });
  const built = explicitTarget
    ? path.join(ENGINE_RS, 'target', triple, 'release', bin + ext)
    : path.join(ENGINE_RS, 'target', 'release', bin + ext);
  const exe = path.join(binDir, bin + '-' + triple + ext);
  copyFileSync(built, exe);
  console.log(`sidecar (native Rust ${bin}, ${triple}): ${exe} (${(statSync(exe).size / 1048576).toFixed(1)} MB)`);
  return exe;
}

async function main() {
  const requested = parseTarget(process.argv.slice(2));
  const binDir = path.join(HERE, '..', 'binaries');
  mkdirSync(binDir, { recursive: true });

  if (requested === UNIVERSAL_MAC) {
    if (process.platform !== 'darwin') {
      throw new Error('universal-apple-darwin sidecar builds require macOS (lipo)');
    }
    for (const { pkg, bin } of SIDECARS) {
      const slices = MAC_ARCH_TRIPLES.map((triple) =>
        buildOne({ pkg, bin, triple, explicitTarget: true, binDir }),
      );
      const universalExe = path.join(binDir, `${bin}-${UNIVERSAL_MAC}`);
      execFileSync('lipo', ['-create', ...slices, '-output', universalExe], { stdio: 'inherit' });
      const archs = execFileSync('lipo', ['-archs', universalExe], { encoding: 'utf8' }).trim();
      if (!archs.includes('arm64') || !archs.includes('x86_64')) {
        throw new Error(`expected universal Mach-O (arm64 + x86_64) for ${universalExe}, got: ${archs}`);
      }
      console.log(`sidecar (universal Rust ${bin}): ${universalExe} [${archs}] (${(statSync(universalExe).size / 1048576).toFixed(1)} MB)`);
    }
    return;
  }

  const hostTriple = TRIPLES[process.platform + '-' + process.arch];
  const triple = requested || hostTriple;
  if (!triple) throw new Error('the sidecar builds on Windows x64, macOS (arm64, x64, universal) and Linux x64, not ' + process.platform + '-' + process.arch);
  const explicitTarget = Boolean(requested && requested !== hostTriple);
  for (const { pkg, bin } of SIDECARS) {
    buildOne({ pkg, bin, triple, explicitTarget, binDir });
  }
}

if (path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e.message); process.exit(1); });
