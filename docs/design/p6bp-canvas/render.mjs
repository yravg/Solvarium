// Renders every board and every view (Before, After, states) to renders/, reports page errors, broken images and overflow,
// and writes renders/sizes.json (board heights) that build.mjs reads for canvas.json. Copied from ../gds-canvas/render.mjs.
// Usage: node render.mjs [only]   (needs Playwright from app/)
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import http from 'http'; import fs from 'fs'; import path from 'path';
const HERE = new URL('.', import.meta.url);
const { chromium } = createRequire(new URL('../../../app/package.json', HERE))('playwright');
const p2 = (u) => fileURLToPath(new URL(u, HERE));
const root = p2('project'), out = p2('renders'), only = process.argv[2];
fs.mkdirSync(out, { recursive: true });
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': mime[path.extname(f)] || 'text/plain' }); r.end(b); } }); });
await new Promise(ok => srv.listen(0, ok));
const port = srv.address().port;
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1640, height: 1600 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/fonts\.g|ERR_NAME|ERR_INTERNET/.test(m.text())) errs.push(m.text()); });
const sizesFile = path.join(out, 'sizes.json'), sizes = fs.existsSync(sizesFile) ? JSON.parse(fs.readFileSync(sizesFile, 'utf8')) : {};
let bad = 0;
for (const f of fs.readdirSync(root).filter(x => x.endsWith('.dc.html') && (!only || x.includes(only)))) {
  errs.length = 0;
  await p.goto(`http://localhost:${port}/${f}`); await p.waitForLoadState('networkidle'); await p.waitForTimeout(600);
  const n = f.replace('.dc.html', ''), btns = await p.locator('.vw button').count();
  let h = 0;
  for (let i = 0; i < Math.max(1, btns); i++) {
    if (btns) { await p.locator('.vw button').nth(i).click(); await p.waitForTimeout(250); }
    const o = await p.evaluate(() => { const el = document.querySelector('.board, .cvr'); const win = document.querySelector('.win'); return { h: el ? Math.ceil(el.getBoundingClientRect().height) : 0, over: document.documentElement.scrollWidth - innerWidth, broken: [...document.images].filter(i => i.complete && !i.naturalWidth).map(i => i.getAttribute('src')), winOver: win ? [...win.querySelectorAll('.p6b')].some(x => x.scrollWidth > x.clientWidth + 1) : false }; });
    h = Math.max(h, o.h);
    await p.screenshot({ path: `${out}/r-${n}${btns ? '-' + i : ''}.png`, fullPage: true });
    const fail = o.over > 0 || o.broken.length || o.winOver || errs.length;
    if (fail) bad++;
    console.log(n, i, o.h, fail ? `FAIL over ${o.over} winOver ${o.winOver} broken ${o.broken.join(',')} errs ${errs.slice(0, 2).join(' | ')}` : 'ok');
  }
  sizes[f] = h;
}
fs.writeFileSync(sizesFile, JSON.stringify(sizes, null, 1));
await b.close(); srv.close();
console.log(bad ? `${bad} view(s) failed` : 'all views ok');
process.exit(bad ? 1 : 0);
