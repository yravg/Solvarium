// PLG-051 (PRD 6.14): headless MCP for organisation scripts. POST /api/orgs/:org/mcp?version=<version record id> takes one JSON-RPC message (initialize, ping and tools/list need no version)
// (app/src/plugins/mcp.js) and answers it on a stub app over that saved version (nothing is written back: a proposal comes back as data for the
// planner to accept in the app). The caller is a session or a personal API token (scripts.mjs principalOf): a revoked token gets 401, a token
// of another organisation 404, and a viewer token is a read-only connection (T0 tools only). The F172 "agents / MCP" switch off refuses every
// call (403). Every call of tier T1 and above and every refusal is one audit row with actor agent:<token label or e-mail>.
import { createHash } from 'node:crypto';
import * as E from '../app/src/engine/engine.js';
import { reviveProject } from '../app/src/projects/store.js';
import { stubApp } from '../app/src/plugins/testKit.js';
import { createMcp, mcpCaller } from '../app/src/plugins/mcp.js';
import { normalizePolicy } from '../app/src/plugins/policy.js';
import { roleOf, effectiveRole } from '../app/src/workspace/logic/hostedApi.js';
import { principalOf } from './scripts.mjs';
import { HttpError } from './auth.mjs';
import { projectAccess } from './records.mjs';

const parse = (d) => { try { while (typeof d === 'string') d = JSON.parse(d); } catch { return null; } return d && typeof d === 'object' ? d : null; };

export function mcpRoutes({ db, auth, audit, admins = [] }) {
  const principal = principalOf(db, auth), { scope } = projectAccess(admins);
  const handle = async ({ req, m, body }) => {
    const org = m[1], { user, tokenRole } = await principal(req, org);
    const member = await auth.roleIn(user.id, org);
    if (!member) throw new HttpError(404, 'Not found.');
    const pol = await db.get('SELECT data FROM ext_policy WHERE account_id = ?', Number(org)).catch(() => null);
    if (!normalizePolicy(pol ? JSON.parse(pol.data) : null).agents) throw new HttpError(403, 'Agents and MCP are switched off for this organisation (Settings > Extensions).');
    const role = effectiveRole(roleOf(member), tokenRole), readOnly = role === 'viewer';
    const vid = new URL(req.url, 'http://x').searchParams.get('version');
    let project = null;
    if (vid) {
      const r = await db.get("SELECT data FROM records WHERE account_id = ? AND kind = 'version' AND id = ?", Number(org), String(vid));
      const d = r && parse(r.data);
      if (!d || !(await scope(db, user, org, member)).canCut(vid)) throw new HttpError(404, 'Not found.'); // another organisation's version, or a project not granted to this member (T-10-02)
      try { project = reviveProject(E, typeof d.project === 'string' ? d.project : JSON.stringify(d.project)); } catch { throw new HttpError(400, 'The saved version could not be read.'); }
      if (d.startDate) project.startDate = d.startDate;
    }
    const app = project ? stubApp(project, E) : null;
    if (app && project.startDate) app.state.startDate = project.startDate;
    if (app) app.state.role = role;
    const b = (/^Bearer\s+(\S+)/.exec(req.headers.authorization || '') || [])[1];
    const tok = tokenRole && b ? await db.get('SELECT label FROM api_tokens WHERE token_hash = ?', createHash('sha256').update(b).digest('hex')) : null;
    const name = String((tok && tok.label) || user.email || user.id).slice(0, 60); // the agent's name in the audit trail: the token label
    const rows = [];
    const call = app ? mcpCaller(app, { name, readOnly, role: () => role, audit: (row) => rows.push(row) })
      : async () => ({ ok: false, error: { code: 'NO_VERSION', message: 'Name a saved version: POST /api/orgs/' + org + '/mcp?version=<version id>.' } });
    const srv = createMcp({ call, readOnly, name });
    const answer = await srv.handle(body);
    for (const row of rows) {
      try { await audit.add(user, org, { action: 'mcp', subject: row.method, result: row.ok ? 'ok' : 'refuse', message: row.actor + ' ' + row.method + (row.code ? ' ' + row.code : ''), detail: { actor: row.actor, tier: row.tier, ids: row.ids, digest: row.digest, version: vid || null, readOnly } }); } catch (e) { console.error(e); }
    }
    return answer || {};
  };
  return [['POST', /^\/api\/orgs\/([\w-]+)\/mcp$/, handle]];
}
