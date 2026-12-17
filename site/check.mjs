// Guards the page's privacy claim and its translation: node site/check.mjs  (exit 1 on any failure)
// Scans every deployable file under site/public:
// 1. no reference to another origin: http(s)://, ws(s)://, protocol-relative //host in src / href / action / srcset /
//    poster / url() / @import / string literals. ALLOW lists origins that may appear (the site's own, once it has a domain).
// 2. no inline <style>, style="", inline <script> or on* handler in the HTML (the CSP would block them)
// 3. every data-i18n key has a Bahasa Indonesia string, every JS string exists in both languages
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('./public/', import.meta.url));
const ALLOW = []; // e.g. 'https://solvarium.example' for an absolute og:image
// Navigation-only external links (<a href="...">) and CLI install commands inside <code> permitted in HTML; never allowed in src/url/@import/JS.
const ALLOW_HREF = ['https://github.com/yravg/Solvarium'];
const ALLOW_CODE = ['https://raw.githubusercontent.com/yravg/Solvarium/'];
const TEXT = new Set(['.html', '.css', '.js', '.svg', '.json', '.xml', '.webmanifest']); // what a browser loads
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk(dir).filter((p) => TEXT.has(extname(p)) && !p.endsWith('_headers'));
const fails = [];
const XMLNS = /https?:\/\/www\.w3\.org\/(2000\/svg|1999\/xlink)/g;
const EXTERNAL = [
  /\b(?:https?|wss?):\/\/[^\s"'<>)`]+/gi,
  /\b(?:src|href|action|srcset|poster|data)\s*=\s*["']?\s*\/\/[^\s"'>]+/gi,
  /url\(\s*["']?\s*\/\/[^)]+\)/gi,
  /@import\s+(?:url\()?\s*["']?\s*\/\//gi,
  /["'`]\/\/[\w.-]+\.[a-z]{2,}/gi,
];
for (const f of files) {
  const name = relative(dir, f);
  let s = readFileSync(f, 'utf8').replace(XMLNS, '');
  for (const a of ALLOW) s = s.split(a).join('');
  let scan = s;
  if (extname(f) === '.html') {
    for (const a of ALLOW_HREF) {
      const esc = a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      scan = scan.replace(new RegExp(`(<a\\b[^>]*\\bhref=")${esc}[^"]*"`, 'gi'), '$1"');
    }
    for (const a of ALLOW_CODE) {
      const esc = a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      scan = scan.replace(new RegExp(`(<code>[^<]*)${esc}[^\\s<]+`, 'gi'), '$1');
    }
  }
  const hits = EXTERNAL.flatMap((re) => scan.match(re) || []);
  if (hits.length) fails.push(`${name}: external reference ${[...new Set(hits)].slice(0, 5).join(' ')}`);
  if (extname(f) === '.html') {
    if (/<style[\s>]/i.test(s)) fails.push(`${name}: inline <style>`);
    if (/\sstyle\s*=/i.test(s)) fails.push(`${name}: style="" attribute`);
    if (/<script(?![^>]*\ssrc=)[^>]*>/i.test(s)) fails.push(`${name}: inline <script>`);
    if (/\son[a-z]+\s*=/i.test(s)) fails.push(`${name}: inline on* handler`);
  }
}
globalThis.window = {};
new Function(readFileSync(join(dir, 'assets/i18n.js'), 'utf8'))();
const D = globalThis.window.SOLV_I18N;
const html = readFileSync(join(dir, 'index.html'), 'utf8');
const keys = new Set([...html.matchAll(/data-i18n="([^"]+)"/g)].map((m) => m[1]));
for (const m of html.matchAll(/data-i18n-attr="([^"]+)"/g)) m[1].split(';').forEach((p) => keys.add(p.split(':')[1]));
for (const k of keys) if (!D.id[k]) fails.push(`i18n: no Bahasa Indonesia string for ${k}`);
const js = readFileSync(join(dir, 'assets/site.js'), 'utf8');
for (const [, k] of js.matchAll(/tr\('([^']+)'/g)) if (!D.en[k] || !D.id[k]) fails.push(`i18n: JS string ${k} missing in en or id`);
const css = readFileSync(join(dir, 'assets/site.css'), 'utf8');
for (const f of readdirSync(join(dir, 'assets/fonts')).filter((x) => x.endsWith('.woff2'))) if (!css.includes(f)) fails.push(`fonts: ${f} shipped but unused`);
if (fails.length) { console.error('site check FAILED\n- ' + fails.join('\n- ')); process.exit(1); }
console.log(`site check ok: ${files.length} files in site/public, no external origins, no inline code, ${keys.size} keys translated`);
