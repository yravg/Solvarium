// PDF-01: the PdfCraft web app for the F199 window. One pin: app/scripts/pdfcraft.pin.json (release tag, its commit, the release's own
// web build and that file's sha256). Upstream publishes the web build with every release, so nothing is compiled here: the zip is
// downloaded once (cache app/.pdfcraft/, gitignored), checked against the pinned sha256, and unpacked unmodified into
// app/public/pdfcraft/ (gitignored, never committed; Vite serves it at /pdfcraft/ and copies it into dist) with pdfcraft.build.json
// { app, tag, commit }. Upstream is never edited. The name and logos of the publisher stay out of our own screens.
//   node scripts/build-pdfcraft.mjs           ensure the output matches the pin
//   node scripts/build-pdfcraft.mjs --check   exit 0 when the output matches the pin, 1 when not (fetches nothing)
// Needs network on the first run and the `unzip` tool.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const OUT = join(APP, 'public', 'pdfcraft');
export const STAMP = 'pdfcraft.build.json';
export const REPO = 'https://github.com/storytold/pdfcraft';
const CACHE = join(APP, '.pdfcraft');

export function validatePin(p) {
  if (!p || p.repo !== REPO) throw new Error('pdfcraft.pin.json: repo must be ' + REPO);
  if (!/^v\d+\.\d+\.\d+$/.test(String(p.tag))) throw new Error('pdfcraft.pin.json: tag must be vX.Y.Z');
  if (!/^[0-9a-f]{40}$/.test(String(p.commit))) throw new Error('pdfcraft.pin.json: commit must be a full sha');
  if (p.asset !== 'pdfcraft-web-' + p.tag.slice(1) + '.zip') throw new Error('pdfcraft.pin.json: asset must be the release web build pdfcraft-web-<version>.zip');
  if (!/^[0-9a-f]{64}$/.test(String(p.sha256))) throw new Error('pdfcraft.pin.json: sha256 must be the asset digest');
  if (p.licence !== 'Apache-2.0') throw new Error('pdfcraft.pin.json: licence must be Apache-2.0');
  return p;
}
export const readPin = () => validatePin(JSON.parse(readFileSync(join(APP, 'scripts', 'pdfcraft.pin.json'), 'utf8')));
export const assetUrl = (p) => REPO + '/releases/download/' + p.tag + '/' + p.asset;

/** a zip entry name that may be unpacked: relative, no parent step, no drive or backslash */
export const safeEntry = (n) => typeof n === 'string' && n.length > 0 && !n.startsWith('/') && !/(^|\/)\.\.(\/|$)/.test(n) && !/[\\:]/.test(n);

/** { ok, reason }: is `dir` the unpacked web build of this pin? */
export function checkOutput(dir, pin) {
  if (!existsSync(join(dir, 'index.html'))) return { ok: false, reason: 'no index.html in ' + dir + ' (run node scripts/build-pdfcraft.mjs)' };
  let s; try { s = JSON.parse(readFileSync(join(dir, STAMP), 'utf8')); } catch { return { ok: false, reason: 'no readable ' + STAMP + ' in ' + dir }; }
  if (!s || s.app !== 'pdfcraft' || typeof s.commit !== 'string' || typeof s.tag !== 'string') return { ok: false, reason: STAMP + ' is malformed' };
  if (s.commit !== pin.commit || s.tag !== pin.tag) return { ok: false, reason: 'built from ' + s.tag + ' ' + s.commit.slice(0, 12) + ', pin is ' + pin.tag + ' ' + pin.commit.slice(0, 12) };
  return { ok: true, reason: '' };
}
export const writeStamp = (dir, pin) => writeFileSync(join(dir, STAMP), JSON.stringify({ app: 'pdfcraft', tag: pin.tag, commit: pin.commit }, null, 2) + '\n');

const run = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 << 20 }); if (r.status !== 0) throw new Error(cmd + ' failed: ' + (r.stderr || r.error || '').toString().slice(0, 300)); return r.stdout; };

export async function build(pin = readPin()) {
  mkdirSync(CACHE, { recursive: true });
  const zip = join(CACHE, pin.asset);
  if (!existsSync(zip)) {
    const r = await fetch(assetUrl(pin)); if (!r.ok) throw new Error(assetUrl(pin) + ' answered ' + r.status);
    writeFileSync(zip, Buffer.from(await r.arrayBuffer()));
  }
  const got = createHash('sha256').update(readFileSync(zip)).digest('hex');
  if (got !== pin.sha256) { rmSync(zip); throw new Error('the download does not match the pinned sha256 (got ' + got.slice(0, 16) + '...)'); }
  const names = run('unzip', ['-Z1', zip]).split('\n').filter(Boolean), bad = names.find(n => !safeEntry(n));
  if (bad) throw new Error('the archive has an unsafe entry: ' + bad);
  const tmp = join(CACHE, 'unpacked'); rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp);
  run('unzip', ['-q', zip, '-d', tmp]);
  // the web build sits at the archive root or in one top folder
  const top = existsSync(join(tmp, 'index.html')) ? tmp : join(tmp, names[0].split('/')[0]);
  if (!existsSync(join(top, 'index.html'))) throw new Error('no index.html in the archive');
  rmSync(OUT, { recursive: true, force: true }); mkdirSync(dirname(OUT), { recursive: true }); renameSync(top, OUT);
  writeStamp(OUT, pin);
  return checkOutput(OUT, pin);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const pin = readPin(), now = checkOutput(OUT, pin);
  if (process.argv.includes('--check')) { console.log(now.ok ? 'pdfcraft output matches the pin' : 'pdfcraft output: ' + now.reason); process.exit(now.ok ? 0 : 1); }
  const r = now.ok ? now : await build(pin);
  console.log(r.ok ? 'PdfCraft ' + pin.tag + ' ready in public/pdfcraft' : 'pdfcraft output: ' + r.reason);
  process.exit(r.ok ? 0 : 1);
}
