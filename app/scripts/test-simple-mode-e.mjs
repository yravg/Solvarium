// Simple mode stage 1 (owner 13-Dec-2026): the canvas board "E · Simple mode tab" (Solvarium variant) verbatim, on the
// read-only sample "Riverside Depot (canvas sample)". Adapted from the Clausarium sibling's tests/simple-mode.mjs (same canvas).
// 1. Parity: the same clicks / keys on the board (docs/design/pipeline-canvas-mockups.html) and in the app, then the same
//    visible text, pressed / selected states, open dialogs and menus, zoom and selection (app-only additions are named in
//    APP_ONLY and taken out before the compare).
// 2. App-only controls: Simple | Full and Ctrl+Shift+M, Open in Full mode (F207 window), the chat box and its answers,
//    Ask before changes, Allow / Deny, Take over / Hand back / Stop / Resume, Copy link, trace .xlsx, report PDF window,
//    one-file download, Rename, New tab page search / ask / starters / app views, the real Gantt and S-curve tabs,
//    the report tab, Reset and leaving the sample, read-only, the status bar.
// 3. 0 page errors, 0 horizontal overflow at 1440 and 1024. Every /api request is aborted (the sample needs none).
//   APP_URL=http://127.0.0.1:33071/ node scripts/test-simple-mode-e.mjs     (ONLY=<part of a scenario name> for one)
import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BOARD = 'file://' + path.resolve(HERE, '../../docs/design/pipeline-canvas-mockups.html').split(path.sep).map(encodeURIComponent).join('/').replace(/^%2F|^\/?/, '/');
const APP_URL = (process.env.APP_URL || process.env.UI_URL || 'http://127.0.0.1:33071/').replace(/\/?$/, '/');
const ONLY = process.env.ONLY || '';
const HISTORY_TIME = new Date('2026-12-30T08:15:00Z');
let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (c) passes++; else fails++; };
const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});

// What the app adds to the board on purpose (approved 12-Dec-2026): taken out of the app's text before the compare.
const APP_ONLY = [
  /Take over Stop ?/g, /Hand back Stop ?/g,                      // agent controls in the pinned summary
  /Riverside Depot \(canvas sample\) open · read-only Reset the sample as on the canvas Your projects leave the sample ?/g, // project chip: pick / reset / leave the sample
  / \(sample\)/g, / \(mock-up\)/g,                               // toast suffix: the board says mock-up
  /Ask or open .*Pipeline \(F207\) The pipeline as a Full mode window ?/g, // New tab page: starters and app views
];
const BOARD_ONLY = [/Reply, @ for an item, or "trace line 3\.1"… ?/g, / \(mock-up\)/g, /(Ask about this pipeline|Search items, sheets and letters)… (?=Tab to switch)/g];
const ZOOM = /[−-] \d+% \+/g; // the zoom label: compared apart (Fit and Tidy fit the real width, narrower at 1440) // the board's static placeholder is a text box in the app

const sig = (root) => ({ page }) => page.evaluate(({ root }) => {
  const fr = document.querySelector(root + ' .frame');
  if (!fr) return { missing: true };
  const st = [...fr.querySelectorAll('[aria-pressed],[aria-selected]')].filter(e => e.offsetParent !== null && !e.closest('.smx')) // .smx = app-only parts
    .map(e => (e.getAttribute('aria-label') || e.textContent.trim().slice(0, 24)) + '=' + (e.getAttribute('aria-pressed') || e.getAttribute('aria-selected')));
  const pops = [...fr.querySelectorAll('[role=dialog],[role=menu]')].map(e => e.getAttribute('aria-label'));
  const sel = [...fr.querySelectorAll('.node.sel')].map(e => e.dataset.n);
  return { text: fr.innerText.replace(/\s+/g, ' ').trim(), st, pops, sel, zl: (fr.querySelector('#zl') || {}).textContent || '', nodes: fr.querySelectorAll('.cvw .node').length };
}, { root });

