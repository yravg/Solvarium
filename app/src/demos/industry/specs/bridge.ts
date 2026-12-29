// Bridge / civil infrastructure: a 9-span precast girder viaduct over a river flood plain with two approach embankments.
// Invented project, place and people (no client data). Durations in working days, quantities per activity, rates per hour.
import type { IndustrySpec } from '../build.ts';
const pad = (n: number): string => String(n).padStart(2, '0');
const piers = Array.from({ length: 10 }, (_, i) => (i === 0 ? 'Abutment A' : i === 9 ? 'Abutment B' : 'Pier P' + i));
const spans = Array.from({ length: 9 }, (_, i) => `Span ${i + 1} (${i === 0 ? 'A' : 'P' + i}-${i === 8 ? 'B' : 'P' + (i + 1)})`);
const spec: IndustrySpec = {
  id: 'bridge', file: 'Kestrel_Bridge', code: 'KRC', name: 'Kestrel River Crossing', industry: 'Bridge / civil infrastructure', place: 'Kestrel valley', planner: 'S. Varga',
  description: '9-span, 410 m precast girder viaduct on bored piles, in-situ deck and parapets, two reinforced-earth approaches.',
  durScale: 1.5, start: '2025-03-03', calendar: { name: 'Civils week 6 x 10 h', days: [1, 2, 3, 4, 5, 6], shifts: [['7:00', '12:00'], ['12:30', '17:30']] },
  holidays: [['2025-04-18'], ['2025-04-21'], ['2025-12-25'], ['2025-12-26'], ['2026-01-01']],
  resources: [
    { code: 'CIV', name: 'Civil operative', kind: 'Labour', number: 26, rate: 41 }, { code: 'CRP', name: 'Carpenter (falsework)', kind: 'Labour', number: 14, rate: 50 },
    { code: 'STF', name: 'Steel fixer', kind: 'Labour', number: 12, rate: 54 }, { code: 'ENG', name: 'Site engineer', kind: 'Labour', number: 4, rate: 75 },
    { code: 'PRG', name: 'Bored piling rig', kind: 'Equipment', number: 2, rate: 450 }, { code: 'CR1', name: 'Crawler crane 250 t', kind: 'Equipment', number: 1, rate: 520 },
    { code: 'CR2', name: 'Crawler crane 400 t', kind: 'Equipment', number: 1, rate: 690 }, { code: 'EXC', name: 'Excavator 30 t', kind: 'Equipment', number: 3, rate: 140 },
    { code: 'ROL', name: 'Vibratory roller', kind: 'Equipment', number: 2, rate: 95 }, { code: 'PMP', name: 'Concrete pump', kind: 'Equipment', number: 1, rate: 180 },
    { code: 'GIR', name: 'Precast girder supplier', kind: 'Subcontract', number: 1, rate: 300 }, { code: 'BRG', name: 'Bearings and joints specialist', kind: 'Subcontract', number: 1, rate: 260 },
  ],
  materials: [
    { code: 'C45', name: 'Concrete C45/55', unit: 'm3', price: 182 }, { code: 'REB', name: 'Reinforcement bar', unit: 't', price: 1120 },
    { code: 'GDR', name: 'Precast Y-girder 42 m', unit: 'nr', price: 61000 }, { code: 'FIL', name: 'Selected granular fill', unit: 'm3', price: 24 },
    { code: 'ASP', name: 'Asphalt surfacing', unit: 't', price: 96 },
  ],
  crews: [{ code: 'PILE', name: 'Piling crew', members: [['PRG', 1], ['CIV', 4], ['STF', 1]] }, { code: 'DECK', name: 'Deck crew', members: [['CRP', 4], ['STF', 3], ['CIV', 3]] }],
  pools: [{ code: 'CRANE', name: 'Heavy crawler crane', members: ['CR2', 'CR1'] }],
  areas: [
    { code: 'PRE', name: 'Site establishment and temporary works', risk: 'low', steps: [
      { code: 'NTP', name: 'Contract award and notice to proceed', milestone: true },
      { code: 'MOB', name: 'Compound, haul roads and river access', dur: 15, res: [['CIV', 6], ['EXC', 1]], fix: 180000 },
      { code: 'CWD', name: 'Cofferdams at river piers P4-P6', dur: 25, res: [['CIV', 6], ['EXC', 1]], fix: 420000, risk: 'high', notes: 'Flood season window: no in-river work after October', after: [['MOB', 'SS', 8]] },
      { code: 'TWS', name: 'Temporary works design approval', dur: 10, res: [['ENG', 1]], after: [['MOB', 'SS', 0]] },
    ] },
    { code: 'FND', name: 'Foundations and substructure', after: [['PRE']], units: { names: piers, code: 'S{nn}' }, flow: { type: 'FS', lag: 0 }, risk: 'high', steps: [
      { code: 'PIL', name: 'Bored piles', dur: 9, qty: [8, 'nr'], crew: ['PILE', 1], mats: [['C45', 14], ['REB', 1.4]] },
      { code: 'CAP', name: 'Pile cap', dur: 7, qty: [220, 'm3'], crew: ['DECK', 1], mats: [['C45', 1.03], ['REB', 0.12]] },
      { code: 'COL', name: 'Pier column / abutment wall and crosshead', dur: 12, qty: [160, 'm3'], crew: ['DECK', 1], res: [['PMP', 1]], mats: [['C45', 1.03], ['REB', 0.16]] },
    ] },
    { code: 'SUP', name: 'Superstructure', units: { names: spans, code: 'SP{nn}' }, flow: { type: 'FS', lag: 0 }, steps: [
      { code: 'BRG', name: 'Bearings', dur: 3, res: [['BRG', 1], ['ENG', 1]], fix: 26000 },
      { code: 'GIR', name: 'Girder erection (6 girders)', dur: 4, qty: [6, 'nr'], pool: ['CRANE', 1], res: [['GIR', 1], ['CIV', 4]], mats: [['GDR', 1]], risk: 'high' },
      { code: 'DCK', name: 'Deck slab and diaphragms', dur: 10, qty: [190, 'm3'], crew: ['DECK', 1], res: [['PMP', 1]], mats: [['C45', 1.03], ['REB', 0.2]] },
      { code: 'CUR', name: 'Deck curing, stressing and drainage', dur: 5, res: [['CIV', 4], ['ENG', 1]], fix: 18000, after: [['DCK']] },
    ] },
    { code: 'APP', name: 'Approach embankments', after: [['PRE']], units: { names: ['North approach', 'South approach'], code: '{n}' }, flow: { type: 'SS', lag: 10 }, risk: 'med', steps: [
      { code: 'STR', name: 'Topsoil strip and ground improvement', dur: 12, qty: [9500, 'm2'], res: [['EXC', 1], ['CIV', 3]], fix: 85000 },
      { code: 'EMB', name: 'Reinforced earth embankment', dur: 28, qty: [24000, 'm3'], res: [['EXC', 1], ['ROL', 1], ['CIV', 5]], mats: [['FIL', 1.12]] },
      { code: 'DRN', name: 'Drainage and ducts', dur: 10, res: [['CIV', 4]], fix: 46000 },
      { code: 'PAV', name: 'Pavement layers', dur: 12, qty: [2900, 't'], res: [['ROL', 1], ['CIV', 5]], mats: [['ASP', 1]] },
    ] },
    { code: 'FIN', name: 'Deck finishes and handover', risk: 'med', steps: [
      { code: 'PAR', name: 'Parapets and edge beams', dur: 22, qty: [820, 'm'], res: [['CRP', 4], ['CIV', 4]], fix: 310000 },
      { code: 'WPF', name: 'Deck waterproofing', dur: 10, res: [['CIV', 4]], fix: 140000 },
      { code: 'JNT', name: 'Expansion joints', dur: 6, res: [['BRG', 1]], fix: 98000 },
      { code: 'SRF', name: 'Deck surfacing and road markings', dur: 6, qty: [1150, 't'], res: [['ROL', 1], ['CIV', 5]], mats: [['ASP', 1]] },
      { code: 'LDT', name: 'Load test and inspection', dur: 4, res: [['ENG', 2]], fix: 60000 },
      { code: 'OPN', name: 'Bridge open to traffic', milestone: true },
    ] },
  ],
  ties: [
    ...spans.flatMap((_, i) => [[`FND-S${pad(i + 1)}-COL`, `SUP-SP${pad(i + 1)}-BRG`, 'FS', 0], [`FND-S${pad(i + 2)}-COL`, `SUP-SP${pad(i + 1)}-BRG`, 'FS', 0]]),
    ['PRE-CWD', 'FND-S05-PIL', 'FS', 0], ['SUP-SP09-DCK', 'FIN-PAR', 'SS', 0], ['SUP-SP05-DCK', 'FIN-PAR', 'FS', 0], ['APP-2-PAV', 'FIN-SRF', 'FS', 0],
  ],
};
export default spec;
