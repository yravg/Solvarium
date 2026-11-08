// Contract tab (CT-07) · Exhibit A scope view: seed, link coverage against the schedule, validation, filter, CSV. Pure, no I/O.
// item   : { id, name, deliverables, interfaces, exclusions, responsibility:'contractor'|'employer'|'shared', wbs (schedule activity id | '') }
// record : ct01.exhibitA = { items:[item], general:{ deliverables, interfaces, exclusions } } (newline separated text)
// packForForm(formId) -> pack id whose contract list holds the form | null ; seedScope(packId) -> record | null ; scopeCoverage(items, activityIds) -> { total, linked, unlinked:[id], broken:[id] }
// validateScope(items) -> [{ path, code }] ; filterScope(items, responsibility|'') -> items ; scopeCsv(items) -> string
import { exhibitAFor } from './exhibitA.js';
import { INDUSTRY_PACKS } from '../../agent/industry/index.js';

export const RESPONSIBILITY = ['contractor', 'employer', 'shared'];
const COLS = ['id', 'name', 'deliverables', 'interfaces', 'exclusions', 'responsibility', 'wbs'];

export const packForForm = (form) => { const p = INDUSTRY_PACKS.find((x) => x.contracts.includes(form)); return p ? p.id : null; };

export function seedScope(packId) {
  const a = exhibitAFor(packId);
  if (!a) return null;
  return {
    items: a.items.map((i) => ({ id: i.id, name: i.name, deliverables: '', interfaces: '', exclusions: '', responsibility: i.responsibility, wbs: '' })),
    general: { deliverables: a.deliverables.join('\n'), interfaces: a.interfaces.join('\n'), exclusions: a.exclusions.join('\n') },
  };
}

export function scopeCoverage(items, activityIds) {
  const ids = new Set(activityIds), out = { total: items.length, linked: 0, unlinked: [], broken: [] };
  for (const i of items) {
    if (!i.wbs) out.unlinked.push(i.id);
    else if (!ids.has(i.wbs)) out.broken.push(i.id); // linked to an activity the schedule no longer has
    else out.linked++;
  }
  return out;
}

export function validateScope(items) {
  const out = [], seen = new Set();
  items.forEach((i, n) => {
    if (!String(i.id || '').trim()) out.push({ path: `items[${n}].id`, code: 'required' });
    else if (seen.has(i.id)) out.push({ path: `items[${n}].id`, code: 'duplicate' });
    else seen.add(i.id);
    if (!String(i.name || '').trim()) out.push({ path: `items[${n}].name`, code: 'required' });
    if (!RESPONSIBILITY.includes(i.responsibility)) out.push({ path: `items[${n}].responsibility`, code: 'enum' });
  });
  return out;
}

export const filterScope = (items, responsibility) => (responsibility ? items.filter((i) => i.responsibility === responsibility) : items);

const q = (v) => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export const scopeCsv = (items) => [COLS.join(','), ...items.map((i) => COLS.map((c) => q(i[c])).join(','))].join('\n');
