export const ROLES = ['owner', 'editor', 'approver', 'viewer']; // F205 People & Access: the pure parts of the window and the person chip (no React, no fetch), tested by scripts/test-people-access.mjs. The server (server/peopleAccess.mjs, engine-rs src/people.rs) decides; these only shape the view.
export const AI_ROLES = ['owner', 'editor'];

export const roleLabel = (r) => (ROLES.includes(r) ? r : 'viewer'); // a role the server sent, or 'viewer' (least power) for anything unknown

export function aiSummary(p) { // the AI column: 'off', 'all' (every provider the organisation allows) or the provider list
  const ai = (p && p.ai) || {};
  if (!AI_ROLES.includes(p && p.role) || !ai.chat) return 'off';
  return ai.providers && ai.providers.length ? ai.providers.join(', ') : 'all';
}

export function canManage(session, org) { // may this session open F205 for `org`: its owner, or a server admin (session.admin from /api/auth/gate)
  if (session && session.admin) return true;
  const o = ((session && session.orgs) || []).find(x => String(x.id) === String(org));
  return !!o && o.role === 'owner';
}

export function toggleProvider(list, id, allowed) { // tick or untick one provider; ids outside the organisation's allowed list drop out
  const cur = (list || []).filter(x => allowed.includes(x));
  return cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id].sort();
}

export const lastSeen = (iso) => (iso ? String(iso).slice(0, 16).replace('T', ' ') : ''); // '2026-01-02T03:04:05.000Z' -> '2026-01-02 03:04' (UTC); '' for never

export const logCsvName = (org) => '/api/admin/access-log/export?org=' + encodeURIComponent(org) + '&format=csv';

export function rowsForView(people, text) { // people matching the search text (e-mail or name, case ignored)
  const t = String(text || '').trim().toLowerCase();
  return t ? people.filter(p => String(p.email || '').toLowerCase().includes(t) || String(p.name || '').toLowerCase().includes(t)) : people;
}

export const chipLabel = (user) => (user ? (user.name || String(user.email || '').split('@')[0] || '?') : ''); // the chip label: name, else the part of the e-mail before @
