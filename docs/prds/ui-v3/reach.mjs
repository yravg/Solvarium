// Walks four-panel-layout-mock.html in a browser and records every label a reviewer can reach by clicking: each header group, screen,
// sub-screen pill, popup (Menus, category flyouts, version, layout, calculation, level, optimize, view), the Project Window and the
// panes. Output: reach.json, read by coverage.mjs. Run from anywhere: node reach.mjs (needs the app's Playwright).
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';
const require = createRequire(fileURLToPath(new URL('../../../app/package.json', import.meta.url)));
const { chromium } = require('playwright');
const inv = JSON.parse(readFileSync(new URL('./inventory.json', import.meta.url), 'utf8'));
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1700, height: 1000 } });
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto(new URL('../four-panel-layout-mock.html#planner', import.meta.url).href);
await p.waitForTimeout(300);

// Everything visible in the page, plus every tooltip. Closed <details> are opened first, hidden toolbars are shown.
const grab = () => p.evaluate(() => {
  document.querySelectorAll('#app details').forEach(d => { d.open = true; });
  const t = document.querySelector('#app').innerText, ti = [...document.querySelectorAll('#app [title]')].map(e => e.title).join('\n');
  return (t + '\n' + ti).toLowerCase();
});
const all = [], per = {}, add = async (name, tab) => { const t = await grab(); all.push(t); if (tab) per[tab] = (per[tab] || '') + '\n' + t; return t; };

await p.evaluate(() => { S.ribbon = true; S.tbMode = 'ribbon'; S.tbs.forEach(x => { x.show = true; }); });
for (const g of inv.groups) { await p.evaluate((g) => { S.group = g; render(); }, g); await add('group ' + g); }
for (const s of inv.screens) {
  await p.evaluate((t) => showScreen(t), s.tab); await add('screen ' + s.tab, s.tab);
  for (const sub of s.subs) { await p.evaluate(([t, k]) => { S.sub[t] = k; render(); }, [s.tab, sub.key]); await add('sub ' + s.tab + ':' + sub.key, s.tab); }
}
await p.evaluate(() => { S.screen = 'resources'; render(); }); await add('resources view');
await p.evaluate(() => { showScreen('gantt'); PANES.forEach(q => openPane(q.k)); S.noFit = true; render(); }); await add('all panes');
await p.evaluate(() => { PANES.forEach(q => { pane(q.k).open = false; }); S.bottom = true; MORE.forEach(m => { S.btab = m[0]; }); S.more = true; render(); }); await add('bottom more');
for (const t of ['pred', 'succ', 'assign', 'gen', 'stat', 'prob', 'log', 'rep', 'res', 'eva', 'con', 'nts']) { await p.evaluate((t) => { S.btab = t; S.more = false; render(); }, t); await add('bottom ' + t); }
for (const id of ['menus', 'view', 'ver', 'layout', 'calc', 'level', 'optimize', ...inv.categories.map(c => 'cat:' + c.id), ...inv.menus.map(m => 'm:' + m.id)]) {
  await p.evaluate((id) => { S.pop = { id, x: 40, y: 80 }; render(); }, id); await add('pop ' + id);
}
await p.evaluate(() => { S.pop = null; S.modal = 'pw'; S.mcat = 'all'; S.mq = ''; render(); }); await add('project window');
await p.evaluate(() => { S.modal = null; S.tbm = { id: 'all', x: 40, y: 80 }; render(); }); await add('toolbars menu');
// every control sheet (the crawl record, one per surface of the live app); a screen's sheets count for that screen
const sheetTab = (n) => n === 'home' || /^screen:home/.test(n) ? 'projects' : (n.match(/^screen:([a-z]+)/) || [])[1] || null;
for (const n of await p.evaluate(() => Object.keys(REC.s))) { await p.evaluate((n) => { S.modal = 'sheet'; S.sheet = n; render(); }, n); await add('sheet ' + n, sheetTab(n));
  const [want, got] = await p.evaluate((n) => [REC.s[n].c.length, document.querySelectorAll('.sheetbody .wb,.sheetbody .wf,.sheetbody .wc,.sheetbody .wh,.sheetbody th').length], n);
  if (want !== got) { errs.push('sheet ' + n + ': ' + want + ' recorded, ' + got + ' drawn'); }
}
await p.evaluate(() => { S.modal = null; render(); });
const text = all.join('\n');
writeFileSync(new URL('./reach.json', import.meta.url), JSON.stringify({ states: all.length, errors: errs, text, per }));
console.log('states', all.length, 'chars', text.length, 'errors', errs);
await b.close();
