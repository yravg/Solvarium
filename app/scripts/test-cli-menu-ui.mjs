// Clickable TUI menu in Home CLI Terminal. Stub PTY: the page's /api/agents/cli stream prints a menu,
// a click must POST the digit (numbered) or Down+Enter (unnumbered). Needs the dev server on UI_URL
// (default http://127.0.0.1:34121). Run from app/: node scripts/test-cli-menu-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://127.0.0.1:34121';
const NUMBERED = 'Do you want to proceed?\r\n❯ 1. Yes\r\n  2. Yes, and don\'t ask again\r\n  3. No\r\nEsc to cancel\r\n';
const TRUST = 'Quick safety check\r\n\r\n❯ No, exit\r\n  Yes, I trust this folder\r\n\r\nEnter to confirm · Esc to cancel\r\n';
const SESSION = { sid: 'menu-1', cli: 'claude', name: 'Claude Code', state: 'running', cwd: '/tmp/demo-project', mcp: false, rows: 30, cols: 110 };

let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) bad++; console.log((c ? '  ok  ' : '  FAIL ') + m); };

const b = await chromium.launch();

async function open(width, height, menuText) {
  const sent = [];
  let started = false;
  const ctx = await b.newContext({ viewport: { width, height } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  await ctx.route(/\/api\/(agents\/cli|fs\/grants)/, async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path === '/api/agents/cli' && req.method() === 'GET') return json({ clis: [{ id: 'claude', name: 'Claude Code', installed: true, auth: 'ok' }] });
    if (path === '/api/agents/cli/mcp') return json({ tools: 0, version: '0' });
    if (path === '/api/fs/grants') return json({ grants: [] });
    if (path === '/api/agents/cli/sessions' && req.method() === 'GET') return json({ sessions: started ? [SESSION] : [] });
    if (path === '/api/agents/cli/sessions' && req.method() === 'POST') { started = true; return json({ session: SESSION }); }
    if (path.endsWith('/resize')) return json({ ok: true });
    if (path.endsWith('/input') && req.method() === 'POST') {
      let data = '';
      try { data = req.postDataJSON().data; } catch { data = ''; }
      sent.push(data);
      return json({ ok: true });
    }
    if (path.endsWith('/stream')) {
      const body = 'event: snapshot\ndata: ' + JSON.stringify({ data: menuText }) + '\n\n';
      return route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' }, body });
    }
    if (path.endsWith('/menu-1') && req.method() === 'DELETE') { started = false; return json({ ok: true }); }
    return json({ ok: true });
  });
  const pg = await ctx.newPage();
  const errs = [];
  pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(BASE + '/#tab=home');
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 40000 }).catch(() => {});
  await pg.waitForSelector('[data-testid=home-mode-cli]', { timeout: 20000 });
  await pg.locator('[data-testid=home-mode-cli]').click();
  await pg.waitForSelector('[data-testid=hct-new]:not([disabled])', { timeout: 10000 });
  await pg.locator('[data-testid=hct-new]').click();
  await pg.waitForSelector('[data-testid=hct-menu-opt]', { timeout: 10000 });
  return { ctx, pg, errs, sent };
}

function boxesOverlap(a, b) {
  return a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
}

async function layout(pg) {
  return pg.evaluate(() => {
    const opts = [...document.querySelectorAll('[data-testid=hct-menu-opt]')].map(e => {
      const r = e.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height };
    });
    const screen = document.querySelector('[data-testid=hct-screen]').getBoundingClientRect();
    const input = document.querySelector('[data-testid=hct-line]').getBoundingClientRect();
    return { opts, screen: { top: screen.top, bottom: screen.bottom, left: screen.left, right: screen.right }, input: { top: input.top, bottom: input.bottom, left: input.left, right: input.right }, sw: document.documentElement.scrollWidth, iw: innerWidth };
  });
}

for (const [w, h] of [[1440, 900], [390, 844]]) {
  console.log('-- numbered menu ' + w + 'x' + h);
  const { ctx, pg, errs, sent } = await open(w, h, NUMBERED);
  const count = await pg.locator('[data-testid=hct-menu-opt]').count();
  ok(count === 3, 'three numbered options are buttons (' + count + ')');
  ok(await pg.locator('[data-testid=hct-menu-opt].is-menu-selected').count() === 1, 'the current option is marked');
  await pg.locator('[data-testid=hct-menu-opt]', { hasText: "don't ask again" }).click();
  for (let i = 0; i < 30 && sent.length < 1; i += 1) await pg.waitForTimeout(50);
  ok(sent.length === 1 && sent[0] === '2', 'clicking option 2 sends the digit 2 (' + JSON.stringify(sent) + ')');
  if (w === 1440) {
    await pg.locator('[data-testid=hct-line]').press('ArrowDown');
    for (let i = 0; i < 20 && sent.length < 2; i += 1) await pg.waitForTimeout(50);
    ok(sent[1] === '\u001b[B', 'ArrowDown on an empty line forwards Down to the pty (' + JSON.stringify(sent) + ')');
  }
  const L = await layout(pg);
  let hit = false;
  for (let i = 0; i < L.opts.length; i += 1) for (let j = i + 1; j < L.opts.length; j += 1) if (boxesOverlap(L.opts[i], L.opts[j])) hit = true;
  ok(!hit && L.opts.every(r => r.h > 8 && r.w > 8), 'menu options do not overlap');
  ok(!boxesOverlap(L.screen, L.input), 'the screen and the input do not overlap');
  ok(L.sw <= L.iw + 2, 'no sideways scroll (scrollWidth ' + L.sw + ' <= ' + L.iw + ' + 2)');
  ok(errs.length === 0, '0 page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}

console.log('-- trust menu 1440x900');
{
  const { ctx, pg, errs, sent } = await open(1440, 900, TRUST);
  ok(await pg.locator('[data-testid=hct-menu-opt]').count() === 2, 'the trust menu has two options');
  await pg.locator('[data-testid=hct-menu-opt]', { hasText: 'Yes, I trust this folder' }).click();
  for (let i = 0; i < 40 && sent.length < 2; i += 1) await pg.waitForTimeout(50);
  ok(sent[0] === '\u001b[B' && sent[1] === '\r', 'clicking the option below sends Down then Enter (' + JSON.stringify(sent) + ')');
  ok(errs.length === 0, '0 page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}

await b.close();
console.log(n - bad + '/' + n + ' ok');
process.exit(bad ? 1 : 0);
