// HOD P2 in the browser (board HM19, HOD-005): the four-tab lower strip (keyboard, panels, counts), a demo opened from Demos & templates, its
// milestones and the health link, a rule-engine proposal accepted from Pending proposals through the chat's own Accept, the side menu
// auto-hide on a chat and back, and at 1528 px and 1024 px: 0 page errors, 0 console errors, no sideways scroll, tabs inside the page.
// Needs a dev server on UI_URL (default http://127.0.0.1:33033). Run from app/: node scripts/test-home-od-ui.mjs
import { chromium } from 'playwright';
import { mkdtempSync, copyFileSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const BASE = process.env.UI_URL || 'http://127.0.0.1:33033';
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) bad++; console.log((c ? '  ok  ' : '  FAIL ') + m); };
const b = await chromium.launch();
const perms = ['clipboard-read', 'clipboard-write'];
const fresh = async (width, height, setup) => {
  const ctx = await b.newContext({ viewport: { width, height }, permissions: perms });
  if (setup) await setup(ctx);
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  const pg = await ctx.newPage(), errs = [], cons = [];
  pg.on('pageerror', e => errs.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon|ERR_CONNECTION_REFUSED|net::/.test(m.text())) cons.push(m.text()); });
  await pg.goto(BASE + '/#tab=home'); await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 40000 }).catch(() => {});
  await pg.waitForSelector('[data-testid=home-strip]', { timeout: 20000 }).catch(() => {});
  return { ctx, pg, errs, cons };
};
const sel = (pg, t) => pg.locator('[data-testid=home-strip-tab-' + t + ']').getAttribute('aria-selected');
const layout = (pg) => pg.evaluate(() => {
  const tabs = [...document.querySelectorAll('[data-testid^=home-strip-tab-]')].map(e => e.getBoundingClientRect());
  return { sw: document.documentElement.scrollWidth, iw: innerWidth, tabsIn: tabs.every(r => r.left >= 0 && r.right <= innerWidth + 1 && r.width > 0), n: tabs.length };
});

