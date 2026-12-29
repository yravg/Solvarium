// Team settings (Hub T-13-04): seat maths, who may invite or remove, and the shared knowledge list of an organisation. Pure, node-tested
// (scripts/test-team.mjs). Roles are the organisation roles the API enforces (projects/role.js: owner, editor, viewer).
//
//   seatLimit(plan)                               seats of the plan: plan.seats when bought, else the tier's table (Free / Pro 1, Team 5)
//   seatStatus(members, invites, plan)            { used, limit, free, full }; a pending invite holds a seat until it is accepted
//   canInvite({ role, email, members, invites, plan })   { ok } or { ok: false, reason: 'role' | 'email' | 'duplicate' | 'seats', used, limit }
//   canRemove({ role, me, target, members })      { ok } or { ok: false, reason: 'role' | 'self' | 'last_owner' }
//   addShared / removeShared / loadShared / saveShared   the shared knowledge list, kept per organisation (localStorage key sharedKey(orgId))
import { PLANS } from '../../billing/plans.js';

export type SharedItemKind = 'lesson' | 'page' | 'skill' | 'note';

export interface TeamPlanLike {
  tier?: string;
  seats?: number;
}

export interface TeamMemberLike {
  id?: string | number;
  email?: string;
  role?: string;
}

export interface TeamInviteLike {
  email?: string;
  status?: string | null;
  acceptedAt?: unknown;
}

export interface SeatStatus {
  used: number;
  limit: number;
  free: number;
  full: boolean;
}

export type CanInviteResult =
  | { ok: true; used: number; limit: number }
  | { ok: false; reason: 'role' | 'email' | 'duplicate' | 'seats'; used?: number; limit?: number };

export type CanRemoveResult =
  | { ok: true }
  | { ok: false; reason: 'role' | 'self' | 'last_owner' };

export interface SharedKnowledgeItem {
  id: string;
  title: string;
  kind: SharedItemKind;
  ref: string | null;
  by: string | null;
  at: string;
}

export const SEATS_BY_TIER: Record<string, number> = { free: 1, pro: 1, team: 5 };
export const SHARED_KINDS: readonly SharedItemKind[] = ['lesson', 'page', 'skill', 'note'];
const SHARED_KEY = 'airl.team.shared.v1';

const norm = (e: unknown): string => String(e || '').trim().toLowerCase();
const isEmail = (e: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const pending = (invites?: TeamInviteLike[] | null): TeamInviteLike[] => (invites || []).filter(i => i && (i.status == null || i.status === 'pending') && !i.acceptedAt);

export function seatLimit(plan?: TeamPlanLike | null): number {
  if (!plan) return 1;
  if (Number.isFinite(plan.seats) && (plan.seats as number) > 0) return plan.seats as number;
  if (plan.seats === Infinity) return Infinity;
  const tier = (plan.tier && (PLANS as Record<string, any>)[plan.tier]) || null;
  return (tier && Number.isFinite(tier.seats) && tier.seats) || (plan.tier && SEATS_BY_TIER[plan.tier]) || 1;
}

export function seatStatus(members?: TeamMemberLike[] | null, invites?: TeamInviteLike[] | null, plan?: TeamPlanLike | null): SeatStatus {
  const used = (members || []).length + pending(invites).length, limit = seatLimit(plan);
  return { used, limit, free: Math.max(0, limit - used), full: used >= limit };
}

export function canInvite({ role, email, members = [], invites = [], plan }: { role?: string; email?: string; members?: TeamMemberLike[]; invites?: TeamInviteLike[]; plan?: TeamPlanLike | null }): CanInviteResult {
  if (role !== 'owner') return { ok: false, reason: 'role' };
  const e = norm(email);
  if (!isEmail(e)) return { ok: false, reason: 'email' };
  if (members.some(m => norm(m.email) === e) || pending(invites).some(i => norm(i.email) === e)) return { ok: false, reason: 'duplicate' };
  const s = seatStatus(members, invites, plan);
  if (s.full) return { ok: false, reason: 'seats', used: s.used, limit: s.limit };
  return { ok: true, used: s.used, limit: s.limit };
}

export function canRemove({ role, me, target, members = [] }: { role?: string; me?: TeamMemberLike | null; target?: TeamMemberLike | null; members?: TeamMemberLike[] }): CanRemoveResult {
  if (role !== 'owner') return { ok: false, reason: 'role' };
  if (!target || (me && String(me.id) === String(target.id))) return { ok: false, reason: 'self' };
  if (target.role === 'owner' && members.filter(m => m.role === 'owner').length < 2) return { ok: false, reason: 'last_owner' };
  return { ok: true };
}

// ---------------------------------------------------------------- shared knowledge
export const sharedKey = (orgId: string | number | null | undefined): string => SHARED_KEY + ':' + (orgId == null || orgId === '' ? 'local' : String(orgId));
const sid = (now: string): string => 's' + now.replace(/\D/g, '').slice(0, 14) + Math.random().toString(36).slice(2, 6);

export function addShared(list: any[], item: { title?: unknown; kind?: unknown; ref?: unknown; by?: unknown } | null | undefined, now: string = new Date().toISOString()): SharedKnowledgeItem[] {
  const title = String((item && item.title) || '').trim();
  if (!title) return list;
  const ref = item && item.ref ? String(item.ref) : null;
  if (ref && list.some(x => x.ref === ref)) return list;
  const kind: SharedItemKind = item && SHARED_KINDS.includes(item.kind as SharedItemKind) ? (item.kind as SharedItemKind) : 'note';
  return [{ id: sid(now), title, kind, ref, by: item && item.by ? String(item.by) : null, at: now }, ...list];
}
export function removeShared(list: any[], id: string): SharedKnowledgeItem[] {
  const next = list.filter(x => x.id !== id);
  return next.length === list.length ? list : next;
}
export function loadShared(storage: Pick<Storage, 'getItem'>, orgId?: string | number | null): SharedKnowledgeItem[] {
  try { const v = JSON.parse(storage.getItem(sharedKey(orgId)) || 'null'); return Array.isArray(v) ? v : []; } catch { return []; }
}
export function saveShared(storage: Pick<Storage, 'setItem'>, orgId: string | number | null | undefined, list: any[]): void {
  try { storage.setItem(sharedKey(orgId), JSON.stringify(list)); } catch { /* private mode */ }
}
