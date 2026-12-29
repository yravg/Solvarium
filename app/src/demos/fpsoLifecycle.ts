// Contract: buildFpsoSpiderRevision({ version, scenario, seed }) -> { ok: true, value: SpiderJSON } | { ok: false, error, code }
// Units: durations and lags in working days of the assigned shift calendar; costs in USD; weights in metric tonnes (t).
// Refuses: { ok: false, code: 'BAD_VERSION' | 'BAD_SCENARIO', error } on out-of-range inputs; never throws on caller input.
// Source of rule: Clean-room synthetic deepwater pre-salt FPSO EPCIC composite grounded in public industry benchmarks
//   (180,000 bopd oil, 7.2 Mm3/d gas compression, 220,000 bwpd water injection, 2.0 MMbbl MPF hull, 2,050 m spread mooring,
//   10 topside modules M01..M10 totalling 20,000 t, manned wet tow with transit commissioning, First Oil to 72h Test & PAC).

import { expandSpec } from './industry/build.ts';
import type { ExpandedActivity, ExpandedLink, IndustryMaterialSpec, IndustryResourceSpec, IndustrySpec, RiskClass } from './industry/build.ts';

export interface FpsoUpdateMeta {
  ver: number;
  frac: number;
  label: string;
  stageNote: string;
}

export interface FpsoBuildOptions {
  version?: number;
  scenario?: string;
  seed?: number | string;
}

export type FpsoBuildResult =
  | { ok: true; value: any }
  | { ok: false; code: 'BAD_VERSION' | 'BAD_SCENARIO'; error: string };

const pad = (n: number): string => String(n).padStart(2, '0');
const fmtNum = (v: number): string => (v !== v ? '' : String(Number(Number(v).toPrecision(15))));
const fmtTime = (t: number): string => {
  const d = new Date(t * 1000);
  return pad(d.getUTCMonth() + 1) + '/' + pad(d.getUTCDate()) + '/' + pad(d.getUTCFullYear() % 100) + '  ' +
    pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds());
};
const hm = (sec: number): string => Math.floor(sec / 3600) + ':' + pad(Math.floor((sec % 3600) / 60));
const hmSec = (s: string): number => { const [h, m] = String(s).split(':').map(Number); return h * 3600 + (m || 0) * 60; };
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const round2 = (v: number): number => Math.round(v * 100) / 100;

