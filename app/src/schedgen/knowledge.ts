// SchedGen seed knowledge (docs/requirements/schedgen.prd.md): the prior the learned pattern library refines. Synthetic, hand-written from
// public planning practice: no client, project, site or person names, no client numbers. Pure data plus three readers.
//
// Contract
//   ROLES      { id: [name, 'labour' | 'equipment', rate per hour] }            crews are built from these
//   MATERIALS  { id: [name, unit, price per unit] }
//   TYPES      { id: { n name, ph phase, u unit, p production per crew-day (0 = fixed duration), f fixed working days, c crew 'ROLE:n ...',
//                      m materials 'MAT:qty-per-unit ...', cc cost centre, tp [optimistic, pessimistic] duration ratios, kw keywords } }
//   PHASES     { id: name }                                                      the second WBS level
//   INDUSTRIES { id: { label, detect, driver { key, unit, dflt, min, max, perMillion }, zone { name, per }, cal { week, hours }, weather,
//                      currency, items [[type, qty, mode, suffix?]] } }       mode 'z' per zone, 's' times the size, 'f' fixed qty
//   industryOf(text)  -> industry id from a brief ('generic' when nothing matches)
//   crewOf(spec)      -> { ROLE: n } of a crew string;  matsOf(spec) -> { MAT: qty per unit }
// Durations and lags are integer working days (CLAUDE.md); production rates are units per crew per working day.

export type RoleTuple = [string, 'labour' | 'equipment', number];
export type MaterialTuple = [string, string, number];

export interface WorkTypeDef {
  n: string;
  ph: string;
  u: string;
  p: number;
  f: number;
  c: string;
  m: string;
  cc: string;
  tp: [number, number];
  kw: string;
}

export type IndustryItemTuple = [string, number, 'z' | 's' | 'f'] | [string, number, 'z' | 's' | 'f', string];

export interface IndustryDef {
  label: string;
  detect: RegExp;
  driver: { key: string; unit: string; dflt: number; min: number; max: number; perMillion: number };
  zone: { name: string; per: number };
  cal: { week: number[]; hours: number };
  weather: number;
  currency: string;
  items: IndustryItemTuple[];
}

export const ROLES: Record<string, RoleTuple> = {
  LAB: ['Labourer', 'labour', 28], CAR: ['Carpenter', 'labour', 38], STF: ['Steel fixer', 'labour', 40], CON: ['Concreter', 'labour', 36],
  ELE: ['Electrician', 'labour', 48], PFT: ['Pipefitter', 'labour', 50], WEL: ['Welder', 'labour', 55], RIG: ['Rigger', 'labour', 46],
  SCA: ['Scaffolder', 'labour', 40], PAI: ['Painter', 'labour', 34], OPR: ['Plant operator', 'labour', 42], ENG: ['Engineer', 'labour', 75],
  SUP: ['Supervisor', 'labour', 65], QAI: ['QA/QC inspector', 'labour', 60], SUR: ['Surveyor', 'labour', 52], MEC: ['Mechanical fitter', 'labour', 50],
  INS: ['Insulator', 'labour', 38], DRV: ['Driver', 'labour', 32], DIV: ['Diver', 'labour', 90], TEC: ['Commissioning technician', 'labour', 70],
  MAS: ['Mason', 'labour', 36], DRY: ['Drylining fitter', 'labour', 38], MIN: ['Miner', 'labour', 45], BLS: ['Shotfirer', 'labour', 55],
  MET: ['Medical equipment technician', 'labour', 72], HSE: ['HSE officer', 'labour', 58], PLN: ['Planner', 'labour', 70],
  EXC: ['Excavator', 'equipment', 95], DOZ: ['Dozer', 'equipment', 110], GRD: ['Grader', 'equipment', 105], ROL: ['Roller', 'equipment', 70],
  TRK: ['Dump truck', 'equipment', 65], CRN: ['Mobile crane', 'equipment', 160], TCR: ['Tower crane', 'equipment', 140], PMP: ['Concrete pump', 'equipment', 120],
  PIL: ['Piling rig', 'equipment', 220], PAV: ['Asphalt paver', 'equipment', 150], SBM: ['Sideboom', 'equipment', 130], HDD: ['HDD rig', 'equipment', 400],
  BAR: ['Crane barge', 'equipment', 900], HLV: ['Heavy lift vessel', 'equipment', 4500], DSV: ['Dive support vessel', 'equipment', 2200],
  W2W: ['Walk-to-work vessel', 'equipment', 1600], DRL: ['Drill rig', 'equipment', 180], LHD: ['Loader', 'equipment', 90], MAN: ['Manlift', 'equipment', 25],
  WEM: ['Welding machine', 'equipment', 12], PDR: ['Pile driver', 'equipment', 85], TLH: ['Telehandler', 'equipment', 45], BLT: ['Bolt tensioning kit', 'equipment', 20],
  HYD: ['Hydrojetting unit', 'equipment', 60],
};

