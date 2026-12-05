// Home composer @mentions and attached files in the browser (port of Clausarium 9b446c97). The local desk (/api/agents/cli, /api/fs/*)
// and /api/ai/shell/* are mocked with page.route. Checks: the @ picker lists the granted folder, keys pick a file and walk into a
// folder, the attach button / paste / drop add chips, a file over 2 MB is refused with a note, the turn carries files (base64) and
// mentioned paths, a refused attachment shows the server's message, 0 page errors, no overlap, no sideways scroll at 1440 and 390.
// Needs the dev server on UI_URL (default http://127.0.0.1:34157). Run from app/: node scripts/test-chat-mentions-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://127.0.0.1:34157';
const ME = { plan: 'plus', mode: 'credits', wallet: 'personal', balance: { personal: { balance: 240, starter: 0, monthly: 0, purchased: 240, starterExpiresAt: null }, org: null },
  limits: { dailyCreditMessages: 20, usedToday: 0, compareMax: 3, compareRunsPerDay: 9, compareRunsUsed: 0, models: 'all', fairUse: null }, byok: { status: 'unset', provider: null, hint: null, models: [] } };
const MODELS = [{ id: 'gpt', name: 'GPT-5.5', vendor: 'OpenAI', tier: 'standard', vision: true, cost: 2, locked: false }];
const LIST = { '/w': [{ name: 'docs', dir: true }, { name: 'plan notes.txt', dir: false, size: 10 }, { name: 'site.md', dir: false, size: 10 }], '/w/docs': [{ name: 'spec.md', dir: false, size: 5 }] };
const sse = (frames) => frames.map(([e, d]) => 'event: ' + e + '\ndata: ' + JSON.stringify(d) + '\n\n').join('');

let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) bad++; console.log((c ? '  ok  ' : '  FAIL ') + m); };
const b = await chromium.launch();

async function open(width, height, turn) {
  const ctx = await b.newContext({ viewport: { width, height } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const bodies = [];
  await ctx.route(/\/api\/(agents\/cli|fs\/)/, (route) => {
    const u = new URL(route.request().url()), json = (x) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(x) });
    if (u.pathname === '/api/agents/cli') return json({ clis: [{ id: 'claude', name: 'Claude Code', installed: true, auth: 'ok' }] });
    if (u.pathname === '/api/fs/grants') return json({ grants: [{ path: '/w' }] });
    if (u.pathname === '/api/fs/list') { const p = u.searchParams.get('path'); return LIST[p] ? json({ path: p, root: '/w', entries: LIST[p], more: 0 }) : route.fulfill({ status: 403, contentType: 'application/json', body: '{"error":"no"}' }); }
    return json({});
  });
  await ctx.route('**/api/ai/shell/me', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ME) }));
  await ctx.route('**/api/ai/shell/models*', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MODELS) }));
  await ctx.route('**/api/ai/shell/turn', r => { const body = JSON.parse(r.request().postData() || '{}'); bodies.push(body); return turn(r, body); });
  const pg = await ctx.newPage(), errs = [];
  pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(BASE + '/#tab=home');
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 40000 }).catch(() => {});
  await pg.waitForSelector('[data-testid=home-composer]', { timeout: 20000 });
  await pg.waitForTimeout(600);
  await pg.locator('[data-testid=home-cmp-model]').click();
  await pg.locator('[data-testid=hc-pk-gpt]').click();
  await pg.keyboard.press('Escape');
  await pg.waitForTimeout(400); // the picker hands focus back to its chip first
  return { ctx, pg, errs, bodies };
}
const answer = (r, body) => r.fulfill({ status: 200, contentType: 'text/event-stream', body: sse([['start', { turnId: body.turnId, columns: [{ col: 0, model: 'gpt', name: 'GPT-5.5' }], hold: 2 }],
  ['delta', { col: 0, text: 'Read them.' }], ['done', { col: 0, usage: { inTok: 10, outTok: 5, credits: 1 } }], ['end', { turnId: body.turnId, balance: null }]]) });
