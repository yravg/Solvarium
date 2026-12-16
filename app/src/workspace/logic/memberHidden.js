// F205 member_hidden enforcement across shell tabs, ribbon groups, windows and Simple Mode.
import { useEffect, useState } from 'react';
import { pickOrg, savedOrg } from '../../projects/account.js';

export const PART_IDS = ['ai', 'export', 'reports', 'resources', 'risk'];

const TAB_PART = { agent: 'ai', models: 'ai', reports: 'reports', risk: 'risk', sim: 'risk', res: 'resources' };
const GROUP_PART = { assist: 'ai', report: 'reports' };
const WIN_PART = {
  F152: 'ai', F153: 'ai', F154: 'ai', F173: 'ai', F183: 'ai',
  F12: 'export', F65: 'export', F116: 'export', F159: 'export',
  F47: 'reports', F54: 'reports', F78: 'reports', F85: 'reports', F99: 'reports',
  F11: 'resources', F14: 'resources', F17: 'resources', F51: 'resources', F57: 'resources',
  F43: 'risk', F60: 'risk', F61: 'risk', F63: 'risk', F66: 'risk',
};

export function hiddenFromMe(me, orgId) {
  if (!me || me.admin) return [];
  const org = pickOrg(me, orgId);
  if (!org || org.role === 'owner' || org.role === 'editor' || org.role === 'approver') return [];
  return Array.isArray(org.hidden) ? org.hidden.filter(x => typeof x === 'string') : [];
}

let currentHidden = [];
const subs = new Set();
const notify = () => subs.forEach(fn => fn(currentHidden));

export const getMemberHidden = () => currentHidden;
export function setMemberHidden(list) {
  const next = Array.isArray(list) ? list.filter(x => typeof x === 'string') : [];
  if (next.join('\0') === currentHidden.join('\0')) return currentHidden;
  currentHidden = next;
  notify();
  return currentHidden;
}
export const setHiddenFromMe = (me, orgId = savedOrg(globalThis.localStorage)) => setMemberHidden(hiddenFromMe(me, orgId));

export function useMemberHidden() {
  const [hid, setHid] = useState(currentHidden);
  useEffect(() => { subs.add(setHid); setHid(currentHidden); return () => { subs.delete(setHid); }; }, []);
  return hid;
}

export function activeProjectId(app) {
  const p = app && app._custom && app._custom.proj;
  return p && p.id != null && app.state && app.state.datasetKey === 'custom' ? String(p.id) : null;
}

export function isPartHidden(part, projectId = null, hidden = currentHidden) {
  if (!part || !Array.isArray(hidden) || !hidden.length) return false;
  if (hidden.includes(part)) return true;
  return projectId != null && projectId !== '' && hidden.includes(part + '@' + String(projectId));
}

export const tabPart = (tabKey) => TAB_PART[tabKey] || null;
export const groupPart = (groupId) => GROUP_PART[groupId] || null;
export function featurePart(descOrId) {
  const id = typeof descOrId === 'string' ? descOrId : (descOrId && descOrId.id) || '';
  if (WIN_PART[id]) return WIN_PART[id];
  if (descOrId && typeof descOrId === 'object') {
    if (GROUP_PART[descOrId.group]) return GROUP_PART[descOrId.group];
    if (PART_IDS.includes(descOrId.group)) return descOrId.group;
  }
  return null;
}

export const isTabHidden = (tabKey, projectId = null, hidden = currentHidden) => isPartHidden(tabPart(tabKey), projectId, hidden);
export const isGroupHidden = (groupId, projectId = null, hidden = currentHidden) => isPartHidden(groupPart(groupId), projectId, hidden);
export const isFeatureHidden = (descOrId, projectId = null, hidden = currentHidden) => isPartHidden(featurePart(descOrId), projectId, hidden);