export const MATERIALS: Record<string, MaterialTuple> = {
  CONC: ['Concrete', 'm3', 140], REB: ['Reinforcement', 't', 950], STL: ['Structural steel', 't', 2600], ASPH: ['Asphalt', 't', 85],
  AGG: ['Aggregate', 't', 22], FUEL: ['Fuel', 'l', 1.4], PIPE: ['Line pipe', 'm', 180], CAB: ['Cable', 'm', 14], PNL: ['PV module', 'ea', 110],
  FRMW: ['Formwork', 'm2', 18], BLKW: ['Blockwork', 'm2', 30], PLBD: ['Plasterboard', 'm2', 12], PNTL: ['Paint', 'l', 9], INSL: ['Insulation', 'm2', 22],
  EXPL: ['Explosives', 'kg', 4.5], VALV: ['Valve', 'ea', 2400], MEPK: ['MEP materials kit', 'm2', 85], GSKT: ['Gasket set', 'ea', 35], CUPP: ['Copper pipe', 'm', 38],
};

export const PHASES: Record<string, string> = {
  PRE: 'Preliminaries and mobilisation', ENG: 'Engineering and approvals', PRO: 'Procurement and fabrication', SIT: 'Site preparation and earthworks',
  SUB: 'Substructure and foundations', STR: 'Structure', ENV: 'Envelope', MEP: 'Services (MEP)', FIN: 'Finishes', EXT: 'External works',
  LIN: 'Linear works', INS: 'Installation', HUC: 'Hook-up', SHD: 'Shutdown execution', COM: 'Testing and commissioning', CLO: 'Handover and close-out',
};

