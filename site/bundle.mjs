// One-file copy of the site that opens straight from disk (file://): CSS, scripts, fonts, favicon and Skedy
// are inlined. Output: site/out/solvarium.html + solvarium-privacy.html (gitignored). Usage: node site/bundle.mjs
// The deployed site stays site/public as is: its CSP forbids inline code, and no headers apply to a local file.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pub = join(here, 'public');
const out = join(here, 'out');
const read = (p) => readFileSync(join(pub, p), 'utf8');
const dataUri = (p, type) => `data:${type};base64,${readFileSync(join(pub, p)).toString('base64')}`;

// every swap must hit, so a renamed asset fails the build instead of shipping a broken copy
function swap(text, from, to, label) {
  if (!text.includes(from)) throw new Error(`bundle: "${label}" not found`);
  return text.split(from).join(to);
}
const css = (p) => read(p).replace(/url\((fonts\/[^)]+\.woff2)\)/g, (_, f) => `url(${dataUri('assets/' + f, 'font/woff2')})`);
const js = (p) => read(p).replace(/<\/script/gi, '<\\/script');
const favicon = dataUri('assets/favicon.svg', 'image/svg+xml');

function page(file, links) {
  let html = read(file).replace(/<link rel="preload"[^>]*>\n/g, '');
  html = swap(html, 'href="assets/favicon.svg"', `href="${favicon}"`, file + ' favicon');
  html = html.replace(/<link rel="stylesheet" href="(assets\/[^"]+\.css)">/g, (_, p) => `<style>\n${css(p)}</style>`);
  const scripts = [];
  html = html.replace(/<script src="(assets\/[^"]+\.js)" defer><\/script>\n?/g, (_, p) => { scripts.push(p); return ''; });
  // defer → end of body keeps the same order and timing: the DOM is parsed before the scripts run
  const inline = scripts.map((p) => {
    let s = js(p);
    if (p === 'assets/site.js') s = swap(s, "fetch('assets/skedy.svg')", `fetch('${dataUri('assets/skedy.svg', 'image/svg+xml')}')`, 'Skedy fetch');
    return `<script>\n${s}</script>\n`;
  }).join('');
  html = swap(html, '</body>', inline + '</body>', file + ' body');
  for (const [from, to] of links) html = swap(html, from, to, file + ' ' + from);
  if (/(?:src|href)="assets\//.test(html)) throw new Error(`bundle: ${file} still points at assets/`);
  return html;
}

mkdirSync(out, { recursive: true });
const landing = page('index.html', [['href="privacy.html"', 'href="solvarium-privacy.html"']]);
const privacy = page('privacy.html', [['href="index.html"', 'href="solvarium.html"'], ['src="assets/favicon.svg"', `src="${favicon}"`]]);
writeFileSync(join(out, 'solvarium.html'), landing);
writeFileSync(join(out, 'solvarium-privacy.html'), privacy);
const kb = (s) => Math.round(Buffer.byteLength(s) / 1024);
console.log(`bundle ok: site/out/solvarium.html ${kb(landing)} KB, site/out/solvarium-privacy.html ${kb(privacy)} KB`);
