// PLG-051 / PLG-052 in the browser (dev server, UI_URL): Account menu -> Agents and MCP (F173) -> New connection (token shown once) -> Allow in
// this tab -> an outside agent (this script, over HTTP with the Bearer token) reads the CPM of the open project, proposes a change that shows
// as a card in the tab (nothing committed) -> Revoke -> 401. Then an installed extension with an agent tool: the chat answers "what starts in
// the next three weeks for each trade" from it, and MCP lists it as ext_<key>_<id>.
//   UI_URL=http://localhost:34171 node scripts/test-mcp-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:34171';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const sel = (id) => '[data-testid="' + id + '"]';
const rpc = (id, method, params) => ({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) });
const mcp = async (token, body) => { const r = await fetch(BASE + '/mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify(body) }); return { status: r.status, body: r.status === 202 ? null : await r.json().catch(() => null) }; };

const browser = await chromium.launch();
const errors = [];
const made = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 950 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('dialog', d => d.accept());
  await pg.goto(BASE);
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 120000 });
  if (await pg.locator(sel('login-gate')).count()) await pg.locator(sel('login-cancel')).evaluate(el => el.click());

  await pg.evaluate(() => window.__wsApp.wsOpen('F173', {}));
  await pg.waitForSelector(sel('f173'), { timeout: 30000 });
  ok(await pg.locator(sel('f173-noserver')).count() === 0, 'the dev server answers /api/mcp/connections');
  await pg.fill(sel('f173-name'), 'Claude Code (ui test)');
  await pg.click(sel('f173-create'));
  await pg.waitForSelector(sel('f173-config'), { timeout: 10000 });
  const cfg = JSON.parse(await pg.innerText(sel('f173-config')));
  const token = cfg.mcpServers.solvarium.headers.Authorization.replace('Bearer ', '');
  ok(/^smcp_/.test(token) && cfg.mcpServers.solvarium.url.endsWith('/mcp'), 'the connection shows its MCP config with the token once');
  const id = await pg.evaluate(async () => (await (await fetch('/api/mcp/connections')).json()).connections.filter(c => !c.revoked).pop().id);
  made.push(id);
  await pg.waitForSelector(sel('f173-allow-' + id), { timeout: 10000 });

  let r = await mcp(token, rpc(1, 'tools/call', { name: 'sol_cpm_current', arguments: {} }));
  ok(r.body && r.body.result && r.body.result.isError, 'before Allow the call fails (no tab)');
  await pg.click(sel('f173-allow-' + id));
  await pg.waitForSelector(sel('app-dialog-confirm'));
  await pg.click(sel('app-dialog-confirm'));
  await pg.waitForSelector(sel('f173-stop-' + id), { timeout: 10000 });
  r = await mcp(token, rpc(2, 'initialize', { protocolVersion: '2025-06-18' }));
  ok(r.status === 200 && r.body.result.serverInfo.name === 'solvarium', 'initialize');
  r = await mcp(token, rpc(3, 'tools/call', { name: 'sol_cpm_current', arguments: {} }));
  const n = await pg.evaluate(() => window.__wsApp.project.activities.length);
  ok(r.body && r.body.result && !r.body.result.isError && r.body.result.structuredContent.activities.length === n, 'after Allow the agent reads the CPM of the open project (' + n + ' activities)');
  const before = await pg.evaluate(() => JSON.stringify(window.__wsApp.project.activities.map(a => a.dur)));
  const actId = await pg.evaluate(() => window.__wsApp.project.activities.find(a => a.dur > 0).id);
  const tools = (await mcp(token, rpc(4, 'tools/list'))).body.result.tools;
  const pArg = Object.keys(tools.find(t => t.name === 'sol_changes_propose').inputSchema.properties)[0];
  r = await mcp(token, rpc(5, 'tools/call', { name: 'sol_changes_propose', arguments: { [pArg]: { label: 'Agent: longer first activity', edits: [{ activityId: actId, field: 'duration', after: 11 }] } } }));
  ok(r.body && r.body.result && r.body.result.structuredContent && r.body.result.structuredContent.proposed, 'the agent proposes');
  const card = await pg.evaluate(() => (window.__wsApp.state.agent.msgs || []).some(m => m.proposal && /longer first activity/.test(m.text || '')));
  ok(card, 'the proposal is a card in the tab');
  ok(await pg.evaluate(() => JSON.stringify(window.__wsApp.project.activities.map(a => a.dur))) === before, 'nothing was committed');
  ok(/1|2|3/.test(await pg.innerText(sel('f173-row-' + id))), 'the row counts the calls');

  // PLG-052: an extension with an agent tool
  await pg.evaluate(async () => {
    const { sharedRegistry } = await import('/src/plugins/extBoot.js');
    const enc = (s) => new TextEncoder().encode(s);
    await sharedRegistry().install({
      manifest: { key: 'acme.lookahead-tool', name: 'Acme look-ahead tool', version: '1.0.0', apps: ['solvarium'], author: { name: 'Acme Planning' }, scopes: ['schedule:read'],
        commands: [{ id: 'lookahead', name: 'Next three weeks', kind: 'js', file: 'commands/lookahead.js', placements: [{ at: 'palette' }] }],
        agentTools: [{ id: 'lookahead_for', tier: 'T0', command: 'lookahead', description: 'Activities that start in the next three weeks, for each trade' }] },
      files: { 'commands/lookahead.js': enc("const cpm = await sol.cpm.current();\nconst soon = cpm.activities.filter(a => a.es <= 15).map(a => a.id);\nreturn { window: '3 weeks', activities: soon.length };\n") },
    });
  });
  await pg.waitForFunction(() => window.__wsApp._xTools && window.__wsApp._xTools.has('acme.lookahead-tool'), null, { timeout: 20000 });
  ok(true, 'the started extension is an agent tool source');
  const tl = (await mcp(token, rpc(6, 'tools/list'))).body;
  ok(tl.result.tools.some(t => t.name === 'ext_acme_lookahead_tool_lookahead_for'), 'MCP lists the extension tool');
  r = await mcp(token, rpc(7, 'tools/call', { name: 'ext_acme_lookahead_tool_lookahead_for', arguments: {} }));
  ok(r.body && r.body.result && !r.body.result.isError && r.body.result.structuredContent.window === '3 weeks', 'the agent runs the extension tool in the tab');
  const n0 = await pg.evaluate(() => window.__wsApp.state.agent.msgs.length);
  await pg.evaluate(() => window.__wsApp.agentSend ? window.__wsApp.agentSend('What starts in the next three weeks for each trade?') : null);
  const sent = await pg.evaluate(() => typeof window.__wsApp.agentSend === 'function');
  if (sent) {
    await pg.waitForFunction((k) => window.__wsApp.state.agent.msgs.length > k + 1 && !window.__wsApp.state.agent.busy, n0, { timeout: 60000 });
    const last = await pg.evaluate(() => window.__wsApp.state.agent.msgs.slice(-1)[0]);
    ok(/Acme look-ahead tool/.test(last.text) && /"activities"/.test(last.text) && last.mode === 'extension:acme.lookahead-tool', 'the chat answers from the extension tool: ' + String(last.text).slice(0, 80).replace(/\n/g, ' '));
  } else ok(false, 'agentSend is on the app');
  await pg.evaluate(async () => { const { sharedRegistry } = await import('/src/plugins/extBoot.js'); await sharedRegistry().uninstall('acme.lookahead-tool'); });

  await pg.click(sel('f173-revoke-' + id));
  await pg.waitForSelector(sel('app-dialog-confirm'));
  await pg.click(sel('app-dialog-confirm'));
  await pg.waitForFunction((i) => !document.querySelector('[data-testid="f173-revoke-' + i + '"]'), id, { timeout: 10000 });
  ok((await mcp(token, rpc(8, 'ping'))).status === 401, 'after Revoke the token gets 401');
  ok(!errors.length, 'no page error: ' + errors.join(' | '));
} finally {
  await browser.close();
}
console.log(fails ? 'FAIL ' + fails : 'ok');
process.exit(fails ? 1 : 0);
