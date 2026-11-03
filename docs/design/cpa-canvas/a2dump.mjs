import { createRequire } from 'module';
import { writeFileSync } from 'fs';
const req = createRequire('file:///E:/devSchedule/Solvarium/.claude/worktrees/lucid-nightingale-ae6706/app/package.json');
const { chromium } = req('playwright');
const out = process.argv[2], items = JSON.parse(process.argv[3]);
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
await ctx.addInitScript(() => { try { localStorage.setItem('yr-skin', 'neutral'); localStorage.setItem('yr-theme', 'light'); } catch {} });
const p = await ctx.newPage();
let css = new Set(), root = '';
for (const [sec, slug] of items) {
  await p.goto(`https://uiux.yraveragehub.io/${sec}/${slug}/preview.html?stage&style=clean&tpl=2`, { waitUntil: 'networkidle' });
  await p.waitForTimeout(800);
  const r = await p.evaluate((slug) => {
    const pre = 'yr-' + slug + '-t2';
    const el = document.querySelector('.' + pre) || document.querySelector('[class*="' + pre + '"]');
    const rules = [];
    for (const s of document.styleSheets) { let rs; try { rs = s.cssRules; } catch { continue; } for (const x of rs) { const t = x.cssText; if (t.includes(pre) || /^:root|^html|^\[data-skin|^\.yr-root|^body/.test(t)) rules.push(t); } }
    return { html: el ? el.outerHTML : null, rules, htmlAttrs: [...document.documentElement.attributes].map(a => a.name + '=' + a.value), bodyCls: document.body.className };
  }, slug);
  r.rules.forEach(x => css.add(x));
  writeFileSync(`${out}/${slug}.html`, r.html || '');
  console.log(slug, (r.html || '').length, r.rules.length, r.htmlAttrs.join(' '), r.bodyCls);
}
writeFileSync(out + '/a2.css', [...css].join('\n'));
await b.close();