const guardRoute = (r) => r.abort();
const signInIfAsked = async () => {};
async function boardPage(ctx, w) {
  const p = await ctx.newPage();
  await p.clock.setFixedTime(HISTORY_TIME);
  await p.goto(BOARD);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.click('[data-app="sv"]'); await p.click('[data-v="E"]');
  if (w === 1024) await p.click('[data-w="1024"]');
  await p.waitForTimeout(300);
  return p;
}
async function appPage(ctx, errors) {
  const p = await ctx.newPage();
  await p.clock.setFixedTime(HISTORY_TIME);
  p.on('pageerror', (e) => errors.push(String(e)));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|403|401|404/.test(m.text())) errors.push(m.text()); });
  await p.route('**/api/**', guardRoute);
  await p.goto(APP_URL + '?simple=sample');
  await signInIfAsked(p).catch(() => {});
  await p.evaluate(() => { localStorage.removeItem('solvarium.simple.sample.v1'); });
  await p.reload();
  await p.waitForSelector('.sme .frame .stop', { timeout: 15000 });
  await p.waitForTimeout(400);
  return p;
}

// one step: [kind, selector, extra]
async function act(p, root, [kind, sel, x]) {
  const q = sel ? (sel.startsWith('!') ? sel.slice(1) : root + ' ' + sel) : null;
  if (kind === 'click') await p.click(q, { force: true, modifiers: x ? [x] : [] });
  else if (kind === 'dbl') await p.dblclick(q, { force: true });
  else if (kind === 'dblev') await p.locator(q).first().dispatchEvent('dblclick', { bubbles: true });
  else if (kind === 'ctx') await p.click(q, { button: 'right', force: true });
  else if (kind === 'key') await p.keyboard.press(sel);
  else if (kind === 'type') { await p.click(q, { force: true }); await p.keyboard.type(x); }
  else if (kind === 'drag') { const b = await p.locator(q).first().boundingBox(); await p.mouse.move(b.x + b.width / 2, b.y + 10); await p.mouse.down(); await p.mouse.move(b.x + b.width / 2 + x[0], b.y + 10 + x[1], { steps: 6 }); await p.mouse.up(); }
  else if (kind === 'wheel') { const b = await p.locator(q).first().boundingBox(); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.wheel(0, x); }
  await p.waitForTimeout(kind === 'wheel' || kind === 'drag' ? 250 : 120);
}
const rev = (i) => [['click', '[data-tog="rev"]'], ['click', `.revp .ri:nth-child(${i + 1}) .btn`]];

