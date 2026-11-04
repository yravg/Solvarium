// PLG-013: build the first-party extension packs (app/extensions/<folder>/: solvarium-extension.json and the files beside it) into .solx
// packages under app/public/extensions/, plus index.json, the catalogue the Installed list (F171) offers. Deterministic (plugins/solx.js
// writeSolx: sorted entries, fixed time), so the committed packages are exactly what this script writes. F171: a pack folder may hold store.json
// ({ categories, worksWith, maker }: the Store's category, works-with and Source filters; maker 'community' when a community member made it); it is catalogue data, not part of the package.
//   node scripts/build-extensions.mjs           write the packages
//   node scripts/build-extensions.mjs --check   exit 1 when a committed package or the index differs from a fresh build (CI)
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeSolx } from '../src/plugins/solx.js';
import { MANIFEST_FILE } from '../src/plugins/manifest.js';
import { kindOf, tierOf } from '../src/plugins/storeModel.js';

const APP = fileURLToPath(new URL('..', import.meta.url));
export const SRC = join(APP, 'extensions'), OUT = join(APP, 'public', 'extensions');
// text files are read with LF line ends, so a Windows checkout (autocrlf) and CI build the same bytes
const TEXT = /\.(json|spd|md|txt|html|css|js|csv)$/i;
const readPack = (p) => { const b = readFileSync(p); return new Uint8Array(TEXT.test(p) ? Buffer.from(b.toString('utf8').replace(/\r\n/g, '\n')) : b); };
const walk = (dir) => readdirSync(dir).sort().flatMap(n => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });

const STORE_FILE = 'store.json';
/** every pack folder -> { folder, manifest, files, bytes, file } (nothing written) */
export function buildPacks() {
  return readdirSync(SRC).sort().filter(n => statSync(join(SRC, n)).isDirectory()).map(folder => {
    const dir = join(SRC, folder), manifest = JSON.parse(readFileSync(join(dir, MANIFEST_FILE), 'utf8')), files = {};
    const store = existsSync(join(dir, STORE_FILE)) ? JSON.parse(readFileSync(join(dir, STORE_FILE), 'utf8')) : {};
    for (const p of walk(dir)) { const rel = relative(dir, p).split(sep).join('/'); if (rel !== MANIFEST_FILE && rel !== STORE_FILE) files[rel] = readPack(p); }
    return { folder, manifest, files, store, bytes: writeSolx(manifest, files), file: manifest.key + '.solx' };
  });
}
export const indexOf = (packs) => JSON.stringify(packs.map(p => ({ key: p.manifest.key, name: p.manifest.name, version: p.manifest.version, description: p.manifest.description || '', icon: p.manifest.icon || null, author: (p.manifest.author && p.manifest.author.name) || '',
  kind: kindOf(p.manifest), tier: tierOf(p.manifest), scopes: p.manifest.scopes || [], categories: (p.store && p.store.categories) || [], worksWith: (p.store && p.store.worksWith) || [], ...(p.store && p.store.maker ? { maker: p.store.maker } : {}), file: p.file, size: p.bytes.length })), null, 1) + '\n';

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const packs = buildPacks(), index = indexOf(packs), check = process.argv.includes('--check');
  const same = (p, b) => existsSync(p) && Buffer.compare(readFileSync(p), Buffer.from(b)) === 0;
  if (check) {
    const bad = packs.filter(p => !same(join(OUT, p.file), p.bytes)).map(p => p.file).concat(existsSync(join(OUT, 'index.json')) && readFileSync(join(OUT, 'index.json'), 'utf8').replace(/\r\n/g, '\n') === index ? [] : ['index.json']);
    if (bad.length) { console.log('out of date: ' + bad.join(', ') + ' (run node scripts/build-extensions.mjs)'); process.exit(1); }
    console.log('extensions up to date: ' + packs.map(p => p.file).join(', '));
  } else {
    mkdirSync(OUT, { recursive: true });
    for (const p of packs) writeFileSync(join(OUT, p.file), p.bytes);
    writeFileSync(join(OUT, 'index.json'), index);
    console.log('wrote ' + packs.map(p => p.file + ' (' + p.bytes.length + ' B)').join(', ') + ' and index.json');
  }
}