const T = (n: string, ph: string, u: string, p: number, f: number, c: string, m: string, cc: string, tp: [number, number], kw: string): WorkTypeDef => ({ n, ph, u, p, f, c, m, cc, tp, kw });
export const TYPES: Record<string, WorkTypeDef> = {
  MOB: T('Mobilisation and site setup', 'PRE', 'lot', 0, 10, 'LAB:4 SUP:1 TRK:1 CRN:1', '', 'Indirects', [0.8, 1.5], 'mobilisation mobilization mobilise site setup establishment welfare'),
  DEM: T('Demobilisation and site clearance', 'CLO', 'lot', 0, 7, 'LAB:4 TRK:1', '', 'Indirects', [0.8, 1.4], 'demobilisation demobilization demob site clearance'),
  DES: T('Detailed design', 'ENG', 'lot', 0, 30, 'ENG:4 PLN:1', '', 'Engineering', [0.85, 1.6], 'design detailed engineering drawings ifc'),
  APR: T('Approvals and permits', 'ENG', 'lot', 0, 20, 'ENG:1', '', 'Engineering', [0.8, 2.0], 'approval approvals permit permits consent authority'),
  SHD: T('Shop drawings and submittals', 'ENG', 'lot', 0, 20, 'ENG:2', '', 'Engineering', [0.85, 1.5], 'shop drawings submittal submittals'),
  PRC: T('Procurement of long-lead items', 'PRO', 'lot', 0, 40, 'ENG:1', '', 'Procurement', [0.9, 1.6], 'procurement procure purchase order long lead delivery supply'),
  FAB: T('Fabrication', 'PRO', 't', 6, 0, 'WEL:4 RIG:2 MEC:2 CRN:1', 'STL:1', 'Fabrication', [0.85, 1.4], 'fabrication fabricate fab yard'),
  DEL: T('Delivery to site', 'PRO', 'lot', 0, 8, 'DRV:2 TRK:2', '', 'Procurement', [0.8, 1.8], 'delivery transport shipping deliver'),
  SET: T('Setting out and survey', 'SIT', 'lot', 0, 5, 'SUR:2 LAB:1', '', 'Direct works', [0.8, 1.3], 'setting out survey surveying set-out layout'),
  CLR: T('Site clearance and grubbing', 'SIT', 'm2', 2500, 0, 'LAB:3 DOZ:1 TRK:1', 'FUEL:0.05', 'Direct works', [0.8, 1.4], 'clearance clearing grubbing strip topsoil'),
  EXV: T('Excavation and earthworks', 'SIT', 'm3', 600, 0, 'EXC:1 TRK:3 OPR:1 LAB:2', 'FUEL:0.6', 'Direct works', [0.8, 1.5], 'excavation excavate earthworks cut dig bulk'),
  FIL: T('Fill and compaction', 'SIT', 'm3', 500, 0, 'DOZ:1 ROL:1 TRK:2 LAB:2', 'AGG:1.8 FUEL:0.4', 'Direct works', [0.8, 1.4], 'fill backfill compaction embankment'),
  PIL: T('Piling', 'SUB', 'm', 120, 0, 'PIL:1 OPR:1 LAB:3 CRN:1', 'CONC:0.5 REB:0.04', 'Direct works', [0.8, 1.6], 'piling piles pile bored driven cfa'),
  FND: T('Foundations and pile caps', 'SUB', 'm3', 25, 0, 'CAR:4 STF:3 CON:4 PMP:1', 'CONC:1.03 REB:0.11 FRMW:4', 'Direct works', [0.85, 1.4], 'foundation foundations footing footings pile cap raft'),
  SLB: T('Ground slab', 'SUB', 'm2', 250, 0, 'CON:5 STF:2 PMP:1', 'CONC:0.2 REB:0.02', 'Direct works', [0.85, 1.3], 'ground slab slab on grade floor slab'),
  FRM: T('Concrete frame', 'STR', 'm2', 70, 0, 'CAR:6 STF:4 CON:4 TCR:1 PMP:1', 'CONC:0.3 REB:0.035 FRMW:2.2', 'Direct works', [0.85, 1.35], 'frame columns slab level floor superstructure concrete structure'),
  SST: T('Structural steel erection', 'STR', 't', 12, 0, 'RIG:4 WEL:2 CRN:1', 'STL:1', 'Direct works', [0.85, 1.4], 'steel erection structural steelwork'),
  ROF: T('Roof structure and covering', 'ENV', 'm2', 120, 0, 'CAR:4 RIG:2 CRN:1', 'INSL:1.05', 'Direct works', [0.85, 1.4], 'roof roofing covering'),
  FAC: T('Facade and curtain wall', 'ENV', 'm2', 45, 0, 'RIG:3 LAB:2 MAN:2', '', 'Subcontract', [0.85, 1.5], 'facade curtain wall cladding glazing envelope'),
  WPR: T('Waterproofing', 'ENV', 'm2', 200, 0, 'LAB:3', 'INSL:1.1', 'Subcontract', [0.85, 1.4], 'waterproofing membrane watertight'),
  BLK: T('Blockwork and partitions', 'FIN', 'm2', 60, 0, 'MAS:4 LAB:2', 'BLKW:1', 'Direct works', [0.85, 1.35], 'blockwork partitions masonry walls brickwork'),
  DRY: T('Drylining and ceilings', 'FIN', 'm2', 90, 0, 'DRY:4 LAB:1', 'PLBD:2.1', 'Subcontract', [0.85, 1.35], 'drylining ceilings plasterboard partitions'),
  MP1: T('MEP first fix', 'MEP', 'm2', 120, 0, 'ELE:3 PFT:3 LAB:1', 'MEPK:0.5 CAB:2', 'Subcontract', [0.85, 1.45], 'first fix mep electrical plumbing containment rough-in'),
  MP2: T('MEP second fix', 'MEP', 'm2', 150, 0, 'ELE:3 PFT:2', 'MEPK:0.5', 'Subcontract', [0.85, 1.4], 'second fix fittings final fix'),
  HVA: T('HVAC ductwork and plant', 'MEP', 'm2', 110, 0, 'MEC:3 PFT:2 LAB:1', 'MEPK:0.3', 'Subcontract', [0.85, 1.45], 'hvac ductwork ventilation air conditioning chiller ahu'),
  LFT: T('Lift installation', 'MEP', 'ea', 0.05, 0, 'MEC:3 RIG:1', '', 'Subcontract', [0.85, 1.4], 'lift lifts elevator escalator'),
  FLR: T('Floor finishes and joinery', 'FIN', 'm2', 100, 0, 'CAR:3 LAB:2', '', 'Direct works', [0.85, 1.35], 'floor finishes joinery tiling flooring screed'),
  PNT: T('Painting and decoration', 'FIN', 'm2', 250, 0, 'PAI:4', 'PNTL:0.25', 'Direct works', [0.85, 1.3], 'painting paint decoration decorating coating'),
  EXW: T('External works and landscaping', 'EXT', 'm2', 300, 0, 'LAB:4 EXC:1 TRK:1', 'AGG:0.2', 'Direct works', [0.85, 1.5], 'external works landscaping paving hardstanding'),
  TST: T('Testing and inspection', 'COM', 'lot', 0, 8, 'QAI:2 TEC:2 ENG:1', '', 'Commissioning', [0.8, 1.6], 'testing test inspection witness'),
  COM: T('Commissioning', 'COM', 'lot', 0, 15, 'TEC:4 ENG:2', '', 'Commissioning', [0.8, 1.7], 'commissioning commission start-up energisation'),
  SNG: T('Snagging and defects', 'CLO', 'lot', 0, 10, 'LAB:4 SUP:1', '', 'Indirects', [0.8, 1.6], 'snagging snag defects punch list'),
  HOV: T('Handover documentation', 'CLO', 'lot', 0, 8, 'ENG:2 PLN:1', '', 'Indirects', [0.8, 1.5], 'handover documentation as-built o&m manuals close-out completion'),
  DRN: T('Drainage construction', 'LIN', 'm', 40, 0, 'EXC:1 LAB:4 TRK:1', 'CONC:0.3 AGG:1', 'Direct works', [0.85, 1.5], 'drainage drain culvert storm sewer'),
  SBB: T('Sub-base and base course', 'LIN', 'm3', 400, 0, 'GRD:1 ROL:1 TRK:3 LAB:2', 'AGG:2 FUEL:0.3', 'Direct works', [0.85, 1.4], 'sub-base subbase base course stone bed granular'),
  ASP: T('Asphalt surfacing', 'LIN', 't', 350, 0, 'PAV:1 ROL:2 TRK:3 LAB:4', 'ASPH:1 FUEL:0.2', 'Direct works', [0.85, 1.4], 'asphalt surfacing wearing course binder paving bitumen'),
  MRK: T('Road marking and signage', 'LIN', 'm', 1200, 0, 'LAB:3 DRV:1', 'PNTL:0.05', 'Subcontract', [0.85, 1.3], 'road marking markings signage signs barriers'),
  BRP: T('Pier and abutment construction', 'SUB', 'm3', 18, 0, 'CAR:5 STF:4 CON:4 CRN:1', 'CONC:1.03 REB:0.14 FRMW:5', 'Direct works', [0.85, 1.5], 'pier piers abutment abutments substructure'),
  BRG: T('Girder erection', 'STR', 'ea', 4, 0, 'RIG:4 CRN:2', 'STL:25', 'Direct works', [0.85, 1.5], 'girder girders beam erection launch'),
  DCK: T('Deck slab', 'STR', 'm2', 60, 0, 'CAR:5 STF:4 CON:4 PMP:1', 'CONC:0.25 REB:0.04 FRMW:1.1', 'Direct works', [0.85, 1.4], 'deck slab bridge deck'),
  PRP: T('Parapets, joints and bearings', 'FIN', 'm', 25, 0, 'CAR:3 RIG:2', 'STL:0.05', 'Direct works', [0.85, 1.4], 'parapet parapets expansion joint bearings'),
  ROW: T('Right-of-way clearing and grading', 'LIN', 'km', 0.8, 0, 'DOZ:1 EXC:1 GRD:1 LAB:4', 'FUEL:400', 'Direct works', [0.85, 1.5], 'right-of-way row clearing grading'),
  STG: T('Pipe stringing', 'LIN', 'km', 1.2, 0, 'TRK:3 SBM:1 RIG:2', 'PIPE:1000', 'Direct works', [0.85, 1.4], 'stringing string pipe haul'),
  WLD: T('Mainline welding', 'LIN', 'km', 0.6, 0, 'WEL:6 WEM:6 RIG:2 SBM:1', '', 'Direct works', [0.85, 1.5], 'welding weld mainline tie-in joint'),
  NDT: T('NDT and field joint coating', 'LIN', 'km', 0.8, 0, 'QAI:3 LAB:2', '', 'Direct works', [0.85, 1.4], 'ndt radiography ultrasonic field joint coating'),
  TRN: T('Trenching', 'LIN', 'km', 0.5, 0, 'EXC:2 LAB:3 OPR:2', 'FUEL:600', 'Direct works', [0.85, 1.6], 'trench trenching ditching'),
  LWR: T('Lowering-in and backfill', 'LIN', 'km', 0.7, 0, 'SBM:3 EXC:1 LAB:4', '', 'Direct works', [0.85, 1.5], 'lowering lower-in backfill padding'),
  HDC: T('HDD crossing', 'LIN', 'm', 60, 0, 'HDD:1 ENG:1 LAB:4', 'PIPE:1', 'Subcontract', [0.8, 2.0], 'hdd directional drilling crossing bore'),
  HYT: T('Hydrotest and dewatering', 'COM', 'km', 3, 0, 'TEC:3 LAB:3', '', 'Commissioning', [0.8, 1.8], 'hydrotest hydrostatic pressure test dewatering drying'),
  RST: T('Reinstatement', 'CLO', 'km', 1, 0, 'DOZ:1 LAB:4', '', 'Direct works', [0.85, 1.4], 'reinstatement restoration reinstate'),
  CPS: T('Cathodic protection', 'LIN', 'km', 2, 0, 'ELE:2 LAB:2', 'CAB:30', 'Subcontract', [0.85, 1.4], 'cathodic protection cp anode'),
  PPD: T('PV pile driving', 'SUB', 'ea', 300, 0, 'PDR:2 OPR:2 LAB:3', 'STL:0.06', 'Direct works', [0.85, 1.5], 'pile driving ramming pv piles'),
  MTS: T('Mounting structure assembly', 'STR', 'MWp', 0.25, 0, 'LAB:8 MEC:2 TLH:1', 'STL:40', 'Direct works', [0.85, 1.4], 'mounting structure tracker table racking'),
  MOD: T('PV module installation', 'INS', 'MWp', 0.3, 0, 'LAB:10 ELE:1 TLH:1', 'PNL:1850', 'Direct works', [0.85, 1.4], 'module modules panel panels pv installation'),
  DCC: T('DC cabling and stringing', 'MEP', 'MWp', 0.35, 0, 'ELE:6 LAB:2', 'CAB:8000', 'Direct works', [0.85, 1.4], 'dc cabling string combiner'),
  INV: T('Inverter and transformer stations', 'MEP', 'ea', 0.5, 0, 'ELE:4 CRN:1', 'CAB:200', 'Subcontract', [0.85, 1.5], 'inverter inverters transformer station skid'),
  ACC: T('AC cabling and trenching', 'MEP', 'm', 300, 0, 'EXC:1 ELE:3 LAB:3', 'CAB:1.05', 'Direct works', [0.85, 1.5], 'ac cable cabling mv trench'),
  SBS: T('Substation and grid connection', 'COM', 'lot', 0, 40, 'ELE:6 ENG:2 CRN:1', 'CAB:500', 'Subcontract', [0.85, 1.8], 'substation grid connection switchyard energisation'),
  FBJ: T('Module and jacket fabrication', 'PRO', 't', 8, 0, 'WEL:6 RIG:3 CRN:1', 'STL:1', 'Fabrication', [0.85, 1.4], 'jacket topside module fabrication yard'),
  LOD: T('Loadout and sea-fastening', 'INS', 'ea', 0, 6, 'RIG:6 CRN:1', '', 'Marine', [0.8, 1.6], 'loadout load-out seafastening sea-fastening'),
  SAI: T('Transport and tow-out', 'INS', 'ea', 0, 5, 'BAR:1', 'FUEL:9000', 'Marine', [0.8, 2.2], 'transport tow tow-out sail away transit'),
  OFI: T('Offshore lift and installation', 'INS', 'ea', 0.25, 0, 'HLV:1 RIG:6', 'FUEL:30000', 'Marine', [0.8, 2.0], 'offshore lift installation heavy lift set'),
  SBT: T('Subsea tie-in and spools', 'INS', 'ea', 0.2, 0, 'DSV:1 DIV:6', 'FUEL:12000', 'Marine', [0.8, 2.2], 'subsea tie-in spool spools riser'),
  HUP: T('Hook-up of piping and electrical', 'HUC', 'ea', 0.08, 0, 'PFT:6 ELE:4 SCA:2 W2W:1', 'PIPE:40 CAB:800', 'Hook-up', [0.85, 1.6], 'hook-up hookup hook up huc piping electrical'),
  MCP: T('Mechanical completion and punch', 'HUC', 'ea', 0.2, 0, 'QAI:3 TEC:2', '', 'Hook-up', [0.8, 1.6], 'mechanical completion punch walkdown mc'),
  PCO: T('Pre-commissioning', 'COM', 'ea', 0.15, 0, 'TEC:4', '', 'Commissioning', [0.8, 1.7], 'pre-commissioning precommissioning flushing leak test loop'),
  TAP: T('Turnaround planning and scope freeze', 'ENG', 'lot', 0, 40, 'PLN:3 ENG:2', '', 'Engineering', [0.9, 1.4], 'scope freeze work pack planning turnaround'),
  TPS: T('Pre-shutdown scaffolding and preparation', 'PRE', 'ea', 4, 0, 'SCA:6 LAB:2', '', 'Indirects', [0.85, 1.4], 'scaffold scaffolding pre-shutdown preparation'),
  SDN: T('Shutdown, depressurise and purge', 'SHD', 'lot', 0, 3, 'TEC:4 HSE:1', '', 'Shutdown', [0.8, 1.6], 'shutdown shut down depressurise purge cool down'),
  BLI: T('Blinding and isolation', 'SHD', 'ea', 25, 0, 'PFT:4 BLT:2', 'GSKT:1', 'Shutdown', [0.85, 1.5], 'blinding blind isolation isolate spade'),
  OPN: T('Equipment opening and cleaning', 'SHD', 'ea', 1.5, 0, 'MEC:4 HYD:1 LAB:2', '', 'Shutdown', [0.85, 1.6], 'opening open cleaning hydrojet manway'),
  INP: T('Inspection', 'SHD', 'ea', 3, 0, 'QAI:3', '', 'Shutdown', [0.8, 1.5], 'inspection inspect ndt thickness'),
  REP: T('Repairs and replacement', 'SHD', 'ea', 0.8, 0, 'WEL:4 PFT:4 CRN:1', 'VALV:0.3 GSKT:4', 'Shutdown', [0.85, 2.0], 'repair repairs replacement replace retube'),
  BOX: T('Box-up and leak test', 'SHD', 'ea', 2, 0, 'MEC:4 BLT:2 TEC:1', 'GSKT:4', 'Shutdown', [0.85, 1.5], 'box-up box up close leak test reinstate'),
  DBI: T('Deblinding', 'SHD', 'ea', 30, 0, 'PFT:4', '', 'Shutdown', [0.85, 1.4], 'deblinding deblind remove blinds'),
  STU: T('Start-up and handback', 'COM', 'lot', 0, 4, 'TEC:6 ENG:2', '', 'Commissioning', [0.8, 1.8], 'start-up startup handback hand back restart'),
  HRD: T('Haul road construction', 'LIN', 'km', 0.25, 0, 'DOZ:1 GRD:1 ROL:1 TRK:4 EXC:1', 'AGG:2500 FUEL:300', 'Direct works', [0.85, 1.5], 'haul road access road'),
  PST: T('Pre-strip and overburden removal', 'SIT', 'kbcm', 4, 0, 'EXC:1 TRK:5 DOZ:1', 'FUEL:900', 'Direct works', [0.85, 1.5], 'pre-strip prestrip overburden waste stripping'),
  DAB: T('Drill and blast', 'SIT', 'kbcm', 6, 0, 'DRL:2 BLS:2 MIN:2', 'EXPL:450', 'Direct works', [0.85, 1.6], 'drill blast blasting drilling'),
  PLT: T('Process plant structural and mechanical', 'STR', 't', 8, 0, 'RIG:4 WEL:3 MEC:3 CRN:1', 'STL:1', 'Direct works', [0.85, 1.5], 'process plant crusher mill structural mechanical'),
  CNV: T('Conveyor installation', 'INS', 'm', 35, 0, 'MEC:4 RIG:2 CRN:1', 'STL:0.15', 'Direct works', [0.85, 1.5], 'conveyor conveyors belt'),
  TSF: T('Tailings dam embankment', 'SIT', 'm3', 900, 0, 'EXC:2 TRK:4 ROL:1 DOZ:1', 'FUEL:0.5', 'Direct works', [0.85, 1.6], 'tailings tsf dam embankment'),
  MGS: T('Medical gas pipework', 'MEP', 'm2', 90, 0, 'PFT:3', 'CUPP:0.4', 'Subcontract', [0.85, 1.45], 'medical gas oxygen vacuum pipework'),
  MEQ: T('Medical equipment installation', 'INS', 'ea', 2, 0, 'MET:2 ELE:1', '', 'Equipment', [0.85, 1.6], 'medical equipment imaging mri ct installation'),
  CLN: T('Theatre and cleanroom fit-out', 'FIN', 'm2', 25, 0, 'DRY:3 MEC:2 ELE:2', 'PLBD:2.5 MEPK:1', 'Subcontract', [0.85, 1.5], 'theatre operating cleanroom clean room isolation'),
  NCS: T('Nurse call and low-voltage systems', 'MEP', 'm2', 160, 0, 'ELE:3', 'CAB:3', 'Subcontract', [0.85, 1.4], 'nurse call low voltage data security bms'),
  VAL: T('Validation and infection-control clean', 'COM', 'lot', 0, 10, 'QAI:2 TEC:2 LAB:4', '', 'Commissioning', [0.8, 1.6], 'validation infection control clean deep clean'),
};

