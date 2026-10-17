// RS-SVC.1 release feed GET /v1/apps/release_info over real HTTP: no file, a valid file, malformed entries and files, method not allowed,
// no sign-in, no path or error text in the response. A temporary data dir per case; the server listens on a random port. Usage: npm run test:server-releases
import { createServer } from 'node:http';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';

let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  x ' + m); } };
const dir = mkdtempSync(join(tmpdir(), 'sm-releases-'));
const env = { SCHEDMATE_DATA_DIR: dir };
const db = await openTestDb();
const srv = createServer(createApp({ db, env }));
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const get = async (init) => { const r = await fetch(base + '/v1/apps/release_info', init); const text = await r.text(); return { status: r.status, headers: r.headers, text, body: JSON.parse(text) }; };
const file = (x) => writeFileSync(join(dir, 'releases.json'), typeof x === 'string' ? x : JSON.stringify(x));
const SHA = 'ab'.repeat(32);
const app = (p = {}) => ({ id: 'solvarium', name: 'Solvarium', version: '1.2.3', published_at: '2026-10-17T08:00:00Z', release_notes_url: 'https://example.com/notes/1.2.3',
  platforms: { 'windows-x86_64': { url: 'https://example.com/s-1.2.3.msi', sha256: SHA, size: 1234 } }, ...p });
const errs = []; const logErr = console.error; console.error = (...a) => errs.push(a.join(' '));

try {
  // no file: empty list, 200, cacheable, no sign-in needed
  let r = await get();
  ok(r.status === 200 && JSON.stringify(r.body) === '{"apps":[]}', 'no file: empty list ' + r.text);
  ok(/public, max-age=\d+/.test(r.headers.get('cache-control')) && r.headers.get('x-content-type-options') === 'nosniff', 'cache-control and security headers');
  ok(errs.length === 0, 'a missing file is not an error in the log');

  // valid file: passed through in the documented shape
  file({ apps: [app(), app({ id: 'launcher', name: 'Solvarium Launcher', version: '0.1.0-beta.1', release_notes_url: undefined,
    platforms: { 'macos-aarch64': { url: 'https://example.com/l.dmg', sha256: SHA.toUpperCase(), size: 99 }, 'linux-x86_64': { url: 'https://example.com/l.AppImage', sha256: SHA, size: 7 } } })] });
  r = await get();
  const [a, l] = r.body.apps;
  ok(r.status === 200 && r.body.apps.length === 2, 'two apps');
  ok(a.id === 'solvarium' && a.version === '1.2.3' && a.published_at === '2026-10-17T08:00:00.000Z' && a.release_notes_url === 'https://example.com/notes/1.2.3', 'app fields');
  ok(JSON.stringify(a.platforms) === JSON.stringify({ 'windows-x86_64': { url: 'https://example.com/s-1.2.3.msi', sha256: SHA, size: 1234 } }), 'platform fields');
  ok(l.release_notes_url === null && l.platforms['macos-aarch64'].sha256 === SHA && Object.keys(l.platforms).length === 2, 'notes optional, sha256 lower-cased');

  // malformed entries are dropped one by one, the good ones stay
  file({ apps: [app({ id: 'Bad Id' }), app({ name: '' }), app({ version: 'latest' }), app({ published_at: 'yesterday' }), app({ platforms: [] }), 'x', null,
    app({ id: 'p', platforms: { 'windows-x86_64': { url: 'http://example.com/x', sha256: SHA, size: 1 }, 'beos-x86': { url: 'https://example.com/x', sha256: SHA, size: 1 },
      'linux-x86_64': { url: 'https://example.com/x', sha256: 'zz', size: 1 }, 'macos-x86_64': { url: 'https://example.com/x', sha256: SHA, size: -1 } } }),
    app({ id: 'q', release_notes_url: 'javascript:alert(1)', extra: '/etc/passwd', platforms: { 'linux-aarch64': { url: 'https://example.com/q', sha256: SHA, size: 5, path: 'C:/secret' }, 'windows-aarch64': 'x' } }),
    app({ id: 'q', name: 'Duplicate' })] });
  r = await get();
  ok(r.status === 200 && r.body.apps.length === 1 && r.body.apps[0].id === 'q', 'only the valid entry stays: ' + r.body.apps.map(x => x.id));
  ok(r.body.apps[0].release_notes_url === null && Object.keys(r.body.apps[0].platforms).join() === 'linux-aarch64', 'bad notes url and bad platform dropped');
  ok(!/passwd|secret|extra|"path"/.test(r.text), 'unknown fields never pass through');
  // RS-DESK.4 sig: kept when it is base64 of 64 bytes, a malformed one drops the platform
  const SIGOK = Buffer.alloc(64, 7).toString('base64');
  file({ apps: [app({ id: 's', platforms: { 'windows-x86_64': { url: 'https://example.com/s.exe', sha256: SHA, size: 3, sig: SIGOK },
    'linux-x86_64': { url: 'https://example.com/s', sha256: SHA, size: 3, sig: 'not-a-sig' } } })] });
  r = await get();
  ok(r.body.apps[0].platforms['windows-x86_64'].sig === SIGOK && !r.body.apps[0].platforms['linux-x86_64'], 'sig kept when valid, a bad sig drops the platform: ' + r.text.slice(0, 200));

  // malformed files: empty list, never a 500, never the path or the parse error
  for (const bad of ['{not json', '[]', '{"apps":{}}', 'null', JSON.stringify({ apps: [app()] }) + ' '.repeat(1024 * 1024)]) {
    file(bad);
    r = await get();
    ok(r.status === 200 && JSON.stringify(r.body) === '{"apps":[]}', 'malformed file -> empty list: ' + bad.slice(0, 20));
    ok(!r.text.includes(dir) && !/releases\.json|SyntaxError|Unexpected/.test(r.text), 'no path or error text in the response');
  }
  ok(errs.length > 0 && errs.every(e => !e.includes(dir)), 'malformed file logged without the path');

  // method not allowed; a cookie that is not a session changes nothing (public route)
  ok((await fetch(base + '/v1/apps/release_info', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status === 405, 'POST -> 405');
  ok((await fetch(base + '/v1/apps/release_info', { method: 'DELETE' })).status === 405, 'DELETE -> 405');
  file({ apps: [app()] });
  r = await get({ headers: { cookie: 'sm_session=nonsense', authorization: 'Bearer nonsense' } });
  ok(r.status === 200 && r.body.apps.length === 1, 'no sign-in required, a bad session is ignored');

  // no data dir configured: empty list
  const s2 = createServer(createApp({ db, env: {} }));
  await new Promise(res => s2.listen(0, '127.0.0.1', res));
  const r2 = await (await fetch(`http://127.0.0.1:${s2.address().port}/v1/apps/release_info`)).json();
  ok(JSON.stringify(r2) === '{"apps":[]}', 'no SCHEDMATE_DATA_DIR -> empty list');
  await new Promise(res => { s2.closeAllConnections(); s2.close(res); });
} finally {
  console.error = logErr;
  await new Promise(r => { srv.closeAllConnections(); srv.close(r); });
  await db.close();
  rmSync(dir, { recursive: true, force: true });
}
console.log(fails ? `test-server-releases: ${fails} of ${n} checks FAILED` : `test-server-releases: all ${n} checks passed`);
process.exitCode = fails ? 1 : 0;
