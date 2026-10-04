// Agent sandbox (SEC-007): no ambient authority, a wall-clock kill, a heap cap, allow-listed network, tenant data only through the bound api.
// Usage: node --no-warnings scripts/test-sandbox.mjs
import { runSandboxed } from '../../server/sandbox.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

// two tenants: each api closes over its own data only
const tenant = (acts) => ({ activities: () => acts, count: () => acts.length });
const A = tenant([{ id: 'A1', dur: 5 }, { id: 'A2', dur: 3 }]), B = tenant([{ id: 'B1', dur: 99 }]);

console.log('typed api');
let r = await runSandboxed({ code: 'const a = await api.activities(); return a.reduce((s, x) => s + x.dur, 0);', api: A });
ok(r.ok && r.value === 8, 'code reads the schedule through the api and returns a value');
r = await runSandboxed({ code: 'return await api.count();', api: B });
ok(r.ok && r.value === 1, 'another tenant gets only its own data');
r = await runSandboxed({ code: 'return await api.secret();', api: A });
ok(!r.ok, 'a function that was not bound is not there: ' + r.error);

console.log('no ambient authority');
for (const [name, code] of [['process', 'return typeof process'], ['require', 'return typeof require'], ['fetch', 'return typeof fetch']]) {
  r = await runSandboxed({ code, api: A });
  ok(r.ok && r.value === 'undefined', name + ' is not available');
}
r = await runSandboxed({ code: 'return typeof (await import("node:fs"))', api: A });
ok(!r.ok, 'dynamic import is refused: ' + r.error);
r = await runSandboxed({ code: 'return new Function("return 1")()', api: A });
ok(!r.ok, 'new Function is refused');
r = await runSandboxed({ code: 'return eval("1+1")', api: A });
ok(!r.ok, 'eval is refused');
r = await runSandboxed({ code: 'const f = api.count.constructor("return typeof process"); return f()', api: A });
ok(!r.ok || r.value === 'undefined', 'the function-constructor trick does not reach process');
r = await runSandboxed({ code: 'try { const p = this.constructor.constructor("return process")(); return p.mainModule.require("fs").readdirSync(".").length } catch (e) { return "blocked" }', api: A });
ok(r.ok ? r.value === 'blocked' : true, 'an escape attempt cannot read the file system');

r = await runSandboxed({ code: 'const p = api.count(); try { return typeof p.constructor.constructor("return process")() } catch (e) { return "blocked" }', api: A });
ok(r.ok && r.value === 'blocked', 'a promise returned by the api is not a way out');
r = await runSandboxed({ code: 'try { await api.nothing() } catch (e) { try { return typeof e.constructor.constructor("return process")() } catch (x) { return "blocked" } }', api: A });
ok(r.ok && r.value === 'blocked', 'an error from the host is not a way out');

r = await runSandboxed({ code: 'const a = await api.activities(); try { return typeof a.constructor.constructor("return process")() } catch (e) { return "blocked" }', api: A });
ok(r.ok && r.value === 'blocked', 'a value returned by the api is not a way out');

console.log('limits');
const t0 = Date.now();
r = await runSandboxed({ code: 'while (true) {}', api: A, timeoutMs: 400 });
ok(!r.ok && Date.now() - t0 < 3000, 'a synchronous infinite loop stops within the budget (' + (Date.now() - t0) + ' ms)');
const t1 = Date.now();
r = await runSandboxed({ code: 'await new Promise(() => {}); return 1', api: A, timeoutMs: 400 });
ok(!r.ok && r.killed && Date.now() - t1 < 3000, 'a run that never finishes is killed');
r = await runSandboxed({ code: 'const a = []; while (true) a.push(new Array(1e6).fill(1))', api: A, timeoutMs: 5000, memoryMb: 48 });
ok(!r.ok, 'a memory bomb is stopped: ' + r.error);

console.log('network');
const seen = [];
const fetchImpl = async (u) => { seen.push(u); return { text: async () => 'weather ok' }; };
const net = (url) => runSandboxed({ code: `return await fetchText(${JSON.stringify(url)})`, api: A, allowHosts: ['api.allowed.example'], fetchImpl });
r = await net('https://api.allowed.example/w');
ok(r.ok && r.value === 'weather ok' && seen.length === 1, 'an allow-listed https host works through the parent');
r = await net('https://evil.example/x');
ok(!r.ok && /not allowed/.test(r.error) && seen.length === 1, 'any other host is refused before a request is made');
r = await net('http://api.allowed.example/x');
ok(!r.ok && seen.length === 1, 'plain http is refused');
r = await net('https://api.allowed.example.evil.example/x');
ok(!r.ok && seen.length === 1, 'a look-alike host is refused (exact match)');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
