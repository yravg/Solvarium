// Slice 11: scripts, personal API tokens, OpenAPI, workflows, and the 3 connector server-run routes
// (POST /api/orgs/:org/scripts/run, POST /api/orgs/:org/workflows/:id/run, GET/POST/DELETE /api/orgs/:org/tokens,
// GET /api/openapi.json, GET /api/orgs/:org/extensions/:key/runs, POST .../runs/:cmd, POST /api/triggers/extensions).
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const PW = 'Correct-Horse-11';
const ORG = '{org:Slice 11 Org}';
const OTHER = '{org:Stranger 11 Org}';

const PING_CODE = `const ctx = await api.context();
await api.log('ping ' + ctx.command);
return { key: ctx.key, version: ctx.version, command: ctx.command, trigger: ctx.trigger };`;

const PROBE_CODE = `const out = {};
try { await api.connector('erp', { path: '/' }); out.erp = 'reached'; } catch (e) { out.erp = e.message; }
try { await api.connector('crm', { path: '/../admin' }); out.dots = 'reached'; } catch (e) { out.dots = e.message; }
try { await api.connector('crm', { path: '/items', method: 'TRACE' }); out.method = 'reached'; } catch (e) { out.method = e.message; }
return out;`;

const pkg = {
  manifest: {
    key: 's11.sync',
    name: 'Slice 11 Sync',
    version: '1.0.0',
    apps: ['solvarium'],
    author: { name: 'Slice 11 Org' },
    scopes: ['connectors:crm'],
    commands: [
      { id: 'ping', kind: 'js', file: 'ping.js', placements: [{ at: 'routine.cadence', cadence: 'hourly', run: 'server' }] },
      { id: 'probe', kind: 'js', file: 'probe.js', placements: [{ at: 'routine.cadence', cadence: 'daily', run: 'server' }] },
    ],
  },
  files: {
    'ping.js': b64(PING_CODE),
    'probe.js': b64(PROBE_CODE),
  },
};

