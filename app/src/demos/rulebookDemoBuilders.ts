// Builders for the 5 clean-room Rule-Book Demo Projects.
// Every demo is generated directly from PR #292's getEpccRulebook() and rulebookEngine.ts (read-only),
// preserving WBS codes, CPM logic, productivity norms, crews, calendars, rules of credit, Monte Carlo risk inputs,
// and lightweight synthetic procedural 3D/4D geometry bindings.

import {
  getEpccRulebook,
  loadRuleBookIntoProject,
  applyWbsTemplateToProject,
  recalcProjectNormDurations,
} from '../workspace/logic/rulebookEngine.ts';
import type { RulebookBundle, RulebookFragnetDef, RiskDurationRangeDef } from '../workspace/logic/rulebookEngine.ts';
import { buildRulebookGeometry } from './rulebookDemoGeometry.ts';
import type { RulebookDemoKey } from './rulebookDemoGeometry.ts';

interface EngineLike {
  makeCalendar: (
    id: string,
    name: string,
    week: number[],
    day0: number,
    horizon: number,
    opts?: { nonWorkDays?: number[]; workDays?: number[] },
  ) => any;
}

interface PredLink {
  id: string;
  type: 'FS' | 'SS' | 'FF' | 'SF';
  lag: number;
}

interface DemoActivity {
  id: string;
  name: string;
  dur: number;
  preds: PredLink[];
  req: Record<string, number>;
  crash: null;
  cal: string;
  phase: string;
  wbsCode: string;
  qty?: number;
  unit?: string;
  normKey?: string;
  crews?: number;
  hoursPerDay?: number;
  crewSize?: number;
  creditRule?: string;
  milestone?: boolean;
}

const WK5 = [1, 1, 1, 1, 1, 0, 0];
const WK6 = [1, 1, 1, 1, 1, 1, 0];
const WK7 = [1, 1, 1, 1, 1, 1, 1];

function makeBaseCalendars(E: EngineLike, horizon: number): Record<string, any> {
  return {
    wd5: E.makeCalendar('wd5', '5-day standard (8 h/d)', WK5, 0, horizon),
    wd6: E.makeCalendar('wd6', '6-day yard (10 h/d)', WK6, 0, horizon),
    all7: E.makeCalendar('all7', '7-day offshore (12 h/d)', WK7, 0, horizon),
    SPH_WELD: E.makeCalendar('SPH_WELD', 'Sphere welding shift (10 h/d)', WK6, 0, horizon),
    JET_SITE: E.makeCalendar('JET_SITE', 'Marine jetty site (12 h/d)', WK7, 0, horizon),
  };
}

function getFragnet(rb: RulebookBundle, id: string): RulebookFragnetDef {
  const f = rb.fragnets.find((x) => x.id === id);
  if (!f) throw new Error(`Missing Rule Book fragnet: ${id}`);
  return f;
}

function getWbsBook(rb: RulebookBundle, code: string) {
  const b = rb.books.find((x) => x.code === code);
  if (!b) throw new Error(`Missing Rule Book WBS book: ${code}`);
  return b;
}

function pathMapFrom(pathCodes: Record<string, string>): Map<string, string> {
  const m = new Map<string, string>();
  for (const [path, code] of Object.entries(pathCodes)) {
    m.set(code, path);
  }
  return m;
}

function wbsPath(map: Map<string, string>, code: string, fallback = ''): string {
  return map.get(code) || fallback || code;
}

function pred(id: string, type: 'FS' | 'SS' | 'FF' | 'SF' = 'FS', lag = 0): PredLink {
  return { id, type, lag };
}

function expandFragnet(
  fragnet: RulebookFragnetDef,
  opts: {
    prefix: string;
    phase: string;
    wbsCode: string;
    cal: string;
    entryPreds: PredLink[];
    req?: Record<string, number>;
    creditRule?: string;
    nameSuffix?: string;
    overrides?: Record<string, Partial<DemoActivity>>;
  },
): DemoActivity[] {
  const idMap = new Map<string, string>();
  for (const item of fragnet.items) {
    const rawId = String(item.code || item.id || '');
    idMap.set(rawId, opts.prefix ? `${opts.prefix}-${rawId}` : rawId);
  }

  return fragnet.items.map((item, idx) => {
    const rawId = String(item.code || item.id || `I${idx + 1}`);
    const id = idMap.get(rawId) || rawId;
    const rawPreds = Array.isArray(item.preds) ? (item.preds as Array<Record<string, any>>) : [];
    const preds: PredLink[] = rawPreds
      .map((p) => {
        const ref = String(p.id || p.code || '');
        const mapped = idMap.get(ref);
        if (!mapped) return null;
        return pred(mapped, (p.type as PredLink['type']) || 'FS', Number(p.lag) || 0);
      })
      .filter((x): x is PredLink => Boolean(x));

    if (preds.length === 0 && opts.entryPreds.length > 0) {
      preds.push(...opts.entryPreds);
    }

    const baseName = String(item.name || rawId);
    const name = opts.nameSuffix ? `${baseName} (${opts.nameSuffix})` : baseName;
    const ov = opts.overrides?.[rawId] || {};

    return {
      id,
      name,
      dur: Math.max(0, Math.round(Number(item.dur) || 0)),
      preds,
      req: { ...(opts.req || {}) },
      crash: null,
      cal: opts.cal,
      phase: opts.phase,
      wbsCode: opts.wbsCode,
      ...(opts.creditRule ? { creditRule: opts.creditRule } : {}),
      ...ov,
    };
  });
}

function finalizeRulebookDemo(
  key: RulebookDemoKey,
  project: Record<string, any>,
  rb: RulebookBundle,
  meta: Record<string, unknown>,
): Record<string, any> {
  const actIds = (project.activities || []).map((a: Record<string, any>) => String(a.id));
  const geom = buildRulebookGeometry(key, actIds);
  const loaded = loadRuleBookIntoProject(project, rb);
  if (!loaded.ok) {
    throw new Error(`Rule Book load failed for ${key}: ${loaded.errors.join('; ')}`);
  }
  const withBook = loaded.project;
  return {
    ...withBook,
    ext: {
      ...(withBook.ext || {}),
      F187: geom,
      rulebookDemo: {
        demoKey: key,
        rulebookCode: rb.code || 'SOLV-EPCC-RB',
        ...meta,
      },
    },
  };
}

