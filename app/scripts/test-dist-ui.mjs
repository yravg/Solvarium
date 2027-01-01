// E-06 UI smoke: F74 Distribution tab (Send / Receive / Merge) on the synthetic Riverside organisation and the construction demo (no client data).
// Files by hand (downloads), a shared folder through a fake folder handle injected into the page, drop and file-input receive, rights check on returned files, node-level merge with a choice,
// one undo step, FTP / e-mail locked, Not Admin, no users, folder not reachable, progress with Cancel, hover tips.
// Usage: UI_URL=http://localhost:33517 node scripts/test-dist-ui.mjs   (needs PLAYWRIGHT_BROWSERS_PATH set like the other UI suites)
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE = process.env.UI_URL || 'http://localhost:33517';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const browser = await chromium.launch();
const errors = [];
const sel = (id) => '[data-testid="' + id + '"]';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dist-ui-'));

const FAKE_FS = () => {
  window.__fs = { out: {}, in: {}, fail: false, slow: 0 };
  const dir = (name, store) => ({
    name, kind: 'directory',
    async getFileHandle(n) {
      if (window.__fs.fail) throw new Error('NotFoundError: the folder is not reachable');
      return { kind: 'file', name: n, async createWritable() { let b = ''; return { async write(x) { b += x; }, async close() { if (window.__fs.slow) await new Promise(r => setTimeout(r, window.__fs.slow)); store[n] = b; } }; }, async getFile() { return new File([store[n]], n); } };
    },
    async *values() { for (const n of Object.keys(store)) yield { kind: 'file', name: n, async getFile() { return new File([store[n]], n); } }; },
  });
  window.showDirectoryPicker = async (o) => (o && o.mode === 'read' ? dir('in-folder', window.__fs.in) : dir('out-folder', window.__fs.out));
};

