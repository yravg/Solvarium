// RS-DESK.2: build the desktop sidecar (sidecar/server.mjs) as a Node single executable application, the file tauri.conf.json's
// externalBin names. Run before `cargo tauri build` (tauri-build stops when the file is missing):
//   node engine-rs/crates/solvarium-desktop/sidecar/build.mjs   -> binaries/solvarium-server-x86_64-pc-windows-msvc.exe (macOS: -aarch64-apple-darwin)
// Steps: esbuild bundles server.mjs, deploy/serve.mjs and the app's API modules into one CommonJS file (the SEA main must be one
// script), node --experimental-sea-config makes the blob, postject injects it into a copy of this node.exe.
// bundle(outfile) is also used by app/scripts/test-desktop-server.mjs.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, writeFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '../../../../app');

export async function bundle(outfile) {
  const esbuild = createRequire(path.join(APP, 'package.json'))('esbuild');
  const { buildInfo } = await import(pathToFileURL(path.join(APP, 'buildinfo.mjs')).href);
  await esbuild.build({
    entryPoints: [path.join(HERE, 'server.mjs')], outfile, bundle: true, platform: 'node', format: 'cjs', target: 'node22', logLevel: 'error',
    // import.meta.url only names default file places, which the sidecar never uses (every file goes to SCHEDMATE_DATA_DIR); point it at a
    // file that does not exist next to the executable so no default lands in a real folder
    banner: { js: "const __sidecarUrl = require('url').pathToFileURL(require('path').join(require('path').dirname(process.execPath), 'sidecar', 'server.mjs')).href;" },
    define: { 'import.meta.url': '__sidecarUrl', __SOLVARIUM_BUILD__: JSON.stringify(buildInfo()) },
  });
}

// The target triple Tauri expects in the externalBin name (binaries/solvarium-server-<triple>[.exe]).
const TRIPLES = { 'win32-x64': 'x86_64-pc-windows-msvc', 'darwin-arm64': 'aarch64-apple-darwin', 'darwin-x64': 'x86_64-apple-darwin', 'linux-x64': 'x86_64-unknown-linux-gnu' };

async function main() {
  const triple = TRIPLES[process.platform + '-' + process.arch];
  if (!triple) throw new Error('the sidecar builds on Windows x64, macOS (arm64, x64) and Linux x64, not ' + process.platform + '-' + process.arch);
  const mac = process.platform === 'darwin';
  const work = path.join(HERE, 'out'), main = path.join(work, 'server.cjs'), blob = path.join(work, 'sea.blob'), cfg = path.join(work, 'sea-config.json');
  const exe = path.join(HERE, '..', 'binaries', 'solvarium-server-' + triple + (process.platform === 'win32' ? '.exe' : ''));
  mkdirSync(work, { recursive: true }); mkdirSync(path.dirname(exe), { recursive: true });
  await bundle(main);
  writeFileSync(cfg, JSON.stringify({ main, output: blob, disableExperimentalSEAWarning: true }));
  execFileSync(process.execPath, ['--experimental-sea-config', cfg], { stdio: 'inherit' });
  copyFileSync(process.execPath, exe);
  // macOS: node is signed; the signature is removed before injecting and replaced by an ad-hoc one (Tauri re-signs it when it signs the app)
  if (mac) execFileSync('codesign', ['--remove-signature', exe], { stdio: 'inherit' });
  execFileSync('npx -y postject@1.0.0-alpha.6 "' + exe + '" NODE_SEA_BLOB "' + blob + '" --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2' + (mac ? ' --macho-segment-name NODE_SEA' : ''), { stdio: 'inherit', shell: true });
  if (mac) execFileSync('codesign', ['--sign', '-', exe], { stdio: 'inherit' });
  console.log(`sidecar: ${exe} (${(statSync(exe).size / 1048576).toFixed(1)} MB)`);
}

if (path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e.message); process.exit(1); });