// ============================================================================
// 1. Sphere Storage Tanks EPCC (rb-sphere-tanks)
// ============================================================================
export function buildSphereTanksDemo(E: EngineLike): Record<string, any> {
  const rb = getEpccRulebook();
  const horizon = 900;
  const base: Record<string, any> = {
    key: 'custom',
    name: 'Sphere Storage Tanks EPCC',
    unit: 'wd',
    startDate: '2027-01-04',
    horizon,
    defaultCal: 'wd6',
    calendars: makeBaseCalendars(E, horizon),
    resources: [
      { id: 'WELD_CREW', name: 'Sphere Welding Crew (11 pers)', cap: 2, rate: 1650, color: '#2F6F9F' },
      { id: 'CIVIL_CRW', name: 'Piling & Concrete Crew', cap: 2, rate: 1200, color: '#4E8A63' },
      { id: 'ERECTION', name: 'Heavy Lift & Erection Crew', cap: 2, rate: 1500, color: '#C27D38' },
      { id: 'PIP_CRW', name: 'Piping & Valve Crew', cap: 2, rate: 1100, color: '#7D5BA6' },
      { id: 'COAT_NDE', name: 'NDE, PWHT & Coating Crew', cap: 2, rate: 980, color: '#B34D4D' },
    ],
    activities: [],
    dayCost: 4200,
    deadlineWd: null,
    penaltyPerDay: 0,
    currency: 'USD',
    note: 'Clean-room EPCC demo built from Solvarium Rule Book (EPCC-WBS-SPH): 3 sphere tanks (SP-101A/B/C) + Common Area, WELD_CRW 14 m2/day/crew across 2 shared welding crews, sphere shell rule of credit (10/40/30/5/15), and 100% rule 3D/4D reconciliation.',
  };

  const wbsRes = applyWbsTemplateToProject(base, getWbsBook(rb, 'EPCC-WBS-SPH'), { mode: 'replace' });
  const pm = pathMapFrom(wbsRes.pathCodes);
  const acts: DemoActivity[] = [];

  acts.push({
    id: 'SPH-M0',
    name: 'Project Award & Design Basis Freeze',
    dur: 0,
    preds: [],
    req: {},
    crash: null,
    cal: 'wd5',
    phase: wbsPath(pm, '1'),
    wbsCode: '1',
    milestone: true,
  });

  // Shared sphere engineering & procurement fragnets
  const engFrag = getFragnet(rb, 'epcc-sphere-engineering');
  const procFrag = getFragnet(rb, 'epcc-sphere-procurement');
  const fdFrag = getFragnet(rb, 'epcc-sphere-foundation');
  const shFrag = getFragnet(rb, 'epcc-sphere-shell');

  const engActs = expandFragnet(engFrag, {
    prefix: 'SPH-ENG',
    phase: wbsPath(pm, '1.1.1.3.2.1'),
    wbsCode: '1.1.1.3.2.1',
    cal: 'wd5',
    entryPreds: [pred('SPH-M0')],
    creditRule: 'engineering document',
  });
  acts.push(...engActs);
  const engLast = engActs[engActs.length - 1].id;

  const procActs = expandFragnet(procFrag, {
    prefix: 'SPH-PRC',
    phase: wbsPath(pm, '1.2.1.3.2.1'),
    wbsCode: '1.2.1.3.2.1',
    cal: 'wd5',
    entryPreds: [pred(engLast)],
    creditRule: 'procurement long lead',
  });
  acts.push(...procActs);
  const procLast = procActs[procActs.length - 1].id;

  // 3 Sphere Tanks: SP-101A -> SP-101B -> SP-101C with shared 2x WELD_CRW (14 m2/day/crew, 1,086.9 m2/tank)
  const tanks: Array<{ code: 'A' | 'B' | 'C'; tag: string; idx: number; prevWeld?: string }> = [
    { code: 'A', tag: 'SP-101A', idx: 1 },
    { code: 'B', tag: 'SP-101B', idx: 2, prevWeld: 'SPH-A-SH-08' },
    { code: 'C', tag: 'SP-101C', idx: 3, prevWeld: 'SPH-B-SH-08' },
  ];

  const tankFinishIds: string[] = [];
  for (const t of tanks) {
    const fdActs = expandFragnet(fdFrag, {
      prefix: `SPH-${t.code}`,
      phase: wbsPath(pm, `1.3.${t.idx}.1`),
      wbsCode: `1.3.${t.idx}.1`,
      cal: 'wd6',
      entryPreds: [pred(engLast)],
      req: { CIVIL_CRW: 1 },
      nameSuffix: t.tag,
      overrides: {
        'FD-01': { qty: 72, unit: 'piles', creditRule: 'pile', dur: 18 },
        'FD-02': { qty: 262.5, unit: 'm3', creditRule: 'concrete', dur: 15 },
        'FD-03': { phase: wbsPath(pm, `1.3.${t.idx}.3.1`), wbsCode: `1.3.${t.idx}.3.1`, req: { ERECTION: 1 }, creditRule: 'structural steel' },
      },
    });
    acts.push(...fdActs);
    const fdLast = fdActs[fdActs.length - 1].id;

    // Welding split across equator outside (362.3 m2), equator inside (362.3 m2), top pole (181.15 m2), bottom pole (181.15 m2) = 1,086.9 m2/tank
    // With WELD_CRW ratePerDay=14 m2/day and crews=2 -> ceil(362.3/28)=13d, 13d, ceil(181.15/28)=7d, 7d (total 40 wd per tank!)
    const shOverrides: Record<string, Partial<DemoActivity>> = {
      'SH-01': { req: { ERECTION: 1 }, creditRule: 'sphere shell' },
      'SH-02': { req: { ERECTION: 1 }, creditRule: 'sphere shell' },
      'SH-03': { req: { ERECTION: 1 }, creditRule: 'sphere shell' },
      'SH-05': {
        cal: 'SPH_WELD',
        req: { WELD_CREW: 2 },
        qty: 362.3,
        unit: 'm2',
        normKey: 'WELD_CRW',
        crews: 2,
        hoursPerDay: 10,
        crewSize: 11,
        creditRule: 'sphere shell',
        ...(t.prevWeld ? { preds: [pred(`SPH-${t.code}-SH-04`), pred(t.prevWeld)] } : {}),
      },
      'SH-06': {
        cal: 'SPH_WELD',
        req: { WELD_CREW: 2 },
        qty: 362.3,
        unit: 'm2',
        normKey: 'WELD_CRW',
        crews: 2,
        hoursPerDay: 10,
        crewSize: 11,
        creditRule: 'sphere shell',
      },
      'SH-07': {
        cal: 'SPH_WELD',
        req: { WELD_CREW: 2 },
        qty: 181.15,
        unit: 'm2',
        normKey: 'WELD_CRW',
        crews: 2,
        hoursPerDay: 10,
        crewSize: 11,
        creditRule: 'sphere shell',
      },
      'SH-08': {
        cal: 'SPH_WELD',
        req: { WELD_CREW: 2 },
        qty: 181.15,
        unit: 'm2',
        normKey: 'WELD_CRW',
        crews: 2,
        hoursPerDay: 10,
        crewSize: 11,
        creditRule: 'sphere shell',
      },
      'SH-09': { req: { COAT_NDE: 1 }, creditRule: 'sphere shell' },
      'SH-12': { req: { COAT_NDE: 1 }, creditRule: 'sphere shell' },
      'SH-16': { phase: wbsPath(pm, `1.4.${t.idx}.3.2.1`, wbsPath(pm, `1.4.${t.idx}`)), wbsCode: `1.4.${t.idx}`, req: { COAT_NDE: 1 }, creditRule: 'sphere shell' },
      'SH-17': { req: { COAT_NDE: 1 }, creditRule: 'sphere shell' },
      'SH-18': { req: { COAT_NDE: 1 }, creditRule: 'sphere shell' },
    };

    const shActs = expandFragnet(shFrag, {
      prefix: `SPH-${t.code}`,
      phase: wbsPath(pm, `1.3.${t.idx}.3.2.1`),
      wbsCode: `1.3.${t.idx}.3.2.1`,
      cal: 'wd6',
      entryPreds: [pred(fdLast), pred(procLast)],
      nameSuffix: t.tag,
      creditRule: 'sphere shell',
      overrides: shOverrides,
    });
    acts.push(...shActs);

    const pipId = `SPH-${t.code}-PIP-01`;
    acts.push({
      id: pipId,
      name: `Tank Piping, Water Spray & Valves (${t.tag})`,
      dur: 16,
      preds: [pred(`SPH-${t.code}-SH-16`)],
      req: { PIP_CRW: 1 },
      crash: null,
      cal: 'wd6',
      phase: wbsPath(pm, `1.3.${t.idx}.4`),
      wbsCode: `1.3.${t.idx}.4`,
      qty: 566.4,
      unit: 'm',
      creditRule: 'piping installation',
    });
    tankFinishIds.push(`SPH-${t.code}-SH-18`, pipId);
  }

  // Common Area (1.3.4): 60 piles, 150 m3 concrete, 600.1 m pipe, 223 valves total across project
  acts.push(
    {
      id: 'SPH-COM-FD-01',
      name: 'Common Area Pipe Rack Piling (60 piles)',
      dur: 15,
      preds: [pred(engLast)],
      req: { CIVIL_CRW: 1 },
      crash: null,
      cal: 'wd6',
      phase: wbsPath(pm, '1.3.4.1', wbsPath(pm, '1.3.4')),
      wbsCode: '1.3.4',
      qty: 60,
      unit: 'piles',
      creditRule: 'pile',
    },
    {
      id: 'SPH-COM-FD-02',
      name: 'Common Area Foundations & Bund Wall (150 m3)',
      dur: 14,
      preds: [pred('SPH-COM-FD-01')],
      req: { CIVIL_CRW: 1 },
      crash: null,
      cal: 'wd6',
      phase: wbsPath(pm, '1.3.4.1', wbsPath(pm, '1.3.4')),
      wbsCode: '1.3.4',
      qty: 150,
      unit: 'm3',
      creditRule: 'concrete',
    },
    {
      id: 'SPH-COM-PIP-01',
      name: 'Common Area Manifold Piping & 223 Valves',
      dur: 24,
      preds: [pred('SPH-COM-FD-02'), pred(procLast)],
      req: { PIP_CRW: 1 },
      crash: null,
      cal: 'wd6',
      phase: wbsPath(pm, '1.3.4.4', wbsPath(pm, '1.3.4')),
      wbsCode: '1.3.4',
      qty: 600.1,
      unit: 'm',
      creditRule: 'piping installation',
    },
    {
      id: 'SPH-COM-EL-01',
      name: 'Common Area E&I & Control Room Tie-in',
      dur: 18,
      preds: [pred('SPH-COM-PIP-01')],
      req: { PIP_CRW: 1 },
      crash: null,
      cal: 'wd6',
      phase: wbsPath(pm, '1.3.4.6', wbsPath(pm, '1.3.4')),
      wbsCode: '1.3.4',
      creditRule: 'electrical',
    },
    {
      id: 'SPH-CM-01',
      name: 'Integrated Tank Farm Pre-Commissioning & Handover',
      dur: 12,
      preds: [...tankFinishIds.map((id) => pred(id)), pred('SPH-COM-EL-01')],
      req: { COAT_NDE: 1 },
      crash: null,
      cal: 'wd6',
      phase: wbsPath(pm, '1.4.4', wbsPath(pm, '1.4')),
      wbsCode: '1.4',
      creditRule: 'commissioning system',
    },
    {
      id: 'SPH-M1',
      name: 'Sphere Storage Tanks Ready for Hydrocarbon Fill',
      dur: 0,
      preds: [pred('SPH-CM-01')],
      req: {},
      crash: null,
      cal: 'wd6',
      phase: wbsPath(pm, '1.4'),
      wbsCode: '1.4',
      milestone: true,
    },
  );

  const projWithActs = { ...wbsRes.project, activities: acts };
  const loadedForNorm = loadRuleBookIntoProject(projWithActs, rb).project;
  const normed = recalcProjectNormDurations(loadedForNorm);

  return finalizeRulebookDemo('rb-sphere-tanks', normed.project, rb, {
    wbsTemplate: 'EPCC-WBS-SPH',
    mto: {
      piles: 276,
      concreteM3: 937.5,
      shellPlateM2: 3 * 1086.9,
      shellPlatePerTankM2: 1086.9,
      pipeM: 2299.3,
      valves: 223,
    },
    reconciliation: {
      countedElements: 10746,
      excludedClearanceItems: 42,
      delta: 0,
    },
    normUpdates: normed.updatedCount,
  });
}

