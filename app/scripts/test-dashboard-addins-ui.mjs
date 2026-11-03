// DSH step 7 in the real UI on the Riverside demo (canvas D12): a template-only add-in and a code-tile add-in install through the Store's
// installer (extInstall.installPackage on the app's shared registry); the add-in template shows in Browse with its By Community badge; a code
// tile is placed from + Widget and draws in its sandboxed frame (schedule:read only: its reports call is refused); Share shows the consent
// and the preview; uninstall leaves the placeholder naming the add-in; the organisation switching it off stops the tile with the reason.
// Usage: node scripts/test-dashboard-addins-ui.mjs   (dev server first; UI_URL=http://localhost:33094; SHOT_DIR=<dir> keeps screenshots)
import { chromium } from 'playwright';
import { join } from 'node:path';
import { openTab } from './nav-lib.mjs';
import { TEMPLATES, saveAsTemplate, exportTemplateFile } from '../src/dashboard/templates.js';

const BASE = process.env.UI_URL || 'http://localhost:33033', SHOT = process.env.SHOT_DIR;
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const tpl = (id, name, from) => ({ ...JSON.parse(exportTemplateFile(saveAsTemplate({ widgets: from.widgets }, { name }))), id });
const PACK = { manifest: { key: 'community.weekly-pack', name: 'Weekly report pack', version: '1.0.0', apps: ['solvarium'], author: { name: 'Community author' }, assets: { dashboards: ['d/weekly.json'] } },
  files: { 'd/weekly.json': JSON.stringify([tpl('weekly', 'Weekly report pack: site week', TEMPLATES[6]), tpl('exec', 'Weekly report pack: executive', TEMPLATES[0])]) } };
const TILE_HTML = '<style>body{margin:0;font:11px system-ui,sans-serif;color:#262626}p{margin:4px 8px;color:#737373}</style><div id="o">…</div><script>(async function(){var o=document.getElementById("o"),esc=function(s){return String(s).replace(/[<&]/g,"")};'
  + 'try{var acts=(await sol.activities.list({})).filter(function(a){return a.dur>0}).slice(0,5),c=await sol.cpm.current(),by={};c.activities.forEach(function(r){by[r.id]=r});'
  + 'var max=Math.max.apply(null,acts.map(function(a){return by[a.id].ef}))||1,s="<svg width=\\"100%\\" height=\\""+(acts.length*20+6)+"\\">";'
  + 'acts.forEach(function(a,i){var r=by[a.id];s+="<text x=\\"8\\" y=\\""+(i*20+16)+"\\" font-size=\\"11\\">"+esc(a.name).slice(0,22)+"</text><rect x=\\""+(150+r.es/max*300)+"\\" y=\\""+(i*20+6)+"\\" width=\\""+Math.max(4,(r.ef-r.es)/max*300)+"\\" height=\\"12\\" rx=\\"2\\" fill=\\"#D97706\\"/>"});'
  + 'o.innerHTML=s+"</svg>";try{await sol.reports.list();o.insertAdjacentHTML("beforeend","<p id=r>reports: read</p>")}catch(e){o.insertAdjacentHTML("beforeend","<p id=r>reports: "+esc(e.code||e.message)+"</p>")}'
  + '}catch(e){o.textContent="error "+(e.code||"")+" "+e.message}})();</script>';
const TILE = { manifest: { key: 'community.cranelift', name: 'Crane lift chart', version: '0.3.0', apps: ['solvarium'], author: { name: 'Community author' }, scopes: ['schedule:read'],
  windows: [{ id: 'lifts', name: 'Crane lift chart', entry: 'tile.html', placements: [{ at: 'dashboard.tile' }] }] }, files: { 'tile.html': TILE_HTML } };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
const shot = async (name) => { if (SHOT) await pg.screenshot({ path: join(SHOT, name + '.png') }); };
const GATE = '[data-testid="login-scrim"] button:has-text("Sign in")';
const signIn = async () => { await pg.waitForSelector(GATE, { timeout: 2000 }).catch(() => {}); if (await pg.locator(GATE).count()) { await pg.locator(GATE).last().click(); await pg.waitForTimeout(400); } };
// the Store's installer on the app's own registry (the one plugins/extBoot.js boots), so the app reacts as after a Store install
const store = (op, arg) => pg.evaluate(async ([op, arg]) => {
  const [x, b, a] = await Promise.all([import('/src/workspace/logic/extInstall.js'), import('/src/plugins/extBoot.js'), import('/src/workspace/api.js')]);
  const c = x.appCtx(a.makeApi(window.__wsApp), b.sharedRegistry()), enc = (s) => new TextEncoder().encode(s);
  if (op === 'install') { const r = await x.installPackage(c, { manifest: arg.manifest, files: Object.fromEntries(Object.entries(arg.files).map(([k, v]) => [k, enc(v)])) }); return r.ok ? 'ok' : r.errors.join('; '); }
  if (op === 'policy') { (await import('/src/plugins/orgStore.js')).setDevicePolicy(arg); return 'ok'; }
  const r = await x.uninstallPackage(c, arg); return r.ok ? 'ok' : (r.errors || []).join('; ');
}, [op, arg]);

