// Playwright E2E UI test for Warp #3 Live Collab in Coordinate & PlannerDesk (Item 188).
// Runs against the production bundle (app/dist) with a real local HTTP + SSE collab test server.
// Usage: node scripts/test-simple-collab-ui.mjs
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

function createTestServer() {
  const state = {
    hosted: false,
    orgId: 7,
    lastStreamProject: 'schedule',
    me: { id: 1, name: 'Ana Planner', email: 'ana@example.com' },
    members: [
      { id: 1, email: 'ana@example.com', name: 'Ana Planner', role: 'owner', active: true },
      { id: 2, email: 'elena@example.com', name: 'Elena Lead', role: 'editor', active: true },
    ],
    present: [
      { userId: 1, name: 'Ana Planner', focus: 'schedule' },
      { userId: 2, name: 'Elena Lead', focus: 'activity:A1' },
    ],
    comments: [
      {
        id: 101,
        project: 'schedule',
        target: 'thread:clash-Zone_1-A1-A2',
        parentId: null,
        author: 'Elena Lead',
        userId: 2,
        body: '@ana please confirm Zone 1 handover sequence',
        mentions: [1],
        at: '2026-12-28T09:15:00.000Z',
      },
    ],
    records: new Map(),
    streams: new Set(),
    nextCommentId: 102,
  };

  const pushSse = (event, data) => {
    const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of [...state.streams]) {
      try { res.write(frame); } catch { state.streams.delete(res); }
    }
  };

  const readBody = (req) => new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch { resolve({}); }
    });
  });

  const json = (res, status, obj) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(obj));
  };

  const serveStatic = (req, res, pathname) => {
    let rel = pathname === '/' || pathname === '/demo' || pathname.startsWith('/demo/') ? '/index.html' : pathname;
    let filePath = path.join(DIST_DIR, rel);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(DIST_DIR, 'index.html');
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  };

  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    const p = u.pathname;

    if (!p.startsWith('/api/') && p !== '/healthz') {
      serveStatic(req, res, p);
      return;
    }

    if (p === '/api/healthz' || p === '/healthz') {
      return json(res, 200, { ok: true, mode: state.hosted ? 'hosted' : 'standalone' });
    }

    if (!state.hosted) {
      if (p === '/api/auth/me') return json(res, 200, { signedIn: false });
      return json(res, 200, { ok: true, rows: [], items: [], alerts: [] });
    }

    if (p === '/api/auth/me') {
      return json(res, 200, {
        signedIn: true,
        user: state.me,
        orgs: [{ id: state.orgId, name: 'Warp3 Site Org', role: 'owner' }],
      });
    }

    const orgPrefix = `/api/orgs/${state.orgId}`;
    if (p === `${orgPrefix}/members` && req.method === 'GET') {
      return json(res, 200, { members: state.members });
    }
    if (p === `${orgPrefix}/stream` && req.method === 'GET') {
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      });
      const proj = u.searchParams.get('project') || 'schedule';
      state.lastStreamProject = proj;
      res.write(`event: hello\ndata: ${JSON.stringify({ userId: state.me.id, org: state.orgId, project: proj })}\n\n`);
      res.write(`event: presence\ndata: ${JSON.stringify({ project: proj, present: state.present })}\n\n`);
      state.streams.add(res);
      req.on('close', () => state.streams.delete(res));
      return;
    }
    if (p === `${orgPrefix}/presence` && req.method === 'POST') {
      const body = await readBody(req);
      state.present = [
        { userId: state.me.id, name: state.me.name, focus: body.focus || null },
        ...state.present.filter((x) => x.userId !== state.me.id),
      ];
      return json(res, 200, { present: state.present });
    }
    if (p === `${orgPrefix}/feed` && req.method === 'GET') {
      const items = state.comments.map((c) => ({
        kind: 'comment',
        id: c.id,
        at: c.at,
        who: c.author,
        text: c.body,
        target: c.target,
        mentionsYou: (c.mentions || []).includes(state.me.id),
      }));
      return json(res, 200, { items });
    }
    if (p === `${orgPrefix}/comments` && req.method === 'GET') {
      const target = u.searchParams.get('target');
      const rows = target ? state.comments.filter((c) => c.target === target) : state.comments;
      return json(res, 200, { comments: rows });
    }
    if (p === `${orgPrefix}/comments` && req.method === 'POST') {
      const body = await readBody(req);
      const created = {
        id: state.nextCommentId++,
        project: body.project || state.lastStreamProject,
        target: body.target || 'schedule',
        parentId: body.parentId ?? null,
        author: state.me.name,
        userId: state.me.id,
        body: String(body.body || ''),
        mentions: /@elena/i.test(String(body.body || '')) ? [2] : [],
        at: new Date().toISOString(),
      };
      state.comments.push(created);
      pushSse('comment', { project: created.project, target: created.target, id: created.id });
      return json(res, 200, created);
    }
    const delMatch = p.match(new RegExp(`^${orgPrefix}/comments/(\\d+)$`));
    if (delMatch && req.method === 'DELETE') {
      const id = Number(delMatch[1]);
      state.comments = state.comments.filter((c) => c.id !== id && c.parentId !== id);
      return json(res, 200, { removed: true });
    }
    const recListMatch = p.match(new RegExp(`^${orgPrefix}/records/(\\w+)$`));
    if (recListMatch && req.method === 'GET') {
      const kind = recListMatch[1];
      const out = [];
      for (const [k, v] of state.records.entries()) {
        if (k.startsWith(kind + '/')) out.push(v);
      }
      return json(res, 200, out);
    }
    const recMatch = p.match(new RegExp(`^${orgPrefix}/records/(\\w+)/(.+)$`));
    if (recMatch) {
      const kind = recMatch[1];
      const id = decodeURIComponent(recMatch[2]);
      const key = `${kind}/${id}`;
      if (req.method === 'GET') {
        const hit = state.records.get(key);
        if (hit) return json(res, 200, hit);
        if (u.searchParams.get('optional') === '1') {
          return json(res, 200, { kind, id, project: null, data: null, updatedBy: null, updatedAt: null, missing: true });
        }
        return json(res, 404, { error: 'Not found.' });
      }
      if (req.method === 'PUT') {
        const body = await readBody(req);
        const rec = {
          kind,
          id,
          project: body.project || null,
          data: body.data,
          updatedBy: state.me.id,
          updatedAt: new Date().toISOString(),
        };
        state.records.set(key, rec);
        return json(res, 200, rec);
      }
    }
    return json(res, 200, { ok: true, rows: [], items: [], alerts: [], plan: { tier: 'pro' } });
  });

  return { server, state, pushSse };
}