for (const [W, H] of [[1528, 900], [1024, 768]]) {
  console.log(`-- ${W} x ${H}`);
  const { ctx, pg, errs, cons } = await fresh(W, H);
  const L = await layout(pg);
  ok(L.n === 4 && L.tabsIn, `four strip tabs, all inside the page (${L.n})`);
  ok(L.sw <= L.iw + 2, `no sideways scroll (scrollWidth ${L.sw} <= ${L.iw} + 2)`);
  ok(await sel(pg, 'recent') === 'true' && await pg.locator('[data-testid=home-recent]').count() === 1, 'Recent schedules is the default tab and shows the existing Recent list');
  if (await pg.locator('[data-testid=home-recent-cards]').count()) ok(await pg.locator('[data-testid=home-go-plan]').count() === 1, 'Cards | Table and Go to Plan are kept (zero controls removed)');
  await pg.locator('[data-testid=home-strip-tab-recent]').focus(); await pg.keyboard.press('ArrowRight');
  ok(await sel(pg, 'ms') === 'true' && await pg.evaluate(() => document.activeElement.dataset.testid) === 'home-strip-tab-ms', 'ArrowRight selects Milestones & KPIs and moves focus');
  await pg.keyboard.press('End');
  ok(await sel(pg, 'demos') === 'true', 'End selects Demos & templates');
  await pg.keyboard.press('ArrowRight');
  ok(await sel(pg, 'recent') === 'true', 'ArrowRight wraps to Recent schedules');
  await pg.locator('[data-testid=home-strip-tab-props]').click();
  ok(await pg.locator('[data-testid=home-props-none]').count() === 1, 'Pending proposals says none are waiting');
  await pg.locator('[data-testid=home-strip-tab-demos]').click();
  const rows = await pg.locator('[data-testid^=home-demo-row-]').count();
  ok(rows > 0 && Number(await pg.locator('[data-testid=home-strip-n-demos]').innerText()) > 0, `Demos & templates lists the catalogue (${rows} rows) with a count`);
  ok(await pg.evaluate(() => localStorage.getItem('solvarium.home.strip.v1:' + (window.__wsApp.wsUser ? window.__wsApp.wsUser() : 'local'))) === 'demos', 'the chosen tab is remembered per user');

  if (W === 1528) {
    await pg.getByTestId('home-density').click();
    await pg.getByTestId('home-history-pane').waitFor();
    const side0 = await pg.locator('[data-testid=home-side]').count();
    ok(side0 === 1, 'the side menu is open at this width');
    const histGeo = await pg.evaluate(() => {
      const m = document.querySelector('.home-pg')?.getBoundingClientRect();
      const h = document.querySelector('[data-testid=home-history-pane]')?.getBoundingClientRect();
      return { ok: !!(m && h && h.left >= m.right - 2 && h.right <= innerWidth + 1 && h.width > 200), left: h ? Math.round(h.left) : 0, mr: m ? Math.round(m.right) : 0 };
    });
    ok(histGeo.ok, `Clausarium parity: History panel sits on the right of Home (${histGeo.left} >= ${histGeo.mr})`);
    ok(await pg.locator('[data-testid=home-hist-project]').count() === 1 && await pg.locator('[data-testid=home-hist-count]').count() === 1, 'History panel has Project scope selector and count');
    ok(await pg.locator('[data-testid=home-context-pill]').count() === 1 && await pg.locator('[data-testid=home-work-edge-open]').count() === 1, 'Landing hero has context eyebrow pill and right-edge work pane button');
    await pg.locator('[data-testid=home-hist-close]').click();
    ok(await pg.locator('[data-testid=home-history-pane]').count() === 0, 'Close hides the right History panel');
    await pg.locator('[data-testid=home-hist-toggle]').click();
    ok(await pg.locator('[data-testid=home-history-pane]').count() === 1, 'History toggle reopens the right History panel');
    ok((await pg.locator('[data-testid=home-cmp-skill]').innerText()).includes('Auto'), 'Skill chip defaults to Skill · Auto');
    await pg.locator('[data-testid=home-cmp-skill]').click();
    ok(await pg.locator('[data-testid=hc-sk-auto]').getAttribute('aria-checked') === 'true', 'Skill menu has Auto checked by default');
    await pg.keyboard.press('Escape');
    await pg.locator('[data-testid^=home-demo-row-]').first().click();
    await pg.waitForFunction(() => window.__wsApp.state.tab === 'dash', null, { timeout: 40000 }).catch(() => {});
    ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'dash', 'a demo row opens the demo on the dashboard');
    await pg.evaluate(() => window.__wsApp.setState({ tab: 'home', menu: null }));
    await pg.waitForSelector('[data-testid=home-strip]');
    await pg.locator('[data-testid=home-strip-tab-ms]').click();
    const ms = await pg.locator('[data-testid^=home-ms-]:not([data-testid=home-ms-health]):not([data-testid=home-ms-health-run])').count();
    const want = await pg.evaluate(() => { const a = window.__wsApp; return a.project.activities.filter(x => x.dur === 0 && a.baseline && a.baseline.ES[x.id] != null).length; });
    ok(ms === Math.min(5, want), `Milestones lists the open schedule's milestones (${ms} of ${want}, at most 5)`);
    ok(await pg.locator('[data-testid=home-ms-health]').count() === 1, 'the health row is there (run link or DCMA counts)');

    // a proposal from the rule engine, accepted from the strip through the chat's own Accept
    const act = await pg.evaluate(() => { const a = window.__wsApp.project.activities.find(x => x.dur > 0); return a ? a.id : ''; });
    await pg.locator('.home-cmp-tx').fill(`set duration of ${act} to 7 days`); await pg.keyboard.press('Enter');
    await pg.waitForSelector('[data-testid=home-thread]', { timeout: 20000 }).catch(() => {});
    ok(await pg.locator('[data-testid=home-side]').count() === 0, 'HOD-005: the side menu hides itself while the chat is in use');
    await pg.waitForFunction(() => (window.__wsApp.state.agent.msgs || []).some(m => m.proposal && m.proposal.status === 'pending'), null, { timeout: 30000 }).catch(() => {});
    const pend = await pg.evaluate(() => (window.__wsApp.state.agent.msgs || []).filter(m => m.proposal && m.proposal.status === 'pending').length);
    ok(pend > 0, `the rule engine made a pending proposal (${pend})`);
    await pg.locator('[data-testid=home-thread-back]').click();
    await pg.waitForSelector('[data-testid=home-strip]');
    await pg.waitForSelector('[data-testid=home-side]', { timeout: 3000 }).catch(() => {});
    ok(await pg.locator('[data-testid=home-side]').count() === 1, 'back on the hub the automatic hide is undone');
    await pg.locator('[data-testid=home-strip-tab-props]').click();
    ok(Number(await pg.locator('[data-testid=home-strip-n-props]').innerText().catch(() => '0')) === pend, 'the Pending proposals badge counts them');
    const acc = pg.locator('[data-testid^=home-prop-accept-]').first();
    const durBefore = await pg.evaluate((id) => window.__wsApp.project.activities.find(x => x.id === id).dur, act);
    await acc.click();
    await pg.waitForFunction(() => !(window.__wsApp.state.agent.msgs || []).some(m => m.proposal && m.proposal.status === 'pending'), null, { timeout: 20000 }).catch(() => {});
    const after = await pg.evaluate((id) => ({ dur: window.__wsApp.project.activities.find(x => x.id === id).dur, acc: (window.__wsApp.state.agent.msgs || []).some(m => m.proposal && m.proposal.status === 'accepted') }), act);
    ok(after.acc && after.dur === 7 && durBefore !== 7, `Accept in the strip applies the edit (duration ${durBefore} -> ${after.dur}) and marks the proposal accepted`);
    ok(await pg.locator('[data-testid=home-props-none]').count() === 1, 'and the list is empty again');
    await pg.locator('[data-testid=home-side-toggle]').click();
    ok(await pg.locator('[data-testid=home-side]').count() === 0 && await pg.evaluate(() => localStorage.getItem('solvarium.home.side.v1:' + (window.__wsApp.wsUser ? window.__wsApp.wsUser() : 'local'))) === '0', 'a manual Hide closes the menu and is remembered');
  }
  if (W === 1528) { // HOD P3 (board HM20): Local CLIs in the picker, folder grants, solv.* MCP chip, on the local desk
    const desk = await pg.evaluate(() => fetch('/api/agents/cli').then(r => r.status));
    if (desk === 200) {
      await pg.locator('[data-testid=home-cmp-model]').click();
      ok(await pg.locator('[data-testid=hc-pk-clis]').count() === 1, 'the model picker has the Local CLIs section');
      const clis = await pg.evaluate(() => fetch('/api/agents/cli').then(r => r.json()).then(j => j.clis));
      ok(await pg.locator('[data-testid^=hc-pk-cli-badge-]').count() === clis.length, `one row per CLI with a badge (${clis.length})`);
      const none = clis.find(c => !c.installed);
      if (none) ok(await pg.locator('[data-testid=hc-pk-cli-badge-' + none.id + ']').innerText() === 'Not installed' && await pg.locator('[data-testid=hc-pk-cli-' + none.id + ']').getAttribute('aria-disabled') === 'true', 'a CLI that is not installed says so and does nothing');
      await pg.keyboard.press('Escape');
      const tmp = await pg.evaluate(() => fetch('/api/fs/grants').then(r => r.json()));
      await pg.locator('[data-testid=home-cmp-folders]').click();
      ok(await pg.locator('[data-testid=home-folders]').count() === 1, 'Folders opens Folder access');
      await pg.locator('[data-testid=home-folder-paste]').fill('relative/path'); await pg.locator('[data-testid=home-folder-grant]').click();
      await pg.waitForSelector('[data-testid=home-folder-msg]', { timeout: 5000 }).catch(() => {});
      ok(/full path/i.test(await pg.locator('[data-testid=home-folder-msg]').innerText().catch(() => '')), 'a relative path is refused with a reason');
      const dir = process.env.HOD_GRANT_DIR || '/tmp';
      await pg.locator('[data-testid=home-folder-paste]').fill(dir); await pg.locator('[data-testid=home-folder-grant]').click();
      await pg.waitForFunction((n) => document.querySelectorAll('[data-testid=home-folder-row]').length > n, tmp.grants.length, { timeout: 5000 }).catch(() => {});
      ok(await pg.locator('[data-testid=home-folder-row]').count() === tmp.grants.length + 1, 'Grant adds the folder to the list');
      await pg.locator('[data-testid=home-folder-revoke]').last().click();
      await pg.waitForFunction((n) => document.querySelectorAll('[data-testid=home-folder-row]').length === n, tmp.grants.length, { timeout: 5000 }).catch(() => {});
      ok(await pg.locator('[data-testid=home-folder-row]').count() === tmp.grants.length, 'Revoke removes it again');
      await pg.keyboard.press('Escape');
      await pg.waitForFunction(() => /\d/.test((document.querySelector('[data-testid=home-cmp-mcp]') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {});
      ok(/solv\.\* MCP · \d+/.test(await pg.locator('[data-testid=home-cmp-mcp]').innerText()), 'the solv.* MCP chip shows the bridge tool count');
      await pg.locator('[data-testid=home-cmp-mcp]').click();
      await pg.locator('[data-testid=home-mcp-switch]').click();
      ok(await pg.evaluate(() => localStorage.getItem('solvarium.home.mcp.v1')) === '0', 'the Give to local CLIs switch is remembered');
      await pg.locator('[data-testid=home-mcp-switch]').click();
      await pg.locator('[data-testid=home-mcp-copy]').click();
      await pg.waitForSelector('[data-testid=home-mcp-note]', { timeout: 3000 }).catch(() => {});
      ok((await pg.locator('[data-testid=home-mcp-note]').innerText().catch(() => '')) === 'Copied.', 'Copy MCP config copies');
      await pg.keyboard.press('Escape');
      const geo = await pg.evaluate(() => { const r = [...document.querySelectorAll('[data-testid=home-cmp-folders],[data-testid=home-cmp-mcp],[data-testid=home-cmp-send]')].map(e => e.getBoundingClientRect()); return { inRow: r.every(x => x.right <= innerWidth && x.width > 0), sw: document.documentElement.scrollWidth, iw: innerWidth }; });
      ok(geo.inRow && geo.sw <= geo.iw + 2, 'the composer chips fit the page (no sideways scroll)');
    } else ok(await pg.locator('[data-testid=home-cmp-folders]').count() === 0 && await pg.locator('[data-testid=home-cmp-mcp]').count() === 0, 'no local desk: no folder or MCP chip (zero dead controls)');
  }
  await pg.waitForTimeout(300);
  ok(errs.length === 0, '0 page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  ok(cons.length === 0, '0 console errors' + (cons.length ? ': ' + cons.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}
{ // HOD P4 (boards HM21 / HM22): Files auto-opens in the work pane on the first chat at 1528 px, + opens Web preview, Hide stops the auto-open
  console.log('-- P4 work area at 1528 x 900');
  const { ctx, pg, errs, cons } = await fresh(1528, 900);
  const desk = await pg.evaluate(() => fetch('/api/agents/cli').then(r => r.status));
  if (desk !== 200) ok(true, 'no local desk: P4 browser checks skipped');
  else {
    await pg.getByTestId('home-density').click();
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'hod-p4-')));
    copyFileSync(new URL('../public/uploads/j12051_2.sm', import.meta.url), join(dir, 'bench.sm'));
    await pg.evaluate((d) => fetch('/api/fs/grants', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: d }) }), dir);
    try {
      await pg.locator('.home-cmp-tx').fill('what can you do'); await pg.keyboard.press('Enter');
      await pg.waitForSelector('[data-testid=ws-dock-home] [data-testid^=ws-win-]', { timeout: 20000 }).catch(() => {});
      const ids = await pg.evaluate(() => Object.values(window.__wsApp.state.ws.wins).map(w => w.id));
      ok(ids.includes('F202'), 'OD-Q4: the first chat at 1528 px opens Files (F202) in the work pane');
      await pg.waitForSelector('[data-testid=f202-file]', { timeout: 10000 }).catch(() => {});
      ok(await pg.locator('[data-testid=f202-root]').count() >= 1 && await pg.locator('[data-testid=f202-file]').count() >= 1, 'Files lists the granted folder and its files');
      await pg.locator('[data-testid=f202-filter-pdf]').click();
      ok(await pg.locator('[data-testid=f202-file]').count() === 0, 'the PDF filter hides the schedule');
      await pg.locator('[data-testid=f202-filter-schedule]').click();
      await pg.locator('[data-testid=f202-import]').first().click();
      await pg.waitForFunction(() => { const s = window.__wsApp.state; return !!(s.importPreview || (s.homeImport && s.homeImport.phase)); }, null, { timeout: 20000 }).catch(() => {});
      ok(await pg.evaluate(() => { const s = window.__wsApp.state; return !!(s.importPreview || (s.homeImport && s.homeImport.phase)); }), 'Import check sends the file to the import check (nothing imported until Import)');
      await pg.evaluate(() => window.__wsApp.setState({ tab: 'home', menu: null }));
      await pg.locator('[data-testid=ws-home-plus]').click();
      ok(await pg.locator('[data-testid=ws-home-plus-pop]').count() === 1 && await pg.locator('[data-testid=ws-home-plus-F85]').count() === 1, 'the + lists screens by their F<n> code');
      await pg.waitForSelector('[data-testid=ws-home-plus-file]', { timeout: 5000 }).catch(() => {});
      ok(await pg.locator('[data-testid=ws-home-plus-cat-schedule]').count() === 1 && await pg.locator('[data-testid=ws-home-plus-file]').count() >= 1, '+ picker has category pills and recent files from granted folders');
      await pg.locator('[data-testid=ws-home-plus-F85]').click();
      await pg.waitForSelector('[data-testid=hp-sub]', { timeout: 10000 }).catch(() => {});
      ok(await pg.locator('[data-testid=hp-sub]').count() === 1 && await pg.locator('[data-testid=ws-home-browser]').count() === 1, 'Work Area shows browser-style Row-2 sub-toolbar and Browser action button');
      await pg.locator('[data-testid=ws-home-plus]').click();
      await pg.locator('[data-testid=ws-home-plus-q]').fill('calendar');
      ok(await pg.locator('[data-testid=ws-home-plus-F03]').count() === 1, 'search finds Calendars (F03)');
      await pg.locator('[data-testid=ws-home-plus-q]').fill('');
      await pg.locator('[data-testid=ws-home-plus-F203]').click();
      await pg.waitForSelector('[data-testid=f203-url]', { timeout: 10000 }).catch(() => {});
      await pg.locator('[data-testid=f203-url]').fill('javascript:alert(1)'); await pg.locator('[data-testid=f203-go]').click();
      ok(await pg.locator('[data-testid=f203-bad]').count() === 1 && await pg.locator('[data-testid=f203-frame]').count() === 0, 'a javascript: address is refused');
      await pg.locator('[data-testid=f203-url]').fill(BASE.replace(/^https?:\/\//, '') + '/healthz'); await pg.locator('[data-testid=f203-go]').click();
      const src = await pg.locator('[data-testid=f203-frame]').getAttribute('src').catch(() => '');
      ok(src === BASE + '/healthz', 'an address without a scheme opens over http (' + src + ')');
      ok((await pg.locator('[data-testid=f203-frame]').getAttribute('sandbox')) === 'allow-scripts allow-same-origin allow-forms allow-popups', 'the page is sandboxed');
      await pg.locator('[data-testid=f203-view-390]').click();
      ok(Math.round((await pg.locator('[data-testid=f203-frame]').boundingBox()).width) === 390, 'the 390 viewport makes the frame 390 px wide');
      const geo = await pg.evaluate(() => { const p = document.querySelector('[data-testid=ws-dock-home]').getBoundingClientRect(); return { right: p.right, iw: innerWidth, sw: document.documentElement.scrollWidth }; });
      ok(geo.right <= geo.iw + 1 && geo.sw <= geo.iw + 2, 'the work pane stays inside the page, no sideways scroll');
      await pg.locator('[data-testid=ws-home-hide]').click();
      await pg.waitForTimeout(300);
      ok(await pg.evaluate(() => localStorage.getItem('solvarium.home.work.dismissed.v1:' + (window.__wsApp.wsUser ? window.__wsApp.wsUser() : 'local'))) === '1', 'hiding the auto-opened pane stops the auto-open for this user');
    } finally {
      await pg.evaluate((d) => fetch('/api/fs/grants?path=' + encodeURIComponent(d), { method: 'DELETE' }), dir);
      rmSync(dir, { recursive: true, force: true });
    }
  }
  ok(errs.length === 0, '0 page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  ok(cons.length === 0, '0 console errors' + (cons.length ? ': ' + cons.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}
{ // HOD P5 (board HM23): Chat / CLI Terminal switch, a real PTY with the test CLI (/bin/cat, SOLV_CLI_PTY_FAKE), chips, Send to Chat
  for (const w of [1528, 1024]) {
    console.log('-- P5 CLI Terminal at ' + w + ' x 900');
    const { ctx, pg, errs, cons } = await fresh(w, 900);
    const clis = await pg.evaluate(() => fetch('/api/agents/cli').then(r => (r.ok ? r.json() : { clis: [] })));
    if (!clis.clis.some(c => c.id === 'fake')) ok(true, 'no test CLI (start vite with SOLV_CLI_PTY_FAKE=/bin/cat): P5 checks skipped');
    else {
      ok(await pg.locator('[data-testid=home-mode]').count() === 1, 'the Chat / CLI Terminal switch shows on the local desk');
      await pg.locator('[data-testid=home-mode-cli]').click();
      await pg.waitForSelector('[data-testid=hct]', { timeout: 10000 }).catch(() => {});
      ok(await pg.locator('[data-testid=home-composer]').isHidden(), 'CLI Terminal replaces the composer');
      ok((await pg.locator('[data-testid=home-mode-cli]').getAttribute('aria-pressed')) === 'true', 'aria-pressed follows the mode');
      await pg.evaluate(() => localStorage.setItem('solvarium.home.mcp.v1', '0')); // /bin/cat would read --mcp-config as a file name
      await pg.locator('[data-testid=hct-cli]').selectOption('fake');
      await pg.locator('[data-testid=hct-new]').click();
      await pg.waitForSelector('[data-testid=hct-line]:not([disabled])', { timeout: 10000 }).catch(() => {});
      ok(await pg.locator('[data-testid=home-mode-running]').count() === 1, 'the running pill names the CLI');
      await pg.locator('[data-testid=hct-line]').fill('hello pty'); await pg.keyboard.press('Enter');
      await pg.waitForFunction(() => (document.querySelector('[data-testid=hct-screen]') || {}).textContent.includes('hello pty'), null, { timeout: 10000 }).catch(() => {});
      ok((await pg.locator('[data-testid=hct-screen]').textContent()).includes('hello pty'), 'typed input comes back through the PTY');
      await pg.locator('[data-testid=hct-line]').press('ArrowUp');
      ok((await pg.locator('[data-testid=hct-line]').inputValue()) === 'hello pty', 'Up recalls the last line');
      await pg.locator('[data-testid=hct-line]').fill('');
      ok(await pg.locator('[data-testid=hct-chip-compact]').count() === 0 && await pg.locator('[data-testid=hct-chip-ctrlc]').count() === 1 && await pg.locator('[data-testid=hct-chip-health]').count() === 1, 'the test CLI gets the generic and solv.* chips, no Claude-only /compact');
      await pg.reload(); await pg.waitForSelector('[data-testid=home-mode]');
      await pg.locator('[data-testid=home-mode-cli]').click();
      await pg.waitForFunction(() => (document.querySelector('[data-testid=hct-screen]') || {}).textContent.includes('hello pty'), null, { timeout: 10000 }).catch(() => {});
      ok((await pg.locator('[data-testid=hct-screen]').textContent()).includes('hello pty'), 'a reload reconnects and replays the session');
      const g = await pg.evaluate(() => { const r = document.querySelector('[data-testid=hct]').getBoundingClientRect(); return { r: r.right, iw: innerWidth, sw: document.documentElement.scrollWidth }; });
      ok(g.r <= g.iw + 1 && g.sw <= g.iw + 2, 'the terminal stays inside the page, no sideways scroll');
      await pg.locator('[data-testid=hct-to-chat]').click();
      await pg.waitForFunction(() => (document.querySelector('.home-cmp-tx') || {}).value, null, { timeout: 5000 }).catch(() => {});
      const draft = await pg.locator('.home-cmp-tx').inputValue();
      ok(draft.includes('hello pty') && draft.startsWith('From Fake CLI terminal'), 'Send to Chat drafts the output in the composer, nothing sent');
      ok((await pg.locator('[data-testid=home-mode-chat]').getAttribute('aria-pressed')) === 'true', 'Send to Chat goes back to Chat');
      await pg.locator('[data-testid=home-mode-cli]').click();
      await pg.locator('[data-testid=hct-stop]').click();
      await pg.waitForFunction(() => !document.querySelector('[data-testid=home-mode-running]'), null, { timeout: 10000 }).catch(() => {});
      ok(await pg.locator('[data-testid=home-mode-running]').count() === 0, 'Stop ends the session');
      ok((await pg.evaluate(() => fetch('/api/agents/cli/sessions').then(r => r.json()))).sessions.every(x => x.state !== 'running'), 'no session is left running');
    }
    ok(errs.length === 0, '0 page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
    ok(cons.length === 0, '0 console errors' + (cons.length ? ': ' + cons.slice(0, 3).join(' | ') : ''));
    await ctx.close();
  }
}
{ // HOD P6 audit: Indonesian strings, keyboard path, hosted server (501 local_only) and offline: the local-only controls hide
  console.log('-- P6 audit at 1280 x 900');
  { const { ctx, pg, errs, cons } = await fresh(1280, 900);
    await pg.evaluate(() => localStorage.setItem('schedmate_locale', 'id')); await pg.reload(); await pg.waitForSelector('[data-testid=home-strip]');
    if (await pg.locator('[data-testid=home-mode]').count()) {
      ok((await pg.locator('[data-testid=home-mode-cli]').textContent()).includes('Terminal CLI'), 'ID: the switch reads Terminal CLI');
      await pg.locator('[data-testid=home-mode-cli]').click(); await pg.waitForSelector('[data-testid=hct]');
      ok((await pg.locator('[data-testid=hct-new]').textContent()).trim().length > 0 && !/^(Start|New session)$/.test((await pg.locator('[data-testid=hct-new]').textContent()).trim()), 'ID: the Start button is translated');
      await pg.locator('[data-testid=home-mode-chat]').focus(); await pg.keyboard.press('Enter');
      ok((await pg.locator('[data-testid=home-mode-chat]').getAttribute('aria-pressed')) === 'true', 'keyboard: Enter on Chat switches back');
    }
    ok(await pg.locator('[data-testid=home-strip] [role=tab]').count() === 4, 'ID: the lower strip keeps its 4 tabs');
    await pg.evaluate(() => window.__wsApp.wsOpen('F203'));
    await pg.waitForSelector('[data-testid=ws-home-plus]', { timeout: 10000 }).catch(() => {});
    await pg.locator('[data-testid=ws-home-plus]').focus(); await pg.keyboard.press('Enter');
    ok(await pg.locator('[data-testid=ws-home-plus-q]').evaluate(el => el === document.activeElement).catch(() => false), 'keyboard: the + opens with the focus in its search');
    await pg.keyboard.press('Escape');
    ok(await pg.locator('[data-testid=ws-home-plus-pop]').count() === 0 && await pg.locator('[data-testid=ws-home-plus]').evaluate(el => el === document.activeElement), 'keyboard: Esc closes the + and gives the focus back');
    ok(errs.length === 0, '0 page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
    ok(cons.length === 0, '0 console errors' + (cons.length ? ': ' + cons.slice(0, 3).join(' | ') : ''));
    await ctx.close(); }
  for (const [label, how] of [['hosted 501 local_only', (r) => r.fulfill({ status: 501, contentType: 'application/json', body: JSON.stringify({ error: 'local_only' }) })], ['offline', (r) => r.abort('internetdisconnected')]]) {
    const { ctx, pg, errs } = await fresh(1280, 900, async (c) => { await c.route(/\/api\/(agents\/cli|fs\/)/, how); });
    await pg.waitForTimeout(800);
    ok(await pg.locator('[data-testid=home-mode]').count() === 0 && await pg.locator('[data-testid=home-cmp-folders]').count() === 0 && await pg.locator('[data-testid=home-cmp-mcp]').count() === 0, label + ': no CLI Terminal switch, Folders or MCP chip');
    await pg.evaluate(() => window.__wsApp.wsOpen('F202'));
    await pg.waitForSelector('[data-testid=f202]', { timeout: 10000 }).catch(() => {});
    ok(await pg.locator('[data-testid=f202-local-only]').count() === 1, label + ': Files says it works on this computer only');
    ok(errs.length === 0, label + ': 0 page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
    await ctx.close();
  }
}
await b.close();
console.log(`${n - bad}/${n} ok`);
process.exit(bad ? 1 : 0);