try {
  await pg.goto(BASE + '#tab=projects');
  await pg.waitForSelector('.gtop');
  await openTab(pg, 'Projects');
  await pg.click('[data-testid="catalog-card-DEMO-RIV"]');
  await pg.click('button:text-is("Just open")');
  await pg.waitForSelector('[data-testid="version-picker"]');
  await openTab(pg, 'Dashboard'); await signIn();
  await pg.waitForSelector('[data-testid="dash-compose-bar"]');
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp._xRefused, null, { timeout: 15000 }); // the add-ins started (plugins/boot.js)
  await store('policy', {});

  console.log('DSH-040 a template-only add-in');
  ok(await store('install', PACK) === 'ok', 'the template pack installs');
  ok(await store('install', TILE) === 'ok', 'the code-tile add-in installs');
  await pg.click('[data-testid="dash-add-page"]');
  await pg.waitForSelector('[data-testid="dash-page-empty"]');
  await pg.click('button:has-text("Browse all templates")');
  const card = '[data-testid="dash-tpl-x:community.weekly-pack:exec"]';
  await pg.waitForSelector(card);
  ok(/By Community/.test(await pg.textContent(card)), 'the add-in template is in Browse with the By Community badge');
  await pg.locator(card).scrollIntoViewIfNeeded(); await shot('d12-gallery');

  console.log('DSH-041 a code tile');
  await pg.click('[data-testid="dash-tpl-use-x:community.weekly-pack:exec"]');
  await pg.waitForSelector('[data-testid="dash-grid"] section.dshb-tile');
  await pg.selectOption('[data-testid="dash-add-element"]', 'x:community.cranelift:lifts');
  await pg.waitForSelector('[data-testid="dash-x-frame-x-lifts"]', { timeout: 10000 });
  let txt = '';
  for (let i = 0; i < 40 && !/reports:/.test(txt); i++) { await pg.waitForTimeout(250); txt = (await Promise.all(pg.frames().map(f => f.evaluate(() => document.body ? document.body.innerText : '').catch(() => '')))).join(' '); }
  ok(/reports: SCOPE_DENIED/.test(txt), 'the tile draws in its frame and its undeclared reports call is refused (' + (txt.match(/reports: \S+/) || ['none'])[0] + ')');
  ok(/sandboxed · schedule:read/.test(await pg.textContent('[data-testid="dash-el-x-lifts"]')), 'the tile header names its scopes');
  await pg.locator('[data-testid="dash-el-x-lifts"]').scrollIntoViewIfNeeded(); await shot('d12-tile');

  console.log('DSH-042 share');
  await pg.click('[data-testid="dash-share-btn"]');
  ok(await pg.isDisabled('[data-testid="dash-share-publish"]'), 'Publish waits for the tick and the preview');
  await pg.check('[data-testid="dash-share-ok"]'); await pg.click('[data-testid="dash-share-preview-btn"]');
  ok(await pg.locator('[data-testid="dash-share-preview"]').count() === 1 && !(await pg.isDisabled('[data-testid="dash-share-publish"]')), 'the preview shows and Publish is on');
  await pg.locator('[data-testid="dash-share"]').scrollIntoViewIfNeeded(); await shot('d12-share');
  await pg.click('[data-testid="dash-share"] button[aria-label="Close"]');

  console.log('uninstall -> placeholder, policy -> stopped');
  ok(await store('uninstall', 'community.cranelift') === 'ok', 'uninstall');
  await pg.waitForSelector('[data-testid="dash-x-missing-x-lifts"]', { timeout: 10000 });
  ok(/community\.cranelift/.test(await pg.textContent('[data-testid="dash-x-missing-x-lifts"]')), 'the placeholder names the missing add-in');
  await pg.locator('[data-testid="dash-el-x-lifts"]').scrollIntoViewIfNeeded(); await shot('d12-gone');
  ok(await store('install', TILE) === 'ok', 'reinstall');
  await pg.waitForSelector('[data-testid="dash-x-frame-x-lifts"]', { timeout: 10000 });
  await store('policy', { disabled: ['community.cranelift'] });
  await pg.waitForSelector('[data-testid="dash-x-stopped-x-lifts"]', { timeout: 10000 });
  ok(/switched off by your administrator/.test(await pg.textContent('[data-testid="dash-x-stopped-x-lifts"]')), 'switched off: the tile stops and says why');
  await pg.locator('[data-testid="dash-el-x-lifts"]').scrollIntoViewIfNeeded(); await shot('d12-stopped');
  await pg.click('[data-testid="dash-x-remove-x-lifts"]');
  ok(await pg.locator('[data-testid="dash-el-x-lifts"]').count() === 0, 'Remove tile takes it off the page');

  await store('policy', {}); await store('uninstall', 'community.cranelift'); await store('uninstall', 'community.weekly-pack');
  ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
} catch (e) { ok(false, 'threw: ' + e.message); await shot('d12-fail'); }
await browser.close();
console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
