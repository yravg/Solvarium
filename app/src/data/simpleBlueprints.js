import { makeCalendar, solveCPM } from '../engine/engine.js';
import { isoAddDays } from '../util/dates.js';
import { buildEpciTiDemo } from './demoEpciTi.js';

export const SIMPLE_CALENDAR_PRESETS = [
  { id: 'wd5', name: '5-Day Standard (Mon-Fri)', short: '5d', workdays: [1, 1, 1, 1, 1, 0, 0] },
  { id: 'wd6', name: '6-Day Site Overtime (Mon-Sat)', short: '6d', workdays: [1, 1, 1, 1, 1, 1, 0] },
  { id: 'all7', name: '24/7 Turnaround / Offshore', short: '24/7', workdays: [1, 1, 1, 1, 1, 1, 1] },
  { id: 'cutover72', name: '72h Weekend Cutover', short: 'Cutover', workdays: [1, 1, 1, 1, 1, 1, 1] },
];

export const SIMPLE_WORKFLOWS = [
  { id: 'wf-plan', title: 'Plan & Baseline from Scratch', sub: 'Pick blueprint, calendars, crews, lock BL', badge: 'Wizard' },
  { id: 'wf-prog', title: 'Weekly Site Progress & Look-Ahead', sub: 'Advance Data Date, log actuals, 2W/3W/6W', badge: 'F218' },
  { id: 'wf-whatif', title: 'Fix Late Finish (What-If Recovery)', sub: 'Test crash, overlap, 6d/24-7 shift, level', badge: 'F219' },
  { id: 'wf-crew', title: 'Check Crew & Crane Overload', sub: 'Plain-English peak alerts + Add vs Level', badge: 'Resources' },
  { id: 'wf-tia', title: 'Change Order / Delay Impact (TIA)', sub: 'Insert delay event, measure milestone push', badge: 'F219' },
  { id: 'wf-pack', title: 'Boss / Client 1-Page Status Pack', sub: 'RAG health, risks, milestones, S-curve, PDF', badge: 'Reports' },
];

export const SIMPLE_BLUEPRINTS = [
  {
    key: 'epci-ti',
    name: 'North Star Offshore EPCI & T&I',
    code: 'NS-EPCI-26',
    tag: 'EPCI / T&I',
    acts: 42,
    phases: 4,
    startDate: '2026-06-15',
    calendarsLabel: '5d Yard + 24/7 Offshore',
    bottleneck: 'Welding Crew 150% (18/12) & 400T Crane 150% (3/2)',
    desc: 'Offshore platform fabrication, loadout, HLV heavy lift & hook-up with real crane/welding overloads',
  },
  {
    key: 'meupredio-fitout',
    name: 'MeuPredio Commercial Fit-Out & MEP Handover',
    code: 'MP-FIT-26',
    tag: 'Building / MEP',
    acts: 38,
    phases: 5,
    startDate: '2026-06-15',
    calendarsLabel: '5d Standard + 6d Site OT',
    bottleneck: 'MEP Crew 150% (12/8) in Floor 3-5 ceiling closure',
    desc: '5-phase commercial interior fit-out, MEP rough-in, T&C & statutory handover with crew clash',
  },
  {
    key: 'plant-turnaround',
    name: 'Alumina Refinery 21-Day Plant Turnaround',
    code: 'AR-TA21-26',
    tag: 'Turnaround',
    acts: 36,
    phases: 4,
    startDate: '2026-09-01',
    calendarsLabel: '5d Pre-TA + 24/7 Shift TA',
    bottleneck: 'Boilermakers 143% (20/14) & 250T Crane 150% (3/2)',
    desc: 'Tight 21-day oil-to-oil shutdown: blind & open, vessel/exchanger critical repairs & hydrotest',
  },
  {
    key: 'erp-golive',
    name: 'Apex ERP Enterprise Go-Live & Cutover',
    code: 'AX-ERP-26',
    tag: 'IT / Cutover',
    acts: 34,
    phases: 4,
    startDate: '2026-07-06',
    calendarsLabel: '5d Sprint + 72h Cutover Weekend',
    bottleneck: 'Data Eng 150% (6/4) during billing & payroll migration',
    desc: 'Enterprise ERP discovery, data migration, UAT, 72-hour weekend cutover & hypercare',
  },
];

export function buildStandardCalendars(horizon = 360) {
  const out = {};
  for (const p of SIMPLE_CALENDAR_PRESETS) {
    out[p.id] = makeCalendar(p.id, p.name, p.workdays, 0, horizon);
  }
  return out;
}

function packActivities(raw, resources, overheadPerDay) {
  return raw.map(([id, name, wbs, dur, preds, req, pct, cal, blS]) => ({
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
    cost: dur * overheadPerDay + Object.entries(req).reduce((s, [k, u]) => s + u * dur * (resources.find(r => r.id === k)?.rate || 0), 0),
  }));
}

