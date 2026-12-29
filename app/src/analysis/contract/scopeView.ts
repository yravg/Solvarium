// Contract tab (CT-07) · Exhibit A scope view: seed, link coverage against the schedule, validation, filter, CSV. Pure, no I/O.
// item   : { id, name, deliverables, interfaces, exclusions, responsibility:'contractor'|'employer'|'shared', wbs (schedule activity id | '') }
// record : ct01.exhibitA = { items:[item], general:{ deliverables, interfaces, exclusions } } (newline separated text)
// packForForm(formId) -> pack id whose contract list holds the form | null ; seedScope(packId) -> record | null ; scopeCoverage(items, activityIds) -> { total, linked, unlinked:[id], broken:[id] }
// validateScope(items) -> [{ path, code }] ; filterScope(items, responsibility|'') -> items ; scopeCsv(items) -> string
import { exhibitAFor } from './exhibitA.ts';
import { INDUSTRY_PACKS } from '../../agent/industry/index.ts';

export type ScopeResponsibility = 'contractor' | 'employer' | 'shared';

export interface ScopeItem {
  id: string;
  name: string;
  deliverables: string;
  interfaces: string;
  exclusions: string;
  responsibility: ScopeResponsibility | string;
  wbs: string;
}

export interface ScopeGeneral {
  deliverables: string;
  interfaces: string;
  exclusions: string;
}

export interface ScopeRecord {
  items: ScopeItem[];
  general: ScopeGeneral;
}

export interface ScopeCoverage {
  total: number;
  linked: number;
  unlinked: string[];
  broken: string[];
}

export interface ScopeValidationIssue {
  path: string;
  code: 'required' | 'duplicate' | 'enum';
}

export const RESPONSIBILITY: readonly ScopeResponsibility[] = ['contractor', 'employer', 'shared'];
const COLS: readonly (keyof ScopeItem)[] = ['id', 'name', 'deliverables', 'interfaces', 'exclusions', 'responsibility', 'wbs'];

export const packForForm = (form: string | null | undefined): string | null => {
  if (!form) return null;
  const p = (INDUSTRY_PACKS as Array<{ id: string; contracts: string[] }>).find((x) => x.contracts.includes(form));
  return p ? p.id : null;
};

export function seedScope(packId: string | null | undefined): ScopeRecord | null {
  if (!packId) return null;
  const a = exhibitAFor(packId);
  if (!a) return null;
  return {
    items: a.items.map((i) => ({ id: i.id, name: i.name, deliverables: '', interfaces: '', exclusions: '', responsibility: i.responsibility, wbs: '' })),
    general: { deliverables: a.deliverables.join('\n'), interfaces: a.interfaces.join('\n'), exclusions: a.exclusions.join('\n') },
  };
}

export function scopeCoverage(items: ScopeItem[], activityIds: Iterable<string>): ScopeCoverage {
  const ids = new Set(activityIds), out: ScopeCoverage = { total: items.length, linked: 0, unlinked: [], broken: [] };
  for (const i of items) {
    if (!i.wbs) out.unlinked.push(i.id);
    else if (!ids.has(i.wbs)) out.broken.push(i.id); // linked to an activity the schedule no longer has
    else out.linked++;
  }
  return out;
}

export function validateScope(items: ScopeItem[]): ScopeValidationIssue[] {
  const out: ScopeValidationIssue[] = [], seen = new Set<string>();
  items.forEach((i, n) => {
    if (!String(i.id || '').trim()) out.push({ path: `items[${n}].id`, code: 'required' });
    else if (seen.has(i.id)) out.push({ path: `items[${n}].id`, code: 'duplicate' });
    else seen.add(i.id);
    if (!String(i.name || '').trim()) out.push({ path: `items[${n}].name`, code: 'required' });
    if (!(RESPONSIBILITY as readonly string[]).includes(i.responsibility)) out.push({ path: `items[${n}].responsibility`, code: 'enum' });
  });
  return out;
}

export const filterScope = (items: ScopeItem[], responsibility: string): ScopeItem[] => (responsibility ? items.filter((i) => i.responsibility === responsibility) : items);

const q = (v: unknown): string => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export const scopeCsv = (items: ScopeItem[]): string => [COLS.join(','), ...items.map((i) => COLS.map((c) => q(i[c])).join(','))].join('\n');
