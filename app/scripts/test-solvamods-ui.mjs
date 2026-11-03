// SolvaMods in the browser (docs/requirements/home-hub.prd.md MOD-001 to MOD-008; canvas board HM18): with no mod nothing of the mod host loads;
// a mod installed from a .solx file through the Mods screen and the Store consent (points and tier shown) puts a band on Home, an item in the
// status bar, a From mods item in the Skedy menu tab, a panel in the work pane and a /command in the composer; a mod button only proposes;
// a crashing mod shows its error with Disable mod while Home keeps working; Safe mode hides every point and brings them back; offline the
// installed mod still runs. MOD-010: the example mod Critical path watcher from the Store says what changed after a recalculation; MOD-009:
// "make a mod: ..." in the composer drafts a mod in Mods (flow, permissions, preview), nothing runs until Install for me and the consent.
// Screenshots go to SHOTS (default /tmp/claude-0): mods-band-panel-status.png, mods-slash.png, mods-screen-safe.png, p4-mods-watcher.png, p4-mods-draft.png.
// Needs a dev server on UI_URL (default http://127.0.0.1:33033). Run from app/: node scripts/test-solvamods-ui.mjs
import { chromium } from 'playwright';
import { writeSolx } from '../src/plugins/solx.js';
const BASE = process.env.UI_URL || 'http://127.0.0.1:33033', SHOTS = process.env.SHOTS || '/tmp/claude-0';
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) bad++; console.log((c ? '  ok  ' : '  FAIL ') + m); };
const enc = (s) => new TextEncoder().encode(s);
const LOOK = `const crit = new Set(await sol.cpm.critical());
const acts = (await sol.activities.list()).slice(0, 6);
const ctx = await sol.context();
if (ctx.args && ctx.args.point === 'statusItem') return { text: 'Look-ahead: ' + acts.length + ' start this week' };
return { view: [
  { type: 'text', text: 'Activities that start in the next 3 weeks, critical first. <script>alert(1)</script>' },
  { type: 'table', columns: ['ID', 'Activity', 'Dur', ''], rows: acts.map(a => [a.id, a.name, a.dur + ' wd', crit.has(a.id) ? { type: 'badge', text: 'Critical', tone: 'bad' } : '']) },
  { type: 'button', label: 'Propose: add 2 days to ' + acts[0].id, propose: { label: 'Longer ' + acts[0].id, edits: [{ activityId: acts[0].id, field: 'duration', after: acts[0].dur + 2 }] } },
] };`;
const BAND = `const c = await sol.cpm.critical(); return { text: c.length + ' activities on the critical path after the last calculation.' };`;
const MANIFEST = {
  key: 'acme.lookahead', name: 'Weekly look-ahead', version: '1.2.0', apps: ['solvarium'], author: { name: 'Your company' }, description: 'the next 3 weeks, critical first',
  scopes: ['schedule:read', 'schedule:propose'],
  commands: [{ id: 'look', kind: 'js', file: 'look.js' }, { id: 'band', kind: 'js', file: 'band.js' }],
  contributes: {
    homePanel: [{ id: 'lookahead', title: 'Weekly look-ahead', command: 'look' }],
    band: [{ id: 'watch', command: 'band', on: ['cpm.solved'] }],
    statusItem: [{ id: 'starts', command: 'look', opens: 'homePanel:lookahead' }],
    slashCommand: [{ name: 'weekly-lookahead', description: 'Next 3 weeks, critical first', command: 'look' }],
    homeMenuItem: [{ tab: 'skedy', label: 'Weekly look-ahead', opens: 'homePanel:lookahead' }],
  },
};
const SOLX = Buffer.from(writeSolx(MANIFEST, { 'look.js': enc(LOOK), 'band.js': enc(BAND) }));

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage(), errs = [], reqs = [];
pg.on('pageerror', e => errs.push(e.message));
pg.on('request', r => reqs.push(r.url()));
await pg.route('**/api/auth/me', r => r.fulfill({ status: 404, body: '' }));
await pg.goto(BASE + '/'); await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 60000 }).catch(() => {});
await pg.waitForSelector('[data-testid=home-demo-demo-riv]', { timeout: 30000 }).catch(() => {});
await pg.locator('[data-testid=home-demo-demo-riv]').click();
await pg.waitForFunction(() => window.__wsApp.projActive(), null, { timeout: 30000 }).catch(() => {});
await pg.evaluate(() => window.__wsApp.setState({ tab: 'home' })); await pg.waitForTimeout(1500);
const count = (sel) => pg.locator(sel).count();
const wait = (sel, timeout = 15000) => pg.waitForSelector(sel, { timeout }).catch(() => null);

