// F74 viewer mode, app-wide (SP-05-31, SP-16-01): the role store of the app (projects/role.ts) decides; a viewer sees a read-only banner and the header controls that
// change or publish the schedule are disabled with the reason as their title. "View as" lets an admin see the app as a named viewer without signing out.
import { getRole, setRole } from '../../projects/role.ts';

export interface ViewOnlyControl {
  key: string;
  label: string;
  reason: string;
}

export interface ViewerBannerState {
  role: string;
  who: string | null;
}

export const VIEW_ONLY_CONTROLS: ViewOnlyControl[] = [
  { key: 'level', label: 'Level', reason: 'Viewing only: levelling writes a new plan' },
  { key: 'optimize', label: 'Optimize', reason: 'Viewing only: the search writes a new plan' },
  { key: 'accept', label: 'Accept', reason: 'Viewing only: accepting a proposal edits the schedule' },
  { key: 'save-version', label: 'Save version', reason: 'Viewing only: a new version is a write' },
  { key: 'export', label: 'Export', reason: 'Viewing only: exports are released by an editor' },
];
export const isViewOnly = (role: string | null | undefined): boolean => role === 'viewer';
let as: string | null = null, before: string | null = null;
const subs = new Set<() => void>();
const ping = (): void => subs.forEach((f) => f());
export const subscribe = (f: () => void): (() => boolean) => { subs.add(f); return () => subs.delete(f); };
/** { role, who } while the app is read-only, null otherwise; who = the person being viewed as (null for a viewer signed in from the server) */
export const viewerBanner = (): ViewerBannerState | null => (isViewOnly(getRole()) ? { role: getRole(), who: as } : null);
export function viewAs(name?: string | null): void { if (before == null) before = getRole(); as = name || null; setRole('viewer'); ping(); }
export function leaveViewer(): void { if (before != null) { setRole(before); before = null; } as = null; ping(); }
