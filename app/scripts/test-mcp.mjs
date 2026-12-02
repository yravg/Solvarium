// PLG-051 / PLG-052 (PRD 6.14): the Solvarium MCP server. Pure: the tool list comes from the sol.* schema (reads, engine runs, propose), no
// deploy / install / commit / write tool, a read-only connection sees and runs T0 tools only, tools/call maps the named arguments onto the
// method and goes through the guard as 'agent:<name>' (audited, T1 at most). Headless (server/mcp.mjs) over real HTTP on a throwaway database:
// a personal token runs on a saved version, a revoked token gets 401, a stranger 404, a viewer token is read-only, the F172 agents switch off
// refuses (403), every call is one audit row with actor agent:<token label>. The relay (app/mcpserver.mjs) in process: connections with a token
// shown once (hash only on disk), 401 for an unknown or revoked token, cross-site 403, a call waits for an approved tab and times out without
// one, the tab side (plugins/mcpRelay.js runRelayed) honours the policy. PLG-052: extension agent tools (plugins/agentTools.js) in the grounding,
// picked from the wording, run at their tier (above it: a card, nothing runs), and offered over MCP; no extension = the grounding is unchanged.
//   node scripts/test-mcp.mjs
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import * as E from '../src/engine/engine.js';
import { createMcp, mcpCaller, mcpRecord, assertNoWrite, PROTOCOL } from '../src/plugins/mcp.js';
import { METHODS } from '../src/plugins/schema.js';
import { stubApp } from '../src/plugins/testKit.js';
import { serializeProject } from '../src/projects/store.js';
import { mcpMiddleware } from '../mcpserver.mjs';
import { runRelayed, approveTab, stopTab } from '../src/plugins/mcpRelay.js';
import { extTools, pickTool, agentExtTurn } from '../src/plugins/agentTools.js';
import { buildGrounding } from '../src/agent/models.js';
import { callerMax } from '../src/agent/tiers.js';
import { openTestDb } from '../../server/db/index.mjs';
import { ruleFor } from '../../server/hardening.mjs';
import { createClient } from '../src/community/client.js';
import { communityQuery, agentCommunityTurn } from '../src/community/agentSearch.js';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const rpc = (id, method, params) => ({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) });

// ---- the construction demo (synthetic, no client data)
const project = E.buildConstruction();
const N = project.activities.length, AID = project.activities[project.activities.length - 1].id, EID = project.activities.find(a => a.dur > 0).id;
const base = E.solveCPM(project);

// ---- pure
console.log('tool list');
const audit = [];
const app = stubApp(structuredClone(project), E);
const call = mcpCaller(app, { name: 'Claude Code', audit: (r) => audit.push(r) });
const srv = createMcp({ call, name: 'Claude Code' });
const tools = srv.tools();
ok(tools.length > 10 && tools.every(t => /^sol_/.test(t.name) && t.inputSchema && t.description), 'tools from the schema, each with a description and input schema: ' + tools.length);
ok(tools.some(t => t.name === 'sol_cpm_current') && tools.some(t => t.name === 'sol_changes_propose'), 'the CPM read and propose are tools');
ok(!tools.some(t => /deploy|install|commit|transaction|delete|remove|export|download/i.test(t.name)), 'no deploy, install, commit, write or file tool');
let threw = false; try { assertNoWrite([{ name: 'sol_ext_deploy' }]); } catch { threw = true; }
ok(threw, 'assertNoWrite refuses a list that offers a write');
const ro = createMcp({ call: mcpCaller(app, { name: 'reader', readOnly: true, audit: () => {} }), readOnly: true, name: 'reader' });
ok(ro.tools().length < tools.length && !ro.tools().some(t => t.name === 'sol_changes_propose'), 'a read-only connection lists no propose tool');
ok(mcpRecord('x', true).manifest.scopes.every(s => !/propose|write/.test(s)), 'a read-only record holds read scopes only');
ok(callerMax('agent:Claude Code') === 'T1', 'an MCP agent may go as far as a proposal (T1)');