// ---- no mod: nothing of the mod host
const early = reqs.filter(u => /ModSlots|modHost|viewTree|ModView|F184Window|makeMod|ModDraft/.test(u));
ok(!early.length, 'X-003: with no mod installed the mod host never loads | ' + early.join());
ok(await count('[data-testid=smod-bands]') === 0 && await count('[data-testid^=home-grp-mods]') === 0, 'no band, no From mods group');

// ---- MOD-005 / MOD-004 / MOD-008: install from a .solx file on the Mods screen (offline), consent shows points and tier
await pg.evaluate(() => window.__wsApp.wsOpen('F184')); await wait('[data-testid=f184]');
ok(await count('[data-testid=ws-dock-home] [data-testid=f184]') === 1, 'the Mods screen opens in the work pane');
ok(await count('[data-testid=f184-none]') === 1, 'no mods yet');
const cut = [], offline = (r) => { const u = r.request().url(); if (u.startsWith(BASE) && !u.includes('/api/')) return r.continue(); cut.push(u); return r.abort(); };
await pg.route('**/*', offline); // offline: no server API, no other host (the dev server stands for the built app's cached files)
await pg.locator('[data-testid=f184-file]').setInputFiles({ name: 'lookahead.solx', mimeType: 'application/zip', buffer: SOLX });
await wait('[data-testid=f171-dlg-mod]');
const consent = await pg.locator('[data-testid=f171-dlg-mod]').innerText().catch(() => '');
ok(/T1 Propose/.test(consent) && /homePanel/.test(consent) && /slashCommand/.test(consent), 'MOD-004: consent shows the tier and the contribution points | ' + consent.replace(/\n/g, ' ').slice(0, 160));
ok(await count('[data-testid=f171-dlg-tier-T1]') === 1, 'the T1 scope row');
await pg.locator('[data-testid=f171-dlg-terms]').check(); await pg.locator('[data-testid=f171-dlg-install]').click();
await wait('[data-testid="smod-band-acme.lookahead-watch"]', 20000);
await pg.unroute('**/*', offline);
ok(await count('[data-testid="smod-band-acme.lookahead-watch"]') === 1, 'MOD-008: installed offline from a file; the band shows at the top of Home');
ok(/critical path/.test(await pg.locator('[data-testid="smod-band-acme.lookahead-watch"]').innerText().catch(() => '')), 'the band shows the mod text');
await wait('[data-testid="smod-status-acme.lookahead-starts"]');
ok(/Look-ahead: 6 start this week/.test(await pg.locator('[data-testid="smod-status-acme.lookahead-starts"]').innerText().catch(() => '')), 'statusItem: an item in the status bar');
await pg.locator('[data-testid=home-mt-skedy]').click(); await pg.waitForTimeout(400);
ok(await count('[data-testid=home-grp-mods-skedy]') === 1 && await count('[data-testid="home-mi-mod-acme.lookahead-homePanel-lookahead"]') === 1, 'homeMenuItem: Skedy › From mods › Weekly look-ahead');
await pg.locator('[data-testid="home-mi-mod-acme.lookahead-homePanel-lookahead"]').click();
await wait('[data-testid="smod-panel-acme.lookahead-lookahead"] table');
ok(await count('[data-testid=ws-dock-home] [data-testid="smod-panel-acme.lookahead-lookahead"]') === 1, 'homePanel: the mod panel opens in the work pane');
const ptxt = await pg.locator('[data-testid="smod-panel-acme.lookahead-lookahead"]').innerText().catch(() => '');
ok(ptxt.includes('<script>alert(1)</script>') && await pg.locator('[data-testid="smod-panel-acme.lookahead-lookahead"] script').count() === 0, 'MOD-002: <script> in a view shows as text');
ok(await count('[data-testid="smod-panel-acme.lookahead-lookahead"] tbody tr') === 6, 'the table of the view is rendered by Solvarium');
await pg.screenshot({ path: SHOTS + '/mods-band-panel-status.png' });
// MOD-003: the button only proposes
const before = await pg.evaluate(() => JSON.stringify(window.__wsApp.project.activities));
await pg.locator('[data-testid=smod-propose]').click(); await wait('[data-testid=smod-panel-note]');
ok(/Proposal sent/.test(await pg.locator('[data-testid=smod-panel-note]').innerText().catch(() => '')), 'MOD-003: a mod button sends a proposal');
await pg.waitForTimeout(500);
ok(await pg.evaluate(() => JSON.stringify(window.__wsApp.project.activities)) === before, 'the schedule is unchanged until Accept');
ok(await pg.evaluate(() => window.__wsApp.state.agent.msgs.some(m => m.proposal && m.mode === 'extension:acme.lookahead')), 'the proposal card waits in the Assist thread');