function buildMeupredioFitout() {
  const H = 260;
  const calendars = buildStandardCalendars(H);
  const resources = [
    { id: 'MEP-CREW', name: 'MEP Rough-In Crew', cap: 8, rate: 1450, unit: 'crew/d' },
    { id: 'FIT-CREW', name: 'Interior Fit-Out Crew', cap: 10, rate: 1150, unit: 'crew/d' },
    { id: 'QA-COMM', name: 'T&C & QA Commissioning', cap: 4, rate: 1650, unit: 'crew/d' },
    { id: 'HOIST-1', name: 'Material Hoist & Lift', cap: 1, rate: 950, unit: 'unit/d' },
  ];
  const raw = [
    ['M1000', 'Site Possession & Hoarding Permit', '1.0 Site Prep & Enabling', 0, [], {}, 100, 'wd5', 0],
    ['A1010', 'Laser Scan & As-Built Survey (L1-L5)', '1.0 Site Prep & Enabling', 5, [['M1000', 'FS', 0]], { 'QA-COMM': 2 }, 100, 'wd5', 0],
    ['A1020', 'Strip-Out & Soft Demolition', '1.0 Site Prep & Enabling', 7, [['A1010', 'SS', 2]], { 'FIT-CREW': 6, 'HOIST-1': 1 }, 100, 'wd5', 2],
    ['A1030', 'Temporary Power & Site Welfare Setup', '1.0 Site Prep & Enabling', 5, [['M1000', 'FS', 0]], { 'MEP-CREW': 3 }, 100, 'wd5', 0],
    ['A1040', 'Shop Drawing Coordination (BIM Clash)', '1.0 Site Prep & Enabling', 8, [['A1010', 'FS', 0]], { 'MEP-CREW': 2, 'QA-COMM': 2 }, 85, 'wd5', 5],
    ['A1050', 'Long-Lead AHU & Switchboard Procurement', '1.0 Site Prep & Enabling', 14, [['A1040', 'SS', 3]], {}, 60, 'wd5', 8],
    ['A1060', 'Floor Levelling & Acoustic Screed', '1.0 Site Prep & Enabling', 6, [['A1020', 'FS', 0]], { 'FIT-CREW': 6 }, 70, 'wd5', 9],
    ['A2010', 'Floor 1-2 Drywall Framing & Studs', '2.0 Core & Partitions', 8, [['A1060', 'FS', 0]], { 'FIT-CREW': 6 }, 45, 'wd5', 15],
    ['A2020', 'Floor 3-5 Drywall Framing & Studs', '2.0 Core & Partitions', 10, [['A2010', 'SS', 3]], { 'FIT-CREW': 6 }, 25, 'wd5', 18],
    ['A2030', 'Core Lobby Stone & Lift Architraves', '2.0 Core & Partitions', 9, [['A1060', 'FS', 0]], { 'FIT-CREW': 4, 'HOIST-1': 1 }, 20, 'wd5', 15],
    ['A2040', 'Glazed Acoustic Partition Tracks', '2.0 Core & Partitions', 7, [['A2020', 'SS', 4]], { 'FIT-CREW': 5 }, 0, 'wd5', 22],
    ['A2050', 'Fire-Rated Riser Shaft Closures', '2.0 Core & Partitions', 6, [['A2010', 'FS', 0]], { 'FIT-CREW': 4 }, 0, 'wd5', 23],
    ['A2060', 'Raised Access Floor Pedestals (L1-L5)', '2.0 Core & Partitions', 8, [['A2020', 'FS', 0]], { 'FIT-CREW': 6, 'HOIST-1': 1 }, 0, 'wd5', 28],
    ['M2070', 'Partitions Ready for MEP First Fix', '2.0 Core & Partitions', 0, [['A2020', 'FS', 0], ['A2050', 'FS', 0]], {}, 0, 'wd5', 29],
    ['A3010', 'Floor 1-2 HVAC Ducting & VAV Boxes', '3.0 MEP Rough-In', 10, [['M2070', 'FS', 0]], { 'MEP-CREW': 6, 'HOIST-1': 1 }, 0, 'wd5', 29],
    ['A3020', 'Floor 3-5 HVAC Ducting & VAV Boxes', '3.0 MEP Rough-In', 12, [['M2070', 'FS', 0]], { 'MEP-CREW': 6, 'HOIST-1': 1 }, 0, 'wd5', 29],
    ['A3030', 'Floor 3-5 Electrical Containment & Cabling', '3.0 MEP Rough-In', 11, [['A3020', 'SS', 2]], { 'MEP-CREW': 6 }, 0, 'wd5', 31],
    ['A3040', 'Chilled Water & Condenser Pipe Risers', '3.0 MEP Rough-In', 10, [['A1050', 'FS', 0], ['A2050', 'FS', 0]], { 'MEP-CREW': 4 }, 0, 'wd5', 29],
    ['A3050', 'Fire Sprinkler & Smoke Detection First Fix', '3.0 MEP Rough-In', 9, [['A3010', 'SS', 3], ['A3020', 'SS', 3]], { 'MEP-CREW': 4 }, 0, 'wd5', 32],
    ['A3060', 'Main LV Switchboard & Distribution Boards', '3.0 MEP Rough-In', 8, [['A1050', 'FS', 0], ['A3030', 'SS', 4]], { 'MEP-CREW': 4 }, 0, 'wd5', 35],
    ['A3070', 'BMS Controls & Metering Wiring', '3.0 MEP Rough-In', 7, [['A3060', 'SS', 2]], { 'MEP-CREW': 3 }, 0, 'wd6', 37],
    ['A3080', 'Above-Ceiling Pressure & Megger Tests', '3.0 MEP Rough-In', 5, [['A3030', 'FS', 0], ['A3040', 'FS', 0], ['A3050', 'FS', 0]], { 'MEP-CREW': 4, 'QA-COMM': 3 }, 0, 'wd6', 42],
    ['M3090', 'Ceiling Closure Clearance Sign-Off', '3.0 MEP Rough-In', 0, [['A3080', 'FS', 0]], {}, 0, 'wd6', 47],
    ['A4010', 'Suspended Acoustic Ceiling Grid & Tiles', '4.0 Finishes & T&C', 9, [['M3090', 'FS', 0]], { 'FIT-CREW': 8 }, 0, 'wd6', 47],
    ['A4020', 'LED Luminaires & Emergency Lighting Fit', '4.0 Finishes & T&C', 7, [['A4010', 'SS', 3]], { 'MEP-CREW': 5 }, 0, 'wd6', 50],
    ['A4030', 'Second-Fix Joinery, Doors & Ironmongery', '4.0 Finishes & T&C', 9, [['A4010', 'SS', 4]], { 'FIT-CREW': 7 }, 0, 'wd5', 51],
    ['A4040', 'Wall Painting & Feature Acoustic Panels', '4.0 Finishes & T&C', 8, [['A4030', 'SS', 3]], { 'FIT-CREW': 6 }, 0, 'wd5', 54],
    ['A4050', 'Carpet Tiles & Reception Porcelain Paving', '4.0 Finishes & T&C', 7, [['A4040', 'FF', 2], ['A2060', 'FS', 0]], { 'FIT-CREW': 6 }, 0, 'wd5', 57],
    ['A4060', 'HVAC Air & Water Balancing (TAB)', '4.0 Finishes & T&C', 6, [['A4020', 'FS', 0], ['A3070', 'FS', 0]], { 'MEP-CREW': 4, 'QA-COMM': 3 }, 0, 'wd6', 57],
    ['A4070', 'Integrated Fire & Life Safety Cause-Effect', '4.0 Finishes & T&C', 5, [['A4060', 'SS', 2]], { 'QA-COMM': 4, 'MEP-CREW': 2 }, 0, 'wd6', 59],
    ['A4080', 'IT Server Room & AV Conference Commissioning', '4.0 Finishes & T&C', 5, [['A4020', 'FS', 0]], { 'QA-COMM': 2 }, 0, 'wd5', 57],
    ['A5010', 'Deep Builders Clean & Waste Clearance', '5.0 Statutory Handover', 4, [['A4050', 'FS', 0]], { 'FIT-CREW': 5 }, 0, 'wd5', 64],
    ['A5020', 'Client Snagging Walkdown (L1-L5)', '5.0 Statutory Handover', 4, [['A5010', 'FS', 0], ['A4070', 'FS', 0]], { 'QA-COMM': 3 }, 0, 'wd5', 68],
    ['A5030', 'Defect Rectification & Touch-Ups', '5.0 Statutory Handover', 5, [['A5020', 'FS', 0]], { 'FIT-CREW': 5, 'MEP-CREW': 3 }, 0, 'wd6', 72],
    ['A5040', 'Statutory Fire & Occupancy Inspection', '5.0 Statutory Handover', 3, [['A5030', 'SS', 2], ['A4070', 'FS', 0]], { 'QA-COMM': 3 }, 0, 'wd5', 74],
    ['A5050', 'O&M Manuals, As-Builts & Tenant Training', '5.0 Statutory Handover', 4, [['A4080', 'FS', 0], ['A5030', 'SS', 2]], { 'QA-COMM': 2 }, 0, 'wd5', 74],
    ['A5060', 'Final Key Handover & Security Access Pack', '5.0 Statutory Handover', 2, [['A5040', 'FS', 0], ['A5050', 'FS', 0]], { 'QA-COMM': 2 }, 0, 'wd5', 78],
    ['M5070', 'Tenant Practical Completion & Handover', '5.0 Statutory Handover', 0, [['A5060', 'FS', 0]], {}, 0, 'wd5', 80],
  ];
  return {
    key: 'meupredio-fitout',
    name: 'MeuPredio Commercial Fit-Out & MEP Handover',
    code: 'MP-FIT-26',
    unit: 'wd',
    horizon: H,
    defaultCal: 'wd5',
    currency: 'USD',
    dataDate: 20,
    calendars,
    resources,
    activities: packActivities(raw, resources, 6500),
  };
}

