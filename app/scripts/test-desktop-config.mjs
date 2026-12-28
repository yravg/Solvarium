// RS-DESK.1 Tauri 2 desktop shell config (engine-rs/crates/solvarium-desktop/tauri.conf.json), no Tauri needed: it parses, loads app/dist
// and the pinned dev port, has an identifier and the bundle targets, carries no signing in this slice, and the crate stays out of the
// engine-rs workspace (clippy / cargo test there must not need WebView2). Usage: npm run test:desktop-config
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const crate = fileURLToPath(new URL('../../engine-rs/crates/solvarium-desktop/', import.meta.url));
let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  x ' + m); } };

const conf = JSON.parse(readFileSync(crate + 'tauri.conf.json', 'utf8'));
// RS-DESK.4: the window starts on ui/index.html (a start page); app/dist ships once, as the sidecar's resources (it used to ship twice)
ok(conf.build?.frontendDist === 'ui' && existsSync(crate + 'ui/index.html'), 'frontendDist is the start page ui/: ' + conf.build?.frontendDist);
const startPage = readFileSync(crate + 'ui/index.html', 'utf8');
ok(!/<script[^>]+src=|<link[^>]+href=|https?:\/\//.test(startPage) && /server\.log/.test(startPage), 'start page loads nothing from outside and names server.log when the server does not start');
ok(conf.build?.devUrl === 'http://localhost:33033', 'devUrl is the pinned dev port: ' + conf.build?.devUrl);
ok(conf.productName === 'Solvarium', 'productName Solvarium');
ok(/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*){2,}$/.test(conf.identifier ?? ''), 'reverse-domain identifier: ' + conf.identifier);
const targets = conf.bundle?.targets ?? [];
ok(['nsis', 'msi', 'dmg'].every(t => targets.includes(t)), 'bundle targets nsis, msi, dmg: ' + targets);
for (const f of conf.bundle?.icon ?? []) ok(existsSync(resolve(crate, f)), 'icon exists: ' + f);
ok((conf.bundle?.icon ?? []).some(f => f.endsWith('.ico')) && (conf.bundle?.icon ?? []).some(f => f.endsWith('.icns')), 'icon set has .ico and .icns');
// RS-DESK.4: signing is added by .github/workflows/desktop.yml only when its secrets exist (--config), never committed; no Tauri updater plugin
const w = conf.bundle?.windows ?? {}, m = conf.bundle?.macOS ?? {};
ok(!w.certificateThumbprint && !w.signCommand && !m.signingIdentity && !conf.bundle?.createUpdaterArtifacts && !conf.plugins?.updater, 'committed config carries no signing identity or Tauri updater');
const ws = readFileSync(crate + '../../Cargo.toml', 'utf8');
ok(/exclude\s*=\s*\[[^\]]*"crates\/solvarium-desktop"/.test(ws) && !/members\s*=\s*\[[^\]]*solvarium-desktop/.test(ws), 'desktop crate excluded from the engine-rs workspace');

