export type AccessRole = 'owner' | 'editor' | 'approver' | 'viewer';

export interface PersonAccessRow {
  email?: string;
  name?: string;
  role?: string;
  ai?: { chat?: boolean; providers?: string[] };
  [key: string]: unknown;
}

export interface AccessSessionLike {
  admin?: boolean;
  orgs?: Array<{ id: string | number; role?: string }>;
}

export const ROLES: readonly AccessRole[] = ['owner', 'editor', 'approver', 'viewer']; // F205 People & Access: the pure parts of the window and the person chip (no React, no fetch), tested by scripts/test-people-access.mjs. The server (server/peopleAccess.mjs, engine-rs src/people.rs) decides; these only shape the view.
export const AI_ROLES: readonly string[] = ['owner', 'editor'];

export const roleLabel = (r: unknown): AccessRole => (ROLES.includes(r as AccessRole) ? (r as AccessRole) : 'viewer'); // a role the server sent, or 'viewer' (least power) for anything unknown

export function aiSummary(p?: PersonAccessRow | null): string { // the AI column: 'off', 'all' (every provider the organisation allows) or the provider list
  const ai = (p && p.ai) || {};
  if (!p || !p.role || !AI_ROLES.includes(p.role) || !ai.chat) return 'off';
  return ai.providers && ai.providers.length ? ai.providers.join(', ') : 'all';
}

export function canManage(session: AccessSessionLike | null | undefined, org: string | number): boolean { // may this session open F205 for `org`: its owner, or a server admin (session.admin from /api/auth/gate)
  if (session && session.admin) return true;
  const o = ((session && session.orgs) || []).find(x => String(x.id) === String(org));
  return !!o && o.role === 'owner';
}

export function toggleProvider(list: string[] | null | undefined, id: string, allowed: string[]): string[] { // tick or untick one provider; ids outside the organisation's allowed list drop out
  const cur = (list || []).filter(x => allowed.includes(x));
  return cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id].sort();
}

export const lastSeen = (iso: unknown): string => (iso ? String(iso).slice(0, 16).replace('T', ' ') : ''); // '2026-01-02T03:04:05.000Z' -> '2026-01-02 03:04' (UTC); '' for never

export const logCsvName = (org: string): string => '/api/admin/access-log/export?org=' + encodeURIComponent(org) + '&format=csv';

export function rowsForView<T extends PersonAccessRow>(people: T[], text: unknown): T[] { // people matching the search text (e-mail or name, case ignored)
  const t = String(text || '').trim().toLowerCase();
  return t ? people.filter(p => String(p.email || '').toLowerCase().includes(t) || String(p.name || '').toLowerCase().includes(t)) : people;
}

export const chipLabel = (user?: { name?: string; email?: string } | null): string => (user ? (user.name || String(user.email || '').split('@')[0] || '?') : ''); // the chip label: name, else the part of the e-mail before @
