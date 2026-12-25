import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { request } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

const [, , helper, dist] = process.argv;
if (!helper || !dist) throw new Error('Usage: node test-native.mjs HELPER DIST');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'whatif-'));
const children = new Set(), tokens = new Set();
let count = 0, serial = 0, stage = 'startup';
function check(condition, label) {
  if (!condition) { stage = label; throw new Error('assertion failed'); }
  count++;
}
function start(args, ttl = 30, out = path.join(dir, `capture-${++serial}`)) {
  const child = spawn(path.resolve(helper), args, { stdio: 'pipe', windowsHide: true,
    env: { ...process.env, SOLVARIUM_WHATIF_TEST_URL_FILE: out, SOLVARIUM_WHATIF_TEST_TTL_SECS: String(ttl) } });
  children.add(child);
  let output = false;
  child.stdout.on('data', () => { output = true; });
  child.stderr.on('data', () => { output = true; });
  const ended = new Promise(resolve => {
    child.on('error', () => resolve(-1));
    child.on('close', code => { children.delete(child); resolve(code); });
  });
  return { child, ended, out, quiet: () => !output };
}
async function finish(instance, code, stop = false) {
  if (stop) instance.child.kill();
  const exit = await Promise.race([instance.ended, wait(5000, -2, { ref: false })]);
  check(stop ? exit !== -2 : exit === code, 'exit status or timer');
  check(instance.quiet(), 'unexpected stdout/stderr');
}
async function launch(file, ttl) {
  const item = start([file], ttl);
  for (let i = 0; i < 250; i++) {
    if (fs.existsSync(item.out) && fs.statSync(item.out).size > 0) break;
    await wait(20);
  }
  check(fs.existsSync(item.out), 'URL handoff');
  if (process.platform !== 'win32') check((fs.statSync(item.out).mode & 0o777) === 0o600, 'private URL mode');
  const value = fs.readFileSync(item.out, 'utf8').trim();
  fs.unlinkSync(item.out);
  check(/^http:\/\/127\.0\.0\.1:\d+\/\?whatif=1#open=[a-f0-9]{64}$/.test(value), 'URL shape');
  const { origin, port, hash } = new URL(value), token = hash.slice(6);
  check(!tokens.has(token), 'fresh token per launch');
  tokens.add(token);
  const headers = { Origin: origin, 'X-Solvarium-Open': token };
  const send = (target, method = 'GET', h = {}) => new Promise((resolve, reject) => {
    const req = request({ hostname: '127.0.0.1', port, path: target, method, headers: h, agent: false, timeout: 5000 }, res => {
      const data = [];
      res.on('data', chunk => data.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, h: res.headers, data: Buffer.concat(data) }));
      res.on('error', reject);
    });
    req.on('error', reject).on('timeout', () => req.destroy()).end();
  });
  return { ...item, headers, send, post: () => send('/__solv_open', 'POST', headers) };
}

