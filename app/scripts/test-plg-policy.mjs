// PLG-041: the F172 extension policy in the app. Each switch of plugins/policy.js refuses or hides what it says (refusal, effectiveManifest,
// allows), the static scan (plugins/scan.js) names the rule, file and line, and plugins/boot.js starts only what the policy and the kill
// list allow: a refused record registers no window, a policy change re-checks the installed records, engine rules off drops the engine
// entries. The device policy (no server) survives a reload and blocked storage. Server side: test:server-ext.
//   node scripts/test-plg-policy.mjs
import { isDeepStrictEqual } from 'node:util';
import { normalizePolicy, refusal, effectiveManifest, allows, killedBy, licencePermitsFork, DEFAULT_POLICY, trustOf } from '../src/plugins/policy.ts';
import { scanPackage } from '../src/plugins/scan.ts';
import { devicePolicy, setDevicePolicy, loadPolicy, orgStore, POLICY_KEY } from '../src/plugins/orgStore.ts';
import { openRegistry, memoryBackend } from '../src/plugins/localRegistry.ts';
import { bootExtensions } from '../src/plugins/boot.ts';
import { runtimeFeatures } from '../src/workspace/registry.js';
import { recordOf } from '../src/plugins/runtime.ts';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const tick = () => new Promise(r => setTimeout(r, 5));
const memStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; };
globalThis.localStorage = memStore();
const enc = (s) => new TextEncoder().encode(s);

const M = (o = {}) => ({ key: 'acme.lookahead', name: 'Look-ahead', version: '1.2.0', apps: ['solvarium'], author: { name: 'Acme Planning' }, scopes: ['schedule:read'],
  windows: [{ id: 'board', entry: 'board/index.html', placements: [{ at: 'palette' }] }], ...o });

// ---------- normalizePolicy ----------
{
  const d = normalizePolicy(null);
  ok(isDeepStrictEqual(d, { ...DEFAULT_POLICY }), 'no policy = the default (everything allowed)');
  const p = normalizePolicy({ devTools: 'no', allow: 'nobody', scopeCeiling: 'T9', pins: { 'acme.a': '1.0.0', Bad: '1', 'acme.b': 'x' }, disabled: ['acme.b', 'acme.b', 'NOPE'], extra: 1 });
  ok(p.devTools === true && p.allow === 'all' && p.scopeCeiling === 'T3' && !('extra' in p), 'bad values take the default, unknown keys are dropped');
  ok(JSON.stringify(p.pins) === '{"acme.a":"1.0.0"}' && p.disabled.join() === 'acme.b', 'pins need key and semver, disabled keys are unique and valid');
}

// ---------- refusal: every switch ----------
{
  const T3 = M({ scopes: ['schedule:read', 'files:export'] }), T2 = M({ scopes: ['schedule:write'] });
  ok(refusal(M(), DEFAULT_POLICY) === null && refusal(T3, DEFAULT_POLICY) === null, 'the default policy refuses nothing');
  ok(refusal(T3, { blockT3: true }).code === 'blocked_t3' && refusal(M(), { blockT3: true }) === null, 'block T3 refuses files:export, not schedule:read');
  ok(refusal(T2, { scopeCeiling: 'T1' }).code === 'scope_ceiling' && refusal(T2, { scopeCeiling: 'T2' }) === null, 'the scope ceiling refuses above it only');
  ok(refusal(M(), { pins: { 'acme.lookahead': '1.1.0' } }).code === 'pinned' && refusal(M(), { pins: { 'acme.lookahead': '1.2.0' } }) === null, 'a pin refuses every other version');
  ok(refusal(M(), { disabled: ['acme.lookahead'] }).code === 'disabled', 'an emergency disable refuses the extension');
  ok(refusal(M(), { allow: 'company' }).code === 'company_only' && refusal(M(), { allow: 'company' }, { company: true }) === null, 'company only: our own package runs, an imported one does not');
  ok(refusal(M(), { allow: 'verified' }).code === 'verified_only' && refusal(M(), { allow: 'verified' }, { verified: true }) === null, 'verified only: a verified author (a record the uploader cannot write) runs');
  ok(refusal(M({ author: { name: 'V', verified: true } }), { allow: 'verified' }).code === 'verified_only', 'verified only: author.verified in the manifest does not count');
  ok(trustOf({ origin: { org: 3, company: true } }).company && !trustOf({}).company && !trustOf(null).verified, 'trustOf reads the install origin; a file install is neither company nor verified');
  const kl = [{ key: 'acme.lookahead', version: '1.2.0', reason: 'leaks dates' }];
  const k = refusal(M(), DEFAULT_POLICY, { killList: kl });
  ok(k.code === 'killed' && /leaks dates/.test(k.message) && refusal(M({ version: '1.3.0' }), DEFAULT_POLICY, { killList: kl }) === null, 'a kill-list row stops that version only');
  ok(killedBy([{ key: 'acme.lookahead', version: '' }], 'acme.lookahead', '9.0.0') !== null, 'a row with no version stops every version');
  ok(refusal(M(), { disabled: ['acme.lookahead'] }, { killList: kl }).code === 'killed', 'the kill list wins over every other reason');
}

