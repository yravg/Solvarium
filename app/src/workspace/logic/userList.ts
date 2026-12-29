// Users list (Spider help: User list, Group work). The list of the open project's organisation is the F74 Users tab (one list, shown in both places);
// the Global list is a second list kept in this browser. Table > Add users from Global list copies the picked ones into the organisation,
// Table > Add selected users to Global list does the opposite. Pure; load / save at the bottom use localStorage inside try / catch.
// ASSUMED (the help does not say): a user is the same user when the e-mail matches (else the name, case-insensitive), so adding twice changes nothing;
// users added from the global list get the viewer role until an admin changes it; only an admin changes the organisation's list; the global list holds name, e-mail and role.
export const KEY = 'airl.userlist.global.v1';
export const MAX = 500;

export interface GlobalUserEntry {
  name: string;
  email: string;
  role: string;
}

export interface OrgUserEntry {
  id: string;
  name: string;
  email?: string;
  role?: string;
}

export interface OrgAuditRow {
  at: string;
  user: string;
  action: string;
  target: string;
  detail: string;
}

export interface UserOrg {
  users: OrgUserEntry[];
  audit?: OrgAuditRow[];
  [key: string]: unknown;
}

export type FromGlobalResult<O extends UserOrg = UserOrg> =
  | { ok: true; org: O; added: number }
  | { ok: false; status: number; error: string };

const str = (v: unknown): string => String(v == null ? '' : v).trim();
const same = (a: { name: string; email: string }, b: { name: string; email: string }): boolean =>
  (a.email && b.email ? a.email.toLowerCase() === b.email.toLowerCase() : a.name.toLowerCase() === b.name.toLowerCase());

export function normalize(list: unknown): GlobalUserEntry[] {
  const out: GlobalUserEntry[] = [];
  for (const x of Array.isArray(list) ? list : []) {
    const rec = x as Record<string, unknown> | null | undefined;
    const u: GlobalUserEntry = { name: str(rec && rec.name), email: str(rec && rec.email), role: str(rec && rec.role) || 'viewer' };
    if (u.name && !out.some(o => same(o, u))) out.push(u);
    if (out.length >= MAX) break;
  }
  return out;
}

/** org users picked by id -> the global list with them added or updated; -> { list, added } */
export function toGlobal(list: unknown, users: Array<Partial<GlobalUserEntry>> | null | undefined): { list: GlobalUserEntry[]; added: number } {
  const out = normalize(list); let added = 0;
  for (const x of users || []) {
    const u: GlobalUserEntry = { name: str(x.name), email: str(x.email), role: str(x.role) || 'viewer' };
    if (!u.name) continue;
    const i = out.findIndex(o => same(o, u));
    if (i >= 0) out[i] = u; else if (out.length < MAX) { out.push(u); added++; }
  }
  return { list: out, added };
}

/** picks = global entries (name, email, role) -> { ok, org, added } | { ok: false, status, error } ; ids are u<n>, the next free ones */
export function fromGlobal<O extends UserOrg>(org: O, picks: unknown, by: string, roles: string[], now = Date.now()): FromGlobalResult<O> {
  const me = org.users.find(u => u.id === by || u.email === by);
  if (!me || me.role !== 'admin') return { ok: false, status: 403, error: 'only an admin changes the list' };
  const users = [...org.users]; let n = users.reduce((m, u) => Math.max(m, Number(String(u.id).slice(1)) || 0), 0), added = 0;
  for (const x of normalize(picks)) {
    if (users.some(u => same({ name: u.name, email: u.email || '' }, x))) continue;
    users.push({ id: 'u' + (++n), name: x.name, email: x.email, role: roles.includes(x.role) ? x.role : 'viewer' }); added++;
  }
  const row: OrgAuditRow = { at: new Date(now).toISOString(), user: me.id, action: 'users', target: '', detail: added + ' from the global list' };
  return { ok: true, org: added ? { ...org, users, audit: [...(org.audit || []), row] } : org, added };
}

export function load(): GlobalUserEntry[] { try { return normalize(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch { return []; } }
export function save(list: unknown): boolean { try { localStorage.setItem(KEY, JSON.stringify(normalize(list))); return true; } catch { return false; } }