// ---- MOD-007: slash commands
await pg.locator('[data-testid=home-cmp-text]').click(); await pg.keyboard.type('/');
await wait('[data-testid=smod-slash]');
const names = await pg.locator('[data-testid=smod-slash] [role=option] code').allInnerTexts();
ok(names.join() === '/health,/critical,/summary,/weekly-lookahead', 'typing / lists the built-ins and the mod command | ' + names.join());
await pg.screenshot({ path: SHOTS + '/mods-slash.png' });
await pg.keyboard.type('we'); await pg.waitForTimeout(200);
ok((await pg.locator('[data-testid=smod-slash] [role=option]').count()) === 1, '/we filters to the mod command');
await pg.keyboard.press('Enter');
await pg.waitForFunction(() => window.__wsApp.state.agent.msgs.some(m => m.role === 'agent' && /ID \| Activity/.test(m.text || '')), null, { timeout: 15000 }).catch(() => {});
ok(await pg.evaluate(() => window.__wsApp.state.agent.msgs.some(m => m.role === 'user' && m.text === '/weekly-lookahead') && window.__wsApp.state.agent.msgs.some(m => m.role === 'agent' && /ID \| Activity/.test(m.text || ''))), '/weekly-lookahead runs in its worker and posts its result in the thread | ' + JSON.stringify(await pg.evaluate(() => window.__wsApp.state.agent.msgs.slice(-3).map(m => [m.role, (m.text || '').slice(0, 90)]))));
ok(await pg.locator('[data-testid=home-cmp-text]').inputValue() === '', 'the composer is cleared');
await pg.locator('[data-testid=home-cmp-text]').fill('/hea'); await wait('[data-testid=smod-slash-health]');
const nMsgs = await pg.evaluate(() => window.__wsApp.state.agent.msgs.length);
await pg.keyboard.press('Enter');
await pg.waitForFunction((k) => window.__wsApp.state.agent.msgs.length > k, nMsgs, { timeout: 15000 }).catch(() => {});
ok(await pg.evaluate(() => window.__wsApp.state.agent.msgs.some(m => m.role === 'user' && /DCMA/.test(m.text || ''))), 'Q4: /health sends the DCMA preset through the agent path');
await pg.waitForFunction(() => !window.__wsApp.state.agent.busy, null, { timeout: 30000 }).catch(() => {});

