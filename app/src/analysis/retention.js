// Audit-trail retention (F46). The period is years from each entry's date, default 7, or forever, set for the
// workspace with an optional override per project. An entry past the period is flagged. Nothing here deletes,
// edits or hides an entry: an admin removes flagged rows by hand and that removal is itself logged.
// The period is informational: the audit log keeps every row whatever it says. A project override is keyed by
// the project code (the same value the audit rows carry), never the display name.
import { createAuditLog } from '../projects/auditLog.js';
import { canManage } from '../projects/role.js';

export const DEFAULT_YEARS = 7;
export const MAX_YEARS = 99;
export const RETENTION_KEY = 'schedmate.retention.v1';
const DEFAULT = Object.freeze({ years: DEFAULT_YEARS, forever: false });

const mem = () => (typeof localStorage !== 'undefined' ? localStorage : null);
const readAll = (st) => { try { const v = JSON.parse(st.getItem(RETENTION_KEY)); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
// The whole setting as stored ({ workspace, projects, updated }), and its replacement when the organisation copy is newer.
export const exportStore = (st = mem()) => (st ? readAll(st) : {});
export const importStore = (obj, st = mem()) => { if (st && obj && typeof obj === 'object') st.setItem(RETENTION_KEY, JSON.stringify(obj)); };
const clean = (p) => { const y = Math.round(+(p && p.years)); return { years: y >= 1 && y <= MAX_YEARS ? y : DEFAULT_YEARS, forever: !!(p && p.forever) }; };

// The policy that applies to `project` (name or code): its own override, else the workspace one, else 7 years.
export function policyOf(project = null, st = mem()) {
  const all = st ? readAll(st) : {};
  if (project != null && all.projects && all.projects[project]) return { ...clean(all.projects[project]), scope: 'project' };
  if (all.workspace) return { ...clean(all.workspace), scope: 'workspace' };
  return { ...DEFAULT, scope: 'default' };
}
export const policyText = (p) => (p.forever ? 'kept forever' : p.years + (p.years === 1 ? ' year' : ' years'));

// scope: null = workspace, else a project. Owner only; logs one audit row with the old and new period.
export function setPolicy(policy, { scope = null, role = 'owner', user = 'owner', st = mem(), log = createAuditLog({ storage: st }), now = Date.now() } = {}) {
  if (!canManage(role)) return { ok: false, code: 'role' };
  const y = Math.round(+policy.years);
  if (!policy.forever && !(y >= 1 && y <= MAX_YEARS)) return { ok: false, code: 'years' };
  const before = policyOf(scope, st), next = clean({ years: y >= 1 ? y : before.years, forever: policy.forever });
  const all = { ...readAll(st), updated: now };
  if (scope == null) all.workspace = next; else all.projects = { ...all.projects, [scope]: next };
  st.setItem(RETENTION_KEY, JSON.stringify(all));
  log.append({ user, project: scope || '', action: 'retention', text: 'retention set to ' + policyText(next), before: policyText(before), after: policyText(next), changes: [] });
  return { ok: true, policy: { ...next, scope: scope == null ? 'workspace' : 'project' } };
}

// End of the retention period of an entry made at `at` (ms); null when kept forever.
export function expiresAt(at, p) {
  if (p.forever) return null;
  const d = new Date(at); d.setFullYear(d.getFullYear() + p.years);
  return d.getTime();
}
export const isPast = (at, p, now = Date.now()) => { const e = expiresAt(at, p); return e != null && e <= now; };

// rows: [{ at (ms or ISO), project? }]; policyFor(row) picks the policy of the row's project.
export function retentionSummary(rows, policyFor, now = Date.now()) {
  const ts = rows.map(r => ({ at: typeof r.at === 'number' ? r.at : Date.parse(r.at), r })).filter(x => Number.isFinite(x.at));
  const flagged = ts.filter(x => isPast(x.at, policyFor(x.r), now));
  const firsts = ts.map(x => expiresAt(x.at, policyFor(x.r))).filter(e => e != null);
  return { entries: ts.length, oldest: ts.length ? Math.min(...ts.map(x => x.at)) : null, past: flagged.length, firstFlag: firsts.length ? Math.min(...firsts) : null };
}
