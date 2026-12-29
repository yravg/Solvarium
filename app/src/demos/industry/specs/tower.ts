// Commercial building (tower): a 24-storey office tower on a piled raft, core-and-slab cycle per level, unitised facade and MEP by zones of two levels.
// Invented project, place and people (no client data). Durations in working days, quantities per activity, rates per hour.
import type { IndustrySpec } from '../build.ts';
const pad = (n: number): string => String(n).padStart(2, '0');
const levels = Array.from({ length: 24 }, (_, i) => 'Level ' + String(i + 1).padStart(2, '0'));
const zones = Array.from({ length: 12 }, (_, i) => `Levels ${String(2 * i + 1).padStart(2, '0')}-${String(2 * i + 2).padStart(2, '0')}`);
const spec: IndustrySpec = {
  id: 'tower', file: 'Harbourview_Tower', code: 'HVT', name: 'Harbourview Tower', industry: 'Commercial building (tower)', place: 'Port Halden', planner: 'M. Okafor',
  description: '24-storey office tower: piled raft, slipformed core, post-tensioned slabs, unitised curtain wall, MEP by two-level zones.',
  start: '2025-02-03', calendar: { name: 'Site week 5 x 9 h', days: [1, 2, 3, 4, 5], shifts: [['7:00', '12:00'], ['12:30', '16:30']] },
  holidays: [['2025-04-18'], ['2025-04-21'], ['2025-05-05'], ['2025-08-25'], ['2025-12-25'], ['2025-12-26'], ['2026-01-01']],
  resources: [
    { code: 'FOR', name: 'Formwork carpenter', kind: 'Labour', number: 24, rate: 52 }, { code: 'STF', name: 'Steel fixer', kind: 'Labour', number: 18, rate: 55 },
    { code: 'CON', name: 'Concrete finisher', kind: 'Labour', number: 10, rate: 49 }, { code: 'LAB', name: 'General labourer', kind: 'Labour', number: 30, rate: 38 },
    { code: 'ELE', name: 'Electrician', kind: 'Labour', number: 20, rate: 62 }, { code: 'PLM', name: 'Plumber', kind: 'Labour', number: 14, rate: 60 },
    { code: 'DUC', name: 'Ductwork fitter', kind: 'Labour', number: 12, rate: 58 }, { code: 'DRY', name: 'Drylining fixer', kind: 'Labour', number: 16, rate: 47 },
    { code: 'TC1', name: 'Tower crane TC1', kind: 'Equipment', number: 1, rate: 240 }, { code: 'TC2', name: 'Tower crane TC2', kind: 'Equipment', number: 1, rate: 240 },
    { code: 'PMP', name: 'Concrete pump', kind: 'Equipment', number: 2, rate: 185 }, { code: 'PIL', name: 'Piling rig', kind: 'Equipment', number: 2, rate: 410 },
    { code: 'HOI', name: 'Material hoist', kind: 'Equipment', number: 2, rate: 65 }, { code: 'FAC', name: 'Facade subcontractor gang', kind: 'Subcontract', number: 3, rate: 380 },
    { code: 'LFT', name: 'Lift installer gang', kind: 'Subcontract', number: 2, rate: 310 },
  ],
  materials: [
    { code: 'C40', name: 'Ready-mix concrete C40', unit: 'm3', price: 168 }, { code: 'REB', name: 'Reinforcement bar', unit: 't', price: 1150 },
    { code: 'PTS', name: 'Post-tension strand', unit: 't', price: 2900 }, { code: 'CWU', name: 'Curtain wall unit', unit: 'nr', price: 4200 },
    { code: 'DCT', name: 'Galvanised ductwork', unit: 'm2', price: 46 }, { code: 'PLB', name: 'Plasterboard', unit: 'm2', price: 9.5 },
  ],
  crews: [{ code: 'FRM', name: 'Formwork crew', members: [['FOR', 6], ['LAB', 2]] }, { code: 'RBR', name: 'Rebar crew', members: [['STF', 4], ['LAB', 1]] }, { code: 'POUR', name: 'Pour crew', members: [['CON', 4], ['LAB', 2], ['PMP', 1]] }],
  pools: [{ code: 'CRANE', name: 'Tower crane', members: ['TC1', 'TC2'] }],
  areas: [
    { code: 'PRE', name: 'Preliminaries and enabling works', risk: 'low', steps: [
      { code: 'NTP', name: 'Notice to proceed', milestone: true },
      { code: 'MOB', name: 'Site set-up, hoarding and welfare', dur: 12, res: [['LAB', 6]], fix: 140000 },
      { code: 'DIV', name: 'Utility diversions', after: [['MOB', 'SS', 3]], dur: 15, res: [['LAB', 4]], fix: 210000, risk: 'high', notes: 'Live water main on the north boundary' },
      { code: 'TCE', name: 'Tower crane bases and erection', dur: 10, res: [['LAB', 4]], pool: ['CRANE', 1], fix: 95000, after: [['MOB', 'SS', 5]] },
    ] },
    { code: 'SUB', name: 'Substructure', after: [['PRE']], risk: 'high', steps: [
      { code: 'PIL', name: 'Bored piling (186 piles)', dur: 38, qty: [186, 'nr'], res: [['PIL', 2], ['LAB', 6]], mats: [['C40', 9.5], ['REB', 0.6]] },
      { code: 'EXC', name: 'Bulk excavation to formation', dur: 20, qty: [14800, 'm3'], res: [['LAB', 4]], fix: 260000, after: [['PIL', 'SS', 12]] },
      { code: 'RFT', name: 'Raft foundation pour (3 bays)', dur: 18, qty: [3400, 'm3'], crew: ['POUR', 2], mats: [['C40', 1.03], ['REB', 0.11]], after: [['EXC', 'FF', 6], ['PIL', 'FS', 0]] },
      { code: 'BWL', name: 'Basement retaining walls', dur: 22, qty: [1250, 'm3'], crew: ['FRM', 2], mats: [['C40', 1.03], ['REB', 0.14]], after: [['RFT', 'SS', 6]] },
      { code: 'B1S', name: 'Basement slab B1', dur: 14, qty: [980, 'm3'], crew: ['POUR', 1], mats: [['C40', 1.03], ['REB', 0.1]], after: [['BWL', 'SS', 10], ['RFT', 'FS', 0]] },
      { code: 'WPF', name: 'Basement waterproofing and backfill', dur: 12, res: [['LAB', 8]], fix: 120000, after: [['BWL', 'FS', 0]] },
      { code: 'GRD', name: 'Ground floor slab and transfer beams', dur: 20, qty: [760, 'm3'], crew: ['FRM', 2], mats: [['C40', 1.03], ['REB', 0.16]], after: [['B1S', 'FS', 0]] },
      { code: 'SUBC', name: 'Substructure complete', milestone: true, after: [['GRD'], ['WPF']] },
    ] },
    { code: 'SUP', name: 'Superstructure', after: [['SUB']], units: { names: levels, code: 'L{nn}' }, flow: { type: 'FS', lag: 0 }, steps: [
      { code: 'COR', name: 'Core walls and columns', dur: 4, qty: [92, 'm3'], crew: ['FRM', 1], pool: ['CRANE', 1], mats: [['C40', 1.03], ['REB', 0.18]] },
      { code: 'SLB', name: 'Slab formwork, rebar and PT', dur: 5, qty: [1150, 'm2'], crew: ['RBR', 2], mats: [['REB', 0.022], ['PTS', 0.004]] },
      { code: 'POU', name: 'Slab pour and stressing', dur: 2, qty: [265, 'm3'], crew: ['POUR', 1], mats: [['C40', 1.02]], risk: 'low' },
    ] },
    { code: 'ENV', name: 'Building envelope', units: { names: zones, code: 'Z{nn}' }, risk: 'med', steps: [
      { code: 'CWL', name: 'Curtain wall installation', dur: 9, qty: [168, 'nr'], res: [['FAC', 1], ['HOI', 1]], mats: [['CWU', 1]] },
      { code: 'SEA', name: 'Sealing and water testing', dur: 3, res: [['LAB', 3]] },
    ] },
    { code: 'MEP', name: 'MEP services', units: { names: zones, code: 'Z{nn}' }, steps: [
      { code: 'DUC', name: 'Ductwork and risers', dur: 8, qty: [2100, 'm2'], res: [['DUC', 6]], mats: [['DCT', 1.05]] },
      { code: 'PIP', name: 'Pipework and sprinklers', dur: 7, res: [['PLM', 5]], fix: 38000, after: [['DUC', 'SS', 3]] },
      { code: 'ELC', name: 'Containment, power and lighting', dur: 9, res: [['ELE', 6]], fix: 42000, after: [['DUC', 'SS', 2]] },
    ] },
    { code: 'FIT', name: 'Internal finishes', units: { names: zones, code: 'Z{nn}' }, steps: [
      { code: 'DRY', name: 'Partitions and ceilings', dur: 8, qty: [3600, 'm2'], res: [['DRY', 6]], mats: [['PLB', 2.1]] },
      { code: 'FIN', name: 'Floor finishes, doors and decoration', dur: 7, res: [['LAB', 6]], fix: 64000 },
    ] },
    { code: 'COM', name: 'Lifts, commissioning and handover', risk: 'high', steps: [
      { code: 'LFT', name: 'Lift installation (6 cars)', dur: 45, res: [['LFT', 2]], fix: 1250000 },
      { code: 'TST', name: 'MEP testing and commissioning', dur: 25, res: [['ELE', 4], ['PLM', 2]] },
      { code: 'FIR', name: 'Fire strategy certification', dur: 8, res: [['ELE', 2]], fix: 30000 },
      { code: 'SNG', name: 'Snagging and defects', dur: 12, res: [['LAB', 8]] },
      { code: 'PC', name: 'Practical completion', milestone: true },
    ] },
  ],
  ties: [
    // each zone follows the structure two levels above it, the fit-out follows the envelope and the services of its zone
    ...zones.flatMap((_, i) => [[`SUP-L${pad(Math.min(24, 2 * i + 4))}-POU`, `ENV-Z${pad(i + 1)}-CWL`, 'FS', 5], [`SUP-L${pad(Math.min(24, 2 * i + 6))}-POU`, `MEP-Z${pad(i + 1)}-DUC`, 'FS', 0],
      [`ENV-Z${pad(i + 1)}-SEA`, `FIT-Z${pad(i + 1)}-DRY`, 'FS', 0], [`MEP-Z${pad(i + 1)}-ELC`, `FIT-Z${pad(i + 1)}-DRY`, 'SS', 4]]),
    ['SUP-L24-POU', 'COM-LFT', 'FS', 0], ['MEP-Z12-ELC', 'COM-TST', 'FS', 0], ['FIT-Z12-FIN', 'COM-SNG', 'FS', 0], ['ENV-Z12-SEA', 'COM-SNG', 'FS', 0],
  ],
};
export default spec;
