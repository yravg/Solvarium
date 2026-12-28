// The hosted script API (F30: SP-15-14, SP-16-07, SP-15-13, SP-20-36): the pure part behind server/scripts.mjs and the F30 reference screen.
//
//   POST /api/orgs/:org/scripts/run   { script, macros?, files?, project?, dryRun?, skipUnsupported?, profile? }  -> the run report (exit 0 / 1 / 2, log, reports, files)
//
//   effectiveRole(memberRole, tokenRole)   the role a request runs with: a personal API token can only lower the member's role, never raise it
//   hostedRun({ E, role, project, body, now }) -> { status, body }   200 with the report; 400 bad request; 402 / 403 / 404 when the first refusal of the run is an entitlement, a role or a hidden object
//   ROUTES / openApi() / HTTP_CODES / TOKEN_RULES   the reference the OpenAPI browser lists (server/scripts.mjs serves the same list at GET /api/openapi.json)
//   jsSample() / pythonSample() / REGRESSION        the wrappers and the regression harness list
import { createSession, memFs, logLine } from './cmdSession.js';
import { parseMacroFile } from './cmdScript.js';
import { SERVER_ROLE } from './access.js';
import { guardUpload } from '../../io/uploadGuard.js'; // plan 2.6: the same size / extension / signature check as the browser import

export const RANK = { viewer: 0, planner: 1, admin: 2 };
/** server role (owner / editor / viewer) -> workspace role */
export const roleOf = (serverRole) => SERVER_ROLE[serverRole] || null;
/** the lower of the member's role and the token's role; a token without a role takes the member's */
export const effectiveRole = (memberRole, tokenRole) => (!tokenRole ? memberRole : RANK[tokenRole] < RANK[memberRole] ? tokenRole : memberRole);
export const LIMITS = { script: 1000000, files: 200, fileBytes: 2000000 };

export const HTTP_CODES = [
  [200, 'the run finished: read exit 0 (clean), 1 (warnings) or 2 (a command aborted); the report is the body'],
  [400, 'the body is not a script run: no script, a file or macro that is not text, an unknown option'],
  [401, 'no session and no personal API token'],
  [402, 'the project is archived or beyond the plan limit (read-only) and the script writes; code entitlement_project_archived / entitlement_project_read_only, the body carries the report up to the refusal'],
  [403, 'the role (member role, lowered by the token scope) may not run that command'],
  [404, 'not a member of the organisation, or the project or object is not in it (never 403: a stranger cannot tell it exists)'],
  [413, 'the script or a file is too large'],
];
export const TOKEN_RULES = [
  'A personal API token is minted by a member of the organisation and belongs to that organisation only.',
  'Its role is viewer, planner or admin and is never higher than the role of the member who minted it.',
  'The request runs with the lower of the member role and the token role.',
  'A token opens the script and workflow runs and the read-only /api/v1 routes, nothing else; it is shown once and stored as a hash; revoking it stops it at once.',
];