function buildPlantTurnaround() {
  const H = 180;
  const calendars = buildStandardCalendars(H);
  const resources = [
    { id: 'BOIL-CRW', name: 'Boilermaker & Piping Crew', cap: 14, rate: 2200, unit: 'crew/d' },
    { id: 'CRN-250T', name: '250T All-Terrain Crane', cap: 2, rate: 4800, unit: 'unit/d' },
    { id: 'NDT-TEAM', name: 'NDT & API Inspection Team', cap: 4, rate: 1950, unit: 'crew/d' },
    { id: 'OPS-ISO', name: 'Operations Isolation & LOTO', cap: 6, rate: 1500, unit: 'crew/d' },
  ];
  const raw = [
    ['M1000', 'Pre-TA Freeze & Scope Lock', '1.0 Pre-TA Preparation', 0, [], {}, 100, 'wd5', 0],
    ['A1010', 'Scaffold Erection on Reactor & Columns', '1.0 Pre-TA Preparation', 6, [['M1000', 'FS', 0]], { 'BOIL-CRW': 6 }, 100, 'wd5', 0],
    ['A1020', 'Pre-Fab Replacement Piping Spools', '1.0 Pre-TA Preparation', 8, [['M1000', 'FS', 0]], { 'BOIL-CRW': 6 }, 85, 'wd5', 0],
    ['A1030', 'Spare Gasket, Stud & Valve Kitting', '1.0 Pre-TA Preparation', 5, [['M1000', 'FS', 0]], { 'OPS-ISO': 2 }, 100, 'wd5', 0],
    ['A1040', '250T Crane Pad Compaction & Rigging Plan', '1.0 Pre-TA Preparation', 4, [['A1010', 'SS', 2]], { 'CRN-250T': 1 }, 75, 'wd5', 2],
    ['A1050', 'Insulation Stripping on Hot Lines', '1.0 Pre-TA Preparation', 5, [['A1010', 'SS', 3]], { 'BOIL-CRW': 4 }, 60, 'wd5', 3],
    ['A1060', 'LOTO Blind List & Permit Pack Sign-Off', '1.0 Pre-TA Preparation', 3, [['A1030', 'FS', 0]], { 'OPS-ISO': 4 }, 80, 'wd5', 5],
    ['M1070', 'Feed-Out / Unit Shutdown Start (Day 0)', '1.0 Pre-TA Preparation', 0, [['A1020', 'FS', 0], ['A1040', 'FS', 0], ['A1050', 'FS', 0], ['A1060', 'FS', 0]], {}, 0, 'all7', 10],
    ['A2010', 'Unit Depressurise, Steam-Out & Cooling', '2.0 Blind & Open Equipment', 3, [['M1070', 'FS', 0]], { 'OPS-ISO': 6 }, 0, 'all7', 10],
    ['A2020', 'Install Main Isolation Blinds (Battery Limit)', '2.0 Blind & Open Equipment', 2, [['A2010', 'FS', 0]], { 'BOIL-CRW': 8, 'OPS-ISO': 4 }, 0, 'all7', 13],
    ['A2030', 'Open Reactor Manways & Gas-Free Cert', '2.0 Blind & Open Equipment', 2, [['A2020', 'FS', 0]], { 'BOIL-CRW': 6, 'OPS-ISO': 4 }, 0, 'all7', 15],
    ['A2040', 'Pull Exchanger E-201 & E-202 Tube Bundles', '2.0 Blind & Open Equipment', 3, [['A2020', 'FS', 0]], { 'BOIL-CRW': 8, 'CRN-250T': 2 }, 0, 'all7', 15],
    ['A2050', 'Remove Relief Valves (PSV) to Shop', '2.0 Blind & Open Equipment', 2, [['A2020', 'SS', 1]], { 'BOIL-CRW': 4, 'CRN-250T': 1 }, 0, 'all7', 14],
    ['A2060', 'Hydro-Blast Cleaning of Reactor & Bundles', '2.0 Blind & Open Equipment', 3, [['A2030', 'FS', 0], ['A2040', 'SS', 1]], { 'BOIL-CRW': 6 }, 0, 'all7', 17],
    ['A2070', 'API-510 Internal Vessel & Nozzle Inspection', '2.0 Blind & Open Equipment', 2, [['A2060', 'FS', 0]], { 'NDT-TEAM': 4 }, 0, 'all7', 20],
    ['M2080', 'Discovery Scope Freeze & Repair Release', '2.0 Blind & Open Equipment', 0, [['A2070', 'FS', 0]], {}, 0, 'all7', 22],
    ['A3010', 'Reactor Vessel Tray & Weld Overlay Repair', '3.0 Critical Repairs & Tie-Ins', 6, [['M2080', 'FS', 0]], { 'BOIL-CRW': 10, 'CRN-250T': 1 }, 0, 'all7', 22],
    ['A3020', 'Exchanger E-201/E-202 Re-Tubing & Re-Install', '3.0 Critical Repairs & Tie-Ins', 5, [['M2080', 'FS', 0]], { 'BOIL-CRW': 8, 'CRN-250T': 2 }, 0, 'all7', 22],
    ['A3030', 'Overhead Vapour Line Spool Replacement', '3.0 Critical Repairs & Tie-Ins', 5, [['M2080', 'FS', 0]], { 'BOIL-CRW': 6, 'CRN-250T': 1 }, 0, 'all7', 22],
    ['A3040', 'Catalyst Bed Reloading & Top Grid Lock', '3.0 Critical Repairs & Tie-Ins', 4, [['A3010', 'SS', 3]], { 'BOIL-CRW': 6 }, 0, 'all7', 25],
    ['A3050', 'PSV Bench Calibration & Re-Installation', '3.0 Critical Repairs & Tie-Ins', 4, [['A2050', 'FS', 0]], { 'BOIL-CRW': 4 }, 0, 'all7', 17],
    ['A3060', 'Control Valve Overhaul & Positioner Tuning', '3.0 Critical Repairs & Tie-Ins', 4, [['A2020', 'FS', 0]], { 'OPS-ISO': 3 }, 0, 'all7', 15],
    ['A3070', 'PWHT & RT/UT Weld NDT Clearance', '3.0 Critical Repairs & Tie-Ins', 3, [['A3010', 'FS', 0], ['A3030', 'FS', 0]], { 'NDT-TEAM': 4 }, 0, 'all7', 28],
    ['A3080', 'Close Reactor Manways & Controlled Torque', '3.0 Critical Repairs & Tie-Ins', 2, [['A3040', 'FS', 0], ['A3070', 'FS', 0]], { 'BOIL-CRW': 8 }, 0, 'all7', 31],
    ['A3090', 'Box-Up Exchangers & Bolt Tensioning', '3.0 Critical Repairs & Tie-Ins', 2, [['A3020', 'FS', 0], ['A3070', 'SS', 1]], { 'BOIL-CRW': 6 }, 0, 'all7', 29],
    ['A3100', 'DCS Interlock & Emergency Trip Loop Tests', '3.0 Critical Repairs & Tie-Ins', 3, [['A3060', 'FS', 0], ['A3050', 'FS', 0]], { 'OPS-ISO': 4 }, 0, 'all7', 22],
    ['M3110', 'Mechanical Box-Up Complete', '3.0 Critical Repairs & Tie-Ins', 0, [['A3080', 'FS', 0], ['A3090', 'FS', 0]], {}, 0, 'all7', 33],
    ['A4010', 'System Hydrotest & Flange Leak Check', '4.0 Hydrotest & Start-Up', 2, [['M3110', 'FS', 0]], { 'BOIL-CRW': 6, 'NDT-TEAM': 3 }, 0, 'all7', 33],
    ['A4020', 'Re-Insulation of Hot Vessels & Piping', '4.0 Hydrotest & Start-Up', 3, [['A4010', 'FS', 0]], { 'BOIL-CRW': 6 }, 0, 'all7', 35],
    ['A4030', 'Pull Isolation Blinds & Clear LOTO', '4.0 Hydrotest & Start-Up', 2, [['A4010', 'FS', 0], ['A3100', 'FS', 0]], { 'OPS-ISO': 6, 'BOIL-CRW': 4 }, 0, 'all7', 35],
    ['A4040', 'Nitrogen Purge & Tightness Test', '4.0 Hydrotest & Start-Up', 2, [['A4030', 'FS', 0]], { 'OPS-ISO': 5 }, 0, 'all7', 37],
    ['A4050', 'Pre-Start-Up Safety Review (PSSR)', '4.0 Hydrotest & Start-Up', 1, [['A4040', 'FS', 0], ['A4020', 'FF', 1]], { 'OPS-ISO': 4, 'NDT-TEAM': 2 }, 0, 'all7', 39],
    ['A4060', 'Hot Circulation & Catalyst Activation', '4.0 Hydrotest & Start-Up', 2, [['A4050', 'FS', 0]], { 'OPS-ISO': 6 }, 0, 'all7', 40],
    ['A4070', 'Introduce Feed & Ramp to Nameplate Rate', '4.0 Hydrotest & Start-Up', 2, [['A4060', 'FS', 0]], { 'OPS-ISO': 6 }, 0, 'all7', 42],
    ['A4080', 'Scaffold Demob & Area Housekeeping', '4.0 Hydrotest & Start-Up', 2, [['A4020', 'FS', 0]], { 'BOIL-CRW': 4 }, 0, 'wd5', 38],
    ['M4090', 'Oil-In / On-Spec Production Handover', '4.0 Hydrotest & Start-Up', 0, [['A4070', 'FS', 0]], {}, 0, 'all7', 44],
  ];
  return {
    key: 'plant-turnaround',
    name: 'Alumina Refinery 21-Day Plant Turnaround',
    code: 'AR-TA21-26',
    unit: 'wd',
    horizon: H,
    defaultCal: 'all7',
    currency: 'USD',
    dataDate: 10,
    calendars,
    resources,
    activities: packActivities(raw, resources, 12000),
  };
}