function hash32(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}
function mulberry(a: number): () => number {
  return () => {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const draw = (seed: string, key: string): number => mulberry(hash32(seed + '|' + key))();

export const TOPSIDE_MODULES = [
  'M01 Inlet & HP/LP Separation (2400t)',
  'M02 Main Gas Compression A/B (2850t)',
  'M03 CO2 Membrane & Gas Dehydration (2100t)',
  'M04 Seawater Treatment & SRU (1950t)',
  'M05 HP Water Injection Pumps (1800t)',
  'M06 Power Generation GTG 3x32MW (2300t)',
  'M07 E-House & ICSS Central Control (1700t)',
  'M08 Produced Water & Chemical Injection (1450t)',
  'M09 Flare Tower & HP/LP Relief (950t)',
  'M10 Central Pipe Rack & Fiscal Metering (2500t)',
];
const MODULE_TONNES = [2400, 2850, 2100, 1950, 1800, 2300, 1700, 1450, 950, 2500];

const COMM_SYSTEMS = [
  'S01 Fire, Gas & ESD Safety Loops',
  'S02 Main Power GTG & HV Switchboards',
  'S03 Instrument Air, Nitrogen & Utilities',
  'S04 Seawater Cooling & Firewater Ring',
  'S05 HP/LP Flare Ignition & Closed Drain',
  'S06 Crude Separation & Electrostatic Coalescer',
  'S07 CO2/CH4 Compression & Gas Reinjection',
  'S08 HP Water Injection & Subsea Umbilical Control',
];

export const FPSO_UPDATES: FpsoUpdateMeta[] = [
  { ver: 1, frac: 0.00, label: 'Update 1 · FID Baseline (0%)', stageNote: 'Approved EPCIC Master Baseline at FID / Notice to Proceed' },
  { ver: 2, frac: 0.20, label: 'Update 2 · Eng, LLIs & Hull Keel', stageNote: 'FEED endorsement & HAZOP complete; hull blocks active; compressor forging +6 wd variance' },
  { ver: 3, frac: 0.44, label: 'Update 3 · Hull Undock & Modules M01-M10 Fab', stageNote: 'MPF hull afloat; 10 topside modules in fabrication; E-House ICSS cabinet variation tracked' },
  { ver: 4, frac: 0.68, label: 'Update 4 · Quayside Integration & Sailaway', stageNote: '3,000t sheerlegs module lifts complete; double-shift E&I tie-in recovery; MWS Sailaway Cert' },
  { ver: 5, frac: 0.86, label: 'Update 5 · Wet Tow, Mooring & SURF Hook-Up', stageNote: 'Manned wet tow complete; 16-line spread mooring & Flotel hooked up; riser pull-in & South Atlantic WOW' },
  { ver: 6, frac: 1.05, label: 'Update 6 · First Oil, 72h Test & Final PAC (100%)', stageNote: 'All 8 commissioning systems RFSU, First Oil, maiden shuttle offloading, 72h test & Final PAC complete' },
];

export const FPSO_SPEC: IndustrySpec & { risk: Record<RiskClass, [number, number, number]>; perf: Record<RiskClass, [number, number]>; markup: number; targetSlack: number; mcRows: number; planner: string; crews: NonNullable<IndustrySpec['crews']>; pools: NonNullable<IndustrySpec['pools']> } = {
  id: 'fpso-atlantico-sul',
  file: 'FPSO_Atlantico_Sul_EPCIC',
  code: 'FPSO',
  name: 'FPSO Atlantico Sul — Deepwater Pre-Salt EPCIC (180k bopd)',
  industry: 'Offshore Oil & Gas · Deepwater FPSO EPCIC',
  place: 'South Atlantic Deepwater Pre-Salt (2,050 m WD)',
  planner: 'Skedy Principal Planner',
  description: 'Full-lifecycle EPCIC schedule from FID/NTP through MPF hull drydock, 10 topside modules (20,000 t), quayside heavy-lift integration, manned transoceanic wet tow, 16-line torpedo-pile spread mooring, SURF riser hook-up, offshore commissioning, First Oil, 72h test and Final Acceptance (PAC).',
  start: '2024-01-08',
  durScale: 1,
  markup: 1.14,
  targetSlack: 1.04,
  mcRows: 300,
  calendar: { name: 'Yard & Offshore 6d x 10h Primary', days: [1, 2, 3, 4, 5, 6], shifts: [['07:00', '12:00'], ['13:00', '18:00']] },
  holidays: [
    ['2024-05-01', 'International Labour Day'],
    ['2024-12-25', 'Year-End Yard Stand-Down'],
    ['2025-05-01', 'International Labour Day'],
    ['2025-12-25', 'Year-End Yard Stand-Down'],
    ['2026-05-01', 'Offshore Safety Stand-Down'],
  ],
  resources: [
    { code: 'ENG', name: 'Naval & Process Engineer', kind: 'Labour', number: 36, rate: 125 },
    { code: 'STR', name: 'Structural & Hull Steel Fitter', kind: 'Labour', number: 48, rate: 88 },
    { code: 'PIP', name: 'Super-Duplex Pipefitter', kind: 'Labour', number: 44, rate: 96 },
    { code: 'WLD', name: '6GR Coded Duplex Welder', kind: 'Labour', number: 32, rate: 114 },
    { code: 'EIT', name: 'Marine E&I & ICSS Technician', kind: 'Labour', number: 40, rate: 102 },
    { code: 'COM', name: 'Offshore Commissioning Engineer', kind: 'Labour', number: 22, rate: 145 },
    { code: 'SCF', name: 'Rigging & Scaffolding Specialist', kind: 'Labour', number: 28, rate: 78 },
    { code: 'SHL', name: '3000t Heavy-Lift Sheerlegs Crane', kind: 'Equipment', number: 1, rate: 18500, fuel: 165 },
    { code: 'TUG', name: 'Ocean Tow & AHTS Vessel Spread', kind: 'Equipment', number: 2, rate: 14200, fuel: 190 },
    { code: 'PLSV', name: 'Subsea Mooring & Riser PLSV / DSV', kind: 'Equipment', number: 1, rate: 24500, fuel: 210 },
    { code: 'FLO', name: 'DP3 Accommodation Flotel (500 POB)', kind: 'Equipment', number: 1, rate: 12800, fuel: 150 },
    { code: 'VEN', name: 'OEM GTG / Compressor Specialist', kind: 'Subcontract', number: 8, rate: 265 },
  ],
  // 13 spec materials + automatic DSL (Diesel fuel) = 14 materials matching MeuPredio's 14 F59 materials
  materials: [
    { code: 'DH36', name: 'AH36/DH36 Marine Hull Steel Plate', unit: 't', price: 1420 },
    { code: 'S355', name: 'S355G10+M Primary Module Structural Steel', unit: 't', price: 2380 },
    { code: 'SDSS', name: 'UNS S32750 Super-Duplex Process Piping', unit: 'm', price: 940 },
    { code: 'HVFO', name: '33kV Marine HV & Flame-Retardant FO Cable', unit: 'm', price: 54 },
    { code: 'COAT', name: 'NORSOK M-501 Cryogenic & Marine Epoxy', unit: 'm2', price: 68 },
    { code: 'INSU', name: 'PFP Jet-Fire & Acoustic Module Insulation', unit: 'm2', price: 145 },
    { code: 'VALV', name: 'API 6D / 6A Actuated Process & ESD Valves', unit: 'pcs', price: 6800 },
    { code: 'BOLT', name: 'PTFE Coated Super-Duplex Studs & Gaskets', unit: 'set', price: 215 },
    { code: 'TORP', name: '120-Tonne Deepwater Torpedo Mooring Piles', unit: 'pcs', price: 185000 },
    { code: 'POLY', name: '2,400t MBL Polyester Taut-Leg Mooring Rope', unit: 'm', price: 420 },
    { code: 'FLEX', name: '10-Inch Sour-Service Lazy-Wave Flexible Riser', unit: 'm', price: 2650 },
    { code: 'N2HE', name: '99% Nitrogen / 1% Helium Leak-Test Gas Mix', unit: 'm3', price: 4.8 },
    { code: 'MGO', name: 'Low-Sulphur Marine Gas Oil (ISO 8217 DMA)', unit: 'l', price: 1.32 },
  ],
  crews: [
    { code: 'MODC', name: 'Topside Module Hook-Up Crew', members: [['PIP', 6], ['WLD', 4], ['SCF', 3]] },
    { code: 'EICC', name: 'ICSS & HV E&I Integration Crew', members: [['EIT', 6], ['SCF', 2]] },
  ],
  pools: [
    { code: 'CRNP', name: 'Heavy Lift Crane Pool', members: ['SHL'] },
  ],
  risk: { low: [0.93, 1.03, 1.15], med: [0.88, 1.08, 1.32], high: [0.82, 1.16, 1.58] },
  perf: { low: [0.95, 1.04], med: [0.97, 1.14], high: [1.02, 1.24] },
  areas: [
    {
      code: 'ENG', name: '1. FID, FEED Endorsement & Detailed Engineering', risk: 'low',
      steps: [
        { code: 'NTP', name: 'FID Approval & EPCIC Notice to Proceed (NTP)', milestone: true },
        { code: 'BOD', name: 'Basis of Design & Pre-Salt Fluid Assay Freeze', dur: 18, res: [['ENG', 14]], fix: 450000 },
        { code: 'PFD', name: 'Process P&IDs, Heat/Mass Balance & Relief Sizing', dur: 28, res: [['ENG', 18]], after: [['BOD', 'SS', 8]] },
        { code: 'HZP', name: 'HAZOP, SIL-3 LOPA & Fire/Explosion Safety Case', dur: 16, res: [['ENG', 12]], after: [['PFD', 'FS', 0]], risk: 'med' },
        { code: 'NAV', name: 'MPF Hull Naval Architecture, Motion & Fatigue AFC', dur: 30, res: [['ENG', 16]], after: [['BOD', 'FS', 0]] },
        { code: 'M3D', name: 'Topside 3D PDMS Model 60%/90% Clash-Free Review', dur: 34, res: [['ENG', 22]], after: [['PFD', 'SS', 12]], risk: 'med' },
        { code: 'CLS', name: 'Classification Society (DNV/ABS) Plan Approval', dur: 14, res: [['ENG', 8]], after: [['NAV'], ['HZP']] },
        { code: 'MWS', name: 'Marine Warranty Surveyor (MWS) T&I Design Approval', dur: 12, res: [['ENG', 6]], after: [['CLS'], ['M3D']] },
      ],
    },
    {
      code: 'LLI', name: '2. Long-Lead Equipment (LLI) & Subsea Mooring Procurement', risk: 'high',
      after: [['ENG-BOD', 'FS', 0]],
      steps: [
        { code: 'GTG', name: 'Procure 3x32MW Aero-Derivative Gas Turbine Generators', dur: 72, res: [['ENG', 4], ['VEN', 2]], fix: 38500000, risk: 'high' },
        { code: 'CMP', name: 'Procure Main CO2/CH4 Centrifugal Gas Compressors', dur: 78, res: [['ENG', 4], ['VEN', 3]], fix: 44200000, after: [['ENG-PFD', 'SS', 10]], risk: 'high' },
        { code: 'SRU', name: 'Procure Seawater Sulfate Removal & HP Injection Pumps', dur: 64, res: [['ENG', 3], ['VEN', 2]], fix: 24800000, after: [['ENG-PFD', 'SS', 12]] },
        { code: 'ICSS', name: 'Procure Integrated Control & Safety System (ICSS) & E-House Gear', dur: 58, res: [['ENG', 4], ['EIT', 4]], fix: 19600000, after: [['ENG-HZP', 'FS', 0]] },
        { code: 'BLK', name: 'Super-Duplex Piping, Actuated Valves & HV Cable Bulk Delivery', dur: 48, res: [['ENG', 4]], qty: [1800, 'm'], mats: [['SDSS', 1], ['VALV', 0.08], ['HVFO', 12]], after: [['ENG-M3D', 'SS', 14]] },
        { code: 'TRP', name: 'Fabricate 16 Deepwater Torpedo Piles & Polyester Mooring Lines', dur: 62, res: [['STR', 10], ['WLD', 6]], qty: [16, 'pcs'], mats: [['TORP', 1], ['POLY', 1600]], after: [['ENG-NAV', 'FS', 0]] },
        { code: 'RSR', name: 'Manufacture Sour-Service Lazy-Wave Risers & Dynamic Umbilicals', dur: 74, res: [['ENG', 4], ['VEN', 2]], qty: [4200, 'm'], mats: [['FLEX', 1]], fix: 31000000, after: [['ENG-NAV', 'SS', 10]], risk: 'high' },
        { code: 'FAT', name: 'All Major LLI Rotating & Electrical Factory Acceptance Tests (FAT)', milestone: true, after: [['GTG'], ['CMP'], ['SRU'], ['ICSS']] },
      ],
    },
    {
      code: 'HUL', name: '3. MPF Hull Construction, Drydock & Marine Systems', risk: 'med',
      after: [['ENG-NAV', 'SS', 15]],
      steps: [
        { code: 'CUT', name: 'MPF Hull Steel Cutting & Drydock Keel Laying', dur: 22, res: [['STR', 22], ['WLD', 14]], qty: [4800, 't'], mats: [['DH36', 1]] },
        { code: 'BLK', name: 'Cargo Tank Mega-Blocks & Double-Hull Erection (2.0 MMbbl)', dur: 46, res: [['STR', 30], ['WLD', 20]], qty: [14500, 't'], mats: [['DH36', 1], ['COAT', 1.8]] },
        { code: 'PRC', name: 'Riser Balcony, Spread-Mooring Chain Table & Module Stools', dur: 28, res: [['STR', 20], ['WLD', 14]], qty: [3200, 't'], mats: [['DH36', 1], ['S355', 0.4]], after: [['BLK', 'SS', 22]], risk: 'high' },
        { code: 'PIP', name: 'Cargo/Ballast/Inert-Gas Piping & Tank Epoxy Coating', dur: 32, res: [['PIP', 20], ['WLD', 10], ['SCF', 10]], qty: [6400, 'm2'], mats: [['COAT', 1], ['VALV', 0.02]], after: [['BLK', 'FS', 0]] },
        { code: 'LQH', name: '160-POB Living Quarters Block & Aluminium Helideck Erection', dur: 30, res: [['STR', 14], ['EIT', 12], ['PIP', 8]], fix: 14500000, after: [['BLK', 'FS', 0]] },
        { code: 'ERM', name: 'Engine Room Auxiliary Boilers, Firewater & Emergency Generators', dur: 26, res: [['PIP', 12], ['EIT', 14], ['COM', 4]], after: [['PIP', 'SS', 12]] },
        { code: 'UND', name: 'Hull Drydock Float-Out, Undocking & Integration Quay Mooring', milestone: true, after: [['PRC'], ['PIP'], ['LQH'], ['ERM']] },
        { code: 'HPC', name: 'Quayside Hull Marine Systems & Ballast Pre-Commissioning', dur: 20, res: [['COM', 6], ['EIT', 10], ['PIP', 6]], after: [['UND']] },
      ],
    },
    {
      code: 'FAB', name: '4. Topside Process Modules Fabrication (M01-M10, 20,000 t)', risk: 'med',
      after: [['ENG-M3D', 'SS', 18], ['LLI-BLK', 'SS', 20]],
      units: { names: TOPSIDE_MODULES, code: 'M{nn}', scale: [1.0, 1.15, 0.95, 0.92, 0.88, 1.08, 0.94, 0.82, 0.72, 1.05] },
      flow: { type: 'SS', lag: 5 },
      steps: [
        { code: 'STR', name: 'Primary Pancake & Structural Steel Erection', dur: 18, qty: [1850, 't'], res: [['STR', 12], ['WLD', 8]], mats: [['S355', 1], ['COAT', 1.4]] },
        { code: 'PIP', name: 'Equipment Skid Set, Duplex Spools & PFP Insulation', dur: 20, qty: [380, 'm'], crew: ['MODC', 1], mats: [['SDSS', 1], ['BOLT', 3], ['INSU', 1.5]], after: [['STR', 'SS', 8]], risk: 'high' },
        { code: 'EIC', name: 'HV/LV Cable Trays, Junction Boxes & Instrument Hook-Up', dur: 16, qty: [4200, 'm'], crew: ['EICC', 1], mats: [['HVFO', 1]], after: [['PIP', 'SS', 6]] },
        { code: 'LDT', name: 'Hydrotest, NDT, Weighing & SPMT Quay Load-Out', dur: 8, res: [['COM', 2], ['SCF', 4], ['ENG', 2]], fix: 320000, after: [['PIP'], ['EIC']] },
      ],
    },
    {
      code: 'INT', name: '5. Quayside Heavy-Lift Integration & Onshore Pre-Commissioning', risk: 'high',
      after: [['HUL-HPC', 'FS', 0]],
      steps: [
        { code: 'MOB', name: 'Mobilise 3,000t Heavy-Lift Sheerlegs Crane at Integration Quay', dur: 5, pool: ['CRNP', 1], res: [['SCF', 8]] },
        { code: 'LFT', name: 'Heavy-Lift Set-Down of Topside Modules M01-M10 & Flare Tower', dur: 24, pool: ['CRNP', 1], res: [['STR', 16], ['SCF', 12], ['ENG', 4]], risk: 'high', notes: 'Max wind limit 12 m/s at boom tip per MWS procedure' },
        { code: 'WLD', name: 'Module Support Stool Structural Weld-Out & Sea-Fastening', dur: 18, res: [['STR', 16], ['WLD', 14]], qty: [420, 't'], mats: [['S355', 1]], after: [['LFT', 'SS', 8]] },
        { code: 'TIE', name: 'Inter-Module Process Piping Tie-In Spools & Pipe-Rack Hook-Up', dur: 26, crew: ['MODC', 2], qty: [950, 'm'], mats: [['SDSS', 1], ['BOLT', 4], ['VALV', 0.04]], after: [['WLD', 'SS', 6]], risk: 'high' },
        { code: 'CAB', name: 'Main E-House HV Busduct, FO Trunk Pulling & ICSS Termination', dur: 24, crew: ['EICC', 2], qty: [18500, 'm'], mats: [['HVFO', 1]], after: [['LFT', 'FS', 2]], risk: 'high' },
        { code: 'GTG', name: 'Onshore GTG First Fire, Load-Bank Test & ICSS Cause-and-Effect', dur: 16, res: [['COM', 8], ['EIT', 10], ['VEN', 4]], after: [['TIE'], ['CAB']] },
        { code: 'MCY', name: 'Yard Mechanical Completion & Punch-List A Clearance', dur: 10, res: [['COM', 8], ['PIP', 8], ['EIT', 8]], after: [['GTG']] },
        { code: 'SAC', name: 'MWS Final Inspection & FPSO Sailaway Certificate Endorsed', milestone: true, after: [['MCY']] },
      ],
    },
    {
      code: 'TOW', name: '6. Transoceanic Wet Tow & Integrated Transit Commissioning', risk: 'med',
      after: [['INT-SAC', 'FS', 0]],
      steps: [
        { code: 'TUG', name: 'Mobilise 3x200t-BP Ocean Tugs, Bollard Pull Test & Tow Bridle', dur: 6, res: [['TUG', 2], ['SCF', 6]] },
        { code: 'VOY', name: '45-Day Manned Wet Tow with Integrated Transit Commissioning', dur: 45, res: [['TUG', 2], ['COM', 8], ['EIT', 6]], qty: [850000, 'l'], mats: [['MGO', 1]], risk: 'high', notes: 'Utility & LQ systems commissioned underway during ocean transit' },
        { code: 'CLR', name: 'Inshore Shelter Anchorage, Customs, IBAMA/ANP & Crew Change', dur: 6, res: [['TUG', 1], ['ENG', 4], ['COM', 4]] },
        { code: 'ARR', name: 'FPSO Arrival at Deepwater Pre-Salt Field Coordinates', milestone: true },
      ],
    },
    {
      code: 'MOR', name: '7. Pre-Laid Ultra-Deepwater Spread Mooring & SURF Readiness', risk: 'med',
      after: [['LLI-TRP', 'FS', 0], ['ENG-MWS', 'FS', 0]],
      steps: [
        { code: 'ROV', name: '2,050m Seabed Autonomous & Work-Class ROV Pre-Lay Survey', dur: 6, res: [['PLSV', 1], ['ENG', 3]] },
        { code: 'MPL', name: 'Mobilise Subsea Mooring PLSV & AHTS Torpedo-Pile Spread', dur: 7, res: [['PLSV', 1], ['TUG', 1]] },
        { code: 'PIL', name: 'Install 16 Torpedo Anchors & Pre-Tension Polyester Lines', dur: 22, res: [['PLSV', 1], ['TUG', 1]], qty: [350000, 'l'], mats: [['MGO', 1]], risk: 'high' },
        { code: 'SRF', name: 'Pre-Lay Subsea Manifolds, Flowlines & Riser Wet-Park', dur: 24, res: [['PLSV', 1]], after: [['PIL', 'FS', 0], ['LLI-RSR', 'FS', 0]], risk: 'high' },
        { code: 'MRD', name: 'Pre-Laid Spread Mooring MWS Certified Ready for FPSO Arrival', milestone: true },
      ],
    },
    {
      code: 'HUC', name: '8. Offshore Station-Keeping Hook-Up, Riser Pull-In & Flotel HUC', risk: 'high',
      after: [['TOW-ARR', 'FS', 0], ['MOR-MRD', 'FS', 0]],
      steps: [
        { code: 'MHU', name: 'Station-Keeping Heading Control & 16-Line Chain-Jack Tensioning', dur: 14, res: [['TUG', 2], ['PLSV', 1], ['SCF', 10]], risk: 'high' },
        { code: 'FLO', name: 'DP3 Accommodation Flotel Arrival & Telescopic Gangway Link', dur: 4, res: [['FLO', 1], ['SCF', 6]], after: [['MHU', 'FS', 0]] },
        { code: 'PRD', name: 'Pull-In & Hang-Off 8 Production & Gas Export Lazy-Wave Risers', dur: 18, res: [['PLSV', 1], ['FLO', 1], ['PIP', 10], ['SCF', 8]], risk: 'high', after: [['FLO', 'FS', 0]] },
        { code: 'INJ', name: 'Pull-In 6 Water-Injection Risers & Electro-Hydraulic Umbilicals', dur: 15, res: [['PLSV', 1], ['FLO', 1], ['EIT', 10], ['SCF', 8]], risk: 'high', after: [['PRD', 'SS', 8]] },
        { code: 'WOW', name: 'DNV-ST-N001 South Atlantic Swell Waiting-on-Weather Allowance', dur: 6, res: [['PLSV', 1], ['FLO', 1]], after: [['INJ', 'FS', 0]], notes: 'Hs > 2.5m riser pull-in limit; IBTrACS/ERA5 South Atlantic winter swell window' },
        { code: 'SLT', name: 'Riser Balcony Hard-Piping Tie-In, Subsea Hydrotest & N2/He Leak Test', dur: 12, crew: ['MODC', 2], res: [['FLO', 1], ['COM', 6]], qty: [14000, 'm3'], mats: [['N2HE', 1], ['BOLT', 6]], after: [['WOW', 'FS', 0]] },
        { code: 'DMB', name: 'Demobilise Subsea PLSV & Ocean Tow AHTS Spread', dur: 5, res: [['PLSV', 1], ['TUG', 1]], after: [['WOW', 'FS', 0]] },
        { code: 'MCO', name: 'Offshore Hook-Up Mechanical Completion Achieved', milestone: true, after: [['SLT']] },
      ],
    },
    {
      code: 'COM', name: '9. Offshore System Commissioning (S01-S08) & RFSU', risk: 'med',
      after: [['HUC-FLO', 'FS', 2]],
      steps: [
        { code: 'S01', name: 'Commission S01 Fire & Gas Detection and Integrated ESD Shutdown', dur: 10, res: [['COM', 6], ['EIT', 8], ['FLO', 1]] },
        { code: 'S02', name: 'Commission S02 Main GTG Dual-Fuel Switchover & 33kV Distribution', dur: 10, res: [['COM', 5], ['EIT', 8], ['VEN', 3], ['FLO', 1]], after: [['S01', 'SS', 4]] },
        { code: 'S03', name: 'Commission S03 Instrument Air, Nitrogen Generation & Diesel Utilities', dur: 8, res: [['COM', 4], ['PIP', 4], ['FLO', 1]], after: [['S02', 'SS', 3]] },
        { code: 'S04', name: 'Commission S04 Seawater Lift, Cooling Medium & Firewater Ring-Main', dur: 9, res: [['COM', 4], ['PIP', 6], ['FLO', 1]], after: [['S03', 'FS', 0]] },
        { code: 'S05', name: 'Commission S05 HP/LP Flare Pilot Ignition & Closed-Drain Purge', dur: 8, res: [['COM', 5], ['EIT', 4], ['FLO', 1]], after: [['S04', 'FS', 0], ['HUC-MCO', 'FS', 0]] },
        { code: 'S06', name: 'Commission S06 HP/IP/LP Crude Separation & Electrostatic Coalescers', dur: 12, res: [['COM', 6], ['PIP', 6], ['FLO', 1]], qty: [18000, 'm3'], mats: [['N2HE', 1]], after: [['S05', 'FS', 0]], risk: 'high' },
        { code: 'S07', name: 'Commission S07 CO2 Membrane, Main Gas Compressors & Reinjection', dur: 14, res: [['COM', 6], ['VEN', 4], ['EIT', 6], ['FLO', 1]], after: [['S06', 'SS', 5]], risk: 'high' },
        { code: 'S08', name: 'Commission S08 SRU Deaeration, HP Water Injection & Subsea HPU', dur: 11, res: [['COM', 5], ['VEN', 2], ['EIT', 6], ['FLO', 1]], after: [['S06', 'SS', 6]] },
        { code: 'RFSU', name: 'Pre-Start-Up Safety Review (PSSR), Regulatory Clearance & RFSU', milestone: true, after: [['S06'], ['S07'], ['S08']] },
      ],
    },
    {
      code: 'FOA', name: '10. First Oil, Ramp-Up, Offloading & Final Acceptance (PAC)', risk: 'high',
      after: [['COM-RFSU', 'FS', 0]],
      steps: [
        { code: 'WOP', name: 'Open First Pre-Salt Producer Well, Choke Bean-Up & Live Hydrocarbon In', dur: 5, res: [['COM', 8], ['EIT', 6], ['PIP', 6], ['FLO', 1]], risk: 'high' },
        { code: 'FOIL', name: 'FIRST OIL ACHIEVED — Commercial Hydrocarbon Stabilised to Storage', milestone: true, after: [['WOP']] },
        { code: 'RMP', name: 'Multi-Well Ramp-Up, Gas Reinjection Commissioning & Zero-Routine-Flare', dur: 16, res: [['COM', 8], ['VEN', 4], ['EIT', 6]], fix: 1850000, after: [['FOIL']] },
        { code: 'OFL', name: 'Maiden DP Shuttle Tanker Tandem Hook-Up & 500k bbl Fiscal Offloading', dur: 4, res: [['COM', 4], ['TUG', 1]], after: [['RMP', 'SS', 10]] },
        { code: 'TST', name: '72-Hour Full-Rate Reliability & Guarantee Test (180,000 bopd) + Flotel Demob', dur: 6, res: [['COM', 8], ['ENG', 6], ['FLO', 1]], after: [['RMP'], ['OFL']] },
        { code: 'PAC', name: 'Digital Twin As-Built Handover & Provisional Acceptance Certificate (PAC)', milestone: true, after: [['TST'], ['HUC-DMB']] },
      ],
    },
  ],
  ties: [
    ['ENG-MWS', 'INT-MOB', 'FS', 0],
    ['LLI-GTG', 'FAB-M06-PIP', 'FS', 0],
    ['LLI-CMP', 'FAB-M02-PIP', 'FS', 0],
    ['LLI-SRU', 'FAB-M04-PIP', 'FS', 0],
    ['LLI-SRU', 'FAB-M05-PIP', 'FS', 0],
    ['LLI-ICSS', 'FAB-M07-EIC', 'FS', 0],
    ['LLI-FAT', 'INT-GTG', 'FS', 0],
    ['FAB-M01-LDT', 'INT-LFT', 'SS', 2],
    ['FAB-M05-LDT', 'INT-LFT', 'SS', 10],
    ['FAB-M10-LDT', 'INT-LFT', 'FF', 2],
  ],
};

function forward(acts: ExpandedActivity[], links: ExpandedLink[], dur: (a: ExpandedActivity) => number, fixed?: ((a: ExpandedActivity) => { es: number; ef: number } | null) | null, from = 0): Map<string, { es: number; ef: number }> {
  const pred = new Map<string, ExpandedLink[]>(acts.map((a) => [a.code, []]));
  for (const l of links) pred.get(l.s)!.push(l);
  const out = new Map<string, { es: number; ef: number }>(), state = new Map<string, number>(), order: string[] = [];
  const visit = (c: string): void => {
    if (state.get(c) === 2) return;
    if (state.get(c) === 1) throw new Error('fpso demo: logic loop at ' + c);
    state.set(c, 1);
    for (const l of pred.get(c)!) visit(l.p);
    state.set(c, 2);
    order.push(c);
  };
  for (const a of acts) visit(a.code);
  const byCode = new Map(acts.map((a) => [a.code, a]));
  for (const c of order) {
    const a = byCode.get(c)!, f = fixed && fixed(a);
    if (f) { out.set(c, f); continue; }
    const d = dur(a);
    let es = from;
    for (const l of pred.get(c)!) {
      const p = out.get(l.p)!;
      if (l.type === 'SS') es = Math.max(es, p.es + l.lag);
      else if (l.type === 'FF') es = Math.max(es, p.ef + l.lag - d);
      else if (l.type === 'SF') es = Math.max(es, p.es + l.lag - d);
      else es = Math.max(es, p.ef + l.lag);
    }
    out.set(c, { es, ef: es + d });
  }
  return out;
}

function calendarOf(spec: IndustrySpec): { hpd: number; shifts: [number, number][]; days: Set<number>; startOf: (k: number) => number; endOf: (k: number) => number; iso: (k: number) => string } {
  const c = spec.calendar, days = new Set(c.days), shifts: [number, number][] = c.shifts.map(([s, f]) => [hmSec(s), hmSec(f)]);
  const hpd = shifts.reduce((t, [s, f]) => t + (f - s) / 3600, 0);
  const holidays = new Set((spec.holidays || []).map((h) => h[0]));
  const d0 = Date.parse(spec.start + 'T00:00:00Z') / 1000, list: number[] = [];
  for (let t = d0; list.length < 5000; t += 86400) {
    const d = new Date(t * 1000);
    if (days.has(d.getUTCDay()) && !holidays.has(d.toISOString().slice(0, 10))) list.push(t);
  }
  const day = (k: number): number => list[Math.max(0, Math.min(list.length - 1, k))];
  return {
    hpd, shifts, days,
    startOf: (k) => day(k) + shifts[0][0],
    endOf: (k) => day(k) + shifts[shifts.length - 1][1],
    iso: (k) => new Date(day(k) * 1000).toISOString().slice(0, 10),
  };
}

const STD_COSTS: [string, string][] = [
  ['lbc', 'Direct Engineering & Yard/Offshore Labour'],
  ['mcc', 'Marine Vessels, Heavy-Lift & Yard Plant'],
  ['mtc', 'Bulk Steel, Super-Duplex, Mooring & Fuel Materials'],
  ['sbc', 'Long-Lead Rotating Equipment & Specialist Subcontracts'],
  ['inc', 'Project Management & Indirect Overhead (8%)'],
  ['cnc', 'EPCIC Lump-Sum Contract Revenue (114%)'],
  ['fin', 'Milestone Progress Payment & Project Financing'],
];
const KIND_COST: Record<string, string> = { Labour: 'lbc', Equipment: 'mcc', Subcontract: 'sbc' };

const WORK_LOC_BY_AREA: Record<string, string> = {
  ENG: 'Engineering Office',
  LLI: 'Global OEM Shops',
  HUL: 'Drydock & Hull Yard',
  FAB: 'Module Fab Yard',
  INT: 'Integration Quay',
  TOW: 'Ocean Tow Route',
  MOR: 'Deepwater Field',
  HUC: 'Deepwater Field',
  COM: 'Deepwater Field',
  FOA: 'Deepwater Field',
};

function locationIndexOf(a: ExpandedActivity): [number, number, number, string] {
  if (a.area === 'FAB' && a.unit) {
    const n = Number(String(a.unit).replace(/\D/g, '')) || 1;
    return [n * 100, (n + 1) * 100, MODULE_TONNES[n - 1] || 1800, `MOD-${a.unit}`];
  }
  if (a.area === 'COM' && /^S0\d$/.test(a.step)) {
    const n = Number(a.step.slice(1)) || 1;
    const sysLabel = (COMM_SYSTEMS[n - 1] || a.step).split(' ')[0];
    return [1000 + n * 100, 1000 + (n + 1) * 100, 0, sysLabel];
  }
  const areaIdx = Math.max(0, FPSO_SPEC.areas.findIndex((x) => x.code === a.area));
  return [areaIdx * 100, (areaIdx + 1) * 100, a.area === 'HUL' ? 4200 : 0, `SYS-${a.area}`];
}

function fpsoModes(spec: IndustrySpec): Array<{ Code: string; Name: string; Source: string }> {
  const cols = (list: [string, number][]): string => list.map(([f, w]) => f + ' ' + w + ' -1').join(' ') + ' ';
  const diag = (name: string, series: string[], objName: string): string =>
    `      <Diag>\n        <Style>200</Style>\n        <Height>110</Height>\n        <ObjName>${objName}</ObjName>\n        <Name>${name}</Name>\n        <GraphsNum>${series.length}</GraphsNum>\n` +
    series.map((s) => `        <Graph>\n          <Source>${s}</Source>\n        </Graph>\n`).join('') +
    '      </Diag>\n';
  const src = (columns: [string, number][], diags: string[], filter = '', sort = ''): string =>
    `<ConfName></ConfName>\n<Project>\n  <GantAct>\n    <Columns2>${cols(columns)}</Columns2>\n    <RowLines>1</RowLines>\n    <Filter>${filter}</Filter>\n    <Sort>${sort}</Sort>\n    <ScaleUnit>6497</ScaleUnit>\n    <Diags>\n      <DiagsNum>${diags.length}</DiagsNum>\n${diags.join('')}    </Diags>\n  </GantAct>\n</Project>\n`;
  const root = `Phase "${spec.name}" (Code: ${spec.code})`;
  const base: [string, number][] = [['Level', 16], ['Code', 85], ['Name', 280], ['DurPlanD', 42], ['Start', 72], ['Fin', 72]];
  return [
    { Code: 'M010', Name: 'Mode 010 - EPCIC Master Schedule Overview', Source: src([...base, ['TargetStart', 72], ['TargetFin', 72], ['Reserv', 42]], [diag('Total EPCIC Cost', ['P Field:CostTotal,Color:16711808,Name:Total Cost'], root)]) },
    { Code: 'M020', Name: 'Mode 020 - First Oil & PAC Critical Path', Source: src([...base, ['f_Critical', 30], ['ReservD', 42], ['f_FreeReservD', 42]], [], 'ReservD<=0', 'Start') },
    { Code: 'M030', Name: 'Mode 030 - Period Progress & Actuals Archive', Source: src([...base, ['FactStart', 72], ['FactFin', 72], ['DurFact', 50], ['VolFact', 60], ['VolPlan', 60], ['Unit', 32]], [diag('Workload Executed', ['P Field:WorkLoadSum,Color:32768,Name:Work load'], root)], 'FactStart>0') },
    { Code: 'M040', Name: 'Mode 040 - Earned Value & Cost Centres (EVA)', Source: src([...base, ['CostPlan', 85], ['CostFact', 85], ['CostTotal', 85], ['BCWS', 72], ['BCWP', 72], ['ACWP', 72], ['CPI', 42], ['SPI', 42]], [diag('Direct & Marine Expenses', ['P CenterCost:CC3,Color:255,Name:Topside Fab,Inc:Y,WithPlan:Y,WithFact:Y'], root)]) },
    { Code: 'M050', Name: 'Mode 050 - Offshore Marine Spread & Flotel POB', Source: src([...base, ['f_Resources', 175], ['WorkLoadPlan', 60]], [diag('PLSV & Flotel Utilisation', ['P Resource:PLSV,Field:Number,Color:8421376,Name:Subsea PLSV', 'P Resource:FLO,Field:Number,Color:33023,Name:DP3 Flotel'], root)]) },
    { Code: 'M060', Name: 'Mode 060 - Super-Duplex, Steel & MGO Stock (F59)', Source: src([...base, ['VolPlan', 60], ['Unit', 34]], [diag('Super-Duplex Piping', ['P Material:SDSS,Color:4227327,Name:Super-Duplex Piping,SpendType:E'], root)]) },
    { Code: 'M070', Name: 'Mode 070 - Quantitative Monte Carlo & Risk Tornado', Source: src([...base, ['ProbTerm', 42], ['ContFin', 72], ['DurProbD', 50], ['f_CritIndex', 42]], [diag('Expense vs Revenue Centres', ['P CenterCost:CC3,Color:255,Name:Topsides', 'P CenterCost:CC5,Color:65280,Name:Contract Revenue'], root)]) },
    { Code: 'M080', Name: 'Mode 080 - FID Baseline Variance & Float Erosion', Source: src([...base, ['TargetStart', 72], ['TargetFin', 72], ['rReserv', 42], ['rReservFin', 42]], [diag('Forecast vs Baseline Cost', ['P Field:CostTotal,Color:16711808,Name:Total Cost,BaseType:Y'], root)]) },
    { Code: 'M090', Name: 'Mode 090 - Time x Location - Modules M01..M10 & Systems (LOB)', Source: src([...base, ['TC_START', 60], ['TC_FINISH', 60], ['DISC', 80]], [diag('Milestone Financing & Cash Flow', ['P CenterCost:CC5,Color:65280,Name:Contract & Milestone Tranches'], root)]) },
    { Code: 'M100', Name: 'Mode 100 - Topside Module Weight & Quay Lift Sequence', Source: src([...base, ['WEIGHT_T', 65], ['WORK_LOC', 110], ['SYS_CODE', 75]], [], '', 'Start') },
    { Code: 'M110', Name: 'Mode 110 - Offshore Commissioning Subsystems S01..S08', Source: src([...base, ['SYS_CODE', 75], ['RISK_CLS', 65], ['BOQ_REF', 95]], [], '', 'Start') },
    { Code: 'M120', Name: 'Mode 120 - Executive Milestone Gate Tracker', Source: src([...base, ['TargetFin', 72], ['ReservD', 42]], [], 'DurPlanD=0', 'Start') },
  ];
}

export function buildFpsoSpiderRevision(opts: FpsoBuildOptions = {}): FpsoBuildResult {
  const version = opts.version === undefined ? 5 : Number(opts.version);
  if (!Number.isInteger(version) || version < 1 || version > 6) {
    return { ok: false, code: 'BAD_VERSION', error: 'version must be an integer between 1 and 6' };
  }
  const scenario = opts.scenario || 'base';
  if (!['base', 'opt', 'exp', 'pes'].includes(scenario)) {
    return { ok: false, code: 'BAD_SCENARIO', error: 'scenario must be base | opt | exp | pes' };
  }
  const spec = FPSO_SPEC;
  const seed = `${spec.id}#${opts.seed ?? 1}`;
  const { acts, links, wbs } = expandSpec(spec);
  const cal = calendarOf(spec), hpd = cal.hpd;
  const materialsAll: IndustryMaterialSpec[] = [...spec.materials, { code: 'DSL', name: 'Yard & Generator Diesel Fuel', unit: 'l', price: 1.38 }];
  const resBy = new Map(spec.resources.map((r) => [r.code, r]));
  const matBy = new Map(materialsAll.map((m) => [m.code, m]));
  const crewBy = new Map((spec.crews || []).map((c) => [c.code, c]));
  const poolBy = new Map((spec.pools || []).map((p) => [p.code, p]));
  const sIdx = ({ opt: 0, exp: 1, pes: 2 } as Record<string, number>)[scenario] ?? 0;
  const costFactor = scenario === 'base' ? 1 : [0.95, 1.04, 1.16][sIdx];
  const fuelOf = (r: IndustryResourceSpec): number => (r.kind === 'Equipment' ? r.fuel ?? 120 : 0);

  const booked = (a: ExpandedActivity): [string, number][] => {
    const out = new Map<string, number>();
    const addR = (c: string, n: number): void => { out.set(c, (out.get(c) || 0) + n); };
    for (const [c, n] of a.res) addR(c, n);
    if (a.crew) { const cr = crewBy.get(a.crew[0])!; for (const [c, n] of cr.members) addR(c, n * a.crew[1]); }
    if (a.pool) { const pl = poolBy.get(a.pool[0])!; addR(pl.members[0], a.pool[1]); }
    return [...out];
  };

  const base = forward(acts, links, (a) => a.dur);
  const baseFinish = Math.max(...[...base.values()].map((x) => x.ef));
  const factor = new Map(acts.map((a) => {
    const [lo, hi] = spec.perf[a.risk] || [0.96, 1.12];
    return [a.code, lo + (hi - lo) * draw(seed, 'perf|' + a.code)];
  }));
  const cfactor = new Map(acts.map((a) => [a.code, 0.97 + 0.16 * draw(seed, 'cost|' + a.code)]));
  const actDur = (a: ExpandedActivity): number => (a.milestone ? 0 : Math.max(1, Math.round(a.dur * factor.get(a.code)!)));
  const built = forward(acts, links, actDur);
  const asBuiltFinish = Math.max(...[...built.values()].map((x) => x.ef));

  const dds = FPSO_UPDATES.map((u) => (u.ver === 6 ? asBuiltFinish + 2 : Math.round(u.frac * baseFinish)));
  const dd = dds[version - 1];
  const scen = (a: ExpandedActivity): number => (scenario === 'base' ? 1 : spec.risk[a.risk][sIdx]);

  const st = new Map<string, { status: string; done: number; remain: number; b: { es: number; ef: number } }>();
  for (const a of acts) {
    const b = built.get(a.code)!, ad = b.ef - b.es;
    let status = 'planned', done = 0;
    if (a.milestone ? b.es <= dd && dd > 0 : b.ef <= dd) { status = 'complete'; done = 1; }
    else if (!a.milestone && b.es < dd) { status = 'active'; done = (dd - b.es) / ad; }
    const remain = status === 'complete' ? 0 : a.milestone ? 0 : Math.max(1, Math.round(a.dur * (1 - done) * scen(a)));
    st.set(a.code, { status, done, remain, b });
  }
  const fc = forward(acts, links, (a) => st.get(a.code)!.remain, (a) => {
    const s = st.get(a.code)!;
    if (s.status === 'complete') return { es: s.b.es, ef: s.b.ef };
    if (s.status === 'active') return { es: s.b.es, ef: dd + s.remain };
    return null;
  }, dd);

  const INDIRECT = 0.08, markup = spec.markup;
  const FORMULA: Record<string, string> = {
    inc: "('Cost:lbc' + 'Cost:mcc') * 8%",
    cnc: `('Cost:lbc' + 'Cost:mcc' + 'Cost:mtc' + 'Cost:sbc' + 'Cost:inc') * ${Math.round(markup * 100)}%`,
  };
  const costs = STD_COSTS.map(([Code, Name]) => ({
    Code, Name, Cost: Code === 'fin' ? '-1' : '1',
    ...(FORMULA[Code] ? { ByFormula: 'Yes', Formula: FORMULA[Code] } : {}),
  }));

  const perfRows: any[] = [], actFact = new Map<string, { cost: number; vol: number; hours: number; mat: number; fix: number }>(), asgFact = new Map<string, number>();
  const periods: [number, number, number][] = [];
  for (let v = 1; v < version; v++) periods.push([dds[v - 1], dds[v], v + 1]);
  const totalVol = (a: ExpandedActivity): number => (a.qty > 0 ? a.qty : a.milestone ? 0 : a.dur * hpd);

  for (const a of acts) {
    const s = st.get(a.code)!, b = s.b, ad = b.ef - b.es;
    if (s.status === 'planned') continue;
    for (const [p0, p1, ver] of periods) {
      const w0 = Math.max(b.es, p0);
      const w1 = a.milestone ? (b.es >= p0 && b.es <= p1 ? b.es : -1) : Math.min(b.ef, p1);
      if (a.milestone) {
        if (w1 < 0) continue;
        perfRows.push({
          f_InputTime: fmtTime(cal.endOf(Math.max(0, p1 - 1))),
          Start: fmtTime(cal.startOf(w1)),
          Fin: fmtTime(cal.startOf(w1)),
          Vol: '0', Dur: '0', Type: a.code, OperCode: a.code, OperName: a.name, _ver: ver,
        });
        continue;
      }
      if (w1 <= w0) continue;
      const days = w1 - w0, frac = days / ad, vol = totalVol(a) * frac;
      const bookings = booked(a), cf = cfactor.get(a.code)!;
      const asgCost = bookings.map(([c, n]) => n * hpd * resBy.get(c)!.rate * days * cf);
      const matCost = a.mats.reduce((t, [m, per]) => t + per * vol * matBy.get(m)!.price, 0);
      const fixCost = a.fix * frac * cf;
      const tot = asgCost.reduce((t, x) => t + x, 0) + matCost + fixCost;
      const row = {
        f_InputTime: fmtTime(cal.endOf(Math.max(0, p1 - 1)) - 3600),
        Start: fmtTime(cal.startOf(w0)),
        Fin: fmtTime(cal.endOf(Math.max(0, w1 - 1))),
        Vol: fmtNum(vol), Dur: fmtNum(days * hpd), NumDaysFact: String(days),
        WorkLoadFact: fmtNum(bookings.reduce((t, [, n]) => t + n * days * hpd, 0)),
        CostFact: fmtNum(tot), Type: a.code, OperCode: a.code, OperName: a.name, _ver: ver,
      };
      perfRows.push(row);
      const af = actFact.get(a.code) || { cost: 0, vol: 0, hours: 0, mat: 0, fix: 0 };
      af.cost += tot; af.vol += vol; af.hours += days * hpd; af.mat += matCost; af.fix += fixCost;
      actFact.set(a.code, af);
      bookings.forEach(([c, n], i) => {
        perfRows.push({
          f_InputTime: row.f_InputTime, Start: row.Start, Fin: row.Fin,
          Vol: fmtNum(vol), Dur: fmtNum(days * hpd), NumDaysFact: String(days),
          Load: '100', Number: fmtNum(n), CostFact: fmtNum(asgCost[i]),
          OperCode: a.code, OperName: a.name, ResCode: c, ResName: resBy.get(c)!.name, _ver: ver,
        });
        const k = a.code + '|' + c;
        asgFact.set(k, (asgFact.get(k) || 0) + asgCost[i]);
      });
    }
  }
  perfRows.sort((x, y) => x._ver - y._ver);
  for (const r of perfRows) delete r._ver;

  const actRows: any[] = [], actCosts: any[] = [], actMats: any[] = [], assigns: any[] = [], asgCosts: any[] = [], asgMats: any[] = [], teams: any[] = [], teamCosts: any[] = [], ufv: any[] = [];
  const perfBy = new Map<string, any[]>();
  for (const r of perfRows) if (!r.ResCode) { let arr = perfBy.get(r.OperCode); if (!arr) { arr = []; perfBy.set(r.OperCode, arr); } arr.push(r); }
  const parseT = (s: string): number => {
    const m = /(\d\d)\/(\d\d)\/(\d\d)\s+(\d\d):(\d\d):(\d\d)/.exec(s)!;
    return Date.UTC(2000 + +m[3], +m[1] - 1, +m[2], +m[4], +m[5], +m[6]) / 1000;
  };

  acts.forEach((a, aIdx) => {
    const s = st.get(a.code)!, bl = base.get(a.code)!, af = actFact.get(a.code), bookings = booked(a);
    const remVol = s.status === 'complete' ? 0 : totalVol(a) * (1 - s.done);
    const rate = costFactor;
    const remAsg = bookings.map(([c, n]) => n * hpd * resBy.get(c)!.rate * s.remain * rate);
    const remMat = a.mats.map(([m, per]) => per * remVol * matBy.get(m)!.price * rate);
    const remFix = a.fix * (1 - s.done) * rate;
    const isOffshore = ['TOW', 'MOR', 'HUC', 'COM', 'FOA'].includes(a.area);
    const isEng = a.area === 'ENG';
    const calCode = isOffshore ? '2' : isEng ? '3' : '1';
    const row: Record<string, any> = {
      Code: a.code, Name: a.name, Calen: calCode,
      DPH: a.milestone ? 'Milestone' : 'Duration',
      Alap: a.alap ? 'ALAP' : 'ASAP',
      ...(a.risk === 'high' && !a.milestone && a.dur >= 6 ? { Split: 'Yes' } : {}),
      Type: a.code,
    };
    if (a.notes) row.Notes = a.notes;
    if (!a.milestone) {
      row.DurPlanD = fmtNum(s.remain);
      row.DurPlan = fmtNum(s.remain * hpd);
      row.VolPlan = fmtNum(remVol);
      row.Unit = a.uom || 'h';
    }
    const planCost = remAsg.reduce((t, x) => t + x, 0) + remMat.reduce((t, x) => t + x, 0) + remFix;
    if (planCost > 0) row.CostPlan = fmtNum(planCost);
    if (af) { row.CostFact = fmtNum(af.cost); row.NumDaysFact = fmtNum(af.hours / hpd); }
    row.CostTotal = fmtNum(planCost + (af ? af.cost : 0));
    row.TargetStart = fmtTime(cal.startOf(bl.es));
    row.TargetFin = fmtTime(a.milestone ? cal.startOf(bl.es) : cal.endOf(Math.max(0, bl.ef - 1)));
    const pr = perfBy.get(a.code) || [];
    if (pr.length) {
      row.FactStart = fmtTime(Math.min(...pr.map((r) => parseT(r.Start))));
      row.DurFact = fmtNum(pr.reduce((t, r) => t + Number(r.Dur), 0));
      row.VolFact = fmtNum(pr.reduce((t, r) => t + Number(r.Vol), 0));
      if (a.milestone) {
        row.FactFin = row.FactStart;
      } else if (!(Number(row.DurPlan) > 0 || Number(row.VolPlan) > 0)) {
        row.FactFin = fmtTime(Math.max(...pr.map((r) => parseT(r.Fin))));
        row.Start = row.FactStart;
        row.Fin = row.FactFin;
      }
    }
    actRows.push(row);

    const comp: Record<string, [number, number]> = {};
    bookings.forEach(([c], i) => {
      const k = KIND_COST[resBy.get(c)!.kind] || 'lbc';
      comp[k] = comp[k] || [0, 0];
      comp[k][0] += remAsg[i];
      comp[k][1] += asgFact.get(a.code + '|' + c) || 0;
    });
    if (a.mats.length) {
      comp.mtc = comp.mtc || [0, 0];
      comp.mtc[0] += remMat.reduce((t, x) => t + x, 0);
      comp.mtc[1] += af ? af.mat : 0;
    }
    if (a.fix) {
      comp.sbc = comp.sbc || [0, 0];
      comp.sbc[0] += remFix;
      comp.sbc[1] += af ? af.fix : 0;
    }
    const sumOf = (codes: string[], k: number): number => codes.reduce((t, c) => t + (comp[c] ? comp[c][k] : 0), 0);
    if (comp.lbc || comp.mcc) comp.inc = [sumOf(['lbc', 'mcc'], 0) * INDIRECT, sumOf(['lbc', 'mcc'], 1) * INDIRECT];
    if (Object.keys(comp).length) comp.cnc = [sumOf(['lbc', 'mcc', 'mtc', 'sbc', 'inc'], 0) * markup, sumOf(['lbc', 'mcc', 'mtc', 'sbc', 'inc'], 1) * markup];

    for (const [cc] of STD_COSTS) if (comp[cc]) {
      const r: Record<string, any> = { OperCode: a.code, CostCode: cc, Plan: fmtNum(comp[cc][0]) };
      if (comp[cc][1]) r.Fact = fmtNum(comp[cc][1]);
      r.Total = fmtNum(Number(r.Plan) + Number(r.Fact || 0));
      if (cc === 'sbc' && a.fix) r.Fix = fmtNum(a.fix * rate);
      actCosts.push(r);
      teamCosts.push({ OperCode: a.code, CostCode: cc, TeamCode: '1', Plan: r.Plan, ...(r.Fact ? { Fact: r.Fact } : {}), Total: r.Total });
    }
    for (const [m, per] of a.mats) {
      const planQty = per * remVol;
      const fq = af ? per * af.vol : 0;
      const r: Record<string, any> = {
        OperCode: a.code, MatCode: m, PerVolume: fmtNum(per),
        Fix: fmtNum(round2(planQty + fq)),
        Plan: fmtNum(planQty),
      };
      if (fq) r.Fact = fmtNum(fq);
      r.Total = fmtNum(planQty + fq);
      actMats.push(r);
    }
    teams.push({ OperCode: a.code, Code: '1', OperName: a.name, ...(planCost > 0 ? { CostPlan: row.CostPlan } : {}), ...(af ? { CostFact: row.CostFact } : {}) });

    const remMatSum = remMat.reduce((t, x) => t + x, 0);
    bookings.forEach(([c, n], i) => {
      const r = resBy.get(c)!, own = asgFact.get(a.code + '|' + c) || 0, lead = i === 0;
      const parts: Record<string, [number, number]> = { [KIND_COST[r.kind] || 'lbc']: [remAsg[i], own] };
      if (lead && a.mats.length) parts.mtc = [(parts.mtc || [0, 0])[0] + remMatSum, (parts.mtc || [0, 0])[1] + (af ? af.mat : 0)];
      if (lead && a.fix) parts.sbc = [(parts.sbc || [0, 0])[0] + remFix, (parts.sbc || [0, 0])[1] + (af ? af.fix : 0)];
      let plan = 0, fact = 0;
      for (const [cc] of STD_COSTS) if (parts[cc]) {
        const [pl, fa] = parts[cc], cr: Record<string, any> = { OperCode: a.code, CostCode: cc, ResCode: c, Plan: fmtNum(pl) };
        if (fa) cr.Fact = fmtNum(fa);
        cr.Total = fmtNum(pl + fa); plan += pl; fact += fa;
        asgCosts.push(cr);
      }
      const varLoad = !lead && bookings.length > 1;
      const asg: Record<string, any> = {
        OperCode: a.code, ResCode: c, OperName: a.name, ResName: r.name,
        Number: fmtNum(n), NumPlan: fmtNum(n), Load: varLoad ? '80' : '100',
        Variable: varLoad ? 'Yes' : 'No', TeamCode: '1',
        CostPlan: fmtNum(plan), CostTotal: fmtNum(plan + fact),
      };
      if (fact) asg.CostFact = fmtNum(fact);
      assigns.push(asg);
      if (lead) for (const [m, per] of a.mats) {
        const mr: Record<string, any> = { OperCode: a.code, MatCode: m, ResCode: c, PerVolume: fmtNum(per), Plan: fmtNum(per * remVol) };
        const fq = af ? per * af.vol : 0;
        if (fq) mr.Fact = fmtNum(fq);
        mr.Total = fmtNum(Number(mr.Plan) + fq);
        asgMats.push(mr);
      }
    });

    // 10 User-Defined Fields matching MeuPredio's 10 UDFs
    const [locS, locF, wtT, sysCode] = locationIndexOf(a);
    const riskLabel = a.risk === 'high' ? 'High' : a.risk === 'low' ? 'Low' : 'Medium';
    const workLoc = WORK_LOC_BY_AREA[a.area] || 'Deepwater Field';
    const modIdx = a.unit ? Number(String(a.unit).replace(/\D/g, '')) || 0 : 0;
    ufv.push(
      { Code: 'MOD_IDX', ObjCode: a.code, Value: String(modIdx), Total: String(modIdx), ObjType: 'O' },
      { Code: 'SEQ_RANK', ObjCode: a.code, Value: String(aIdx + 1), Total: String(aIdx + 1), ObjType: 'O' },
      { Code: 'TC_START', ObjCode: a.code, Value: String(locS), Total: String(locS), ObjType: 'O' },
      { Code: 'TC_FINISH', ObjCode: a.code, Value: String(locF), Total: String(locF), ObjType: 'O' },
      { Code: 'DISC', ObjCode: a.code, Value: a.area, Total: a.area, ObjType: 'O' },
      { Code: 'RISK_CLS', ObjCode: a.code, Value: riskLabel, Total: riskLabel, ObjType: 'O' },
      { Code: 'BOQ_REF', ObjCode: a.code, Value: `EPCIC-${a.code}`, Total: `EPCIC-${a.code}`, ObjType: 'O' },
      { Code: 'WEIGHT_T', ObjCode: a.code, Value: String(wtT), Total: String(wtT), ObjType: 'O' },
      { Code: 'SYS_CODE', ObjCode: a.code, Value: sysCode, Total: sysCode, ObjType: 'O' },
      { Code: 'WORK_LOC', ObjCode: a.code, Value: workLoc, Total: workLoc, ObjType: 'O' },
    );
  });

  // 8 Milestone Financing Tranches (F64) matching MeuPredio's 8 tranches
  const FIN_MILESTONES: [string, number][] = [
    ['ENG-NTP', 0.10],
    ['HUL-CUT', 0.12],
    ['LLI-FAT', 0.14],
    ['HUL-UND', 0.12],
    ['FAB-M10-LDT', 0.14],
    ['INT-SAC', 0.14],
    ['HUC-MCO', 0.12],
    ['FOA-PAC', 0.12],
  ];
  const totalContract = actCosts.filter((r) => r.CostCode === 'cnc').reduce((t, r) => t + Number(r.Total || 0), 0);
  for (const [mCode, share] of FIN_MILESTONES) {
    const amt = Math.max(500000, Math.round((totalContract || 250000000) * share));
    actCosts.push({ OperCode: mCode, CostCode: 'fin', Fix: fmtNum(amt), Plan: fmtNum(-amt), Total: fmtNum(-amt) });
  }

  // Initial material warehouse / shore-base stock supply (negative Fix)
  const firstWork = acts.find((a) => !a.milestone);
  if (firstWork) {
    for (const m of materialsAll) {
      const initStock = m.code === 'MGO' || m.code === 'DSL' ? '-1500000' : m.code === 'HVFO' ? '-60000' : '-2500';
      actMats.push({ OperCode: firstWork.code, MatCode: m.code, Fix: initStock, Plan: initStock, Total: initStock });
    }
  }

  const asgMults: any[] = [], asgSkills: any[] = [];
  const memberCost = (a: ExpandedActivity, codes: string[]): Record<string, string> => {
    const m = assigns.filter((x) => x.OperCode === a.code && codes.includes(x.ResCode));
    const sum = (f: string) => m.reduce((t, x) => t + Number(x[f] || 0), 0);
    const o: Record<string, string> = { CostPlan: fmtNum(sum('CostPlan')), CostTotal: fmtNum(sum('CostTotal')) };
    if (sum('CostFact')) o.CostFact = fmtNum(sum('CostFact'));
    return o;
  };
  for (const a of acts) {
    if (a.crew) asgMults.push({ Code: a.crew[0], Number: fmtNum(a.crew[1]), NumPlan: fmtNum(a.crew[1]), Load: '100', NumberMin: '1', OperCode: a.code, OperName: a.name, TeamCode: '1', ...memberCost(a, crewBy.get(a.crew[0])!.members.map(([c]) => c)) });
    if (a.pool) asgSkills.push({ Code: a.pool[0], Number: fmtNum(a.pool[1]), Load: '100', OperCode: a.code, OperName: a.name, TeamCode: '1', ...memberCost(a, [poolBy.get(a.pool[0])!.members[0]]) });
  }

  const resRows = spec.resources.map((r) => ({
    Code: r.code, Name: r.name, Calen: ['SHL', 'TUG', 'PLSV', 'FLO', 'COM'].includes(r.code) ? '2' : '1',
    Number: fmtNum(r.number), NumPlan: fmtNum(r.number), Type: r.kind.slice(0, 3).toUpperCase(),
  }));
  const resCosts: any[] = [];
  for (const r of spec.resources) {
    let plan = 0, fact = 0;
    for (const x of assigns) if (x.ResCode === r.code) { plan += Number(x.CostPlan); fact += Number(x.CostFact || 0); }
    const row: Record<string, any> = { ResCode: r.code, CostCode: KIND_COST[r.kind] || 'lbc', Plan: fmtNum(plan), Hour: fmtNum(r.rate * costFactor) };
    if (fact) row.Fact = fmtNum(fact);
    row.Total = fmtNum(plan + fact);
    resCosts.push(row);
  }
  const resMats: any[] = [];
  for (const r of spec.resources) {
    const f = fuelOf(r);
    if (!f) continue;
    let plan = 0, fact = 0;
    for (const a of acts) {
      const found = booked(a).find(([c]) => c === r.code);
      const n = found ? found[1] : 0;
      if (!n) continue;
      const x = st.get(a.code)!, af = actFact.get(a.code);
      plan += n * f * hpd * x.remain;
      if (af) fact += n * f * af.hours;
    }
    const row: Record<string, any> = { ResCode: r.code, MatCode: 'DSL', Hour: fmtNum(f), HourPes: fmtNum(f), HourExp: fmtNum(f), HourOpt: fmtNum(f), Plan: fmtNum(plan) };
    if (fact) row.Fact = fmtNum(fact);
    row.Total = fmtNum(Number(row.Plan) + Number(row.Fact || 0));
    resMats.push(row);
  }

  const matRows = materialsAll.map((m) => ({ Code: m.code, Name: m.name, Unit: m.unit }));
  const pr3 = [0.96, 1.05, 1.18];
  const matCosts = materialsAll.map((m) => ({
    MatCode: m.code, CostCode: 'mtc',
    Fix: fmtNum(m.price * costFactor),
    FixPes: fmtNum(m.price * pr3[2]),
    FixExp: fmtNum(m.price * pr3[1]),
    FixOpt: fmtNum(m.price * pr3[0]),
  }));
  const crews = spec.crews.map((c) => ({
    Code: c.code, Name: c.name,
    ContentCodes: c.members.map(([r, n]) => n + ' ' + r + ' R 100 ').join('|'),
    ContentNames: c.members.map(([r]) => resBy.get(r)!.name).join('|'),
  }));
  const crewCont = spec.crews.flatMap((c) => c.members.map(([r, n]) => ({ ResMultCode: c.code, ResCode: r, Number: String(n), ObjType: 'R', Load: '100' })));
  const pools = spec.pools.map((p) => ({
    Code: p.code, Name: p.name,
    ContentCodes: p.members.map((r) => 'R ' + r + '  100 ').join('|'),
    ContentNames: p.members.map((r) => resBy.get(r)!.name).join('|'),
  }));
  const poolCont = spec.pools.flatMap((p) => p.members.map((r) => ({ ResPoolCode: p.code, ResCode: r, ObjType: 'R', Load: '100' })));

  // 5 Cost Centres (F58) matching MeuPredio's 5 Cost Centres
  const costCenters = [
    { Code: 'CC1', Name: 'Engineering, Class, MWS & Project Management', IncSpend: 'Yes', IncProf: 'No' },
    { Code: 'CC2', Name: 'MPF Hull Drydock & Marine Systems', IncSpend: 'Yes', IncProf: 'No' },
    { Code: 'CC3', Name: 'Topside Process Modules M01-M10 & LLIs', IncSpend: 'Yes', IncProf: 'No' },
    { Code: 'CC4', Name: 'Offshore Marine Spread, Mooring & SURF Hook-Up', IncSpend: 'Yes', IncProf: 'No' },
    { Code: 'CC5', Name: 'EPCIC Contract Revenue & Milestone Billing', IncSpend: 'No', IncProf: 'Yes' },
  ];
  const costCentersCont = [
    { CentCode: 'CC1', ObjCode: 'inc', ObjType: 'C' },
    { CentCode: 'CC1', ObjCode: 'ENG', ObjType: 'R' },
    { CentCode: 'CC2', ObjCode: 'DH36', ObjType: 'M' },
    { CentCode: 'CC2', ObjCode: 'COAT', ObjType: 'M' },
    { CentCode: 'CC3', ObjCode: 'lbc', ObjType: 'C' },
    { CentCode: 'CC3', ObjCode: 'mtc', ObjType: 'C' },
    { CentCode: 'CC3', ObjCode: 'sbc', ObjType: 'C' },
    { CentCode: 'CC3', ObjCode: 'S355', ObjType: 'M' },
    { CentCode: 'CC3', ObjCode: 'SDSS', ObjType: 'M' },
    { CentCode: 'CC3', ObjCode: 'HVFO', ObjType: 'M' },
    { CentCode: 'CC4', ObjCode: 'mcc', ObjType: 'C' },
    { CentCode: 'CC4', ObjCode: 'TORP', ObjType: 'M' },
    { CentCode: 'CC4', ObjCode: 'POLY', ObjType: 'M' },
    { CentCode: 'CC4', ObjCode: 'FLEX', ObjType: 'M' },
    { CentCode: 'CC4', ObjCode: 'MGO', ObjType: 'M' },
    { CentCode: 'CC5', ObjCode: 'cnc', ObjType: 'C' },
    { CentCode: 'CC5', ObjCode: 'fin', ObjType: 'C' },
  ];

  const kinds = [...new Set(spec.resources.map((r) => r.kind))];
  const resCenters = kinds.map((k, i) => ({ Code: String(i + 1), Name: k }));
  const resCentersCont = spec.resources.map((r) => ({ CentCode: String(kinds.indexOf(r.kind) + 1), ObjCode: r.code }));

  const wbsCont = wbs.map((n) => ({ StructCode: 'struct_main', Code: n.code, Name: n.name, Level: String(n.level), BSC: String(n.level - 1) }));
  const wbsObjects = wbs.flatMap((n) => n.acts.map((c) => ({ StructCode: 'struct_main', ObjCode: c, ParentCode: n.code })));
  const obsCont = [
    { StructCode: 'struct_main', Code: 'FPSO-ORG', Name: 'FPSO EPCIC Integrated Project Team', Level: '1', BSC: '0' },
    ...kinds.map((k, i) => ({ StructCode: 'struct_main', Code: 'OBS' + (i + 1), Name: k + ' Division', Level: '2', BSC: String(i + 1) })),
  ];
  const obsObjects = kinds.flatMap((k, i) => spec.resources.filter((r) => r.kind === k).map((r) => ({ StructCode: 'struct_main', ObjCode: r.code, ParentCode: 'OBS' + (i + 1) })));
  const mbsCont = [
    { StructCode: 'struct_main', Code: 'FPSO-MAT', Name: 'All FPSO Bulk, Subsea & Marine Materials', Level: '1', BSC: '0' },
    { StructCode: 'struct_main', Code: 'MBS-HULL', Name: 'Hull & Module Structural/Piping Bulks', Level: '2', BSC: '1' },
    { StructCode: 'struct_main', Code: 'MBS-SUB', Name: 'Subsea Mooring, Risers & Marine Bunkers', Level: '2', BSC: '2' },
  ];
  const mbsObjects = materialsAll.map((m) => ({
    StructCode: 'struct_main',
    ObjCode: m.code,
    ParentCode: ['TORP', 'POLY', 'FLEX', 'MGO', 'N2HE'].includes(m.code) ? 'MBS-SUB' : 'MBS-HULL',
  }));
  const rbsCont = [
    { StructCode: 'struct_main', Code: 'FPSO-RSK', Name: 'FPSO EPCIC Risk Breakdown Structure', Level: '1', BSC: '0' },
    { StructCode: 'struct_main', Code: 'RBS-LLI', Name: 'Long-Lead Rotating & Topsides Fab Risk', Level: '2', BSC: '1' },
    { StructCode: 'struct_main', Code: 'RBS-MAR', Name: 'South Atlantic Metocean, Tow & HUC Risk', Level: '2', BSC: '2' },
  ];
  const rbsObjects = acts.filter((a) => a.risk === 'high').map((a) => ({
    StructCode: 'struct_main',
    ObjCode: a.code,
    ParentCode: ['TOW', 'MOR', 'HUC', 'COM', 'FOA'].includes(a.area) ? 'RBS-MAR' : 'RBS-LLI',
  }));

  // 3 Calendars: Cal 1 (6d x 10h Yard), Cal 2 (7d x 24h Offshore Marine & HUC), Cal 3 (5d x 8h Engineering)
  const excepts = (spec.holidays || []).map(([d, nm], i) => {
    const t = Date.parse(d + 'T00:00:00Z') / 1000;
    return { Code: 'H' + pad(i + 1), Name: nm, Start: fmtTime(t), Fin: fmtTime(t + 86400) };
  });
  const swell1 = Date.parse('2026-06-18T00:00:00Z') / 1000;
  const swell2 = Date.parse('2026-07-22T00:00:00Z') / 1000;
  excepts.push(
    { Code: 'W01', Name: 'South Atlantic Winter Swell Window #1 (Hs > 3.5m)', Start: fmtTime(swell1), Fin: fmtTime(swell1 + 3 * 86400) },
    { Code: 'W02', Name: 'South Atlantic Winter Swell Window #2 (Hs > 3.0m)', Start: fmtTime(swell2), Fin: fmtTime(swell2 + 2 * 86400) },
  );
  const calendarsExcepts = [
    ...excepts.filter((e) => e.Code.startsWith('H')).map((e) => ({ Except: e.Code, Calen: '1' })),
    ...excepts.filter((e) => e.Code.startsWith('H')).map((e) => ({ Except: e.Code, Calen: '3' })),
    { Except: 'W01', Calen: '2' },
    { Except: 'W02', Calen: '2' },
  ];

  const days: any[] = [];
  for (const d of [1, 2, 3, 4, 5, 6]) {
    days.push({ WeekCode: '1', DayNumber: String(d + 1), Start: '7:00', Fin: '12:00' });
    days.push({ WeekCode: '1', DayNumber: String(d + 1), Start: '13:00', Fin: '18:00' });
  }
  for (const d of [1, 2, 3, 4, 5, 6, 0]) {
    days.push({ WeekCode: '2', DayNumber: String(d + 1), Start: '0:00', Fin: '12:00' });
    days.push({ WeekCode: '2', DayNumber: String(d + 1), Start: '12:00', Fin: '24:00' });
  }
  for (const d of [1, 2, 3, 4, 5]) {
    days.push({ WeekCode: '3', DayNumber: String(d + 1), Start: '8:00', Fin: '12:00' });
    days.push({ WeekCode: '3', DayNumber: String(d + 1), Start: '13:00', Fin: '17:00' });
  }

  const week1: Record<string, string> = { Code: '1', Name: spec.calendar.name, MeanWorkDay: '10', WorkDays: '6', WorkHours: '60' };
  for (const d of [1, 2, 3, 4, 5, 6]) { week1[WD[d]] = '10'; week1[WD[d] + 'Time'] = ' 7:00 - 12:00;  13:00 - 18:00; '; }
  const cal1: Record<string, string> = { Code: '1', Name: spec.calendar.name, MeanWorkDay: '10', WorkDays: '6', WorkHours: '60', WeekCode: '1', WeekName: week1.Name, Main: 'Main' };
  for (const d of [1, 2, 3, 4, 5, 6]) cal1[WD[d]] = '10';

  const week2: Record<string, string> = { Code: '2', Name: 'Offshore 24/7 Marine & HUC (2x12h)', MeanWorkDay: '24', WorkDays: '7', WorkHours: '168' };
  for (const d of [1, 2, 3, 4, 5, 6, 0]) { week2[WD[d]] = '24'; week2[WD[d] + 'Time'] = ' 0:00 - 12:00;  12:00 - 24:00; '; }
  const cal2: Record<string, string> = { Code: '2', Name: 'Offshore 24/7 Marine & HUC (Weather Window)', MeanWorkDay: '24', WorkDays: '7', WorkHours: '168', WeekCode: '2', WeekName: week2.Name };
  for (const d of [1, 2, 3, 4, 5, 6, 0]) cal2[WD[d]] = '24';

  const week3: Record<string, string> = { Code: '3', Name: 'Engineering & Office 5d x 8h', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40' };
  for (const d of [1, 2, 3, 4, 5]) { week3[WD[d]] = '8'; week3[WD[d] + 'Time'] = ' 8:00 - 12:00;  13:00 - 17:00; '; }
  const cal3: Record<string, string> = { Code: '3', Name: 'Engineering & Procurement 5d x 8h', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', WeekCode: '3', WeekName: week3.Name };
  for (const d of [1, 2, 3, 4, 5]) cal3[WD[d]] = '8';

  const userFields = [
    { Code: 'MOD_IDX', Name: 'Topside Module Number', Type: 'Numerical', f_DoMC: 'No', f_UseInRisk: 'No', f_UseInCompare: 'Yes', f_ChangeValuesInTables: 'Yes' },
    { Code: 'SEQ_RANK', Name: 'Execution Sequence Rank', Type: 'Numerical', f_DoMC: 'No', f_UseInRisk: 'No', f_UseInCompare: 'No', f_ChangeValuesInTables: 'No' },
    { Code: 'TC_START', Name: 'Location / Module Start', Type: 'Numerical', f_DoMC: 'No', f_UseInRisk: 'No', f_UseInCompare: 'Yes', f_ChangeValuesInTables: 'Yes' },
    { Code: 'TC_FINISH', Name: 'Location / Module Finish', Type: 'Numerical', f_DoMC: 'No', f_UseInRisk: 'No', f_UseInCompare: 'Yes', f_ChangeValuesInTables: 'Yes' },
    { Code: 'DISC', Name: 'EPCIC WBS Stage', Type: 'Enumerable', f_DoMC: 'No', f_UseInRisk: 'No', f_UseInCompare: 'Yes', f_ChangeValuesInTables: 'Yes' },
    { Code: 'RISK_CLS', Name: 'Quantitative Risk Class', Type: 'Enumerable', f_DoMC: 'Yes', f_UseInRisk: 'Yes', f_UseInCompare: 'Yes', f_ChangeValuesInTables: 'Yes' },
    { Code: 'BOQ_REF', Name: 'Contract Milestone / BOQ Ref', Type: 'Text', f_DoMC: 'No', f_UseInRisk: 'No', f_UseInCompare: 'Yes', f_ChangeValuesInTables: 'Yes' },
    { Code: 'WEIGHT_T', Name: 'Dry Structural Weight (t)', Type: 'Numerical', f_DoMC: 'No', f_UseInRisk: 'No', f_UseInCompare: 'Yes', f_ChangeValuesInTables: 'Yes' },
    { Code: 'SYS_CODE', Name: 'Module / Commissioning System ID', Type: 'Text', f_DoMC: 'No', f_UseInRisk: 'No', f_UseInCompare: 'Yes', f_ChangeValuesInTables: 'Yes' },
    { Code: 'WORK_LOC', Name: 'Execution Site / Location', Type: 'Enumerable', f_DoMC: 'No', f_UseInRisk: 'No', f_UseInCompare: 'Yes', f_ChangeValuesInTables: 'Yes' },
  ];
  const fieldsEnumerableValues = [
    ...spec.areas.map((ar) => ({ Code: 'DISC', Value: ar.code, ObjType: 'O' })),
    ...['Low', 'Medium', 'High'].map((v) => ({ Code: 'RISK_CLS', Value: v, ObjType: 'O' })),
    ...[...new Set(Object.values(WORK_LOC_BY_AREA))].map((v) => ({ Code: 'WORK_LOC', Value: v, ObjType: 'O' })),
  ];

  // Monte Carlo samples
  const mc: any[] = [], N = spec.mcRows, finishFc = Math.max(...[...fc.values()].map((x) => x.ef));
  const rnd = mulberry(hash32(`${seed}|mc|${version}|${scenario}`));
  const tri = (o: number, m: number, p: number): number => {
    const u = rnd(), c = (m - o) / (p - o || 1);
    return u < c ? o + Math.sqrt(u * (p - o) * (m - o)) : p - Math.sqrt((1 - u) * (p - o) * (p - m));
  };
  const remainOf = new Map(acts.map((a) => [a.code, st.get(a.code)!.remain / scen(a)]));
  for (let i = 0; i < N; i++) {
    const draws = new Map(acts.map((a) => {
      const r = remainOf.get(a.code)!, [o, m, p] = spec.risk[a.risk];
      return [a.code, r ? Math.max(0, Math.round(tri(r * o, r * m, r * p))) : 0];
    }));
    const sim = forward(acts, links, (a) => draws.get(a.code)!, (a) => {
      const s = st.get(a.code)!;
      return s.status === 'complete' ? { es: s.b.es, ef: s.b.ef } : s.status === 'active' ? { es: s.b.es, ef: dd + draws.get(a.code)! } : null;
    }, dd);
    const fin = Math.max(...[...sim.values()].map((x) => x.ef));
    mc.push({ ObjCode: spec.code, StructCode: 'struct_main', DurPlanD: fmtNum(Math.max(0, fin - dd)), DurFactD: fmtNum(dd), Start: fmtTime(cal.startOf(0)), Fin: fmtTime(cal.endOf(Math.max(0, fin - 1))) });
  }
  const trends = [
    ['A', 'Success probability trend: First Oil & PAC finish date'],
    ['B', 'Success probability trend: Total EPCIC CAPEX'],
    ['C', 'Success probability trend: Three-scenario JCL envelope'],
  ].map(([Code, Name]) => ({ Code, Name, f_Method: '0' }));

  const log = [];
  for (let v = 1; v <= version; v++) {
    const u = FPSO_UPDATES[v - 1];
    const t = cal.startOf(dds[v - 1]) - 1800;
    log.push({
      ActionTime: fmtTime(t),
      Person: spec.planner,
      ActionName: `${u.label} (${cal.iso(dds[v - 1])}): ${u.stageNote}`,
    });
  }

  const users = [
    { Code: 'ADMIN', Name: 'Admin', LastFactVer: String(version) },
    { Code: 'PPLAN', Name: 'Principal FPSO Planner', LastFactVer: String(version) },
    { Code: 'HUC_LD', Name: 'Offshore HUC & Marine Lead', LastFactVer: String(version) },
  ];
  const accessRights = [{ Code: 'FULL', Name: 'Full Schedule & Cost Control' }, { Code: 'FIELD', Name: 'Field Progress & Lookahead' }];

  const updMeta = FPSO_UPDATES[version - 1];
  const finishSec = cal.endOf(Math.max(0, finishFc - 1));
  const project = {
    Code: spec.file + (scenario === 'base' ? '' : '_' + scenario),
    Version: String(version),
    Name: spec.name,
    DefTeamName: 'FPSO EPCIC Core Team',
    CurTime: cal.startOf(dd),
    DirTime: cal.endOf(Math.round(baseFinish * spec.targetSlack) - 1),
    Notes: `${updMeta.label} — ${updMeta.stageNote}. ${spec.description} Clean-room public reference demo generated by Solvarium (no private client data).`,
  };

  return {
    ok: true,
    value: {
      project,
      _sprj: { scenario_projects: [spec.file + '_opt', spec.file + '_pes', spec.file + '_exp'] },
      activities: actRows,
      links: links.map((l) => {
        const pa = acts.find((a) => a.code === l.p)!, sa = acts.find((a) => a.code === l.s)!;
        const r: Record<string, string> = {
          PredCode: l.p, SuccCode: l.s, PredName: pa.name, SuccName: sa.name,
          TypeSF: { FS: 'Finish-Start', SS: 'Start-Start', FF: 'Finish-Finish', SF: 'Start-Finish' }[l.type],
          LagType: 'Time', LagUnit: 'Day',
          Severity: (pa.milestone || sa.milestone) ? 'Strict' : 'Not earlier than',
          Calen: '1',
        };
        if (l.lag) r.Lag = String(l.lag);
        return r;
      }),
      resources: resRows, assigns, materials: matRows, costs, performance: perfRows, teams,
      activitiesCosts: actCosts, assignsCosts: asgCosts, assignsMaterials: asgMats, resourcesCosts: resCosts,
      teamsCosts: teamCosts, materialsCosts: matCosts, activitiesMaterials: actMats,
      resourcesMaterials: resMats, excepts, calendarsExcepts,
      resourcesMults: crews, resourcesMultsCont: crewCont, resourcesSkills: pools, resourcesSkillsCont: poolCont,
      assignsResourcesMults: asgMults, assignsResourcesSkills: asgSkills,
      costCenters, costCentersCont, resCenters, resCentersCont,
      weeks: [{ Code: '0', Name: 'Blank Week' }, week1, week2, week3],
      days, calendars: [cal1, cal2, cal3],
      wbs: [{ Code: 'struct_main', Name: 'FPSO EPCIC WBS' }], wbsCont, wbsObjects,
      obs: [{ Code: 'struct_main', Name: 'FPSO EPCIC OBS' }], obsCont, obsObjects,
      mbs: [{ Code: 'struct_main', Name: 'FPSO EPCIC MBS' }], mbsCont, mbsObjects,
      rbs: [{ Code: 'struct_main', Name: 'FPSO EPCIC RBS' }], rbsCont, rbsObjects,
      users, accessRights,
      userFields, fieldsEnumerableValues, userFieldsValues: ufv,
      monteCarlo: mc, trendsProbability: trends, actionsLog: log, layouts: fpsoModes(spec),
      _demo: {
        id: spec.id, version, label: updMeta.label, scenario,
        dataDate: cal.iso(dd),
        baselineFinish: cal.iso(baseFinish - 1),
        forecastFinish: new Date(finishSec * 1000).toISOString().slice(0, 10),
        activities: acts.length, links: links.length,
      },
    },
  };
}

export const FPSO_TIA_EVENTS = [
  {
    id: 'EV-01',
    title: 'Employer Sour-Gas CO2 Membrane Feed-Gas Spec Variation',
    date: '2024-09-12',
    source: 'Engineering Variation Instruction VI-014',
    tag: 'employer',
    via: 'Notice of Variation',
    fragnet: {
      acts: [{ id: 'FRG-CO2', name: 'Redesign CO2 Membrane Feed Cooler & Super-Duplex Header', dur: 8 }],
      links: [],
      ties: [
        { from: 'ENG-M3D', to: 'FRG-CO2', type: 'FS', lag: 0 },
        { from: 'FRG-CO2', to: 'FAB-M03-PIP', type: 'FS', lag: 0 },
      ],
    },
  },
  {
    id: 'EV-02',
    title: 'Main Centrifugal Gas Compressor Rotor Forging Ultrasonic Re-Heat-Treat',
    date: '2025-05-19',
    source: 'Vendor NCR-CMP-009',
    tag: 'contractor',
    via: 'Procurement Expediting Log',
    fragnet: {
      acts: [{ id: 'FRG-CMP', name: 'Impeller Re-Forging & High-Speed Balance Re-Test', dur: 6 }],
      links: [],
      ties: [
        { from: 'LLI-CMP', to: 'FRG-CMP', type: 'FS', lag: 0 },
        { from: 'FRG-CMP', to: 'FAB-M02-PIP', type: 'FS', lag: 0 },
      ],
    },
  },
  {
    id: 'EV-03',
    title: 'Exceptional South Atlantic Metocean Winter Swell (Hs > 3.8m) Exceeding 10-Yr Return',
    date: '2026-04-14',
    source: 'Marine Logbook & Hindcast Bulletin',
    tag: 'neutral',
    via: 'DNV-ST-N001 Force Majeure / Weather Claim',
    fragnet: {
      acts: [{ id: 'FRG-WOW', name: 'PLSV Riser Pull-In Stand-Down for 3.8m Swell Train', dur: 5 }],
      links: [],
      ties: [
        { from: 'HUC-PRD', to: 'FRG-WOW', type: 'FS', lag: 0 },
        { from: 'FRG-WOW', to: 'HUC-SLT', type: 'FS', lag: 0 },
      ],
    },
  },
];

export const FPSO_RISK_REGISTER = [
  { id: 'R-01', title: 'Centrifugal CO2/CH4 compressor seal-gas FAT rework', acts: ['LLI-CMP', 'FAB-M02-PIP'], prob: 45, postProb: 20, o: 3, ml: 7, p: 14, cost: 2.8, mitigationCost: 0.6, category: 'Procurement', owner: 'Rotating Equipment Lead', due: '2025-03-01', mitigation: 'Resident QA inspector at compressor OEM + spare dry-gas seal kit', source: 'demo', status: 'accepted' },
  { id: 'R-02', title: 'E-House 33kV GIS & ICSS marshalling cabinet late freeze', acts: ['FAB-M07-EIC', 'INT-CAB'], prob: 40, postProb: 20, o: 2, ml: 6, p: 12, cost: 1.9, mitigationCost: 0.45, category: 'Engineering', owner: 'E&I Systems Manager', due: '2025-06-15', mitigation: 'Early FAT loop simulation & pre-terminated trunk harnesses', source: 'demo', status: 'accepted' },
  { id: 'R-03', title: '3,000t sheerlegs crane wind stand-down during M01-M10 lifts', acts: ['INT-LFT'], prob: 35, postProb: 20, o: 2, ml: 4, p: 9, cost: 1.4, mitigationCost: 0.3, category: 'Marine Yard', owner: 'Integration Quay Supt', due: '2025-10-01', mitigation: 'Pre-rigged spreader bars & 24h night-window lift readiness', source: 'demo', status: 'accepted' },
  { id: 'R-04', title: 'Transoceanic wet-tow head-current & bunker weather routing', acts: ['TOW-VOY'], prob: 30, postProb: 15, o: 2, ml: 5, p: 11, cost: 2.1, mitigationCost: 0.35, category: 'Marine Transit', owner: 'Tow Master', due: '2026-01-15', mitigation: 'Real-time metocean weather routing & 3rd escort AHTS', source: 'demo', status: 'accepted' },
  { id: 'R-05', title: 'South Atlantic winter swell exceeding Hs 2.5m riser pull-in limit', acts: ['HUC-PRD', 'HUC-INJ', 'HUC-SLT'], prob: 50, postProb: 30, o: 3, ml: 6, p: 14, cost: 4.2, mitigationCost: 0.9, category: 'Metocean Weather', owner: 'Offshore Installation Mgr', due: '2026-04-01', mitigation: 'Pre-installed messenger wires & dual-ROV PLSV work fronts', source: 'demo', status: 'accepted' },
  { id: 'R-06', title: 'Offshore GTG dual-fuel & CO2 compressor surge-loop tuning', acts: ['COM-S02', 'COM-S07', 'FOA-RMP'], prob: 35, postProb: 15, o: 2, ml: 5, p: 10, cost: 2.4, mitigationCost: 0.55, category: 'Commissioning', owner: 'Offshore Commissioning Mgr', due: '2026-07-01', mitigation: 'Dynamic digital-twin compressor simulator & onboard OEM team', source: 'demo', status: 'accepted' },
];

export const FPSO_EOT_REGISTER = {
  noticeLimitDays: 14,
  governing: 'MS-FOIL',
  milestones: [
    {
      id: 'MS-SAC',
      name: 'Quayside Mechanical Completion & MWS Sailaway Certificate',
      act: 'INT-SAC',
      contract: '2025-11-20',
      ld: 'Sectional LD $120,000/day',
      claims: [
        { ev: 'EV-01', claimed: 8, awarded: 8, notice: 'NTC-FPSO-014', noticeDays: 5, limitDays: 14, status: 'in time' },
      ],
    },
    {
      id: 'MS-FOIL',
      name: 'First Oil Commercial Production Milestone',
      act: 'FOA-FOIL',
      contract: '2026-08-10',
      ld: 'Liquidated Damages $280,000/day (capped at 10%)',
      claims: [
        { ev: 'EV-01', claimed: 8, awarded: 8, notice: 'NTC-FPSO-014', noticeDays: 5, limitDays: 14, status: 'in time' },
        { ev: 'EV-03', claimed: 5, awarded: 5, notice: 'NTC-FPSO-031', noticeDays: 3, limitDays: 14, status: 'in time' },
      ],
    },
    {
      id: 'MS-PAC',
      name: '72-Hour Full-Rate Performance Test & Provisional Acceptance (PAC)',
      act: 'FOA-PAC',
      contract: '2026-09-10',
      ld: 'Final PAC LD $150,000/day',
      claims: [
        { ev: 'EV-03', claimed: 5, awarded: null, notice: 'NTC-FPSO-031', noticeDays: 3, limitDays: 14, status: 'in time' },
      ],
    },
  ],
};

export const FPSO_WEATHER_HINDCAST = {
  acts: ['TOW-VOY', 'MOR-PIL', 'HUC-MHU', 'HUC-PRD', 'HUC-INJ', 'HUC-SLT'],
  monthly: [0.84, 0.86, 0.82, 0.76, 0.68, 0.62, 0.60, 0.64, 0.71, 0.77, 0.81, 0.84],
  allowanceWd: 6,
  treatment: 'included',
  day0Month: 0,
  source: {
    dataset: 'IBTrACS / ERA5 South Atlantic Metocean Reference',
    location: 'Santos / Pre-Salt Deepwater Basin (24.5S, 42.5W, 2050m WD)',
    years: 25,
    resolution: '3-hourly Hs / Tp / Current',
    synthetic: true,
  },
};

/** Seeds Half-Step (MIP 3.4), TIA (MIP 3.7), EoT/Contract Register (F18), Risk Register, IBTrACS Weather,
 *  Monthly Forensics, and Skedy Cadence Runs onto the 6 cutoffs of a newly cloned DEMO-FPSO project. */
export async function seedFpsoLifecycleRecords({ store, row, loadedVersions }: { store: any; row: any; loadedVersions: any[] }): Promise<void> {
  const [
    { halfStep, planChanges, halfStepRecord, saveHalfStep },
    { tiaStore, tiaRun },
    { writeRegister },
    { registerStore },
    { expandTemplate },
    { runPeriod, periodRecord, savePeriod },
  ] = await Promise.all([
    import('../analysis/forensics/halfStep.ts'),
    import('../analysis/forensics/tia.js'),
    import('../analysis/forensics/eot.ts'),
    import('../analysis/risk/register.js'),
    import('../analysis/risk/uncertainty.ts'),
    import('../analysis/forensics/monthly.ts'),
  ]);

  const revs = loadedVersions.map((v) => ({
    cid: v.cutoff.id,
    label: v.cutoff.label,
    cutoff: v.cutoff.cutoff_date,
    project: v.project,
    startDate: v.startDate || '2024-01-08',
  }));

  // Seed risk register, 3-point inputs, EoT register, TIA events, and IBTrACS weather across cutoffs 2..6
  // (Cutoff 1 keeps demoPack's exact records untouched for test-agent-templates parity)
  for (let i = 1; i < revs.length; i++) {
    const cid = revs[i].cid;
    registerStore(store, cid).replace(FPSO_RISK_REGISTER);
    store.saveRecord(cid, 'risk-inputs', { id: 1, inputs: expandTemplate(revs[i].project, { lo: 0.88, hi: 1.38, minDur: 3 }) }, { carry: true });
    writeRegister(store, cid, FPSO_EOT_REGISTER);
    store.saveRecord(cid, 'weather-hindcast', { id: 1, ...FPSO_WEATHER_HINDCAST }, { carry: true });

    const ts = tiaStore('p' + row.id, { store, cid });
    ts.saveEvents(FPSO_TIA_EVENTS);
    ts.saveMilestones(['INT-SAC', 'FOA-FOIL', 'FOA-PAC']);
  }

  // Run & save Half-Step (MIP 3.4) and TIA (MIP 3.7) and Monthly Forensics on active offshore cutoff (Update 5) & final cutoff (Update 6)
  for (const targetIdx of [4, 5]) {
    if (!revs[targetIdx]) continue;
    const prev = revs[targetIdx - 1];
    const cur = revs[targetIdx];
    const h = halfStep(prev, cur, ['INT-SAC', 'HUC-MCO', 'COM-RFSU', 'FOA-FOIL', 'FOA-PAC']);
    const pc = planChanges(prev, cur, h.S);
    saveHalfStep(store, cur.cid, halfStepRecord(h, pc, { baselineCid: prev.cid, currentCid: cur.cid, at: cur.cutoff + 'T17:00:00Z' }));

    const sliceRevs = revs.slice(0, targetIdx + 1);
    const ts = tiaStore('p' + row.id, { store, cid: cur.cid });
    const trun = tiaRun(sliceRevs, FPSO_TIA_EVENTS, ['INT-SAC', 'FOA-FOIL', 'FOA-PAC'], 'sequential');
    ts.saveAnalysis(trun, { name: `FPSO MIP 3.7 Windowed TIA (${cur.label})`, mode: 'sequential', milestones: ['INT-SAC', 'FOA-FOIL', 'FOA-PAC'], at: cur.cutoff + 'T17:30:00Z' } as any);

    try {
      const mrun = runPeriod(sliceRevs);
      savePeriod(store, cur.cid, periodRecord(mrun));
    } catch { /* non-fatal */ }

    store.saveRecord(cur.cid, 'skedy-run', {
      id: `fpso-cadence-u${targetIdx + 1}`,
      scenario: 'fpso-epcic-cadence',
      at: cur.cutoff + 'T18:00:00Z',
      score: 96,
      cadences: ['daily', 'weekly', 'monthly'],
      summary: `${cur.label}: Daily 14d work-front lookahead, Weekly progress/leveling/Pareto recovery explore, and Monthly EVA + MIP 3.4/3.7 Forensics + 1,000-iter Monte Carlo verified.`,
    }, { carry: true });
  }
}