// ============================================================================
// 2. EPCC Marine Jetty (rb-epcc-jetty)
// ============================================================================
export function buildMarineJettyDemo(E: EngineLike): Record<string, any> {
  const rb = getEpccRulebook();
  const horizon = 700;
  const base: Record<string, any> = {
    key: 'custom',
    name: 'EPCC Marine Jetty',
    unit: 'wd',
    startDate: '2027-02-01',
    horizon,
    defaultCal: 'JET_SITE',
    calendars: makeBaseCalendars(E, horizon),
    resources: [
      { id: 'PILE_SPREAD', name: 'Marine Piling Spread (14 pers + barge)', cap: 1, rate: 4800, color: '#2B6CB0' },
      { id: 'CAP_CREW', name: 'Marine Concrete & Pile Cap Crew', cap: 2, rate: 1450, color: '#38A169' },
      { id: 'DECK_CREW', name: 'Precast Deck & Steel Crew', cap: 2, rate: 1600, color: '#D69E2E' },
      { id: 'MECH_CRW', name: 'Crane & Mechanical Erection Crew', cap: 1, rate: 1900, color: '#805AD5' },
      { id: 'ELEC_CRW', name: 'Marine Electrical & Controls Crew', cap: 1, rate: 1300, color: '#E53E3E' },
    ],
    activities: [],
    dayCost: 5600,
    deadlineWd: null,
    penaltyPerDay: 0,
    currency: 'USD',
    note: 'Clean-room EPCC Marine Jetty demo built from Solvarium Rule Book (EPCC-WBS-JET, L1-L8): Axes 19-24 piling driven by PILE_SPD (2 piles/day, 5 piles -> 3 d), 14-person marine piling spread, 12 h/d JET_SITE calendar, IFA->IFC engineering (30/50/10/10), and 160 d long-lead crane/unloader cycle.',
  };

  const wbsRes = applyWbsTemplateToProject(base, getWbsBook(rb, 'EPCC-WBS-JET'), { mode: 'replace' });
  const pm = pathMapFrom(wbsRes.pathCodes);
  const acts: DemoActivity[] = [];

  acts.push({
    id: 'CTJ-M0',
    name: 'Jetty Notice to Proceed (NTP)',
    dur: 0,
    preds: [],
    req: {},
    crash: null,
    cal: 'wd5',
    phase: wbsPath(pm, 'CTJ.PM'),
    wbsCode: 'CTJ.PM',
    milestone: true,
  });

  // Engineering IFA -> IFC (30/50/10/10)
  const docFrag = getFragnet(rb, 'epcc-eng-document');
  const docActs = expandFragnet(docFrag, {
    prefix: 'CTJ-ENG',
    phase: wbsPath(pm, 'CTJ.E.DE.CV.DWG.GO.0001'),
    wbsCode: 'CTJ.E.DE.CV.DWG.GO.0001',
    cal: 'wd5',
    entryPreds: [pred('CTJ-M0')],
    creditRule: 'engineering document',
    overrides: {
      'DOC-01': { phase: wbsPath(pm, 'L8-PREP'), wbsCode: 'L8-PREP' },
      'DOC-02': { phase: wbsPath(pm, 'L8-SUBM'), wbsCode: 'L8-SUBM' },
      'DOC-03': { phase: wbsPath(pm, 'L8-APPR'), wbsCode: 'L8-APPR' },
      'DOC-04': { phase: wbsPath(pm, 'L8-IFC'), wbsCode: 'L8-IFC' },
    },
  });
  acts.push(...docActs);
  const ifcId = docActs[docActs.length - 1].id;

  // Long-lead portal crane / grab ship unloader (160 d mfg)
  const llFrag = getFragnet(rb, 'epcc-proc-longlead');
  const llActs = expandFragnet(llFrag, {
    prefix: 'CTJ-CRN',
    phase: wbsPath(pm, 'CTJ.P.MEL.PC.PU.MJ.U1'),
    wbsCode: 'CTJ.P.MEL.PC.PU.MJ.U1',
    cal: 'wd5',
    entryPreds: [pred(docActs[1].id)],
    creditRule: 'procurement long lead',
    overrides: {
      'LL-01': { phase: wbsPath(pm, 'L8-PO'), wbsCode: 'L8-PO' },
      'LL-02': { phase: wbsPath(pm, 'L8-MFG'), wbsCode: 'L8-MFG', dur: 160 },
      'LL-03': { phase: wbsPath(pm, 'L8-FAT'), wbsCode: 'L8-FAT' },
      'LL-04': { phase: wbsPath(pm, 'L8-SHP'), wbsCode: 'L8-SHP' },
      'LL-05': { phase: wbsPath(pm, 'L8-DLV'), wbsCode: 'L8-DLV' },
    },
  });
  acts.push(...llActs);
  const craneDeliveredId = llActs[llActs.length - 1].id;

  // Steel pipe pile procurement & marine spread mobilization
  acts.push({
    id: 'CTJ-MOB-01',
    name: 'Mobilize Marine Piling Spread & Deliver Steel Pipe Piles',
    dur: 20,
    preds: [pred(ifcId)],
    req: { PILE_SPREAD: 1 },
    crash: null,
    cal: 'JET_SITE',
    phase: wbsPath(pm, 'CTJ.C.MJ.ZB.CIV.PIL'),
    wbsCode: 'CTJ.C.MJ.ZB.CIV.PIL',
    creditRule: 'procurement bulk',
  });

  // Axes 19-24 piling & pile caps driven by PILE_SPD (2 piles/day -> 5 piles = 3 d!)
  const axisFrag = getFragnet(rb, 'epcc-jetty-axis');
  let prevPileId = 'CTJ-MOB-01';
  const capIds: string[] = [];
  for (let ax = 19; ax <= 24; ax++) {
    const pilId = `C-MJ-${ax}-PIL`;
    const cap1Id = `C-MJ-${ax}-CAP-1`;
    const capId = `C-MJ-${ax}-CAP`;
    const baseItems = axisFrag.items;
    acts.push(
      {
        id: pilId,
        name: `Axis ${ax}: Drive 5 steel pipe piles (O914 x3, O1016 x2)`,
        dur: 99, // intentionally overridden by recalcProjectNormDurations (5 piles / 2 piles/day -> 3 d!)
        preds: [pred(prevPileId)],
        req: { PILE_SPREAD: 1 },
        crash: null,
        cal: 'JET_SITE',
        phase: ax === 19 ? wbsPath(pm, 'C-MJ-19-PIL') : wbsPath(pm, 'CTJ.C.MJ.ZB.CIV.PIL'),
        wbsCode: ax === 19 ? 'C-MJ-19-PIL' : 'CTJ.C.MJ.ZB.CIV.PIL',
        qty: 5,
        unit: 'piles',
        normKey: 'PILE_SPD',
        crews: 1,
        hoursPerDay: 12,
        crewSize: 14,
        creditRule: 'pile',
      },
      {
        id: cap1Id,
        name: `Axis ${ax}: ${String(baseItems[1]?.name || 'Pile head & plug concrete')}`,
        dur: Number(baseItems[1]?.dur) || 1,
        preds: [pred(pilId)],
        req: { CAP_CREW: 1 },
        crash: null,
        cal: 'JET_SITE',
        phase: ax === 19 ? wbsPath(pm, 'C-MJ-19-CAP-1') : wbsPath(pm, 'CTJ.C.MJ.ZB.CIV.CAP'),
        wbsCode: ax === 19 ? 'C-MJ-19-CAP-1' : 'CTJ.C.MJ.ZB.CIV.CAP',
        creditRule: 'concrete',
      },
      {
        id: capId,
        name: `Axis ${ax}: ${String(baseItems[2]?.name || 'Pile cap: form, rebar, cast, cure')}`,
        dur: Number(baseItems[2]?.dur) || 8,
        preds: [pred(cap1Id)],
        req: { CAP_CREW: 1 },
        crash: null,
        cal: 'JET_SITE',
        phase: ax === 19 ? wbsPath(pm, 'C-MJ-19-CAP') : wbsPath(pm, 'CTJ.C.MJ.ZB.CIV.CAP'),
        wbsCode: ax === 19 ? 'C-MJ-19-CAP' : 'CTJ.C.MJ.ZB.CIV.CAP',
        creditRule: 'concrete',
      },
    );
    prevPileId = pilId;
    capIds.push(capId);
  }

  // Deck, LCT jetty, Crane erection, Electrical, Commissioning
  acts.push(
    {
      id: 'C-MJ-DECK',
      name: 'Install Precast Jetty Deck Beams & Slabs (Axes 19-24)',
      dur: 18,
      preds: [pred(capIds[2]), pred(capIds[capIds.length - 1], 'FF', 4)],
      req: { DECK_CREW: 1 },
      crash: null,
      cal: 'JET_SITE',
      phase: wbsPath(pm, 'CTJ.C.MJ.ZB'),
      wbsCode: 'CTJ.C.MJ.ZB',
      creditRule: 'structural steel',
    },
    {
      id: 'C-LCT-01',
      name: 'LCT Jetty & Branch Platforms Construction',
      dur: 22,
      preds: [pred(prevPileId)],
      req: { DECK_CREW: 1 },
      crash: null,
      cal: 'JET_SITE',
      phase: wbsPath(pm, 'CTJ.C.LCT'),
      wbsCode: 'CTJ.C.LCT',
      creditRule: 'concrete',
    },
    {
      id: 'C-MJ-ACC',
      name: 'Marine Fenders, Bollards & Cathodic Protection',
      dur: 10,
      preds: [pred('C-MJ-DECK')],
      req: { DECK_CREW: 1 },
      crash: null,
      cal: 'JET_SITE',
      phase: wbsPath(pm, 'CTJ.C.MJ.ZB.ACC'),
      wbsCode: 'CTJ.C.MJ.ZB.ACC',
      creditRule: 'structural steel',
    },
    {
      id: 'C-MJ-CRANE',
      name: 'Erect Portal Crane / Grab Ship Unloader on Jetty Rails',
      dur: 24,
      preds: [pred('C-MJ-DECK'), pred(craneDeliveredId)],
      req: { MECH_CRW: 1 },
      crash: null,
      cal: 'JET_SITE',
      phase: wbsPath(pm, 'CTJ.C.MJ.ZB.MEC'),
      wbsCode: 'CTJ.C.MJ.ZB.MEC',
      creditRule: 'equipment setting',
    },
    {
      id: 'C-MJ-ELE',
      name: 'Jetty HV Power, Lighting & Conveyor Controls',
      dur: 16,
      preds: [pred('C-MJ-DECK'), pred('C-MJ-CRANE', 'SS', 8)],
      req: { ELEC_CRW: 1 },
      crash: null,
      cal: 'JET_SITE',
      phase: wbsPath(pm, 'CTJ.C.MJ.ZB.ELE'),
      wbsCode: 'CTJ.C.MJ.ZB.ELE',
      creditRule: 'electrical',
    },
    {
      id: 'CTJ-CM-01',
      name: 'Jetty Facilities Load Test & Mechanical Commissioning',
      dur: 14,
      preds: [pred('C-MJ-CRANE'), pred('C-MJ-ELE'), pred('C-MJ-ACC'), pred('C-LCT-01')],
      req: { MECH_CRW: 1, ELEC_CRW: 1 },
      crash: null,
      cal: 'JET_SITE',
      phase: wbsPath(pm, 'CTJ.CM.JF.MEC'),
      wbsCode: 'CTJ.CM.JF.MEC',
      creditRule: 'commissioning system',
    },
    {
      id: 'CTJ-M1',
      name: 'Marine Jetty Ready for First Vessel Berthing',
      dur: 0,
      preds: [pred('CTJ-CM-01')],
      req: {},
      crash: null,
      cal: 'JET_SITE',
      phase: wbsPath(pm, 'CTJ.PM'),
      wbsCode: 'CTJ.PM',
      milestone: true,
    },
  );

  const projWithActs = { ...wbsRes.project, activities: acts };
  const loadedForNorm = loadRuleBookIntoProject(projWithActs, rb).project;
  const normed = recalcProjectNormDurations(loadedForNorm);

  return finalizeRulebookDemo('rb-epcc-jetty', normed.project, rb, {
    wbsTemplate: 'EPCC-WBS-JET',
    normUpdates: normed.updatedCount,
    pilingAxes: ['AX19', 'AX20', 'AX21', 'AX22', 'AX23', 'AX24'],
  });
}

