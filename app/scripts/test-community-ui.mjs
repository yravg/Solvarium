// Playwright walk of the Community windows (COM-002, COM-004, COM-006). Pass 1 routes /api/community/* to the real community service
// (scripts/lib-community-server.mjs: server/community.mjs on a throwaway SQLite database, seeded through its API) with R. Dewi's session, and
// checks every write on the server; the moderation pass signs in as S. Tan (staff); pass 2 has no server (the dev server answers /api with
// the page), so the windows read the seeded copy and refuse writes; pass 3 is a 360 px window.
// Usage: node node_modules/vite/bin/vite.js --port 34161 --strictPort --host 127.0.0.1 & UI_URL=http://127.0.0.1:34161 node scripts/test-community-ui.mjs
import { chromium } from 'playwright';
import { communityServer } from './lib-community-server.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const sel = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();

const srv = await communityServer();
const I = srv.ids, get = async (path, who = 'u-rd') => (await srv.call('GET', '/api/community' + path, null, srv.sessions[who])).body;

async function boot({ who = null, width = 1500, height = 1000 }) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* blocked storage */ } });
  await ctx.route('**/api/auth/me', route => route.fulfill({ status: 404, body: '' }));
  if (who) {
    await ctx.route('**/api/community/**', async (route) => {
      const req = route.request(), u = new URL(req.url());
      const res = await fetch(srv.url + u.pathname + u.search, { method: req.method(), body: req.postData() || undefined,
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + srv.sessions[who] } });
      await route.fulfill({ status: res.status, contentType: res.headers.get('content-type') || 'application/json', body: await res.text() });
    });
  }
  const pg = await ctx.newPage();
  const errors = [];
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('dialog', d => d.accept('Same question as an older post'));
  await pg.goto(BASE);
  await pg.waitForSelector('.gtop', { timeout: 60000 });
  if (await pg.locator(sel('login-gate')).count()) await pg.locator(sel('login-cancel')).evaluate(el => el.click());
  const open = (id, props) => pg.evaluate(([i, p]) => window.__wsApp.wsOpen(i, p), [id, props || null]);
  const text = async (id) => (await pg.innerText(sel(id))).replace(/\s+/g, ' ').trim();
  const has = async (id) => (await pg.locator(sel(id)).count()) > 0;
  return { ctx, pg, errors, open, text, has };
}