export default [
  // OpenAPI 3 listing (unauthenticated)
  { name: 'openapi: GET /api/openapi.json', method: 'GET', path: '/api/openapi.json', expect: 200 },

  // Setup owner, viewer, and stranger in another org
  { name: 's11 signup: owner', method: 'POST', path: '/api/auth/signup', as: 'o11',
    body: { email: 'owner-s11@solvarium.test', password: PW, orgName: 'Slice 11 Org', name: 'Owner S11' }, expect: 200 },
  { name: 's11 signup: viewer', method: 'POST', path: '/api/auth/signup', as: 'v11',
    body: { email: 'viewer-s11@solvarium.test', password: PW, orgName: 'Viewer 11 Own', name: 'Viewer S11' }, expect: 200 },
  { name: 's11 invite viewer', method: 'POST', path: `/api/orgs/${ORG}/invites`, as: 'o11',
    body: { email: 'viewer-s11@solvarium.test', role: 'viewer' }, expect: 200 },
  { name: 's11 accept viewer', method: 'POST', path: '/api/invites/accept', as: 'v11',
    body: { token: '{mail:invite:viewer-s11@solvarium.test}' }, expect: 200 },
  { name: 's11 signup: stranger', method: 'POST', path: '/api/auth/signup', as: 's11',
    body: { email: 'stranger-s11@solvarium.test', password: PW, orgName: 'Stranger 11 Org', name: 'Stranger S11' }, expect: 200 },

  // Personal API tokens
  { name: 'tokens: stranger list 404', method: 'GET', path: `/api/orgs/${ORG}/tokens`, as: 's11', expect: 404 },
  { name: 'tokens: empty list', method: 'GET', path: `/api/orgs/${ORG}/tokens`, as: 'o11', expect: 200 },
  { name: 'tokens: invalid role 400', method: 'POST', path: `/api/orgs/${ORG}/tokens`, as: 'o11',
    body: { label: 'bad', role: 'boss' }, expect: 400 },
  { name: 'tokens: viewer cannot mint admin 403', method: 'POST', path: `/api/orgs/${ORG}/tokens`, as: 'v11',
    body: { label: 'escalate', role: 'admin' }, expect: 403 },
  { name: 'tokens: owner mints viewer token', method: 'POST', path: `/api/orgs/${ORG}/tokens`, as: 'o11',
    body: { label: 'nightly-ro', role: 'viewer' }, keep: 's11tok', mask: ['id'], expect: 200 },
  { name: 'tokens: owner mints default admin token', method: 'POST', path: `/api/orgs/${ORG}/tokens`, as: 'o11',
    body: { label: 'nightly-rw' }, keep: 's11tok2', mask: ['id'], expect: 200 },
  { name: 'tokens: list shows both without secrets', method: 'GET', path: `/api/orgs/${ORG}/tokens`, as: 'o11',
    mask: ['id'], expect: 200 },

  // Scripts run (session + token + refusals + isolation)
  { name: 'scripts: unauth 401', method: 'POST', path: `/api/orgs/${ORG}/scripts/run`,
    body: { script: 'PROJCALCSCHED ();' }, expect: 401 },
  { name: 'scripts: stranger 404', method: 'POST', path: `/api/orgs/${ORG}/scripts/run`, as: 's11',
    body: { script: 'PROJCALCSCHED ();' }, expect: 404 },
  { name: 'scripts: blank script 400', method: 'POST', path: `/api/orgs/${ORG}/scripts/run`, as: 'o11',
    body: { script: '' }, expect: 400 },
  { name: 'scripts: bad files 400', method: 'POST', path: `/api/orgs/${ORG}/scripts/run`, as: 'o11',
    body: { script: 'PROJCALCSCHED ();', files: { a: 3 } }, expect: 400 },
  { name: 'scripts: dryRun with skipUnsupported', method: 'POST', path: `/api/orgs/${ORG}/scripts/run`, as: 'o11',
    body: { script: 'FOO ();', dryRun: true, skipUnsupported: true },
    mask: ['at', 'durationMs', 'ms', 'startedAt', 'finishedAt'], expect: 200 },
  { name: 'scripts: viewer writing command 403', method: 'POST', path: `/api/orgs/${ORG}/scripts/run`, as: 'v11',
    body: { script: 'PROJSAVEAS (X, 1, out);' },
    mask: ['at', 'durationMs', 'ms', 'startedAt', 'finishedAt'], expect: 403 },
  { name: 'scripts: viewer token lowers admin role 403', method: 'POST', path: `/api/orgs/${ORG}/scripts/run`,
    headers: { authorization: 'Bearer {kept:s11tok.token}' },
    body: { script: 'PROJSAVEAS (X, 1, out);' },
    mask: ['at', 'durationMs', 'ms', 'startedAt', 'finishedAt'], expect: 403 },
  { name: 'scripts: viewer token reads 200', method: 'POST', path: `/api/orgs/${ORG}/scripts/run`,
    headers: { authorization: 'Bearer {kept:s11tok.token}' },
    body: { script: 'PROJCALCSCHED ();' },
    mask: ['at', 'durationMs', 'ms', 'startedAt', 'finishedAt'], expect: 200 },
  { name: 'scripts: token cross-org 404', method: 'POST', path: `/api/orgs/${OTHER}/scripts/run`,
    headers: { authorization: 'Bearer {kept:s11tok.token}' },
    body: { script: 'PROJCALCSCHED ();' }, expect: 404 },
  { name: 'scripts: missing project id 404', method: 'POST', path: `/api/orgs/${ORG}/scripts/run`, as: 'o11',
    body: { script: 'PROJCALCSCHED ();', project: { id: 999999 } }, expect: 404 },

  // Archived project entitlement 402
  { name: 's11 give org pro plan for import test', sql: "UPDATE accounts SET plan_tier = 'pro' WHERE name = 'Slice 11 Org'" },
  { name: 'scripts: import project', method: 'POST', path: `/api/orgs/${ORG}/plan/import`, as: 'o11',
    body: { identity: { short: 'S11RIV' }, name: 'Riverside S11' }, keep: 's11proj',
    mask: ['projectId', 'at', 'resetsAt', 'weekOf', 'updatedAt'], expect: 200 },
  { name: 'scripts: archive project', method: 'POST', path: `/api/orgs/${ORG}/plan/archive`, as: 'o11',
    body: { projectId: '{kept:s11proj.projectId}' },
    mask: ['at', 'resetsAt', 'weekOf', 'pendingUntil', 'pendingIds', 'readOnlyIds'], expect: 200 },
  { name: 'scripts: writing script on archived project 402', method: 'POST', path: `/api/orgs/${ORG}/scripts/run`, as: 'o11',
    body: { script: 'PROJSAVEAS (X, 1, out);', project: { id: '{kept:s11proj.projectId}' } },
    mask: ['at', 'durationMs', 'ms', 'startedAt', 'finishedAt'], expect: 402 },

  // Revoke token and confirm 401
  { name: 'tokens: revoke viewer token', method: 'DELETE', path: `/api/orgs/${ORG}/tokens/{kept:s11tok.id}`, as: 'o11', expect: 200 },
  { name: 'tokens: revoke again 404', method: 'DELETE', path: `/api/orgs/${ORG}/tokens/{kept:s11tok.id}`, as: 'o11', expect: 404 },
  { name: 'scripts: revoked token 401', method: 'POST', path: `/api/orgs/${ORG}/scripts/run`,
    headers: { authorization: 'Bearer {kept:s11tok.token}' },
    body: { script: 'PROJCALCSCHED ();' }, expect: 401 },

  // Workflows
  { name: 'workflows: missing 404', method: 'POST', path: `/api/orgs/${ORG}/workflows/wf1/run`, as: 'o11', body: {}, expect: 404 },
  { name: 'workflows: save setting record', method: 'PUT', path: `/api/orgs/${ORG}/records/setting/workflow.wf1`, as: 'o11',
    body: { data: { script: 'FOO ();', skipUnsupported: true } }, mask: ['updated_at', 'updatedAt'], expect: 200 },
  { name: 'workflows: run saved workflow with dryRun', method: 'POST', path: `/api/orgs/${ORG}/workflows/wf1/run`, as: 'o11',
    body: { dryRun: true }, mask: ['at', 'durationMs', 'ms', 'startedAt', 'finishedAt'], expect: 200 },

  // Connector server runs (GET .../runs, POST .../runs/:cmd, POST /api/triggers/extensions)
  { name: 'ext runs: missing ext 404', method: 'GET', path: `/api/orgs/${ORG}/extensions/s11.sync/runs`, as: 'o11', expect: 404 },
  { name: 'ext runs: publish v1.0.0', method: 'POST', path: `/api/orgs/${ORG}/extensions/s11.sync/versions`, as: 'o11',
    body: pkg, mask: ['created_at', 'createdAt', 'at'], expect: 200 },
  { name: 'ext runs: deploy v1.0.0', method: 'POST', path: `/api/orgs/${ORG}/extensions/s11.sync/deploy`, as: 'o11',
    body: { version: '1.0.0', consent: true }, mask: ['updated_at', 'updatedAt', 'at'], expect: 200 },
  { name: 'ext runs: list before any run', method: 'GET', path: `/api/orgs/${ORG}/extensions/s11.sync/runs`, as: 'o11',
    mask: ['nextAt'], expect: 200 },
  { name: 'ext runs: stranger list 404', method: 'GET', path: `/api/orgs/${ORG}/extensions/s11.sync/runs`, as: 's11', expect: 404 },
  { name: 'ext runs: viewer runNow 403', method: 'POST', path: `/api/orgs/${ORG}/extensions/s11.sync/runs/ping`, as: 'v11', expect: 403 },
  { name: 'ext runs: missing command 404', method: 'POST', path: `/api/orgs/${ORG}/extensions/s11.sync/runs/missing`, as: 'o11', expect: 404 },
  { name: 'ext runs: runNow ping in sandbox', method: 'POST', path: `/api/orgs/${ORG}/extensions/s11.sync/runs/ping`, as: 'o11', expect: 200 },
  { name: 'ext runs: runNow probe (refusals inside sandbox)', method: 'POST', path: `/api/orgs/${ORG}/extensions/s11.sync/runs/probe`, as: 'o11', expect: 200 },
  { name: 'ext runs: list after runs', method: 'GET', path: `/api/orgs/${ORG}/extensions/s11.sync/runs`, as: 'o11',
    mask: ['lastAt', 'nextAt'], expect: 200 },
  { name: 'ext runs: trigger without secret 503', method: 'POST', path: '/api/triggers/extensions', body: {}, expect: 503 },
];

