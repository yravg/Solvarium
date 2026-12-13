// Simple mode stage 1 (Solvarium; adapted from the Clausarium sibling): every visible element of the board vs the app, same state, same DOM path: computed colour, background,
// border colour, font size / weight / family. Catches app styles leaking into the board (e.g. white menu text).
//   APP_URL=http://127.0.0.1:33071/ node tools/simple-e/deep-colours.mjs     exit 1 on any difference
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.resolve(HERE, '../../app/package.json'));
const { chromium } = require('playwright');
const guardRoute = (r) => r.abort();
const signInIfAsked = async () => {};
const quiet = (ctx) => ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* private mode */ } });
const BOARD = 'file://' + path.resolve(HERE, '../../docs/design/pipeline-canvas-mockups.html');
const APP_URL = (process.env.APP_URL || 'http://127.0.0.1:33071/').replace(/\/?$/, '/');
const STATES = {
  'start': [], 'project chip': [['click', '.stop .pchip']], 'run menu': [['click', '.stop [data-tog="runm"]']],
  'export menu': [['click', '.stop [data-tog="exp"]']], 'share menu': [['click', '.ebar [data-tog="share"]']],
  'more menu': [['click', '.ebar [data-tog="more"]']], 'show filter': [['click', '[data-tog="vf"]']],
  'templates': [['click', '[data-tog="tpl"]']], '+ chart': [['click', '[data-tog="chart"]']],
  'right-click card': [['ctx', '.cvw .node[data-n="DCMA"]']], 'quick look': [['dblev', '.cvw .node[data-n="DCMA"]']],
  'chart large view': [['dblev', '.cvw .node[data-n="RH"]']], 'new tab page': [['click', '.tabstrip [data-home]']],
  'shortcuts': [['key', '?']], 'run': [['click', '.stop .runb']], 'search': [['key', 'Control+k']],
  'side panel trace': [['click', '.ebar [data-tog="side"]'], ['click', '.stabs [data-side="trace"]']],
  'run history': [['click', '.stop .runb'], ['click', '.stop [data-tog="hist"]']], 'lanes': [['click', '[data-emode="lanes"]']],
  'what changed list': [['click', '[data-tog="rev"]']], 'risk': [['click', '[data-tog="sim"]']],
  'hover card': [['hover', '.cvw .node[data-n="CPM"]']], 'hover Run': [['hover', '.stop .runb']], 'hover tab': [['hover', '.tabstrip .tab:nth-child(2)']],
  'hover chat chip': [['hover', '.chat .refs button']], 'hover menu item': [['click', '.ebar [data-tog="more"]'], ['hover', '.pop button']], 'toast (Tidy up)': [['click', '[data-tidy]']],
};
const act = async (p, root, [k, sel]) => {
  const q = root ? root + ' ' + sel : sel;
  if (k === 'click') await p.click(q, { force: true }); else if (k === 'ctx') await p.click(q, { button: 'right', force: true });
  else if (k === 'hover') await p.hover(q, { force: true });
  else if (k === 'dblev') await p.locator(q).first().dispatchEvent('dblclick', { bubbles: true }); else await p.keyboard.press(sel);
  await p.waitForTimeout(150);
};
const snap = (p, root) => p.evaluate((root) => {
  const fr = document.querySelector((root ? root + ' ' : '') + '.frame'), o = {};
  const key = (e) => { const s = []; for (let a = e; a && a !== fr; a = a.parentElement) { let i = 0; for (let b = a; (b = b.previousElementSibling);) if (b.tagName === a.tagName) i++; s.unshift(a.tagName + i); } return s.join('/'); };
  for (const e of fr.querySelectorAll('*')) {
    if (e.closest('.smx,svg,textarea,input,.st,.agctl,.agok')) continue; const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const c = getComputedStyle(e); if (c.visibility === 'hidden' || +c.opacity === 0) continue;
    o[key(e)] = [c.color, c.backgroundColor, c.borderTopColor, c.fontSize, c.fontWeight, c.fontFamily.split(',')[0], e.className && String(e.className).slice(0, 30)];
  }
  return o;
}, root);
const browser = await chromium.launch();
let total = 0, compared = 0;
for (const [name, steps] of Object.entries(STATES)) {
  const bctx = await browser.newContext({ viewport: { width: 1800, height: 1100 } });
  const b = await bctx.newPage(); await b.goto(BOARD); await b.evaluate(() => localStorage.clear()); await b.reload();
  await b.click('[data-app="sv"]'); await b.click('[data-v="E"]'); await b.waitForTimeout(300);
  const actx = await browser.newContext({ viewport: { width: 1707, height: 956 } });
  const a = await actx.newPage(); await quiet(actx); await a.route('**/api/**', guardRoute); await a.goto(APP_URL + '?simple=sample'); await signInIfAsked(a).catch(() => {});
  await a.evaluate(() => { localStorage.removeItem('solvarium.simple.sample.v1'); }); await a.reload();
  await a.waitForSelector('.sme .frame .stop'); await a.waitForTimeout(400);
  for (const s of steps) { await act(b, '.frame', s); await act(a, '.sme .frame', s); }
  const B = await snap(b, ''), A = await snap(a, '.sme');
  const diffs = [];
  let structural = 0;
  for (const k of Object.keys(B)) { if (!A[k]) continue; if (A[k][6] !== B[k][6]) { structural++; continue; } compared++; const x = B[k], y = A[k]; for (let i = 0; i < 6; i++) if (x[i] !== y[i]) { diffs.push(`${k} (${x[6]}) [${i}] board ${x[i]} | app ${y[i]}`); break; } }
  total += diffs.length;
  console.log(`${diffs.length ? 'FAIL' : 'PASS'}  ${name}: ${Object.keys(B).length} board elements, ${diffs.length} differ` + (structural ? ` (${structural} paths hold a different element: app text boxes)` : ''));
  for (const d of diffs.slice(0, 6)) console.log('   ' + d);
  await bctx.close(); await actx.close();
}
await browser.close();
console.log(`\n${compared} element-states compared, ${total} differ`);
process.exit(total ? 1 : 0);