// ---- MOD-006: a crashing mod stays in its band
await pg.evaluate(async () => {
  const [{ sharedRegistry }] = await Promise.all([import('/src/plugins/extBoot.js')]);
  const e = (s) => new TextEncoder().encode(s);
  await sharedRegistry().install({ manifest: { key: 'acme.crash', name: 'Crasher', version: '1.0.0', apps: ['solvarium'], scopes: ['schedule:read'], commands: [{ id: 'b', kind: 'js', file: 'b.js' }], contributes: { band: [{ id: 'boom', command: 'b' }] } }, files: { 'b.js': e("throw new Error('render failed');") } });
  if (window.__wsApp._xResync) await window.__wsApp._xResync(); // a module re-served by Vite after an edit is another registry object; the boot re-reads the store
});
await wait('[data-testid="smod-band-err-acme.crash"]');
ok(/render failed/.test(await pg.locator('[data-testid="smod-band-err-acme.crash"]').innerText().catch(() => '')), 'MOD-006: a throwing mod shows its error in its band only | ' + JSON.stringify(await pg.evaluate(() => [window.__wsApp.state.tab, [...(window.__wsApp._xMods || new Map()).keys()], (document.querySelector('[data-testid=smod-bands]') || {}).innerText])));
ok(await count('[data-testid="smod-band-acme.lookahead-watch"]') === 1 && await count('[data-testid=home-composer]') === 1, 'Home and the other mod keep working');
await pg.locator('[data-testid="smod-disable-acme.crash"]').click(); await pg.waitForTimeout(800);
ok(await count('[data-testid="smod-band-err-acme.crash"]') === 0, 'Disable mod turns it off');

// ---- MOD-008: offline, the installed band updates after a recalculation
await pg.route('**/*', offline);
const runs0 = cut.length;
await pg.evaluate(() => window.__wsApp.wsHook('cpm.solved')); await pg.waitForTimeout(1500);
ok(await count('[data-testid="smod-band-acme.lookahead-watch"]') === 1 && cut.length === runs0, 'offline: the band runs again after a recalculation, no request leaves');
await pg.unroute('**/*', offline);