async function enterSimpleMode(page) {
  await page.waitForSelector('[data-testid="simple-real"], [data-testid="simple-switch-simple"]', { timeout: 15000 });
  const inSimple = await page.getByTestId('simple-real').isVisible().catch(() => false);
  if (!inSimple) {
    await page.getByTestId('simple-switch-simple').first().click();
    await page.getByTestId('simple-real').waitFor({ timeout: 10000 });
  }
  await page.getByTestId('desk-rail-inbox').waitFor({ timeout: 10000 });
}

async function assertNoOverlap(page, selectors) {
  const boxes = [];
  for (const sel of selectors) {
    const loc = page.locator(sel).first();
    if (await loc.isVisible().catch(() => false)) {
      const box = await loc.boundingBox();
      if (box && box.width > 0 && box.height > 0) boxes.push({ sel, ...box });
    }
  }
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      const overlap = a.x < b.x + b.width - 1 && a.x + a.width > b.x + 1 && a.y < b.y + b.height - 1 && a.y + a.height > b.y + 1;
      assert.equal(overlap, false, `Overlap detected between ${a.sel} and ${b.sel}`);
    }
  }
}

assert.ok(fs.existsSync(path.join(DIST_DIR, 'index.html')), 'Run npm run build first so app/dist exists');

const { server, state, pushSse } = createTestServer();
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const origin = `http://127.0.0.1:${port}`;

