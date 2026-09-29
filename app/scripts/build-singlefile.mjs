// Bundle the built app (dist/) into one self-contained HTML page with the
// j12051_2.sm instance and the stored best order embedded inline, so it runs
// under a CSP that blocks all network requests. Run `npm run build` first.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// usage: node build-singlefile.mjs [out.html] [built dir, default dist]
const assets = join(process.argv[3] || join(root, 'dist'), 'assets');
const files = readdirSync(assets);
const jsFile = files.find(f => f.endsWith('.js'));
const cssFile = files.find(f => f.endsWith('.css'));
if (!jsFile || !cssFile) throw new Error('dist/assets incomplete — run `npm run build` first');

// `</script` inside JS strings must not close the inline tag
const js = readFileSync(join(assets, jsFile), 'utf8').replace(/<\/script/g, '<\\/script');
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