// ---- MOD-005: Safe mode
await pg.evaluate(() => window.__wsApp.wsOpen('F184')); await wait('[data-testid=f184-safe-switch]');
await pg.locator('[data-testid=f184-safe-switch]').click(); await pg.waitForTimeout(800);
ok(await count('[data-testid=smod-bands]') === 0 && await count('[data-testid^="smod-status-"]') === 0, 'Safe mode on: no band, no status item');
ok(await pg.evaluate(() => !window.__wsApp.wsFeatures().some(f => f.id === 'x:acme.lookahead:panel-lookahead')), 'Safe mode on: no mod panel');
await pg.locator('[data-testid=home-cmp-text]').fill('/'); await wait('[data-testid=smod-slash]');
ok((await pg.locator('[data-testid=smod-slash] [role=option] code').allInnerTexts()).join() === '/health,/critical,/summary', 'Safe mode on: only the built-in commands');
await pg.locator('[data-testid=home-cmp-text]').fill('');
await pg.screenshot({ path: SHOTS + '/mods-screen-safe.png' });
ok(await pg.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('solvarium.mods.safe.v1:') && localStorage.getItem(k) === '1')), 'Safe mode is remembered per user');
await pg.locator('[data-testid=f184-safe-switch]').click(); await wait('[data-testid="smod-band-acme.lookahead-watch"]');
ok(await count('[data-testid="smod-band-acme.lookahead-watch"]') === 1, 'Safe mode off: the band comes back');
// ---- MOD-010: the example mod Critical path watcher, from the Store like the other first-party packs
await pg.evaluate(() => window.__wsApp.wsOpen('F171')); await wait('[data-testid=f171]');
await pg.locator('[data-testid=f171-nav-all]').click(); await wait('[data-testid="f171-get-solvarium.cp-watcher"]', 20000);
ok(await count('[data-testid="smod-band-solvarium.cp-watcher-watch"]') === 0, 'MOD-010: off by default (in the Store, not installed): no watcher band');
await pg.locator('[data-testid="f171-get-solvarium.cp-watcher"]').click(); await wait('[data-testid=f171-dlg-mod]');
ok(/T0 Read/.test(await pg.locator('[data-testid=f171-dlg-mod]').innerText().catch(() => '')) && /band/.test(await pg.locator('[data-testid=f171-dlg-mod]').innerText().catch(() => '')), 'the consent shows a T0 band');
await pg.locator('[data-testid=f171-dlg-terms]').check(); await pg.locator('[data-testid=f171-dlg-install]').click();
await wait('[data-testid="smod-band-solvarium.cp-watcher-watch"]', 20000);
ok(/Watching the critical path: \d+ critical activities/.test(await pg.locator('[data-testid="smod-band-solvarium.cp-watcher-watch"]').innerText().catch(() => '')), 'installed: the band starts watching');
const orig = await pg.evaluate(() => JSON.stringify(window.__wsApp.project));
const grown = await pg.evaluate(() => { // a non-critical activity made 30 days longer than its float, then the recalculation hook
  const app = window.__wsApp, b = app.baseline, a = app.project.activities.find(x => x.dur > 0 && b.TF[x.id] > 0);
  app.wsCommit({ ...app.project, activities: app.project.activities.map(x => (x.id === a.id ? { ...x, dur: x.dur + b.TF[x.id] + 30 } : x)) }, 'test: longer ' + a.id);
  return a.id;
});
await pg.waitForTimeout(600); await pg.evaluate(() => window.__wsApp.wsHook('cpm.solved'));
await pg.waitForFunction((id) => (document.querySelector('[data-testid="smod-band-solvarium.cp-watcher-watch"]') || {}).innerText?.includes('+ ' + id), grown, { timeout: 15000 }).catch(() => {});
const wtxt = await pg.locator('[data-testid="smod-band-solvarium.cp-watcher-watch"]').innerText().catch(() => '');
ok(wtxt.includes('+ ' + grown) && /joined/.test(wtxt) && /finish moved from/.test(wtxt), 'after the recalculation the band says what joined the critical path and where the finish moved | ' + wtxt.replace(/\n/g, ' ').slice(0, 200));
await pg.evaluate(() => window.__wsApp.setState({ tab: 'home' })); await pg.waitForTimeout(300);
await pg.screenshot({ path: SHOTS + '/p4-mods-watcher.png' });
await pg.evaluate(() => window.__wsApp.wsOpen('F184')); await wait('[data-testid="f184-switch-solvarium.cp-watcher"]');
await pg.locator('[data-testid="f184-switch-solvarium.cp-watcher"]').click(); await pg.waitForTimeout(800);
ok(await count('[data-testid="smod-band-solvarium.cp-watcher-watch"]') === 0, 'disabled: the watcher band is gone');
await pg.evaluate((p) => window.__wsApp.wsCommit(JSON.parse(p), 'test: back'), orig);

