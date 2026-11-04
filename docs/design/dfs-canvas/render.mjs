// Renders every board and every view (header buttons) at 1640 x 1600; reports overflow, broken images and console errors.
// Usage: node render.mjs [projectDir] [outDir] [onlyMatch]
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import http from 'http'; import fs from 'fs'; import path from 'path';
const HERE = new URL('.', import.meta.url);
const { chromium } = createRequire(new URL('../../../app/package.json', HERE))('playwright');
const p2 = (u) => fileURLToPath(new URL(u, HERE));
const root = process.argv[2] || p2('project'), out = process.argv[3] || p2('renders'), only = process.argv[4];
fs.mkdirSync(out, { recursive: true });
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': mime[path.extname(f)] || 'text/plain' }); r.end(b); } }); }).listen(4188);
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1640, height: 1600 } })).newPage();
let errs = [], bad = 0; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/fonts\.g/.test(m.text())) errs.push(m.text()); });
const check = () => p.evaluate(() => {
  const over = (e) => e.scrollHeight > e.clientHeight + 2 || e.scrollWidth > e.clientWidth + 2;
  const win = document.querySelector('.win'), pg = document.querySelector('.pg'), aside = document.querySelector('.aside'), board = document.querySelector('.board,.wf,.cvr');
  const innerW = win ? [...win.querySelectorAll('*')].filter(e => { const r = e.getBoundingClientRect(), w = win.getBoundingClientRect(); return r.width && (r.right > w.right + 1) && getComputedStyle(e).position !== 'fixed'; }).length : 0;
  return { win: win ? over(win) : null, pg: pg ? pg.scrollHeight > pg.clientHeight + 2 : null, pgH: pg ? [pg.scrollHeight, pg.clientHeight] : null, aside: aside ? aside.getBoundingClientRect().bottom > board.getBoundingClientRect().bottom : null, outRight: innerW, broken: [...document.images].filter(i => !i.naturalWidth).map(i => i.src), blank: !document.querySelector('.aside') && !!document.querySelector('.vw'), unbound: (document.body.innerText.match(/\{\{[^}]*\}\}/g) || []).slice(0, 3) };
});
for (const f of fs.readdirSync(root).filter(x => x.endsWith('.dc.html') && (!only || x.includes(only)))) {
  await p.goto('http://localhost:4188/' + f); await p.waitForTimeout(1500);
  const n = f.replace('.dc.html', ''), btns = await p.locator('.vw button').count();
  const runs = btns ? [...Array(btns).keys()] : [null];
  for (const i of runs) {
    if (i != null) { await p.locator('.vw button').nth(i).click(); await p.waitForTimeout(350); }
    await p.screenshot({ path: `${out}/r-${n}${i == null ? '' : '-' + i}.png` });
    const o = await check(); const fail = o.win || o.pg || o.aside || o.outRight || o.broken.length || o.unbound.length || o.blank;
    if (fail) bad++;
    console.log(fail ? 'FAIL' : 'ok  ', n, i ?? '', JSON.stringify(o));
  }
}
console.log('errs', errs.slice(0, 8)); console.log(bad ? bad + ' views with problems' : 'all views clean');
await b.close(); srv.close();