// RS-DESK.2 / OPS Pack 2: local server sidecar + dedicated Rust desktop MCP server binary (`solvarium-mcp`).
ok(JSON.stringify(conf.bundle?.externalBin) === '["binaries/solvarium-server","binaries/solvarium-mcp"]', 'externalBin ships solvarium-server and solvarium-mcp: ' + JSON.stringify(conf.bundle?.externalBin));
const sidecarBuild = readFileSync(crate + 'sidecar/build.mjs', 'utf8');
ok(sidecarBuild.includes("'solvarium-mcp'") && sidecarBuild.includes('universal-apple-darwin') && sidecarBuild.includes('lipo'), 'sidecar/build.mjs builds and stages solvarium-mcp and universal-apple-darwin via lipo');
const macBuild = readFileSync(resolve(crate, '../../../installer/mac/build-desktop-app.sh'), 'utf8');
ok(macBuild.includes('solvarium-mcp') && macBuild.includes('--universal') && macBuild.includes('lipo -archs'), 'installer/mac/build-desktop-app.sh supports --universal and verifies bundled solvarium-mcp');
const macTest = readFileSync(resolve(crate, '../../../installer/mac/test-desktop-app.mjs'), 'utf8');
ok(macTest.includes('solvarium-mcp') && macTest.includes('--help') && macTest.includes("'initialize'") && macTest.includes('/api/desktop/update'), 'installer/mac/test-desktop-app.mjs verifies bundled solvarium-mcp (--help + MCP initialize) and /api/desktop/update');
const desktopWf = readFileSync(resolve(crate, '../../../.github/workflows/desktop.yml'), 'utf8');
ok(desktopWf.includes('universal-apple-darwin') && desktopWf.includes('mcp_sidecar') && desktopWf.includes('SOLVARIUM_UPDATE_MANIFEST') && desktopWf.includes('desktop-latest.json'), '.github/workflows/desktop.yml builds universal macOS, verifies solvarium-mcp on all platforms, and wires desktop-latest.json');
ok(resolve(crate, Object.keys(conf.bundle?.resources ?? {})[0] ?? '') === fileURLToPath(new URL('../dist', import.meta.url)) && Object.values(conf.bundle?.resources ?? {})[0] === 'dist/', 'resources ship app/dist as dist/ for the sidecar');
const caps = existsSync(crate + 'capabilities') ? readdirSync(crate + 'capabilities').map(f => readFileSync(crate + 'capabilities/' + f, 'utf8')).join('\n') : '';
ok(!/shell:|process:/.test(caps + JSON.stringify(conf.app?.security ?? {})) && !conf.plugins?.shell, 'no capability lets the page start processes (the sidecar starts from Rust only)');
const rs = readFileSync(crate + 'src/main.rs', 'utf8');
ok(/\.env\("HOST", "127\.0\.0\.1"\)/.test(rs) && /TcpListener::bind\(\("127\.0\.0\.1"/.test(rs) && !/0\.0\.0\.0/.test(rs), 'main.rs: sidecar on 127.0.0.1, port probed on 127.0.0.1 only');
ok(/\.env\("SCHEDMATE_DATA_DIR", &data\)/.test(rs) && /app_data_dir\(\)/.test(rs), 'main.rs: SCHEDMATE_DATA_DIR is the app data dir');
ok(/stdin\(Stdio::piped\(\)\)/.test(rs) && /RunEvent::Exit/.test(rs) && /\.kill\(\)/.test(rs), 'main.rs: sidecar killed on exit and tied to the stdin pipe');
ok(/format!\("http:\/\/127\.0\.0\.1:\{port\}\/"\)/.test(rs) && /healthy\(port\)/.test(rs), 'main.rs: window moves to the sidecar only after /healthz');
ok(/option_env!\("SOLVARIUM_UPDATE_FEED"\)/.test(rs) && /option_env!\("SOLVARIUM_UPDATE_PUBKEY"\)/.test(rs) && /SOLVARIUM_UPDATE_MANIFEST/.test(rs) && /desktop-latest\.json/.test(rs) && /EXIT_FOR_INSTALL: i32 = 75/.test(rs), 'main.rs: signed feed + desktop-latest.json manifest wired at build time, quits on updater exit code 75');
ok(/#\[cfg\(test\)\]/.test(rs), 'main.rs has unit tests (cargo test in desktop.yml)');
const side = readFileSync(crate + 'sidecar/server.mjs', 'utf8');
ok(/'127\.0\.0\.1', '::1', 'localhost'\]\.includes\(host\)/.test(side) && /hostPattern/.test(side), 'sidecar: loopback bind only and a Host check');
ok(/^\/binaries\/$/m.test(readFileSync(crate + '.gitignore', 'utf8')), 'sidecar binaries are gitignored');

console.log(fails ? `FAIL  desktop config: ${fails} of ${n} checks failed` : `PASS  desktop config: ${n} checks`);
process.exit(fails ? 1 : 0);