function buildErpGolive() {
  const H = 220;
  const calendars = buildStandardCalendars(H);
  const resources = [
    { id: 'DATA-ENG', name: 'Data Migration Engineers', cap: 4, rate: 1750, unit: 'eng/d' },
    { id: 'ERP-DEV', name: 'ERP Core & Integration Devs', cap: 6, rate: 1650, unit: 'dev/d' },
    { id: 'QA-UAT', name: 'QA & Business UAT Leads', cap: 5, rate: 1300, unit: 'qa/d' },
    { id: 'OPS-CUT', name: 'Cloud Ops & Cutover Team', cap: 6, rate: 1800, unit: 'ops/d' },
  ];
  const raw = [
    ['M1000', 'Program Charter & Architecture Freeze', '1.0 Discovery & Data Migration', 0, [], {}, 100, 'wd5', 0],
    ['A1010', 'Chart of Accounts & Entity Mapping', '1.0 Discovery & Data Migration', 6, [['M1000', 'FS', 0]], { 'ERP-DEV': 3 }, 100, 'wd5', 0],
    ['A1020', 'Legacy Billing & AR Data Profiling', '1.0 Discovery & Data Migration', 8, [['M1000', 'FS', 0]], { 'DATA-ENG': 3 }, 100, 'wd5', 0],
    ['A1030', 'Supplier Master & Inventory Cleansing', '1.0 Discovery & Data Migration', 9, [['A1010', 'SS', 2]], { 'DATA-ENG': 3 }, 75, 'wd5', 2],
    ['A1040', 'Cloud Production & Staging Landing Zone', '1.0 Discovery & Data Migration', 7, [['M1000', 'FS', 0]], { 'OPS-CUT': 4 }, 100, 'wd5', 0],
    ['A1050', 'Security Roles & SSO Identity Blueprint', '1.0 Discovery & Data Migration', 6, [['A1040', 'FS', 0]], { 'OPS-CUT': 3 }, 80, 'wd5', 7],
    ['A1060', 'ETL Extract Scripts (Billing & GL History)', '1.0 Discovery & Data Migration', 10, [['A1020', 'FS', 0]], { 'DATA-ENG': 4 }, 45, 'wd5', 8],
    ['A1070', 'Mock Data Load #1 & Reconciliation', '1.0 Discovery & Data Migration', 6, [['A1030', 'FS', 0], ['A1060', 'SS', 5]], { 'DATA-ENG': 3, 'QA-UAT': 2 }, 20, 'wd5', 13],
    ['M1080', 'Data Readiness Gate #1 Passed', '1.0 Discovery & Data Migration', 0, [['A1070', 'FS', 0]], {}, 0, 'wd5', 19],
    ['A2010', 'Core Finance, AP/AR & Tax Configuration', '2.0 Core Build & Integrations', 10, [['A1010', 'FS', 0], ['A1040', 'FS', 0]], { 'ERP-DEV': 4 }, 40, 'wd5', 7],
    ['A2020', 'Order-to-Cash & Warehouse API Build', '2.0 Core Build & Integrations', 11, [['A2010', 'SS', 4]], { 'ERP-DEV': 4 }, 20, 'wd5', 11],
    ['A2030', 'Payroll & HRIS Connector Integration', '2.0 Core Build & Integrations', 10, [['A1050', 'FS', 0], ['M1080', 'SS', 0]], { 'ERP-DEV': 3, 'DATA-ENG': 3 }, 0, 'wd5', 19],
    ['A2040', 'Bank Payment Gateway & ISO-20022 Feed', '2.0 Core Build & Integrations', 8, [['A2010', 'FS', 0]], { 'ERP-DEV': 3, 'OPS-CUT': 2 }, 0, 'wd5', 17],
    ['A2050', 'Legacy Billing Delta Sync Pipeline', '2.0 Core Build & Integrations', 9, [['M1080', 'FS', 0]], { 'DATA-ENG': 3 }, 0, 'wd5', 19],
    ['A2060', 'Management BI & Statutory Reporting Pack', '2.0 Core Build & Integrations', 8, [['A2010', 'FS', 0]], { 'ERP-DEV': 2, 'DATA-ENG': 2 }, 0, 'wd5', 17],
    ['A2070', 'System Integration Test (SIT) Cycle', '2.0 Core Build & Integrations', 7, [['A2020', 'FS', 0], ['A2030', 'FS', 0], ['A2040', 'FS', 0], ['A2050', 'FS', 0]], { 'QA-UAT': 4, 'ERP-DEV': 3 }, 0, 'wd5', 29],
    ['A2080', 'SIT Defect Triage & Performance Tuning', '2.0 Core Build & Integrations', 5, [['A2070', 'FS', 0]], { 'ERP-DEV': 4, 'OPS-CUT': 2 }, 0, 'wd5', 36],
    ['M2090', 'Code Freeze & UAT Entry Sign-Off', '2.0 Core Build & Integrations', 0, [['A2080', 'FS', 0], ['A2060', 'FS', 0]], {}, 0, 'wd5', 41],
    ['A3010', 'Mock Data Load #2 (Full Volume Dress Run)', '3.0 UAT & Training', 5, [['M2090', 'FS', 0]], { 'DATA-ENG': 4, 'OPS-CUT': 2 }, 0, 'wd5', 41],
    ['A3020', 'Business UAT Cycle 1 (Finance & Supply)', '3.0 UAT & Training', 7, [['A3010', 'FS', 0]], { 'QA-UAT': 5 }, 0, 'wd5', 46],
    ['A3030', 'Business UAT Cycle 2 (Payroll & Billing)', '3.0 UAT & Training', 6, [['A3020', 'SS', 3]], { 'QA-UAT': 4, 'DATA-ENG': 2 }, 0, 'wd5', 49],
    ['A3040', 'Penetration Test & SOC-2 Access Audit', '3.0 UAT & Training', 5, [['M2090', 'FS', 0]], { 'OPS-CUT': 3 }, 0, 'wd5', 41],
    ['A3050', 'Super-User & Finance Team Training', '3.0 UAT & Training', 6, [['A3020', 'SS', 4]], { 'QA-UAT': 3 }, 0, 'wd5', 50],
    ['A3060', 'UAT Defect Closure & Regression Pack', '3.0 UAT & Training', 4, [['A3030', 'FS', 0]], { 'ERP-DEV': 4, 'QA-UAT': 3 }, 0, 'wd5', 55],
    ['A3070', 'Cutover Runbook Rehearsal & Rollback Drill', '3.0 UAT & Training', 3, [['A3040', 'FS', 0], ['A3060', 'SS', 2]], { 'OPS-CUT': 5, 'DATA-ENG': 2 }, 0, 'wd5', 57],
    ['M3080', 'Go / No-Go Steering Board Approval', '3.0 UAT & Training', 0, [['A3050', 'FS', 0], ['A3060', 'FS', 0], ['A3070', 'FS', 0]], {}, 0, 'wd5', 60],
    ['A4010', 'Legacy Transaction Freeze & Final Extract', '4.0 72h Cutover & Hypercare', 1, [['M3080', 'FS', 0]], { 'DATA-ENG': 4, 'OPS-CUT': 4 }, 0, 'cutover72', 60],
    ['A4020', 'Production Data Load & Trial Balance Sign-Off', '4.0 72h Cutover & Hypercare', 1, [['A4010', 'FS', 0]], { 'DATA-ENG': 4, 'QA-UAT': 3 }, 0, 'cutover72', 61],
    ['A4030', 'DNS Switch, API Cutover & Smoke Verify', '4.0 72h Cutover & Hypercare', 1, [['A4020', 'FS', 0]], { 'OPS-CUT': 6, 'ERP-DEV': 3 }, 0, 'cutover72', 62],
    ['M4040', 'Production Go-Live Open for Business', '4.0 72h Cutover & Hypercare', 0, [['A4030', 'FS', 0]], {}, 0, 'cutover72', 63],
    ['A4050', 'Week 1 War-Room Hypercare & P1 Triage', '4.0 72h Cutover & Hypercare', 5, [['M4040', 'FS', 0]], { 'OPS-CUT': 4, 'ERP-DEV': 4, 'QA-UAT': 3 }, 0, 'wd5', 63],
    ['A4060', 'First Live Payroll & Billing Batch Verify', '4.0 72h Cutover & Hypercare', 4, [['A4050', 'SS', 2]], { 'DATA-ENG': 3, 'QA-UAT': 3 }, 0, 'wd5', 65],
    ['A4070', 'Transition to BAU Support & Closeout', '4.0 72h Cutover & Hypercare', 3, [['A4050', 'FS', 0], ['A4060', 'FS', 0]], { 'OPS-CUT': 3 }, 0, 'wd5', 69],
    ['M4080', 'Hypercare Exit & BAU Handover', '4.0 72h Cutover & Hypercare', 0, [['A4070', 'FS', 0]], {}, 0, 'wd5', 72],
  ];
  return {
    key: 'erp-golive',
    name: 'Apex ERP Enterprise Go-Live & Cutover',
    code: 'AX-ERP-26',
    unit: 'wd',
    horizon: H,
    defaultCal: 'wd5',
    currency: 'USD',
    dataDate: 14,
    calendars,
    resources,
    activities: packActivities(raw, resources, 5200),
  };
}