export const crossRead = [
  { name: 's11 tokens across DB', method: 'GET', path: `/api/orgs/${ORG}/tokens`, as: 'o11', expect: 200,
    mask: ['id'] },
  { name: 's11 ext runs across DB', method: 'GET', path: `/api/orgs/${ORG}/extensions/s11.sync/runs`, as: 'o11', expect: 200,
    mask: ['lastAt', 'nextAt'] },
];

export const pairs = [
  {
    label: 'slice 11: scheduled extension trigger (POST /api/triggers/extensions)',
    env: { SCHEDMATE_TRIGGER_SECRET: 's11-cron-secret' },
    steps: [
      { name: 's11p signup', method: 'POST', path: '/api/auth/signup', as: 'o11p',
        body: { email: 'owner-s11p@solvarium.test', password: PW, orgName: 'Slice 11P Org', name: 'Owner S11P' }, expect: 200 },
      { name: 's11p publish', method: 'POST', path: '/api/orgs/{org:Slice 11P Org}/extensions/s11.sync/versions', as: 'o11p',
        body: pkg, mask: ['created_at', 'createdAt', 'at'], expect: 200 },
      { name: 's11p deploy', method: 'POST', path: '/api/orgs/{org:Slice 11P Org}/extensions/s11.sync/deploy', as: 'o11p',
        body: { version: '1.0.0', consent: true }, mask: ['updated_at', 'updatedAt', 'at'], expect: 200 },
      { name: 's11p trigger wrong secret 401', method: 'POST', path: '/api/triggers/extensions',
        headers: { 'x-trigger-secret': 'wrong' }, body: {}, expect: 401 },
      { name: 's11p trigger runs both due commands', method: 'POST', path: '/api/triggers/extensions',
        headers: { 'x-trigger-secret': 's11-cron-secret' }, body: {}, expect: 200 },
      { name: 's11p trigger second time runs nothing (not due)', method: 'POST', path: '/api/triggers/extensions',
        headers: { 'x-trigger-secret': 's11-cron-secret' }, body: {}, expect: 200 },
      { name: 's11p disable ext in policy', method: 'PUT', path: '/api/orgs/{org:Slice 11P Org}/extensions/policy', as: 'o11p',
        body: { disabled: ['s11.sync'] }, mask: ['updatedAt'], expect: 200 },
      { name: 's11p runNow refused by policy', method: 'POST', path: '/api/orgs/{org:Slice 11P Org}/extensions/s11.sync/runs/ping', as: 'o11p', expect: 200 },
    ],
  },
];