// ---------- effectiveManifest and allows ----------
{
  const m = M({ engine: [{ id: 'prio', point: 'priority.rule', file: 'rules/a.json' }], agentTools: [{ name: 'lookahead' }] });
  ok(isDeepStrictEqual(effectiveManifest(m, DEFAULT_POLICY), m), 'the default policy runs the manifest as it is (same fields)');
  const e = effectiveManifest(m, { engineRules: false });
  ok(e.engine.length === 0 && e.agentTools.length === 1 && m.engine.length === 1, 'engine rules off: no engine entries (the stored manifest is untouched)');
  ok(effectiveManifest(m, { agents: false }).agentTools.length === 0, 'agents off: no agent tools');
  ok(allows({}, 'devtools').ok && allows({ devTools: false }, 'devtools').code === 'devtools_off', 'Dev Tools switch');
  ok(allows({ versionsOnly: true }, 'workingCopy').code === 'versions_only', 'versions only: no working copy');
  const a = allows({ approval: true }, 'install', { role: 'planner' });
  ok(!a.ok && a.request === true && allows({ approval: true }, 'install', { role: 'admin' }).ok, 'approval: a planner sends a request, an admin installs');
  ok(allows({ publicStore: false }, 'publicStore').code === 'public_store_off' && allows({ agents: false }, 'agents').code === 'agents_off', 'public store and agents switches');
  ok(licencePermitsFork('MIT') && licencePermitsFork('GPL-3.0-or-later') && licencePermitsFork('fork-allowed') && !licencePermitsFork('Proprietary') && !licencePermitsFork(''), 'fork licence rule');
}

// ---------- the static scan ----------
{
  const html = (code) => ({ 'board/index.html': enc('<!doctype html>\n<script>\n' + code + '\n</script>') });
  const hit = (code) => scanPackage(M(), html(code)).findings.map(f => f.rule + '@' + f.line).join();
  ok(hit('eval("1")') === 'eval@3' && hit('new Function("x")') === 'Function constructor@3' && hit('import("./a.js")') === 'dynamic import@3', 'eval, Function and dynamic import, with the line');
  ok(hit('importScripts("a.js")') === 'importScripts@3' && hit('x.constructor("y")') === 'constructor trick@3' && hit('document.domain = "a"') === 'document.domain@3', 'importScripts, constructor trick, document.domain');
  ok(hit('top.location.href = "x"') === 'parent / top access@3' && hit('window.parent.postMessage(1)') === 'parent / top access@3', 'parent / top access');
  ok(hit('const parent = el.parentNode; parent.appendChild(b); el.parentElement.remove();') === '', 'DOM code with parent passes');
  ok(hit('const big = "' + 'QUJD'.repeat(18000) + '";') === 'base64 blob over 50 KB@3' && hit('const small = "' + 'QUJD'.repeat(1000) + '";') === '', 'a base64 blob over 50 KB is refused, a small one passes');
  const r = scanPackage(M(), { ...html('let a = 1;'), 'data/table.json': enc('{"eval(": 1}'), 'logo.png': new Uint8Array([1, 2]) });
  ok(r.ok && r.scanned === 2, 'JSON data is not code; binary files are skipped');
  ok(!scanPackage(M({ commands: [{ id: 'go', kind: 'js', file: 'cmd/go.txt' }] }), { 'cmd/go.txt': enc('eval(1)') }).ok, 'a file the manifest runs is code whatever its extension');
  ok(['(0,eval)("1")', 'globalThis["ev"+"al"]()', 'w["par"+"ent"].postMessage(1)', 'setTimeout("code")', 'Reflect.construct(Function,["x"])'].every(c => hit(c) !== ''), 'indirect eval, names built from strings, string timers and Reflect.construct are refused');
  ok(hit('setTimeout(() => go(), 5); f(a["b"]); const s = "a" + "b"; typeof x === "function";') === '', 'ordinary timers, string keys and concatenation pass');
  ok(scanPackage(M(), { 'icon.svg': enc('<svg><script>top.location="x"</script></svg>') }).findings[0].rule === 'script in svg' && scanPackage(M(), { 'icon.svg': enc('<svg onload="x()"/>') }).findings.length === 1
    && scanPackage(M(), { 'icon.svg': enc('<svg viewBox="0 0 1 1"><path d="M0 0"/></svg>') }).ok, 'an svg with a script or an on* handler is refused, a plain one passes');
}

