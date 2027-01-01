// I-05 / E-06 UI smoke: upload through the server from the Targets tab (F67) and the Distribution tab (F74), on synthetic data only.
// The planner server (the dev server on UI_URL, SCHEDMATE_TARGETS_FILE set to a scratch file) keeps the targets; the organisation API is stood in by page.route,
// which answers /api/auth/me and the transport routes by calling the REAL handlers of server/transport.mjs against a fake FTP server and a fake ssh2 written in
// scripts/lib-fake-transport.mjs (127.0.0.1 only, no real server). Covers: needs-server message, Passive / Active toggle, session-only password, FTP test + upload,
// failed sign-in without echo, SFTP host key fetch / pin / changed key / forget, Distribution over FTP, folder fallback to download, e-mail locked.
// Usage: export SCHEDMATE_TARGETS_FILE=<scratch>, then start Vite on 33147 and pass UI_URL=http://localhost:33147 to this suite.
import { chromium } from 'playwright';
import { ftpUpload, sftpUpload } from '../../server/transport.mjs';
import { PW, FP, FP2, fakeFtp, fakeSsh2 } from './lib-fake-transport.mjs';
import { fpLabel } from '../src/io/transportClient.ts';

const BASE = process.env.UI_URL || 'http://localhost:33147';
if (!process.env.SCHEDMATE_TARGETS_FILE) throw new Error('Start Vite and this suite with SCHEDMATE_TARGETS_FILE set to a disposable path.');
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (!c && got !== undefined ? '  → ' + got : '')); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();
const errors = [];
const posts = [];            // every body the page sent to a transport route
const sshSeen = [];
let hostKey = FP;

async function newPage({ stub = true, folderApi = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1560, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  if (!folderApi) await ctx.addInitScript(() => { delete window.showDirectoryPicker; });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
  if (stub) {
    const reply = async (r, fn) => { const b = r.request().postDataJSON(); posts.push(b); try { await r.fulfill({ json: await fn(b) }); } catch (e) { await r.fulfill({ status: e.status || 500, json: { error: e.message } }); } };
    await pg.route('**/api/auth/me', r => r.fulfill({ json: { admin: true, user: { id: 1, email: 'ana@example.test', name: 'Ana' }, orgs: [{ id: 1, name: 'Synthetic Org', role: 'owner' }] } }));
    await pg.route('**/api/orgs/1/transport/status', r => r.fulfill({ json: { ftp: true, sftp: true } }));
    await pg.route('**/api/orgs/1/transport/ftp', r => reply(r, b => ftpUpload(b, { allowPrivate: true })));
    await pg.route('**/api/orgs/1/transport/sftp', r => reply(r, b => sftpUpload(b, { allowPrivate: true, ssh2: fakeSsh2(hostKey, sshSeen) })));
  } else {
    await pg.route('**/api/auth/me', r => r.fulfill({ status: 404, body: '' }));
  }
  return pg;
}
const api = async (method, path, body) => { const r = await fetch(BASE + path, { method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined }); return r.json(); };
const wipe = async () => { const o = await api('GET', '/api/storage-targets'); for (const t of o.targets) await api('DELETE', '/api/storage-targets?id=' + encodeURIComponent(t.id)); };
const openTargets = async (pg) => {
  await pg.goto(BASE + '/ws-harness.html?f=F67&props=' + encodeURIComponent(JSON.stringify({ tab: 'targets' })));
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 30000 });
  await pg.waitForSelector(T('f67-tg'), { timeout: 30000 });
};
const text = async (pg, id) => (await pg.innerText(T(id))).replace(/\s+/g, ' ').trim();
const addTarget = async (pg, f) => {
  await pg.click(T('f67-tg-add'));
  await pg.click(T('f67-tg-type-' + f.type));
  await pg.fill(T('f67-tg-name'), f.name); await pg.fill(T('f67-tg-host'), '127.0.0.1'); await pg.fill(T('f67-tg-port'), String(f.port));
  await pg.fill(T('f67-tg-user'), 'planner'); await pg.fill(T('f67-tg-folder'), '/in');
  if (f.mode) await pg.selectOption(T('f67-tg-mode'), f.mode);
  await pg.click(T('f67-tg-save'));
  await pg.waitForSelector(T('f67-up'), { timeout: 10000 });
};