const R = (method, path, summary, auth, role, tag, codes = [200, 401, 404]) => ({ method, path, summary, auth, role, tag, codes });
/** every route of the API server, as the server registers them (test-ws-c11-server.mjs compares this list with the live routes) */
export const ROUTES = [
  R('GET', '/health', 'liveness, version and commit', 'none', null, 'system', [200]),
  R('GET', '/v1/apps/release_info', 'release feed for the desktop app and its launcher (RS-SVC.1)', 'none', null, 'system', [200]),
  R('POST', '/api/auth/link', 'mail a one-time sign-in link', 'none', null, 'auth', [200, 400]),
  R('POST', '/api/auth/signin', 'exchange the link for a session', 'none', null, 'auth', [200, 401]),
  R('POST', '/api/auth/code', 'exchange the mailed code for a session', 'none', null, 'auth', [200, 400, 401]),
  R('GET', '/api/auth/config', 'which sign-in methods this server offers', 'none', null, 'auth', [200]),
  R('GET', '/api/auth/google/start', 'the Google sign-in address', 'none', null, 'auth', [200, 501]),
  R('GET', '/api/auth/google/callback', 'finish the Google sign-in and redirect to the app', 'none', null, 'auth', [302]),
  R('POST', '/api/auth/password/reset', 'mail a password reset link', 'none', null, 'auth', [200, 400]),
  R('POST', '/api/auth/password/set', 'set a new password with the reset link', 'none', null, 'auth', [200, 400, 401]),
  R('POST', '/api/auth/signup', 'sign up with email, password and organisation name; starts the 14-day trial', 'none', null, 'auth', [200, 400, 409]),
  R('POST', '/api/auth/login', 'sign in with email and password', 'none', null, 'auth', [200, 401, 403]),
  R('POST', '/api/auth/signout', 'end the session', 'none', null, 'auth', [200]),
  R('GET', '/api/auth/me', 'the signed-in user and organisations', 'session', 'viewer', 'auth', [200, 401]),
  R('GET', '/api/auth/gate', 'the front-door check (Caddy forward_auth): 200 signed in, 401 not', 'session', 'viewer', 'auth', [200, 401]),
  R('POST', '/api/orgs', 'create an organisation', 'session', 'viewer', 'organisations', [200, 400, 401]),
  R('GET', '/api/orgs/:org/members', 'members and roles', 'session', 'viewer', 'organisations'),
  R('GET', '/api/orgs/:org/invites', 'pending invites of the organisation', 'session', 'viewer', 'organisations', [200, 401, 404]),
  R('POST', '/api/orgs/:org/invites', 'invite by e-mail', 'session', 'owner', 'organisations', [200, 400, 401, 403, 404]),
  R('POST', '/api/orgs/:org/invites/resend', 'resend a pending invite', 'session', 'owner', 'organisations', [200, 400, 401, 403, 404, 409]),
  R('PUT', '/api/orgs/:org/members/:id', 'change a role', 'session', 'owner', 'organisations', [200, 400, 401, 403, 404, 409]),
  R('POST', '/api/orgs/:org/members/:id/deactivate', 'deactivate a member; they cannot sign in and their history stays', 'session', 'owner', 'organisations', [200, 401, 403, 404, 409]),
  R('POST', '/api/orgs/:org/members/:id/reactivate', 'reactivate a member', 'session', 'owner', 'organisations', [200, 401, 403, 404, 409]),
  R('DELETE', '/api/orgs/:org/members/:id', 'remove a member and their data', 'session', 'owner', 'organisations', [200, 401, 403, 404]),
  R('POST', '/api/invites/accept', 'accept an invitation', 'session', 'viewer', 'organisations', [200, 401, 404]),
  R('POST', '/api/orgs/:org/signoff', 'sign off a change (owner or approver); written to the audit trail', 'session', 'approver', 'organisations', [200, 400, 401, 403, 404]),
  R('GET', '/api/orgs/:org/records/:kind', 'list records of a kind', 'session', 'viewer', 'records'),
  R('GET', '/api/orgs/:org/records/:kind/:id', 'read one record', 'session', 'viewer', 'records'),
  R('PUT', '/api/orgs/:org/records/:kind/:id', 'write one record', 'session', 'editor', 'records', [200, 401, 402, 403, 404, 409, 413]),
  R('DELETE', '/api/orgs/:org/records/:kind/:id', 'delete one record', 'session', 'editor', 'records', [200, 401, 403, 404]),
  R('GET', '/api/orgs/:org/projects/:id/access', 'who owns a project and who it is granted to (T-10-02)', 'session', 'viewer', 'records'),
  R('PUT', '/api/orgs/:org/projects/:id/access/:user', 'grant a project to a member: the project owner or an admin', 'session', 'viewer', 'records', [200, 400, 401, 403, 404]),
  R('DELETE', '/api/orgs/:org/projects/:id/access/:user', 'revoke a project grant: the project owner or an admin', 'session', 'viewer', 'records', [200, 400, 401, 403, 404]),
  R('GET', '/api/orgs/:org/projects/:id/support', 'whether support staff may open this project', 'session', 'viewer', 'records', [200, 400, 401, 404]),
  R('PUT', '/api/orgs/:org/projects/:id/support', 'allow or block support staff from opening this project (owner or admin)', 'session', 'viewer', 'records', [200, 400, 401, 403, 404]),
  R('GET', '/api/orgs/:org/project-folders', 'the project folders of the organisation and which projects they hold (G42)', 'session', 'viewer', 'records'),
  R('POST', '/api/orgs/:org/project-folders', 'create a project folder (owner or admin)', 'session', 'owner', 'records', [200, 400, 401, 403, 404]),
  R('PATCH', '/api/orgs/:org/project-folders/:id', 'rename a project folder (owner or admin)', 'session', 'owner', 'records', [200, 400, 401, 403, 404]),
  R('DELETE', '/api/orgs/:org/project-folders/:id', 'delete a project folder; projects inside are unfiled (owner or admin)', 'session', 'owner', 'records', [200, 401, 403, 404]),
  R('POST', '/api/orgs/:org/project-folders/:id/share', 'share a project folder with a member (owner or admin)', 'session', 'owner', 'records', [200, 400, 401, 403, 404]),
  R('PUT', '/api/orgs/:org/projects/:id/folder', 'move a project into or out of a folder (owner, admin, or project owner)', 'session', 'editor', 'records', [200, 400, 401, 403, 404]),
  R('GET', '/api/orgs/:org/export', 'download the organisation data as a ZIP', 'session', 'owner', 'organisations', [200, 401, 403, 404]),
  R('POST', '/api/orgs/:org/usage', 'report a usage event', 'session', 'viewer', 'usage'),
  R('GET', '/ops', 'operations page', 'session', 'operator', 'usage', [200, 401, 403]),
  R('GET', '/api/ops/usage', 'usage summary', 'session', 'operator', 'usage', [200, 401, 403]),
  R('GET', '/api/ops/usage.csv', 'usage summary as CSV', 'session', 'operator', 'usage', [200, 401, 403]),
  R('POST', '/api/ops/orgs/:org/read', 'operator reads a customer workspace (reason required, audited in the customer trail)', 'session', 'operator', 'usage', [200, 400, 401, 404]),
  R('GET', '/api/orgs/:org/plan', 'plan status and the entitlement audit', 'session', 'viewer', 'plan'),
  R('POST', '/api/orgs/:org/plan/import', 'import a project (the limit check)', 'session', 'editor', 'plan', [200, 401, 402, 403, 404]),
  R('POST', '/api/orgs/:org/plan/preview', 'owner plan preview (instance admins / owner preview emails): trial, expired, free, plus, pro, team', 'session', 'owner', 'plan', [200, 400, 401, 403, 404]),
  R('POST', '/api/orgs/:org/plan/:action', 'archive or un-archive a project', 'session', 'editor', 'plan', [200, 401, 402, 403, 404, 409]),
  R('GET', '/api/orgs/:org/billing', 'billing summary of the organisation', 'session', 'viewer', 'billing', [200, 401, 403, 404]),
  R('GET', '/api/orgs/:org/billing/quote', 'price and payment provider for a country', 'session', 'viewer', 'billing', [200, 401, 403, 404]),
  R('POST', '/api/orgs/:org/billing/checkout', 'start a checkout (Xendit, Paddle or sandbox by country)', 'session', 'owner', 'billing', [200, 400, 401, 403, 404, 502]),
  R('POST', '/api/orgs/:org/billing/cancel', 'cancel the plan at the end of the paid period', 'session', 'owner', 'billing', [200, 401, 403, 404, 502]),
  R('POST', '/api/orgs/:org/billing/resume', 'take back a scheduled cancellation', 'session', 'owner', 'billing', [200, 400, 401, 403, 404, 502]),
  R('POST', '/api/webhooks/billing/:provider', 'payment provider webhook (verified by signature)', 'none', null, 'billing', [200, 400, 401, 404]),
  R('GET', '/api/orgs/:org/audit', 'the audit trail', 'session', 'viewer', 'audit'),
  R('POST', '/api/orgs/:org/audit', 'append audit rows', 'session', 'viewer', 'audit', [200, 401, 404, 413]),
  R('POST', '/api/orgs/:org/reports/pdf', 'report HTML to PDF', 'session', 'viewer', 'reports', [200, 400, 401, 404, 413, 501]),
  R('POST', '/api/recreate/link', 'read a public dashboard link for recreate (https, public hosts, 2 MB; a login wall asks for a screenshot)', 'session', 'viewer', 'reports', [200, 400, 401, 404]),
  R('GET', '/api/ai/setup', 'model setup', 'session', 'viewer', 'ai'),
  R('PUT', '/api/ai/setup', 'save the model setup', 'session', 'owner', 'ai', [200, 401, 403, 404]),
  R('POST', '/api/ai/setup/test', 'test a provider', 'session', 'owner', 'ai', [200, 401, 403, 404]),
  R('GET', '/api/ai/usage', 'model usage', 'session', 'viewer', 'ai'),
  R('POST', '/api/ai/chat', 'chat with the agent', 'session', 'viewer', 'ai'),
  R('POST', '/api/page-agent/step', 'Do it: one checked page action from the model', 'session', 'editor', 'ai', [200, 400, 401, 403]),
  R('GET', '/api/ai/shell/me', 'chat shell profile, active plan, wallet balance and limits', 'session', null, 'ai', [200, 401]),
  R('PUT', '/api/ai/shell/me', 'save chat shell preferences (mode, wallet)', 'session', null, 'ai', [200, 400, 401]),
  R('GET', '/api/ai/shell/models', 'available models for the chat shell', 'session', null, 'ai', [200, 401]),
  R('POST', '/api/ai/shell/turn', 'streamed chat turn (SSE frames start, delta, done, error, end)', 'session', null, 'ai', [200, 400, 401, 402, 429]),
  R('GET', '/api/ai/shell/wallet', 'wallet balances and ledger entries', 'session', null, 'ai', [200, 401]),
  R('POST', '/api/ai/shell/topup', 'start a credit top-up order', 'session', null, 'ai', [200, 400, 401, 402]),
  R('GET', '/api/ai/shell/topup/:id', 'status of a credit top-up order', 'session', null, 'ai', [200, 401, 404]),
  R('GET', '/api/ai/shell/usage', 'chat shell usage summary', 'session', null, 'ai', [200, 401]),
  R('GET', '/api/ai/shell/usage/runs', 'chat shell run history', 'session', null, 'ai', [200, 401]),
  R('GET', '/api/ai/shell/usage.csv', 'chat shell usage history as CSV', 'session', null, 'ai', [200, 401]),
  R('POST', '/api/orgs/:org/scripts/run', 'run a script headless (the same session as the command line)', 'session or token', 'viewer', 'scripts', [200, 400, 401, 402, 403, 404, 413]),
  R('POST', '/api/orgs/:org/mcp', 'MCP (JSON-RPC) for an outside agent on a saved version (?version=<id>): sol.* reads and propose, no write; a viewer token is read-only (PLG-051)', 'session or token', 'viewer', 'scripts', [200, 400, 401, 403, 404]),
  R('POST', '/api/orgs/:org/engine/run', 'run the engine (CPM or levelling) on a posted project; nothing is stored', 'session', 'viewer', 'scripts', [200, 400, 401, 404, 413]),
  R('POST', '/api/orgs/:org/spider/run', 'run one Spider engine op (cpm, rsc, drag, floats, level ...); rsc-drag and optimise need an owner or editor', 'session', 'viewer', 'spider', [200, 400, 401, 403, 404]),
  R('GET', '/api/orgs/:org/spider/instances', 'the open Spider instances of the organisation', 'session', 'viewer', 'spider'),
  R('POST', '/api/orgs/:org/spider/instances', 'open a Spider instance on a posted project', 'session', 'editor', 'spider', [200, 400, 401, 403, 404, 413]),
  R('POST', '/api/orgs/:org/spider/instances/:id/run', 'run a Spider op on an instance', 'session', 'editor', 'spider', [200, 400, 401, 403, 404]),
  R('POST', '/api/orgs/:org/spider/instances/:id/switch', 'make an instance the current one', 'session', 'editor', 'spider', [200, 401, 403, 404]),
  R('DELETE', '/api/orgs/:org/spider/instances/:id', 'close a Spider instance', 'session', 'editor', 'spider', [200, 401, 403, 404]),
  R('GET', '/api/orgs/:org/transport/status', 'which file-transfer connectors (FTP, SFTP) this server has', 'session', 'viewer', 'transport'),
  R('POST', '/api/orgs/:org/transport/ftp', 'upload a file to an FTP server (public hosts only unless the server allows private)', 'session', 'editor', 'transport', [200, 400, 401, 403, 404, 413, 502, 504]),
  R('POST', '/api/orgs/:org/transport/sftp', 'upload a file to an SFTP server (501 when ssh2 is not installed)', 'session', 'editor', 'transport', [200, 400, 401, 403, 404, 413, 501, 502, 504]),
  R('GET', '/api/orgs/:org/tokens', 'list the personal API tokens (never the secret)', 'session', 'viewer', 'scripts'),
  R('POST', '/api/orgs/:org/tokens', 'mint a personal API token scoped to a role', 'session', 'viewer', 'scripts', [200, 400, 401, 403, 404]),
  R('DELETE', '/api/orgs/:org/tokens/:id', 'revoke a token', 'session', 'viewer', 'scripts', [200, 401, 404]),
  R('GET', '/api/tenant', 'the organisation of the subdomain the request came in on', 'none', null, 'organisations', [200, 404]),
  R('PUT', '/api/orgs/:org/subdomain', 'set or clear the subdomain of the organisation', 'session', 'owner', 'organisations', [200, 400, 401, 403, 404, 409]),
  R('GET', '/api/orgs/:org/sso', 'single sign-on setup of the organisation', 'session', 'owner', 'sso', [200, 401, 403, 404]),
  R('PUT', '/api/orgs/:org/sso', 'set the OpenID Connect provider and allowed domains', 'session', 'owner', 'sso', [200, 400, 401, 403, 404, 502]),
  R('POST', '/api/orgs/:org/sso/test', 'check the OpenID Connect discovery document', 'session', 'owner', 'sso', [200, 400, 401, 403, 404, 502]),
  R('DELETE', '/api/orgs/:org/sso', 'remove single sign-on', 'session', 'owner', 'sso', [200, 401, 403, 404]),
  R('GET', '/api/auth/sso/start', 'the identity provider URL for an organisation', 'none', null, 'sso', [200, 400, 404, 502]),
  R('POST', '/api/auth/sso/callback', 'finish an SSO sign-in (state and code)', 'none', null, 'sso', [200, 400, 401, 403, 404, 502]),
  R('GET', '/api/orgs/:org/comments', 'comments of a schedule, activity or thread', 'session', 'viewer', 'collaboration'),
  R('POST', '/api/orgs/:org/comments', 'add a comment (with @mentions)', 'session', 'viewer', 'collaboration', [200, 400, 401, 404, 413]),
  R('DELETE', '/api/orgs/:org/comments/:id', 'delete a comment (author or owner)', 'session', 'viewer', 'collaboration', [200, 401, 403, 404]),
  R('GET', '/api/orgs/:org/feed', 'activity feed of a schedule', 'session', 'viewer', 'collaboration', [200, 400, 401, 404]),
  R('GET', '/api/orgs/:org/access-requests', 'access requests waiting for an owner', 'session', 'owner', 'collaboration', [200, 401, 403, 404]),
  R('POST', '/api/orgs/:org/access-requests', 'ask an organisation for access', 'session', 'viewer', 'collaboration', [200, 400, 401, 404, 409]),
  R('POST', '/api/orgs/:org/access-requests/:id/:decision', 'approve or refuse an access request', 'session', 'owner', 'collaboration', [200, 400, 401, 403, 404, 409]),
  R('GET', '/api/orgs/:org/presence', 'who has a schedule open', 'session', 'viewer', 'collaboration', [200, 401, 404]),
  R('POST', '/api/orgs/:org/presence', 'presence heartbeat for a schedule', 'session', 'viewer', 'collaboration', [200, 400, 401, 404]),
  R('GET', '/api/orgs/:org/stream', 'live events as server-sent events (?project=): a record saved or deleted, presence, comments, audit rows', 'session', 'viewer', 'collaboration', [200, 401, 404, 429]),
  R('POST', '/api/alerts/inbound', 'inbound alert mail webhook (shared secret); the mail goes to the organisation inbox', 'secret', null, 'alerts', [200, 400, 401, 404, 503]),
  R('GET', '/api/orgs/:org/alerts/inbox', 'alert mail waiting to become alerts', 'session', 'viewer', 'alerts'),
  R('POST', '/api/orgs/:org/alerts/inbox/take', 'mark inbox mail as taken', 'session', 'editor', 'alerts', [200, 401, 403, 404]),
  R('POST', '/api/triggers/:kind', 'trigger host (cron, scheduler): add a cadence, schedule-update or email trigger event (header x-trigger-secret)', 'secret', null, 'triggers', [200, 401, 404, 429, 503]),
  R('GET', '/api/orgs/:org/triggers', 'trigger events waiting for the app to run routines', 'session', 'viewer', 'triggers'),
  R('POST', '/api/orgs/:org/triggers/take', 'mark trigger events as taken', 'session', 'editor', 'triggers', [200, 401, 403, 404]),
  R('POST', '/api/orgs/:org/reports/share', 'share a report summary with members of the organisation by mail', 'session', 'editor', 'reports', [200, 400, 401, 403, 404]),
  R('GET', '/api/ops/security', 'security posture: configured, attested and verified controls', 'session', 'operator', 'usage', [200, 401, 403]),
  R('POST', '/api/orgs/:org/workflows/:id/run', 're-run a saved workflow (record setting/workflow.<id>)', 'session or token', 'viewer', 'scripts', [200, 400, 401, 402, 403, 404, 413]),
  R('GET', '/api/v1/orgs/:org/schedules', 'the projects of the organisation and their versions', 'session or token', 'viewer', 'public'),
  R('GET', '/api/v1/orgs/:org/schedules/:id', 'one version: activities with their logic, resources, start date', 'session or token', 'viewer', 'public'),
  R('GET', '/api/v1/orgs/:org/schedules/:id/alerts', 'the alerts of a version', 'session or token', 'viewer', 'public'),
  R('GET', '/api/v1/orgs/:org/change-sets', 'accepted change sets (?since=<id>&limit=)', 'session or token', 'viewer', 'public'),
  R('GET', '/api/v1/orgs/:org/reports', 'exported reports (?since=<id>&limit=)', 'session or token', 'viewer', 'public'),
  R('GET', '/api/orgs/:org/webhooks', 'webhooks of the organisation and the events they can ask for (never the secret)', 'session', 'owner', 'public', [200, 401, 403, 404]),
  R('POST', '/api/orgs/:org/webhooks', 'add a webhook: an https URL that gets a signed POST per event; the signing secret is shown once', 'session', 'owner', 'public', [200, 400, 401, 403, 404]),
  R('DELETE', '/api/orgs/:org/webhooks/:id', 'remove a webhook', 'session', 'owner', 'public', [200, 401, 403, 404]),
  R('GET', '/api/orgs/:org/extensions', 'the extension store of the organisation: packages, live version, versions, upstream of a fork (?removed=1 adds removed ones)', 'session', 'viewer', 'extensions'),
  R('GET', '/api/orgs/:org/extensions/policy', 'the extension policy (F172) of the organisation and the instance kill list', 'session', 'viewer', 'extensions'),
  R('PUT', '/api/orgs/:org/extensions/policy', 'set the extension policy: Dev Tools, agents, versions only, approval, public store, engine rules, allow, block T3, scope ceiling, pins, disabled', 'session', 'owner', 'extensions', [200, 401, 403, 404]),
  R('GET', '/api/orgs/:org/extensions/updates', 'update notices: live versions newer than ?installed=key@version,... and forks whose upstream moved on', 'session', 'viewer', 'extensions'),
  R('GET', '/api/orgs/:org/extensions/:key/versions', 'the versions of an extension (no files)', 'session', 'viewer', 'extensions'),
  R('POST', '/api/orgs/:org/extensions/:key/versions', 'create a version: manifest, files as base64, notes; a version never changes', 'session', 'editor', 'extensions', [200, 400, 401, 403, 404, 409, 413]),
  R('GET', '/api/orgs/:org/extensions/:key/versions/:version', 'one version with its manifest and files (what an app installs)', 'session', 'viewer', 'extensions'),
  R('POST', '/api/orgs/:org/extensions/:key/deploy', 'make a version the one live version; new permissions need consent', 'session', 'owner', 'extensions', [200, 401, 403, 404, 409]),
  R('POST', '/api/orgs/:org/extensions/:key/rollback', 'deploy an older version (default: the one below the live version)', 'session', 'owner', 'extensions', [200, 401, 403, 404, 409]),
  R('POST', '/api/orgs/:org/extensions/:key/fork', 'Customize: copy a version into an editable org extension with an upstream link (the licence must allow it)', 'session', 'editor', 'extensions', [200, 400, 401, 403, 404, 409]),
  R('POST', '/api/orgs/:org/extensions/:key/restore', 'restore a removed extension within 30 days', 'session', 'owner', 'extensions', [200, 401, 403, 404]),
  R('GET', '/api/orgs/:org/extensions/:key/export', 'export an extension: package, every version with its files, its org storage', 'session', 'owner', 'extensions', [200, 401, 403, 404]),
  R('DELETE', '/api/orgs/:org/extensions/:key', 'remove an extension: not live any more, kept 30 days, then purged', 'session', 'owner', 'extensions', [200, 401, 403, 404]),
  R('GET', '/api/orgs/:org/extensions/:key/storage/:name', 'a value of the org storage of the extension', 'session', 'viewer', 'extensions'),
  R('PUT', '/api/orgs/:org/extensions/:key/storage/:name', 'set (or with null remove) a value of the org storage of the extension, 64 KB a value, 5 MB an extension', 'session', 'editor', 'extensions', [200, 400, 401, 403, 404, 413]),
  R('GET', '/api/extensions/kill-list', 'the instance-wide kill list of extensions (every app reads it at start)', 'session', null, 'extensions', [200, 401]),
  R('POST', '/api/extensions/kill-list', 'add an extension (or one version) to the kill list (instance admins only; anyone else gets 404)', 'session', null, 'extensions', [200, 400, 401, 404]),
  R('DELETE', '/api/extensions/kill-list/:key', 'take an extension off the kill list (?version=; instance admins only)', 'session', null, 'extensions', [200, 401, 404]),
  R('GET', '/api/orgs/:org/connectors', 'the outside connectors of the organisation (secrets never shown, PLG-063)', 'session', 'viewer', 'extensions'),
  R('PUT', '/api/orgs/:org/connectors/:id', 'save a connector: base URL, methods, a sealed secret', 'session', 'owner', 'extensions', [200, 400, 401, 403, 404]),
  R('DELETE', '/api/orgs/:org/connectors/:id', 'remove a connector', 'session', 'owner', 'extensions', [200, 401, 403, 404]),
  R('GET', '/api/orgs/:org/extensions/:key/runs', 'the scheduled server runs of an extension and their last results', 'session', 'viewer', 'extensions'),
  R('POST', '/api/orgs/:org/extensions/:key/runs/:command', 'Run now: run a server command of the extension once (10 a minute)', 'session', 'editor', 'extensions', [200, 401, 403, 404, 429]),
  R('POST', '/api/triggers/extensions', 'trigger host: run the due scheduled extension commands (header x-trigger-secret)', 'secret', null, 'triggers', [200, 401, 503]),
  R('GET', '/api/store/me', 'my public store author profile', 'session', null, 'store', [200, 401]),
  R('PUT', '/api/store/me', 'save my author profile (handle, name)', 'session', null, 'store', [200, 400, 401, 409]),
  R('PUT', '/api/store/authors/:handle/verified', 'mark an author verified (instance admins only; anyone else gets 404)', 'session', null, 'store', [200, 400, 401, 404]),
  R('POST', '/api/store/submissions', 'submit an extension version to the public store; it is scanned and waits for review (20 an hour)', 'session', null, 'store', [200, 400, 401, 413, 429]),
  R('GET', '/api/store/submissions', 'my submissions and their review state', 'session', null, 'store', [200, 401]),
  R('GET', '/api/store/review', 'the review queue (?status=; instance admins only)', 'session', null, 'store', [200, 401, 404]),
  R('POST', '/api/store/submissions/:id/review', 'approve or reject a submission (instance admins only)', 'session', null, 'store', [200, 400, 401, 404, 409]),
  R('GET', '/api/store/listings', 'the public store listings (?q=, ?category=)', 'session', null, 'store', [200, 401]),
  R('GET', '/api/store/listings/:key', 'one listing with its versions and rating', 'session', null, 'store'),
  R('GET', '/api/store/listings/:key/versions/:version', 'one published version with its manifest and files', 'session', null, 'store'),
  R('POST', '/api/store/listings/:key/ratings', 'rate a listing (after an install)', 'session', null, 'store', [200, 400, 401, 403, 404]),
  R('POST', '/api/orgs/:org/store/install', 'install a public store version into the organisation (consent to its scopes)', 'session', 'owner', 'store', [200, 400, 401, 403, 404, 409]),
  R('GET', '/api/orgs/:org/store/updates', 'update notices for the public store extensions of the organisation', 'session', 'viewer', 'store'),
  R('GET', '/api/challenge', 'the solver challenges (F178)', 'session', null, 'community', [200, 401]),
  R('GET', '/api/challenge/:id/board', 'the leaderboard of a challenge: every order replayed through plain airl', 'session', null, 'community'),
  R('POST', '/api/challenge/:id/entries', 'enter a rule and its orders; the server replays them', 'session', null, 'community', [200, 400, 401, 404, 422, 429]),
  R('POST', '/api/orgs/:org/client-link', 'make a sign-in-free read-only link to a schedule for a client (G8.1)', 'session', 'planner', 'community', [200, 400, 401, 403, 404]),
  R('GET', '/api/client-link/:token/comments', 'the comment thread of a client link (no sign-in)', 'none', null, 'community', [200, 404]),
  R('POST', '/api/client-link/:token/comments', 'leave a comment on a client link (no sign-in)', 'none', null, 'community', [200, 400, 404, 429]),
  R('GET', '/r/:token', 'the client link page (HTML, no sign-in)', 'none', null, 'community', [200, 404]),
  R('POST', '/api/orgs/:org/review-links', 'create a 7-day read-only presentation review link (public or verified work domain)', 'session', 'editor', 'community', [200, 400, 401, 403, 404, 429]),
  R('GET', '/api/orgs/:org/review-links', 'list active presentation review links created by the current member', 'session', 'viewer', 'community', [200, 401, 404]),
  R('DELETE', '/api/orgs/:org/review-links/:id', 'revoke an active presentation review link', 'session', 'viewer', 'community', [200, 401, 404]),
  R('GET', '/api/review-links/:id', 'read a shared presentation review link (public or verified work domain)', 'none', null, 'community', [200, 401, 403, 404]),
  R('GET', '/api/admin/users', 'shared People & Access (EXT-009): the members of my organisation with access level, projects and hidden parts (organisation owners)', 'session', 'owner', 'organisations', [200, 400, 401, 403, 404]),
  R('POST', '/api/admin/users', 'shared People & Access: add a person; answers a server-made passcode once (organisation owners)', 'session', 'owner', 'organisations', [200, 400, 401, 403, 404, 409]),
  R('PATCH', '/api/admin/users/:id', "shared People & Access: change a member's name, emails, access, projects, hidden parts or disabled state (organisation owners)", 'session', 'owner', 'organisations', [200, 400, 401, 403, 404, 409]),
  R('DELETE', '/api/admin/users/:id', 'shared People & Access: remove a member; never the last active admin (organisation owners)', 'session', 'owner', 'organisations', [200, 400, 401, 403, 404, 409]),
  R('POST', '/api/admin/users/:id/reset', 'shared People & Access: a new server-made passcode, shown once (organisation owners)', 'session', 'owner', 'organisations', [200, 400, 401, 403, 404, 409]),
  R('GET', '/api/admin/log', 'shared People & Access: the access log of my organisation, newest first (organisation owners)', 'session', 'owner', 'organisations', [200, 400, 401, 403, 404]),
  R('GET', '/api/admin/parts', 'shared People & Access: the parts a member can be hidden from and the presets (organisation owners)', 'session', 'owner', 'organisations', [200, 400, 401, 403, 404]),
  R('GET', '/api/admin/people', 'the people of my organisation: role, last sign-in, projects granted, AI access (organisation owners)', 'session', 'owner', 'organisations', [200, 400, 401, 403, 404]),
  R('POST', '/api/admin/people', 'add a person with a password when there is no mail for an invite; an existing account only gets the membership (organisation owners)', 'session', 'owner', 'organisations', [200, 400, 401, 403, 404, 409]),
  R('PUT', '/api/admin/people/:userId/password', "set a member's password and end their sessions (organisation owners; server admins)", 'session', 'owner', 'organisations', [200, 400, 401, 403, 404]),
  R('PUT', '/api/admin/people/:userId/ai', "set a member's AI chat and providers (organisation owners)", 'session', 'owner', 'organisations', [200, 400, 401, 403, 404, 422]),
  R('DELETE', '/api/admin/people/:userId', 'remove a member with their grants and AI access; not yourself, not the last owner (organisation owners)', 'session', 'owner', 'organisations', [200, 400, 401, 403, 404, 409]),
  R('GET', '/api/admin/access-log/export', 'the access log as a file (organisation owners)', 'session', 'owner', 'organisations', [200, 400, 401, 403, 404]),
  R('GET', '/api/admin/access-log', 'the access log, 90 days (?event=; organisation owners)', 'session', 'owner', 'organisations', [200, 400, 401, 403, 404]),
  R('GET', '/api/feedback/export', 'the feedback notes of my organisation as a file (organisation owners)', 'session', 'owner', 'community', [200, 400, 401, 403, 404]),
  R('GET', '/api/feedback', 'the feedback inbox of my organisation (?status=; organisation owners)', 'session', 'owner', 'community', [200, 400, 401, 403, 404]),
  R('POST', '/api/feedback', 'send a feedback note with up to 5 pinned elements', 'session', null, 'community', [200, 400, 401, 404, 429]),
  R('PATCH', '/api/feedback/:id', 'set the status of a feedback note (organisation owners)', 'session', 'owner', 'community', [200, 400, 401, 403, 404]),
  R('GET', '/api/skills', 'my skill-list settings (Auto / Manual, switched off, groups, last used) and own skills (F206)', 'session', null, 'community', [200, 401]),
  R('PUT', '/api/skills', 'save my skill-list settings (cleaned; at most 32000 characters)', 'session', null, 'community', [200, 400, 401]),
  R('POST', '/api/skills/own', 'a new own skill: name, what it does, instructions', 'session', null, 'community', [200, 400, 401, 409]),
  R('PUT', '/api/skills/own/:id', 'edit one of my own skills (the id stays)', 'session', null, 'community', [200, 400, 401, 404]),
  R('DELETE', '/api/skills/own/:id', 'delete one of my own skills', 'session', null, 'community', [200, 401, 404]),
  R('GET', '/api/community/me', 'my community profile, unread count and staff flag', 'session', null, 'community', [200, 401]),
  R('GET', '/api/community/channels', 'the channels with post counts', 'session', null, 'community', [200, 401]),
  R('GET', '/api/community/posts', 'posts of a channel (?channel=, ?tab=, ?q=, ?listing=)', 'session', null, 'community', [200, 400, 401]),
  R('POST', '/api/community/posts', 'a new post, with an optional repro pack', 'session', null, 'community', [200, 400, 401, 413, 429]),
  R('GET', '/api/community/posts/:id', 'one post with its replies', 'session', null, 'community'),
  R('POST', '/api/community/posts/:id', 'edit my post (title, body)', 'session', null, 'community', [200, 400, 401, 403, 404]),
  R('POST', '/api/community/posts/:id/comments', 'reply to a post', 'session', null, 'community', [200, 400, 401, 403, 404, 429]),
  R('POST', '/api/community/posts/:id/react', 'I see this too, Helpful (toggle)', 'session', null, 'community', [200, 400, 401, 404]),
  R('POST', '/api/community/posts/:id/accept', 'mark a reply as the answer (the poster or staff)', 'session', null, 'community', [200, 400, 401, 403, 404]),
  R('PUT', '/api/community/posts/:id/status', 'set the status of a post (staff)', 'session', null, 'community', [200, 400, 401, 403, 404]),
  R('GET', '/api/community/subscriptions', 'what I follow', 'session', null, 'community', [200, 401]),
  R('POST', '/api/community/subscriptions', 'follow a channel or a post', 'session', null, 'community', [200, 400, 401]),
  R('DELETE', '/api/community/subscriptions', 'stop following a channel or a post', 'session', null, 'community', [200, 400, 401]),
  R('POST', '/api/community/reports', 'report a post or a reply with a reason', 'session', null, 'community', [200, 400, 401, 404, 429]),
  R('GET', '/api/community/notifications', 'my notifications', 'session', null, 'community', [200, 401]),
  R('POST', '/api/community/notifications/read', 'mark notifications read', 'session', null, 'community', [200, 401]),
  R('GET', '/api/community/mod/reports', 'the moderation queue (staff only; anyone else gets 404)', 'session', null, 'community', [200, 401, 404]),
  R('POST', '/api/community/posts/:id/mod', 'hide, lock, move or merge a post (staff)', 'session', null, 'community', [200, 400, 401, 404]),
  R('POST', '/api/community/comments/:id/mod', 'hide or show a reply (staff)', 'session', null, 'community', [200, 400, 401, 404]),
  R('POST', '/api/community/reports/:id/resolve', 'close a report (staff)', 'session', null, 'community', [200, 400, 401, 404]),
  R('GET', '/api/community/audit', 'the moderation audit (staff)', 'session', null, 'community', [200, 401, 404]),
  R('POST', '/api/community/sync', 'post board card states and switches; statuses follow the board (staff)', 'session', null, 'community', [200, 400, 401, 404]),
  R('POST', '/api/community/release-notes/sync', 'write the release notes posts from the shipped cards (staff)', 'session', null, 'community', [200, 401, 404]),
  R('GET', '/api/community/test-it', 'the Test It switches I can turn on', 'session', null, 'community', [200, 401]),
  R('PUT', '/api/community/test-it', 'turn a Test It switch on or off for me', 'session', null, 'community', [200, 400, 401, 404]),
  R('GET', '/api/admin/plans', 'plan tier limits (instance admins listed in SCHEDMATE_ADMIN_EMAILS only; anyone else gets 404)', 'session', null, 'plan', [200, 401, 404]),
  R('PUT', '/api/admin/plans/:tier', 'set the active-project and archives-per-week limits of a plan tier (instance admins only)', 'session', null, 'plan', [200, 400, 401, 404]),
  R('GET', '/api/licence/status', 'whether the vendor public key for licence checks is configured', 'none', null, 'system', [200]),
  R('POST', '/api/licence/check', 'check an offline licence key against the vendor public key; the verdict is in the body', 'none', null, 'system', [200, 400]),
  R('GET', '/api/openapi.json', 'this listing as OpenAPI 3', 'none', null, 'system', [200]),
];