// ---------- device policy (no server) ----------
{
  ok(devicePolicy().allow === 'all', 'no stored policy: the default');
  setDevicePolicy({ blockT3: true });
  ok(devicePolicy().blockT3 === true && JSON.parse(localStorage.getItem(POLICY_KEY)).blockT3 === true, 'the device policy is stored and read back');
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  ok(devicePolicy(blocked).allow === 'all' && setDevicePolicy({ agents: false }, blocked).agents === false, 'blocked storage: the default, and a set still answers');
  const lp = await loadPolicy({ org: null });
  ok(lp.source === 'device' && lp.policy.blockT3 === true && lp.killList.length === 0, 'not connected: the device policy with an empty kill list');
  const calls = [];
  const request = async (method, path, body) => { calls.push(method + ' ' + path); return path.endsWith('/policy') && method === 'GET' ? { status: 200, body: { policy: { allow: 'company' }, killList: [{ key: 'acme.x', version: '' }] } } : { status: 200, body: { policy: body && body.policy } }; };
  const lo = await loadPolicy({ request, org: 7 });
  ok(lo.source === 'org' && lo.policy.allow === 'company' && lo.killList.length === 1 && calls[0] === 'GET /api/orgs/7/extensions/policy', 'connected: the organisation policy and the kill list from the server');
  const down = async () => ({ status: 0, body: { error: 'offline' } });
  const st = await loadPolicy({ request: down, org: 7 });
  ok(st.source === 'org' && st.stale === true && st.policy.allow === 'company' && st.killList.length === 1, 'server unreachable: the last org policy and kill list that loaded (a killed record stays refused)');
  const un = await loadPolicy({ request: down, org: 8 });
  ok(un.unavailable === true && un.killList.length === 0, 'server unreachable and nothing cached: unavailable (boot starts nothing)');
  const kl = await loadPolicy({ request: async (m, p) => (p === '/api/extensions/kill-list' ? { status: 200, body: { killList: [{ key: 'acme.k', version: '' }] } } : { status: 404, body: {} }), org: null });
  ok(kl.source === 'device' && kl.killList[0].key === 'acme.k', 'signed in without an organisation: the instance kill list is still read');
  ok((await loadPolicy({ request: down, org: null })).killList[0].key === 'acme.k', 'and kept when the server does not answer');
  ok((await orgStore({ org: null }).policy()).status === 0 && !orgStore({ org: null }).connected, 'not connected: the store answers status 0 and sends nothing');
  setDevicePolicy({});
}

