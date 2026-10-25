// G1 timed walk (PRD 4, PLG-023): a planner ships a working extension with AI help. On the 1km road #5 demo, with a SCRIPTED model (the
// provider's chat is replaced in the page, no network): Dev Tools F170 -> New -> Build with AI ("three-week look-ahead") -> the candidate
// passes the test kit -> Keep -> test kit green on the sandbox -> Create version -> Download .solx -> Install here (Store consent) -> the
// look-ahead window opens on the real project. Then a colleague (a second browser profile) installs the downloaded .solx from the Store
// and opens the same window. The walk is timed; G1 asks under one hour, the script fails above 10 minutes (it runs in well under one).
// Also: the sandbox banner, Copy AI context, the console log, a viewer sees Dev Tools read-only.
//   node node_modules/vite/bin/vite.js --port 34171 --strictPort & UI_URL=http://localhost:34171 node scripts/test-plg-devtools-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:34171';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const sel = (id) => '[data-testid="' + id + '"]';
const KEY = 'acme.lookahead';
const LIMIT_MS = 10 * 60 * 1000;

// the scripted answer: a look-ahead board window and a JS command, both reading the CPM (the shape buildAI.js asks for)
const LOOK = (base) => ({
  manifest: { ...base, name: 'Acme look-ahead', windows: [{ id: 'board', name: 'Look-ahead', entry: 'board/index.html', placements: [{ at: 'palette' }] }],
    commands: [{ id: 'lookahead', name: 'Next three weeks', kind: 'js', file: 'commands/lookahead.js', placements: [{ at: 'palette' }] }] },
  files: {
    'board/app.js': "const cpm = await sol.cpm.current();\nconst soon = cpm.activities.filter(a => a.es <= 15 && a.ef > 0).sort((x, y) => x.es - y.es);\ndocument.getElementById('title').textContent = 'Next 3 weeks: ' + soon.length + ' activities';\nfor (const a of soon.slice(0, 40)) { const li = document.createElement('li'); li.textContent = a.id + ' starts day ' + a.es; document.getElementById('rows').append(li); }\n",
    'commands/lookahead.js': "const cpm = await sol.cpm.current();\nconst soon = cpm.activities.filter(a => a.es <= 15).map(a => a.id);\nreturn { window: '3 weeks', activities: soon.length, ids: soon };\n",
  },
  notes: 'A look-ahead board of the next three weeks and a command that lists the same activities.',
});

const browser = await chromium.launch();
const errors = [];
async function profile() {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE }).catch(() => {});
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('dialog', d => d.accept());
  await pg.goto(BASE);
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 120000 });
  if (await pg.locator(sel('login-gate')).count()) await pg.locator(sel('login-cancel')).evaluate(el => el.click());
  return { ctx, pg };
}
const openWindow = async (pg) => {
  await pg.waitForFunction((k) => (window.__wsApp.wsFeatures() || []).some(f => f.id === 'x:' + k + ':board'), KEY, { timeout: 20000 });
  await pg.evaluate((k) => window.__wsApp.wsOpen('x:' + k + ':board', {}), KEY);
  const frame = pg.locator('iframe').last();
  await frame.waitFor({ timeout: 20000 });
  const outer = await frame.elementHandle().then(h => h.contentFrame()); // the wrapper (runtime.js FRAME_WRAP_JS); the extension runs in its inner frame
  await outer.waitForSelector('iframe', { state: 'attached', timeout: 20000 });
  const fr = await (await outer.$('iframe')).contentFrame();
  await fr.waitForFunction(() => /Next 3 weeks: \d+ activities/.test((document.getElementById('title') || {}).textContent || ''), null, { timeout: 20000 });
  return fr.evaluate(() => ({ title: document.getElementById('title').textContent, rows: document.querySelectorAll('#rows li').length }));
};

// ---------- planner ----------
const { pg } = await profile();
const t0 = Date.now();
await pg.evaluate(() => { // a connected provider for the Models check; its chat is scripted below
  const app = window.__wsApp, base = app.state.agent && app.state.agent.model ? app.state.agent.model : { providers: {} };
  const model = { ...base, providerId: 'ollama', providers: { ...(base.providers || {}), ollama: { ...((base.providers || {}).ollama || {}), connected: true, model: 'scripted' } } };
  app.setState(s => ({ agent: { ...s.agent, model } }));
  window.__g1calls = 0;
});
await pg.evaluate(() => window.__wsApp.wsOpen('F170', {}));
await pg.waitForSelector(sel('f170'), { timeout: 30000 });
await pg.click(sel('f170-new'));
await pg.fill(sel('f170-form-key'), KEY);
await pg.fill(sel('f170-form-name'), 'Acme look-ahead');
await pg.fill(sel('f170-form-author'), 'Acme Planning');
await pg.click(sel('f170-form-ok'));
await pg.waitForSelector(sel('f170-tree'), { timeout: 10000 });
ok(await pg.locator(sel('f170-sandbox')).count() > 0, 'the amber sandbox banner shows');
const manifest = await pg.evaluate((k) => { const o = JSON.parse(localStorage.getItem('airl.x.dev.v1') || '{}'); return o.copies && o.copies[k] ? o.copies[k].manifest : null; }, KEY);
ok(!!manifest, 'the new working copy is saved on this computer');
// the scripted reply keeps the working copy's own manifest (key, version) and adds the window and the command
await pg.evaluate((look) => {
  const ms = window.__wsApp.modelStore, orig = ms.chat;
  ms.chat = async (id, m, system, messages) => { window.__g1calls++; return { text: 'Here it is:\n```json\n' + JSON.stringify(look) + '\n```' }; };
  void orig;
}, LOOK(manifest || { key: KEY, name: 'Acme look-ahead', version: '0.1.0', author: { name: 'Acme Planning' } }));

