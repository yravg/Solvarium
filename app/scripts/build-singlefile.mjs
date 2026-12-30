// Bundle the built app (dist/) into one self-contained HTML page with the
// j12051_2.sm instance and the stored best order embedded inline, so it runs
// with no network at all. Run `npm run build:single` first (T-08-11: `npm run build` is code-split).
//
// T-62-01 size: the app script is about 3.2 MB of minified JS, which alone broke the 2 MB gate. The page now
// carries it as gzip + base64 (about 1.2 MB) and a 1 KB loader inflates it with the browser's own
// DecompressionStream (Chrome/Edge 80+, Firefox 113+, Safari 16.4+) before the app starts. Nothing is dropped:
// the page runs the same bytes as dist/, so every result is identical. Its payload is tested by
// scripts/test-singlefile-size.mjs (docs/RELEASE.md, "Single-file size").
//
// Usage: npm run build:single, then node build-singlefile.mjs [out.html] [built dir, default dist-single]
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const built = process.argv[3] || join(root, 'dist-single'), assets = join(built, 'assets');
const files = readdirSync(assets);
// the entry named by index.html, not the first .js: locale tables and workers are chunks of their own
const index = readFileSync(join(built, 'index.html'), 'utf8');
const jsFile = (index.match(/src="\/?assets\/([^"]+\.js)"/) || [])[1];
const cssFile = (index.match(/href="\/?assets\/([^"]+\.css)"/) || [])[1] || files.find(f => f.endsWith('.css'));
if (!jsFile || !cssFile) throw new Error('dist/assets incomplete — run `npm run build` first');
// T-08-11: `npm run build` is the code-split web edition (screens are chunks importing the entry); only the one-entry edition inlines.
if (/name="sm-edition" content="web"/.test(index)) throw new Error(built + ' is the code-split web build: run `npm run build:single` and pass its folder (default dist-single)');

const wasmAsset = files.find(name => /^solvarium_wasm_bg[^/]*\.wasm$/.test(name));
const wasm = wasmAsset ? gzipSync(readFileSync(join(assets, wasmAsset)), { level: 9 }).toString('base64') : null;
const pack = (text) => gzipSync(Buffer.from(text, 'utf8'), { level: 9 }).toString('base64');

// T-17-09: lazy chunks with no imports of their own (the ten locale tables) ride along gzipped and load on demand
// from a blob: URL, so every language works offline; a relative import() would look for a file that is not there.
// __SM_CHUNK__(name) (defined by the loader below) inflates the chunk and imports it.
const chunks = {};
const js = readFileSync(join(assets, jsFile), 'utf8').replace(/import\("\.\/([^"]+\.js)"\)/g, (m, f) => {
  const src = files.includes(f) ? readFileSync(join(assets, f), 'utf8') : '';
  if (!src || /(?:^|[;}\n])\s*import\s*[{*"'(\w]/.test(src)) return m; // a real import statement (a translation may use the word "import" in a string)
  chunks[f] = pack(src);
  return '__SM_CHUNK__(' + JSON.stringify(f) + ')';
});
const css = readFileSync(join(assets, cssFile), 'utf8');
const sm = readFileSync(join(root, 'public/uploads/j12051_2.sm'), 'utf8');
const best = readFileSync(join(root, 'public/best-order-227.json'), 'utf8').trim();

// The loader: base64 → bytes → DecompressionStream('gzip') → text. The app starts as an inline module script that
// is removed from the DOM again right after it is queued, so the page keeps exactly two scripts (the embed and
// this loader) and "Export ZIP" from the page (io/offlineHtml.js) rebuilds the same self-contained file.
const loader = `
var P = __SM_PAYLOAD__;
function unpack(b64) {
  var s = atob(b64), u = new Uint8Array(s.length);
  for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return new Response(new Response(u).body.pipeThrough(new DecompressionStream('gzip')));
}
function inflate(b64) { return unpack(b64).text(); }
if (P.wasm) window.__SOLVARIUM_OFFLINE_WASM__ = function () { return unpack(P.wasm).arrayBuffer(); };
window.__SM_CHUNK__ = function (f) {
  return inflate(P.chunks[f]).then(function (src) { return import(URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))); });
};
// The stylesheet rides in the payload too (about 62 KB plain, 14 KB packed) and is in place before the app starts.
inflate(P.css).then(function (css) {
  var st = document.createElement('style');
  st.textContent = css;
  document.head.appendChild(st);
  return inflate(P.main);
}).then(function (src) {
  var s = document.createElement('script');
  s.type = 'module';
  s.textContent = src;
  document.head.appendChild(s);
  s.remove();
}).catch(function (e) {
  document.getElementById('root').textContent = 'This page needs a current browser (Chrome or Edge 80, Firefox 113, Safari 16.4 or newer). ' + (e && e.message ? e.message : e);
});
`;

const html = `<title>Solvarium – Project Scheduling & Planning Software</title>
<style>
html, body { overflow: hidden; }
#root { height: 100vh; overflow: auto; }
</style>
<div id="root"></div>
<script>window.__AIRL_EMBED__ = { sm: ${JSON.stringify(sm)}, best: ${best} };</script>
<script>
var __SM_PAYLOAD__ = ${JSON.stringify({ main: pack(js), css: pack(css), chunks, wasm })};${loader}</script>
`;

const out = process.argv[2] || join(root, 'dist/airl-singlefile.html');
writeFileSync(out, html);
const bytes = Buffer.byteLength(html);
console.log('wrote', out, Math.round(bytes / 1024) + 'KB', '(' + bytes + ' bytes; app script ' + js.length + ' bytes before gzip)');
