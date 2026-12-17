import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const caddy = read('deploy/caddy/Caddyfile.accounts');
const m = caddy.match(/@api\s+path_regexp\s+(\S+)/);
assert.ok(m, 'Caddyfile.accounts must define @api path_regexp');
const re = new RegExp(m[1]);

for (const p of [
  '/api/ai/setup',
  '/api/ai/providers/discover-local',
  '/api/ai/providers/ollama/test',
  '/api/ai/doctor/run',
  '/api/mcp/clients',
  '/api/mcp/clients/claude-code/test',
  '/api/skills/playbooks',
  '/api/chat/execute',
  '/api/chat/dry-run',
  '/api/chat/apply-diff',
]) {
  assert.ok(re.test(p), `Caddy @api must proxy ${p} to api:33034`);
}

for (const p of ['/api/mcp/connections', '/api/mcp/relay']) {
  assert.ok(!re.test(p), `Caddy @api must leave ${p} for app:33033`);
}

const header = read('app/src/views/Header.jsx');
assert.ok(
  header.includes("typeof curMode.menuBar === 'object'"),
  'Header.jsx must support React.lazy object BarComp for P6Bar',
);

const ribbon = read('app/src/workspace/logic/ribbon.js');
assert.ok(ribbon.includes("'ai:agents'"), 'ribbon.js must expose ai:agents in Assist ribbon');
assert.ok(ribbon.includes("testid: 'rb-ai-agents'"), 'ribbon.js must expose rb-ai-agents testid');

const f215 = read('app/src/workspace/windows/F215Window.jsx');
const capSlice = f215.slice(f215.indexOf("tab === 'capabilities'"), f215.indexOf("tab === 'capabilities'") + 1800);
const manageCount = (capSlice.match(/ws\.f215\.manage_skills/g) || []).length;
assert.equal(manageCount, 1, 'F215 Capabilities tab must render Manage 29 Skills exactly once');

const f173 = read('app/src/workspace/windows/F173Window.jsx');
assert.ok(f173.includes("ws.ai.test_connection"), 'F173Window must label per-client test as Test Connection');

const f217 = read('app/src/workspace/windows/F217Window.jsx');
assert.ok(f217.includes('data-testid="f217-send"'), 'F217Window Send button must have unique data-testid="f217-send"');
assert.ok(f217.includes("credentials: 'same-origin'"), 'F217Window /api/chat/execute must send same-origin credentials');

assert.ok(f215.includes('data-testid="f215-agent-tools-strip"'), 'F215Window must render AI Agent Tools quick-launch strip');
for (const tid of ['f215-launch-f217', 'f215-launch-f173', 'f215-launch-f216', 'f215-launch-f206']) {
  assert.ok(f215.includes(`data-testid="${tid}"`), `F215Window must include quick-launch button ${tid}`);
}

const homeDesk = read('app/src/views/homeDesk.js');
assert.ok(homeDesk.includes('caps.localCli === false'), 'homeDesk.js must skip /api/agents/cli probe when localCli is false');

console.log('test-caddy-ai-routes: all assertions passed');
