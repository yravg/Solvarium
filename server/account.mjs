// Account data export and admin deletion (T-12-06, plan 2.10).
// Export: any member downloads one ZIP with everything the organisation holds (records, members, plan state,
// billing history, audit logs). The model key never leaves the server: the ZIP says only whether one is set.
// Deletion: an owner deletes a member's SchedMate account. Sessions, memberships, pending invites and sign-in
// links go, so that person can no longer sign in. The account_audit row keeps the event (who, whom, when)
// with no project content and no email.
import { createRequire } from 'node:module';
import { HttpError } from './auth.mjs';
import { projectAccess } from './records.mjs';

const { zipSync, strToU8 } = createRequire(new URL('../app/package.json', import.meta.url))('fflate');
const safe = (s) => String(s).replace(/[^\w.-]+/g, '_').slice(0, 80) || 'x';

const parseObj = (d) => { if (typeof d === 'string') { try { return JSON.parse(d); } catch { return null; } } return d && typeof d === 'object' ? d : null; };

export function createAccount({ db, auth, now = () => Date.now(), admins = [] }) {
  const iso = () => new Date(now()).toISOString();
  const all = (sql, ...a) => db.all(sql, ...a);
  const { isAdmin, scope: access } = projectAccess(admins);
  const log = (orgId, actor, action, subject) =>
    db.run('INSERT INTO account_audit (account_id, actor, action, subject, at) VALUES (?, ?, ?, ?, ?)', orgId, actor, action, subject, iso());

  return {
    /** The organisation's data as ZIP bytes. Members only; ungranted real projects are filtered per caller, and member_hidden 'export' is enforced. */
    async exportZip(user, orgId) {
      orgId = Number(orgId);
      const role = await auth.roleIn(user.id, orgId);
      if (!role) throw new HttpError(404, 'Organisation not found.');
      if (role === 'viewer' && !isAdmin(user)) {
        const mh = await db.get('SELECT hidden_json FROM member_hidden WHERE account_id = ? AND user_id = ?', orgId, user.id);
        let hid = [];
        try { const v = mh && JSON.parse(mh.hidden_json); if (Array.isArray(v)) hid = v; } catch { /* ignore */ }
        if (hid.includes('export')) throw new HttpError(403, 'Export is turned off for you in this organisation. Ask an owner (People & Access).');
      }
      const sc = await access(db, user, orgId, role);
      const hiddenPlanIds = new Set(), hiddenProjKeys = new Set();
      for (const p of (sc.idx && Array.isArray(sc.idx.projects) ? sc.idx.projects : [])) {
        if (p && !sc.can(p)) {
          if (p.plan_id != null) hiddenPlanIds.add(String(p.plan_id));
          hiddenProjKeys.add(String(p.id));
          if (p.code) hiddenProjKeys.add(String(p.code));
        }
      }
      await log(orgId, user.id, 'export', null);
      const org = await db.get('SELECT id, name, plan_tier, time_zone, created_at FROM accounts WHERE id = ?', orgId);
      const json = (v) => strToU8(JSON.stringify(v, null, 2));
      const planProjects = (await all('SELECT * FROM projects WHERE account_id = ?', orgId)).filter(p => !hiddenPlanIds.has(String(p.id)));
      const files = {
        'README.txt': strToU8(`Solvarium data export for ${org.name}\nExported ${iso()} by ${user.email}.\n\nrecords/<kind>/<id>.json holds each project, version, scenario, update and lesson. Chat sessions are private to each user, so they are not included.\nThe other files hold members, plan and project slots, billing and the audit logs.\nThe model key is not included; model-setup.json says only whether one is set.\n`),
        'organisation.json': json(org),
        'members.json': json(await all('SELECT u.email, u.name, m.role, m.created_at FROM members m JOIN users u ON u.id = m.user_id WHERE m.account_id = ? ORDER BY u.email' + db.bin, orgId)),
        'invites.json': json(await all('SELECT email, role, expires_at, accepted_at FROM invites WHERE account_id = ?', orgId)),
        'plan-projects.json': json(planProjects),
        'archive-events.json': json(await all('SELECT * FROM archive_events WHERE account_id = ?', orgId)),
        'plan-audit.json': json(await all('SELECT * FROM plan_audit WHERE account_id = ? ORDER BY id', orgId)),
        'account-audit.json': json(await all('SELECT * FROM account_audit WHERE account_id = ? ORDER BY id', orgId)),
        'audit-log.json': json(await all('SELECT * FROM audit_log WHERE account_id = ? ORDER BY id', orgId)),
        'subscription.json': json(await db.get('SELECT * FROM subscriptions WHERE account_id = ?', orgId) || null),
        'invoices.json': json(await all('SELECT * FROM invoices WHERE account_id = ? ORDER BY issued_at', orgId)),
        'model-setup.json': json({ keySet: !!(await db.get('SELECT 1 AS one FROM ai_setup WHERE account_id = ?', orgId)), usage: await all('SELECT window_start, count FROM ai_usage WHERE account_id = ?', orgId) }),
      };
      // home-hub, owner decision 2026-11-03: chat sessions are private to each user, so the organisation export leaves them out
      for (const r of await all("SELECT * FROM records WHERE account_id = ? AND kind <> 'session'", orgId)) {
        if ((r.kind === 'version' || r.kind === 'scenario') && !sc.canCut(r.id)) continue;
        if (r.project != null && hiddenProjKeys.has(String(r.project))) continue;
        let parsed = JSON.parse(r.data);
        if (r.kind === 'project' && r.id === 'index') {
          const x = parseObj(parsed);
          if (x && Array.isArray(x.projects) && !x.projects.every(sc.can)) {
            const cut = { ...x, projects: x.projects.filter(sc.can) };
            parsed = typeof parsed === 'string' ? JSON.stringify(cut) : cut;
          }
        }
        files[`records/${r.kind}/${safe(r.id)}.json`] = json({ id: r.id, project: r.project, updatedBy: r.updated_by, updatedAt: r.updated_at, data: parsed });
      }
      return { file: { name: `schedmate-${safe(org.name)}-${iso().slice(0, 10)}.zip`, type: 'application/zip', bytes: zipSync(files) } };
    },

    /** An owner deletes a member's account. Refused when that person also belongs to an organisation the owner does not own. */
    async deleteUser(admin, orgId, userId) {
      orgId = Number(orgId);
      const own = await auth.roleIn(admin.id, orgId);
      if (!own) throw new HttpError(404, 'Organisation not found.');
      if (own !== 'owner') throw new HttpError(403, 'Only an owner can delete an account.');
      if (userId === admin.id) throw new HttpError(409, 'You cannot delete your own account here. Ask another owner.');
      return db.tx(async (t) => {
        await t.lockAccount(orgId); // one deletion per organisation at a time
        const target = await t.get('SELECT u.* FROM members m JOIN users u ON u.id = m.user_id WHERE m.account_id = ? AND m.user_id = ?', orgId, userId);
        if (!target) throw new HttpError(404, 'Member not found.');
        let elsewhere = 0;
        for (const m of await t.all('SELECT account_id FROM members WHERE user_id = ?', userId)) if ((await auth.roleIn(admin.id, m.account_id, t)) !== 'owner') elsewhere++;
        if (elsewhere) throw new HttpError(409, 'This person also belongs to an organisation you do not own. Remove them from this organisation instead.');
        const orgs = (await t.all('SELECT account_id FROM members WHERE user_id = ?', userId)).map(m => m.account_id);
        await t.run('DELETE FROM sessions WHERE user_id = ?', userId);
        await t.run('DELETE FROM members WHERE user_id = ?', userId);
        await t.run('DELETE FROM invites WHERE email = ? AND accepted_at IS NULL', target.email);
        await t.run('DELETE FROM magic_links WHERE email = ?', target.email);
        // Records and invites they wrote stay with the organisation, now attributed to the owner who deleted them.
        await t.run('UPDATE records SET updated_by = ? WHERE updated_by = ?', admin.id, userId);
        await t.run('UPDATE invites SET invited_by = ? WHERE invited_by = ?', admin.id, userId);
        await t.run('DELETE FROM users WHERE id = ?', userId);
        for (const o of orgs) await log(o, admin.id, 'delete-user', userId);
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