function buildScratchStarter(name, code, defaultCal) {
  const H = 180;
  const calendars = buildStandardCalendars(H);
  const resources = [
    { id: 'LEAD-CRW', name: 'Primary Execution Crew', cap: 8, rate: 1400, unit: 'crew/d' },
    { id: 'QA-TEAM', name: 'QA & Handover Team', cap: 4, rate: 1500, unit: 'crew/d' },
  ];
  const cal = calendars[defaultCal] ? defaultCal : 'wd5';
  const raw = [
    ['M1000', 'Project Kick-off', '1.0 Mobilisation & Prep', 0, [], {}, 0, cal, 0],
    ['A1010', 'Scope Lock & Site Readiness', '1.0 Mobilisation & Prep', 5, [['M1000', 'FS', 0]], { 'LEAD-CRW': 4 }, 0, cal, 0],
    ['A1020', 'Procurement & Crew Mobilisation', '1.0 Mobilisation & Prep', 8, [['A1010', 'SS', 2]], { 'LEAD-CRW': 4 }, 0, cal, 2],
    ['A2010', 'Phase 1 Core Execution Work', '2.0 Main Delivery', 12, [['A1010', 'FS', 0], ['A1020', 'SS', 4]], { 'LEAD-CRW': 6 }, 0, cal, 6],
    ['A2020', 'Phase 2 Parallel Workfront', '2.0 Main Delivery', 10, [['A2010', 'SS', 4]], { 'LEAD-CRW': 6 }, 0, cal, 10],
    ['A2030', 'Integration & Pre-Commissioning', '2.0 Main Delivery', 6, [['A2010', 'FS', 0], ['A2020', 'FS', 0]], { 'LEAD-CRW': 4, 'QA-TEAM': 2 }, 0, cal, 20],
    ['A3010', 'Final Inspection & Punchlist', '3.0 Handover & Closeout', 4, [['A2030', 'FS', 0]], { 'QA-TEAM': 4 }, 0, cal, 26],
    ['M3020', 'Project Completion & Handover', '3.0 Handover & Closeout', 0, [['A3010', 'FS', 0]], {}, 0, cal, 30],
  ];
  return {
    key: 'scratch',
    name: name || 'New Structured Schedule',
    code: code || 'NEW-26',
    unit: 'wd',
    horizon: H,
    defaultCal: cal,
    currency: 'USD',
    dataDate: 0,
    calendars,
    resources,
    activities: packActivities(raw, resources, 4000),
  };
}