// Scenarios. Every row of the board's ••• list with a Show me (2 is app-only: Full is the real app) plus the board's
// other controls. Each starts from a fresh load.
const SCEN = {
  'start state': [],
  ...Object.fromEntries([1, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 19, 20, 21, 22, 23, 24].map(i => ['What changed #' + i + ' Show me', rev(i)])),
  'What changed list': [['click', '[data-tog="rev"]']],
  'right-click > open as a tab, then close it': [['ctx', '.cvw .node[data-n="LEV"]'], ['click', '.cmenu [data-open]'], ['click', '.tabstrip [data-closetab="LEV"]']],
  '+ tab: New tab page': [['click', '.tabstrip [data-home]']],
  'New tab page: Search / Needs attention': [['click', '.tabstrip [data-home]'], ['click', '[data-hq="search"]'], ['click', '[data-homev="att"]']],
  'Lanes': [['click', '[data-emode="lanes"]']],
  'Lanes then Free canvas': [['click', '[data-emode="lanes"]'], ['click', '[data-emode="free"]']],
  'Tidy up': [['click', '.etools [data-tidy]']],
  'Snap to grid off': [['click', '[data-snap]']],
  'Show filter menu': [['click', '[data-tog="vf"]']],
  'Templates store': [['click', '[data-tog="tpl"]']],
  '+ Chart menu': [['click', '[data-tog="chart"]']],
  'Risk': [['click', '[data-tog="sim"]']],
  'Needs attention button': [['click', '.etools [data-side="att"]']],
  'Side panel toggle': [['click', '.ebar [data-tog="side"]']],
  'Side panel: Trace tab': [['click', '.ebar [data-tog="side"]'], ['click', '.stabs [data-side="trace"]']],
  'Pinned summary off': [['click', '.ebar [data-tog="pin"]']],
  'Chat off': [['click', '.ebar [data-tog="chat"]']],
  'Share menu': [['click', '.ebar [data-tog="share"]']],
  'More menu': [['click', '.ebar [data-tog="more"]']],
  'Project chip': [['click', '.stop [data-tog="proj"]']],
  'Run menu': [['click', '.stop [data-tog="runm"]']],
  'Export menu': [['click', '.stop [data-tog="exp"]']],
  'Run': [['click', '.stop .runb']],
  'Run then history': [['click', '.stop .runb'], ['click', '.stop [data-tog="hist"]']],
  'Focus then Esc': [['click', '.stop [data-focus]'], ['key', 'Escape']],
  'Ctrl+K search, type, Enter': [['key', 'Control+k'], ['type', '#fq', 'spider'], ['key', 'Enter']],
  'click a card': [['click', '.cvw .node[data-n="DCMA"]']],
  'double-click a card: quick look': [['dbl', '.cvw .node[data-n="LEV"]']],
  'right-click a card: menu': [['ctx', '.cvw .node[data-n="LEV"]']],
  'right-click > Show trace in right pane': [['ctx', '.cvw .node[data-n="LEV"]'], ['click', '.cmenu [data-pane="trace"]']],
  'chat chip lights the canvas': [['click', '.chat .refs button']],
  'zoom in / out / Fit': [['click', '.zpill [data-zoom="1.25"]'], ['click', '.zpill [data-zoom="0.8"]'], ['click', '.zpill [data-fit]']],
  'wheel zoom': [['wheel', '[data-ic]', -200]],
  'drag a card, then Ctrl+Z': [['drag', '.cvw .node[data-n="CPM"]', [60, 40]], ['key', 'Control+z']], // CPM, not DCMA: at 1024 DCMA lies under the pinned summary, where the canvas's black-circle icon (fixed here, owner 13-Dec-2026) covers the preview
  'shift-click several': [['click', '.cvw .node[data-n="LEV"]'], ['click', '.cvw .node[data-n="WX"]', 'Shift']],
  'shortcuts list (?)': [['key', '?']],
  'chart card quick look': [['dblev', '.cvw .node[data-n="RH"]']],
  'chart large view: Data view': [['dblev', '.cvw .node[data-n="RH"]'], ['click', '[data-cview="data"]']],
  'right-click > Run up to here': [['ctx', '.cvw .node[data-n="DCMA"]'], ['click', '.cmenu [data-branch]']],
  'right-click > Bypass': [['ctx', '.cvw .node[data-n="WX"]'], ['click', '.cmenu [data-byp]']],
  'right-click > Mark reviewed, then Add a comment': [['ctx', '.cvw .node[data-n="DCMA"]'], ['click', '.cmenu [data-rev]'], ['ctx', '.cvw .node[data-n="DCMA"]'], ['click', '.cmenu [data-cmt]']],
};

async function parity(width) {
  const tag = '[' + width + '] ';
  const ctx = await browser.newContext({ viewport: { width: width === 1024 ? 1700 : 1800, height: 1100 }, acceptDownloads: true });
  const actx = await browser.newContext({ viewport: { width, height: 932 }, acceptDownloads: true });
  await quiet(actx);
  const errors = [], zoomNotes = [];
  for (const [name, steps] of Object.entries(SCEN)) {
    if (ONLY && !name.includes(ONLY)) continue;
    const b = await boardPage(ctx, width), a = await appPage(actx, errors);
    let bad = '';
    for (const s of steps) {
      // a control the board hides at this width (.hide at 1024) must be hidden in the app too: same error = parity
      const errs = [];
      for (const [p, root] of [[b, ''], [a, '.sme']]) { try { await act(p, root, s); errs.push(''); } catch (e) { errs.push((root ? 'app' : 'board') + ' step ' + s.join(' ') + ': ' + String(e.message).split('\n')[0] + '; '); } }
      if (!(errs[0] && errs[1] && /not visible/.test(errs[0]) && /not visible/.test(errs[1]))) bad += errs.join('');
    }
    const B = await sig('')({ page: b }), A = await sig('.sme')({ page: a });
    let bt = B.text, at = A.text;
    for (const r of BOARD_ONLY) bt = bt.replace(r, '');
    for (const r of APP_ONLY) at = at.replace(r, '');
    bt = bt.replace(ZOOM, '').replace(/\s+/g, ' ').trim(); at = at.replace(ZOOM, '').replace(/\s+/g, ' ').trim();
    const diffs = [];
    if (bt !== at) { let i = 0; while (i < bt.length && bt[i] === at[i]) i++; diffs.push(`text differs at ${i}: board «${bt.slice(Math.max(0, i - 30), i + 60)}» app «${at.slice(Math.max(0, i - 30), i + 60)}»`); }
    const stB = B.st.filter(x => !/^(Ask before changes|Take over|Stop)/.test(x)), stA = A.st.filter(x => !/^(Ask before changes|Take over|Stop)/.test(x));
    if (JSON.stringify(stB) !== JSON.stringify(stA)) diffs.push('states ' + JSON.stringify(stB.filter(x => !stA.includes(x))) + ' vs ' + JSON.stringify(stA.filter(x => !stB.includes(x))));
    if (JSON.stringify(B.pops) !== JSON.stringify(A.pops)) diffs.push('dialogs ' + JSON.stringify(B.pops) + ' vs ' + JSON.stringify(A.pops));
    zoomNotes.push(name + ' ' + B.zl + '/' + A.zl);
    if (B.zl !== A.zl && !(width === 1440 && /Fit|Tidy|Focus|zoom|#8 |#1[3-9]|#2[0-4]/.test(name))) diffs.push('zoom ' + B.zl + ' vs ' + A.zl);
    if (JSON.stringify(B.sel) !== JSON.stringify(A.sel)) diffs.push('selected ' + B.sel + ' vs ' + A.sel);
    if (B.nodes !== A.nodes) diffs.push('cards ' + B.nodes + ' vs ' + A.nodes);
    ok(!bad && !diffs.length, tag + 'parity: ' + name + (bad || diffs.length ? ' -> ' + bad + diffs.join(' | ') : ''));
    await b.close(); await a.close();
  }
  ok(errors.length === 0, tag + '0 page / console errors over the parity run' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await ctx.close(); await actx.close();
}


const quiet = (ctx) => ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* private mode */ } });
const inside = (a, b) => a && b && a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.width <= b.x + b.width + 1 && a.y + a.height <= b.y + b.height + 1;
const overlap = (a, b) => !!(a && b && a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1);