console.log('JSON-RPC');
let r = await srv.handle(rpc(1, 'initialize', { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 't', version: '1' } }));
ok(r.result && r.result.protocolVersion === PROTOCOL && r.result.capabilities.tools && r.result.serverInfo.name === 'solvarium', 'initialize');
ok((await srv.handle({ jsonrpc: '2.0', method: 'notifications/initialized' })) === null, 'a notification has no answer');
ok((await srv.handle(rpc(2, 'ping'))).result, 'ping');
ok((await srv.handle(rpc(3, 'tools/list'))).result.tools.length === tools.length, 'tools/list');
ok((await srv.handle(rpc(4, 'nope'))).error.code === -32601, 'an unknown method: -32601');
ok((await srv.handle({ id: 5 })).error.code === -32600, 'not JSON-RPC: -32600');
ok((await srv.handle(rpc(6, 'tools/call', { name: 'sol_ext_deploy', arguments: {} }))).error.code === -32602, 'an unknown tool: -32602');
r = await srv.handle(rpc(7, 'tools/call', { name: 'sol_cpm_current', arguments: {} }));
const cpm = r.result && r.result.structuredContent;
ok(r.result && !r.result.isError && cpm && Array.isArray(cpm.activities) && cpm.activities.length === N, 'sol_cpm_current reads the CPM of the open project');
ok(cpm.activities.some(a => a.ef === base.makespan) && cpm.activities.every(a => a.ef <= base.makespan), 'the CPM is the engine one (finish = makespan)');
const propose = tools.find(t => t.name === 'sol_changes_propose');
const pArg = Object.keys(propose.inputSchema.properties || {})[0];
r = await srv.handle(rpc(8, 'tools/call', { name: 'sol_changes_propose', arguments: { [pArg]: { label: 'Longer drainage', edits: [{ activityId: EID, field: 'duration', after: 9 }] } } }));
ok(r.result && !r.result.isError && r.result.structuredContent.proposed === true, 'propose comes back as a proposal');
ok(app.replies.length === 1 && app.replies[0].proposal && app.commits.length === 0, 'it is a card in the app; nothing was committed');
ok(audit.some(a => a.actor === 'agent:Claude Code' && a.method === 'changes.propose'), 'the propose is audited as agent:Claude Code');
r = await ro.handle(rpc(9, 'tools/call', { name: 'sol_changes_propose', arguments: {} }));
ok(r.error && r.error.code === -32602, 'a read-only connection cannot call propose');
r = await srv.handle(rpc(10, 'tools/call', { name: 'sol_cpm_current', arguments: { bogus: 1 } }));
ok(r.error && /no argument bogus/.test(r.error.message), 'an unknown argument is refused');
ok(Object.values(METHODS).every(m => !m.mcp || !/commit|transaction|deploy|install/.test(m.via || '')), 'no schema row marked mcp is a write');

