import { makeCalendar } from '../engine/engine.js';

export interface SimpleDemoMeta {
  key: string;
  name: string;
  tag: string;
  acts: number;
  desc: string;
}

export interface EpciTiResource {
  id: string;
  name: string;
  cap: number;
  rate: number;
  unit: string;
}

export interface EpciTiPred {
  id: string;
  type: 'FS' | 'SS' | 'FF' | 'SF';
  lag: number;
}

export interface EpciTiActivity {
  id: string;
  name: string;
  wbs: string;
  dur: number;
  cal: string;
  pct: number;
  milestone: boolean;
  preds: EpciTiPred[];
  req: Record<string, number>;
  blStart: number;
  blFinish: number;
  blDur: number;
  cost: number;
}

export interface EpciTiDemoProject {
  key: string;
  name: string;
  code: string;
  unit: string;
  horizon: number;
  defaultCal: string;
  currency: string;
  dataDate: number;
  calendars: Record<string, ReturnType<typeof makeCalendar>>;
  resources: EpciTiResource[];
  activities: EpciTiActivity[];
}

export const SIMPLE_DEMOS: SimpleDemoMeta[] = [
  { key: 'epci-ti', name: 'North Star Offshore EPCI & T&I', tag: 'EPCI / T&I', acts: 42, desc: 'Offshore platform fabrication, loadout, HLV heavy lift & hook-up with real crane/welding overloads' },
  { key: 'construction', name: 'Riverside Depot Commercial Build', tag: 'Construction', acts: 30, desc: 'Built-in construction schedule with crews, costs & S-curve' },
  { key: 'mfg', name: 'Equipment Assembly Line', tag: 'Manufacturing', acts: 18, desc: 'Discrete manufacturing & QA commissioning sequence' },
  { key: 'surgery', name: 'Hospital Wing Upgrade', tag: 'Healthcare', acts: 16, desc: 'Phased clinical turnaround with tight resource limits' },
];

type RawEpciRow = [string, string, string, number, Array<[string, 'FS' | 'SS' | 'FF' | 'SF', number]>, Record<string, number>, number, string, number];

