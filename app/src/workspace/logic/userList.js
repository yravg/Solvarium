// Users list (Spider help: User list, Group work). The list of the open project's organisation is the F74 Users tab (one list, shown in both places);
// the Global list is a second list kept in this browser. Table > Add users from Global list copies the picked ones into the organisation,
// Table > Add selected users to Global list does the opposite. Pure; load / save at the bottom use localStorage inside try / catch.
// ASSUMED (the help does not say): a user is the same user when the e-mail matches (else the name, case-insensitive), so adding twice changes nothing;
// users added from the global list get the viewer role until an admin changes it; only an admin changes the organisation's list; the global list holds name, e-mail and role.
export const KEY = 'airl.userlist.global.v1';
export const MAX = 500;
const str = (v) => String(v == null ? '' : v).trim();
const same = (a, b) => (a.email && b.email ? a.email.toLowerCase() === b.email.toLowerCase() : a.name.toLowerCase() === b.name.toLowerCase());

export function normalize(list) {
  const out = [];
  for (const x of Array.isArray(list) ? list : []) {
    const u = { name: str(x && x.name), email: str(x && x.email), role: str(x && x.role) || 'viewer' };
    if (u.name && !out.some(o => same(o, u))) out.push(u);
    if (out.length >= MAX) break;
  }
  return out;
}

/** org users picked by id -> the global list with them added or updated; -> { list, added } */
export function toGlobal(list, users) {
  const out = normalize(list); let added = 0;
  for (const x of users || []) {
    const u = { name: str(x.name), email: str(x.email), role: str(x.role) || 'viewer' };
    if (!u.name) continue;
    const i = out.findIndex(o => same(o, u));
    if (i >= 0) out[i] = u; else if (out.length < MAX) { out.push(u); added++; }
  }
  return { list: out, added };
}

/** picks = global entries (name, email, role) -> { ok, org, added } | { ok: false, status, error } ; ids are u<n>, the next free ones */
export function fromGlobal(org, picks, by, roles, now = Date.now()) {
  const me = org.users.find(u => u.id === by || u.email === by);
  if (!me || me.role !== 'admin') return { ok: false, status: 403, error: 'only an admin changes the list' };
  const users = [...org.users]; let n = users.reduce((m, u) => Math.max(m, Number(String(u.id).slice(1)) || 0), 0), added = 0;
  for (const x of normalize(picks)) {
    if (users.some(u => same({ name: u.name, email: u.email || '' }, x))) continue;
    users.push({ id: 'u' + (++n), name: x.name, email: x.email, role: roles.includes(x.role) ? x.role : 'viewer' }); added++;
  }
  const row = { at: new Date(now).toISOString(), user: me.id, action: 'users', target: '', detail: added + ' from the global list' };
  return { ok: true, org: added ? { ...org, users, audit: [...org.audit, row] } : org, added };
}

export function load() { try { return normalize(JSON.parse(localStorage.getItem(KEY))); } catch { return []; } }
export function save(list) { try { localStorage.setItem(KEY, JSON.stringify(normalize(list))); return true; } catch { return false; } }