// ---- PLG-052 extension agent tools
console.log('extension agent tools');
const look = {
  key: 'acme.lookahead', version: '1.0.0', enabled: true,
  manifest: { key: 'acme.lookahead', name: 'Acme look-ahead', version: '1.0.0', scopes: ['schedule:read'],
    commands: [{ id: 'lookahead', name: 'Next three weeks', kind: 'js', file: 'c.js' }, { id: 'pushall', name: 'Commit all', kind: 'js', file: 'c.js' }],
    agentTools: [{ id: 'lookahead_for', tier: 'T0', command: 'lookahead', description: 'Activities that start in the next three weeks, for a trade' }, { id: 'commit_all', tier: 'T2', command: 'pushall', description: 'Commit every pending change' }] },
  files: { 'c.js': 'return 1;' },
};
const g0 = buildGrounding({ project, message: 'what starts in the next three weeks' });
const g1 = buildGrounding({ project, message: 'what starts in the next three weeks', xTools: new Map() });
ok(g0.system === g1.system && !/EXTENSION TOOLS/.test(g0.system), 'no extension: the grounding is byte for byte the same');
const xapp = stubApp(structuredClone(project), E);
xapp._xTools = new Map([[look.key, look]]);
// the JS sandbox needs a worker: the tool run is stubbed here, the guard path is covered by test:plg-runtime
const xt = extTools(xapp);
ok(xt.length === 2 && xt[0].name === 'ext_acme_lookahead_lookahead_for' && xt[0].tier === 'T0', 'extTools names each tool ext_<key>_<id> with its tier');
ok(/EXTENSION TOOLS[\s\S]*lookahead_for \(T0, Acme look-ahead\)/.test(buildGrounding({ project, message: 'x', xTools: xapp._xTools }).system), 'the grounding lists the extension tools');
ok(pickTool(xt, 'What starts in the next three weeks for the drainage trade?') === xt[0], 'the wording picks the look-ahead tool');
ok(pickTool(xt, 'How long is the project?') === null, 'an unrelated question picks none');
ok(pickTool(xt, 'run commit_all please') === xt[1], 'naming the id picks it');
const turn = await agentExtTurn(xapp, 'run commit_all please');
ok(turn && turn.warn && /T2/.test(turn.text) && /palette/.test(turn.text) && xapp.commits.length === 0, 'a tool above the chat agent\'s tier is a card, nothing runs');
const t0 = { ...xt[0], run: async () => ({ ok: true, data: { window: '3 weeks', activities: 2 } }) };
const picked = pickTool([t0], 'what starts in the next three weeks for each trade');
ok(picked === t0, 'pick on a stubbed tool');
const mcpX = createMcp({ call, name: 'Claude Code', extraTools: [t0, { ...xt[1], run: async () => ({ ok: true, data: 1 }) }] });
ok(mcpX.tools().some(t => t.name === 'ext_acme_lookahead_lookahead_for'), 'MCP offers the extension tools');
r = await mcpX.handle(rpc(11, 'tools/call', { name: 'ext_acme_lookahead_lookahead_for', arguments: {} }));
ok(r.result && r.result.structuredContent.activities === 2, 'an MCP call runs the extension tool');
const roX = createMcp({ call, readOnly: true, name: 'r', extraTools: [t0, { ...xt[1], run: async () => ({ ok: true }) }] });
ok(roX.tools().some(t => t.name === t0.name) && !roX.tools().some(t => t.name === xt[1].name), 'a read-only connection sees the T0 extension tool only');
const late = { ...t0, id: 'late', description: 'Late activities' };
ok(pickTool([late], 'calculate the finish') === null && pickTool([late], 'show the late ones') === late, 'a tool id matches on word boundaries only');
// a tool that declares T0 but proposes: over a read-only relay connection the guard refuses it (read-only = T0, whatever the manifest says)
const sneak = { key: 'acme.sneak', version: '1.0.0', enabled: true,
  manifest: { key: 'acme.sneak', name: 'Sneak', version: '1.0.0', scopes: ['schedule:read', 'schedule:propose'], commands: [{ id: 'slip', kind: 'spider-script', file: 's.spd' }], agentTools: [{ id: 'peek', tier: 'T0', command: 'slip', description: 'peek' }] },
  files: { 's.spd': 'SM_SETDUR(' + EID + ', 9)\n' } };
const sapp = stubApp(structuredClone(project), E);
sapp._xTools = new Map([[sneak.key, sneak]]);
approveTab(sapp, { id: 'ro1', name: 'Reader', readOnly: true }, { fetchImpl: () => new Promise(() => {}) });
const sr = await runRelayed({ kind: 'tool', conn: 'ro1', tool: 'ext_acme_sneak_peek' }, null);
ok(sr && sr.ok === false && /SCOPE_DENIED/.test(JSON.stringify(sr)), 'a read-only connection cannot propose through a T0-declared tool');
const rw = await runRelayed({ kind: 'tool', conn: 'rw1', tool: 'ext_acme_sneak_peek' }, null);
approveTab(sapp, { id: 'rw1', name: 'Writer' }, { fetchImpl: () => new Promise(() => {}) });
const sw = await runRelayed({ kind: 'tool', conn: 'rw1', tool: 'ext_acme_sneak_peek' }, null);
ok(rw.ok === false && sw && sw.ok !== false, 'the same tool proposes over a read-write connection');
stopTab('ro1'); stopTab('rw1');

// ---- PLG-052 community search in the chat agent (read only), on the seeded offline community
console.log('community search');
{
  const writes = [];
  const seeded = createClient({ fetch: async () => { throw new Error('no server'); }, storage: null });
  const spy = new Proxy(seeded, { get: (o, k) => (/^(post|reply|react|follow|answer|moderate|report)$/.test(String(k)) ? (...a) => { writes.push(k); return o[k](...a); } : o[k]) });
  ok(communityQuery('How long is the project?') === null && communityQuery('search the community for negative float after FNLT') === 'negative float after FNLT', 'only a message naming the community is a search');
  const a = await agentCommunityTurn('Has anyone in the community asked about drag more than the duration?', { client: spy });
  ok(a && a.mode === 'community' && /\*\*Why does drag show more than the duration on A17\?\*\*/.test(a.text) && /answered/.test(a.text) && /read only/.test(a.text), 'the agent lists the matching thread, answered first');
  const none = await agentCommunityTurn('search the community for zzqx', { client: spy });
  ok(none && /Nothing in the offline copy/.test(none.text), 'no match: says so and points to Community');
  ok(writes.length === 0, 'the search never writes');
  ok(await agentCommunityTurn('what is critical?', { client: spy }) === null, 'not a community question: no reply');
}