async function appOnly(width) {
  const tag = '[' + width + '] ';
  const ctx = await browser.newContext({ viewport: { width, height: 932 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  await quiet(ctx);
  const errors = [];
  const p = await appPage(ctx, errors);
  const st = () => p.evaluate(() => window.__solvSimpleE && window.__solvSimpleE.state());
  const rect = (s) => p.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().toJSON() : null; }, s);
  const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  ok(ov <= 0, tag + '0 horizontal overflow (' + ov + ')');
  const geo = await p.evaluate(() => { const r = (s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().toJSON() : null; }; return { top: r('.sme .stop'), status: r('.sme-status'), ribbon: !!document.querySelector('.ribbon'), rail: !!document.querySelector('.ws-rail') }; });
  ok(geo.top && geo.top.height === 46 && geo.top.y === 0, tag + 'one slim top bar, 46 px (' + (geo.top && geo.top.height) + ')');
  ok(geo.status && Math.round(geo.status.height) === 24 && Math.round(geo.status.bottom) === 932, tag + 'the app status bar at the bottom, 24 px (' + (geo.status && geo.status.height) + ')');
  ok(/DUR\s*93 wd/.test(await p.textContent('.sme-status')), tag + 'status bar shows the sample figures (DUR 93 wd)');
  ok(!geo.ribbon && !geo.rail, tag + 'no app ribbon and no side rails in Simple');
  let s = await st();
  ok(s.APP === 'sv' && s.chat === 4 && s.title === 'Pipeline · Riverside Depot', tag + 'the Solvarium sample with its two canvas exchanges as chat history (' + s.chat + ' messages)');
  ok(await p.locator('.sme .chat .msg', { hasText: 'Why does the finish land on 20-Nov-24?' }).count() === 1, tag + 'chat history: the canvas question');
  await p.click('.sme #cq'); await p.keyboard.type('trace Gantt'); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
  s = await st();
  ok(s.SIDEON && s.SIDE === 'trace' && s.SEL === 'GANTT', tag + 'chat "trace Gantt" opens the trace of the Gantt card (' + JSON.stringify([s.SIDEON, s.SIDE, s.SEL]) + ')');
  await p.click('.sme #cq'); await p.keyboard.type('Why does the finish land on 20-Nov-24?'); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
  ok(await p.locator('.sme .chat .msg.a', { hasText: 'Piling, zone A is critical' }).count() === 1, tag + 'a question gets the sample answer');
  await p.click('.sme #cq'); await p.keyboard.type('re-run the report'); await p.click('.sme [data-send]'); await p.waitForTimeout(150);
  ok(await p.locator('.sme [data-allow]').count() === 1, tag + 'a change asks first: Allow / Deny in the chat');
  await p.click('.sme [data-deny]'); await p.waitForTimeout(100);
  ok(await p.locator('.sme .chat .msg.a', { hasText: 'nothing was changed' }).count() === 1, tag + 'Deny: nothing changes');
  await p.click('.sme #cq'); await p.keyboard.type('re-run the report'); await p.click('.sme [data-send]'); await p.waitForTimeout(150);
  await p.click('.sme [data-allow]'); await p.waitForTimeout(150);
  ok(await p.locator('.sme .pin .agent h5', { hasText: 'Re-run the report' }).count() === 1, tag + 'Allow starts the task in the pinned summary');
  await p.click('.sme [data-ag="take"]'); await p.waitForTimeout(100);
  ok((await st()).AG === 'paused' && await p.locator('.sme .pin', { hasText: 'You have control' }).count() === 1, tag + 'Take over: you have control, Claude waits');
  await p.click('.sme [data-ag="back"]'); await p.waitForTimeout(100);
  ok((await st()).AG === 'acting', tag + 'Hand back: Claude works again');
  await p.click('.sme [data-ag="stop"]'); await p.waitForTimeout(100);
  ok((await st()).AG === 'stopped' && await p.locator('.sme [data-ag="resume"]').count() === 1, tag + 'Stop: stopped, Resume offered');
  await p.click('.sme [data-ag="resume"]');
  await p.click('.sme [data-askm]'); await p.click('.sme [data-askset="auto"]'); await p.waitForTimeout(100);
  ok((await st()).ASKM === 'auto' && (await p.textContent('.sme .askc')).includes('Act without asking'), tag + 'Ask before changes menu: Act without asking');
  await p.click('.sme #cq'); await p.keyboard.type('update the weather calendar'); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
  ok(await p.locator('.sme [data-allow]').count() === 0 && await p.locator('.sme .pin .agent h5', { hasText: 'Update the weather calendar' }).count() === 1, tag + 'without asking, the change starts at once');
  await p.click('.sme .stop [data-tog="exp"]');
  const [xl] = await Promise.all([p.waitForEvent('download'), p.click('.sme [data-share="Trace saved to Excel"]')]);
  const xlPath = await xl.path(), xlHead = xlPath ? (await import('node:fs')).readFileSync(xlPath).subarray(0, 2).toString() : '';
  ok(/trace \(sample\)\.xlsx$/.test(xl.suggestedFilename()) && xlHead === 'PK', tag + 'Export the trace to Excel: a real .xlsx (' + xl.suggestedFilename() + ')');
  await p.click('.sme .stop [data-tog="exp"]');
  const [one] = await Promise.all([p.waitForEvent('download'), p.click('.sme [data-dl]')]);
  ok(/\(sample\)\.html$/.test(one.suggestedFilename()), tag + 'Download this page as one file: ' + one.suggestedFilename());
  await p.click('.sme .stop [data-tog="exp"]');
  const [pop] = await Promise.all([p.waitForEvent('popup'), p.click('.sme [data-share="Report saved as PDF"]')]);
  await pop.waitForLoadState().catch(() => {});
  ok(/monthly progress report/.test(await pop.textContent('body')), tag + 'Report as PDF opens the print window with the sample report');
  await pop.close();
  await p.click('.sme .ebar [data-tog="share"]'); await p.click('.sme .pop [data-share="Link copied"]'); await p.waitForTimeout(150);
  const clip = await p.evaluate(() => navigator.clipboard.readText().catch(() => ''));
  ok(/\?simple=sample$/.test(clip), tag + 'Copy link copies the sample link (' + clip.replace(/^https?:\/\/[^/]+/, '') + ')');
  await p.click('.sme .ebar [data-tog="share"]'); await p.click('.sme .pop [data-share="Snapshot added to chat"]'); await p.waitForTimeout(100);
  ok(await p.locator('.sme .chat .msg.a', { hasText: 'Snapshot of' }).count() === 1, tag + 'Send a snapshot to chat');
  await p.click('.sme .ebar [data-tog="more"]'); await p.click('.sme [data-rename]'); await p.keyboard.type('Riverside test'); await p.keyboard.press('Enter'); await p.waitForTimeout(100);
  ok((await p.textContent('.sme .ebar .ttl')).trim() === 'Riverside test', tag + 'More > Rename renames the pipeline tab in place');
  await p.click('.sme .tabstrip [data-home]');
  await p.click('.sme [data-hq="search"]'); await p.click('.sme #hq2'); await p.keyboard.type('spider'); await p.waitForTimeout(100);
  ok(await p.locator('.sme .home .card', { hasText: /spider/i }).count() >= 1, tag + 'New tab page search finds the Spider cards');
  await p.keyboard.press('Enter'); await p.waitForTimeout(100);
  s = await st();
  ok(s.ETAB !== 'home' && s.ETAB !== 'pipe', tag + 'Enter opens the first match as a tab (' + s.ETAB + ')');
  const tt = await p.evaluate(() => [...document.querySelectorAll('.sme .tabstrip .tab.it[data-etab]')].filter(e => e.dataset.etab !== 'home').map(e => [e.title, e.textContent.trim()]));
  ok(tt.length >= 1 && tt.every(([t, x]) => t === x), tag + 'What changed #26: an item tab carries its full name on hover (' + tt.length + ' tabs)');
  await p.click('.sme .tabstrip [data-home]');
  await p.click('.sme [data-ask="Which checks need attention?"]'); await p.waitForTimeout(100);
  ok(await p.locator('.sme .chat .msg.a', { hasText: 'need attention on this pipeline' }).count() === 1, tag + 'New tab page starter asks the chat');
  await p.click('.sme .tabstrip [data-home]');
  ok(await p.locator('.sme [data-screen="res"]').count() === 1, tag + 'Resources is on the New tab page (owner: moved off the tab strip)');
  if (width > 1100) {
    await p.click('.sme .tabstrip [data-etab="x1"]');
    await p.waitForSelector('[data-testid="simple-e-real-gantt"] [data-testid^="gt-row-"]', { timeout: 15000 }).catch(() => {});
    const rows = await p.locator('[data-testid="simple-e-real-gantt"] [data-testid^="gt-row-"]').count();
    const real = await rect('[data-testid="simple-e-real-gantt"]'), slot = await rect('.sme .sme-xt'), chat = await rect('.sme .chat'), pin = await rect('.sme .pin');
    ok(rows >= 20 && inside(real, slot) && !overlap(real, chat) && !overlap(real, pin), tag + 'Gantt tab: the real Gantt on the sample (' + rows + ' rows), inside its tab, no overlap with chat or pinned');
    ok((await p.textContent('.sme .ebar .ttl')).trim() === 'Gantt', tag + 'Gantt tab title in the ebar');
    await p.click('.sme .tabstrip [data-etab="x2"]');
    await p.waitForSelector('[data-testid="simple-e-real-scurve"] [data-testid="gantt-scurve"]', { timeout: 15000 }).catch(() => {});
    ok(await p.locator('[data-testid="simple-e-real-scurve"] [data-testid="gantt-scurve"]').count() === 1, tag + 'S-curve tab: the real S-curve under the real Gantt');
    await p.click('.sme .tabstrip [data-etab="x3"]'); await p.waitForTimeout(150);
    ok(await p.locator('[data-testid^="simple-e-real-"]').count() === 0 && /Riverside Depot: monthly progress report/.test(await p.textContent('.sme .sme-xrep')), tag + 'Progress report.docx tab: the sample report');
    await p.click('.sme .tabstrip [data-etab="pipe"]');
    ok(await p.locator('[data-testid^="simple-e-real-"]').count() === 0, tag + 'back on the pipeline: the real view is gone');
  } else {
    ok(await p.locator('.sme .tabstrip [data-etab="x1"]').isHidden(), tag + 'Gantt / S-curve / report tabs hidden at 1024, as on the canvas');
  }
  await p.click('.sme .tabstrip .tab:first-child', { force: true }).catch(() => {});
  await p.click('.sme .cvw .node[data-n="DCMA"]', { button: 'right', force: true }); await p.click('.sme .cmenu [data-rev]');
  await p.click('.sme [data-emode="lanes"]'); await p.waitForTimeout(150);
  await p.reload(); await p.waitForSelector('.sme .frame .stop'); await p.waitForTimeout(300);
  const kept = await p.evaluate(() => JSON.parse(localStorage.getItem('solvarium.simple.sample.v1') || 'null'));
  ok(kept && kept.revd && kept.revd.sv.includes('DCMA') && kept.mode.sv === 'lanes' && (await st()).MODE === 'lanes', tag + 'layout kept for the next visit (reviewed marks and Lanes, key solvarium.simple.sample.v1)');
  await p.click('.sme .stop .pchip');
  ok(await p.locator('.sme .projpick [data-sample][aria-pressed="true"]', { hasText: 'Riverside Depot (canvas sample)' }).count() === 1, tag + 'project chip: Riverside Depot (canvas sample) is the open project');
  await p.click('.sme .projpick [data-sreset]'); await p.waitForTimeout(400);
  s = await st();
  ok(s.MODE === 'free' && s.chat === 4 && /Sample reset/.test(await p.textContent('.sme .frame')) && !(JSON.parse(await p.evaluate(() => localStorage.getItem('solvarium.simple.sample.v1') || '{}')).revd || { sv: [] }).sv.includes('DCMA'), tag + 'Reset the sample: back to the canvas (free canvas, 4 chat messages, no reviewed marks)');
  await p.click('.sme .tabstrip [data-home]');
  await p.click('.sme [data-screen="res"]'); await p.waitForTimeout(800);
  ok(await p.locator('.sme-shell').count() === 0 && await p.locator('[data-testid="simple-switch-full"][aria-checked="true"]').count() === 1, tag + 'a New tab page app view (Resources) opens in Full mode');
  await p.keyboard.press('Control+Shift+M'); await p.waitForSelector('.sme .frame .stop', { timeout: 8000 }).catch(() => {});
  ok(await p.locator('.sme-shell').count() === 1, tag + 'Ctrl+Shift+M returns to Simple, still on the sample');
  await p.click('.sme .ebar [data-tog="more"]'); await p.click('.sme [data-host="full"]'); await p.waitForTimeout(1200);
  ok(await p.locator('.sme-shell').count() === 0 && await p.locator('[data-testid^="ws-win-F207"]').count() >= 1, tag + 'More > Open in Full mode: Full with the Pipeline window (F207)');
  const ov2 = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  ok(ov2 <= 0, tag + 'Full: 0 horizontal overflow (' + ov2 + ')');
  ok(await p.locator('[data-testid="simple-switch"]').count() === 1, tag + 'Full: exactly one Simple | Full switch (the app one)');
  await p.click('[data-testid="simple-switch-simple"]'); await p.waitForSelector('.sme .frame .stop', { timeout: 8000 }).catch(() => {});
  await p.click('.sme .stop [data-em="full"]'); await p.waitForTimeout(600);
  ok(await p.locator('.sme-shell').count() === 0, tag + 'the slim bar Simple | Full switch goes to Full');
  await p.click('[data-testid="simple-switch-simple"]'); await p.waitForSelector('.sme .frame .stop', { timeout: 8000 }).catch(() => {});
  await p.click('.sme .stop .pchip'); await p.click('.sme .projpick [data-sleave]'); await p.waitForTimeout(1200);
  const left = await p.evaluate(() => ({ shell: !!document.querySelector('.sme-shell'), hdr: JSON.parse(localStorage.getItem('airl.panels') || localStorage.getItem('airl.ws.panels') || '{}') }));
  ok(!left.shell && await p.locator('[data-testid="simple-switch-full"][aria-checked="true"]').count() === 1, tag + 'Your projects: leaves the sample, Full mode on the Projects page');
  const other = errors.filter(e => !/Failed to load resource/.test(e));
  ok(other.length === 0, tag + '0 page / console errors over the app-only run' + (other.length ? ': ' + other.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}

for (const w of [1440, 1024]) {
  await parity(w);
  if (!ONLY) await appOnly(w);
}
if (!ONLY) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 932 } });
  await quiet(ctx);
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.route('**/api/**', guardRoute);
  await p.goto(APP_URL + '?simple=sample');
  const shown = await p.waitForSelector('.sme .frame .stop', { timeout: 15000 }).then(() => true, () => false);
  ok(shown && errors.length === 0, '[link] ?simple=sample opens the sample in Simple mode from a fresh browser, 0 page errors');
  await ctx.close();
}
await browser.close();
console.log(`\n${passes} pass, ${fails} fail`);
process.exit(fails ? 1 : 0);
