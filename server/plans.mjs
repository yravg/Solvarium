// F46 on the server (T-14-07, T-14-09): the limit check at import and un-archive, archives per week,
// and downgrade. Each action is one write transaction that first takes the account's write lock (db.tx +
// t.lockAccount, see db/index.mjs: BEGIN IMMEDIATE on SQLite, SELECT ... FOR UPDATE on the accounts row on
// PostgreSQL), so two imports racing for one free slot create exactly one project. The rules are the app's own
// decide() (analysis/reports/plan.js), never a second copy. Every allow and refuse decision is written to
// plan_audit with the user and the time.
// The Monday 00:00 archive reset follows accounts.time_zone (Intl; UTC when it is unknown, the D8 fallback).
// A 3rd archive in a week is allowed but its slot stays held until that reset (planStatus.pending).
// A refusal answers HTTP 402 with an entitlement code (planRoutes); the decision is audited either way.
import { createHash } from 'node:crypto';
import { decide, planStatus as status } from '../app/src/analysis/reports/plan.js';
import { HttpError } from './auth.mjs';

const INF = (n) => (n == null ? Infinity : n);
const planOf = async (db, accountId) => {
  const r = await db.get('SELECT p.tier, p.active_limit, p.archives_per_week FROM accounts a JOIN plans p ON p.tier = a.plan_tier WHERE a.id = ?', accountId);
  if (!r) throw new Error('Account not found');
  return { tier: r.tier, activeLimit: INF(r.active_limit), archivesPerWeek: INF(r.archives_per_week) };
};
const zoneOf = async (db, accountId) => { const r = await db.get('SELECT time_zone FROM accounts WHERE id = ?', accountId); return (r && r.time_zone) || 'UTC'; };
// Rows in the shape decide() reads: { id, name, archived_at, identity: { short, db } }
const state = async (db, accountId) => ({
  projects: (await db.all('SELECT id, schedmate_id, short_name, source_db, name, archived_at, read_only FROM projects WHERE account_id = ? ORDER BY id', accountId))
    .map(r => ({ id: Number(r.id), name: r.name, archived_at: r.archived_at, readOnly: !!r.read_only, schedmate_id: r.schedmate_id, identity: { short: r.short_name, db: r.source_db } })),
  archives: (await db.all("SELECT at, project_id FROM archive_events WHERE account_id = ? AND action = 'archive' ORDER BY id", accountId)).map(r => ({ at: r.at, id: Number(r.project_id) })),
});
// Every decision row carries the plan it was made under (plan_tier) and, for a refusal, its code.
const audit = async (db, accountId, user, action, subject, d, at, tier) =>
  db.run('INSERT INTO plan_audit (account_id, "user", action, subject, result, message, at, plan_tier, code) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    accountId, user, action, subject, d.allow ? 'allow' : 'refuse', d.message, at, tier || (await planOf(db, accountId)).tier, d.allow ? null : d.code || null);

// Returns { allow, message, projectId?, revisionOf? }. Refusals are audited and returned, not thrown.
export function importProject(db, { accountId, user, identity, name, now = Date.now() }) {
  return db.tx(async (t) => {
    await t.lockAccount(accountId);
    const at = new Date(now).toISOString();
    const { projects, archives } = await state(t, accountId);
    // identity: the SchedMate project ID first, so a monthly short-name change stays one project (spec section 8)
    const bySid = identity.schedmateId && projects.find(p => p.schedmate_id === identity.schedmateId);
    const idn = bySid ? bySid.identity : { short: identity.short, db: identity.db || 'local' };
    let d = decide('import', { projects, archives, now, plan: await planOf(t, accountId), identity: idn, tz: await zoneOf(t, accountId) });
    const ro = d.revisionOf && projects.find(p => p.id === d.revisionOf && p.readOnly);
    if (ro) d = { allow: false, code: 'project_read_only', message: ro.name + ' is read-only: it is beyond the plan limit. Archive another project or upgrade to update it.' };
    await audit(t, accountId, user, 'import', name || identity.short, d, at);
    if (!d.allow) return d;
    if (d.revisionOf) {
      await t.run('UPDATE projects SET revisions = revisions + 1 WHERE id = ?', d.revisionOf);
      return { ...d, projectId: d.revisionOf };
    }
    const { id } = await t.get('INSERT INTO projects (account_id, schedmate_id, short_name, source_db, name, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id',
      accountId, identity.schedmateId || null, idn.short, idn.db, name || idn.short, at);
    return { ...d, projectId: Number(id) };
  });
}

function toggle(action, db, { accountId, user, projectId, now = Date.now() }) {
  return db.tx(async (t) => {
    await t.lockAccount(accountId);
    const at = new Date(now).toISOString();
    const { projects, archives } = await state(t, accountId);
    const d = decide(action, { projects, archives, now, plan: await planOf(t, accountId), projectId, tz: await zoneOf(t, accountId) });
    const p = projects.find(x => x.id === projectId);
    await audit(t, accountId, user, action, p ? p.name : String(projectId), d, at);
    if (!d.allow) return d;
    await t.run('UPDATE projects SET archived_at = ? WHERE id = ?', action === 'archive' ? at : null, projectId);
    await t.run('INSERT INTO archive_events (account_id, project_id, action, at) VALUES (?, ?, ?, ?)', accountId, projectId, action, at);
    await refreshReadOnly(t, accountId, now);
    return d;
  });
}
export const archiveProject = (db, args) => toggle('archive', db, args);
export const unarchiveProject = (db, args) => toggle('unarchive', db, args);

// Active projects beyond the plan limit are read-only (the newest ones; never deleted). Called after every
// plan change and archive, so freeing a slot makes a read-only project writable again.
async function refreshReadOnly(db, accountId, now) {
  const { projects, archives } = await state(db, accountId);
  const ro = new Set(status(projects, archives, now, await planOf(db, accountId), await zoneOf(db, accountId)).readOnlyIds);
  for (const p of projects) await db.run('UPDATE projects SET read_only = ? WHERE id = ?', ro.has(p.id) ? 1 : 0, p.id);
  return [...ro];
}

// Downgrade or upgrade (T-14-09): a downgrade marks the projects beyond the new limit read-only, never deletes.
export const setPlan = (db, args) => db.tx(async (t) => { await t.lockAccount(args.accountId); return applyPlan(t, args); });
// Same, inside a caller's transaction (billing webhooks).
export async function applyPlan(db, { accountId, user, tier, now = Date.now() }) {
  await db.run('UPDATE accounts SET plan_tier = ? WHERE id = ?', tier, accountId);
  const readOnlyIds = await refreshReadOnly(db, accountId, now);
  const message = 'plan ' + tier + (readOnlyIds.length ? ' · ' + readOnlyIds.length + ' project(s) read-only beyond the limit' : '');
  await audit(db, accountId, user, 'plan', tier, { allow: true, message }, new Date(now).toISOString(), tier);
  return { tier, readOnlyIds, message };
}
export const isReadOnly = async (db, projectId) => { const r = await db.get('SELECT archived_at, read_only FROM projects WHERE id = ?', projectId); return !r || !!r.archived_at || !!r.read_only; };

// The plan row behind a library project (null when this account has none): what the records gate asks before it
// lets a project or version write through. { id, name, archived, readOnly }.
export async function planRow(db, accountId, planId) {
  const id = Number(planId);
  if (!Number.isInteger(id)) return null;
  const r = await db.get('SELECT id, name, archived_at, read_only FROM projects WHERE id = ? AND account_id = ?', id, accountId);
  return r ? { id: Number(r.id), name: r.name, archived: !!r.archived_at, readOnly: !!r.read_only } : null;
}
// An entitlement refusal written to the audit trail from outside a plan action (the records gate).
export async function auditRefusal(db, accountId, user, action, subject, d, now = Date.now()) {
  await audit(db, accountId, user, action, subject, { allow: false, code: d.code, message: d.message }, new Date(now).toISOString());
}

// Slot counter: "2 of 2 active", archives left this week and when they reset.
export async function planStatus(db, accountId, now = Date.now()) {
  const { projects, archives } = await state(db, accountId);
  const tz = await zoneOf(db, accountId), s = status(projects, archives, now, await planOf(db, accountId), tz);
  // pending: archived projects whose slot is held until the Monday 00:00 reset (archive beyond the weekly allowance)
  return { tier: s.plan.tier, used: s.used, limit: s.limit, free: s.free, archivesLeft: s.archivesLeft, archivesUsed: s.archivesUsed,
    archivesPerWeek: s.plan.archivesPerWeek, weekOf: s.weekOf, resetsAt: s.resetsAt, timeZone: tz,
    pending: s.pending, pendingIds: s.pendingIds, pendingUntil: s.pendingUntil, readOnlyIds: s.readOnlyIds };
}

export const auditLog = (db, accountId) => db.all('SELECT "user", action, subject, result, message, at, plan_tier AS "planTier", code FROM plan_audit WHERE account_id = ? ORDER BY id', accountId);

// A refusal answers HTTP 402 (Payment Required) with an entitlement code, so a client cannot read it as success.
// Not-found is 404 and an archive state that is already as asked is 409. The decision was audited before this throws.
const REFUSAL_STATUS = { not_found: 404, already_archived: 409, not_archived: 409 };
export function refusal(d) {
  const code = d.code || 'limit';
  return new HttpError(REFUSAL_STATUS[code] || 402, d.message, { allow: false, message: d.message, code: 'entitlement_' + code });
}

const DAY_MS = 86400000;
export const PLAN_PREVIEW_MODES = ['trial', 'expired', 'free', 'plus', 'pro', 'team'];
export const OWNER_PLAN_PREVIEW_SHA256 = ['dece3199f80628365d452bc2a2dee6b55654620e61f3c9cc091577c8395fbc56'];
export function canPlanPreview(email, admins = (process.env.SCHEDMATE_ADMIN_EMAILS || '').split(','), extra = (process.env.SCHEDMATE_PLAN_PREVIEW_EMAILS || '').split(',')) {
  const e = String(email || '').trim().toLowerCase();
  if (!e) return false;
  if (OWNER_PLAN_PREVIEW_SHA256.includes(createHash('sha256').update(e).digest('hex'))) return true;
  const ok = new Set([...admins, ...extra].map(x => String(x).trim().toLowerCase()).filter(Boolean));
  return ok.has(e);
}
export async function applyPlanPreview(db, { accountId, user, mode, now = Date.now() }) {
  if (!PLAN_PREVIEW_MODES.includes(mode)) throw new HttpError(400, 'Unknown plan preview mode.');
  const ends = mode === 'trial' ? new Date(now + 14 * DAY_MS).toISOString()
    : mode === 'expired' ? new Date(now - DAY_MS).toISOString()
      : null;
  const tier = mode === 'trial' || mode === 'expired' || mode === 'free' ? 'free' : mode;
  return db.tx(async (t) => {
    await t.lockAccount(accountId);
    const out = await applyPlan(t, { accountId, user, tier, now });
    await t.run('UPDATE accounts SET trial_ends_at = ? WHERE id = ?', ends, accountId);
    await audit(t, accountId, user, 'plan_preview', mode, { allow: true, message: 'preview ' + mode + ' · plan ' + tier }, new Date(now).toISOString(), tier);
    return { ...out, mode, trialEndsAt: ends, plan: tier };
  });
}

export function planRoutes(db, auth, admins = (process.env.SCHEDMATE_ADMIN_EMAILS || '').split(',')) {
  const member = async (user, org, act) => {
    const role = await auth.roleIn(user.id, org);
    if (!role) throw new HttpError(404, 'Not found.');
    if (act && (role === 'viewer' || role === 'approver')) throw new HttpError(403, 'Viewers cannot change projects.');
    return Number(org);
  };
  const who = (user) => user.email || String(user.id);
  const out = (d) => { if (!d.allow) throw refusal(d); return d; };
  return [
    ['GET', /^\/api\/orgs\/([\w-]+)\/plan$/, async ({ user, m }) => { const a = await member(user, m[1]); return { ...await planStatus(db, a), audit: (await auditLog(db, a)).slice(-50) }; }, true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/plan\/import$/, async ({ user, m, body }) => out(await importProject(db, { accountId: await member(user, m[1], true), user: who(user), identity: body.identity || {}, name: body.name })), true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/plan\/(archive|unarchive)$/, async ({ user, m, body }) =>
      out(await (m[2] === 'archive' ? archiveProject : unarchiveProject)(db, { accountId: await member(user, m[1], true), user: who(user), projectId: Number(body.projectId) })), true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/plan\/preview$/, async ({ user, m, body }) => {
      if (!canPlanPreview(user && user.email, admins)) throw new HttpError(404, 'Not found.');
      const accountId = await member(user, m[1]);
      if ((await auth.roleIn(user.id, accountId)) !== 'owner') throw new HttpError(403, 'Only an owner can preview a plan on this organisation.');
      return applyPlanPreview(db, { accountId, user: who(user), mode: body && body.mode });
    }, true],
  ];
}

export function adminPlanRoutes(db, admins = (process.env.SCHEDMATE_ADMIN_EMAILS || '').split(',')) {
  const ok = new Set(admins.map(e => String(e).trim().toLowerCase()).filter(Boolean));
  const requireAdmin = (user) => { if (!user || !ok.has(String(user.email).toLowerCase())) throw new HttpError(404, 'Not found.'); };
  // '' or null -> unlimited (NULL, the existing convention); anything else must be a whole number >= 0.
  const int = (v) => { if (v === '' || v == null) return null; const n = Number(v); return Number.isInteger(n) && n >= 0 ? n : NaN; };
  return [
    ['GET', /^\/api\/admin\/plans$/, async ({ user }) => {
      requireAdmin(user);
      const rows = await db.all('SELECT tier, active_limit AS "activeLimit", archives_per_week AS "archivesPerWeek" FROM plans ORDER BY tier');
      return { plans: rows };
    }, true],
    ['PUT', /^\/api\/admin\/plans\/([\w-]+)$/, async ({ user, m, body }) => {
      requireAdmin(user);
      const tier = m[1];
      if (!await db.get('SELECT tier FROM plans WHERE tier = ?', tier)) throw new HttpError(404, 'Unknown plan tier.');
      const activeLimit = int(body.activeLimit), archivesPerWeek = int(body.archivesPerWeek);
      if (Number.isNaN(activeLimit) || Number.isNaN(archivesPerWeek)) throw new HttpError(400, 'Limits must be a whole number, or blank for unlimited.');
      await db.run('UPDATE plans SET active_limit = ?, archives_per_week = ? WHERE tier = ?', activeLimit, archivesPerWeek, tier);
      // Every account on this tier, everywhere: a console line is the audit trail for a first version (plan_audit
      // needs an account_id, and this change has none; worth a real row if admin controls grow beyond two numbers).
      console.log('[admin plan] ' + (user.email || user.id) + ' set ' + tier + ': active_limit=' + (activeLimit ?? 'unlimited') + ' archives_per_week=' + (archivesPerWeek ?? 'unlimited'));
      return { tier, activeLimit, archivesPerWeek };
    }, true],
  ];
}
