// RS-DESK.2: the desktop app's local server, started by src/main.rs as the `solvarium-server` sidecar (sidecar/build.mjs makes it a
// Node single executable). It is deploy/serve.mjs with the same API modules the dev, preview and container servers mount, so Models,
// the agent's LLM calls and the Project folders library behave as on the web; keys stay in SCHEDMATE_DATA_DIR (the app data dir).
//   HOST                  must be a loopback address (default 127.0.0.1); anything else exits 2
//   PORT                  the port main.rs picked
//   SCHEDMATE_DATA_DIR    model-setup.local.json and the other *.local.json files; library.json ({ "folders": [...] }) turns the library on
//   SCHEDMATE_DIST_DIR    the React build (the app's bundled resources)
//   SOLVARIUM_APP_VERSION the desktop app's version; SOLVARIUM_UPDATE_FEED the release feed URL (RS-DESK.3) and
//                         SOLVARIUM_UPDATE_PUBKEY the release key (RS-DESK.4); the updater is off without both
// The parent keeps stdin open: when it closes (the desktop app quit or crashed) this process exits.
import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { createApp } from '../../../../deploy/serve.mjs';
import * as modelsetup from '../../../../app/modelsetup.mjs';
import * as storagetargets from '../../../../app/storagetargets.mjs';
import * as webviewer from '../../../../app/webviewer.mjs';
import * as library from '../../../../app/library.mjs';
import { updateApi } from './update.mjs';

/* global __SOLVARIUM_BUILD__ */
const BUILD = typeof __SOLVARIUM_BUILD__ !== 'undefined' ? __SOLVARIUM_BUILD__ : { version: 'dev', commit: 'dev' }; // baked in by build.mjs

function libraryDirFrom(dataDir) {
  const f = path.join(dataDir, 'library.json');
  if (!existsSync(f)) return '';
  try {
    const folders = JSON.parse(readFileSync(f, 'utf8')).folders;
    return Array.isArray(folders) ? folders.filter(x => typeof x === 'string' && x.trim()).join(path.delimiter) : '';
  } catch (e) { console.error('library.json ignored: ' + e.message); return ''; }
}

async function main() {
  const host = process.env.HOST || '127.0.0.1', port = Number(process.env.PORT), dataDir = process.env.SCHEDMATE_DATA_DIR || '';
  if (!['127.0.0.1', '::1', 'localhost'].includes(host)) { console.error('the desktop server binds a loopback address only, not ' + host); process.exit(2); }
  if (!Number.isInteger(port) || port < 1 || port > 65535) { console.error('PORT missing or invalid: ' + process.env.PORT); process.exit(2); }
  if (!dataDir) { console.error('SCHEDMATE_DATA_DIR is required'); process.exit(2); }
  process.umask(0o077);
  const server = await createApp({
    dist: process.env.SCHEDMATE_DIST_DIR, dataDir, libraryDir: libraryDirFrom(dataDir),
    desktopApi: updateApi({ dataDir, current: process.env.SOLVARIUM_APP_VERSION || '', feed: process.env.SOLVARIUM_UPDATE_FEED || '', pubkey: process.env.SOLVARIUM_UPDATE_PUBKEY || '', manifest: process.env.SOLVARIUM_UPDATE_MANIFEST || '' }),
    hostPattern: new RegExp(`^(127\\.0\\.0\\.1|localhost|\\[::1\\]):${port}$`, 'i'),
    modules: { 'modelsetup.mjs': modelsetup, 'storagetargets.mjs': storagetargets, 'webviewer.mjs': webviewer, 'library.mjs': library, 'buildinfo.mjs': { buildInfo: () => BUILD } },
  });
  server.listen(port, host, () => console.log(`Solvarium desktop server ${BUILD.version} on http://${host}:${port}  library=${server.info.libraryOn ? 'on' : 'off'}`));
  server.on('error', (e) => { console.error(e.message); process.exit(1); });
  process.stdin.on('end', () => process.exit(0));
  process.stdin.resume();
}

main().catch((e) => { console.error(e.message); process.exit(1); });
