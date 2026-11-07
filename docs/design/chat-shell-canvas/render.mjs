import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import http from 'http'; import fs from 'fs'; import path from 'path';
const HERE = new URL('.', import.meta.url);
const req = createRequire(new URL('../../../app/package.json', HERE));
const { chromium } = req('playwright');
const p2 = (u) => fileURLToPath(new URL(u, HERE));
const root = process.argv[2] || p2('project'), out = process.argv[3] || p2('renders'), only = process.argv[4];
fs.mkdirSync(out, { recursive: true });
const mime = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.png':'image/png', '.svg':'image/svg+xml' };
const srv = http.createServer((q,r)=>{ const f=path.join(root,decodeURIComponent(q.url.split('?')[0])); fs.readFile(f,(e,b)=>{ if(e){r.writeHead(404);r.end();} else {r.writeHead(200,{'content-type':mime[path.extname(f)]||'text/plain'});r.end(b);} }); }).listen(4178);
const b = await chromium.launch();
const p = await (await b.newContext({ viewport:{width:1640,height:1600} })).newPage();
const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{ if(m.type()==='error') errs.push(m.text()); });
for (const f of fs.readdirSync(root).filter(x=>x.endsWith('.dc.html') && (!only||x.includes(only)))) {
  await p.goto('http://localhost:4178/'+f); await p.waitForTimeout(1800);
  const btns = await p.locator('.vw button').count();
  const n = f.replace('.dc.html','');
  if (!btns) { await p.screenshot({path:`${out}/r-${n}.png`}); }
  for (let i=0;i<btns;i++){ await p.locator('.vw button').nth(i).click(); await p.waitForTimeout(1300); await p.screenshot({path:`${out}/r-${n}-${i}.png`,fullPage:true}); 
    const o = await p.evaluate(()=>{ const c=document.querySelector('.pg'); const w=document.querySelector('.note'); return { pg:c?[c.scrollHeight,c.clientHeight]:null, notes:[...document.querySelectorAll('.note')].map(e=>e.scrollHeight>e.clientHeight), cf:[...document.querySelectorAll('.cf')].map(e=>e.scrollWidth>e.clientWidth), brokenImg:[...document.images].filter(i=>!i.naturalWidth).map(i=>i.src) }; });
    console.log(n,i,JSON.stringify(o)); }
}
console.log('errs',errs.slice(0,5)); await b.close(); srv.close();
