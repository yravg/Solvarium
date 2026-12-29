// Skedy industry packs (docs/roadmap/skedy-principal-planner.md, Phase B): the standards library.
// Entry: { id, code, title, use } where `use` is what the planner does with the standard, in our own
// plain words (never text copied from a standard). Industry-specific entries are named in general terms.

export interface IndustryStandard {
  id: string;
  code: string;
  title: string;
  use: string;
}

export interface IndustryResourceSpec {
  name: string;
  kind: string;
  exclusive: boolean;
}

export interface IndustryActivityPred {
  id: string;
  type: string;
  lag?: number;
}

export interface IndustryActivitySpec {
  id: string;
  name: string;
  wbs: string;
  dur: number;
  preds: Array<string | IndustryActivityPred>;
  resources?: Array<{ name: string; qty: number }>;
}

export interface IndustryPack {
  id: string;
  label: string;
  summary: string;
  detect: RegExp;
  standards: string[];
  contracts: string[];
  scopes: Array<{ id: string; label: string; wbs: string[]; milestones: string[] }>;
  calendar: { workdays: number; hoursPerDay: number; note: string };
  concepts: Record<string, RegExp>;
  sequences: Array<[string, string]>;
  milestones: string[];
  resources: IndustryResourceSpec[];
  shorthand: Array<{ re: RegExp; concept: string; note: string }>;
  dcma: Record<string, any>;
  cadence: string;
  kpis: string[];
  reference: {
    brief: string;
    answers: Record<string, any>;
    spec: { name: string; workdays: number; wbs: string[]; activities: IndustryActivitySpec[]; caps: Record<string, number> };
    planner: {
      concepts: Record<string, RegExp>;
      sequences: Array<[string, string]>;
      milestones: string[];
      vessels: Array<{ key: string; match: RegExp }>;
      exclusive: string[];
      groupBy?: RegExp;
      critical: string[];
    };
  };
}