// ============================================================================
// 3. Offshore Platforms & Bridge (rb-offshore-platforms)
// ============================================================================
export function buildOffshorePlatformsDemo(E: EngineLike): Record<string, any> {
  const rb = getEpccRulebook();
  const horizon = 750;
  const base: Record<string, any> = {
    key: 'custom',
    name: 'Offshore Platforms & Bridge',
    unit: 'wd',
    startDate: '2027-01-11',
    horizon,
    defaultCal: 'wd6',
    calendars: makeBaseCalendars(E, horizon),
    resources: [
      { id: 'STR_CRW', name: 'Yard Structural Steel Crew', cap: 2, rate: 1700, color: '#2C5282' },
      { id: 'PIP_CRW', name: 'Yard Piping & Mechanical Crew', cap: 2, rate: 1550, color: '#2F855A' },
      { id: 'EI_CRW', name: 'Electrical & Instrument Crew', cap: 2, rate: 1450, color: '#9B2C2C' },
      { id: 'HLV_SPREAD', name: 'Heavy Lift Vessel & Marine Spread', cap: 1, rate: 12000, color: '#B7791F' },
      { id: 'COMM_CRW', name: 'Offshore Commissioning Team', cap: 2, rate: 2100, color: '#6B46C1' },
    ],
    activities: [],
    dayCost: 6800,
    deadlineWd: null,
    penaltyPerDay: 0,
    currency: 'USD',
    note: 'Clean-room Offshore Platforms X (5 decks) + Platform Y + 45 m Bridge demo built from Solvarium Rule Book (EPCC-WBS-PLT): deck-by-deck yard construction, Platform Y lift FS +3 d after Platform X, Bridge X-Y closure, and system-by-system offshore commissioning.',
  };

  const wbsRes = applyWbsTemplateToProject(base, getWbsBook(rb, 'EPCC-WBS-PLT'), { mode: 'replace' });
  const pm = pathMapFrom(wbsRes.pathCodes);
  const acts: DemoActivity[] = [];

  acts.push(
    { id: 'PLT-M0', name: 'Contract Award — Platforms X, Y & Bridge', dur: 0, preds: [], req: {}, crash: null, cal: 'wd5', phase: wbsPath(pm, 'PXY'), wbsCode: 'PXY', milestone: true },
    { id: 'PLT-ENG-01', name: 'Detailed Engineering & IFC Steel Drawings', dur: 45, preds: [pred('PLT-M0')], req: {}, crash: null, cal: 'wd5', phase: wbsPath(pm, 'PXY.01'), wbsCode: 'PXY.01', creditRule: 'engineering document' },
    { id: 'PLT-PRC-01', name: 'Long-Lead Process Equipment & Primary Steel PO', dur: 65, preds: [pred('PLT-ENG-01', 'SS', 15)], req: {}, crash: null, cal: 'wd5', phase: wbsPath(pm, 'PXY.01'), wbsCode: 'PXY.01', creditRule: 'procurement long lead' },
  );

  // Platform X — 5 decks bottom-up: Sub-cellar -> Cellar -> Mezzanine -> Main -> Roof
  const xDecks: Array<{ id: string; label: string; wbs: string; prev: string[]; dur: number }> = [
    { id: 'PLT-X-SC', label: 'Platform X Sub-cellar Deck (Steel, Piping, E&I)', wbs: 'PXY.02.XS', prev: ['PLT-ENG-01', 'PLT-PRC-01'], dur: 26 },
    { id: 'PLT-X-CL', label: 'Platform X Cellar Deck (Vessels, Piping, E&I)', wbs: 'PXY.02.XS', prev: ['PLT-X-SC'], dur: 30 },
    { id: 'PLT-X-MZ', label: 'Platform X Mezzanine Deck (Steel, Cable Tray)', wbs: 'PXY.02.XM', prev: ['PLT-X-CL'], dur: 24 },
    { id: 'PLT-X-MN', label: 'Platform X Main Deck (Process Packages & Piping)', wbs: 'PXY.02.XR', prev: ['PLT-X-MZ'], dur: 32 },
    { id: 'PLT-X-RF', label: 'Platform X Roof Deck & Helideck Framing', wbs: 'PXY.02.XR', prev: ['PLT-X-MN'], dur: 20 },
  ];
  for (const d of xDecks) {
    acts.push(
      { id: d.id, name: `${d.label} — Structure`, dur: Math.round(d.dur * 0.55), preds: d.prev.map((p) => pred(p)), req: { STR_CRW: 1 }, crash: null, cal: 'wd6', phase: wbsPath(pm, d.wbs), wbsCode: d.wbs, creditRule: 'structural steel' },
      { id: `${d.id}-PIP`, name: `${d.label} — Piping & Equipment`, dur: Math.round(d.dur * 0.45), preds: [pred(d.id, 'SS', 6)], req: { PIP_CRW: 1 }, crash: null, cal: 'wd6', phase: wbsPath(pm, d.wbs), wbsCode: d.wbs, creditRule: 'piping installation' },
      { id: `${d.id}-EI`, name: `${d.label} — E&I Cabling & Loop Prep`, dur: 12, preds: [pred(`${d.id}-PIP`, 'SS', 5)], req: { EI_CRW: 1 }, crash: null, cal: 'wd6', phase: wbsPath(pm, d.wbs), wbsCode: d.wbs, creditRule: 'electrical' },
    );
  }

  // Platform Y (all levels)
  acts.push(
    { id: 'PLT-Y-STR', name: 'Platform Y Structural Fabrication & Erection', dur: 42, preds: [pred('PLT-ENG-01'), pred('PLT-PRC-01')], req: { STR_CRW: 1 }, crash: null, cal: 'wd6', phase: wbsPath(pm, 'PXY.02.Y'), wbsCode: 'PXY.02.Y', creditRule: 'structural steel' },
    { id: 'PLT-Y-PIP', name: 'Platform Y Piping & Equipment Installation', dur: 34, preds: [pred('PLT-Y-STR', 'SS', 14)], req: { PIP_CRW: 1 }, crash: null, cal: 'wd6', phase: wbsPath(pm, 'PXY.02.Y'), wbsCode: 'PXY.02.Y', creditRule: 'piping installation' },
    { id: 'PLT-Y-EI', name: 'Platform Y E&I Installation & Pre-Testing', dur: 22, preds: [pred('PLT-Y-PIP', 'SS', 10)], req: { EI_CRW: 1 }, crash: null, cal: 'wd6', phase: wbsPath(pm, 'PXY.02.Y'), wbsCode: 'PXY.02.Y', creditRule: 'instrument' },
  );

  // 45 m Bridge X-Y
  acts.push(
    { id: 'PLT-BR-STR', name: '45 m Bridge X-Y Truss Fabrication & Trial Fit', dur: 36, preds: [pred('PLT-ENG-01'), pred('PLT-PRC-01')], req: { STR_CRW: 1 }, crash: null, cal: 'wd6', phase: wbsPath(pm, 'PXY.02.BR'), wbsCode: 'PXY.02.BR', creditRule: 'structural steel' },
    { id: 'PLT-BR-PIP', name: '45 m Bridge X-Y Process & Utility Piping', dur: 20, preds: [pred('PLT-BR-STR')], req: { PIP_CRW: 1 }, crash: null, cal: 'wd6', phase: wbsPath(pm, 'PXY.02.BR'), wbsCode: 'PXY.02.BR', creditRule: 'piping installation' },
  );

  // Offshore Load-out, Sail-away, Lifts (Platform Y FS +3 d after Platform X!), Bridge closure, Hook-up
  const loFrag = getFragnet(rb, 'epcc-platform-loadout-offshore');
  const loActs = expandFragnet(loFrag, {
    prefix: 'PLT',
    phase: wbsPath(pm, 'PXY.05'),
    wbsCode: 'PXY.05',
    cal: 'all7',
    entryPreds: [pred('PLT-X-RF-EI'), pred('PLT-Y-EI'), pred('PLT-BR-PIP')],
    overrides: {
      'LO-01': { phase: wbsPath(pm, 'PXY.03.HT'), wbsCode: 'PXY.03.HT', req: { COMM_CRW: 1 }, creditRule: 'commissioning system' },
      'LO-02': { phase: wbsPath(pm, 'PXY.03.LO'), wbsCode: 'PXY.03.LO', req: { STR_CRW: 1 } },
      'LO-03': { phase: wbsPath(pm, 'PXY.04'), wbsCode: 'PXY.04', req: { HLV_SPREAD: 1 } },
      'LO-04': { phase: wbsPath(pm, 'PXY.04'), wbsCode: 'PXY.04', req: { HLV_SPREAD: 1 } },
      'LO-05': { phase: wbsPath(pm, 'PXY.05'), wbsCode: 'PXY.05', req: { HLV_SPREAD: 1 } },
      'LO-06': { phase: wbsPath(pm, 'PXY.05'), wbsCode: 'PXY.05', preds: [pred('PLT-LO-05', 'FS', 3)], req: { HLV_SPREAD: 1 } },
      'LO-07': { phase: wbsPath(pm, 'PXY.05'), wbsCode: 'PXY.05', preds: [pred('PLT-LO-06')], req: { HLV_SPREAD: 1 } },
      'LO-08': { phase: wbsPath(pm, 'PXY.06.HU'), wbsCode: 'PXY.06.HU', preds: [pred('PLT-LO-07')], req: { COMM_CRW: 2 }, creditRule: 'commissioning system' },
    },
  });
  acts.push(...loActs);

  // System-by-system commissioning
  const commFrag = getFragnet(rb, 'epcc-system-commissioning');
  const commActs = expandFragnet(commFrag, {
    prefix: 'PLT-SYS',
    phase: wbsPath(pm, 'PXY.06.HU'),
    wbsCode: 'PXY.06.HU',
    cal: 'all7',
    entryPreds: [pred('PLT-LO-08')],
    req: { COMM_CRW: 2 },
    creditRule: 'commissioning system',
  });
  acts.push(...commActs);

  acts.push({
    id: 'PLT-M1',
    name: 'First Production — Platforms X & Y Connected',
    dur: 0,
    preds: [pred(commActs[commActs.length - 1].id)],
    req: {},
    crash: null,
    cal: 'all7',
    phase: wbsPath(pm, 'PXY.06'),
    wbsCode: 'PXY.06',
    milestone: true,
  });

  return finalizeRulebookDemo('rb-offshore-platforms', { ...wbsRes.project, activities: acts }, rb, {
    wbsTemplate: 'EPCC-WBS-PLT',
    decksPlatformX: ['Sub-cellar', 'Cellar', 'Mezzanine', 'Main', 'Roof'],
    bridgeLengthM: 45,
    liftLagDays: 3,
  });
}