export function buildEpciTiDemo(): EpciTiDemoProject {
  const H = 360;
  const wd5 = makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], 0, H);
  const all7 = makeCalendar('all7', '24/7 Offshore', [1, 1, 1, 1, 1, 1, 1], 0, H);
  const resources: EpciTiResource[] = [
    { id: 'WELD-CRW', name: 'Structural Welding Crew', cap: 12, rate: 1850, unit: 'crew/d' },
    { id: 'CRN-400T', name: '400T Yard Crawler Crane', cap: 2, rate: 4200, unit: 'unit/d' },
    { id: 'HLV-VES', name: 'Heavy Lift Vessel (HLV)', cap: 1, rate: 95000, unit: 'ves/d' },
    { id: 'HUC-CRW', name: 'Offshore Hook-up Crew', cap: 16, rate: 2100, unit: 'crew/d' },
  ];
  const raw: RawEpciRow[] = [
    ['M1000', 'Project Kick-off & Contract Award', '1.0 Engineering & Procurement', 0, [], {}, 100, 'wd5', 0],
    ['A1010', 'FEED Verification & Basis of Design', '1.0 Engineering & Procurement', 8, [['M1000', 'FS', 0]], {}, 100, 'wd5', 0],
    ['A1020', 'AFC Jacket Structural Drawings', '1.0 Engineering & Procurement', 14, [['A1010', 'FS', 0]], {}, 100, 'wd5', 8],
    ['A1030', 'AFC Topside Deck Structural Drawings', '1.0 Engineering & Procurement', 16, [['A1010', 'FS', 0]], {}, 85, 'wd5', 8],
    ['A1040', 'Heavy Lift Rigging & Seafastening Design', '1.0 Engineering & Procurement', 12, [['A1020', 'SS', 4]], {}, 65, 'wd5', 12],
    ['A1050', 'Process Piping & E&I Isometric Issue', '1.0 Engineering & Procurement', 14, [['A1030', 'SS', 6]], {}, 50, 'wd5', 14],
    ['A1060', 'Primary Structural Steel Mill Order', '1.0 Engineering & Procurement', 18, [['A1020', 'SS', 2]], {}, 70, 'wd5', 10],
    ['A1070', 'Subsea Spool & Valve Package Delivery', '1.0 Engineering & Procurement', 20, [['A1050', 'SS', 4]], {}, 40, 'wd5', 18],
    ['A1080', 'Main Power & Control Switchgear PO', '1.0 Engineering & Procurement', 22, [['A1050', 'SS', 2]], {}, 35, 'wd5', 16],
    ['A1090', 'Marine Warranty Survey (MWS) Procedure', '1.0 Engineering & Procurement', 10, [['A1040', 'FS', 0]], {}, 20, 'wd5', 24],
    ['A2010', 'Yard Mobilisation & Skidway Prep', '2.0 Onshore Fabrication & Loadout', 8, [['A1060', 'SS', 8]], { 'CRN-400T': 1 }, 60, 'wd5', 18],
    ['A2020', 'Jacket Leg & Node Rolling', '2.0 Onshore Fabrication & Loadout', 16, [['A1060', 'FS', 0], ['A2010', 'FS', 0]], { 'WELD-CRW': 8, 'CRN-400T': 1 }, 25, 'wd5', 28],
    ['A2030', 'Topside Main Deck Structural Welding', '2.0 Onshore Fabrication & Loadout', 20, [['A1030', 'FS', 0], ['A2010', 'FS', 0]], { 'WELD-CRW': 10, 'CRN-400T': 1 }, 15, 'wd5', 26],
    ['A2040', 'Cellar Deck & Helideck Sub-Assembly', '2.0 Onshore Fabrication & Loadout', 16, [['A2030', 'SS', 4]], { 'WELD-CRW': 8, 'CRN-400T': 1 }, 0, 'wd5', 30],
    ['A2050', 'Jacket Row Frame Erection & Roll-Up', '2.0 Onshore Fabrication & Loadout', 14, [['A2020', 'FS', 0]], { 'WELD-CRW': 8, 'CRN-400T': 2 }, 0, 'wd5', 44],
    ['A2060', 'Process Piping Spool Fabrication', '2.0 Onshore Fabrication & Loadout', 15, [['A1070', 'SS', 6], ['A2030', 'SS', 6]], { 'WELD-CRW': 6 }, 0, 'wd5', 32],
    ['A2070', 'Piping Spool Hydrotest & NDT Clearance', '2.0 Onshore Fabrication & Loadout', 10, [['A2060', 'FS', 0]], { 'WELD-CRW': 6 }, 0, 'wd5', 47],
    ['A2080', 'Equipment Skids Installation on Topside', '2.0 Onshore Fabrication & Loadout', 12, [['A2030', 'FS', 0], ['A1080', 'FS', 0]], { 'CRN-400T': 2 }, 0, 'wd5', 46],
    ['A2090', 'E&I Cable Pulling & Termination (Yard)', '2.0 Onshore Fabrication & Loadout', 14, [['A2080', 'SS', 4]], { 'HUC-CRW': 6 }, 0, 'wd5', 50],
    ['A2100', 'Blasting, Painting & PFP Coating', '2.0 Onshore Fabrication & Loadout', 10, [['A2040', 'FS', 0], ['A2070', 'FS', 0]], { 'WELD-CRW': 4 }, 0, 'wd5', 57],
    ['A2110', 'Onshore Pre-Commissioning & Weighing', '2.0 Onshore Fabrication & Loadout', 8, [['A2090', 'FS', 0], ['A2100', 'FS', 0]], { 'HUC-CRW': 8, 'CRN-400T': 1 }, 0, 'wd5', 67],
    ['A2120', 'Cargo Barge Ballast & Grillages', '2.0 Onshore Fabrication & Loadout', 8, [['A1090', 'FS', 0], ['A2050', 'SS', 6]], { 'WELD-CRW': 6, 'CRN-400T': 1 }, 0, 'wd5', 52],
    ['A2130', 'SPMT Loadout of Jacket & Topside', '2.0 Onshore Fabrication & Loadout', 6, [['A2050', 'FS', 0], ['A2110', 'FS', 0], ['A2120', 'FS', 0]], { 'CRN-400T': 2 }, 0, 'all7', 75],
    ['A2140', 'Barge Seafastening Welding & MWS Sign-off', '2.0 Onshore Fabrication & Loadout', 6, [['A2130', 'FS', 0]], { 'WELD-CRW': 10 }, 0, 'all7', 81],
    ['M2150', 'Sailaway Readiness Certificate', '2.0 Onshore Fabrication & Loadout', 0, [['A2140', 'FS', 0]], {}, 0, 'all7', 87],
    ['A3010', 'HLV & Cargo Barge Tow to Offshore Field', '3.0 Offshore T&I Heavy Lift', 5, [['M2150', 'FS', 0]], { 'HLV-VES': 1 }, 0, 'all7', 87],
    ['A3020', 'Subsea Seabed Survey & Positioning', '3.0 Offshore T&I Heavy Lift', 3, [['M2150', 'SS', 0]], { 'HLV-VES': 1 }, 0, 'all7', 87],
    ['A3030', 'Jacket Launch / Lift & Set on Seabed', '3.0 Offshore T&I Heavy Lift', 4, [['A3010', 'FS', 0], ['A3020', 'FS', 0]], { 'HLV-VES': 1 }, 0, 'all7', 92],
    ['A3040', 'Main Pile Driving & Grouting', '3.0 Offshore T&I Heavy Lift', 7, [['A3030', 'FS', 0]], { 'HLV-VES': 1, 'WELD-CRW': 6 }, 0, 'all7', 96],
    ['A3050', 'Topside Heavy Lift & Leg Stabbing', '3.0 Offshore T&I Heavy Lift', 4, [['A3040', 'FS', 0]], { 'HLV-VES': 1, 'WELD-CRW': 8 }, 0, 'all7', 103],
    ['A3060', 'Jacket-to-Topside Leg Closure Welding', '3.0 Offshore T&I Heavy Lift', 6, [['A3050', 'FS', 0]], { 'WELD-CRW': 10, 'HLV-VES': 1 }, 0, 'all7', 107],
    ['A3070', 'Bridge & Flare Boom Lift Installation', '3.0 Offshore T&I Heavy Lift', 4, [['A3060', 'FS', 0]], { 'HLV-VES': 1 }, 0, 'all7', 113],
    ['M3080', 'HLV Demobilisation Complete', '3.0 Offshore T&I Heavy Lift', 0, [['A3070', 'FS', 0]], {}, 0, 'all7', 117],
    ['A4010', 'Offshore Hook-up Mobilisation & Flotel', '4.0 Hook-up & Commissioning', 4, [['A3060', 'FS', 0]], { 'HUC-CRW': 10 }, 0, 'all7', 113],
    ['A4020', 'Riser & Subsea Spool Tie-In', '4.0 Hook-up & Commissioning', 8, [['A4010', 'FS', 0]], { 'HUC-CRW': 10, 'WELD-CRW': 6 }, 0, 'all7', 117],
    ['A4030', 'Topside Piping & Structural Hook-up', '4.0 Hook-up & Commissioning', 10, [['A4010', 'FS', 0]], { 'HUC-CRW': 12 }, 0, 'all7', 117],
    ['A4040', 'Offshore E&I Loop Checks & F&G Testing', '4.0 Hook-up & Commissioning', 8, [['A4030', 'SS', 4]], { 'HUC-CRW': 8 }, 0, 'all7', 121],
    ['A4050', 'Mechanical Completion (MC) Walkdown', '4.0 Hook-up & Commissioning', 4, [['A4020', 'FS', 0], ['A4040', 'FS', 0]], { 'HUC-CRW': 6 }, 0, 'all7', 129],
    ['A4060', 'Nitrogen Purging & Leak Testing', '4.0 Hook-up & Commissioning', 4, [['A4050', 'FS', 0]], { 'HUC-CRW': 8 }, 0, 'all7', 133],
    ['A4070', 'Integrated Control & Safety System (ICSS) Live Test', '4.0 Hook-up & Commissioning', 4, [['A4060', 'FS', 0]], { 'HUC-CRW': 6 }, 0, 'all7', 137],
    ['A4080', 'Ready for Start-Up (RFSU) Punchlist Closure', '4.0 Hook-up & Commissioning', 3, [['A4070', 'FS', 0]], { 'HUC-CRW': 6 }, 0, 'all7', 141],
    ['M4090', 'First Oil Ready / Handover Certificate', '4.0 Hook-up & Commissioning', 0, [['A4080', 'FS', 0]], {}, 0, 'all7', 144],
  ];

  const activities: EpciTiActivity[] = raw.map(([id, name, wbs, dur, preds, req, pct, cal, blS]) => ({
    id,
    name,
    wbs,
    dur,
    cal,
    pct,
    milestone: dur === 0,
    preds: preds.map(([p, type, lag]) => ({ id: p, type, lag })),
    req,
    blStart: blS,
    blFinish: blS + Math.max(0, dur - 1),
    blDur: dur,
    cost: dur * 18000 + Object.entries(req).reduce((s, [k, u]) => s + u * dur * (resources.find(r => r.id === k)?.rate || 0), 0),
  }));

  return {
    key: 'epci-ti',
    name: 'North Star Offshore EPCI & T&I',
    code: 'NS-EPCI-26',
    unit: 'wd',
    horizon: H,
    defaultCal: 'wd5',
    currency: 'USD',
    dataDate: 26,
    calendars: { wd5, all7 },
    resources,
    activities,
  };
}
