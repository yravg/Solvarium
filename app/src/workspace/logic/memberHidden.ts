// F205 member_hidden enforcement across shell tabs, ribbon groups, windows and Simple Mode.
import { useEffect, useState } from 'react';
import { pickOrg, savedOrg } from '../../projects/account.ts';

export const PART_IDS = ['ai', 'export', 'reports', 'resources', 'risk'] as const;
export type MemberPartId = (typeof PART_IDS)[number];

export interface MemberMeLike {
  admin?: boolean;
  orgs?: Array<{ id?: string | number; role?: string; hidden?: unknown[] }>;
  [key: string]: unknown;
}

export interface FeatureDescLike {
  id?: string;
  group?: string;
}

const TAB_PART: Record<string, MemberPartId> = { agent: 'ai', models: 'ai', reports: 'reports', risk: 'risk', sim: 'risk', res: 'resources' };
const GROUP_PART: Record<string, MemberPartId> = { assist: 'ai', report: 'reports' };
const WIN_PART: Record<string, MemberPartId> = {
  F152: 'ai', F153: 'ai', F154: 'ai', F173: 'ai', F183: 'ai',
  F12: 'export', F65: 'export', F116: 'export', F159: 'export',
  F47: 'reports', F54: 'reports', F78: 'reports', F85: 'reports', F99: 'reports',
  F11: 'resources', F14: 'resources', F17: 'resources', F51: 'resources', F57: 'resources',
  F43: 'risk', F60: 'risk', F61: 'risk', F63: 'risk', F66: 'risk',
};

export function hiddenFromMe(me: MemberMeLike | null | undefined, orgId?: string | number | null): string[] {
  if (!me || me.admin) return [];
  const org = pickOrg(me as never, orgId as never) as { role?: string; hidden?: unknown[] } | null;
  if (!org || org.role === 'owner' || org.role === 'editor' || org.role === 'approver') return [];
  return Array.isArray(org.hidden) ? org.hidden.filter((x): x is string => typeof x === 'string') : [];
}

let currentHidden: string[] = [];
const subs = new Set<(list: string[]) => void>();
const notify = (): void => { subs.forEach(fn => fn(currentHidden)); };

export const getMemberHidden = (): string[] => currentHidden;
export function setMemberHidden(list: unknown): string[] {
  const next = Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  if (next.join('\0') === currentHidden.join('\0')) return currentHidden;
  currentHidden = next;
  notify();
  return currentHidden;
}
export const setHiddenFromMe = (me: MemberMeLike | null | undefined, orgId: string | number | null = savedOrg(globalThis.localStorage)): string[] =>
  setMemberHidden(hiddenFromMe(me, orgId));

export function useMemberHidden(): string[] {
  const [hid, setHid] = useState<string[]>(currentHidden);
  useEffect(() => { subs.add(setHid); setHid(currentHidden); return () => { subs.delete(setHid); }; }, []);
  return hid;
}

export function activeProjectId(app: { _custom?: { proj?: { id?: string | number | null } }; state?: { datasetKey?: string } } | null | undefined): string | null {
  const p = app && app._custom && app._custom.proj;
  return p && p.id != null && app.state && app.state.datasetKey === 'custom' ? String(p.id) : null;
}

export function isPartHidden(part: string | null | undefined, projectId: string | number | null = null, hidden: string[] = currentHidden): boolean {
  if (!part || !Array.isArray(hidden) || !hidden.length) return false;
  if (hidden.includes(part)) return true;
  return projectId != null && projectId !== '' && hidden.includes(part + '@' + String(projectId));
}

export const tabPart = (tabKey: string): MemberPartId | null => TAB_PART[tabKey] || null;
export const groupPart = (groupId: string): MemberPartId | null => GROUP_PART[groupId] || null;
export function featurePart(descOrId: string | FeatureDescLike | null | undefined): MemberPartId | null {
  const id = typeof descOrId === 'string' ? descOrId : (descOrId && descOrId.id) || '';
  if (WIN_PART[id]) return WIN_PART[id];
  if (descOrId && typeof descOrId === 'object' && descOrId.group) {
    if (GROUP_PART[descOrId.group]) return GROUP_PART[descOrId.group];
    if ((PART_IDS as readonly string[]).includes(descOrId.group)) return descOrId.group as MemberPartId;
  }
  return null;
}

export const isTabHidden = (tabKey: string, projectId: string | number | null = null, hidden: string[] = currentHidden): boolean => isPartHidden(tabPart(tabKey), projectId, hidden);
export const isGroupHidden = (groupId: string, projectId: string | number | null = null, hidden: string[] = currentHidden): boolean => isPartHidden(groupPart(groupId), projectId, hidden);
export const isFeatureHidden = (descOrId: string | FeatureDescLike | null | undefined, projectId: string | number | null = null, hidden: string[] = currentHidden): boolean => isPartHidden(featurePart(descOrId), projectId, hidden);