// Industries. Items run in phase order; a 'z' item repeats per zone (floor, section, block, module, unit, ward), the zones of one item chained by
// crew flow. qty: per zone ('z'), per size unit ('s') or fixed ('f').
const W5 = [1, 1, 1, 1, 1, 0, 0], W6 = [1, 1, 1, 1, 1, 1, 0], W7 = [1, 1, 1, 1, 1, 1, 1];
export const INDUSTRIES: Record<string, IndustryDef> = {
  building: {
    label: 'Commercial building', detect: /\b(building|office|tower|apartments?|high-rise|storeys?|floors?|mixed-use|commercial|retail|school|hotel)\b/i,
    driver: { key: 'floors', unit: 'floors', dflt: 8, min: 1, max: 60, perMillion: 0.45 }, zone: { name: 'Level', per: 1 }, cal: { week: W5, hours: 8 }, weather: 0.02, currency: 'USD',
    items: [['MOB', 1, 'f'], ['DES', 1, 'f'], ['APR', 1, 'f'], ['SHD', 1, 'f'], ['PRC', 1, 'f', 'facade'], ['PRC', 1, 'f', 'lifts'], ['PRC', 1, 'f', 'MEP plant'],
      ['SET', 1, 'f'], ['EXV', 900, 's'], ['PIL', 140, 's'], ['FND', 70, 's'], ['SLB', 1800, 'f'], ['FRM', 1500, 'z'], ['ROF', 1800, 'f'], ['FAC', 600, 'z'], ['WPR', 1800, 'f'],
      ['MP1', 1500, 'z'], ['HVA', 1500, 'z'], ['BLK', 400, 'z'], ['DRY', 900, 'z'], ['MP2', 1500, 'z'], ['LFT', 0.25, 's'], ['FLR', 1300, 'z'], ['PNT', 3000, 'z'],
      ['EXW', 3000, 'f'], ['TST', 1, 'f'], ['COM', 1, 'f'], ['SNG', 1, 'f'], ['HOV', 1, 'f'], ['DEM', 1, 'f']],
  },
  civil: {
    label: 'Bridge and civil works', detect: /\b(bridge|viaduct|flyover|overpass|culvert|civil|interchange|underpass)\b/i,
    driver: { key: 'spans', unit: 'spans', dflt: 6, min: 1, max: 60, perMillion: 0.5 }, zone: { name: 'Span', per: 1 }, cal: { week: W6, hours: 10 }, weather: 0.05, currency: 'USD',
    items: [['MOB', 1, 'f'], ['DES', 1, 'f'], ['APR', 1, 'f'], ['PRC', 1, 'f', 'bearings and girders'], ['FAB', 120, 's', 'girders'], ['SET', 1, 'f'], ['CLR', 4000, 'f'], ['EXV', 1500, 's'],
      ['PIL', 240, 'z'], ['FND', 120, 'z'], ['BRP', 140, 'z'], ['BRG', 6, 'z'], ['DCK', 420, 'z'], ['PRP', 70, 'z'], ['DRN', 300, 'f'], ['SBB', 1200, 'f'], ['ASP', 900, 'f'],
      ['MRK', 2000, 'f'], ['TST', 1, 'f', 'load test'], ['SNG', 1, 'f'], ['HOV', 1, 'f'], ['DEM', 1, 'f']],
  },
  road: {
    label: 'Road construction', detect: /\b(road|highway|motorway|carriageway|pavement|asphalt|km\s+road)\b/i,
    driver: { key: 'km', unit: 'km', dflt: 1, min: 0.2, max: 200, perMillion: 0.6 }, zone: { name: 'Section', per: 0.25 }, cal: { week: W6, hours: 10 }, weather: 0.05, currency: 'USD',
    items: [['MOB', 1, 'f'], ['SET', 1, 'f'], ['CLR', 6000, 'z'], ['EXV', 2500, 'z'], ['DRN', 220, 'z'], ['FIL', 1800, 'z'], ['SBB', 1300, 'z'], ['ASP', 900, 'z'], ['MRK', 500, 'z'],
      ['TST', 1, 'f'], ['SNG', 1, 'f'], ['HOV', 1, 'f'], ['DEM', 1, 'f']],
  },
  offshore: {
    label: 'Offshore hook-up and commissioning', detect: /\b(offshore|platform|jacket|topside|subsea|fpso|hook-?up|huc|wellhead)\b/i,
    driver: { key: 'modules', unit: 'modules', dflt: 4, min: 1, max: 30, perMillion: 0.05 }, zone: { name: 'Module', per: 1 }, cal: { week: W7, hours: 12 }, weather: 0.12, currency: 'USD',
    items: [['MOB', 1, 'f'], ['DES', 1, 'f'], ['PRC', 1, 'f', 'long-lead equipment'], ['FBJ', 650, 'z'], ['LOD', 1, 'z'], ['SAI', 1, 'z'], ['OFI', 1, 'z'], ['SBT', 2, 's'],
      ['HUP', 1, 'z'], ['MCP', 1, 'z'], ['PCO', 1, 'z'], ['COM', 1, 'f'], ['TST', 1, 'f', 'integrated system test'], ['HOV', 1, 'f'], ['DEM', 1, 'f']],
  },
  turnaround: {
    label: 'Refinery turnaround', detect: /\b(turnaround|shutdown|refinery|outage|revamp|tar|cracker|reformer)\b/i,
    driver: { key: 'units', unit: 'process units', dflt: 4, min: 1, max: 20, perMillion: 0.25 }, zone: { name: 'Unit', per: 1 }, cal: { week: W7, hours: 12 }, weather: 0, currency: 'USD',
    items: [['TAP', 1, 'f'], ['PRC', 1, 'f', 'turnaround materials'], ['TPS', 40, 'z'], ['SDN', 1, 'z'], ['BLI', 60, 'z'], ['OPN', 12, 'z'], ['INP', 12, 'z'], ['REP', 8, 'z'], ['BOX', 12, 'z'],
      ['DBI', 60, 'z'], ['STU', 1, 'z'], ['HOV', 1, 'f'], ['DEM', 1, 'f']],
  },
  solar: {
    label: 'Solar farm', detect: /\b(solar|pv|photovoltaic|mwp|tracker|renewable)\b/i,
    driver: { key: 'MWp', unit: 'MWp', dflt: 20, min: 1, max: 1000, perMillion: 1.1 }, zone: { name: 'Block', per: 5 }, cal: { week: W6, hours: 10 }, weather: 0.04, currency: 'USD',
    items: [['MOB', 1, 'f'], ['DES', 1, 'f'], ['APR', 1, 'f'], ['PRC', 1, 'f', 'modules and inverters'], ['SET', 1, 'f'], ['CLR', 20000, 'z'], ['PPD', 1700, 'z'], ['MTS', 5, 'z'], ['MOD', 5, 'z'],
      ['DCC', 5, 'z'], ['INV', 2, 'z'], ['ACC', 1500, 'z'], ['SBS', 1, 'f'], ['TST', 1, 'f'], ['COM', 1, 'f'], ['HOV', 1, 'f'], ['DEM', 1, 'f']],
  },
  pipeline: {
    label: 'Pipeline', detect: /\b(pipeline|pipe\s*line|spread|mainline|gas line|oil line|hdd)\b/i,
    driver: { key: 'km', unit: 'km', dflt: 12, min: 1, max: 1500, perMillion: 0.4 }, zone: { name: 'Spread section', per: 4 }, cal: { week: W6, hours: 10 }, weather: 0.06, currency: 'USD',
    items: [['MOB', 1, 'f'], ['DES', 1, 'f'], ['APR', 1, 'f'], ['PRC', 1, 'f', 'line pipe'], ['SET', 1, 'f'], ['ROW', 4, 'z'], ['STG', 4, 'z'], ['WLD', 4, 'z'], ['NDT', 4, 'z'], ['TRN', 4, 'z'],
      ['LWR', 4, 'z'], ['HDC', 25, 's'], ['CPS', 1, 's'], ['HYT', 1, 's'], ['RST', 4, 'z'], ['COM', 1, 'f'], ['HOV', 1, 'f'], ['DEM', 1, 'f']],
  },
  mining: {
    label: 'Mining', detect: /\b(mine|mining|pit|ore|overburden|tailings|concentrator|haul)\b/i,
    driver: { key: 'Mtpa', unit: 'Mtpa', dflt: 3, min: 0.5, max: 60, perMillion: 0.02 }, zone: { name: 'Area', per: 1 }, cal: { week: W7, hours: 12 }, weather: 0.03, currency: 'USD',
    items: [['MOB', 1, 'f'], ['DES', 1, 'f'], ['APR', 1, 'f'], ['PRC', 1, 'f', 'mills and crushers'], ['HRD', 3, 's'], ['DAB', 60, 'z'], ['PST', 120, 'z'], ['FND', 250, 's'], ['PLT', 400, 's'],
      ['CNV', 600, 's'], ['TSF', 60000, 's'], ['EXW', 5000, 'f'], ['TST', 1, 'f'], ['COM', 1, 'f'], ['HOV', 1, 'f'], ['DEM', 1, 'f']],
  },
  hospital: {
    label: 'Hospital fit-out', detect: /\b(hospital|clinic|ward|theatre|healthcare|medical|beds?)\b/i,
    driver: { key: 'wards', unit: 'wards', dflt: 6, min: 1, max: 40, perMillion: 0.3 }, zone: { name: 'Ward', per: 1 }, cal: { week: W5, hours: 8 }, weather: 0, currency: 'USD',
    items: [['MOB', 1, 'f'], ['DES', 1, 'f'], ['APR', 1, 'f'], ['SHD', 1, 'f'], ['PRC', 1, 'f', 'medical equipment'], ['BLK', 300, 'z'], ['MP1', 900, 'z'], ['MGS', 900, 'z'], ['HVA', 900, 'z'],
      ['DRY', 1100, 'z'], ['CLN', 120, 'z'], ['NCS', 900, 'z'], ['MP2', 900, 'z'], ['FLR', 850, 'z'], ['PNT', 2200, 'z'], ['MEQ', 14, 'z'], ['TST', 1, 'f'], ['COM', 1, 'f'], ['VAL', 1, 'f'],
      ['SNG', 1, 'f'], ['HOV', 1, 'f'], ['DEM', 1, 'f']],
  },
  generic: {
    label: 'Generic project', detect: /$^/, driver: { key: 'packages', unit: 'work packages', dflt: 4, min: 1, max: 40, perMillion: 0.3 }, zone: { name: 'Package', per: 1 },
    cal: { week: W5, hours: 8 }, weather: 0.02, currency: 'USD',
    items: [['MOB', 1, 'f'], ['DES', 1, 'f'], ['APR', 1, 'f'], ['PRC', 1, 'f'], ['SET', 1, 'f'], ['EXV', 1200, 'z'], ['FND', 60, 'z'], ['SST', 40, 'z'], ['MP1', 600, 'z'], ['FLR', 500, 'z'],
      ['TST', 1, 'f'], ['COM', 1, 'f'], ['SNG', 1, 'f'], ['HOV', 1, 'f'], ['DEM', 1, 'f']],
  },
};

/** The industry a brief names, by the most detect hits; ties keep catalogue order; nothing -> 'generic'. */
export function industryOf(text: unknown): string {
  const s = String(text || ''); let best = 'generic', n = 0;
  for (const [id, ind] of Object.entries(INDUSTRIES)) {
    const k = (s.match(new RegExp(ind.detect.source, 'gi')) || []).length;
    if (k > n) { n = k; best = id; }
  }
  return best;
}
const pairs = (spec: string | null | undefined): Record<string, number> => Object.fromEntries(String(spec || '').split(/\s+/).filter(Boolean).map(t => { const [k, v] = t.split(':'); return [k, +v]; }));
export const crewOf = pairs;
export const matsOf = pairs;