try {
  stage = 'asset serving';
  const name = 'Q4 预算 #10 %& $(text) +.XLSX', selected = path.join(dir, name);
  const bytes = Buffer.from([80, 75, 0, 10, 13, 255, 4, 7]);
  fs.writeFileSync(selected, bytes);
  const first = await launch(selected);
  const { headers, send, post } = first;
  const assets = [['/?whatif=1','index.html','text/html'],['/gridcraft/','gridcraft/index.html','text/html'],
    ['/gridcraft/index.html?host=parent','gridcraft/index.html','text/html']];
  for (const [folder, ext, kind] of [['assets','.js','text/javascript'],['assets','.css','text/css'],['gridcraft','.wasm','application/wasm']]) {
    const file = fs.readdirSync(path.join(dist,folder), { recursive:true }).find(k => k.endsWith(ext));
    check(!!file, 'fixture has JS/CSS/wasm');
    const ref = `${folder}/${file.replaceAll('\\','/')}`;
    assets.push([`/${encodeURI(ref)}`,ref,kind]);
  }
  for (const [target, ref, kind] of assets) {
    const res = await send(target);
    check(res.status === 200 && res.data.equals(fs.readFileSync(path.join(dist,ref))), 'asset body');
    check(res.h['content-type'].startsWith(kind), 'asset MIME');
    check(res.h['cache-control'] === 'no-store' && res.h['referrer-policy'] === 'no-referrer', 'private asset policy');
    if (ref === 'gridcraft/index.html') check(res.h['content-security-policy'].includes("'unsafe-inline' 'wasm-unsafe-eval'"), 'frame CSP');
  }
  stage = 'denied requests';
  for (const target of ['/api/auth/me','/uploads/test.js','/samples/name.csv','/../outside','/assets/%2e%2e/x.txt','/gridcraft/../../index.html','/.env','/assets/test.js.map']) {
    check((await send(target)).status === 404, 'no traversal, account API or arbitrary content');
  }
  check((await send('/', 'GET', { Host:'localhost' })).status === 403, 'GET host');
  const endpoint = '/__solv_open';
  for (const [method,h,suffix=''] of [ ['GET',headers],['OPTIONS',headers],['POST',{}],['POST',headers,'?extra=1'],
    ['POST',{'X-Solvarium-Open':headers['X-Solvarium-Open']}],['POST',{Origin:headers.Origin}],
    ['POST',{...headers,Host:'localhost'}],['POST',{...headers,Origin:'null'}],['POST',{...headers,Origin:'https://example.invalid'}],
    ['POST',{...headers,Origin:[headers.Origin,headers.Origin]}],['POST',{...headers,'X-Solvarium-Open':'0'.repeat(64)}],
    ['POST',{...headers,'Sec-Fetch-Site':'cross-site'}] ]) {
    const result = await send(endpoint+suffix, method, h);
    check(result.status >= 400 && !result.h['access-control-allow-origin'] && !result.h['x-solvarium-name'] && !result.data.length, 'denied request');
  }
  stage = 'one-shot concurrency';
  const replies = await Promise.all(Array.from({ length: 8 }, post));
  const ok = replies.find(r => r.status === 200);
  check(replies.filter(r => r.status === 410).length === 7 && ok?.data.equals(bytes), 'one atomic delivery');
  check(ok.h['x-solvarium-name'] === encodeURIComponent(name).replaceAll('(', '%28').replaceAll(')', '%29'), 'encoded basename only');
  check(ok.h['cache-control'] === 'no-store' && !ok.h['access-control-allow-origin'], 'no CORS/cache');
  check((await post()).status === 410, 'replay');
  check(fs.readFileSync(selected).equals(bytes), 'source remains unchanged');
  await finish(first, null, true);
  stage = 'snapshot and extensions';
  for (const ext of ['xlsm','xer','csv','xml','slv','P6XML']) {
    const file = path.join(dir, `test.${ext}`);
    fs.writeFileSync(file, bytes);
    const item = await launch(file);
    fs.writeFileSync(file, 'changed after opening');
    check((await item.post()).data.equals(bytes), 'immutable snapshot by extension');
    await finish(item,null,true);
  }
  stage = 'input validation';
  const big = path.join(dir,'big.xlsx'), folder = path.join(dir,'dir.csv'), invalid = path.join(dir,'invalid.xls');
  fs.mkdirSync(folder); fs.writeFileSync(invalid, bytes); fs.writeFileSync(big,''); fs.truncateSync(big, 50*1024*1024+1);
  const bad = [[],[selected,selected],[big],[invalid],[folder],[path.join(dir,'missing.xml')]];
  if (process.platform !== 'win32') { const link = path.join(dir,'linked.csv'); fs.symlinkSync(selected,link); bad.push([link]); }
  for (const args of bad) {const item=start(args); await finish(item,2); check(!fs.existsSync(item.out), 'invalid input has no URL');}
  await finish(start([selected],30,selected),1);
  check(fs.readFileSync(selected).equals(bytes),'URL handoff cannot clobber a file');
  fs.truncateSync(big,50*1024*1024);
  const large = await launch(big);
  check((await large.post()).data.length === 50*1024*1024, 'inclusive 50 MiB limit');
  await finish(large,null,true);
  stage = 'timer';
  const [idle,used] = await Promise.all([launch(selected,1),launch(selected,1)]);
  check((await used.post()).status === 200, 'short-lived delivery');
  await Promise.all([finish(idle,0),finish(used,0)]);
  console.log(`PASS: ${count} checks, ${tokens.size} private launches, no browser or registration.`);
} catch {
  console.error(`FAIL: ${stage} after ${count} checks. Sensitive values suppressed.`);
  process.exitCode = 1;
} finally {
  for (const child of children) child.kill();
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}