const rect = (pg, sel) => pg.locator(sel).first().evaluate(e => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; });
const overlap = (a, c) => a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1;
const value = (pg) => pg.locator('[data-testid=home-cmp-text]').inputValue();
const fileOf = (name, text) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
async function putFile(pg, how, name, text) { // paste or drop a file the way the browser hands it over (a DataTransfer)
  await pg.evaluate(([how, name, text]) => {
    const dt = new DataTransfer(); dt.items.add(new File([text], name, { type: 'text/plain' }));
    if (how === 'paste') document.querySelector('[data-testid=home-cmp-text]').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    else document.querySelector('[data-testid=home-composer]').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, [how, name, text]);
}

for (const [w, h] of [[1440, 900], [390, 844]]) {
  console.log(`\n— ${w}x${h} —`);
  const { ctx, pg, errs, bodies } = await open(w, h, answer);
  const tx = pg.locator('[data-testid=home-cmp-text]');
  await tx.click();
  await tx.pressSequentially('read @si');
  await pg.waitForSelector('[data-testid=home-cmp-mention]', { timeout: 5000 }).catch(() => {});
  const rows = await pg.locator('[data-testid=home-cmp-mention]').allInnerTexts();
  ok(rows.length === 1 && /site\.md/.test(rows[0]), '@si lists site.md from the granted folder (' + rows.length + ' rows)');
  const lb = await rect(pg, '[data-testid=home-cmp-mentions]'), tb = await rect(pg, '[data-testid=home-cmp-text]');
  ok(!overlap(lb, tb) && lb.left >= 0 && lb.right <= w + 1 && lb.top >= 0, `the list sits above the box inside the viewport (${Math.round(lb.top)}..${Math.round(lb.bottom)} vs box ${Math.round(tb.top)})`);
  await pg.keyboard.press('Enter');
  ok(await value(pg) === 'read @/w/site.md ' && await pg.locator('[data-testid=home-cmp-mentions]').count() === 0, 'Enter puts the path in and closes the list: ' + JSON.stringify(await value(pg)));
  await tx.pressSequentially('and @do');
  await pg.waitForSelector('[data-testid=home-cmp-mention]', { timeout: 5000 }).catch(() => {});
  await pg.keyboard.press('Tab');
  await pg.waitForFunction(() => /spec\.md/.test((document.querySelector('[data-testid=home-cmp-mentions]') || {}).innerText || ''), null, { timeout: 5000 }).catch(() => {});
  ok(/@\/w\/docs\/$/.test(await value(pg)) && /spec\.md/.test(await pg.locator('[data-testid=home-cmp-mentions]').innerText()), 'a folder opens in place and lists its files');
  await pg.keyboard.press('Enter');
  ok(await value(pg) === 'read @/w/site.md and @/w/docs/spec.md ', 'the file inside the folder is mentioned');
  await tx.pressSequentially('@zz');
  await pg.waitForSelector('[data-testid=home-cmp-mention-empty]', { timeout: 5000 }).catch(() => {});
  ok(await pg.locator('[data-testid=home-cmp-mention-empty]').count() === 1, 'no match says so');
  await pg.keyboard.press('Escape');
  ok(await pg.locator('[data-testid=home-cmp-mentions]').count() === 0, 'Escape closes the list');
  for (let i = 0; i < 3; i++) await pg.keyboard.press('Backspace');

  await pg.locator('[data-testid=home-cmp-file]').setInputFiles([fileOf('notes.txt', 'crane day 3')]);
  await putFile(pg, 'paste', 'pasted.md', '# pasted');
  await putFile(pg, 'drop', 'dropped.log', 'dropped line');
  await pg.waitForFunction(() => document.querySelectorAll('[data-testid=home-cmp-afile]').length === 3, null, { timeout: 5000 }).catch(() => {});
  const chips = await pg.locator('[data-testid=home-cmp-afile]').allInnerTexts();
  ok(chips.length === 3 && /notes\.txt/.test(chips[0]) && /pasted\.md/.test(chips[1]) && /dropped\.log/.test(chips[2]), 'attach button, paste and drop add three chips: ' + chips.join(' | '));
  await pg.locator('[data-testid=home-cmp-file]').setInputFiles([{ name: 'huge.txt', mimeType: 'text/plain', buffer: Buffer.alloc(2 * 1024 * 1024 + 1, 120) }]);
  await pg.waitForSelector('[data-testid=home-cmp-afile-note]', { timeout: 5000 }).catch(() => {});
  ok(/huge\.txt is larger than 2 MB/.test(await pg.locator('[data-testid=home-cmp-afile-note]').innerText().catch(() => '')) && await pg.locator('[data-testid=home-cmp-afile]').count() === 3, 'a file over 2 MB is refused with a note');
  const cb = await rect(pg, '[data-testid=home-cmp-afile]'), tb2 = await rect(pg, '[data-testid=home-cmp-text]');
  ok(!overlap(cb, tb2), 'the chips do not cover the box');
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2), 'no sideways scroll');
  await pg.locator('[data-testid=home-cmp-afile-remove]').nth(1).click();
  ok(await pg.locator('[data-testid=home-cmp-afile]').count() === 2, 'a chip removes its file');

  await tx.press('Enter');
  await pg.waitForFunction(() => document.querySelectorAll('[data-testid=home-cmp-afile]').length === 0, null, { timeout: 8000 }).catch(() => {});
  const att = (bodies[0] || {}).attachments || [];
  ok(att.length === 4 && att[0].kind === 'file' && att[0].name === 'notes.txt' && Buffer.from(att[0].data, 'base64').toString() === 'crane day 3' && att[1].name === 'dropped.log'
    && att[2].kind === 'path' && att[2].path === '/w/site.md' && att[3].path === '/w/docs/spec.md', 'the turn carries 2 files (base64) and 2 mentioned paths: ' + JSON.stringify(att.map(a => a.kind + ':' + (a.path || a.name))));
  ok(await pg.locator('[data-testid=home-cmp-afile]').count() === 0, 'the chips clear once the turn starts');
  ok(errs.length === 0, '0 page errors' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

{
  console.log('\n— refused attachment —');
  const MSG = 'secret.txt: that path is outside the allowed folders.';
  const { ctx, pg, errs } = await open(1440, 900, (r) => r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: MSG, code: 'attachment_refused', message: MSG, cta: null }) }));
  await pg.locator('[data-testid=home-cmp-text]').fill('read @/x/secret.txt');
  await pg.keyboard.press('Escape');
  await pg.locator('[data-testid=home-cmp-send]').click();
  await pg.waitForSelector('[data-testid=cbill-gate]', { timeout: 5000 }).catch(() => {});
  ok((await pg.locator('[data-testid=cbill-gate]').innerText().catch(() => '')).includes(MSG), 'the server message shows as it is');
  ok(await pg.locator('[data-testid=home-cmp-text]').inputValue() === 'read @/x/secret.txt', 'the draft stays');
  ok(errs.length === 0, '0 page errors' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

{
  console.log('\n— Home CLI: granted folders as extra read folders —');
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  let started = null;
  await ctx.route(/\/api\/(agents\/cli|fs\/)/, (route) => {
    const req = route.request(), u = new URL(req.url()), json = (x) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(x) });
    if (u.pathname === '/api/agents/cli') return json({ clis: [{ id: 'claude', name: 'Claude Code', installed: true, auth: 'ok' }] });
    if (u.pathname === '/api/fs/grants') return json({ grants: [{ path: '/w', ok: true }, { path: '/x', ok: true }] });
    if (u.pathname === '/api/agents/cli/sessions' && req.method() === 'POST') { started = req.postDataJSON(); return json({ session: { sid: 'pty-1', cli: 'claude', name: 'Claude Code', state: 'running', cwd: '/w', rows: 30, cols: 110 } }); }
    if (u.pathname === '/api/agents/cli/sessions') return json({ sessions: started ? [{ sid: 'pty-1', cli: 'claude', name: 'Claude Code', state: 'running', cwd: '/w', rows: 30, cols: 110 }] : [] });
    if (u.pathname.endsWith('/stream')) return route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: 'event: snapshot\ndata: {"data":"ready"}\n\n' });
    return json({ ok: true });
  });
  const pg = await ctx.newPage(), errs = [];
  pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(BASE + '/#tab=home');
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 40000 }).catch(() => {});
  await pg.waitForSelector('[data-testid=home-mode-cli]', { timeout: 20000 });
  await pg.locator('[data-testid=home-mode-cli]').click();
  await pg.waitForFunction(() => document.querySelectorAll('[data-testid=hct-cwd] option').length === 3, null, { timeout: 10000 }).catch(() => {});
  await pg.locator('[data-testid=hct-cwd]').selectOption('/w');
  await pg.locator('[data-testid=hct-new]').click();
  await pg.waitForTimeout(500);
  ok(started && started.cwd === '/w' && JSON.stringify(started.addDirs) === '["/x"]', 'the session starts in /w with /x as an extra read folder: ' + JSON.stringify(started && { cwd: started.cwd, addDirs: started.addDirs }));
  ok(errs.length === 0, '0 page errors' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

await b.close();
console.log(`\n${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