const browser = await chromium.launch();
try {
  // =========================================================================
  // SCENARIO A: Standalone / Demo mode (graceful degradation + local reload persistence)
  // =========================================================================
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(12000);
    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });

    await page.addInitScript(() => {
      localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false, checklistMinimized: true }));
    });

    await page.goto(`${origin}/demo`);
    await enterSimpleMode(page);
    assert.equal(await page.getByTestId('collab-presence-bar').count(), 0, 'Standalone mode must not show hosted presence bar');

    // 1. Inbox persistent triage across reload
    await page.getByTestId('desk-rail-inbox').click();
    await page.getByTestId('collab-inbox').waitFor();
    await page.getByTestId('desk-item').first().waitFor();
    const initialCount = await page.getByTestId('desk-item').count();
    assert.ok(initialCount > 0, 'Inbox should have open items');
    await page.getByRole('button', { name: 'Mark reviewed', exact: true }).first().click();
    assert.equal(await page.getByTestId('desk-item').count(), initialCount - 1);
    await page.getByRole('button', { name: 'Reviewed (1)', exact: true }).waitFor();

    // 2. Coordinate decision persistence & local comments across Back and Reload
    await page.getByTestId('desk-rail-coord').click();
    await page.getByTestId('coordination').waitFor();
    await page.getByTestId('coord-record-decision').waitFor();

    await page.getByTestId('coord-comments-toggle').click();
    await page.getByTestId('coord-comments-panel').waitFor();
    await page.getByTestId('coord-comment-input').fill('Confirm utility crossing with @elena');
    await page.getByTestId('coord-comment-post').click();
    await page.getByTestId('coord-comment-1').waitFor();
    await page.getByTestId('coord-comment-reply-1').click();
    await page.getByTestId('coord-comment-input').fill('Acknowledged for Tuesday shift');
    await page.getByTestId('coord-comment-post').click();
    await page.getByTestId('coord-comment-2').waitFor();

    await page.getByTestId('coord-decision-note').fill('Hold civil handover 2 days pending permit');
    await page.getByTestId('coord-record-decision').click();
    await page.getByTestId('coord-decision-item').first().waitFor();
    assert.equal(await page.getByTestId('coord-decision-item').count(), 1);

    // Navigate back to Work Area and verify decision survives
    await page.getByTestId('coordination').getByRole('button', { name: 'Back', exact: true }).click();
    await page.getByTestId('desk-rail-coord').click();
    await page.getByTestId('coord-decisions-toggle').click();
    await page.getByTestId('coord-decision-item').first().waitFor();
    assert.ok((await page.getByTestId('coord-decision-item').first().innerText()).includes('Hold civil handover 2 days pending permit'));

    // Full page RELOAD — verify Inbox reviewed state, Coordinate decisions, and comment thread all survive!
    await page.reload();
    await enterSimpleMode(page);

    await page.getByTestId('desk-rail-inbox').click();
    await page.getByTestId('collab-inbox').waitFor();
    assert.equal(await page.getByTestId('desk-item').count(), initialCount - 1, 'Open inbox count should stay reduced after reload');
    await page.getByRole('button', { name: 'Reviewed (1)', exact: true }).click();
    assert.equal(await page.getByTestId('desk-item').count(), 1, 'Reviewed item must persist across reload');

    await page.getByTestId('desk-rail-coord').click();
    await page.getByTestId('coordination').waitFor();
    await page.getByTestId('coord-decisions-toggle').click();
    await page.getByTestId('coord-decision-item').first().waitFor();
    assert.ok((await page.getByTestId('coord-decision-item').first().innerText()).includes('Hold civil handover 2 days pending permit'));

    await page.getByTestId('coord-comments-toggle').click();
    await page.getByTestId('coord-comment-1').waitFor();
    await page.getByTestId('coord-comment-2').waitFor();

    for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(vp);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
      assert.equal(overflow, true, `No horizontal overflow at ${vp.width}x${vp.height}`);
    }
    await assertNoOverlap(page, ['[data-testid="coord-comments-panel"]', '[data-testid="coord-decisions-panel"]']);

    assert.deepEqual(pageErrors, [], 'Zero page errors in standalone mode');
    assert.deepEqual(consoleErrors, [], 'Zero console errors in standalone mode');
    console.log('PASS Scenario A (Standalone graceful fallback, reload persistence, comments, decisions, 0 errors)');
    await ctx.close();
  }

  // =========================================================================
  // SCENARIO B: Hosted Live Collab (Real SSE, Presence, @mentions, savedByOther, Org persistence)
  // =========================================================================
  {
    state.hosted = true;
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(12000);
    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });

    await page.addInitScript(() => {
      localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false, checklistMinimized: true }));
    });

    await page.goto(`${origin}/`);
    await page.waitForFunction(() => document.documentElement.dataset.store === 'remote', { timeout: 15000 });
    await enterSimpleMode(page);

    // Live SSE presence chips in Desk top bar
    await page.getByTestId('collab-presence-bar').first().waitFor();
    await page.waitForFunction(() => document.querySelector('[data-testid="collab-live-mode"]')?.textContent?.includes('Live'));
    await page.getByTestId('collab-here-2').first().waitFor();
    assert.ok((await page.getByTestId('collab-here-2').first().innerText()).includes('Elena Lead'));

    // Hosted Inbox: @mention from /feed + Mark reviewed persists to org records
    await page.getByTestId('desk-rail-inbox').click();
    await page.getByTestId('collab-inbox').waitFor();
    assert.ok((await page.getByTestId('inbox-sync-mode').innerText()).includes('Synced'));
    await page.getByTestId('inbox-mentions-count').waitFor();
    await page.getByTestId('inbox-cat-mentions').click();
    assert.equal(await page.getByTestId('desk-item').count(), 1);
    assert.ok((await page.getByTestId('desk-item').first().innerText()).includes('Elena Lead mentioned you'));

    // Click Review on the @mention -> jumps directly to Coordinate with that clash comment thread open!
    await page.getByTestId('desk-item').first().getByRole('button', { name: 'Review', exact: true }).click();
    await page.getByTestId('coordination').waitFor();
    await page.getByTestId('coord-comments-panel').waitFor();
    await page.getByTestId('coord-comment-101').waitFor();

    // @member mention autocomplete & posting to /api/orgs/:org/comments
    await page.getByTestId('coord-comment-input').fill('Checked sequence with @el');
    await page.getByTestId('coord-mention-picker').waitFor();
    await page.getByTestId('coord-mention-opt-elena').click();
    const filled = await page.getByTestId('coord-comment-input').inputValue();
    assert.ok(filled.includes('@elena '), 'Mention picker inserts @elena');
    await page.getByTestId('coord-comment-post').click();
    await page.getByTestId('coord-comment-102').waitFor();

    // Push live SSE `record` event from another collaborator (userId 2 = Elena) -> savedByOther banner appears!
    pushSse('record', {
      kind: 'version',
      id: '1',
      project: state.lastStreamProject,
      updatedBy: 2,
      by: 'Elena Lead',
      updatedAt: new Date().toISOString(),
      deleted: false,
    });
    await page.getByTestId('coord-saved-by-other').waitFor();
    assert.ok((await page.getByTestId('coord-saved-by-other').innerText()).includes('Elena Lead'));

    // Persist decision to org record
    await page.getByTestId('coord-decision-note').fill('Synced team decision on Zone 1');
    await page.getByTestId('coord-record-decision').click();
    await page.getByTestId('coord-decision-item').first().waitFor();
    const coordRecs = [...state.records.keys()].filter((k) => k.startsWith('setting/simple.coord.'));
    assert.ok(coordRecs.length >= 1, 'Decision persisted to org setting record');

    // Persist inbox triage to org record
    await page.getByTestId('desk-rail-inbox').click();
    await page.getByTestId('desk-item').first().waitFor();
    await page.getByRole('button', { name: 'Mark reviewed', exact: true }).first().click();
    await page.waitForTimeout(200);
    const inboxRecs = [...state.records.keys()].filter((k) => k.startsWith('setting/simple.inbox.'));
    assert.ok(inboxRecs.length >= 1, 'Inbox ack persisted to org setting record');

    await assertNoOverlap(page, ['[data-testid="smw-project-btn"]', '[data-testid="collab-presence-bar"]', '[data-testid="smw-undo-btn"]']);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
    assert.equal(overflow, true, 'No horizontal overflow in hosted mode');

    assert.deepEqual(pageErrors, [], 'Zero page errors in hosted mode');
    assert.deepEqual(consoleErrors, [], 'Zero console errors in hosted mode');
    console.log('PASS Scenario B (Hosted SSE presence, live @mentions, clash comments, savedByOther banner, org records, 0 errors)');
    await ctx.close();
  }
} finally {
  await browser.close();
  server.close();
}