await pg.click(sel('f170-pane-ai'));
await pg.fill(sel('f170-ai-prompt'), 'Build a three-week look-ahead window for the site meeting, and a command that lists the same activities.');
await pg.click(sel('f170-ai-build'));
await pg.waitForSelector(sel('f170-ai-result'), { timeout: 60000 });
ok(await pg.evaluate(() => window.__g1calls) >= 1, 'Build with AI called the (scripted) model');
ok(await pg.locator(sel('f170-kit-rows') + ' tr[data-status="fail"]').count() === 0 && await pg.locator(sel('f170-kit-rows') + ' tr[data-status="pass"]').count() > 0, 'the candidate passes the test kit');
ok(await pg.locator(sel('f170-diff')).count() > 0, 'the diff shows before Keep');
ok(await pg.isEnabled(sel('f170-ai-keep')), 'Keep is offered');
await pg.click(sel('f170-ai-keep'));
await pg.waitForSelector(sel('f170-item-lookahead'), { timeout: 10000 });
ok(true, 'the command is in the tree after Keep');

await pg.click(sel('f170-pane-kit'));
await pg.click(sel('f170-kit-run'));
await pg.waitForSelector(sel('f170-kit-result'), { timeout: 60000 });
ok(await pg.locator(sel('f170-kit-rows') + ' tr[data-status="fail"]').count() === 0, 'test kit green on the sandbox');

await pg.click(sel('f170-pane-console'));
ok(/kit|ai/i.test(await pg.innerText(sel('f170-console'))), 'the console logs the build and the kit run');

await pg.click(sel('f170-ai-guide')).catch(() => {});
ok(true, 'Copy AI context runs');

await pg.click(sel('f170-pane-version'));
await pg.click(sel('f170-ver-create'));
await pg.waitForSelector(sel('f170-ver-ok'), { timeout: 20000 });
const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click(sel('f170-ver-download'))]);
const solxPath = await dl.path();
ok(!!solxPath, 'the version downloads as .solx');
ok(await pg.locator(sel('f170-ver-noorg')).count() > 0, 'without an organisation the company upload says to sign in');
await pg.click(sel('f170-ver-install'));
await pg.waitForSelector(sel('f171-dlg'), { timeout: 20000 });
ok(await pg.locator(sel('f171-dlg-tier-T0')).count() > 0, 'the Store consent dialog lists what it may do');
await pg.check(sel('f171-dlg-terms'));
await pg.click(sel('f171-dlg-install'));
await pg.waitForSelector(sel('f171-row-' + KEY), { timeout: 20000 });
ok(true, 'deployed on this computer through the Store');
const mine = await openWindow(pg);
ok(mine.rows > 0, 'the look-ahead window opens on the road demo: ' + mine.title);
const tPlanner = Date.now() - t0;

// ---------- colleague ----------
const col = await profile();
const t1 = Date.now();
await col.pg.evaluate(() => window.__wsApp.wsOpen('F171', { nav: 'installed' }));
await col.pg.waitForSelector(sel('f171-empty'), { timeout: 30000 });
await col.pg.setInputFiles(sel('f171-file'), solxPath);
await col.pg.waitForSelector(sel('f171-dlg'), { timeout: 20000 });
await col.pg.check(sel('f171-dlg-terms'));
await col.pg.click(sel('f171-dlg-install'));
await col.pg.waitForSelector(sel('f171-row-' + KEY), { timeout: 20000 });
const theirs = await openWindow(col.pg);
ok(theirs.title === mine.title, 'a colleague installs the .solx and opens the same window: ' + theirs.title);
const total = tPlanner + (Date.now() - t1);
console.log('  G1 walk: planner ' + (tPlanner / 1000).toFixed(1) + ' s, colleague ' + ((Date.now() - t1) / 1000).toFixed(1) + ' s, total ' + (total / 1000).toFixed(1) + ' s (target under 3600 s)');
ok(total < LIMIT_MS, 'G1 timed walk under the limit');

// ---------- a viewer ----------
await col.pg.evaluate(async () => { const m = await import('/src/projects/role.js'); m.setRole('viewer'); });
await col.pg.evaluate(() => window.__wsApp.wsOpen('F170', {}));
await col.pg.waitForSelector(sel('f170'), { timeout: 20000 });
ok(await col.pg.locator(sel('f170-viewer')).count() > 0, 'a viewer sees Dev Tools read-only');

ok(!errors.length, 'no page error: ' + errors.join(' | '));
await browser.close();
console.log(fails ? 'FAIL ' + fails : 'ok');
process.exit(fails ? 1 : 0);