export function buildBlueprint(key) {
  if (key === 'epci-ti') {
    const p = buildEpciTiDemo();
    const std = buildStandardCalendars(p.horizon || 360);
    p.calendars = { ...std, ...(p.calendars || {}) };
    return p;
  }
  if (key === 'meupredio-fitout') return buildMeupredioFitout();
  if (key === 'plant-turnaround') return buildPlantTurnaround();
  if (key === 'erp-golive') return buildErpGolive();
  return buildScratchStarter();
}

export function blueprintStartDate(key) {
  const meta = SIMPLE_BLUEPRINTS.find(b => b.key === key);
  return (meta && meta.startDate) || '2026-06-15';
}

export function createPlanFromWizard({
  blueprintKey = 'meupredio-fitout',
  name,
  code,
  startISO,
  targetFinishISO,
  defaultCal = 'wd5',
  phaseCalOverrides = {},
  crewCaps = {},
  lockBaseline = true,
  schedule,
} = {}) {
  const base = blueprintKey === 'scratch'
    ? buildScratchStarter(name, code, defaultCal)
    : buildBlueprint(blueprintKey);

  const calKey = base.calendars && base.calendars[defaultCal] ? defaultCal : (base.defaultCal || 'wd5');
  const prevDefault = base.defaultCal || 'wd5';
  const project = {
    ...base,
    name: (name && String(name).trim()) || base.name,
    code: (code && String(code).trim()) || base.code,
    defaultCal: calKey,
    calendars: { ...buildStandardCalendars(base.horizon || 360), ...(base.calendars || {}) },
    resources: (base.resources || []).map(r => {
      const cap = crewCaps && crewCaps[r.id] != null ? Math.max(1, Math.round(Number(crewCaps[r.id]) || r.cap)) : r.cap;
      return { ...r, cap, ...('limit' in r ? { limit: cap } : {}) };
    }),
    activities: (base.activities || []).map(a => {
      let nextCal = a.cal || calKey;
      if (phaseCalOverrides && phaseCalOverrides[a.wbs]) nextCal = phaseCalOverrides[a.wbs];
      else if (calKey !== prevDefault) nextCal = calKey;
      return {
        ...a,
        cal: nextCal,
        preds: (a.preds || []).map(pr => ({ ...pr })),
        req: { ...(a.req || {}) },
      };
    }),
  };

  const cpm = schedule && typeof schedule.cpm === 'function' ? schedule.cpm(project) : solveCPM(project);
  if (lockBaseline && cpm && cpm.ok) {
    for (const a of project.activities) {
      if (a.id in cpm.S) {
        a.blStart = cpm.S[a.id];
        a.blFinish = cpm.F[a.id];
        a.blDur = a.dur || 0;
      }
    }
  }

  const start = startISO || blueprintStartDate(blueprintKey);
  const makespan = cpm && cpm.ok ? Math.round(cpm.makespan || 0) : 0;
  const finishISO = makespan > 0 ? isoAddDays(start, makespan) : start;
  let deltaVsTarget = null;
  if (targetFinishISO && /^\d{4}-\d{2}-\d{2}$/.test(targetFinishISO)) {
    const tMs = Date.parse(targetFinishISO + 'T00:00:00Z');
    const fMs = Date.parse(finishISO + 'T00:00:00Z');
    if (Number.isFinite(tMs) && Number.isFinite(fMs)) deltaVsTarget = Math.round((fMs - tMs) / 86400000);
  }
  const criticalCount = cpm && cpm.ok && cpm.TF
    ? project.activities.filter(a => Number(cpm.TF[a.id] ?? 1) <= 0).length
    : 0;
  const overloadCount = cpm && cpm.ok && Array.isArray(cpm.overloads) ? cpm.overloads.length : 0;

  return {
    project,
    cpm,
    startISO: start,
    targetFinishISO: targetFinishISO || '',
    finishISO,
    deltaVsTarget,
    criticalCount,
    overloadCount,
  };
}

