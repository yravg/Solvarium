// F46 on the server (T-14-07, T-14-09): the limit check at import and un-archive, archives per week,
// and downgrade. Each action is one write transaction (see tx in db/migrate.mjs), so two imports racing
// for one free slot create exactly one project. The rules are the app's own decide() (analysis/reports/plan.js),
// never a second copy. Every allow and refuse decision is written to plan_audit with the user and the time.
// ponytail: the Monday 00:00 archive reset uses the server's time zone (UTC on the VPS, the D8 fallback);
// accounts.time_zone is stored for when per-account resets are needed.
import { decide, planStatus as status } from '../app/src/analysis/reports/plan.js';
import { tx } from './db/migrate.mjs';
import { HttpError } from './auth.mjs';

const INF = (n) => (n == null ? Infinity : n);
const planOf = (db, accountId) => {
  const r = db.prepare('SELECT p.tier, p.active_limit, p.archives_per_week FROM accounts a JOIN plans p ON p.tier = a.plan_tier WHERE a.id = ?').get(accountId);
  if (!r) throw new Error('Account not found');
  return { tier: r.tier, activeLimit: INF(r.active_limit), archivesPerWeek: INF(r.archives_per_week) };
};
// Rows in the shape decide() reads: { id, name, archived_at, identity: { short, db } }
const state = (db, accountId) => ({
  projects: db.prepare('SELECT id, schedmate_id, short_name, source_db, name, archived_at, read_only FROM projects WHERE account_id = ? ORDER BY id').all(accountId)
    .map(r => ({ id: Number(r.id), name: r.name, archived_at: r.archived_at, readOnly: !!r.read_only, schedmate_id: r.schedmate_id, identity: { short: r.short_name, db: r.source_db } })),
  archives: db.prepare("SELECT at FROM archive_events WHERE account_id = ? AND action = 'archive'").all(accountId).map(r => r.at),
});
const audit = (db, accountId, user, action, subject, d, at) =>
  db.prepare('INSERT INTO plan_audit (account_id, user, action, subject, result, message, at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(accountId, user, action, subject, d.allow ? 'allow' : 'refuse', d.message, at);

// Returns { allow, message, projectId?, revisionOf? }. Refusals are audited and returned, not thrown.
export function importProject(db, { accountId, user, identity, name, now = Date.now() }) {
  return tx(db, () => {
    const at = new Date(now).toISOString();
    const { projects, archives } = state(db, accountId);
    // identity: the SchedMate project ID first, so a monthly short-name change stays one project (spec section 8)
    const bySid = identity.schedmateId && projects.find(p => p.schedmate_id === identity.schedmateId);
    const idn = bySid ? bySid.identity : { short: identity.short, db: identity.db || 'local' };
    let d = decide('import', { projects, archives, now, plan: planOf(db, accountId), identity: idn });
    const ro = d.revisionOf && projects.find(p => p.id === d.revisionOf && p.readOnly);
    if (ro) d = { allow: false, message: ro.name + ' is read-only: it is beyond the plan limit. Archive another project or upgrade to update it.' };
    audit(db, accountId, user, 'import', name || identity.short, d, at);
    if (!d.allow) return d;
    if (d.revisionOf) {
      db.prepare('UPDATE projects SET revisions = revisions + 1 WHERE id = ?').run(d.revisionOf);
      return { ...d, projectId: d.revisionOf };
    }
    const id = db.prepare('INSERT INTO projects (account_id, schedmate_id, short_name, source_db, name, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(accountId, identity.schedmateId || null, idn.short, idn.db, name || idn.short, at).lastInsertRowid;
    return { ...d, projectId: Number(id) };
  });
}

function toggle(action, db, { accountId, user, projectId, now = Date.now() }) {
  return tx(db, () => {
    const at = new Date(now).toISOString();
    const { projects, archives } = state(db, accountId);
    const d = decide(action, { projects, archives, now, plan: planOf(db, accountId), projectId });
    const p = projects.find(x => x.id === projectId);
    audit(db, accountId, user, action, p ? p.name : String(projectId), d, at);
    if (!d.allow) return d;
    db.prepare('UPDATE projects SET archived_at = ? WHERE id = ?').run(action === 'archive' ? at : null, projectId);
    db.prepare('INSERT INTO archive_events (account_id, project_id, action, at) VALUES (?, ?, ?, ?)').run(accountId, projectId, action, at);
    refreshReadOnly(db, accountId, now);
    return d;
  });
}
export const archiveProject = (db, args) => toggle('archive', db, args);
export const unarchiveProject = (db, args) => toggle('unarchive', db, args);

// Active projects beyond the plan limit are read-only (the newest ones; never deleted). Called after every
// plan change and archive, so freeing a slot makes a read-only project writable again.
function refreshReadOnly(db, accountId, now) {
  const { projects, archives } = state(db, accountId);
  const ro = new Set(status(projects, archives, now, planOf(db, accountId)).readOnlyIds);
  const set = db.prepare('UPDATE projects SET read_only = ? WHERE id = ?');
  projects.forEach(p => set.run(ro.has(p.id) ? 1 : 0, p.id));
  return [...ro];
}

// Downgrade or upgrade (T-14-09): a downgrade marks the projects beyond the new limit read-only, never deletes.
export const setPlan = (db, args) => tx(db, () => applyPlan(db, args));
// Same, inside a caller's transaction (billing webhooks).
export function applyPlan(db, { accountId, user, tier, now = Date.now() }) {
  db.prepare('UPDATE accounts SET plan_tier = ? WHERE id = ?').run(tier, accountId);
  const readOnlyIds = refreshReadOnly(db, accountId, now);
  const message = 'plan ' + tier + (readOnlyIds.length ? ' · ' + readOnlyIds.length + ' project(s) read-only beyond the limit' : '');
  audit(db, accountId, user, 'plan', tier, { allow: true, message }, new Date(now).toISOString());
  return { tier, readOnlyIds, message };
}
export const isReadOnly = (db, projectId) => { const r = db.prepare('SELECT archived_at, read_only FROM projects WHERE id = ?').get(projectId); return !r || !!r.archived_at || !!r.read_only; };

// Slot counter: "2 of 2 active", archives left this week and when they reset.
export function planStatus(db, accountId, now = Date.now()) {
  const { projects, archives } = state(db, accountId);
  const s = status(projects, archives, now, planOf(db, accountId));
  return { tier: s.plan.tier, used: s.used, limit: s.limit, free: s.free, archivesLeft: s.archivesLeft, archivesUsed: s.archivesUsed,
    archivesPerWeek: s.plan.archivesPerWeek, weekOf: s.weekOf, resetsAt: s.resetsAt, readOnlyIds: s.readOnlyIds };
}

export const auditLog = (db, accountId) => db.prepare('SELECT user, action, subject, result, message, at FROM plan_audit WHERE account_id = ? ORDER BY id').all(accountId);

// T-14-12: the HTTP face of this module, in index.mjs's [method, pattern, handler, signedIn] shape. The org in
// the path is the account; membership is checked per request (404 for a stranger, 403 for a viewer acting).
export function planRoutes(db, auth) {
  const member = (user, org, act) => {
    const role = auth.roleIn(user.id, org);
    if (!role) throw new HttpError(404, 'Not found.');
    if (act && role === 'viewer') throw new HttpError(403, 'Viewers cannot change projects.');
    return Number(org);
  };
  const who = (user) => user.email || String(user.id);
  return [
    ['GET', /^\/api\/orgs\/([\w-]+)\/plan$/, ({ user, m }) => { const a = member(user, m[1]); return { ...planStatus(db, a), audit: auditLog(db, a).slice(-50) }; }, true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/plan\/import$/, ({ user, m, body }) => importProject(db, { accountId: member(user, m[1], true), user: who(user), identity: body.identity || {}, name: body.name }), true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/plan\/(archive|unarchive)$/, ({ user, m, body }) =>
      (m[2] === 'archive' ? archiveProject : unarchiveProject)(db, { accountId: member(user, m[1], true), user: who(user), projectId: Number(body.projectId) }), true],
  ];
}
