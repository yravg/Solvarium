// Slice 12: CLI local-only guard (4), transport (3), engine/run (1), Spider dispatch + instances (6), MCP (1) = 15 routes.
import * as E from '../../src/engine/engine.js';
import { serializeProject } from '../../src/projects/store.js';
import { build, act } from '../spider-synth.mjs';

const PW = 'Correct-Horse-12';
const ORG = '{org:Slice 12 Org}';
const OTHER = '{org:Stranger 12 Org}';
const demo = E.buildConstruction();
const demoText = serializeProject(demo);
const spiderSrc = build({ acts: [act('A', 8)] });
const spiderProj = { name: 'P12', spiderSource: spiderSrc };
const rpc = (id, method, params) => ({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) });

export default [
  // 1. Local-only CLI & folder-picker guard (4 routes, unauthenticated -> 501 local_only)
  { name: 'local-only: GET /api/agents/cli 501', method: 'GET', path: '/api/agents/cli', expect: 501 },
  { name: 'local-only: POST /api/agents/cli/sessions 501', method: 'POST', path: '/api/agents/cli/sessions', body: {}, expect: 501 },
  { name: 'local-only: PUT /api/fs/grants 501', method: 'PUT', path: '/api/fs/grants', body: {}, expect: 501 },
  { name: 'local-only: DELETE /api/fs/grants 501', method: 'DELETE', path: '/api/fs/grants', expect: 501 },
  { name: 'local-only: GET /api/agents/cli/models 501', method: 'GET', path: '/api/agents/cli/models', expect: 501 },

  // Setup owner, viewer, stranger
  { name: 's12 signup: owner', method: 'POST', path: '/api/auth/signup', as: 'o12',
    body: { email: 'owner-s12@solvarium.test', password: PW, orgName: 'Slice 12 Org', name: 'Owner S12' }, expect: 200 },
  { name: 's12 signup: viewer', method: 'POST', path: '/api/auth/signup', as: 'v12',
    body: { email: 'viewer-s12@solvarium.test', password: PW, orgName: 'Viewer 12 Own', name: 'Viewer S12' }, expect: 200 },
  { name: 's12 invite viewer', method: 'POST', path: `/api/orgs/${ORG}/invites`, as: 'o12',
    body: { email: 'viewer-s12@solvarium.test', role: 'viewer' }, expect: 200 },
  { name: 's12 accept viewer', method: 'POST', path: '/api/invites/accept', as: 'v12',
    body: { token: '{mail:invite:viewer-s12@solvarium.test}' }, expect: 200 },
  { name: 's12 signup: stranger', method: 'POST', path: '/api/auth/signup', as: 's12',
    body: { email: 'stranger-s12@solvarium.test', password: PW, orgName: 'Stranger 12 Org', name: 'Stranger S12' }, expect: 200 },

  // 2. Transport (3 routes)
  { name: 'transport: status stranger 404', method: 'GET', path: `/api/orgs/${ORG}/transport/status`, as: 's12', expect: 404 },
  { name: 'transport: status viewer 200', method: 'GET', path: `/api/orgs/${ORG}/transport/status`, as: 'v12', expect: 200 },
  { name: 'transport: ftp stranger 404', method: 'POST', path: `/api/orgs/${ORG}/transport/ftp`, as: 's12', body: {}, expect: 404 },
  { name: 'transport: ftp viewer 403', method: 'POST', path: `/api/orgs/${ORG}/transport/ftp`, as: 'v12', body: {}, expect: 403 },
  { name: 'transport: ftp missing host 400', method: 'POST', path: `/api/orgs/${ORG}/transport/ftp`, as: 'o12',
    body: { fileName: 'a.txt', bytes: Buffer.from('hi').toString('base64') }, expect: 400 },
  { name: 'transport: ftp loopback refused 400', method: 'POST', path: `/api/orgs/${ORG}/transport/ftp`, as: 'o12',
    body: { host: '127.0.0.1', fileName: 'a.txt', bytes: Buffer.from('hi').toString('base64') }, expect: 400 },
  { name: 'transport: ftp bad mode 400', method: 'POST', path: `/api/orgs/${ORG}/transport/ftp`, as: 'o12',
    body: { host: '127.0.0.1', mode: 'weird', fileName: 'a.txt', bytes: Buffer.from('hi').toString('base64') }, expect: 400 },
  { name: 'transport: ftp bad fileName 400', method: 'POST', path: `/api/orgs/${ORG}/transport/ftp`, as: 'o12',
    body: { host: '127.0.0.1', fileName: '../evil.txt', bytes: Buffer.from('hi').toString('base64') }, expect: 400 },
  { name: 'transport: ftp bad remotePath 400', method: 'POST', path: `/api/orgs/${ORG}/transport/ftp`, as: 'o12',
    body: { host: '127.0.0.1', remotePath: '/a/../b', fileName: 'a.txt', bytes: Buffer.from('hi').toString('base64') }, expect: 400 },
  { name: 'transport: sftp viewer 403', method: 'POST', path: `/api/orgs/${ORG}/transport/sftp`, as: 'v12', body: {}, expect: 403 },
  { name: 'transport: sftp owner 501 (no ssh2)', method: 'POST', path: `/api/orgs/${ORG}/transport/sftp`, as: 'o12', body: {}, expect: 501 },

  // 3. Engine run (1 route)
  { name: 'engine: stranger 404', method: 'POST', path: `/api/orgs/${ORG}/engine/run`, as: 's12', body: { op: 'cpm' }, expect: 404 },
  { name: 'engine: bad op 400', method: 'POST', path: `/api/orgs/${ORG}/engine/run`, as: 'o12', body: { op: 'nope' }, expect: 400 },
  { name: 'engine: bad project 400', method: 'POST', path: `/api/orgs/${ORG}/engine/run`, as: 'o12',
    body: { op: 'cpm', project: 'not-json' }, expect: 400 },
  { name: 'engine: bad rule 400', method: 'POST', path: `/api/orgs/${ORG}/engine/run`, as: 'o12',
    body: { op: 'level', project: demoText, rule: 'BAD' }, expect: 400 },
  { name: 'engine: bad order 400', method: 'POST', path: `/api/orgs/${ORG}/engine/run`, as: 'o12',
    body: { op: 'level', project: demoText, order: ['NOPE'] }, expect: 400 },
  { name: 'engine: cpm valid project 200', method: 'POST', path: `/api/orgs/${ORG}/engine/run`, as: 'v12',
    body: { op: 'cpm', project: demoText }, expect: 200 },
  { name: 'engine: level valid project 200', method: 'POST', path: `/api/orgs/${ORG}/engine/run`, as: 'v12',
    body: { op: 'level', project: demoText, rule: 'LST' }, expect: 200 },

  // 4. Spider dispatch & instances (6 routes)
  { name: 'spider run: stranger 404', method: 'POST', path: `/api/orgs/${ORG}/spider/run`, as: 's12',
    body: { op: 'cpm', source: spiderSrc }, expect: 404 },
  { name: 'spider run: viewer cpm 200', method: 'POST', path: `/api/orgs/${ORG}/spider/run`, as: 'v12',
    body: { op: 'cpm', source: spiderSrc }, expect: 200 },
  { name: 'spider run: unknown op returns ok:false 200', method: 'POST', path: `/api/orgs/${ORG}/spider/run`, as: 'v12',
    body: { op: 'nope', source: spiderSrc }, expect: 200 },
  { name: 'spider run: viewer rsc-drag 403', method: 'POST', path: `/api/orgs/${ORG}/spider/run`, as: 'v12',
    body: { op: 'rsc-drag', source: spiderSrc }, expect: 403 },
  { name: 'spider run: viewer optimise 403', method: 'POST', path: `/api/orgs/${ORG}/spider/run`, as: 'v12',
    body: { op: 'optimise', source: spiderSrc }, expect: 403 },
  { name: 'spider instances: empty list', method: 'GET', path: `/api/orgs/${ORG}/spider/instances`, as: 'v12', expect: 200 },
  { name: 'spider instances: stranger list 404', method: 'GET', path: `/api/orgs/${ORG}/spider/instances`, as: 's12', expect: 404 },
  { name: 'spider instances: viewer create 403', method: 'POST', path: `/api/orgs/${ORG}/spider/instances`, as: 'v12',
    body: { project: spiderProj }, expect: 403 },
  { name: 'spider instances: bad project 400', method: 'POST', path: `/api/orgs/${ORG}/spider/instances`, as: 'o12',
    body: { project: 'x' }, expect: 400 },
  { name: 'spider instances: create #1', method: 'POST', path: `/api/orgs/${ORG}/spider/instances`, as: 'o12',
    body: { project: spiderProj, options: { unit: 1000 } }, expect: 200 },
  { name: 'spider instances: create #2', method: 'POST', path: `/api/orgs/${ORG}/spider/instances`, as: 'o12',
    body: { project: spiderProj }, expect: 200 },
  { name: 'spider instances: list shows both', method: 'GET', path: `/api/orgs/${ORG}/spider/instances`, as: 'v12',
    mask: ['createdAt'], expect: 200 },
  { name: 'spider instances: other org sees none', method: 'GET', path: `/api/orgs/${OTHER}/spider/instances`, as: 's12', expect: 200 },
  { name: 'spider instances: viewer run 403', method: 'POST', path: `/api/orgs/${ORG}/spider/instances/spider-0001/run`, as: 'v12',
    body: { op: 'cpm' }, expect: 403 },
  { name: 'spider instances: run cpm on #1', method: 'POST', path: `/api/orgs/${ORG}/spider/instances/spider-0001/run`, as: 'o12',
    body: { op: 'cpm' }, expect: 200 },
  { name: 'spider instances: run on missing instance', method: 'POST', path: `/api/orgs/${ORG}/spider/instances/spider-9999/run`, as: 'o12',
    body: { op: 'cpm' }, expect: 200 },
  { name: 'spider instances: switch to #1', method: 'POST', path: `/api/orgs/${ORG}/spider/instances/spider-0001/switch`, as: 'o12', expect: 200 },
  { name: 'spider instances: switch missing', method: 'POST', path: `/api/orgs/${ORG}/spider/instances/spider-9999/switch`, as: 'o12', expect: 200 },
  { name: 'spider instances: viewer close 403', method: 'DELETE', path: `/api/orgs/${ORG}/spider/instances/spider-0001`, as: 'v12', expect: 403 },
  { name: 'spider instances: close #1', method: 'DELETE', path: `/api/orgs/${ORG}/spider/instances/spider-0001`, as: 'o12', expect: 200 },
  { name: 'spider instances: close missing', method: 'DELETE', path: `/api/orgs/${ORG}/spider/instances/spider-9999`, as: 'o12', expect: 200 },

  // 5. MCP (1 route)
  { name: 'mcp: unauth 401', method: 'POST', path: `/api/orgs/${ORG}/mcp`, body: rpc(1, 'ping'), expect: 401 },
  { name: 'mcp: stranger 404', method: 'POST', path: `/api/orgs/${ORG}/mcp`, as: 's12', body: rpc(1, 'ping'), expect: 404 },
  { name: 'mcp: initialize', method: 'POST', path: `/api/orgs/${ORG}/mcp`, as: 'o12',
    body: rpc(1, 'initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 't', version: '1' } }), expect: 200 },
  { name: 'mcp: ping', method: 'POST', path: `/api/orgs/${ORG}/mcp`, as: 'o12', body: rpc(2, 'ping'), expect: 200 },
  { name: 'mcp: tools/list owner', method: 'POST', path: `/api/orgs/${ORG}/mcp`, as: 'o12', body: rpc(3, 'tools/list'), expect: 200 },
  { name: 'mcp: tools/list viewer (read-only)', method: 'POST', path: `/api/orgs/${ORG}/mcp`, as: 'v12', body: rpc(4, 'tools/list'), expect: 200 },
  { name: 'mcp: tools/call without version', method: 'POST', path: `/api/orgs/${ORG}/mcp`, as: 'o12',
    body: rpc(5, 'tools/call', { name: 'sol_cpm_current', arguments: {} }), expect: 200 },
  { name: 'mcp: save version record v12', method: 'PUT', path: `/api/orgs/${ORG}/records/version/v12`, as: 'o12',
    body: { data: { project: demoText, startDate: '2026-01-05' } }, mask: ['updated_at', 'updatedAt'], expect: 200 },
  { name: 'mcp: tools/call sol_cpm_current on v12', method: 'POST', path: `/api/orgs/${ORG}/mcp?version=v12`, as: 'o12',
    body: rpc(6, 'tools/call', { name: 'sol_cpm_current', arguments: {} }), expect: 200 },
  { name: 'mcp: missing version 404', method: 'POST', path: `/api/orgs/${ORG}/mcp?version=nope`, as: 'o12',
    body: rpc(7, 'ping'), expect: 404 },
  { name: 'mcp: mint viewer token for MCP', method: 'POST', path: `/api/orgs/${ORG}/tokens`, as: 'o12',
    body: { label: 'mcp-bot', role: 'viewer' }, keep: 's12tok', mask: ['id'], expect: 200 },
  { name: 'mcp: viewer token tools/list (read-only)', method: 'POST', path: `/api/orgs/${ORG}/mcp?version=v12`,
    headers: { authorization: 'Bearer {kept:s12tok.token}' },
    body: rpc(8, 'tools/list'), expect: 200 },
  { name: 'mcp: disable agents in ext_policy', method: 'PUT', path: `/api/orgs/${ORG}/extensions/policy`, as: 'o12',
    body: { agents: false }, mask: ['updatedAt'], expect: 200 },
  { name: 'mcp: agents off 403', method: 'POST', path: `/api/orgs/${ORG}/mcp`, as: 'o12',
    body: rpc(9, 'ping'), expect: 403 },
];
