// UI verification for Projects pf-loose list, folders, and Upload local projects summary popover.
// Usage: node scripts/test-pf-loose-upload-ui.mjs (starts local vite preview if UI_URL is unset)
import assert from 'node:assert/strict';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOT = process.env.SHOT_DIR || '';

async function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
    s.on('error', reject);
  });
}

async function startPreview() {
  if (process.env.UI_URL) return { url: process.env.UI_URL, stop: () => {} };
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const srv = spawn(process.execPath, [path.join(appDir, 'node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: appDir, stdio: 'ignore' });
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    try { const r = await fetch(url); if (r.ok) return { url, stop: () => { try { srv.kill(); } catch {} } }; } catch {}
    await new Promise(r => setTimeout(r, 200));
  }
  try { srv.kill(); } catch {}
  throw new Error('vite preview did not start in time');
}

const seedDb = (projects) => ({ seq: 50, projects, folders: [], audit: [] });
const dummyPayload = JSON.stringify({
  schema: 3,
  project: JSON.stringify({
    key: 'blank', name: 'Sample', unit: 'wd', horizon: 60, defaultCal: 'wd5',
    calendars: { wd5: { id: 'wd5', name: '5-day', week: [1, 1, 1, 1, 1, 0, 0], day0: 0, horizon: 60, exceptions: [], workExceptions: [] } },
    resources: [{ id: 'CREW', name: 'Crew', cap: 1, rate: 200, color: '#3E7CB1' }],
    activities: [{ id: 'A1', name: 'Start', dur: 0, preds: [], req: {}, crash: null, cal: 'wd5' }],
    dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '£',
  }),
  startDate: '2026-12-17',
});

const server = await startPreview();
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1790, height: 940 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  const remoteRecords = new Map();
  let optionalHits = 0;
  let foldersStore = [];
  let fSeq = 1;

  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const p = u.pathname;
    if (p === '/api/auth/me') {
      return route.fulfill({
        status: 200, contentType: 'application/json',
        body: JSON.stringify({ user: { id: 1, name: 'Alex', email: 'alex@example.com' }, orgs: [{ id: 10, name: 'Acme Org', role: 'owner' }] }),
      });
    }
    if (p === '/api/orgs/10/project-folders') {
      if (req.method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(foldersStore) });
      if (req.method() === 'POST') {
        const b = JSON.parse(req.postData() || '{}');
        const row = { id: 'f' + fSeq++, name: String(b.name || '').trim(), created_at: '2026-12-26T10:00:00Z', updated_at: '2026-12-26T10:00:00Z', projectIds: [] };
        foldersStore.push(row);
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(row) });
      }
    }
    const fOne = /^\/api\/orgs\/10\/project-folders\/([^/]+)$/.exec(p);
    if (fOne) {
      const id = fOne[1];
      if (req.method() === 'PATCH') {
        const b = JSON.parse(req.postData() || '{}');
        const row = foldersStore.find(x => x.id === id);
        if (row) { row.name = String(b.name || '').trim(); row.updated_at = '2026-12-26T10:05:00Z'; }
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(row || {}) });
      }
      if (req.method() === 'DELETE') {
        foldersStore = foldersStore.filter(x => x.id !== id);
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ deleted: true }) });
      }
    }
    const fMove = /^\/api\/orgs\/10\/projects\/([^/]+)\/folder$/.exec(p);
    if (fMove && req.method() === 'PUT') {
      const pid = fMove[1];
      const b = JSON.parse(req.postData() || '{}');
      for (const f of foldersStore) f.projectIds = f.projectIds.filter(x => String(x) !== String(pid));
      if (b.folderId) {
        const target = foldersStore.find(x => String(x.id) === String(b.folderId));
        if (target) target.projectIds.push(pid);
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ projectId: pid, folderId: b.folderId ?? null }) });
    }
    const recList = /^\/api\/orgs\/10\/records\/([^/]+)$/.exec(p);
    if (recList && req.method() === 'GET') {
      const kind = recList[1];
      const rows = [];
      for (const [k, v] of remoteRecords.entries()) if (k.startsWith(kind + '/')) rows.push({ id: k.slice(kind.length + 1), data: v, updatedAt: '2026-12-26T10:00:00Z' });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) });
    }
    const recOne = /^\/api\/orgs\/10\/records\/([^/]+)\/([^/]+)$/.exec(p);
    if (recOne) {
      const key = recOne[1] + '/' + recOne[2];
      if (req.method() === 'GET') {
        const opt = u.searchParams.get('optional') === '1';
        if (opt) optionalHits++;
        if (remoteRecords.has(key)) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: recOne[2], data: remoteRecords.get(key), updatedAt: '2026-12-26T10:00:00Z' }) });
        return route.fulfill({ status: opt ? 200 : 404, contentType: 'application/json', body: JSON.stringify(opt ? { missing: true } : { error: 'Not found.' }) });
      }
      if (req.method() === 'PUT') {
        const b = JSON.parse(req.postData() || '{}');
        remoteRecords.set(key, b.data);
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: recOne[2], updatedAt: '2026-12-26T10:00:00Z' }) });
      }
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  // Seed remote org projects (visible in pf-loose) + local browser projects (for Upload local projects)
  const longName = 'Deepwater Subsea Umbilicals Risers Flowlines & Topside Module Integration Campaign — Master Baseline Schedule Revision 14';
  remoteRecords.set('project/index', JSON.stringify(seedDb([
    { id: 1, code: 'ALPHA-16-SITE-R', name: 'ALPHA-16', kind: 'my', updated_at: '2026-12-17T08:00:00Z', cutoffs: [{ id: 11, label: 'Update 1', cutoff_date: '2026-12-17', ver: 1, activity_count: 42 }] },
    { id: 2, code: 'DEMO-RIV', name: 'Riverside Depot — new build copy', kind: 'demo', updated_at: '2026-12-17T09:00:00Z', cutoffs: [{ id: 12, label: 'Update 1', cutoff_date: '2026-12-17', ver: 1, activity_count: 30 }] },
    { id: 3, code: 'SP-ROAD-5', name: 'Demo and benchmark: 1km road #5 copy', kind: 'demo', updated_at: '2026-12-17T09:30:00Z', cutoffs: [{ id: 13, label: 'Update 1', cutoff_date: '2026-12-17', ver: 1, activity_count: 25 }] },
    { id: 4, code: 'LONG-PRJ-120', name: longName, kind: 'my', updated_at: '2026-12-17T10:00:00Z', cutoffs: [{ id: 14, label: 'Update 1', cutoff_date: '2026-12-17', ver: 1, activity_count: 10 }] },
  ])));
  for (const cid of [11, 12, 13, 14]) remoteRecords.set('version/' + cid, dummyPayload);

  await page.addInitScript(() => {
    localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomed: true, dismissed: true, role: 'p6', steps: {} }));
    localStorage.setItem('airl.projects.v1', JSON.stringify({
      seq: 10,
      projects: [
        { id: 1, code: 'SP-ROAD-5', name: 'Demo and benchmark: 1km road #5 copy', kind: 'demo', updated_at: '2026-12-17T09:30:00Z', cutoffs: [{ id: 1, label: 'Update 1', cutoff_date: '2026-12-17', ver: 1 }] },
        { id: 2, code: 'DEMO-RIV', name: 'Riverside Depot — new build copy', kind: 'demo', updated_at: '2026-12-17T09:00:00Z', cutoffs: [{ id: 2, label: 'Update 1', cutoff_date: '2026-12-17', ver: 1 }] },
      ],
    }));
    localStorage.setItem('airl.updates.v1', JSON.stringify(Array.from({ length: 60 }, (_, i) => ({ t: i + 1, kind: 'calc', title: 'Update ' + i }))));
  });

  await page.goto(`${server.url}/#tab=projects&mode=p6`);
  await page.waitForSelector('[data-testid="pf-project-ALPHA-16-SITE-R"]', { timeout: 15000 });
  await page.waitForSelector('[data-testid="upload-local"]', { timeout: 10000 });
  if (await page.locator('[data-testid="planner-checklist-min"]').isVisible().catch(() => false)) {
    await page.click('[data-testid="planner-checklist-min"]');
  }

  // 1. Verify pf-loose at 1790x940 with 0 folders
  const pfCheck0 = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.pf-loose .pf-project')];
    const rects = rows.map(r => ({
      testId: r.dataset.testid,
      box: r.getBoundingClientRect(),
      dateRight: r.querySelector('.pf-date').getBoundingClientRect().right,
      linksRight: r.querySelector('.links').getBoundingClientRect().right,
      nameEl: r.querySelector('.pf-name').getBoundingClientRect(),
      hasMove: !!r.querySelector('select'),
    }));
    return {
      count: rows.length,
      rects,
      docOverflow: document.documentElement.scrollWidth - window.innerWidth,
      paneOverflow: document.querySelector('.pj-a1').scrollWidth - document.querySelector('.pj-a1').clientWidth,
    };
  });
  assert.equal(pfCheck0.count, 4, '4 projects rendered in pf-loose');
  assert.ok(pfCheck0.rects.every(r => !r.hasMove), 'Move to select hidden when no folders exist');
  assert.ok(pfCheck0.rects.every(r => r.box.height >= 32 && r.box.height <= 46), 'consistent row heights: ' + pfCheck0.rects.map(r => Math.round(r.box.height)).join(','));
  const dateRights = pfCheck0.rects.map(r => Math.round(r.dateRight));
  const linksRights = pfCheck0.rects.map(r => Math.round(r.linksRight));
  assert.ok(Math.max(...dateRights) - Math.min(...dateRights) <= 2, 'date column aligned across rows: ' + dateRights.join(','));
  assert.ok(Math.max(...linksRights) - Math.min(...linksRights) <= 2, 'actions column aligned across rows: ' + linksRights.join(','));
  assert.ok(pfCheck0.docOverflow <= 2 && pfCheck0.paneOverflow <= 2, 'zero horizontal overflow at 1790x940');

  // 2. Verify Upload summary popover (Case A: 0 copied, 2 unmodified demos skipped, 0 updates copied)
  await page.click('[data-testid="upload-local"]');
  await page.waitForSelector('[data-testid="upload-summary"]');
  const popA = await page.evaluate(() => {
    const btn = document.querySelector('[data-testid="upload-local"]').getBoundingClientRect();
    const pop = document.querySelector('[data-testid="upload-summary"]');
    const box = pop.getBoundingClientRect();
    const cs = getComputedStyle(pop);
    const hitCenter = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    const closeBtn = pop.querySelector('button');
    const cb = closeBtn.getBoundingClientRect();
    const hitClose = document.elementFromPoint(cb.left + cb.width / 2, cb.top + cb.height / 2);
    const secHd = pop.querySelector('.pj-upload-sec-hd');
    const nameEl = pop.querySelector('.pj-upload-name');
    return {
      text: pop.textContent,
      opacity: cs.opacity,
      bg: cs.backgroundColor,
      secColor: secHd ? getComputedStyle(secHd).color : '',
      nameColor: nameEl ? getComputedStyle(nameEl).color : '',
      borderTopWidth: cs.borderTopWidth,
      borderTopStyle: cs.borderTopStyle,
      gap: Math.round(box.top - btn.bottom),
      left: Math.round(box.left),
      right: Math.round(box.right),
      width: Math.round(box.width),
      vw: window.innerWidth,
      topmostCenter: !!hitCenter && pop.contains(hitCenter),
      topmostClose: !!hitClose && closeBtn.contains(hitClose),
      skippedRiv: !!pop.querySelector('[data-testid="upload-skipped-DEMO-RIV"]'),
      skippedRoad: !!pop.querySelector('[data-testid="upload-skipped-SP-ROAD-5"]'),
    };
  });
  assert.equal(popA.opacity, '1', 'upload summary is fully opaque');
  assert.notEqual(popA.secColor, popA.bg, 'section heading has visible contrast against surface');
  assert.notEqual(popA.nameColor, popA.bg, 'item name has visible contrast against surface');
  assert.equal(popA.borderTopWidth, '1px', 'upload summary has crisp 1px border');
  assert.equal(popA.borderTopStyle, 'solid', 'upload summary border is solid');
  assert.equal(popA.topmostCenter, true, 'upload summary center is topmost and not occluded by page body');
  assert.equal(popA.topmostClose, true, 'upload summary Close button is topmost and clickable');
  assert.ok(popA.gap >= 2 && popA.gap <= 10, 'popover anchored directly below button (gap=' + popA.gap + 'px)');
  assert.ok(popA.left >= 0 && popA.right <= popA.vw, 'popover stays within viewport bounds');
  assert.ok(popA.text.includes('0 copied') && popA.text.includes('2 skipped'), 'shows 0 copied and 2 skipped');
  assert.ok(!popA.text.includes('60 updates feed entries copied'), 'does NOT copy 60 updates when 0 projects copied');
  assert.ok(popA.skippedRiv && popA.skippedRoad, 'preserves upload-skipped-* testids');
  assert.ok(optionalHits > 0, 'uses ?optional=1 on exists probes');

  if (SHOT) await page.screenshot({ path: path.join(SHOT, '1790-pf-loose-upload-summary.png') });

  // Escape closes upload summary and returns focus to trigger button
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="upload-summary"]', { state: 'detached' });
  assert.equal(await page.evaluate(() => document.activeElement?.dataset?.testid), 'upload-local', 'Escape returns focus to upload-local button');

  // 3. Verify Upload summary (Case B: duplicated kind=my demo & multi-version demo ARE copied)
  await page.evaluate((payload) => {
    localStorage.setItem('airl.projects.v1', JSON.stringify({
      seq: 20,
      projects: [
        { id: 1, code: 'DEMO-RIV-2', name: 'Riverside Depot — new build copy copy', kind: 'my', cutoffs: [{ id: 101, label: 'Update 1', cutoff_date: '2026-12-17', ver: 1 }] },
        { id: 2, code: 'SP-ROAD-5', name: 'Demo and benchmark: 1km road #5 copy', kind: 'demo', cutoffs: [{ id: 102, label: 'Update 1', cutoff_date: '2026-12-17', ver: 1 }, { id: 103, label: 'Update 2', cutoff_date: '2026-12-24', ver: 2 }] },
        { id: 3, code: 'DEMO-J30', name: 'PSPLIB j301_1 copy', kind: 'demo', cutoffs: [{ id: 104, label: 'Update 1', cutoff_date: '2026-12-17', ver: 1 }] },
      ],
    }));
    for (const cid of [101, 102, 103, 104]) localStorage.setItem('airl.projects.v1.p.' + cid, payload);
  }, dummyPayload);
  await page.click('[data-testid="upload-local"]');
  await page.waitForSelector('[data-testid="upload-copied-DEMO-RIV-2"]');
  await page.waitForSelector('[data-testid="upload-copied-SP-ROAD-5"]');
  await page.waitForSelector('[data-testid="upload-skipped-DEMO-J30"]');
  // Click outside closes popover
  await page.click('h1');
  await page.waitForSelector('[data-testid="upload-summary"]', { state: 'detached' });

  // 4. Create folder, verify folder header bar + Move to appears with clean owner tooltip + move project
  await page.click('[data-testid="pf-new"]');
  await page.fill('.pf-form input', 'Offshore EPCIC');
  await page.click('.pf-form button[type="submit"]');
  await page.waitForSelector('[data-testid="pf-folder-f1"]');
  const folderCheck = await page.evaluate(() => {
    const hd = document.querySelector('[data-testid="pf-folder-f1"] .pf-folder-hd').getBoundingClientRect();
    const sel = document.querySelector('[data-testid="pf-move-ALPHA-16-SITE-R"]');
    return {
      hdHeight: Math.round(hd.height),
      hasSelect: !!sel,
      selectTitle: sel ? sel.getAttribute('title') : 'MISSING',
      optionCount: sel ? sel.options.length : 0,
    };
  });
  assert.ok(folderCheck.hdHeight <= 56, 'folder header is one compact horizontal bar (height=' + folderCheck.hdHeight + 'px)');
  assert.equal(folderCheck.hasSelect, true, 'Move to select appears once a folder exists');
  assert.equal(folderCheck.selectTitle, null, 'owner does not get misleading editor-only tooltip');
  assert.equal(folderCheck.optionCount, 2, 'Move to select lists No folder + Offshore EPCIC');

  await page.selectOption('[data-testid="pf-move-ALPHA-16-SITE-R"]', 'f1');
  await page.waitForSelector('[data-testid="pf-folder-f1"] [data-testid="pf-project-ALPHA-16-SITE-R"]');
  if (SHOT) await page.screenshot({ path: path.join(SHOT, '1790-pf-folder-moved.png') });

  // Verify Delete action opens guarded confirmation dialog
  await page.click('[data-testid="project-delete-ALPHA-16-SITE-R"]');
  await page.waitForSelector('.dialog button:text-is("Cancel")');
  await page.click('.dialog button:text-is("Cancel")');

  // Move back out and delete folder cleanly
  await page.selectOption('[data-testid="pf-move-ALPHA-16-SITE-R"]', '');
  await page.waitForSelector('.pf-loose [data-testid="pf-project-ALPHA-16-SITE-R"]');
  await page.click('[data-testid="pf-folder-f1"] button:text-is("Delete")');
  await page.click('[data-testid="pf-folder-f1"] .pf-confirm button:text-is("Delete")');
  await page.waitForSelector('[data-testid="pf-folder-f1"]', { state: 'detached' });

  // 5. Mobile 390x844 geometry & overflow check
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('[data-testid="upload-local"]');
  await page.waitForSelector('[data-testid="upload-summary"]');
  const mob = await page.evaluate(() => {
    const pop = document.querySelector('[data-testid="upload-summary"]').getBoundingClientRect();
    return {
      popTop: Math.round(pop.top),
      popBottom: Math.round(pop.bottom),
      popLeft: Math.round(pop.left),
      popRight: Math.round(pop.right),
      docOverflow: document.documentElement.scrollWidth - window.innerWidth,
      paneOverflow: document.querySelector('.pj-a1').scrollWidth - document.querySelector('.pj-a1').clientWidth,
    };
  });
  assert.ok(mob.popLeft >= 0 && mob.popRight <= 390 && mob.popTop >= 0 && mob.popBottom <= 844, `mobile upload-summary fits viewport (${mob.popLeft}..${mob.popRight}, ${mob.popTop}..${mob.popBottom})`);
  assert.ok(mob.docOverflow <= 2 && mob.paneOverflow <= 2, `zero horizontal overflow at 390x844 (doc=${mob.docOverflow}, pane=${mob.paneOverflow})`);
  if (SHOT) await page.screenshot({ path: path.join(SHOT, '390-pf-loose-upload-summary.png') });

  assert.deepEqual(pageErrors, [], 'zero page errors: ' + pageErrors.join('; '));
  assert.deepEqual(consoleErrors, [], 'zero console errors: ' + consoleErrors.join('; '));
  console.log('PASS  pf-loose and upload-summary UI & functional verification passed (1790x940 & 390x844, 0 errors)');
} finally {
  await browser.close();
  server.stop();
}