// ============================================================================
// 4. FPU EPCC + Monte Carlo Risk (rb-fpu-epcc-risk)
// ============================================================================
function matchRangeForWbs(wbsCode: string, ranges: RiskDurationRangeDef[]): RiskDurationRangeDef | null {
  if (wbsCode.startsWith('FPU3D.E')) return ranges.find((r) => r.bucket === 'Engineering') || null;
  if (wbsCode.startsWith('FPU3D.P.LL')) {
    return wbsCode.includes('STEEL') || wbsCode.includes('BULK')
      ? ranges.find((r) => r.bucket === 'Long-lead other') || null
      : ranges.find((r) => r.bucket === 'Long-lead manufacturing') || null;
  }
  if (wbsCode.startsWith('FPU3D.P')) return ranges.find((r) => r.bucket === 'Non-long-lead procurement') || null;
  if (wbsCode.startsWith('FPU3D.C.HK')) return ranges.find((r) => r.bucket === 'Hook-up') || null;
  if (wbsCode.startsWith('FPU3D.C')) return ranges.find((r) => r.bucket === 'Yard construction') || null;
  if (wbsCode.startsWith('FPU3D.CM')) return ranges.find((r) => r.bucket === 'Commissioning') || null;
  if (wbsCode.startsWith('FPU3D.OFF')) return ranges.find((r) => r.bucket === 'Offshore') || null;
  return null;
}