export const STANDARDS: IndustryStandard[] = [
  // ---- cross-industry planning practice ----
  { id: 'aace-29r03', code: 'AACE RP 29R-03', title: 'Forensic Schedule Analysis', use: 'Choose and name the delay-analysis method (as-planned vs as-built, windows, time impact) and keep the update files that method needs.' },
  { id: 'aace-52r06', code: 'AACE RP 52R-06', title: 'Time Impact Analysis, As Applied in Construction', use: 'Insert a delay event into the accepted programme and measure the effect on completion before it is claimed.' },
  { id: 'aace-49r06', code: 'AACE RP 49R-06', title: 'Identifying the Critical Path', use: 'Agree what "critical" means (longest path, total float) before reporting it.' },
  { id: 'aace-37r06', code: 'AACE RP 37R-06', title: 'Schedule Levels of Detail As Applied in Engineering, Procurement and Construction', use: 'Pick the schedule level (summary to detailed) that matches who reads the schedule and what it is for.' },
  { id: 'aace-27r03', code: 'AACE RP 27R-03', title: 'Schedule Classification System', use: 'Classify the schedule by maturity and purpose (estimate to as-built) so reviewers know what to expect from it.' },
  { id: 'aace-53r06', code: 'AACE RP 53R-06', title: 'Schedule Update Review', use: 'Review each update for actualised progress, changed logic and changed durations before accepting it.' },
  { id: 'aace-57r09', code: 'AACE RP 57R-09', title: 'Integrated Cost and Schedule Risk Analysis Using Risk Drivers and Monte Carlo Simulation of a CPM Model', use: 'Run a Monte Carlo on the logic-driven schedule with cost, to give confidence levels for date and cost.' },
  { id: 'dcma-14', code: 'DCMA 14-Point Assessment', title: 'Schedule quality assessment', use: 'Run the 14 checks (missing logic, leads, lags, relationship types, hard constraints, high float, negative float, high duration, invalid dates, resources, missed tasks, critical path test, CPLI, BEI) on every update.' },
  { id: 'gao-16-89g', code: 'GAO-16-89G', title: 'Schedule Assessment Guide', use: 'Check the schedule against the guide\'s best practices (logic, resources, critical path, risk, control).' },
  { id: 'pmi-scheduling', code: 'PMI Practice Standard for Scheduling', title: 'Practice Standard for Scheduling', use: 'Reference for schedule model contents, calculation and the schedule development process.' },
  { id: 'scl-protocol', code: 'SCL Delay and Disruption Protocol (2nd edition, 2017)', title: 'Delay and Disruption Protocol', use: 'Keep the records and the programme versions the protocol asks for, so delay can be shown later.' },
  { id: 'iso-21502', code: 'ISO 21502:2020', title: 'Project, programme and portfolio management: guidance on project management', use: 'Frame the planning and control cycle in project management terms.' },
  // ---- offshore ----
  { id: 'dnv-st-n001', code: 'DNV-ST-N001', title: 'Marine operations and marine warranty', use: 'Plan weather-restricted operations: an operation reference period, a forecast limit lowered by an alpha factor, and the marine warranty surveyor\'s approval of procedures before the operation.' },
  { id: 'iso-19901-6', code: 'ISO 19901-6', title: 'Marine operations', use: 'Reference for the design basis of offshore marine operations such as load-out, transport and installation.' },
  { id: 'iso-19902', code: 'ISO 19902', title: 'Fixed steel offshore structures', use: 'Reference for the jacket and pile design and for the installation loads that drive the sequence.' },
  { id: 'api-rp-2a-wsd', code: 'API RP 2A-WSD', title: 'Fixed offshore platforms (working stress design)', use: 'Reference for planning, designing and constructing fixed offshore platforms.' },
  { id: 'iso-19008', code: 'ISO 19008', title: 'Standard cost coding system for oil and gas', use: 'Code activities and costs so the schedule maps to the cost breakdown.' },
  { id: 'norsok-z-014', code: 'NORSOK Z-014', title: 'Standard cost coding system (SCCS)', use: 'Code activities and costs to the standard breakdown for estimating and reporting.' },
  // ---- buildings ----
  { id: 'csi-masterformat', code: 'CSI MasterFormat', title: 'Work results classification (divisions)', use: 'Group building activities by work result and division so the schedule lines up with specifications and the schedule of values.' },
  { id: 'uniformat-ii', code: 'Uniformat II (ASTM E1557)', title: 'Elements classification', use: 'Group early-stage activities by building element (substructure, shell, interiors, services).' },
  { id: 'iso-19650', code: 'ISO 19650', title: 'Information management using building information modelling', use: 'Align the schedule with the information delivery plan and the model, so 4D links stay valid.' },
  // ---- civil: road and bridge, named in general terms ----
  { id: 'highway-spec', code: 'Owner\'s highway specification (placeholder)', title: 'Placeholder for the client\'s own specification for highway works; it is not a published code', use: 'Take the hold points, test frequencies and curing or compaction periods from the owner\'s specification; they set minimum durations between layers.' },
  { id: 'eurocode-2', code: 'EN 1992 (Eurocode 2)', title: 'Design of concrete structures', use: 'General reference for concrete design; concrete strength gain before stressing or loading drives the sequence.' },
  { id: 'eurocode-3', code: 'EN 1993 (Eurocode 3)', title: 'Design of steel structures', use: 'General reference for steel design; erection sequence and temporary works follow the design assumptions.' },
  { id: 'en-1992-2', code: 'EN 1992-2 (Eurocode 2, part 2)', title: 'Design of concrete bridges', use: 'Reference for concrete bridge design; strength gain before prestressing and the construction stages drive the girder and deck sequence.' },
  { id: 'aashto-lrfd-cs', code: 'AASHTO LRFD Bridge Construction Specifications', title: 'Bridge construction', use: 'Take the construction hold points, curing and erection rules from the specification; they set minimum durations and sequence in the programme.' },
  // ---- rail, power, wind, solar, pipelines, mining, turnaround, data centres ----
  { id: 'en-50126', code: 'EN 50126', title: 'Railway applications: the specification and demonstration of reliability, availability, maintainability and safety (RAMS)', use: 'Plan the RAMS lifecycle and the demonstration evidence that feeds the authorisation to place into service.' },
  { id: 'en-50129', code: 'EN 50129', title: 'Railway applications: communication, signalling and processing systems, safety related electronic systems for signalling', use: 'Plan the safety case for signalling and interlocking equipment, which must be approved before dynamic testing and authorisation.' },
  { id: 'en-50128', code: 'EN 50128', title: 'Railway applications: software for railway control and protection systems', use: 'Plan software assurance and the interlocking data checks that precede signalling testing.' },
  { id: 'asme-b31-1', code: 'ASME B31.1', title: 'Power piping', use: 'Plan pressure test and inspection of power and boiler external piping as gates inside the mechanical completion dossier.' },
  { id: 'asme-b31-3', code: 'ASME B31.3', title: 'Process piping', use: 'Plan piping examination and pressure tests inside the mechanical completion test packs, before pre-commissioning and before shutdown box-up closes.' },
  { id: 'asme-b31-8', code: 'ASME B31.8', title: 'Gas transmission and distribution piping systems', use: 'Plan weld NDT, hydrotest and tie-in testing on gas pipelines before gas-in.' },
  { id: 'api-1104', code: 'API 1104', title: 'Welding of pipelines and related facilities', use: 'Plan welding procedure and welder qualification before welding starts, and weld NDT acceptance during the spread.' },
  { id: 'iso-13623', code: 'ISO 13623', title: 'Petroleum and natural gas industries: pipeline transportation systems', use: 'Plan design, testing and commissioning gates of transmission pipelines.' },
  { id: 'iec-61400-1', code: 'IEC 61400-1', title: 'Wind energy generation systems: design requirements', use: 'Allow for turbine design assessment and certification before foundation and turbine orders.' },
  { id: 'iec-61400-3-1', code: 'IEC 61400-3-1', title: 'Wind energy generation systems: design requirements for fixed offshore wind turbines', use: 'Allow for the offshore design basis and certification ahead of foundation fabrication and installation.' },
  { id: 'iec-62446-1', code: 'IEC 62446-1', title: 'Photovoltaic systems: requirements for testing, documentation and maintenance, grid-connected systems', use: 'Plan the documentation, commissioning tests and inspection of a solar plant before energisation.' },
  { id: 'gistm', code: 'Global Industry Standard on Tailings Management (2020)', title: 'Global Industry Standard on Tailings Management', use: 'Plan the independent design review, construction stages and readiness of a tailings facility before ore is processed.' },
  { id: 'uptime-tier', code: 'Uptime Institute Tier Standard', title: 'Tier Standard: Topology (data centre infrastructure)', use: 'Plan the Tier certification demonstration alongside the integrated systems test; certification of the constructed facility is a separate engagement.' },
  { id: 'ashrae-guideline-0', code: 'ASHRAE Guideline 0', title: 'The Commissioning Process', use: 'Plan the commissioning levels and their gates from design review through functional and integrated systems testing.' },
  { id: 'api-510', code: 'API 510', title: 'Pressure vessel inspection code', use: 'Drive the inspection scope and repair rules for vessels in a turnaround.' },
  { id: 'api-570', code: 'API 570', title: 'Piping inspection code', use: 'Drive the inspection scope and repair rules for process piping in a turnaround.' },
  { id: 'api-580', code: 'API 580', title: 'Risk-based inspection', use: 'Justify which equipment is opened in a turnaround and which stays closed.' },
];

export const standardById = (id: string): IndustryStandard | null => STANDARDS.find(s => s.id === id) || null;