try {
  await wipe();
  const ftp = await fakeFtp({ pass: PW, folders: ['/in', '/'] });

  console.log('Targets tab without the organisation server');
  let pg = await newPage({ stub: false });
  await openTargets(pg);
  await addTarget(pg, { type: 'ftp', name: 'Office FTP', port: ftp.port });
  await pg.waitForFunction(() => /needs the Solvarium server/.test((document.querySelector('[data-testid="f67-up-off"]') || {}).innerText || ''), null, { timeout: 10000 }).catch(() => {});
  ok(/needs the Solvarium server/.test(await text(pg, 'f67-up-off')), 'a static or server-less build says uploading needs the server: ' + await text(pg, 'f67-up-off'));
  ok(await pg.locator(T('f67-up-project')).isDisabled() && await pg.locator(T('f67-up-test')).isDisabled(), 'Test and Upload are disabled');
  ok(await pg.inputValue(T('f67-tg-mode')) === 'passive', 'the FTP data connection is Passive by default');
  ok(/Recommended/.test(await pg.locator(T('f67-tg-mode') + ' option[value=passive]').innerText()) && /Recommended/.test(await text(pg, 'f67-tg-mode-help')), 'the Passive option and the helper name the Recommended value');
  ok(await pg.getAttribute(T('f67-tg-mode'), 'aria-describedby') === 'f67-tg-mode-help', 'the mode select is described by its helper text');
  await pg.selectOption(T('f67-tg-mode'), 'active'); await pg.click(T('f67-tg-save'));
  await pg.waitForFunction(() => document.querySelector('[data-testid="f67-tg-mode"]') && document.querySelector('[data-testid="f67-tg-mode"]').value === 'active');
  ok((await api('GET', '/api/storage-targets')).targets[0].mode === 'active', 'Active is saved with the target (the server keeps it)');
  await pg.context().close();

  console.log('FTP upload through the server');
  pg = await newPage();
  await openTargets(pg);
  await pg.click('[data-testid^="f67-tg-row-"]');
  await pg.waitForSelector(T('f67-up'));
  await pg.getByTestId('f67-up-off').waitFor({ state: 'detached' });
  ok(await pg.locator(T('f67-up-off')).count() === 0, 'with a signed-in organisation and the connector on, nothing blocks the upload');
  ok(/Active/.test(await text(pg, 'f67-up-mode')), 'the Upload section shows the saved mode');
  ok(await pg.locator(T('f67-up-test')).isDisabled() && await pg.locator(T('f67-up-project')).isDisabled(), 'no password typed: Test and Upload stay disabled');
  ok(await pg.getAttribute(T('f67-up-pw'), 'type') === 'password' && await pg.getAttribute(T('f67-up-pw'), 'autocomplete') === 'new-password', 'the password field is masked and never autofilled');
  await pg.fill(T('f67-up-pw'), PW);
  await pg.click(T('f67-up-test'));
  await pg.waitForSelector(T('f67-up-ok'));
  ok(/Signed in and found the folder/.test(await text(pg, 'f67-up-ok')) && ftp.got.stor === 0, 'Test signs in and finds the folder without sending a file');
  const last = posts[posts.length - 1];
  ok(last.testOnly === true && last.mode === 'active' && last.password === PW, 'the request carries testOnly and the mode of the target');
  ok(!JSON.stringify(await api('GET', '/api/storage-targets')).includes(PW), 'the planner server never saw the upload password');
  await pg.click(T('f67-up-project'));
  await pg.waitForFunction(() => /Uploaded/.test((document.querySelector('[data-testid="f67-up-ok"]') || {}).innerText || ''));
  await pg.waitForTimeout(300);
  ok(ftp.got.stor === 1 && /"activities"/.test(ftp.got.data.toString()), 'Upload the open project: the project JSON arrived on the FTP server (active mode)');
  ok(ftp.got.cmds.some(c => c.startsWith('PORT')), 'the server used PORT for an Active target');
  ok(/\.json$/.test(posts[posts.length - 1].fileName), 'the file name is a plain name: ' + posts[posts.length - 1].fileName);
  await pg.setInputFiles(T('f67-up-file'), { name: 'my notes.txt', mimeType: 'text/plain', buffer: Buffer.from('chosen file') });
  await pg.waitForFunction(() => /my-notes\.txt/.test((document.querySelector('[data-testid="f67-up-ok"]') || {}).innerText || ''));
  await pg.waitForTimeout(300);
  ok(ftp.got.stor === 2 && ftp.got.data.toString() === 'chosen file', 'Upload a file: the chosen file arrived under a safe name');
  await pg.fill(T('f67-up-pw'), 'wrong-password-123');
  await pg.click(T('f67-up-test'));
  await pg.waitForSelector(T('f67-up-err'));
  ok(/refused/.test(await text(pg, 'f67-up-err')) && !/wrong-password-123/.test(await pg.innerText('body')), 'a refused sign-in is an alert and the password is not echoed in any text on the page');
  ok(!/wrong-password-123|Zx9/.test(await pg.evaluate(() => JSON.stringify(Object.entries(localStorage)))), 'the password is not in localStorage');
  await addTarget(pg, { type: 'ftp', name: 'Second FTP', port: ftp.port });
  ok(await pg.inputValue(T('f67-up-pw')) === '', 'a password is forgotten when another target is opened');
  await pg.context().close();

  console.log('SFTP host key pinning');
  await wipe();
  pg = await newPage();
  await openTargets(pg);
  await addTarget(pg, { type: 'sftp', name: 'Head office SFTP', port: 2222 });
  await pg.waitForSelector(T('f67-up-hk'));
  ok(/No host key is pinned/.test(await text(pg, 'f67-up-hk')), 'a first-time SFTP target shows that no host key is pinned: nothing is uploaded before that');
  await pg.fill(T('f67-up-pw'), PW);
  ok(await pg.locator(T('f67-up-project')).isDisabled() && await pg.locator(T('f67-up-test')).isDisabled(), 'Test and Upload stay disabled until the key is pinned');
  await pg.click(T('f67-up-fetch'));
  await pg.waitForSelector(T('f67-up-seen'));
  ok((await text(pg, 'f67-up-seen-fp')) === fpLabel(FP), 'the fingerprint the server presents is shown in the OpenSSH form: ' + await text(pg, 'f67-up-seen-fp'));
  ok(!posts[posts.length - 1].password && posts[posts.length - 1].probe === true, 'fetching the key sends no credential');
  await pg.click(T('f67-up-pin'));
  await pg.waitForSelector(T('f67-up-pinned'));
  ok((await text(pg, 'f67-up-pinned')) === fpLabel(FP) && (await api('GET', '/api/storage-targets')).targets[0].hostKey === fpLabel(FP), 'Trust and pin saves the fingerprint on the target');
  await pg.fill(T('f67-up-pw'), PW);
  await pg.click(T('f67-up-test'));
  await pg.waitForSelector(T('f67-up-ok'));
  ok(/Signed in/.test(await text(pg, 'f67-up-ok')) && posts[posts.length - 1].hostKeySha256 === FP, 'with the key pinned Test signs in, and the pin goes to the server');
  await pg.setInputFiles(T('f67-up-file'), { name: 'plan.json', mimeType: 'application/json', buffer: Buffer.from('{"sftp":1}') });
  await pg.waitForFunction(() => /plan\.json/.test((document.querySelector('[data-testid="f67-up-ok"]') || {}).innerText || ''));
  ok(sshSeen.some(x => x.wrote && x.wrote.endsWith('plan.json') && x.bytes === '{"sftp":1}'), 'the file was written over SFTP');
  hostKey = FP2;
  await pg.click(T('f67-up-test'));
  await pg.waitForSelector(T('f67-up-seen'));
  const bad = await text(pg, 'f67-up-seen');
  ok(/Host key changed since \d\d\/\d\d\/\d\d\. Connection refused\. Compare the fingerprint with your IT contact/.test(bad) && !(await pg.isVisible(T('f67-up-seen-fp'))), 'I-05: a changed host key is refused with the board wording (day trusted, IT contact), the fingerprint hidden until asked: ' + bad);
  await pg.click(T('f67-up-show-fp'));
  ok((await text(pg, 'f67-up-seen-fp')) === fpLabel(FP2) && (await text(pg, 'f67-up-pinned')) === fpLabel(FP), 'Show fingerprint reveals the new key beside the pinned one');
  ok(/Trust new key/.test(await text(pg, 'f67-up-pin')), 'the new key is trusted only through the dashed Trust new key button');
  await pg.click(T('f67-up-fetch'));
  await pg.waitForSelector(T('f67-up-seen'));
  ok(/Host key changed/.test(await text(pg, 'f67-up-seen')), 'fetching again warns that the key differs from the pinned one');
  await pg.click(T('f67-up-forget'));
  await pg.waitForFunction(() => !document.querySelector('[data-testid="f67-up-pinned"]'));
  ok((await api('GET', '/api/storage-targets')).targets[0].hostKey === '' && /No host key is pinned/.test(await text(pg, 'f67-up-hk')), 'Forget the pin clears it');
  hostKey = FP;
  await pg.context().close();

  console.log('Distribution over FTP');
  await wipe();
  await api('PUT', '/api/storage-targets', { target: { name: 'Plan drop', type: 'ftp', host: '127.0.0.1', port: ftp.port, user: 'planner', folder: '/in', mode: 'passive' } });
  const before = ftp.got.stor;
  pg = await newPage();
  await pg.goto(BASE + '/ws-harness.html?f=F74');
  await pg.waitForSelector('[data-ws-harness] .c11', { timeout: 30000 });
  await pg.click(T('f74-demo')); await pg.waitForSelector(T('f74-user-u1'));
  await pg.evaluate(() => { const a = window.__wsApi, x = a.ext('F74'); a.setExt('F74', { ...x, org: { ...x.org, users: x.org.users.map(u => (['u1', 'u2', 'u3'].includes(u.id) ? { ...u, addressOut: u.email, addressIn: u.email } : u)) } }, 'test addresses'); });
  await pg.click(T('f74-tab-dist'));
  await pg.waitForFunction(() => document.querySelector('[data-testid="f74-trpick-ftp"]') && !document.querySelector('[data-testid="f74-trpick-ftp"]').disabled, null, { timeout: 15000 });
  ok(await pg.locator(T('f74-trpick-hand')).isChecked(), 'the default transport is still files by hand');
  ok(/No mail provider is set up/.test(await text(pg, 'f74-tr-mail')) && await pg.locator(T('f74-trpick-mail')).isDisabled(), 'e-mail stays locked with the mail-contract message');
  await pg.click(T('f74-trpick-ftp'));
  await pg.waitForSelector(T('f74-ftp-target'));
  ok(/Plan drop/.test(await pg.locator(T('f74-ftp-target')).innerText()) && /Passive/.test(await text(pg, 'f74-ftp-mode')), 'FTP lists the saved target and shows its mode');
  ok(await pg.locator(T('f74-dist-write')).isDisabled(), 'Write waits for the password');
  await pg.fill(T('f74-ftp-pw'), PW);
  ok(/3 files will be uploaded to the target/.test(await text(pg, 'f74-dist-count')), 'the count says the files are uploaded: ' + await text(pg, 'f74-dist-count'));
  await pg.click(T('f74-dist-write'));
  await pg.waitForFunction(() => document.querySelectorAll('[data-testid="f74-dist-results"] li[data-ok="1"]').length === 3, null, { timeout: 20000 });
  await pg.waitForTimeout(300);
  ok(ftp.got.stor - before === 3, 'three package files were uploaded');
  ok(/"kind": ?"schedmate-package"/.test(ftp.got.data.toString()), 'the last file is a package');
  const sent = await pg.evaluate(() => window.__wsApi.ext('F74').org.users.filter(u => u.lastSent).length);
  ok(sent === 3, 'the three users are recorded as sent');
  await pg.fill(T('f74-ftp-pw'), 'nope-nope-1');
  await pg.click(T('f74-dist-write'));
  await pg.waitForSelector(T('f74-dist-err'));
  ok(/refused|Nothing/.test(await text(pg, 'f74-dist-res')) || await pg.locator(T('f74-dist-results') + ' li[data-ok="0"]').count() === 3, 'a wrong password fails each file and says why');
  ok(!/nope-nope-1/.test(await pg.innerText('body')), 'and the password is not shown in any text');
  await pg.reload();
  await pg.waitForSelector('[data-ws-harness] .c11', { timeout: 30000 });
  ok(!/Zx9|nope-nope/.test(await pg.evaluate(() => JSON.stringify(Object.entries(localStorage)))), 'no password in localStorage after a reload');
  await pg.context().close();

  console.log('Publish (F65) uploads to a saved target');
  await wipe();
  await api('PUT', '/api/storage-targets', { target: { name: 'Plan site', type: 'ftp', host: '127.0.0.1', port: ftp.port, user: 'planner', folder: '/in', mode: 'passive' } });
  const openF65 = async (p) => { await p.goto(BASE + '/ws-harness.html?f=F65'); await p.waitForSelector(T('f65'), { timeout: 30000 }); await p.click(T('f65-tab-web')); await p.waitForSelector(T('f65-tg')); };
  pg = await newPage({ stub: false });
  await openF65(pg);
  await pg.waitForFunction(() => /needs the Solvarium server/.test((document.querySelector('[data-testid="f65-tg-off"]') || {}).innerText || ''), null, { timeout: 10000 }).catch(() => {});
  ok(/needs the Solvarium server/.test(await text(pg, 'f65-tg-off')) && await pg.locator(T('f65-tg-upload')).count() === 0, 'I-05: without the organisation server Publish says uploading needs it and offers no button');
  await pg.context().close();
  pg = await newPage();
  await openF65(pg);
  await pg.waitForSelector(T('f65-tg-target'));
  ok(/Plan site/.test(await pg.locator(T('f65-tg-target')).innerText()), 'I-05: the Publish web tab lists the saved FTP target');
  ok(await pg.locator(T('f65-tg-upload')).isDisabled(), 'the upload waits for the password');
  const stor0 = ftp.got.stor;
  await pg.fill(T('f65-tg-pw'), PW);
  await pg.click(T('f65-tg-upload'));
  await pg.waitForSelector(T('f65-tg-ok'), { timeout: 20000 });
  await pg.waitForTimeout(300);
  ok(ftp.got.stor === stor0 + 1 && /<html/i.test(ftp.got.data.toString()), 'I-05: the published page arrived on the FTP server');
  ok(/\.html$/.test(posts[posts.length - 1].fileName) && /Uploaded/.test(await text(pg, 'f65-tg-ok')), 'the file is a plain .html name and the result says Uploaded: ' + posts[posts.length - 1].fileName);
  ok(!(await pg.innerText('body')).includes(PW), 'the password is not echoed');
  await pg.fill(T('f65-tg-pw'), 'wrong-pass-123');
  await pg.click(T('f65-tg-upload'));
  await pg.waitForSelector(T('f65-tg-err'));
  ok(/refused/.test(await text(pg, 'f65-tg-err')) && !(await pg.innerText('body')).includes('wrong-pass-123'), 'a refused sign-in is an alert without the password');
  await pg.context().close();
  await wipe();
  pg = await newPage();
  await openF65(pg);
  await pg.waitForSelector(T('f65-tg-none'));
  ok(/Targets tab/.test(await text(pg, 'f65-tg-none')), 'with no target the section points to the Targets tab');
  await pg.context().close();

  console.log('Shared folder in a browser without folder access');
  pg = await newPage({ stub: false });
  await pg.goto(BASE + '/ws-harness.html?f=F74');
  await pg.waitForSelector('[data-ws-harness] .c11', { timeout: 30000 });
  await pg.click(T('f74-demo')); await pg.waitForSelector(T('f74-user-u1'));
  const gate = pg.getByTestId('login-gate');
  await gate.getByTestId('login-user').selectOption('u1');
  await gate.getByTestId('login-submit').click();
  await gate.waitFor({ state: 'hidden' });
  await pg.evaluate(() => { const a = window.__wsApi, x = a.ext('F74'); a.setExt('F74', { ...x, org: { ...x.org, users: x.org.users.map(u => (['u1', 'u2', 'u3'].includes(u.id) ? { ...u, addressOut: u.email, addressIn: u.email } : u)) } }, 'test addresses'); });
  await pg.click(T('f74-tab-dist'));
  await pg.click(T('f74-trpick-folder'));
  ok(await pg.locator(T('f74-dist-write')).isEnabled() && /downloaded/.test(await text(pg, 'f74-dist-count')), 'the folder choice downloads the files where the browser has no folder access');
  const downloads = [];
  pg.on('download', d => downloads.push(d.suggestedFilename()));
  await pg.click(T('f74-dist-write')); await pg.waitForTimeout(1500);
  ok(downloads.length === 3 && downloads.every(n => /\.schedmate\.json$/.test(n)), 'three package files were downloaded: ' + downloads.join(', '));
  ok(/needs the Solvarium server/.test(await text(pg, 'f74-tr-ftp')) && await pg.locator(T('f74-trpick-ftp')).isDisabled(), 'FTP is locked with its reason when no server answers');
  await pg.context().close();

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  ftp.close();
} catch (e) { console.log('  ✗ ' + (e && e.stack || e)); fails++; }
try { await wipe(); } catch { /* the scratch targets file */ }
await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
