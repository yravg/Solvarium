// F46 on the server (T-14-07, T-14-09): the limit check at import and un-archive, archives per week,
// and downgrade. Each action is one write transaction (see tx in db/migrate.mjs), so two imports racing
// for one free slot create exactly one project. The rules are the app's own decide() (analysis/reports/plan.js),
// never a second copy. Every allow and refuse decision is written to plan_audit with the user and the time.
// The Monday 00:00 archive reset follows accounts.time_zone (Intl; UTC when it is unknown, the D8 fallback).
// A 3rd archive in a week is allowed but its slot stays held until that reset (planStatus.pending).
// A refusal answers HTTP 402 with an entitlement code (planRoutes); the decision is audited either way.
import { decide, planStatus as status } from '../app/src/analysis/reports/plan.js';
import { tx } from './db/migrate.mjs';
import { HttpError } from './auth.mjs';

const INF = (n) => (n == null ? Infinity : n);
const planOf = (db, accountId) => {
  const r = db.prepare('SELECT p.tier, p.active_limit, p.archives_per_week FROM accounts a JOIN plans p ON p.tier = a.plan_tier WHERE a.id = ?').get(accountId);
  if (!r) throw new Error('Account not found');
  return { tier: r.tier, activeLimit: INF(r.active_limit), archivesPerWeek: INF(r.archives_per_week) };
};
const zoneOf = (db, accountId) => { const r = db.prepare('SELECT time_zone FROM accounts WHERE id = ?').get(accountId); return (r && r.time_zone) || 'UTC'; };
// Rows in the shape decide() reads: { id, name, archived_at, identity: { short, db } }
const state = (db, accountId) => ({
  projects: db.prepare('SELECT id, schedmate_id, short_name, source_db, name, archived_at, read_only FROM projects WHERE account_id = ? ORDER BY id').all(accountId)
    .map(r => ({ id: Number(r.id), name: r.name, archived_at: r.archived_at, readOnly: !!r.read_only, schedmate_id: r.schedmate_id, identity: { short: r.short_name, db: r.source_db } })),
  archives: db.prepare("SELECT at, project_id FROM archive_events WHERE account_id = ? AND action = 'archive' ORDER BY id").all(accountId).map(r => ({ at: r.at, id: Number(r.project_id) })),
});
// Every decision row carries the plan it was made under (plan_tier) and, for a refusal, its code.
const audit = (db, accountId, user, action, subject, d, at, tier = planOf(db, accountId).tier) =>
  db.prepare('INSERT INTO plan_audit (account_id, user, action, subject, result, message, at, plan_tier, code) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(accountId, user, action, subject, d.allow ? 'allow' : 'refuse', d.message, at, tier, d.allow ? null : d.code || null);

// Returns { allow, message, projectId?, revisionOf? }. Refusals are audited and returned, not thrown.
export function importProject(db, { accountId, user, identity, name, now = Date.now() }) {
  return tx(db, () => {
    const at = new Date(now).toISOString();
    const { projects, archives } = state(db, accountId);
    // identity: the SchedMate project ID first, so a monthly short-name change stays one project (spec section 8)
    const bySid = identity.schedmateId && projects.find(p => p.schedmate_id === identity.schedmateId);
    const idn = bySid ? bySid.identity : { short: identity.short, db: identity.db || 'local' };
    let d = decide('import', { projects, archives, now, plan: planOf(db, accountId), identity: idn, tz: zoneOf(db, accountId) });
    const ro = d.revisionOf && projects.find(p => p.id === d.revisionOf && p.readOnly);
    if (ro) d = { allow: false, code: 'project_read_only', message: ro.name + ' is read-only: it is beyond the plan limit. Archive another project or upgrade to update it.' };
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
    const d = decide(action, { projects, archives, now, plan: planOf(db, accountId), projectId, tz: zoneOf(db, accountId) });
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
  const ro = new Set(status(projects, archives, now, planOf(db, accountId), zoneOf(db, accountId)).readOnlyIds);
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
  audit(db, accountId, user, 'plan', tier, { allow: true, message }, new Date(now).toISOString(), tier);
  return { tier, readOnlyIds, message };
}
export const isReadOnly = (db, projectId) => { const r = db.prepare('SELECT archived_at, read_only FROM projects WHERE id = ?').get(projectId); return !r || !!r.archived_at || !!r.read_only; };

// The plan row behind a library project (null when this account has none): what the records gate asks before it
// lets a project or version write through. { id, name, archived, readOnly }.
export function planRow(db, accountId, planId) {
  const id = Number(planId);
  if (!Number.isInteger(id)) return null;
  const r = db.prepare('SELECT id, name, archived_at, read_only FROM projects WHERE id = ? AND account_id = ?').get(id, accountId);
  return r ? { id: Number(r.id), name: r.name, archived: !!r.archived_at, readOnly: !!r.read_only } : null;
}
// An entitlement refusal written to the audit trail from outside a plan action (the records gate).
export function auditRefusal(db, accountId, user, action, subject, d, now = Date.now()) {
  audit(db, accountId, user, action, subject, { allow: false, code: d.code, message: d.message }, new Date(now).toISOString());
}

// Slot counter: "2 of 2 active", archives left this week and when they reset.
export function planStatus(db, accountId, now = Date.now()) {
  const { projects, archives } = state(db, accountId);
  const tz = zoneOf(db, accountId), s = status(projects, archives, now, planOf(db, accountId), tz);
  // pending: archived projects whose slot is held until the Monday 00:00 reset (archive beyond the weekly allowance)
  return { tier: s.plan.tier, used: s.used, limit: s.limit, free: s.free, archivesLeft: s.archivesLeft, archivesUsed: s.archivesUsed,
    archivesPerWeek: s.plan.archivesPerWeek, weekOf: s.weekOf, resetsAt: s.resetsAt, timeZone: tz,
    pending: s.pending, pendingIds: s.pendingIds, pendingUntil: s.pendingUntil, readOnlyIds: s.readOnlyIds };
}

export const auditLog = (db, accountId) => db.prepare('SELECT user, action, subject, result, message, at, plan_tier AS planTier, code FROM plan_audit WHERE account_id = ? ORDER BY id').all(accountId);

// A refusal answers HTTP 402 (Payment Required) with an entitlement code, so a client cannot read it as success.
// Not-found is 404 and an archive state that is already as asked is 409. The decision was audited before this throws.
const REFUSAL_STATUS = { not_found: 404, already_archived: 409, not_archived: 409 };
export function refusal(d) {
  const code = d.code || 'limit';
  return new HttpError(REFUSAL_STATUS[code] || 402, d.message, { allow: false, message: d.message, code: 'entitlement_' + code });
}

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
  const out = (d) => { if (!d.allow) throw refusal(d); return d; };
  return [
    ['GET', /^\/api\/orgs\/([\w-]+)\/plan$/, ({ user, m }) => { const a = member(user, m[1]); return { ...planStatus(db, a), audit: auditLog(db, a).slice(-50) }; }, true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/plan\/import$/, ({ user, m, body }) => out(importProject(db, { accountId: member(user, m[1], true), user: who(user), identity: body.identity || {}, name: body.name })), true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/plan\/(archive|unarchive)$/, ({ user, m, body }) =>
      out((m[2] === 'archive' ? archiveProject : unarchiveProject)(db, { accountId: member(user, m[1], true), user: who(user), projectId: Number(body.projectId) })), true],
  ];
}
