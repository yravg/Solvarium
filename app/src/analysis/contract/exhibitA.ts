// Contract tab (CT-04): Exhibit A (scope of work) template per industry pack. Pure data, synthetic generic wording.
// WBS level-2 items come from the pack's own reference spec (read, never edited), plus two common items, so a pack that
// changes its WBS keeps its Exhibit A in step. Deliverables / interfaces / exclusions are generic per pack.
// exhibitAFor(packId) -> { packId, items: [{ id, name, responsibility }], deliverables, interfaces, exclusions } | null
// defaultFormFor(packId) -> first contract library id of the pack | null

import { packById } from '../../agent/industry/index.js';

export type ExhibitAResponsibility = 'contractor' | 'employer' | 'shared';

export interface ExhibitAItem {
  id: string;
  name: string;
  responsibility: ExhibitAResponsibility;
}

export interface ExhibitATemplate {
  packId: string;
  items: ExhibitAItem[];
  deliverables: string[];
  interfaces: string[];
  exclusions: string[];
}

const EXTRA = ['Project management and controls', 'Handover documentation'];
// per pack: [deliverables, interfaces, exclusions]
const TEXT: Record<string, [string[], string[], string[]]> = {
  'offshore-oil-gas': [['Fabricated and installed platform or modules', 'Hook-up and commissioning dossier'], ['Vessel and marine spread availability', 'Owner tie-in points on existing facilities'], ['Reservoir and well work', 'Weather downtime beyond the stated allowance']],
  building: [['Completed building to practical completion', 'As-built drawings and O&M manuals'], ['Utility connections at the boundary', 'Employer fit-out contractors'], ['Furniture and equipment supplied by the Employer', 'Off-site infrastructure']],
  road: [['Completed carriageway and drainage', 'Pavement test records'], ['Utility owners along the alignment', 'Traffic management with the road authority'], ['Land acquisition', 'Utility diversions by the owners themselves']],
  bridge: [['Completed bridge structure and approaches', 'Inspection and load-test records'], ['Approach roads', 'Utilities carried on the structure'], ['Land and permit approvals held by the Employer', 'Ground conditions beyond the stated baseline']],
  rail: [['Track, overhead line and signalling ready for service', 'Safety case evidence'], ['Existing operations and possessions', 'Power supply authority'], ['Rolling stock', 'Operator training']],
  'power-plant': [['Plant mechanically complete and commissioned', 'Performance test report'], ['Grid connection point', 'Fuel and water supply'], ['Grid reinforcement works', 'Operations staff recruitment']],
  renewables: [['Foundations, turbines or arrays installed and energised', 'Commissioning and acceptance records'], ['Grid operator connection', 'Marine or site access windows'], ['Land and seabed rights', 'Grid reinforcement']],
  'process-plant': [['Process units mechanically complete and commissioned', 'Handover dossier by system'], ['Existing plant tie-ins', 'Licensor and utility interfaces'], ['Feedstock supply', 'Operations staffing']],
  turnaround: [['Planned shutdown scope executed and reinstated', 'Inspection and repair records'], ['Operations isolation and hand-back', 'Contractor access and permit-to-work'], ['Scope added after the freeze date', 'Plant start-up by operations']],
  mining: [['Pre-production works and processing plant ready for ramp-up', 'Commissioning records'], ['Mine operator and haulage', 'Power and water supply'], ['Mining of ore', 'Environmental approvals held by the Employer']],
  pipeline: [['Pipeline laid, tested and tied in', 'Pressure test and weld records'], ['Landowners along the right-of-way', 'Station and terminal owners'], ['Right-of-way acquisition', 'Operating the line']],
  'data-centre': [['Shell, core and fit-out ready for tenant load', 'Integrated systems test results'], ['Utility power and fibre connections', 'Tenant equipment installers'], ['Tenant IT equipment', 'Off-site network']],
};
const responsibility = (name: string): ExhibitAResponsibility => (/right-of-way/i.test(name) ? 'employer' : /permit|approval|planning|scope|development|management|handover/i.test(name) ? 'shared' : 'contractor');

export function exhibitAFor(packId: string): ExhibitATemplate | null {
  const p = packById(packId) as { reference: { spec: { wbs: string[] } }; contracts: string[] } | null | undefined;
  const t = TEXT[packId];
  if (!p || !t) return null;
  const names = [...p.reference.spec.wbs.filter((w) => !/^project milestones$/i.test(w)), ...EXTRA];
  return {
    packId,
    items: names.map((name, i) => ({ id: `A-${packId}-${String(i + 1).padStart(2, '0')}`, name, responsibility: responsibility(name) })),
    deliverables: t[0], interfaces: t[1], exclusions: t[2],
  };
}

export const defaultFormFor = (packId: string): string | null => {
  const p = packById(packId) as { contracts?: string[] } | null | undefined;
  return p && p.contracts && p.contracts.length ? p.contracts[0] : null;
};
