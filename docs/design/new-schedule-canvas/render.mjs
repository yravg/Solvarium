// Renders index.html at 1440, 1024 and 390 px to renders/ (gitignored) and reports page errors and horizontal overflow.
import { createRequire } from 'module'; import { fileURLToPath } from 'url'; import http from 'http'; import fs from 'fs'; import path from 'path';
const HERE = new URL('.', import.meta.url), p2 = (u) => fileURLToPath(new URL(u, HERE));
const { chromium } = createRequire(new URL('../../../app/package.json', HERE))('playwright');
const root = p2('.'), out = p2('renders'); fs.mkdirSync(out, { recursive: true });
const mime = { '.html': 'text/html', '.png': 'image/png' };
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html')); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': mime[path.extname(f)] || 'text/plain' }); r.end(b); } }); }).listen(4189);
const b = await chromium.launch(); const errs = [];
for (const [w, theme] of [[1440, 'light'], [1024, 'light'], [390, 'light'], [1440, 'dark']]) {
  const p = await (await b.newContext({ viewport: { width: w, height: 900 }, reducedMotion: 'reduce' })).newPage();
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|net::ERR/.test(m.text())) errs.push(m.text()); });
  await p.goto('http://localhost:4189/'); await p.evaluate((t) => document.querySelector(`.tg [data-t=${t}]`).click(), theme); await p.addStyleTag({ content: '.top{position:static!important}' }); await p.waitForTimeout(500);
  const ov = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, broken: [...document.images].filter((i) => !i.naturalWidth).length, nclip: [...document.querySelectorAll('.bd')].filter((e) => e.scrollHeight > e.clientHeight + 2).map((e) => e.closest('section')?.id) }));
  console.log(w, theme, JSON.stringify(ov));
  const ids = [...(await p.$$eval('section.board', (s) => s.map((x) => x.id)))];
  for (const id of ids) { if (process.argv[2] && !process.argv[2].split(',').includes(id)) continue; await (await p.$('#' + id)).screenshot({ path: `${out}/${id}-${w}-${theme}.png` }); }
}
console.log('errs', errs.slice(0, 5)); await b.close(); srv.close();