// ---------------- pass 1: a server ----------------
{
  console.log('pass 1: the channel page on a server');
  const { ctx, pg, errors, open, text, has } = await boot({ who: 'u-rd' });
  await open('F174');
  await pg.waitForSelector(sel('cm-list'), { timeout: 30000 });
  ok(!(await has('cm-mode')), 'a server: no offline banner');
  ok((await pg.locator(sel('cm-side') + ' .cm-grp-head').count()) === 4, 'four channel groups');
  await pg.click(sel('cm-look'));
  await pg.click(sel('cm-look-B6'));
  ok((await pg.getAttribute(sel('cm-page'), 'data-cdir')) === 'poster' && /--accent/.test(await pg.getAttribute(sel('cm-page'), 'style')), 'the Style picker puts B6 Poster on the page');
  ok(/B6/.test(await pg.evaluate(() => localStorage.getItem('solvarium.community.look.v1'))), 'the look is kept in this browser');
  await pg.click(sel('cm-look-classic'));
  await pg.keyboard.press('Escape');
  ok(!(await pg.getAttribute(sel('cm-page'), 'data-cstyle')), 'Classic sets nothing on the page');
  ok((await pg.getAttribute(sel('cm-ch-all'), 'aria-current')) === 'page', 'All channels is the current one');
  await pg.click(sel('cm-ch-cpm-qa'));
  await pg.waitForFunction(() => /CPM and scheduling/.test(document.querySelector('[data-testid="cm-title"]').textContent));
  ok((await pg.getAttribute(sel('cm-ch-cpm-qa'), 'aria-current')) === 'page', 'the picked channel is aria-current');
  ok((await pg.locator(sel('cm-page') + ' [role="tab"]').count()) === 6 && (await pg.getAttribute(sel('cm-tab-all'), 'aria-selected')) === 'true', 'six status tabs, All selected');
  await pg.waitForSelector(sel('cm-post-' + I.p1));
  const row = await text('cm-post-' + I.p1);
  ok(/Total float goes negative/.test(row) && /3 replies/.test(row) && /repro pack · \d+ activities/.test(row) && /Solvarium team replied/.test(row), 'the row: title, replies, repro chip, staff replied: ' + row);
  ok(/cm=/.test(await pg.evaluate(() => location.hash)), 'the channel is in the link (cm=)');

  await pg.fill(sel('cm-q'), 'FNLT');
  await pg.press(sel('cm-q'), 'Enter');
  await pg.waitForSelector(sel('cm-matching'));
  await pg.waitForFunction(id => {
    const posts = document.querySelectorAll('[data-testid^="cm-post-"]');
    return posts.length === 1 && posts[0].getAttribute('data-testid') === 'cm-post-' + id;
  }, I.p1);
  ok((await pg.locator('[data-testid^="cm-post-"]').count()) === 1, 'Enter applies the search: one post matches FNLT');
  await pg.fill(sel('cm-q'), 'zzzz-nothing');
  await pg.press(sel('cm-q'), 'Enter');
  await pg.waitForSelector(sel('cm-empty'));
  ok(/No posts match your search/.test(await text('cm-empty')), 'the empty state');
  await pg.click(sel('cm-clear-filters'));
  await pg.waitForSelector(sel('cm-post-' + I.p1));
  ok(!(await has('cm-matching')), 'Clear filters brings the list back');

  await pg.click(sel('cm-follow'));
  await pg.waitForFunction(() => document.querySelector('[data-testid="cm-follow"]').getAttribute('aria-pressed') === 'true');
  ok(/Following/.test(await text('cm-follow')), 'Follow: aria-pressed and Following');
  await pg.focus(sel('cm-tab-all'));
  await pg.keyboard.press('ArrowRight');
  ok((await pg.getAttribute(sel('cm-tab-planned'), 'aria-selected')) === 'true', 'ArrowRight moves to the next status tab');
  await pg.click(sel('cm-tab-all'));

  console.log('pass 1: the post');
  await pg.click(sel('cm-post-' + I.p1));
  await pg.waitForSelector(sel('cm-post-title'));
  const hash = (await text('cm-hash')).replace(/\s/g, '');
  ok(hash.length >= 12 && srv.pack.resultHash.replace(/\s/g, '').startsWith(hash.slice(0, 12)), 'the repro pack shows the result hash of the posted pack: ' + hash);
  await pg.click(sel('cm-sandbox'));
  await pg.waitForSelector(sel('cm-sandbox-msg'), { timeout: 30000 });
  ok(/same hash/i.test(await text('cm-sandbox-msg')), 'Open in my sandbox solves the pack here and gets the same hash: ' + await text('cm-sandbox-msg'));
  await pg.click(sel('cm-same'));
  await pg.waitForFunction(() => document.querySelector('[data-testid="cm-same"]').getAttribute('aria-pressed') === 'true');
  ok(/· 4/.test(await text('cm-same')), 'I see this too counts me (3 to 4)');
  await pg.click(sel('cm-emo-add'));
  await pg.click(sel('cm-emo-pick-party'));
  await pg.waitForSelector(sel('cm-emo-party') + '[aria-pressed="true"]');
  ok(/1/.test(await text('cm-emo-party')) && (await get('/posts/' + I.p1)).post.reactions.party === 1, 'an emoji reaction from the picker reaches the server');
  await pg.click(sel('cm-emo-party'));
  await pg.waitForFunction(() => !document.querySelector('[data-testid="cm-emo-party"]'));
  ok(!(await get('/posts/' + I.p1)).post.reactions.party, 'pressing the emoji again takes it back');
  await pg.click(sel('cm-answer-' + I.c1));
  await pg.waitForSelector(sel('cm-reply-' + I.c1) + ' ' + sel('cm-accepted'));
  ok(/S\. Tan/.test(await text('cm-answer-by')), 'Mark as answer: the accepted chip and the Status card name the answer');
  await pg.click(sel('cm-helpful-' + I.c2));
  await pg.waitForFunction((id) => /· 5/.test(document.querySelector('[data-testid="cm-helpful-' + id + '"]').textContent), I.c2);
  ok(true, 'Helpful counts up');
  await pg.fill(sel('cm-reply-text'), 'Same on the day grid here.');
  await pg.click(sel('cm-send'));
  await pg.waitForFunction(() => /4 replies/.test(document.querySelector('[data-testid="cm-replies-h"]').textContent));
  ok((await get('/posts/' + I.p1)).comments.some(c => /Same on the day grid here\./.test(c.body)), 'Post reply reaches the server');
  await pg.click(sel('cm-report'));
  await pg.waitForSelector(sel('app-dialog-input'));
  await pg.fill(sel('app-dialog-input'), 'Same question as an older post');
  await pg.click(sel('app-dialog-confirm'));
  await pg.waitForTimeout(300);
  ok((await get('/mod/reports', 'u-st')).reports.some(r => String(r.postId) === I.p1 && /older post/.test(r.reason)), 'Report sends the reason');

  console.log('pass 1: the composer');
  await open('F176', { channel: 'cpm-qa' });
  await pg.waitForSelector(sel('cm-compose'));
  ok((await pg.locator(sel('cm-type-calc')).isChecked()) && (await pg.getAttribute(sel('cm-pack-on'), 'aria-checked')) === 'true', 'a CPM channel starts a calculation question with the pack on');
  await pg.fill(sel('cm-title-in'), 'Negative float after an FNLT on a milestone');
  await pg.waitForSelector(sel('cm-dupes'));
  ok(/answered/.test(await text('cm-dupes')), 'Maybe already answered lists the answered thread');
  await pg.click(sel('cm-opt-names'));
  await pg.waitForSelector(sel('cm-warn'));
  ok((await pg.getAttribute(sel('cm-warn'), 'role')) === 'alert', 'names off: the role=alert warning');
  await pg.click(sel('cm-opt-names'));
  ok(!(await has('cm-warn')), 'names back on: no warning');
  ok(/\bA\d+ \d+ d\b/.test(await text('cm-preview')), 'the preview shows replaced names: ' + (await text('cm-preview')).slice(0, 80));
  await pg.click(sel('cm-save-draft'));
  await pg.waitForSelector(sel('cm-drafts'));
  ok(true, 'Save draft lists the draft on this computer');
  await pg.fill(sel('cm-body'), 'TF is -4 d on three activities. I expected 0.');
  await pg.click(sel('cm-post'));
  await pg.waitForFunction(() => { const h = document.querySelector('[data-testid="cm-post-title"]'); return h && /Negative float after an FNLT/.test(h.textContent); }, null, { timeout: 15000 });
  const np = (await get('/posts?channel=cpm&limit=50')).posts.find(p => p.title === 'Negative float after an FNLT on a milestone');
  const npFull = np && (await get('/posts/' + np.id)).post;
  ok(npFull && npFull.reproPack && npFull.reproPack.resultHash && /engine/i.test(npFull.body), 'Post sends the pack and the calc stamp line, and opens the new thread');

  console.log('pass 1: installable posts and the listing thread (COM-006)');
  await open('F175', { id: I.p12 });
  await pg.waitForSelector(sel('cm-install'));
  ok(await pg.locator(sel('cm-inst-go')).isDisabled(), 'Install stays off until the consent box');
  await pg.check(sel('cm-inst-ok'));
  await pg.click(sel('cm-inst-go'));
  await pg.waitForFunction(() => /Installed/.test(document.querySelector('[data-testid="cm-inst-go"]').textContent), null, { timeout: 15000 });
  ok(true, 'the layout installs through the app layout import');
  await open('F175', { id: I.p13 });
  await pg.waitForFunction(() => /Three-week look-ahead/.test((document.querySelector('[data-testid="cm-install"]') || {}).textContent || ''));
  await pg.check(sel('cm-inst-ok'));
  await pg.click(sel('cm-inst-go'));
  await pg.waitForFunction(() => /Installed/.test(document.querySelector('[data-testid="cm-inst-go"]').textContent), null, { timeout: 15000 });
  ok(true, 'the .solx installs into the local registry');
  await open('F175', { listing: 'acme.lookahead' });
  await pg.waitForFunction(() => /look-ahead/i.test((document.querySelector('[data-testid="cm-post-title"]') || {}).textContent || ''));
  ok(true, 'a listing opens its thread (the Discussion tab)');
  await open('F175', { listing: 'acme.other', name: 'Other pack' });
  await pg.waitForSelector(sel('cm-listing-none'));
  await pg.click(sel('cm-start-discussion'));
  await pg.waitForFunction(() => (document.querySelector('[data-testid="cm-title-in"]') || {}).value === 'Other pack');
  ok((await pg.inputValue(sel('cm-channel'))) === 'showcase' && (await pg.locator(sel('cm-type-discussion')).isChecked()), 'a listing with no thread starts a Showcase discussion');
  await pg.fill(sel('cm-body'), 'Questions about this pack go here.');
  await pg.click(sel('cm-post'));
  await pg.waitForFunction(() => /Other pack/.test((document.querySelector('[data-testid="cm-post-title"]') || {}).textContent || ''), null, { timeout: 15000 });
  ok((await get('/posts?listing=acme.other')).posts.length === 1, 'the new thread carries the listing key');
  await open('F175', { listing: 'acme.other' });
  await pg.waitForFunction(() => /Other pack/.test((document.querySelector('[data-testid="cm-post-title"]') || {}).textContent || ''));
  ok(true, 'the listing now opens that thread');

  console.log('pass 1: Ask the community (COM-004)');
  // a fresh browser opens no schedule any more; F10 needs one for its Ask button
  await pg.evaluate(async () => { const m = await import('/src/projects/demo.ts'); await m.openDemoProject(window.__wsApp); });
  if (await has('login-gate')) await pg.locator(sel('login-cancel')).evaluate(el => el.click());
  await pg.waitForTimeout(5000); // the demo load settles the workspace and closes windows opened before it
  await open('F10');
  await pg.waitForSelector(sel('ask-calc'), { timeout: 30000 });
  await pg.locator(sel('ask-calc')).evaluate(el => el.click()); // F10 may sit under the floating community windows
  await pg.waitForFunction(() => /calc log/.test((document.querySelector('[data-testid="cm-from"]') || {}).textContent || ''), null, { timeout: 15000 });
  ok((await pg.inputValue(sel('cm-channel'))) === 'cpm-qa' && /^Calc log/.test(await pg.inputValue(sel('cm-title-in'))) && (await pg.getAttribute(sel('cm-pack-on'), 'aria-checked')) === 'true',
    'from the calc log: CPM Q&A, a calc-log title, the pack on');
  ok(/Opened from the calc log/.test(await text('cm-lead')), 'the lead names where it was opened from');
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'valid' }));
  await pg.waitForSelector(sel('ask-dcma'), { timeout: 30000 });
  await pg.locator(sel('ask-dcma')).evaluate(el => el.click());
  await pg.waitForFunction(() => /health check/.test((document.querySelector('[data-testid="cm-title-in"]') || {}).value || ''), null, { timeout: 15000 });
  ok(/DCMA result/.test(await text('cm-from')), 'from the DCMA result: the composer opens with the health check question');

  ok(!errors.length, 'no page errors: ' + errors.slice(0, 3).join(' | '));
  await ctx.close();
}