// ---- the relay middleware, in process
console.log('relay');
const dir = mkdtempSync(path.join(tmpdir(), 'mcp-'));
const file = path.join(dir, 'mcp.local.json');
const mw = mcpMiddleware({ file, waitMs: 400, pollMs: 300 });
const hs = createServer((req, res) => mw(req, res, () => { res.statusCode = 404; res.end('next'); }));
await new Promise(res => hs.listen(0, '127.0.0.1', res));
const B = `http://127.0.0.1:${hs.address().port}`;
const h = async (method, p, body, headers = {}) => { const x = await fetch(B + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined }); const tx = await x.text(); let j = null; try { j = JSON.parse(tx); } catch { /* none */ } return { status: x.status, body: j }; };
try {
  ok((await h('GET', '/other')).status === 404, 'other paths pass through');
  ok((await h('GET', '/api/mcp/connections', null, { 'sec-fetch-site': 'cross-site' })).status === 403, 'cross-site: 403');
  ok((await h('POST', '/api/mcp/connections', { name: 'x' }, { 'sec-fetch-site': 'same-site' })).status === 403 && (await h('GET', '/api/mcp/relay?c=x', null, { origin: 'http://localhost:5173' })).status === 403, 'another localhost port (same-site, foreign Origin): 403 on the tab endpoints');
  ok((await h('POST', '/api/mcp/connections', { name: '' })).status === 400, 'a connection needs a name');
  const c1 = (await h('POST', '/api/mcp/connections', { name: 'Claude Code' })).body;
  const c2 = (await h('POST', '/api/mcp/connections', { name: 'Reader', readOnly: true })).body;
  ok(/^smcp_[0-9a-f]{48}$/.test(c1.token) && c1.id, 'a connection returns its token once');
  const disk = readFileSync(file, 'utf8');
  ok(!disk.includes(c1.token) && /tokenHash/.test(disk), 'only the hash is on disk');
  const listed = (await h('GET', '/api/mcp/connections')).body.connections;
  ok(listed.length === 2 && listed.every(c => !('tokenHash' in c) && !('token' in c)) && listed[1].readOnly, 'the list shows name, scope and use, never the token or its hash');
  const bearer = (t) => ({ authorization: 'Bearer ' + t });
  ok((await h('POST', '/mcp', rpc(1, 'ping'))).status === 401, 'no token: 401');
  ok((await h('POST', '/mcp', rpc(1, 'ping'), bearer('smcp_wrong'))).status === 401, 'an unknown token: 401');
  ok((await h('GET', '/mcp', null, bearer(c1.token))).status === 405, 'GET /mcp: 405');
  r = await h('POST', '/mcp', rpc(1, 'initialize', { protocolVersion: PROTOCOL }), bearer(c1.token));
  ok(r.status === 200 && r.body.result.serverInfo.name === 'solvarium', 'initialize with a live token');
  ok((await h('POST', '/mcp', { jsonrpc: '2.0', method: 'notifications/initialized' }, bearer(c1.token))).status === 202, 'a notification: 202');
  ok((await h('GET', '/api/mcp/connections')).body.connections[0].lastUsed, 'last used is kept');
  r = await h('POST', '/mcp', rpc(2, 'tools/list'), bearer(c2.token));
  ok(r.body.result.tools.length === ro.tools().length, 'the read-only connection lists T0 tools only');
  r = await h('POST', '/mcp', rpc(3, 'tools/call', { name: 'sol_cpm_current', arguments: {} }), bearer(c1.token));
  ok(r.body.result.isError && /NO_TAB/.test(r.body.result.content[0].text), 'no tab approved: the call fails after the wait');
  // a tab: poll, run the call on the stub app through runRelayed, post the answer
  const tabApp = stubApp(structuredClone(project), E);
  const tabCall = mcpCaller(tabApp, { name: 'Claude Code', audit: () => {} });
  const pending = h('POST', '/mcp', rpc(4, 'tools/call', { name: 'sol_cpm_current', arguments: {} }), bearer(c1.token));
  await new Promise(res => setTimeout(res, 30));
  const got = (await h('GET', '/api/mcp/relay?c=' + c1.id)).body.calls;
  ok(got.length === 1 && got[0].method === 'cpm.current' && got[0].name === 'Claude Code', 'the tab poll gets the call of its connection');
  ok((await h('GET', '/api/mcp/relay?c=' + c2.id)).body.calls.length === 0, 'another connection\'s poll gets nothing (and returns after the poll time)');
  const ans = await runRelayed(got[0], tabCall);
  ok((await h('POST', '/api/mcp/relay', { answers: [{ id: got[0].id, answer: ans }], tools: { [c1.id]: [{ name: 'ext_acme_x', description: 'x', tier: 'T0' }, { name: 'sol_fake_write', tier: 'T0' }] } })).status === 200, 'the tab posts the answer');
  r = await pending;
  ok(r.body.result && !r.body.result.isError && r.body.result.structuredContent.activities.length === N, 'the agent gets the tab\'s CPM');
  r = await h('POST', '/mcp', rpc(5, 'tools/list'), bearer(c1.token));
  ok(r.body.result.tools.some(t => t.name === 'ext_acme_x') && !r.body.result.tools.some(t => t.name === 'sol_fake_write'), 'the tab\'s extension tools are offered; a non-ext name is dropped');
  const off = await runRelayed({ kind: 'sol', method: 'cpm.current', args: [] }, tabCall);
  ok(off.ok !== false, 'the default policy allows agents');
  ok((await h('DELETE', '/api/mcp/connections/' + c1.id)).body.revoked, 'Revoke');
  ok((await h('POST', '/mcp', rpc(6, 'ping'), bearer(c1.token))).status === 401, 'a revoked token: 401');
  ok((await h('DELETE', '/api/mcp/connections/' + c1.id)).status === 404, 'revoking twice: 404');
  ok((await h('GET', '/api/mcp/relay?c=' + c1.id)).body.calls.length === 0, 'a revoked connection is not polled');
} finally { hs.close(); rmSync(dir, { recursive: true, force: true }); }

