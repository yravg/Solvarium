// UI-004 / WS-002 / WS-001: what a tenant (an organisation, or this browser when there is none) sees. The tab set (screens hidden, DCMA or Health
// name for the checks screen, Optimize on or off), the sections of the workspace home (PRD 5.1) and the workspace address rules. Pure, no React.
// Stored per tenant in localStorage (`airl.ws.tenant.<org>`); an organisation owner sets it in the Workspace home window (F89).
import { HOME, MAIN_TABS, LAB_TABS } from './headerNav.js';

export interface TenantSection {
  id: string;
  open: { tab?: string; feature?: string; props?: Record<string, string> };
}

export interface TenantConfig {
  hidden: string[];
  checks: string;
  optimize: boolean;
  alerts: boolean;
  sections: string[];
}

export interface TenantSectionView extends TenantSection {
  hidden: boolean;
}

export const KEY = 'airl.ws.tenant.';
export const LOCKED: string[] = [HOME, 'gantt']; // the home and the schedule screen are never hidden
export const HIDEABLE: string[] = [...MAIN_TABS, ...LAB_TABS].filter((t: string) => !LOCKED.includes(t));
export const ALERTS_FEATURE = 'F76';

// PRD 5.1: Projects, Bookmarks, Time-Location Charts, Fragnets, Templates, Access Requests, Workflows, Saved Tags, Agent Skills, Wiki, Tasks.
// open: the screen or window that already holds the content (reuse, not rebuilt); Projects can never be hidden.
export const SECTIONS: TenantSection[] = [
  { id: 'projects', open: { tab: 'projects' } },
  { id: 'bookmarks', open: { feature: 'F80', props: { tab: 'bm' } } },
  { id: 'tlcharts', open: { feature: 'F72', props: { tab: 'library' } } },
  { id: 'fragnets', open: { feature: 'F48' } },
  { id: 'templates', open: { feature: 'F47' } },
  { id: 'access', open: { feature: 'F74' } },
  { id: 'workflows', open: { feature: 'F86', props: { tab: 'routines' } } },
  { id: 'tags', open: { feature: 'F05' } },
  { id: 'skills', open: { feature: 'F86' } },
  { id: 'wiki', open: { feature: 'F87' } },
  { id: 'tasks', open: { feature: 'F34' } },
];
const SECTION_IDS = SECTIONS.map(s => s.id), HIDEABLE_SECTIONS = SECTION_IDS.filter(s => s !== 'projects');

const DEFAULT: TenantConfig = { hidden: [], checks: 'default', optimize: true, alerts: true, sections: [] };
export function normTenant(r: any): TenantConfig {
  const o = r && typeof r === 'object' ? r : {};
  const pick = (a: any, ok: string[]): string[] => (Array.isArray(a) ? [...new Set<string>(a.filter((x: any) => ok.includes(x)))] : []);
  return { hidden: pick(o.hidden, HIDEABLE), checks: o.checks === 'dcma' || o.checks === 'health' ? o.checks : 'default', optimize: o.optimize !== false, alerts: o.alerts !== false, sections: pick(o.sections, HIDEABLE_SECTIONS) };
}
export function readTenant(st: Pick<Storage, 'getItem'> | null | undefined, org?: string | null): TenantConfig {
  try { const r = st && st.getItem(KEY + (org || 'local')); return r ? normTenant(JSON.parse(r)) : { ...DEFAULT }; } catch { return { ...DEFAULT }; }
}
export function saveTenant(st: Pick<Storage, 'setItem'> | null | undefined, org: string | null | undefined, cfg: any): TenantConfig {
  const c = normTenant(cfg);
  try { if (st) st.setItem(KEY + (org || 'local'), JSON.stringify(c)); } catch { /* storage blocked: kept for this session by the caller */ }
  return c;
}
export const visibleTab = (cfg: Partial<TenantConfig> | null | undefined, tab: string): boolean => !(cfg && cfg.hidden && cfg.hidden.includes(tab));
/** the label of the checks screen (tab `assurance`): the app's own name unless the tenant picked DCMA or Health */
export const checksName = (cfg: Partial<TenantConfig> | null | undefined, own = 'Assurance'): string => (cfg && cfg.checks === 'dcma' ? 'DCMA Checks' : cfg && cfg.checks === 'health' ? 'Health Checks' : own);
export const homeSections = (cfg: Partial<TenantConfig> | null | undefined): TenantSectionView[] => SECTIONS.map(s => ({ ...s, hidden: s.id !== 'projects' && !!(cfg && cfg.sections && cfg.sections.includes(s.id)) }));

// ---- WS-001 workspace address: the same rule as server/tenantHost.mjs (one DNS label, 3 to 32 characters, not an operator name)
const LABEL = /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/;
const RESERVED = new Set(['www', 'api', 'app', 'admin', 'mail', 'alert', 'main', 'preview', 'static', 'status']);
export const subdomainProblem = (v: unknown): 'invalid' | null => { const s = String(v == null ? '' : v).trim(); return !s ? null : s !== s.toLowerCase() || !LABEL.test(s) || RESERVED.has(s) ? 'invalid' : null; };
export const workspaceHost = (sub: string | null | undefined, base: string | null | undefined): string | null => (sub && base ? sub + '.' + base : null);