// ---------------- pass 1: moderation as staff ----------------
{
  console.log('pass 1: moderation (S. Tan, staff)');
  const { ctx, pg, errors, open } = await boot({ who: 'u-st' });
  await pg.evaluate(() => { window.__wsApp.wsRole = () => 'admin'; }); // F177 is admin only; the server checks staff again
  await open('F177');
  await pg.waitForSelector(sel('cm-mod-' + I.p2));
  await pg.click(sel('cm-lock-' + I.p2));
  await pg.waitForSelector(sel('cm-mod-msg'));
  ok((await get('/posts/' + I.p2, 'u-st')).post.locked, 'Lock reaches the server');
  await pg.click(sel('cm-hide-' + I.p2));
  await pg.waitForFunction((id) => /Show again/.test(document.querySelector('[data-testid="cm-hide-' + id + '"]').textContent), I.p2);
  ok((await get('/posts/' + I.p2, 'u-st')).post.hidden, 'Hide reaches the server and the row stays to Show it again');
  ok(!errors.length, 'no page errors: ' + errors.slice(0, 3).join(' | '));
  await ctx.close();
}

// ---------------- pass 2: no server ----------------
{
  console.log('pass 2: offline (no community service)');
  const { ctx, pg, errors, open, text, has } = await boot({});
  await open('F174');
  await pg.waitForSelector(sel('cm-mode'), { timeout: 30000 });
  ok(/cached copy/.test(await text('cm-mode')), 'the offline banner');
  await pg.waitForSelector(sel('cm-post-p1'));
  ok(true, 'the seeded community lists');
  await pg.click(sel('cm-ch-cpm-qa'));
  await pg.click(sel('cm-follow'));
  await pg.waitForTimeout(400);
  ok((await pg.getAttribute(sel('cm-follow'), 'aria-pressed')) === 'false', 'Follow without a server changes nothing');
  await open('F176', { channel: 'feature-requests' });
  await pg.waitForSelector(sel('cm-compose'));
  ok(await pg.locator(sel('cm-type-feature')).isChecked(), 'Feature requests starts a feature request');
  await pg.fill(sel('cm-title-in'), 'Offline idea');
  await pg.fill(sel('cm-body'), 'Text.');
  await pg.click(sel('cm-post'));
  await pg.waitForSelector(sel('cm-msg'));
  ok(/needs a Solvarium server/.test(await text('cm-msg')), 'Post offline says it needs a server and keeps the form');
  await open('F175', { id: 'p1' });
  await pg.waitForSelector(sel('cm-post-title'));
  ok(/c41f 9a02 77be/.test(await text('cm-hash')) && /TF -32 h/.test(await text('cm-engines')), 'the seeded pack: its hash and the same pack on other engines');
  ok(!errors.length, 'no page errors: ' + errors.slice(0, 3).join(' | '));
  await ctx.close();
}

// ---------------- pass 3: 360 px ----------------
{
  console.log('pass 3: 360 px');
  const { ctx, pg, errors, open, has } = await boot({ who: 'u-rd', width: 360, height: 740 });
  await open('F174');
  await pg.waitForSelector(sel('cm-post-' + I.p1), { timeout: 30000 });
  const over = await pg.evaluate(() => { const e = document.querySelector('[data-testid="cm-page"]'); return e ? e.scrollWidth - e.clientWidth : -1; });
  ok(over >= 0 && over <= 1, 'the channel page has no horizontal scroll at 360 px (' + over + ')');
  ok(await has('cm-side'), 'the sidebar stays reachable');
  ok(!errors.length, 'no page errors: ' + errors.slice(0, 3).join(' | '));
  await ctx.close();
}

await browser.close();
await srv.close();
console.log(fails ? fails + ' failed' : 'test-community-ui: all passed');
process.exit(fails ? 1 : 0);