// ---- MOD-009: Make a mod from the Home composer
const sched0 = await pg.evaluate(() => JSON.stringify(window.__wsApp.project.activities));
await pg.locator('[data-testid=home-cmp-text]').fill('make a mod: show a band when the finish slips more than 5 days');
await pg.keyboard.press('Enter');
await wait('[data-testid=ws-dock-home] [data-testid=f184-draft]', 20000);
ok(await count('[data-testid=ws-dock-home] [data-testid=f184-draft]') === 1, 'the draft opens in Mods, in the work pane');
ok((await pg.locator('[data-testid=f184-draft-name]').innerText().catch(() => '')) === 'Finish slip band', 'Skedy drafted the band');
const flow = await pg.locator('[data-testid=f184-draft-flow]').innerText().catch(() => '');
ok(/hook cpm\.solved/.test(flow) && /over 5 wd/.test(flow), 'HM18 flow: hook cpm.solved, compare, band if over 5 wd | ' + flow.replace(/\n/g, ' '));
ok(/T0 Read/.test(await pg.locator('[data-testid=f184-draft-needs]').innerText().catch(() => '')), 'the permissions it needs: T0 Read');
ok(/Finish slip: the finish is 6 wd later than \d{4}-\d\d-\d\d, more than 5 wd\./.test(await pg.locator('[data-testid=f184-draft-preview]').innerText().catch(() => '')), 'a preview from the open schedule');
await pg.waitForFunction(() => window.__wsApp.state.agent.msgs.some(m => m.role === 'agent' && /Finish slip band/.test(m.text || '')), null, { timeout: 15000 }).catch(() => {});
ok(await pg.evaluate(() => window.__wsApp.state.agent.msgs.some(m => m.role === 'agent' && /Finish slip band/.test(m.text || ''))), 'Skedy replies in the thread | ' + JSON.stringify(await pg.evaluate(() => window.__wsApp.state.agent.msgs.slice(-2).map(m => [m.role, (m.text || '').slice(0, 120), m.mode]))));
ok(await pg.evaluate(async () => { const m = await import('/src/plugins/extBoot.js'); return !(await m.sharedRegistry().get('local.finish-band')) && !(window.__wsApp._xMods || new Map()).has('local.finish-band'); }), 'the draft is not installed and does not run');
ok(await pg.evaluate(() => JSON.stringify(window.__wsApp.project.activities)) === sched0, 'the schedule is unchanged');
await pg.locator('[data-testid=f184-draft-code]').click();
ok(/sol\.cpm\.current/.test(await pg.locator('[data-testid=f184-draft-source]').innerText().catch(() => '')), 'Show code shows the manifest and the worker code');
await pg.screenshot({ path: SHOTS + '/p4-mods-draft.png' });
await pg.locator('[data-testid=f184-draft-install]').click(); await wait('[data-testid=f171-dlg-mod]');
ok(/T0 Read/.test(await pg.locator('[data-testid=f171-dlg-mod]').innerText().catch(() => '')), 'Install for me goes through the Store consent');
await pg.locator('[data-testid=f171-dlg-terms]').check(); await pg.locator('[data-testid=f171-dlg-install]').click();
await pg.waitForFunction(async () => { const m = await import('/src/plugins/extBoot.js'); return !!(await m.sharedRegistry().get('local.finish-band')); }, null, { timeout: 15000 }).catch(() => {});
ok(await pg.evaluate(async () => { const m = await import('/src/plugins/extBoot.js'); const r = await m.sharedRegistry().get('local.finish-band'); return !!r && r.enabled !== false; }), 'installed locally, in this browser');
await pg.waitForTimeout(800);
ok(await count('[data-testid="smod-band-local.finish-band-main"]') === 0 && await pg.evaluate(() => JSON.stringify(window.__wsApp.project.activities)) === sched0, 'no slip yet: the band stays hidden, the schedule unchanged');
// a panel from the Assist path (the same agentSend), then Discard
await pg.evaluate(() => window.__wsApp.agentSend('make a mod: a panel with a list of the critical activities'));
await wait('[data-testid=f184-draft-name]');
await pg.waitForFunction(() => (document.querySelector('[data-testid=f184-draft-name]') || {}).textContent === 'Critical activities panel', null, { timeout: 15000 }).catch(() => {});
ok(await pg.locator('[data-testid=f184-draft-preview] li').count() > 0, 'Assist path: a panel draft with its list preview');
await pg.locator('[data-testid=f184-draft-discard]').click(); await pg.waitForTimeout(400);
ok(await count('[data-testid=f184-draft]') === 0, 'Discard clears the draft');
await pg.evaluate(() => window.__wsApp.agentSend('make a mod that deletes the milestones'));
await pg.waitForFunction(() => window.__wsApp.state.agent.msgs.some(m => m.role === 'agent' && /only reads the schedule/.test(m.text || '')), null, { timeout: 15000 }).catch(() => {});
ok(await pg.evaluate(() => window.__wsApp.state.agent.msgs.some(m => m.role === 'agent' && /only reads the schedule/.test(m.text || ''))) && await count('[data-testid=f184-draft]') === 0, 'a mod that would change the schedule is refused in words');

await pg.evaluate(async () => { const m = await import('/src/plugins/extBoot.js'); for (const k of ['acme.lookahead', 'acme.crash', 'solvarium.cp-watcher', 'local.finish-band']) await m.sharedRegistry().uninstall(k); });

ok(!errs.length, 'no page errors | ' + errs.slice(0, 3).join(' | '));
await b.close();
console.log((bad ? 'FAIL ' : 'ok ') + (n - bad) + '/' + n);
process.exit(bad ? 1 : 0);
