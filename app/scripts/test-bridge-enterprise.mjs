// Bridge enterprise layer (BRG-13..17): portable plan API, toolset-scoped keys, OAuth 2.1 (RFC 9728 / 8414 / 7591, PKCE S256),
// request ids, access log, /metrics, and the client SDK. Expected values are computed by hand in the comments.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { workspace, BridgeError } from '../../server/bridge/core.mjs';
import { solvBridge } from '../../server/bridge/index.mjs';
import { createHttpServer, keyStore } from '../../server/bridge/http.mjs';
import { createSolvClient, SolvError } from '../../server/bridge/client.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };
const code = async (f) => { try { await f(); return 'none'; } catch (e) { return e instanceof BridgeError ? e.code : 'thrown: ' + e.message; } };
const dir = mkdtempSync(join(tmpdir(), 'solv-ent-')), ws = workspace(join(dir, 'ws')), log = join(dir, 'bridge.log');
const b = solvBridge({ ws, log }), L = { write: false, remote: false }, call = (t, a, c = L) => b.call(t, a, c);

// 2027-01-04 is a Monday; Wednesday 2027-01-06 is a holiday. Crane capacity 1.
// A 2d crane, B 3d crane, C 1d after A and B (FS), M milestone after C.
// CPM:  A Mon 4 - Tue 5; B Mon 4, Tue 5, (Wed off), Thu 7; C Fri 8; M on Fri 8 (0 d). Finish 2027-01-08. Critical B, C, M; A has float.
// AIRL (LST): B first (LS day 0), A after it: Fri 8, Mon 11; C Tue 12. Levelled finish 2027-01-12.
const PLAN = {
  name: 'Crane test', start: '2027-01-04',
  calendar: { workweek: [1, 1, 1, 1, 1, 0, 0], holidays: ['2027-01-06'] },
  resources: [{ id: 'CRANE', name: 'Tower crane', capacity: 1 }],
  tasks: [
    { id: 'A', name: 'Lift steel', duration: 2, resources: { CRANE: 1 } },
    { id: 'B', name: 'Lift precast', duration: 3, resources: { CRANE: 1 } },
    { id: 'C', name: 'Close up', duration: 1, depends: ['A', 'B'] },
    { id: 'M', name: 'Handover', duration: 0, depends: ['C'] },
  ],
};