export function buildFpuEpccRiskDemo(E: EngineLike): Record<string, any> {
  const rb = getEpccRulebook();
  const horizon = 1400;
  const base: Record<string, any> = {
    key: 'custom',
    name: 'FPU EPCC + Monte Carlo Risk',
    unit: 'wd',
    startDate: '2027-01-04',
    horizon,
    defaultCal: 'wd6',
    calendars: makeBaseCalendars(E, horizon),
    resources: [
      { id: 'ENG_TEAM', name: 'EPCC Engineering Team', cap: 4, rate: 1600, color: '#3182CE' },
      { id: 'HULL_YARD', name: 'Hull Shipyard Crew', cap: 2, rate: 3200, color: '#2B6CB0' },
      { id: 'MOD_YARD', name: 'Topside Module Yard Crews', cap: 4, rate: 2600, color: '#2F855A' },
      { id: 'HOOKUP_CRW', name: 'Integration & Hook-Up Crew', cap: 3, rate: 2900, color: '#D69E2E' },
      { id: 'COMM_TEAM', name: 'FPU Commissioning Team', cap: 3, rate: 2400, color: '#805AD5' },
      { id: 'OFF_SPREAD', name: 'Offshore Tow & Mooring Spread', cap: 1, rate: 15000, color: '#C53030' },
    ],
    activities: [],
    dayCost: 11500,
    deadlineWd: null,
    penaltyPerDay: 0,
    currency: 'USD',
    note: 'Clean-room FPU EPCC + Monte Carlo Risk demo built from Solvarium Rule Book (EPCC-WBS-FPU): Hull + 4 parallel topside modules (UT, PR, CO, PL) converging at Hook-up (KM-0070), all 13 key milestones (KM-0010..KM-0130), and the full Rule Book Monte Carlo Risk Template (8 triangular phase ranges + 4 discrete risk events) pre-loaded and ready to run.',
  };

  const wbsRes = applyWbsTemplateToProject(base, getWbsBook(rb, 'EPCC-WBS-FPU'), { mode: 'replace' });
  const pm = pathMapFrom(wbsRes.pathCodes);
  const acts: DemoActivity[] = [];
  const kmPhase = wbsPath(pm, 'FPU3D.KM');

  // Early milestones KM-0010..KM-0030
  acts.push(
    { id: 'KM-0010', name: 'KM-0010 Contract Award & Effective Date', dur: 0, preds: [], req: {}, crash: null, cal: 'wd5', phase: kmPhase, wbsCode: 'FPU3D.KM', milestone: true },
    { id: 'FPU-ENG-GN', name: 'General Engineering & Design Basis Approval', dur: 35, preds: [pred('KM-0010')], req: { ENG_TEAM: 1 }, crash: null, cal: 'wd5', phase: wbsPath(pm, 'FPU3D.E.GN'), wbsCode: 'FPU3D.E.GN', creditRule: 'engineering document' },
    { id: 'KM-0020', name: 'KM-0020 30% Model Review & Design Freeze', dur: 0, preds: [pred('FPU-ENG-GN')], req: {}, crash: null, cal: 'wd5', phase: kmPhase, wbsCode: 'FPU3D.KM', milestone: true },
  );

  // Hull Engineering, Steel Procurement (RISK-02 target), Hull Yard Construction
  acts.push(
    { id: 'FPU-E-HL', name: 'Hull & Marine Detailed Engineering', dur: 55, preds: [pred('KM-0020')], req: { ENG_TEAM: 1 }, crash: null, cal: 'wd5', phase: wbsPath(pm, 'FPU3D.E.HL'), wbsCode: 'FPU3D.E.HL', creditRule: 'engineering document' },
    { id: 'FPU-P-HL-STEEL', name: 'Hull Primary Steel Plate Procurement & Delivery', dur: 85, preds: [pred('FPU-E-HL', 'SS', 20)], req: {}, crash: null, cal: 'wd5', phase: wbsPath(pm, 'FPU3D.P.LL'), wbsCode: 'FPU3D.P.LL.STEEL', creditRule: 'procurement bulk' },
    { id: 'FPU-P-HL-EQP', name: 'Hull Marine Systems & Thrusters Procurement', dur: 95, preds: [pred('FPU-E-HL', 'SS', 25)], req: {}, crash: null, cal: 'wd5', phase: wbsPath(pm, 'FPU3D.P.HL'), wbsCode: 'FPU3D.P.HL', creditRule: 'procurement long lead' },
    { id: 'KM-0030', name: 'KM-0030 First Steel Cut (Hull)', dur: 0, preds: [pred('FPU-P-HL-STEEL')], req: {}, crash: null, cal: 'wd6', phase: kmPhase, wbsCode: 'FPU3D.KM', milestone: true },
    { id: 'FPU-HL-01', name: 'Hull Bow & Forepeak Block Fabrication', dur: 65, preds: [pred('KM-0030')], req: { HULL_YARD: 1 }, crash: null, cal: 'wd6', phase: wbsPath(pm, 'FPU3D.C.HL'), wbsCode: 'FPU3D.C.HL', creditRule: 'structural steel' },
    { id: 'FPU-HL-02', name: 'Hull Midship Keel Laying & Cargo Block Erection', dur: 90, preds: [pred('FPU-HL-01', 'SS', 25)], req: { HULL_YARD: 1 }, crash: null, cal: 'wd6', phase: wbsPath(pm, 'FPU3D.C.HL'), wbsCode: 'FPU3D.C.HL', creditRule: 'structural steel' },
    { id: 'FPU-HL-03', name: 'Hull Stern, Outfitting & Float-Out Readiness', dur: 70, preds: [pred('FPU-HL-02', 'SS', 40), pred('FPU-P-HL-EQP')], req: { HULL_YARD: 1 }, crash: null, cal: 'wd6', phase: wbsPath(pm, 'FPU3D.C.HL'), wbsCode: 'FPU3D.C.HL', creditRule: 'structural steel' },
    { id: 'KM-0040', name: 'KM-0040 Hull Keel Laying', dur: 0, preds: [pred('FPU-HL-02', 'SS', 1)], req: {}, crash: null, cal: 'wd6', phase: kmPhase, wbsCode: 'FPU3D.KM', milestone: true },
    { id: 'KM-0050', name: 'KM-0050 Hull Float-Out & Quay Moored', dur: 0, preds: [pred('FPU-HL-03')], req: {}, crash: null, cal: 'wd6', phase: kmPhase, wbsCode: 'FPU3D.KM', milestone: true },
  );

  // 4 Parallel Topside Modules (UT, PR, CO, PL) converging at Hook-up (merge bias!)
  const modFrag = getFragnet(rb, 'epcc-fpu-module-yard');
  const modules: Array<{ code: 'UT' | 'PR' | 'CO' | 'PL'; name: string; engDur: number; llDur: number; nonLlDur: number; modScale: number }> = [
    { code: 'UT', name: 'Utility Module', engDur: 50, llDur: 110, nonLlDur: 60, modScale: 0.95 },
    { code: 'PR', name: 'Production Module', engDur: 55, llDur: 125, nonLlDur: 65, modScale: 1.05 },
    { code: 'CO', name: 'Compressor Module', engDur: 55, llDur: 140, nonLlDur: 65, modScale: 1.0 },
    { code: 'PL', name: 'Power & LQ Module', engDur: 50, llDur: 120, nonLlDur: 60, modScale: 1.0 },
  ];

  const modLiftIds: string[] = [];
  const modCommIds: string[] = [];

  for (const m of modules) {
    const eId = `FPU-E-${m.code}`;
    const pLlId = `FPU-P-LL-${m.code}`;
    const pNlId = `FPU-P-NL-${m.code}`;
    acts.push(
      {
        id: eId,
        name: `${m.name} (${m.code}) Detailed Engineering (3D/IFC)`,
        dur: m.engDur,
        preds: [pred('KM-0020')],
        req: { ENG_TEAM: 1 },
        crash: null,
        cal: 'wd5',
        phase: wbsPath(pm, `FPU3D.E.${m.code}`),
        wbsCode: `FPU3D.E.${m.code}`,
        creditRule: 'engineering document',
      },
      {
        id: pLlId,
        name: `${m.name} (${m.code}) Long-Lead Rotating & Process Equipment`,
        dur: m.llDur,
        preds: [pred(eId, 'SS', 15)],
        req: {},
        crash: null,
        cal: 'wd5',
        phase: wbsPath(pm, 'FPU3D.P.LL'),
        wbsCode: 'FPU3D.P.LL',
        creditRule: 'procurement long lead',
      },
      {
        id: pNlId,
        name: `${m.name} (${m.code}) Bulk Steel, Piping & E&I Materials`,
        dur: m.nonLlDur,
        preds: [pred(eId, 'SS', 20)],
        req: {},
        crash: null,
        cal: 'wd5',
        phase: wbsPath(pm, `FPU3D.P.${m.code}`),
        wbsCode: `FPU3D.P.${m.code}`,
        creditRule: 'procurement bulk',
      },
    );

    const mActs = expandFragnet(modFrag, {
      prefix: `FPU-${m.code}`,
      phase: wbsPath(pm, `FPU3D.C.${m.code}`),
      wbsCode: `FPU3D.C.${m.code}`,
      cal: 'wd6',
      entryPreds: [pred(eId), pred(pNlId)],
      req: { MOD_YARD: 1 },
      nameSuffix: m.code,
      overrides: {
        'MY-01': { dur: Math.round(30 * m.modScale), creditRule: 'structural steel' },
        'MY-02': { dur: Math.round(15 * m.modScale), preds: [pred(`FPU-${m.code}-MY-01`, 'SS', 15), pred(pLlId)], creditRule: 'equipment setting' },
        'MY-03': { dur: Math.round(40 * m.modScale), creditRule: 'piping installation' },
        'MY-04': { dur: Math.round(30 * m.modScale), creditRule: 'electrical' },
        'MY-08': { preds: [pred(`FPU-${m.code}-MY-07`), pred('KM-0050')], creditRule: 'equipment setting' },
      },
    });
    acts.push(...mActs);
    const liftId = `FPU-${m.code}-MY-08`;
    modLiftIds.push(liftId);

    const cmId = `FPU-CM-${m.code}`;
    acts.push({
      id: cmId,
      name: `${m.name} (${m.code}) Subsystem Pre-Commissioning & Commissioning`,
      dur: 22,
      preds: [pred('KM-0070')],
      req: { COMM_TEAM: 1 },
      crash: null,
      cal: 'wd6',
      phase: wbsPath(pm, `FPU3D.CM.${m.code}`),
      wbsCode: `FPU3D.CM.${m.code}`,
      creditRule: 'commissioning system',
    });
    modCommIds.push(cmId);
  }

  acts.push({
    id: 'KM-0060',
    name: 'KM-0060 All Topside Modules Lifted onto Hull',
    dur: 0,
    preds: modLiftIds.map((id) => pred(id)),
    req: {},
    crash: null,
    cal: 'wd6',
    phase: kmPhase,
    wbsCode: 'FPU3D.KM',
    milestone: true,
  });

  // Hook-up & Integration on Hull (epcc-fpu-hookup) -> KM-0070
  const hkFrag = getFragnet(rb, 'epcc-fpu-hookup');
  const hkActs = expandFragnet(hkFrag, {
    prefix: 'FPU',
    phase: wbsPath(pm, 'FPU3D.C.HK'),
    wbsCode: 'FPU3D.C.HK',
    cal: 'wd6',
    entryPreds: [pred('KM-0060')],
    req: { HOOKUP_CRW: 1 },
    creditRule: 'piping installation',
  });
  acts.push(...hkActs);

  acts.push(
    { id: 'KM-0070', name: 'KM-0070 Topside Hook-Up & Integration Complete', dur: 0, preds: hkActs.map((a) => pred(a.id)), req: {}, crash: null, cal: 'wd6', phase: kmPhase, wbsCode: 'FPU3D.KM', milestone: true },
    { id: 'KM-0080', name: 'KM-0080 Mechanical Completion (All Systems)', dur: 0, preds: modCommIds.map((id) => pred(id)), req: {}, crash: null, cal: 'wd6', phase: kmPhase, wbsCode: 'FPU3D.KM', milestone: true },
    { id: 'FPU-CM-INT', name: 'Integrated FPU Commissioning & Punch-List Close-Out', dur: 28, preds: [pred('KM-0080')], req: { COMM_TEAM: 2 }, crash: null, cal: 'wd6', phase: wbsPath(pm, 'FPU3D.CM.FPU'), wbsCode: 'FPU3D.CM.FPU', creditRule: 'commissioning system' },
    { id: 'KM-0090', name: 'KM-0090 Ready for Sail-Away (RFS)', dur: 0, preds: [pred('FPU-CM-INT')], req: {}, crash: null, cal: 'all7', phase: kmPhase, wbsCode: 'FPU3D.KM', milestone: true },
    { id: 'FPU-OFF-01', name: 'Offshore Mooring Pre-Lay & Anchor Installation', dur: 22, preds: [pred('KM-0070')], req: { OFF_SPREAD: 1 }, crash: null, cal: 'all7', phase: wbsPath(pm, 'FPU3D.OFF.MOR'), wbsCode: 'FPU3D.OFF.MOR', creditRule: 'pile' },
    { id: 'FPU-OFF-02', name: 'FPU Wet Tow & Transit to Offshore Field', dur: 16, preds: [pred('KM-0090'), pred('FPU-OFF-01')], req: { OFF_SPREAD: 1 }, crash: null, cal: 'all7', phase: wbsPath(pm, 'FPU3D.OFF.TOW'), wbsCode: 'FPU3D.OFF.TOW' },
    { id: 'KM-0100', name: 'KM-0100 Arrival at Field & Mooring Hook-Up', dur: 0, preds: [pred('FPU-OFF-02')], req: {}, crash: null, cal: 'all7', phase: kmPhase, wbsCode: 'FPU3D.KM', milestone: true },
    { id: 'FPU-OFF-03', name: 'Offshore Riser Pull-In, Hook-Up & Final Commissioning', dur: 30, preds: [pred('KM-0100')], req: { OFF_SPREAD: 1, COMM_TEAM: 2 }, crash: null, cal: 'all7', phase: wbsPath(pm, 'FPU3D.OFF.HUC'), wbsCode: 'FPU3D.OFF.HUC', creditRule: 'commissioning system' },
    { id: 'KM-0110', name: 'KM-0110 Ready for Start-Up (RFSU)', dur: 0, preds: [pred('FPU-OFF-03')], req: {}, crash: null, cal: 'all7', phase: kmPhase, wbsCode: 'FPU3D.KM', milestone: true },
    { id: 'FPU-OFF-04', name: 'First Hydrocarbon Introduction & 72h Performance Test', dur: 10, preds: [pred('KM-0110')], req: { COMM_TEAM: 2 }, crash: null, cal: 'all7', phase: wbsPath(pm, 'FPU3D.OFF.HUC'), wbsCode: 'FPU3D.OFF.HUC', creditRule: 'commissioning system' },
    { id: 'KM-0120', name: 'KM-0120 First Production Achieved', dur: 0, preds: [pred('FPU-OFF-04')], req: {}, crash: null, cal: 'all7', phase: kmPhase, wbsCode: 'FPU3D.KM', milestone: true },
    { id: 'KM-0130', name: 'KM-0130 Provisional Acceptance Certificate (PAC)', dur: 0, preds: [pred('KM-0120', 'FS', 5)], req: {}, crash: null, cal: 'all7', phase: kmPhase, wbsCode: 'FPU3D.KM', milestone: true },
  );

  // Pre-load and apply the Rule Book Monte Carlo Risk Template (8 triangular ranges + 4 discrete risk events)
  const riskTpl = rb.riskTemplate;
  const f66Inputs: Record<string, { o: number; ml: number; p: number; dist: 'tri'; basis: string }> = {};
  if (riskTpl) {
    for (const a of acts) {
      if (a.dur <= 0) continue;
      const band = matchRangeForWbs(a.wbsCode, riskTpl.durationRanges);
      if (!band) continue;
      const o = Math.max(1, Math.round(a.dur * (1 + band.minPct / 100)));
      const ml = a.dur;
      const p = Math.max(ml + 1, Math.round(a.dur * (1 + band.maxPct / 100)));
      f66Inputs[a.id] = { o, ml, p, dist: 'tri', basis: band.bucket };
    }
  }

  const eventTargets: Record<string, string[]> = {
    'RISK-01': ['FPU-P-LL-CO'],
    'RISK-02': ['FPU-P-HL-STEEL'],
    'RISK-03': ['FPU-CM-INT'],
    'RISK-04': ['FPU-OFF-02', 'FPU-OFF-03'],
  };

  const f66Events = (riskTpl?.riskEvents || []).map((ev) => ({
    id: ev.id,
    name: ev.name,
    prob: ev.probabilityPct,
    postProb: Math.max(10, Math.round(ev.probabilityPct * 0.5)),
    o: ev.impactMinWd,
    ml: ev.impactMlWd ?? Math.round((ev.impactMinWd + ev.impactMaxWd) / 2),
    p: ev.impactMaxWd,
    acts: eventTargets[ev.id] || ['KM-0130'],
    cost: 0,
    sourceKind: ev.sourceKind || 'benchmark_assumption',
  }));

  const projWithActs: Record<string, any> = {
    ...wbsRes.project,
    activities: acts,
    ext: {
      ...(wbsRes.project.ext || {}),
      F66: {
        mode: 'sched',
        base: 'manual',
        dist: 'tri',
        iterations: riskTpl?.iterations || 3000,
        seed: 42,
        inputs: f66Inputs,
        events: f66Events,
        rulebookRiskTemplate: riskTpl || null,
      },
    },
  };

  return finalizeRulebookDemo('rb-fpu-epcc-risk', projWithActs, rb, {
    wbsTemplate: 'EPCC-WBS-FPU',
    keyMilestones: 13,
    riskRangesApplied: Object.keys(f66Inputs).length,
    riskEventsApplied: f66Events.length,
  });
}

