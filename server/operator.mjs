// Operator access to customer workspaces (ADM-010, managed service). The operators are the e-mails in SCHEDMATE_OPERATORS (the same list as the
// operations page). An operator is not a member of the customer's organisation, so the ordinary tenant check answers 404 to them; this is the one
// separate door, and it is narrow: read-only, a written reason of at least 10 characters on every call, and every call (the list and each record
// read) is appended to the CUSTOMER'S audit trail as action 'operator-access' under the operator's e-mail, where the organisation's members can read it.
// A non-operator gets 404, an unknown organisation 404 with no row written, a missing reason 400 with no data returned.
import { HttpError } from './auth.mjs';

const MIN_REASON = 10;

export function createOperator({ db, audit, usage }) {
  return {
    // body: { reason, kind?, id? }. Without kind and id: the record list (no payloads). With both: that one record's data.
    async read(user, orgId, body = {}) {
      usage.operator(user);
      const reason = String(body.reason || '').trim();
      if (reason.length < MIN_REASON) throw new HttpError(400, 'Give the reason for this access (at least ' + MIN_REASON + ' characters). It is shown to the organisation.');
      const org = await db.get('SELECT id, name FROM accounts WHERE id = ?', Number(orgId));
      if (!org) throw new HttpError(404, 'Not found.');
      const one = body.kind != null || body.id != null;
      let out;
      if (one) {
        if (String(body.kind) === 'session') throw new HttpError(404, 'Not found.'); // home-hub, owner decision 2026-11-03: chat sessions are private, never readable here
        const r = await db.get('SELECT kind, id, project, data, updated_at FROM records WHERE account_id = ? AND kind = ? AND id = ?', org.id, String(body.kind), String(body.id));
        if (!r) throw new HttpError(404, 'Not found.');
        out = { org: org.id, record: { kind: r.kind, id: r.id, project: r.project, updated_at: r.updated_at, data: JSON.parse(r.data) } };
      } else {
        const rows = await db.all("SELECT kind, id, project, updated_at FROM records WHERE account_id = ? AND kind <> 'session' ORDER BY kind, id", org.id); // chat sessions stay private
        out = { org: org.id, name: org.name, records: rows.map(r => ({ kind: r.kind, id: r.id, project: r.project, updated_at: r.updated_at })) };
      }
      await audit.systemAdd(user, org.id, { action: 'operator-access', subject: one ? body.kind + '/' + body.id : 'record list', message: reason.slice(0, 500), result: 'read' });
      return out;
    },
  };
}

export function operatorRoutes(op) {
  return [['POST', /^\/api\/ops\/orgs\/([\w-]+)\/read$/, ({ user, m, body }) => op.read(user, m[1], body), true]];
}