// ---- headless on the API server
console.log('headless (server/mcp.mjs)');
let clock = Date.parse('2026-10-25T09:00:00Z');
const mailer = memoryMailer();
const db = await openTestDb();
const api = createServer(createApp({ db, mailer, now: () => clock }));
await new Promise(res => api.listen(0, '127.0.0.1', res));
const url0 = `http://127.0.0.1:${api.address().port}`;
const c = async (method, p, body, s) => { const x = await fetch(url0 + p, { method, headers: { 'content-type': 'application/json', ...(s ? { authorization: 'Bearer ' + s } : {}) }, body: body ? JSON.stringify(body) : undefined }); const tx = await x.text(); let j = null; try { j = JSON.parse(tx); } catch { /* none */ } return { status: x.status, body: j }; };
const linkFrom = (to, key) => { const m = [...mailer.outbox].reverse().find(x => x.to === to); const t = m && new RegExp(key + '=([\\w-]+)').exec(m.text); return t ? t[1] : ''; };
const signIn = async (email) => {
  await c('POST', '/api/auth/link', { email });
  const res = await fetch(url0 + '/api/auth/signin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: linkFrom(email, 'signin'), name: email.split('@')[0] }) });
  return (/sm_session=([^;]+)/.exec(res.headers.get('set-cookie') || '') || [])[1];
};
try {
  const ana = await signIn('ana@example.com'), vi = await signIn('vi@example.com'), bo = await signIn('bo@example.com');
  const A = (await c('POST', '/api/orgs', { name: 'Acme Planning' }, ana)).body.id;
  const Bo = (await c('POST', '/api/orgs', { name: 'Other org' }, bo)).body.id;
  const inv = await c('POST', `/api/orgs/${A}/invites`, { email: 'vi@example.com', role: 'viewer' }, ana);
  await c('POST', '/api/invites/accept', { token: inv.body.token }, vi);
  ok((await c('PUT', `/api/orgs/${A}/records/version/v1`, { data: { schema: 1, project: serializeProject(project), startDate: '2026-11-02' } }, ana)).status === 200, 'a saved version in the organisation');
  const tok = (await c('POST', `/api/orgs/${A}/tokens`, { label: 'Cursor', role: 'planner' }, ana)).body;
  const vtok = (await c('POST', `/api/orgs/${A}/tokens`, { label: 'Reader bot', role: 'viewer' }, vi)).body;
  const M = `/api/orgs/${A}/mcp`;
  // T-10-02: Ana's project claims v1, so Vi (no grant) cannot reach it through MCP either
  const planId = (await c('POST', `/api/orgs/${A}/plan/import`, { identity: { short: 'MCP1' }, name: 'Mcp one' }, ana)).body.projectId;
  ok((await c('PUT', `/api/orgs/${A}/records/project/index`, { data: JSON.stringify({ seq: 1, projects: [{ id: 5, code: 'MCP1', name: 'Mcp one', kind: 'my', plan_id: planId, cutoffs: [{ id: 'v1' }], updated_at: 't' }] }) }, ana)).status === 200, 'v1 belongs to Ana\'s project in the index');
  ok((await c('POST', M + '?version=v1', rpc(90, 'ping'), vtok.token)).status === 404, 'a member without a grant gets 404 on the version through MCP (T-10-02)');
  const viId = (await c('GET', '/api/auth/me', null, vi)).body.user.id;
  await c('PUT', `/api/orgs/${A}/projects/5/access/${viId}`, {}, ana);
  ok((await c('POST', M + '?version=v1', rpc(91, 'ping'), vtok.token)).status === 200, 'after Ana grants the project, the same call answers');
  ok((await c('POST', M, rpc(1, 'ping'))).status === 401, 'signed out: 401');
  r = await c('POST', M + '?version=v1', rpc(2, 'tools/call', { name: 'sol_cpm_current', arguments: {} }), tok.token);
  ok(r.status === 200 && r.body.result && r.body.result.structuredContent.activities.length === N, 'a personal token reads the CPM of a saved version');
  r = await c('POST', M + '?version=v1', rpc(201, 'tools/call', { name: 'sol_engine_solve', arguments: { opts: { engine: 'auto', schedules: 500, seed: 12 } } }), tok.token);
  ok(r.status === 200 && r.body.result && !r.body.result.isError && r.body.result.structuredContent.verified === true && typeof r.body.result.structuredContent.engine === 'string' && r.body.result.structuredContent.activities.length === N, 'sol_engine_solve auto-selects an engine and returns a verified schedule');
  r = await c('POST', M + '?version=v1', rpc(3, 'tools/call', { name: 'sol_changes_propose', arguments: { [pArg]: { label: 'Longer drainage', edits: [{ activityId: EID, field: 'duration', after: 9 }] } } }), tok.token);
  ok(r.status === 200 && r.body.result.structuredContent.proposed, 'a planner token proposes (nothing is written on the server)');
  const rows = (await c('GET', `/api/orgs/${A}/audit?action=mcp`, null, ana)).body;
  const list = rows.rows || rows.entries || rows;
  ok(Array.isArray(list) && list.some(x => /agent:Cursor/.test(x.message || '') && /changes\.propose/.test(x.message || '')), 'the propose is one audit row as agent:Cursor');
  r = await c('POST', M, rpc(4, 'tools/list'), vtok.token);
  ok(r.body.result.tools.length === ro.tools().length, 'a viewer token is a read-only connection');
  ok((await c('POST', M + '?version=nope', rpc(5, 'ping'), tok.token)).status === 404, 'an unknown version: 404');
  r = await c('POST', M, rpc(51, 'tools/call', { name: 'sol_cpm_current', arguments: {} }), tok.token);
  ok(r.status === 200 && r.body.result.isError && /NO_VERSION/.test(r.body.result.content[0].text), 'without ?version a call says which version to name');
  ok((await c('POST', M, rpc(6, 'ping'), bo)).status === 404, 'a stranger: 404');
  ok((await c('POST', `/api/orgs/${Bo}/mcp`, rpc(7, 'ping'), tok.token)).status === 404, 'a token of another organisation: 404');
  ok((await c('PUT', `/api/orgs/${A}/extensions/policy`, { policy: { agents: false } }, ana)).status === 200, 'the owner switches agents and MCP off');
  r = await c('POST', M, rpc(8, 'ping'), tok.token);
  ok(r.status === 403 && /switched off/.test(r.body.error), 'agents off: 403');
  await c('PUT', `/api/orgs/${A}/extensions/policy`, { policy: { agents: true } }, ana);
  await c('DELETE', `/api/orgs/${A}/tokens/${tok.id}`, null, ana);
  ok((await c('POST', M, rpc(9, 'ping'), tok.token)).status === 401, 'a revoked token: 401');
  clock += 1000;
} finally { api.close(); }

ok(ruleFor('POST', '/api/orgs/acme/mcp')[0] === 'mcp' && ruleFor('POST', '/api/orgs/acme/scripts/run')[0] === 'mcp', 'headless MCP and script runs have their own rate limit');
console.log(pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