// ============================================================================
// 5. Separator & Piping Deck Sequence (rb-separator-piping-deck)
// ============================================================================
export function buildSeparatorPipingDeckDemo(E: EngineLike): Record<string, any> {
  const rb = getEpccRulebook();
  const horizon = 240;
  const base: Record<string, any> = {
    key: 'custom',
    name: 'Separator & Piping Deck Sequence',
    unit: 'wd',
    startDate: '2027-03-01',
    horizon,
    defaultCal: 'wd6',
    calendars: makeBaseCalendars(E, horizon),
    resources: [
      { id: 'SHOP_CRW', name: 'Pipe Spool Shop Crew', cap: 2, rate: 1150, color: '#2B6CB0' },
      { id: 'DECK_STR', name: 'Deck Structural & Rigging Crew', cap: 2, rate: 1500, color: '#38A169' },
      { id: 'PIP_FLD', name: 'Field Piping & Valve Crew', cap: 2, rate: 1400, color: '#D69E2E' },
      { id: 'INST_CRW', name: 'Instrumentation & Loop Crew', cap: 1, rate: 1300, color: '#805AD5' },
      { id: 'COMM_CRW', name: 'System Commissioning Crew', cap: 1, rate: 1850, color: '#E53E3E' },
    ],
    activities: [],
    dayCost: 3400,
    deadlineWd: null,
    penaltyPerDay: 0,
    currency: 'USD',
    note: 'Short, instant-opening offshore deck sequence built directly from 4 Solvarium Rule Book fragnets: spool fabrication (SF-01..07), separator vessel lift before deck closure (SI-01..07), pig traps & flare vessel deck order (PT-01..07), and system commissioning with flare-ready tie-in (SC-01..04).',
  };

  const wbsRows = [
    { code: 'SPD', name: 'Separator & Piping Deck Sequence', parent: null },
    { code: 'SPD.M', name: 'Milestones & Isometric Release', parent: 'SPD' },
    { code: 'SPD.SF', name: 'Spool Fabrication (Shop)', parent: 'SPD' },
    { code: 'SPD.PT', name: 'Sub-cellar Deck, Flare Vessel & Pig Traps', parent: 'SPD' },
    { code: 'SPD.SI', name: 'Cellar Deck Separator Vessel & Piping', parent: 'SPD' },
    { code: 'SPD.SC', name: 'System Commissioning & Flare Tie-in', parent: 'SPD' },
  ];
  const wbsRes = applyWbsTemplateToProject(base, wbsRows, { mode: 'replace' });
  const pm = pathMapFrom(wbsRes.pathCodes);
  const acts: DemoActivity[] = [];

  acts.push(
    { id: 'SPD-M0', name: 'IFC Isometrics & Deck Materials Released', dur: 0, preds: [], req: {}, crash: null, cal: 'wd6', phase: wbsPath(pm, 'SPD.M'), wbsCode: 'SPD.M', milestone: true },
    { id: 'SPD-MAT-01', name: 'Receive Separator Vessel V-2101, Pig Traps & Pipe Material', dur: 6, preds: [pred('SPD-M0')], req: {}, crash: null, cal: 'wd6', phase: wbsPath(pm, 'SPD.M'), wbsCode: 'SPD.M', creditRule: 'procurement bulk' },
  );

  // 1. Spool fabrication (SF-01..07)
  const sfActs = expandFragnet(getFragnet(rb, 'epcc-spool-fabrication'), {
    prefix: '',
    phase: wbsPath(pm, 'SPD.SF'),
    wbsCode: 'SPD.SF',
    cal: 'wd6',
    entryPreds: [pred('SPD-MAT-01')],
    req: { SHOP_CRW: 1 },
    creditRule: 'spool fabrication',
  });
  acts.push(...sfActs);

  // 2. Pig traps & flare vessel deck order (PT-01..07)
  const ptActs = expandFragnet(getFragnet(rb, 'epcc-pigtrap-deck-install'), {
    prefix: '',
    phase: wbsPath(pm, 'SPD.PT'),
    wbsCode: 'SPD.PT',
    cal: 'wd6',
    entryPreds: [pred('SPD-M0')],
    req: { DECK_STR: 1 },
    creditRule: 'structural steel',
    overrides: {
      'PT-02': { preds: [pred('PT-01'), pred('SPD-MAT-01')], creditRule: 'equipment setting' },
      'PT-03': { preds: [pred('PT-02')], req: { PIP_FLD: 1 }, creditRule: 'equipment setting' },
      'PT-06': { preds: [pred('PT-05'), pred('SF-07')], req: { PIP_FLD: 1 }, creditRule: 'piping installation' },
      'PT-07': { req: { PIP_FLD: 1 }, creditRule: 'piping installation' },
    },
  });
  acts.push(...ptActs);

  // 3. Separator vessel cellar-deck lift before deck closure (SI-01..07)
  const siActs = expandFragnet(getFragnet(rb, 'epcc-separator-install'), {
    prefix: '',
    phase: wbsPath(pm, 'SPD.SI'),
    wbsCode: 'SPD.SI',
    cal: 'wd6',
    entryPreds: [pred('PT-04')],
    req: { PIP_FLD: 1 },
    creditRule: 'piping installation',
    overrides: {
      'SI-01': { req: { DECK_STR: 1 }, creditRule: 'structural steel' },
      'SI-02': { preds: [pred('SI-01'), pred('SPD-MAT-01')], req: { DECK_STR: 1 }, creditRule: 'equipment setting' },
      'SI-03': { req: { DECK_STR: 1 }, creditRule: 'equipment setting' },
      'SI-04': { preds: [pred('SI-03'), pred('SF-07')], req: { PIP_FLD: 1 }, creditRule: 'piping installation' },
      'SI-07': { req: { INST_CRW: 1 }, creditRule: 'instrument' },
    },
  });
  acts.push(...siActs);

  // Deck closure + flare-ready tie-in milestone
  acts.push(
    { id: 'SPD-CLOSE-01', name: 'Upper Deck Closure & Grating After Vessel Lift', dur: 3, preds: [pred('SI-03'), pred('PT-05')], req: { DECK_STR: 1 }, crash: null, cal: 'wd6', phase: wbsPath(pm, 'SPD.SI'), wbsCode: 'SPD.SI', creditRule: 'structural steel' },
    { id: 'SPD-FLARE-RDY', name: 'Flare System & Pig Traps Ready for Tie-In', dur: 0, preds: [pred('PT-07')], req: {}, crash: null, cal: 'wd6', phase: wbsPath(pm, 'SPD.SC'), wbsCode: 'SPD.SC', milestone: true },
  );

  // 4. System commissioning (SC-01..04 with flare-ready tie-in)
  const scActs = expandFragnet(getFragnet(rb, 'epcc-system-commissioning'), {
    prefix: '',
    phase: wbsPath(pm, 'SPD.SC'),
    wbsCode: 'SPD.SC',
    cal: 'wd6',
    entryPreds: [pred('SI-06'), pred('SI-07'), pred('SPD-CLOSE-01'), pred('SPD-FLARE-RDY')],
    req: { COMM_CRW: 1 },
    creditRule: 'commissioning system',
  });
  acts.push(...scActs);

  acts.push({
    id: 'SPD-M1',
    name: 'Separator & Piping Deck Ready for Hydrocarbon Start-Up',
    dur: 0,
    preds: [pred('SC-04')],
    req: {},
    crash: null,
    cal: 'wd6',
    phase: wbsPath(pm, 'SPD.SC'),
    wbsCode: 'SPD.SC',
    milestone: true,
  });

  return finalizeRulebookDemo('rb-separator-piping-deck', { ...wbsRes.project, activities: acts }, rb, {
    fragnetsUsed: ['epcc-spool-fabrication', 'epcc-separator-install', 'epcc-pigtrap-deck-install', 'epcc-system-commissioning'],
  });
}