async function start(fake) {
  const ctx = await browser.newContext({ viewport: { width: 1560, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  await ctx.route('**/api/auth/me', route => route.fulfill({ status: 404, body: '' }));
  await ctx.addInitScript(fake ? FAKE_FS : () => { delete window.showDirectoryPicker; });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
  await pg.goto(BASE + '/ws-harness.html?f=F74');
  await pg.waitForSelector('[data-ws-harness] .c11', { timeout: 30000 });
  await pg.click(sel('f74-demo')); await pg.waitForSelector(sel('f74-user-u1'));
  const gate = pg.getByTestId('login-gate');
  await gate.getByTestId('login-user').selectOption('u1');
  await gate.getByTestId('login-submit').click();
  await gate.waitFor({ state: 'hidden' });
  // addresses for the three users the demo leaves without one (the preview sends only to users with an address out)
  await pg.evaluate(() => { const api = window.__wsApi, x = api.ext('F74'); api.setExt('F74', { ...x, org: { ...x.org, users: x.org.users.map(u => (['u1', 'u2', 'u3'].includes(u.id) ? { ...u, addressOut: u.email, addressIn: u.email } : u)) } }, 'test addresses'); });
  await pg.click(sel('f74-tab-dist'));
  return pg;
}
const org = (pg) => pg.evaluate(() => window.__wsApi.ext('F74').org);
const acts = (pg) => pg.evaluate(() => JSON.stringify(window.__wsApp.project.activities.map(a => [a.id, a.dur, a.name])));
const step = async (pg, s) => { await pg.click(sel('f74-dist-step-' + s)); };
const writeAndCollect = async (pg) => {
  const got = []; const on = async (d) => { const p = path.join(tmp, d.suggestedFilename()); await d.saveAs(p); got.push(p); };
  pg.on('download', d => { on(d); });
  await pg.click(sel('f74-dist-write')); await pg.waitForFunction(() => /schedmate/.test(document.body.innerText) || true); await pg.waitForTimeout(3000);
  return got;
};

try {
  console.log('Send, files by hand');
  const pg = await start(false);
  eq(await pg.$$eval(sel('f74-dist-steps') + ' [role=tab]', e => e.map(x => x.textContent.replace(/\s+/g, ' ').trim())), ['1. Send', '2. Receive', '3. Merge'], 'three steps as tabs');
  ok(await pg.locator(sel('f74-dist-step-merge')).isDisabled(), 'the Merge step is locked until a file is received');
  ok(/Receive at least one file first/.test(await pg.getAttribute(sel('f74-dist-step-merge'), 'title')), 'and says why');
  eq(await pg.$$eval('[data-testid^="f74-tr-"]', e => e.map(x => x.getAttribute('data-testid').slice(7))), ['hand', 'folder', 'mail', 'ftp', 'mock'], 'five transport cards (the practice mailbox is the fifth)');
  ok(await pg.locator(sel('f74-trpick-mail')).isDisabled() && /No mail provider is set up for this app\./.test(await pg.innerText(sel('f74-tr-mail'))), 'e-mail is locked with the board wording');
  ok(/Transport: files by hand/.test(await pg.innerText(sel('f74-dist-sb'))) && /Signed in: /.test(await pg.innerText(sel('f74-dist-sb'))), 'the window footer reads the signed-in user and the transport');
  ok(!(await pg.$$eval('[data-testid^="f74-dist-"][data-status] td:last-child', e => e.map(x => x.textContent))).some(x => x.includes('T')), 'LAST SENT has no ISO T');
  await pg.waitForFunction(() => /needs the Solvarium server/.test((document.querySelector('[data-testid="f74-tr-ftp"]') || {}).innerText || ''), null, { timeout: 10000 }).catch(() => {});
  ok(await pg.locator(sel('f74-trpick-ftp')).isDisabled() && /needs the Solvarium server/.test(await pg.innerText(sel('f74-tr-ftp'))), 'FTP is locked with its reason where no server answers (a static host)');
  ok(await pg.locator(sel('f74-trpick-folder')).isEnabled() && /files are downloaded instead/.test(await pg.innerText(sel('f74-tr-folder'))), 'a browser without folder access can still pick the shared folder: the card says the files download');
  ok(/Recommended: shared folder/.test(await pg.innerText(sel('f74-trhelp'))), 'the helper names the recommended transport');
  ok(await pg.locator(sel('f74-trpick-hand')).isChecked(), 'files by hand is the one that exists');
  eq(await pg.$$eval('[data-testid^="f74-dist-"][data-status]', e => e.map(x => [x.getAttribute('data-testid').slice(9), x.getAttribute('data-status')])), [['u1', 'send'], ['u2', 'send'], ['u3', 'send'], ['u4', 'skip'], ['u5', 'skip']], 'three users would get a file, two have no address out');
  ok(/^\d+ KB$/.test(await pg.innerText(sel('f74-dist-size-u2'))), 'each file shows its size: ' + await pg.innerText(sel('f74-dist-size-u2')));
  ok(/3 files will be downloaded/.test(await pg.innerText(sel('f74-dist-count'))), 'the count says how many files: ' + await pg.innerText(sel('f74-dist-count')));
  eq(await pg.innerText(sel('f74-dist-write')), 'Write 3 files', 'the button names the count');
  await pg.click(sel('f74-dist-pick-u3'));
  eq(await pg.innerText(sel('f74-dist-write')), 'Write 2 files', 'unchecking a user changes it');
  const files = await writeAndCollect(pg);
  eq(files.map(f => path.basename(f).split('__')[1]).sort(), ['Ana-Silva', 'Ben-Okoro'], 'one file per checked user');
  ok(files.every(f => f.endsWith('.schedmate.json')), 'named .schedmate.json');
  const o1 = await org(pg);
  eq(o1.users.filter(u => u.lastSent).map(u => u.id), ['u1', 'u2'], 'writing records the users as sent');
  ok(o1.distributions.at(-1).kind === 'sent' && o1.distributions.at(-1).users.join() === 'u1,u2', 'and keeps one log row');
  ok(await pg.locator(sel('f74-dist-log-0')).count() === 1, 'the log is on the Send step');
  const ben = JSON.parse(fs.readFileSync(files.find(f => /Ben-Okoro/.test(f)), 'utf8'));
  eq([ben.kind, ben.user.id, ben.project.length > 0], ['schedmate-package', 'u2', true], 'a package names its user and project');
  ok(ben.subs.length >= 2 && ben.subs.every(s => s.node && s.project.activities.length), 'one sub-file per node with activities');
  ok(!/passphrase|"pass"|addressOut|ben@riverside/.test(JSON.stringify(ben)), 'no secret and no address in a package');

  console.log('Receive and Merge');
  await step(pg, 'receive');
  ok(await pg.locator(sel('f74-recv-none')).count() === 1, 'nothing received: a visible text, not only a disabled button');
  await pg.click(sel('f74-recv-preview'));
  ok(/Add a file first/.test(await pg.innerText(sel('f74-recv-first'))), '"Preview the merge" says Add a file first');
  const edited = (name, user, f) => { const c = JSON.parse(JSON.stringify(ben)); c.user = user; f(c); const p = path.join(tmp, name); fs.writeFileSync(p, JSON.stringify(c)); return p; };
  // Ben may write the nodes that are not read-only for him (Externals & handover is schedule-read in the demo organisation)
  const fileBen = edited('ben-return.json', ben.user, c => { for (const s of c.subs) { const a = s.project.activities[0]; a.dur += s.node === 'Externals & handover' ? 9 : 4; } });
  const fileAna = edited('ana-return.json', { id: 'u1', name: 'Ana Silva' }, c => { const s = c.subs[0]; s.project.activities[0].name = 'Renamed by Ana'; });
  fs.writeFileSync(path.join(tmp, 'junk.json'), 'not json');
  fs.writeFileSync(path.join(tmp, 'other.json'), JSON.stringify({ ...ben, user: { id: 'u3', name: 'Chen Wei' }, project: 'Another plan' }));
  await pg.setInputFiles(sel('f74-recv-file'), [path.join(tmp, 'junk.json'), path.join(tmp, 'other.json'), fileBen]);
  await pg.waitForSelector(sel('f74-recv-2'));
  eq(await pg.$$eval('[data-testid^="f74-recv-"][data-status]', e => e.map(x => x.getAttribute('data-status'))), ['refused', 'refused', 'ok'], 'a broken file and a file of another project are refused, a good one accepted');
  ok(/not a JSON file/.test(await pg.innerText(sel('f74-recv-why-0'))) && /another project/.test(await pg.innerText(sel('f74-recv-why-1'))), 'each with its reason in text');
  ok(await pg.locator(sel('f74-recv-ref-2')).count() === 1, 'the change outside Ben\'s write rights is counted as refused: ' + await pg.innerText(sel('f74-recv-2')));
  await pg.evaluate(async (p) => { // drop zone
    const dt = new DataTransfer(); dt.items.add(new File([p.text], 'ana-return.json', { type: 'application/json' }));
    document.querySelector('[data-testid="f74-recv-drop"]').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, { text: fs.readFileSync(fileAna, 'utf8') });
  await pg.waitForSelector(sel('f74-recv-3'));
  eq(await pg.getAttribute(sel('f74-recv-3'), 'data-status'), 'ok', 'a dropped file is read the same way');
  await pg.click(sel('f74-recv-rm-0'));
  eq(await pg.locator('[data-testid^="f74-recv-"][data-status]').count(), 3, 'a file can be taken off the list');
  ok(await pg.locator(sel('f74-dist-step-merge')).isEnabled(), 'the Merge step opens once a file is accepted');
  await pg.click(sel('f74-recv-preview'));
  await pg.waitForSelector(sel('f74-merge-table'));
  const conflictRow = await pg.$$eval('[data-testid^="f74-merge-node-"]', e => e.map(x => [x.getAttribute('data-conflict'), x.innerText.replace(/\s+/g, ' ')]));
  ok(conflictRow.filter(r => r[0] === '1').length === 1, 'the node both files change is a conflict: ' + JSON.stringify(conflictRow));
  ok(/Only an Admin|conflict/.test(await pg.innerText(sel('f74-merge-state'))), 'the state line names what is open: ' + await pg.innerText(sel('f74-merge-state')));
  ok(await pg.locator(sel('f74-merge-do')).isDisabled(), 'Merge waits for a choice on the conflict');
  ok(/outside|no write right/.test(await pg.innerText(sel('f74-merge-refused'))), 'the refused change is listed with its reason: ' + await pg.innerText(sel('f74-merge-refused')));
  const ci = conflictRow.findIndex(r => r[0] === '1');
  const before = await acts(pg), rev0 = await pg.evaluate(() => window.__wsApp.state.editRev);
  const opts = await pg.$$eval(sel('f74-merge-pick-' + ci) + ' option', o => o.map(x => [x.value, x.textContent]));
  await pg.selectOption(sel('f74-merge-pick-' + ci), opts.find(o => /Ana/.test(o[1]))[0]);
  eq(await pg.innerText(sel('f74-merge-do')), 'Merge 2 files', 'the button names the count of files');
  await pg.click(sel('f74-merge-do'));
  await pg.waitForSelector(sel('f74-merge-note'));
  ok(/Merged 2 file\(s\)/.test(await pg.innerText(sel('f74-merge-note'))), 'merged: ' + await pg.innerText(sel('f74-merge-note')));
  const after = await acts(pg);
  ok(after !== before && /Renamed by Ana/.test(after), 'the plan holds the chosen changes');
  eq(await pg.evaluate(() => window.__wsApp.state.editRev), rev0 + 1, 'the merge is one undo step');
  const o2 = await org(pg);
  ok(o2.users.find(u => u.id === 'u2').lastReceived && o2.audit.at(-1).action === 'merge', 'the users are stamped received and the audit has one merge row');
  ok(await pg.locator(sel('f74-recv-table')).count() === 0, 'files are cleared after the merge');
  await pg.evaluate(() => window.__wsApp.undo());
  await pg.waitForTimeout(300);
  eq(await acts(pg), before, 'undo brings the plan back in one step');
  ok(!(await org(pg)).audit.some(r => r.action === 'merge'), 'and the merge stamp with it');
  await pg.close();

  console.log('Not Admin, no users');
  const p3 = await start(false);
  await p3.selectOption(sel('f74-by'), 'u2');
  await step(p3, 'receive');
  await p3.setInputFiles(sel('f74-recv-file'), [fileBen]);
  await p3.waitForSelector(sel('f74-recv-0'));
  await step(p3, 'merge');
  ok(await p3.locator(sel('f74-merge-do')).isDisabled() && /Only an Admin can merge/.test(await p3.innerText(sel('f74-merge-state'))), 'a planner sees Merge locked, with the reason');
  await step(p3, 'send');
  ok(/\*\*\*/.test(await p3.innerText(sel('f74-dist-u2'))), 'addresses stay hidden from a non-admin');
  await p3.selectOption(sel('f74-by'), 'u1');
  await p3.evaluate(() => { const api = window.__wsApi, x = api.ext('F74'); api.setExt('F74', { ...x, org: { ...x.org, users: [] } }, 'no users'); });
  await p3.waitForSelector(sel('f74-dist-nousers'));
  ok(/Nothing to send/.test(await p3.innerText(sel('f74-dist-nousers'))), 'no users: Nothing to send');
  await p3.click(sel('f74-dist-addusers'));
  await p3.waitForSelector(sel('f74-user-table'), { timeout: 5000 }).catch(() => {});
  ok(await p3.locator(sel('f74-tab-users')).getAttribute('aria-selected') === 'true', '"Add users first" opens the Users tab');
  await p3.close();

  console.log('Shared folder');
  const p4 = await start(true);
  ok(await p4.locator(sel('f74-trpick-folder')).isEnabled(), 'the shared folder card is on where the browser can write to a folder');
  await p4.click(sel('f74-trpick-folder'));
  ok(await p4.locator(sel('f74-dist-write')).isDisabled(), 'Write waits for the out folder');
  await p4.click(sel('f74-dist-out-choose'));
  await p4.waitForFunction(() => document.querySelector('[data-testid="f74-dist-out"]').value === 'out-folder');
  ok(/3 files will be written to the out folder/.test(await p4.innerText(sel('f74-dist-count'))), 'the footer says the files go to the out folder');
  await p4.evaluate(() => { window.__fs.slow = 400; });
  await p4.click(sel('f74-dist-write'));
  await p4.waitForSelector(sel('f74-dist-prog'));
  ok(/of 3 written/.test(await p4.innerText(sel('f74-dist-prog'))) && await p4.locator(sel('f74-dist-prog') + ' [role=progressbar]').count() === 1, 'progress shows while files are written: ' + (await p4.innerText(sel('f74-dist-prog'))).replace(/\s+/g, ' '));
  ok(await p4.locator(sel('f74-dist-cancel')).isEnabled(), 'Cancel stays available');
  await p4.waitForFunction(() => document.querySelectorAll('[data-testid="f74-dist-prog"] li').length >= 1);
  ok(/\.schedmate\.json/.test(await p4.innerText(sel('f74-dist-prog') + ' li')), 'the files written so far are listed while it runs');
  await p4.waitForSelector(sel('f74-dist-sb'));
  ok(/Transport: shared folder/.test(await p4.innerText(sel('f74-dist-sb'))), 'the footer follows the transport');
  await p4.click(sel('f74-dist-cancel'));
  await p4.waitForSelector(sel('f74-dist-res'));
  const written = await p4.evaluate(() => Object.keys(window.__fs.out).length);
  ok(written >= 1 && written < 3, 'Cancel stops after the file in flight (' + written + ' of 3 written)');
  ok(/cancelled/.test(await p4.innerText(sel('f74-dist-res'))), 'and the result says so');
  eq((await org(p4)).users.filter(u => u.lastSent).length, written, 'only the files written are recorded as sent');
  await p4.evaluate(() => { window.__fs.slow = 0; window.__fs.fail = true; });
  await p4.click(sel('f74-dist-write'));
  await p4.waitForSelector(sel('f74-dist-err'));
  ok(/Cannot write to out-folder\. Nothing was written\./.test(await p4.innerText(sel('f74-dist-err'))), 'folder not reachable: an alert with the folder name: ' + await p4.innerText(sel('f74-dist-err')));
  eq(await p4.locator(sel('f74-dist-results') + ' li[data-ok="0"]').count() > 0, true, 'each file result is listed');
  eq((await org(p4)).users.filter(u => u.lastSent).length, written, 'nothing was recorded for the failed write');
  await p4.evaluate(() => { window.__fs.fail = false; });
  await step(p4, 'receive');
  await p4.evaluate(() => { const f = window.__fs; f.in['x.schedmate.json'] = f.out[Object.keys(f.out)[0]]; f.in['readme.txt'] = 'ignored'; });
  await p4.click(sel('f74-in-choose'));
  await p4.waitForFunction(() => document.querySelector('[data-testid="f74-in-name"]'));
  await p4.click(sel('f74-recv-folder'));
  await p4.waitForSelector(sel('f74-recv-0'));
  eq(await p4.locator('[data-testid^="f74-recv-"][data-status]').count(), 1, 'the In folder is read: only .schedmate.json files');
  await tipsOf(p4);
  await p4.close();

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
} catch (e) { console.log('  ✗ ' + (e && e.stack || e)); fails++; }

async function tipsOf(pg) {
  const bad = await pg.$$eval('[data-testid^="f74-"] , [data-testid^="f74-"]', (els) => els.filter(e => /^(BUTTON|INPUT|SELECT)$/.test(e.tagName) && e.getAttribute('data-testid') && !(e.getAttribute('data-tip') && e.getAttribute('title'))).map(e => e.getAttribute('data-testid')));
  ok(bad.length === 0, 'every button, input and select has a hover tip' + (bad.length ? ': ' + bad.slice(0, 5).join(', ') : ''));
}
await browser.close();
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
console.log(`test-dist-ui: ${fails} failed`);
process.exitCode = fails ? 1 : 0;