try {
  console.log('— BRG-13 portable plan —');
  {
    const r = await call('solv.plan.solve', { plan: PLAN });
    const t = Object.fromEntries(r.tasks.map(x => [x.id, x]));
    ok(r.cpm.finish === '2027-01-08' && r.levelled.finish === '2027-01-12', 'CPM finish 2027-01-08, resource-constrained finish 2027-01-12 (crane cap 1)');
    ok(t.B.start === '2027-01-04' && t.B.finish === '2027-01-07', 'the holiday on Wed 6 Jan stretches B (3 working days) to Thu 7 Jan');
    ok(t.A.levelledStart === '2027-01-08' && t.A.levelledFinish === '2027-01-11' && t.C.levelledStart === '2027-01-12', 'levelling moves A after B (Fri 8, over the weekend to Mon 11) and C to Tue 12');
    ok(JSON.stringify(r.critical) === '["B","C","M"]' && t.A.totalFloat > 0 && !t.A.critical, 'critical path B, C, M; A has float');
    ok(t.M.start === t.M.finish && t.M.milestone === true, 'a 0-day task is a milestone (start = finish)');
    const crane = r.resources.find(x => x.id === 'CRANE');
    ok(crane.peakCpm === 2 && crane.peakLevelled === 1 && crane.overloads.length === 1 && crane.overloads[0].from === '2027-01-04', 'crane peak 2 unlevelled (overload from 4 Jan), 1 levelled');
    ok(r.levelled.delayDays === 4, 'levelling adds 4 calendar days');

    const links = await call('solv.plan.solve', { plan: { start: '2027-01-04', tasks: [{ id: 'X', duration: 3 }, { id: 'Y', duration: 1, depends: ['X:SS+1'] }, { id: 'Z', duration: 1, depends: [{ on: 'X', type: 'FF', lag: 2 }] }, { id: 'K', duration: 1, constraint: { type: 'SNET', date: '2027-01-12' } }] } });
    const T = Object.fromEntries(links.tasks.map(x => [x.id, x]));
    ok(T.Y.start === '2027-01-05', '"X:SS+1": Y starts one working day after X starts (Tue 5 Jan)');
    ok(T.Z.finish === '2027-01-08', 'FF +2: Z finishes two working days after X (Wed 6) = Fri 8 Jan (no holiday here)');
    ok(T.K.start === '2027-01-12', 'SNET 2027-01-12 holds K until Tue 12 Jan');
    ok(links.levelled === null, 'no resources: no levelled plan');

    ok(await code(() => call('solv.plan.solve', { plan: { start: '2027-01-04', tasks: [{ id: 'A', duration: 1, depends: ['Q'] }] } })) === 'invalid_input', 'an unknown dependency is invalid_input');
    ok(await code(() => call('solv.plan.solve', { plan: { start: '2027-01-04', tasks: [{ id: 'A', duration: 1, depends: ['B'] }, { id: 'B', duration: 1, depends: ['A'] }] } })) === 'invalid_input', 'a cycle is invalid_input');
    ok(await code(() => call('solv.plan.solve', { plan: { start: '2027-01-04', tasks: [{ id: 'A', duration: 1 }, { id: 'A', duration: 2 }] } })) === 'invalid_input', 'a duplicate task id is invalid_input');
    ok(await code(() => call('solv.plan.solve', { plan: { start: '2027-01-04', tasks: [{ id: 'A', duration: 1, resources: { NOPE: 1 } }] } })) === 'invalid_input', 'an unknown resource is invalid_input');

    const opt = await call('solv.plan.solve', { plan: PLAN, options: { optimize: { iterations: 200, seed: 1 } } });
    ok(opt.levelled.finish <= r.levelled.finish && opt.levelled.engine === 'airl-optimized', 'optimize never finishes later than the LST rule');
    const st = await call('solv.plan.stage', { plan: PLAN });
    ok(/^p-[0-9a-f]{8}$/.test(st.id), 'solv.plan.stage stages the plan for the deeper tools');
    const cpm = await call('solv.schedule.cpm', { project: st.id });
    ok(cpm.plan.finish === '2027-01-08', 'the staged plan gives the same CPM finish through solv.schedule.cpm');
    const again = await call('solv.plan.solve', { plan: PLAN });
    ok(JSON.stringify(again) === JSON.stringify(r), 'deterministic: the same plan gives the same answer');
  }

  console.log('— BRG-14 toolsets —');
  {
    ok(b.list({ toolsets: ['plan'] }).map(t => t.name).sort().join() === 'solv.plan.solve,solv.plan.stage,solv.server.info', 'toolsets [plan] lists only solv.plan.* (and solv.server.info)');
    ok(await code(() => call('solv.project.list', {}, { toolsets: ['plan'] })) === 'forbidden', 'a tool outside the toolsets is forbidden');
    ok(b.list({}).length === b.list({ toolsets: ['*'] }).length, 'no toolsets or "*" means every tool');
  }

  console.log('— BRG-15/16 HTTP: OAuth 2.1, request ids, metrics —');
  {
    const ks = keyStore(join(dir, 'keys.json')), A = ks.add('milestone', 'pro', ['plan', 'project']), B = ks.add('other', 'pro');
    ok(ks.list().find(k => k.id === A.id).toolsets.join() === 'plan,project' && ks.list().find(k => k.id === B.id).toolsets.join() === '*', 'keys carry toolsets (default *)');
    ok(await code(() => ks.add('x', 'pro', ['nope'])) === 'invalid_input', 'an unknown toolset is refused');
    const srv = createHttpServer({ bridge: b, keys: ks, env: { SOLV_METRICS_TOKEN: 'm-secret', SOLV_ACCESS_LOG: join(dir, 'access.log'), SOLV_OAUTH_FILE: join(dir, 'oauth.json') } });
    await new Promise(r => srv.listen(0, '127.0.0.1', r));
    const base = 'http://127.0.0.1:' + srv.address().port, url = base + '/mcp';
    const post = (tok, body, headers = {}) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...(tok ? { authorization: 'Bearer ' + tok } : {}), ...headers }, body: JSON.stringify(body) });
    const rpc = (id, method, params) => ({ jsonrpc: '2.0', id, method, params });

    const u = await post(null, rpc(1, 'ping'));
    ok(u.status === 401 && u.headers.get('www-authenticate').includes('resource_metadata="' + base + '/.well-known/oauth-protected-resource"'), '401 names the protected resource metadata (RFC 9728)');
    const prm = await (await fetch(base + '/.well-known/oauth-protected-resource')).json();
    ok(prm.resource === url && prm.authorization_servers[0] === base && prm.scopes_supported.includes('plan'), 'protected resource metadata: resource, authorization server, scopes');
    const asm = await (await fetch(base + '/.well-known/oauth-authorization-server')).json();
    ok(asm.issuer === base && asm.code_challenge_methods_supported.join() === 'S256' && asm.registration_endpoint === base + '/register' && asm.grant_types_supported.includes('refresh_token'), 'authorization server metadata (RFC 8414): S256 only, registration, refresh');

    const reg = (body) => fetch(base + '/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    ok((await reg({ redirect_uris: ['http://evil.example/cb'] })).status === 400 && (await reg({})).status === 400, 'registration refuses a plain-http non-loopback redirect and a missing one');
    const cr = await reg({ client_name: 'Claude', redirect_uris: ['http://127.0.0.1:9/cb'] }), client = await cr.json();
    ok(cr.status === 201 && /^solvc_/.test(client.client_id) && client.token_endpoint_auth_method === 'none', 'dynamic client registration (RFC 7591): public client');

    const verifier = randomBytes(32).toString('base64url'), challenge = createHash('sha256').update(verifier).digest('base64url');
    const q = new URLSearchParams({ response_type: 'code', client_id: client.client_id, redirect_uri: 'http://127.0.0.1:9/cb', code_challenge: challenge, code_challenge_method: 'S256', state: 'st8', scope: 'plan project', resource: url });
    const page = await fetch(base + '/authorize?' + q);
    const html = await page.text(), nonce = (/name="nonce" value="([\w-]+)"/.exec(html) || [])[1];
    ok(page.status === 200 && nonce && page.headers.get('x-frame-options') === 'DENY' && html.includes('Claude'), 'the consent page names the client, carries a one-time nonce and cannot be framed');
    ok((await fetch(base + '/authorize?' + new URLSearchParams({ ...Object.fromEntries(q), redirect_uri: 'http://127.0.0.1:9/other' }))).status === 400, 'an unregistered redirect_uri is 400, never a redirect');
    ok((await fetch(base + '/authorize?' + new URLSearchParams({ ...Object.fromEntries(q), code_challenge_method: 'plain' }))).status === 400, 'PKCE plain is refused');
    const consent = (form) => fetch(base + '/authorize', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form) });
    const bad = await consent({ nonce, key: 'solv_' + 'x'.repeat(32) });
    ok(bad.status === 401 && !bad.headers.get('location'), 'a wrong key at consent gives no code');
    const nonce2 = (/name="nonce" value="([\w-]+)"/.exec(await bad.text()) || [])[1];
    const good = await consent({ nonce: nonce2, key: A.key });
    const loc = new URL(good.headers.get('location') || 'http://x/'), authCode = loc.searchParams.get('code');
    ok(good.status === 302 && loc.origin + loc.pathname === 'http://127.0.0.1:9/cb' && loc.searchParams.get('state') === 'st8' && authCode, 'consent with a valid key redirects with code and state');
    ok((await consent({ nonce: nonce2, key: A.key })).status === 400, 'the consent nonce is single use');

    const token = (form) => fetch(base + '/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form) });
    const tf = { grant_type: 'authorization_code', code: authCode, client_id: client.client_id, redirect_uri: 'http://127.0.0.1:9/cb' };
    const wrong = await token({ ...tf, code_verifier: randomBytes(32).toString('base64url') });
    ok(wrong.status === 400 && (await wrong.json()).error === 'invalid_grant', 'a wrong PKCE verifier is invalid_grant (and burns the code)');
    const q2 = new URLSearchParams({ ...Object.fromEntries(q), state: 's2' });
    const n3 = (/name="nonce" value="([\w-]+)"/.exec(await (await fetch(base + '/authorize?' + q2)).text()) || [])[1];
    const code2 = new URL((await consent({ nonce: n3, key: A.key })).headers.get('location')).searchParams.get('code');
    const tr = await token({ ...tf, code: code2, code_verifier: verifier }), tk = await tr.json();
    ok(tr.status === 200 && tk.token_type === 'Bearer' && /^solvat_/.test(tk.access_token) && /^solvrt_/.test(tk.refresh_token) && tk.expires_in === 3600 && tk.scope === 'plan project', 'the code and verifier give a 1 h access token and a refresh token');
    ok((await token({ ...tf, code: code2, code_verifier: verifier })).status === 400, 'an authorization code is single use');

    const lst = await (await post(tk.access_token, rpc(2, 'tools/list'))).json();
    ok(lst.result.tools.every(t => /^solv\.(plan|project|server)\./.test(t.name)) && lst.result.tools.some(t => t.name === 'solv.plan.solve'), 'the OAuth token sees only its scopes (plan, project)');
    const imp = await (await post(A.key, rpc(3, 'tools/call', { name: 'solv.plan.stage', arguments: { plan: PLAN } }))).json();
    const seen = await (await post(tk.access_token, rpc(4, 'tools/call', { name: 'solv.project.list', arguments: {} }))).json();
    ok(seen.result.structuredContent.projects.some(p => p.id === imp.result.structuredContent.id), 'the OAuth token works in the tenant of the key that consented');
    const den = await (await post(tk.access_token, rpc(5, 'tools/call', { name: 'solv.schedule.cpm', arguments: { project: imp.result.structuredContent.id } }))).json();
    ok(den.result.isError && /^forbidden:/.test(den.result.content[0].text), 'a tool outside the scopes is a forbidden tool result');

    const rr = await token({ grant_type: 'refresh_token', refresh_token: tk.refresh_token, client_id: client.client_id }), tk2 = await rr.json();
    ok(rr.status === 200 && tk2.access_token !== tk.access_token && tk2.refresh_token !== tk.refresh_token, 'refresh gives a new pair');
    ok((await post(tk.access_token, rpc(6, 'ping'))).status === 401 && (await post(tk2.access_token, rpc(6, 'ping'))).status === 200, 'refreshing revokes the old access token');
    ok(!readFileSync(join(dir, 'oauth.json'), 'utf8').includes(tk2.access_token), 'only token hashes are stored');
    await fetch(base + '/revoke', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: tk2.access_token }) });
    ok((await post(tk2.access_token, rpc(7, 'ping'))).status === 401, 'POST /revoke (RFC 7009) kills a token');
    ok((await token({ grant_type: 'refresh_token', refresh_token: tk.refresh_token, client_id: client.client_id })).status === 400, 'refresh tokens rotate: the old one is dead');
    ok((await token({ grant_type: 'refresh_token', refresh_token: tk2.refresh_token, client_id: client.client_id })).status === 400, 'replaying a used refresh token revokes the whole sign-in (its newer refresh token too)');

    const rid = await post(B.key, rpc(8, 'ping'), { 'x-request-id': 'trace-123' });
    ok(rid.headers.get('x-request-id') === 'trace-123' && /^[0-9a-f]{16}$/.test((await post(B.key, rpc(8, 'ping'))).headers.get('x-request-id')), 'x-request-id is echoed, or one is made');
    ok((await post(B.key, rpc(8, 'ping'), { 'x-request-id': 'bad id!' })).headers.get('x-request-id') !== 'bad id!', 'an unsafe request id is replaced');
    const lines = readFileSync(join(dir, 'access.log'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
    const tl = lines.find(l => l.tool === 'solv.plan.stage');
    ok(tl && tl.status === 'ok' && tl.key === A.id && typeof tl.ms === 'number' && !JSON.stringify(lines).includes('Crane'), 'access log: one JSON line per request with key, tool, status, ms, never the arguments');
    ok((await fetch(base + '/metrics')).status === 401, '/metrics needs the metrics token');
    const met = await (await fetch(base + '/metrics', { headers: { authorization: 'Bearer m-secret' } })).text();
    await post(B.key, rpc(9, 'tools/call', { name: 'x",status="ok"} 9\nsolv_fake 1', arguments: {} }));
    const met2 = await (await fetch(base + '/metrics', { headers: { authorization: 'Bearer m-secret' } })).text();
    ok(!met2.includes('solv_fake') && /tool="unknown",status="unknown_tool"\} 1/.test(met2), 'an unknown tool name is counted as "unknown": no label injection, no unbounded label set');
    ok(/solv_tool_calls_total\{tool="solv.plan.stage",status="ok"\} 1/.test(met) && /solv_tool_calls_total\{tool="solv.schedule.cpm",status="forbidden"\} 1/.test(met) && met.includes('solv_tool_duration_seconds_sum'), '/metrics: Prometheus counters per tool and status, duration sums');

    console.log('— BRG-17 client SDK —');
    const c = createSolvClient({ url, token: A.key });
    const info = await c.connect();
    ok(info.serverInfo && info.serverInfo.name && info.protocolVersion, 'client connect does the initialize handshake');
    const solved = await c.plan(PLAN);
    ok(solved.levelled.finish === '2027-01-12', 'client.plan() solves a portable plan');
    let e1; try { await c.call('solv.schedule.cpm', { project: 'p-00000000' }); } catch (e) { e1 = e; }
    ok(e1 instanceof SolvError && e1.code === 'forbidden' && e1.requestId, 'a tool error throws SolvError with code and request id');
    let e2; try { await createSolvClient({ url, token: 'solv_' + 'y'.repeat(32) }).connect(); } catch (e) { e2 = e; }
    ok(e2 instanceof SolvError && e2.code === 'unauthorized' && e2.status === 401, 'a bad token throws SolvError unauthorized');
    let n = 0; const flaky = async (u2, o) => (++n === 1 ? new Response('{}', { status: 429, headers: { 'retry-after': '0' } }) : fetch(u2, o));
    ok((await createSolvClient({ url, token: B.key, fetch: flaky }).call('solv.datasets.list')).datasets && n === 3, 'the client retries a 429 after retry-after (429, initialize, call)');
    await new Promise(r => srv.close(r));
    const pubSrv = createHttpServer({ bridge: b, keys: ks, env: { SOLV_HTTP_PUBLIC: '1', SOLV_ACCESS_LOG: join(dir, 'access2.log'), SOLV_OAUTH_FILE: join(dir, 'oauth2.json') } });
    await new Promise(r => pubSrv.listen(0, '127.0.0.1', r));
    const pb = 'http://127.0.0.1:' + pubSrv.address().port;
    ok((await fetch(pb + '/.well-known/oauth-authorization-server', { headers: { host: 'localhost' } })).status === 404 && !(await fetch(pb + '/mcp', { method: 'POST', body: '{}' })).headers.get('www-authenticate').includes('resource_metadata'), 'a public bind without SOLV_PUBLIC_URL serves no OAuth, whatever the Host header says');
    await new Promise(r => pubSrv.close(r));
  }
} catch (e) { fail++; console.log('FAIL  thrown: ' + (e && e.stack || e)); }

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
