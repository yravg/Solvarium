// Account data export and admin deletion (T-12-06, plan 2.10).
// Export: any member downloads one ZIP with everything the organisation holds (records, members, plan state,
// billing history, audit logs). The model key never leaves the server: the ZIP says only whether one is set.
// Deletion: an owner deletes a member's SchedMate account. Sessions, memberships, pending invites and sign-in
// links go, so that person can no longer sign in. The account_audit row keeps the event (who, whom, when)
// with no project content and no email.
import { createRequire } from 'node:module';
import { HttpError } from './auth.mjs';
import { tx } from './db/migrate.mjs';

const { zipSync, strToU8 } = createRequire(new URL('../app/package.json', import.meta.url))('fflate');
const safe = (s) => String(s).replace(/[^\w.-]+/g, '_').slice(0, 80) || 'x';

export function createAccount({ db, auth, now = () => Date.now() }) {
  const iso = () => new Date(now()).toISOString();
  const all = (sql, ...a) => db.prepare(sql).all(...a);
  const log = (orgId, actor, action, subject) =>
    db.prepare('INSERT INTO account_audit (account_id, actor, action, subject, at) VALUES (?, ?, ?, ?, ?)').run(orgId, actor, action, subject, iso());

  return {
    /** The organisation's data as ZIP bytes. Members only; an outsider gets 404 like every tenant route. */
    exportZip(user, orgId) {
      orgId = Number(orgId);
      if (!auth.roleIn(user.id, orgId)) throw new HttpError(404, 'Organisation not found.');
      log(orgId, user.id, 'export', null);
      const org = db.prepare('SELECT id, name, plan_tier, time_zone, created_at FROM accounts WHERE id = ?').get(orgId);
      const json = (v) => strToU8(JSON.stringify(v, null, 2));
      const files = {
        'README.txt': strToU8(`SchedMate data export for ${org.name}\nExported ${iso()} by ${user.email}.\n\nrecords/<kind>/<id>.json holds each project, version, scenario, update, chat session and lesson.\nThe other files hold members, plan and project slots, billing and the audit logs.\nThe model key is not included; model-setup.json says only whether one is set.\n`),
        'organisation.json': json(org),
        'members.json': json(all('SELECT u.email, u.name, m.role, m.created_at FROM members m JOIN users u ON u.id = m.user_id WHERE m.account_id = ? ORDER BY u.email', orgId)),
        'invites.json': json(all('SELECT email, role, expires_at, accepted_at FROM invites WHERE account_id = ?', orgId)),
        'plan-projects.json': json(all('SELECT * FROM projects WHERE account_id = ?', orgId)),
        'archive-events.json': json(all('SELECT * FROM archive_events WHERE account_id = ?', orgId)),
        'plan-audit.json': json(all('SELECT * FROM plan_audit WHERE account_id = ? ORDER BY id', orgId)),
        'account-audit.json': json(all('SELECT * FROM account_audit WHERE account_id = ? ORDER BY id', orgId)),
        'audit-log.json': json(all('SELECT * FROM audit_log WHERE account_id = ? ORDER BY id', orgId)),
        'subscription.json': json(db.prepare('SELECT * FROM subscriptions WHERE account_id = ?').get(orgId) || null),
        'invoices.json': json(all('SELECT * FROM invoices WHERE account_id = ? ORDER BY issued_at', orgId)),
        'model-setup.json': json({ keySet: !!db.prepare('SELECT 1 FROM ai_setup WHERE account_id = ?').get(orgId), usage: all('SELECT window_start, count FROM ai_usage WHERE account_id = ?', orgId) }),
      };
      for (const r of all('SELECT * FROM records WHERE account_id = ?', orgId))
        files[`records/${r.kind}/${safe(r.id)}.json`] = json({ id: r.id, project: r.project, updatedBy: r.updated_by, updatedAt: r.updated_at, data: JSON.parse(r.data) });
      return { file: { name: `schedmate-${safe(org.name)}-${iso().slice(0, 10)}.zip`, type: 'application/zip', bytes: zipSync(files) } };
    },

    /** An owner deletes a member's account. Refused when that person also belongs to an organisation the owner does not own. */
    deleteUser(admin, orgId, userId) {
      orgId = Number(orgId);
      const own = auth.roleIn(admin.id, orgId);
      if (!own) throw new HttpError(404, 'Organisation not found.');
      if (own !== 'owner') throw new HttpError(403, 'Only an owner can delete an account.');
      if (userId === admin.id) throw new HttpError(409, 'You cannot delete your own account here. Ask another owner.');
      return tx(db, () => {
        const target = db.prepare('SELECT u.* FROM members m JOIN users u ON u.id = m.user_id WHERE m.account_id = ? AND m.user_id = ?').get(orgId, userId);
        if (!target) throw new HttpError(404, 'Member not found.');
        const elsewhere = all('SELECT account_id FROM members WHERE user_id = ?', userId).filter(m => auth.roleIn(admin.id, m.account_id) !== 'owner');
        if (elsewhere.length) throw new HttpError(409, 'This person also belongs to an organisation you do not own. Remove them from this organisation instead.');
        const orgs = all('SELECT account_id FROM members WHERE user_id = ?', userId).map(m => m.account_id);
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
        db.prepare('DELETE FROM members WHERE user_id = ?').run(userId);
        db.prepare('DELETE FROM invites WHERE email = ? AND accepted_at IS NULL').run(target.email);
        db.prepare('DELETE FROM magic_links WHERE email = ?').run(target.email);
        // Records and invites they wrote stay with the organisation, now attributed to the owner who deleted them.
        db.prepare('UPDATE records SET updated_by = ? WHERE updated_by = ?').run(admin.id, userId);
        db.prepare('UPDATE invites SET invited_by = ? WHERE invited_by = ?').run(admin.id, userId);
        db.prepare('DELETE FROM users WHERE id = ?').run(userId);
        for (const o of orgs) log(o, admin.id, 'delete-user', userId);
        return { deleted: userId };
      });
    },
  };
}

// Routes for index.mjs, in its [method, pattern, handler, signedIn] shape.
export function accountRoutes(account) {
  return [
    ['GET', /^\/api\/orgs\/([\w-]+)\/export$/, ({ user, m }) => account.exportZip(user, m[1]), true],
    ['DELETE', /^\/api\/orgs\/([\w-]+)\/members\/([\w-]+)$/, ({ user, m }) => account.deleteUser(user, m[1], m[2]), true],
  ];
}