// ---------- boot honours the policy and the kill list ----------
{
  const app = { wsFeatures: () => [] };
  const files = { 'board/index.html': enc('<!doctype html><h1>A</h1>') };
  const reg = openRegistry({ backend: memoryBackend() });
  await reg.install({ manifest: M(), files });
  await reg.install({ manifest: M({ key: 'acme.exporter', name: 'Exporter', scopes: ['schedule:read', 'files:export'], engine: [] }), files });
  await reg.install({ manifest: M({ key: 'acme.rules', name: 'Rules', scopes: ['schedule:read', 'engine:run'], engine: [{ id: 'prio', point: 'priority.rule', file: 'rules/prio.json' }] }), files: { ...files, 'rules/prio.json': enc('{}') } });
  const ids = () => runtimeFeatures().map(d => d.id).sort().join();
  const b = await bootExtensions(app, { registry: reg, policy: { blockT3: true, engineRules: false }, killList: [{ key: 'acme.lookahead', version: '', reason: 'test' }] });
  ok(ids() === 'x:acme.rules:board', 'killed and T3-blocked records register no window | ' + ids());
  ok(b.refused.get('acme.lookahead').code === 'killed' && b.refused.get('acme.exporter').code === 'blocked_t3', 'the reason of every refused record is kept');
  ok(recordOf('acme.rules').manifest.engine.length === 0 && (await reg.get('acme.rules')).manifest.engine.length === 1, 'engine rules off: the running record has no engine entries; the installed one keeps them');
  setDevicePolicy({ engineRules: true }); await tick(); // a policy change re-checks every record (the kill list stays)
  ok(ids() === 'x:acme.exporter:board,x:acme.rules:board' && !b.refused.has('acme.exporter') && b.refused.has('acme.lookahead'), 'a policy change starts what it now allows | ' + ids());
  ok(recordOf('acme.rules').manifest.engine.length === 1, 'engine rules back on: the engine entries run again');
  setDevicePolicy({ disabled: ['acme.rules'] }); await tick();
  ok(ids() === 'x:acme.exporter:board' && b.refused.get('acme.rules').code === 'disabled', 'an emergency disable stops a running extension | ' + ids());
  await reg.install({ manifest: M({ key: 'acme.late', name: 'Late', scopes: ['schedule:read', 'files:export'] }), files }); await tick();
  ok(ids() === 'x:acme.exporter:board,x:acme.late:board', 'a later install is checked against the current policy | ' + ids());
  b.off(); setDevicePolicy({ blockT3: true }); await tick();
  ok(ids() === 'x:acme.exporter:board,x:acme.late:board', 'after off() a policy change touches nothing');
  for (const r of await reg.list()) await reg.uninstall(r.key);
  setDevicePolicy({});
}
{
  // company only: a record the org store installed as the company's own starts, an imported one and a file install do not
  const files = { 'board/index.html': enc('<!doctype html><h1>A</h1>') }, reg = openRegistry({ backend: memoryBackend() });
  await reg.install({ manifest: M({ key: 'acme.own', name: 'Own' }), files }, { origin: { org: 3, company: true } });
  await reg.install({ manifest: M({ key: 'vendor.pack', name: 'Pack' }), files }, { origin: { org: 3, company: false } });
  await reg.install({ manifest: M({ key: 'acme.file', name: 'File' }), files });
  const b = await bootExtensions({ wsFeatures: () => [] }, { registry: reg, policy: { allow: 'company' }, killList: [] });
  ok(!b.refused.has('acme.own') && b.refused.get('vendor.pack').code === 'company_only' && b.refused.get('acme.file').code === 'company_only', 'company only: the company\'s own record starts, an imported one and a file install are refused');
  b.off();
  // the org policy cannot be loaded and nothing is cached: fail closed
  const b2 = await bootExtensions({ wsFeatures: () => [] }, { registry: reg, request: async () => ({ status: 0, body: {} }), org: 99 });
  ok([...b2.refused.values()].length === 3 && [...b2.refused.values()].every(x => x.code === 'policy_unavailable'), 'org policy unavailable: no extension starts');
  b2.off();
  for (const r of await reg.list()) await reg.uninstall(r.key);
}
{
  // nothing installed: the policy is never loaded (no server request at start)
  let asked = 0;
  const b = await bootExtensions({ wsFeatures: () => [] }, { registry: openRegistry({ backend: memoryBackend() }), request: async () => { asked++; return { status: 200, body: {} }; }, org: 3 });
  ok(asked === 0 && b.refused.size === 0, 'nothing installed: no policy request');
  b.off();
}

console.log(fail ? `test:plg-policy FAILED: ${fail} of ${pass + fail}` : `test:plg-policy passed: ${pass} checks`);
process.exit(fail ? 1 : 0);