/** a path or a route regexp source -> a comparable shape: every parameter is ":p" */
export const shapeOf = (p) => String(p).replace(/^\^/, '').replace(/\$$/, '').replace(/\\\//g, '/').replace(/\\\./g, '.').replace(/\([^()]*\)/g, ':p').replace(/:[A-Za-z]+/g, ':p');

export function openApi(routes = ROUTES, info = {}) {
  const paths = {};
  for (const r of routes) {
    const params = [...r.path.matchAll(/:(\w+)/g)].map(m => ({ name: m[1], in: 'path', required: true, schema: { type: 'string' } }));
    const res = {}; for (const c of r.codes) res[String(c)] = { description: (HTTP_CODES.find(h => h[0] === c) || [0, 'see the status'])[1].split(';')[0] };
    (paths[r.path.replace(/:(\w+)/g, '{$1}')] ||= {})[r.method.toLowerCase()] = { summary: r.summary, tags: [r.tag], parameters: params, responses: res, 'x-auth': r.auth, 'x-role': r.role };
  }
  return { openapi: '3.0.3', info: { title: 'Solvarium API', version: info.version || '1', description: 'Script runs, organisations, records, plan, audit and reports.' }, paths };
}

// ---------------------------------------------------------------- the run
const isText = (v) => typeof v === 'string';
const dec = (b) => new TextDecoder().decode(b);
/** project: null | { id, archived, readOnly } (the caller has already answered 404 for a project outside the organisation) */
export function hostedRun({ E, role, project = null, body, now }) {
  const b = body && typeof body === 'object' && !Array.isArray(body) ? body : null;
  const bad = (status, error, extra = {}) => ({ status, body: { error, ...extra } });
  if (!b || !isText(b.script) || !b.script.trim()) return bad(400, 'Give the script as text: { "script": "PROJCALCSCHED ();" }.');
  if (b.script.length > LIMITS.script) return bad(413, 'The script is too large.');
  if (!RANK.hasOwnProperty(role)) return bad(403, 'No role for this request.');
  const files = b.files == null ? {} : b.files;
  if (typeof files !== 'object' || Array.isArray(files) || !Object.values(files).every(isText)) return bad(400, '"files" is { path: text }.');
  if (Object.keys(files).length > LIMITS.files) return bad(413, 'At most ' + LIMITS.files + ' files.');
  if (Object.values(files).some(t => t.length > LIMITS.fileBytes)) return bad(413, 'A file is too large.');
  const enc = new TextEncoder();
  for (const [path, text] of Object.entries(files)) {
    const why = /.[^./]+$/.test(path) && !/\.(pscript|pmac)$/i.test(path) ? guardUpload(enc.encode(text), path) : null; // a name without an extension, a script or a macro file is a plain script input
    if (why) return bad(400, path + ': ' + why, { code: 'upload_refused' });
  }
  if (b.macros != null && !isText(b.macros) && (typeof b.macros !== 'object' || Array.isArray(b.macros))) return bad(400, '"macros" is the text of a macro file or { NAME: value }.');
  for (const k of ['dryRun', 'skipUnsupported']) if (b[k] != null && typeof b[k] !== 'boolean') return bad(400, '"' + k + '" is true or false.');
  if (b.profile != null && !['auto', 'day', 'spider'].includes(b.profile)) return bad(400, '"profile" is auto, day or spider.');
  let fs; try { fs = memFs(files); } catch (e) { return bad(400, e.message); }
  const macros = isText(b.macros) ? parseMacroFile(b.macros) : b.macros || {};
  const s = createSession({ E, fs, now, user: 'api', role, readOnly: !!(project && project.readOnly), archived: !!(project && project.archived), dryRun: !!b.dryRun, skipUnsupported: !!b.skipUnsupported, profile: b.profile || 'auto', macros });
  const r = s.run(b.script, { file: 'api' });
  const written = {}; for (const f of fs.list()) written[f] = f in files ? undefined : fs.text(f);
  const report = { exit: r.exit, log: r.log.map(logLine), reports: r.reports, audit: r.audit, planned: r.planned, stats: r.stats, dryRun: !!r.dryRun, files: Object.fromEntries(Object.entries(written).filter(([, v]) => v != null && v.length <= 200000)) };
  const refusal = r.exit === 2 && r.log.find(e => e.status === 'refused');
  if (refusal) {
    const code = refusal.code === 402 ? 'entitlement_' + (project && project.archived ? 'project_archived' : 'project_read_only') : refusal.code === 403 ? 'forbidden' : 'not_found';
    return { status: refusal.code, body: { error: String(refusal.message || '').replace(/^HTTP \d+: /, ''), code, ...report } };
  }
  return { status: 200, body: report };
}

// ---------------------------------------------------------------- wrappers and the regression harness
export const jsSample = () => [
  "// schedmate-script.mjs: the ES-module wrapper of the headless session (src/workspace/logic/scriptApi.js)",
  "import { run, command } from './scriptApi.js';",
  "import * as E from './engine.js';",
  "",
  "const report = run('PROJCALCSCHED ();', { E, files: { 'in/a.txt': '...' }, role: 'planner' });",
  "console.log(report.exit, report.reports[0].finish);",
  "",
  "const one = command('PROJCALCSCHED', [], { E, project });   // one command, no script",
].join('\n');
export const pythonSample = () => [
  'import json, subprocess',
  '',
  'def run(script, macros=None, root=".", quiet=True):',
  '    """Run a script with the command line and return the JSON report: {"exit": 0|1|2, "reports": [...], "stats": {...}}"""',
  '    args = ["node", "scripts/schedmate-cli.mjs", "run", script, "--root", root, "--json", "report.json"]',
  '    if macros: args += ["--macros", macros]',
  '    if quiet: args.append("--quiet")',
  '    p = subprocess.run(args, capture_output=True, text=True)',
  '    with open(root + "/report.json") as f:',
  '        report = json.load(f)',
  '    report["exit"] = p.returncode',
  '    return report',
  '',
  'if __name__ == "__main__":',
  '    r = run("nightly.pscript", macros="site.pmac")',
  '    print(r["exit"], len(r["reports"]))',
].join('\n');
/** the regression harness: one script per behaviour that must not change, each with the exit code it must give */
export const REGRESSION = [
  { id: 'R1', name: 'House A script 1 replays to the golden dates', script: 'cf_script1', exit: 0, suite: 'test:ws-c11' },
  { id: 'R2', name: 'House A script 2 (Standard levelling) replays to the golden dates', script: 'cf_script2', exit: 0, suite: 'test:ws-c11' },
  { id: 'R3', name: 'Nightly Riverside run: exit 1 with two warnings', script: 'nightly.pscript', exit: 1, suite: 'test:ws-c11' },
  { id: 'R4', name: 'The command line and the window give the same JSON report', script: 'nightly.pscript', exit: 1, suite: 'test:ws-c11' },
  { id: 'R5', name: 'A viewer is refused a writing command (403) and a hidden object is 404', script: 'viewer.pscript', exit: 2, suite: 'test:ws-c11' },
  { id: 'R6', name: 'The hosted run answers 402 on an archived project', script: 'hosted', exit: 2, suite: 'test:ws-c11' },
];
