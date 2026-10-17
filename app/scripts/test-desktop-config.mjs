// RS-DESK.1 Tauri 2 desktop shell config (engine-rs/crates/solvarium-desktop/tauri.conf.json), no Tauri needed: it parses, loads app/dist
// and the pinned dev port, has an identifier and the bundle targets, carries no signing in this slice, and the crate stays out of the
// engine-rs workspace (clippy / cargo test there must not need WebView2). Usage: npm run test:desktop-config
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const crate = fileURLToPath(new URL('../../engine-rs/crates/solvarium-desktop/', import.meta.url));
let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  x ' + m); } };

const conf = JSON.parse(readFileSync(crate + 'tauri.conf.json', 'utf8'));
ok(resolve(crate, conf.build?.frontendDist ?? '') === fileURLToPath(new URL('../dist', import.meta.url)), 'frontendDist is app/dist: ' + conf.build?.frontendDist);
ok(conf.build?.devUrl === 'http://localhost:33033', 'devUrl is the pinned dev port: ' + conf.build?.devUrl);
ok(conf.productName === 'Solvarium', 'productName Solvarium');
ok(/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*){2,}$/.test(conf.identifier ?? ''), 'reverse-domain identifier: ' + conf.identifier);
const targets = conf.bundle?.targets ?? [];
ok(['nsis', 'msi', 'dmg'].every(t => targets.includes(t)), 'bundle targets nsis, msi, dmg: ' + targets);
for (const f of conf.bundle?.icon ?? []) ok(existsSync(resolve(crate, f)), 'icon exists: ' + f);
ok((conf.bundle?.icon ?? []).some(f => f.endsWith('.ico')) && (conf.bundle?.icon ?? []).some(f => f.endsWith('.icns')), 'icon set has .ico and .icns');
// unsigned in this slice (signing is RS-DESK.4)
const w = conf.bundle?.windows ?? {}, m = conf.bundle?.macOS ?? {};
ok(!w.certificateThumbprint && !w.signCommand && !m.signingIdentity && !conf.bundle?.createUpdaterArtifacts && !conf.plugins?.updater, 'bundle carries no signing or updater');
const ws = readFileSync(crate + '../../Cargo.toml', 'utf8');
ok(/exclude\s*=\s*\[[^\]]*"crates\/solvarium-desktop"/.test(ws) && !/members\s*=\s*\[[^\]]*solvarium-desktop/.test(ws), 'desktop crate excluded from the engine-rs workspace');

console.log(fails ? `FAIL  desktop config: ${fails} of ${n} checks failed` : `PASS  desktop config: ${n} checks`);
process.exit(fails ? 1 : 0);
