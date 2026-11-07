// Prints each board's content height at 1640 px (for HEIGHTS in boards-chat.mjs) and, with `shots`, saves one PNG per state to renders/.
// Usage: node measure.mjs [filter] [shots]. Own port, so it runs while render.mjs (port 4178) is busy.
import { createRequire } from 'module'; import http from 'http'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const HERE = new URL('.', import.meta.url), p2 = (u) => fileURLToPath(new URL(u, HERE));
const { chromium } = createRequire(new URL('../../../app/package.json', HERE))('playwright');
const root = p2('project');
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': ({ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' })[path.extname(f)] || 'text/plain' }); r.end(b); } }); }).listen(0);
const port = srv.address().port, b = await chromium.launch(), pg = await (await b.newContext({ viewport: { width: 1640, height: 1600 } })).newPage();
for (const f of fs.readdirSync(root).filter(x => /^CH0[1-6].*\.dc\.html$/.test(x) && (!process.argv[2] || x.includes(process.argv[2])))) {
  await pg.goto(`http://localhost:${port}/${f}`); await pg.waitForTimeout(1200);
  const n = await pg.locator('.vw button').count(); const hs = [];
  for (let i = 0; i < Math.max(n, 1); i++) { if (n) { await pg.locator('.vw button').nth(i).click(); await pg.waitForTimeout(250); if (process.argv[3] === 'shots') await pg.screenshot({ path: p2(`renders/r-${f.replace('.dc.html', '')}-${i}.png`), fullPage: true }); }
    hs.push(await pg.evaluate(() => { const b = document.querySelector('.board'); const w = document.querySelector('.win'); const bad = [...w.querySelectorAll('.note')].filter(n => n.getBoundingClientRect().bottom > w.getBoundingClientRect().bottom || n.getBoundingClientRect().right > w.getBoundingClientRect().right).length; let last = 0; for (const c of b.children) last = Math.max(last, c.offsetTop + c.offsetHeight); return [last + 44, bad]; })); }
  console.log(f, 'content', Math.max(...hs.map(x => x[0])), 'notes outside window', hs.map(x => x[1]).join(','));
}
await b.close(); srv.close();
