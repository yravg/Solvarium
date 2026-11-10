// OCR-01: the OCR engine files, served from this origin. One pin: app/scripts/ocr.pin.json.
// Copies the tesseract.js worker and the three LSTM wasm cores from node_modules (Apache-2.0, with the LICENSE) and the pinned English
// model from the npm registry (integrity checked) into app/public/ocr/ (gitignored, never committed; Vite serves it at /ocr/ and copies
// it into dist), with ocr.build.json { engine, core, lang }. Nothing upstream is edited.
//   node scripts/ocr-assets.mjs           ensure the output matches the pin
//   node scripts/ocr-assets.mjs --check   exit 0 when the output matches the pin, 1 when not (fetches nothing)
//   node scripts/ocr-assets.mjs --soft    as the first, but a failed fetch warns and exits 0 (npm run build calls this)
// Needs network once, for the model (about 3 MB); its cache is app/.ocr/ (gitignored).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const OUT = join(APP, 'public', 'ocr');
export const STAMP = 'ocr.build.json';
const CACHE = join(APP, '.ocr'), NM = join(APP, 'node_modules');
const CORES = ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'];
const VER = /^\d+\.\d+\.\d+$/;

export function validatePin(p) {
  if (!p || p.licence !== 'Apache-2.0') throw new Error('ocr.pin.json: licence must be Apache-2.0');
  if (!p.engine || p.engine.name !== 'tesseract.js' || !VER.test(String(p.engine.version))) throw new Error('ocr.pin.json: engine must be tesseract.js at an exact version');
  if (!p.core || p.core.name !== 'tesseract.js-core' || !VER.test(String(p.core.version))) throw new Error('ocr.pin.json: core must be tesseract.js-core at an exact version');
  const l = p.lang || {};
  if (!/^@tesseract\.js-data\/[a-z_]+$/.test(String(l.package)) || !VER.test(String(l.version)) || !/^[\w.]+\/[a-z_]+\.traineddata\.gz$/.test(String(l.file)) || !/^sha512-[A-Za-z0-9+/]+=*$/.test(String(l.integrity)))
    throw new Error('ocr.pin.json: lang needs package, exact version, file and a sha512 integrity');
  if (!Array.isArray(p.watch) || p.watch.some(w => !w || !w.name || !/^https:\/\//.test(String(w.url)))) throw new Error('ocr.pin.json: watch must list the references to check (name, https url)');
  return p;
}
export const readPin = () => validatePin(JSON.parse(readFileSync(join(APP, 'scripts', 'ocr.pin.json'), 'utf8')));

/** Output file names that may exist: nothing else lands here. */
export const allowedFile = (f) => f === 'worker.min.js' || f === 'LICENSE' || f === STAMP || f === 'eng.traineddata.gz' || CORES.includes(f);
const stampOf = (pin) => ({ engine: pin.engine.version, core: pin.core.version, lang: pin.lang.package + '@' + pin.lang.version + '/' + pin.lang.file });

/** { ok, reason }: is `dir` the output of this pin, with only allowed files? */
export function checkOutput(dir, pin) {
  let s; try { s = JSON.parse(readFileSync(join(dir, STAMP), 'utf8')); } catch { return { ok: false, reason: 'no readable ' + STAMP + ' in ' + dir + ' (run node scripts/ocr-assets.mjs)' }; }
  const want = stampOf(pin);
  for (const k of Object.keys(want)) if (s[k] !== want[k]) return { ok: false, reason: k + ' is ' + s[k] + ', pin is ' + want[k] };
  const have = readdirSync(dir);
  for (const f of ['worker.min.js', 'LICENSE', 'eng.traineddata.gz', ...CORES]) if (!have.includes(f)) return { ok: false, reason: 'missing ' + f };
  for (const f of have) if (!allowedFile(f)) return { ok: false, reason: 'not allowed in the output: ' + f };
  return { ok: true, reason: '' };
}

const installed = (name) => JSON.parse(readFileSync(join(NM, name, 'package.json'), 'utf8')).version;

async function langFile(l) { // the model from the pinned npm tarball; the tarball is checked against the pin before anything is unpacked
  const tgz = join(CACHE, l.package.replace('/', '-') + '-' + l.version + '.tgz');
  mkdirSync(CACHE, { recursive: true });
  if (!existsSync(tgz)) {
    const url = 'https://registry.npmjs.org/' + l.package + '/-/' + l.package.split('/')[1] + '-' + l.version + '.tgz';
    const r = await fetch(url); if (!r.ok) throw new Error(url + ' answered ' + r.status);
    writeFileSync(tgz, Buffer.from(await r.arrayBuffer()));
  }
  const got = 'sha512-' + createHash('sha512').update(readFileSync(tgz)).digest('base64');
  if (got !== l.integrity) { rmSync(tgz); throw new Error('the language data does not match the pinned integrity (got ' + got.slice(0, 24) + '...)'); }
  const dir = join(CACHE, 'unpacked'); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir);
  const t = spawnSync('tar', ['-xzf', tgz, '-C', dir, 'package/' + l.file], { encoding: 'utf8' });
  if (t.status !== 0) throw new Error('tar could not unpack ' + l.file + ': ' + (t.stderr || t.error));
  return join(dir, 'package', l.file);
}

export async function build(pin = readPin()) {
  for (const [k, name] of [['engine', 'tesseract.js'], ['core', 'tesseract.js-core']])
    if (installed(name) !== pin[k].version) throw new Error(name + ' ' + installed(name) + ' is installed, the pin says ' + pin[k].version + ' (npm install, or move the pin)');
  const lang = await langFile(pin.lang);
  rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
  copyFileSync(join(NM, 'tesseract.js', 'dist', 'worker.min.js'), join(OUT, 'worker.min.js'));
  copyFileSync(join(NM, 'tesseract.js', 'LICENSE.md'), join(OUT, 'LICENSE'));
  for (const f of CORES) copyFileSync(join(NM, 'tesseract.js-core', f), join(OUT, f));
  copyFileSync(lang, join(OUT, 'eng.traineddata.gz'));
  writeFileSync(join(OUT, STAMP), JSON.stringify(stampOf(pin), null, 2) + '\n');
  return checkOutput(OUT, pin);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const pin = readPin(), now = checkOutput(OUT, pin);
  if (process.argv.includes('--check')) { console.log(now.ok ? 'ocr output matches the pin' : 'ocr output: ' + now.reason); process.exit(now.ok ? 0 : 1); }
  // --soft (the prebuild hook): a build with no network still succeeds; the app then says OCR could not load instead of reading a scan
  const r = now.ok ? now : await build(pin).catch(e => { if (!process.argv.includes('--soft')) throw e; console.warn('ocr engine files not built: ' + e.message); process.exit(0); });
  console.log(r.ok ? 'ocr engine files ready in public/ocr (' + JSON.stringify(stampOf(pin)) + ')' : 'ocr output: ' + r.reason);
  process.exit(r.ok ? 0 : 1);
}