function compactCalendars(cals) {
  const out = {};
  for (const [k, c] of Object.entries(cals || {})) {
    const preset = SIMPLE_CALENDAR_PRESETS.find(p => p.id === k);
    out[k] = {
      id: (c && c.id) || k,
      name: (c && c.name) || (preset && preset.name) || k,
      workdays: (c && Array.isArray(c.workdays) && c.workdays.length === 7)
        ? c.workdays
        : (preset ? preset.workdays : [1, 1, 1, 1, 1, 0, 0]),
    };
  }
  return out;
}

export function serializeSnapshots(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 6).map((sn) => {
    if (!sn || !sn.data) return { id: sn?.id || '', label: sn?.label || '', when: sn?.when || '', acts: sn?.acts || 0, startDate: sn?.startDate || '' };
    const p = sn.data;
    return {
      id: sn.id,
      label: sn.label,
      when: sn.when,
      acts: (p.activities || []).length,
      startDate: sn.startDate || '',
      data: {
        key: p.key || '',
        name: p.name || 'Schedule',
        code: p.code || '',
        unit: p.unit || 'wd',
        horizon: p.horizon || 360,
        defaultCal: p.defaultCal || 'wd5',
        currency: p.currency || 'USD',
        dataDate: Number.isFinite(p.dataDate) ? p.dataDate : 0,
        calSpecs: compactCalendars(p.calendars),
        resources: (p.resources || []).map(r => ({ ...r })),
        activities: (p.activities || []).map(a => ({
          ...a,
          preds: (a.preds || []).map(pr => ({ ...pr })),
          req: { ...(a.req || {}) },
        })),
      },
    };
  });
}

export function deserializeSnapshots(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter(Boolean).map((sn) => {
    if (!sn.data || !Array.isArray(sn.data.activities)) return sn;
    const p = sn.data;
    const H = Number(p.horizon) || 360;
    const calendars = buildStandardCalendars(H);
    const specs = p.calSpecs || p.calendars || {};
    for (const [k, c] of Object.entries(specs)) {
      if (c && Array.isArray(c.workdays) && c.workdays.length === 7) {
        calendars[k] = makeCalendar(c.id || k, c.name || k, c.workdays, 0, H);
      }
    }
    const { calSpecs: _drop, ...rest } = p;
    void _drop;
    return {
      ...sn,
      acts: p.activities.length,
      data: {
        ...rest,
        horizon: H,
        calendars,
      },
    };
  });
}
