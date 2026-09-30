// Bundle the built app (dist/) into one self-contained HTML page with the
// j12051_2.sm instance and the stored best order embedded inline, so it runs
// under a CSP that blocks all network requests. Run `npm run build` first.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// usage: node build-singlefile.mjs [out.html] [built dir, default dist]
const built = process.argv[3] || join(root, 'dist'), assets = join(built, 'assets');
const files = readdirSync(assets);
// the entry named by index.html, not the first .js: locale tables and workers are chunks of their own
const index = readFileSync(join(built, 'index.html'), 'utf8');
const jsFile = (index.match(/src="\/?assets\/([^"]+\.js)"/) || [])[1];
const cssFile = (index.match(/href="\/?assets\/([^"]+\.css)"/) || [])[1] || files.find(f => f.endsWith('.css'));
if (!jsFile || !cssFile) throw new Error('dist/assets incomplete — run `npm run build` first');

// `</script` inside JS strings must not close the inline tag
// T-17-09: lazy chunks with no imports of their own (the ten locale tables) ride along as strings and load
// from a blob: URL, so every language works offline; a relative import() would look for a file that is not there.
const chunks = {};
let js = readFileSync(join(assets, jsFile), 'utf8').replace(/import\("\.\/([^"]+\.js)"\)/g, (m, f) => {
  const src = files.includes(f) ? readFileSync(join(assets, f), 'utf8') : '';
  if (!src || /\bimport\b/.test(src)) return m;
  chunks[f] = src;
  return 'import(URL.createObjectURL(new Blob([__SM_CHUNKS__[' + JSON.stringify(f) + ']],{type:"text/javascript"})))';
});
js = 'const __SM_CHUNKS__=' + JSON.stringify(chunks) + ';\n' + js;
js = js.replace(/<\/script/g, '<\\/script');
const css = readFileSync(join(assets, cssFile), 'utf8');
const sm = readFileSync(join(root, 'public/uploads/j12051_2.sm'), 'utf8');
const best = readFileSync(join(root, 'public/best-order-227.json'), 'utf8').trim();

const html = `<title>AIRL Scheduling Engine</title>
<style>
${css}
html, body { overflow: hidden; }
#root { height: 100vh; overflow: auto; }
</style>
<div id="root"></div>
<script>window.__AIRL_EMBED__ = { sm: ${JSON.stringify(sm)}, best: ${best} };</script>
<script type="module">
${js}
</script>
`;

const out = process.argv[2] || join(root, 'dist/airl-singlefile.html');
writeFileSync(out, html);
console.log('wrote', out, Math.round(html.length / 1024) + 'KB');
