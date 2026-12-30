import { makeCalendar, solveCPM } from '../engine/engine.js';
import { encodeSlvDocument, decodeSlvDocument } from './slvFormat.js';
import { projectToXER, parseXER, xerToProject } from './xer.js';
import { addUserFields } from './xerUdf.ts';
import { writeP6XML } from './p6xmlWrite.ts';
import { p6xmlToProject } from './p6xml.ts';
import { writeMSPXML, mspxmlToProject } from './mspxml.ts';
import { exportProjectToIfc43, importIfc43ToProject } from './ifc43Adapter.ts';
import { buildUniversalXlsxWorkbook, parseUniversalXlsxWorkbook } from './xlsxUniversal.js';
import { parseCsvGrid, analyzeTabularGrid, buildTabularProject } from './tabularImport.ts';
import { buildImportErrorSummary } from './importSummary.ts';

export type ParityFormatId = 'slv' | 'xer' | 'p6xml' | 'mspdi' | 'ifc43' | 'xlsx' | 'csv';

export interface FormatParityRow {
  format: ParityFormatId;
  label: string;
  ok: boolean;
  activitiesBefore: number;
  activitiesAfter: number;
  linksBefore: number;
  linksAfter: number;
  negativeLagsPreserved: boolean;
  linkTypesPreserved: string[];
  constraintsPreserved: number;
  milestonesPreserved: number;
  splitsPreserved: boolean;
  calendarsPreserved: number;
  holidaysPreserved: number;
  resourcesPreserved: number;
  ratesPreserved: boolean;
  expensesPreserved: boolean;
  baselinesPreserved: number;
  actualsPreserved: number;
  codesPreserved: number;
  notesPreserved: number;
  utf8Preserved: boolean;
  cpmMakespanBefore: number;
  cpmMakespanAfter: number;
  cpmParityOk: boolean;
  byteLength: number;
  limitations: string[];
  issues: string[];
}

export interface MalformedCaseResult {
  name: string;
  format: string;
  handledSafely: boolean;
  headline: string;
  stepsCount: number;
}

export interface InterchangeAuditReport {
  fixtureSummary: {
    name: string;
    startDate: string;
    dataDate: number;
    activities: number;
    wbsCount: number;
    links: number;
    negativeLags: number;
    constraints: number;
    milestones: number;
    calendars: number;
    resources: number;
    makespan: number;
  };
  rows: FormatParityRow[];
  malformedCases: MalformedCaseResult[];
  allPassed: boolean;
}

const START_ISO = '2026-03-02';
const START_DOW = (new Date(START_ISO + 'T00:00:00Z').getUTCDay() + 6) % 7; // Monday = 0
const HORIZON = 365;
const utf8Len = (s: string) => new TextEncoder().encode(s).length;

/** Build a rich multi-WBS schedule exercising every real-world scheduling feature. */
export function buildRichInterchangeFixture(): Record<string, any> {
  const wd5 = makeCalendar('wd5', 'Standard 5-Day + Holiday', [true, true, true, true, true, false, false], START_DOW, HORIZON, {
    nonWorkDays: [15], // 2026-03-17 (Tue)
  }) as Record<string, any>;
  wd5.hoursPerDay = 8;
  wd5.holidays = ['2026-03-17'];

  const wd6 = makeCalendar('wd6', 'Site 6-Day', [true, true, true, true, true, true, false], START_DOW, HORIZON) as Record<string, any>;
  wd6.hoursPerDay = 8;
  wd6.holidays = [];

  const all7 = makeCalendar('all7', '24/7 Offshore Window', [true, true, true, true, true, true, true], START_DOW, HORIZON) as Record<string, any>;
  all7.hoursPerDay = 8;
  all7.holidays = [];

  const activities: Record<string, any>[] = [
    {
      id: 'M01',
      name: 'Notice to Proceed — Café Kickoff',
      wbs: 'Phase 1 / Engineering',
      dur: 0,
      cal: 'wd5',
      p6Type: 'TT_Mile',
      status: 'Complete',
      actStart: 0,
      actFinish: 0,
      pct: 100,
      phys: 100,
      remain: 0,
      blStart: 0,
      blFinish: 0,
      preds: [],
      req: {},
    },
    {
      id: 'A10',
      name: 'Front-End Engineering Design (Équipe)',
      wbs: 'Phase 1 / Engineering',
      dur: 6,
      cal: 'wd5',
      p6Type: 'TT_Task',
      status: 'Complete',
      actStart: 0,
      actFinish: 8,
      pct: 100,
      phys: 100,
      remain: 0,
      blStart: 0,
      blFinish: 8,
      preds: [{ id: 'M01', type: 'FS', lag: 0 }],
      req: { ENG: 2 },
      exp: [{ id: '1', item: 'FEED Review Fee', category: 'ENG', accrual: 'CL_Uniform', units: 1, price: 4500, budgeted: 4500, actual: 4500, remaining: 0 }],
    },
    {
      id: 'A20',
      name: 'Long-Lead Valve Procurement',
      wbs: 'Phase 1 / Procurement',
      dur: 8,
      cal: 'wd5',
      p6Type: 'TT_Task',
      status: 'Active',
      actStart: 4,
      remain: 4,
      pct: 50,
      phys: 50,
      blStart: 4,
      blFinish: 14,
      cstr: { type: 'SNET', day: 4, p6: 'CS_MSOA' },
      preds: [{ id: 'A10', type: 'SS', lag: 2 }],
      req: { ENG: 1 },
    },
    {
      id: 'A30',
      name: 'Civil Piling & Foundation (Split)',
      wbs: 'Phase 2 / Construction / Civil',
      dur: 10,
      cal: 'wd6',
      p6Type: 'TT_Task',
      status: 'NotStart',
      pct: 0,
      phys: 0,
      blStart: 10,
      blFinish: 22,
      suspendDay: 14,
      resumeDay: 16,
      segments: [{ start: 10, finish: 14 }, { start: 16, finish: 22 }],
      cstr: { type: 'SNLT', day: 18, p6: 'CS_MSOB' },
      preds: [{ id: 'A10', type: 'FS', lag: 2 }],
      req: { CREW: 3, CRANE: 1 },
      exp: [{ id: '2', item: 'Ready-Mix Concrete', category: 'MAT', accrual: 'CL_Uniform', units: 120, price: 150, budgeted: 18000, actual: 0, remaining: 18000 }],
    },
    {
      id: 'A40',
      name: 'Structural Steel Erection',
      wbs: 'Phase 2 / Construction / Civil',
      dur: 8,
      cal: 'wd6',
      p6Type: 'TT_Task',
      status: 'NotStart',
      pct: 0,
      phys: 0,
      blStart: 18,
      blFinish: 27,
      cstr: { type: 'FNET', day: 20, p6: 'CS_MEOA' },
      preds: [
        { id: 'A30', type: 'FF', lag: -1 },
        { id: 'A20', type: 'FS', lag: -2 },
      ],
      req: { CREW: 2, CRANE: 1, STEEL: 1 },
    },
    {
      id: 'A50',
      name: 'MEP Piping & Instrumentation',
      wbs: 'Phase 2 / Construction / MEP',
      dur: 6,
      cal: 'wd5',
      p6Type: 'TT_Task',
      status: 'NotStart',
      pct: 0,
      phys: 0,
      blStart: 24,
      blFinish: 32,
      cstr: { type: 'FNLT', day: 45, p6: 'CS_MEOB' },
      preds: [{ id: 'A40', type: 'SS', lag: 1 }],
      req: { CREW: 2 },
    },
    {
      id: 'A60',
      name: 'Pre-Commissioning Loop Checks',
      wbs: 'Phase 3 / Commissioning',
      dur: 4,
      cal: 'all7',
      p6Type: 'TT_Task',
      status: 'NotStart',
      pct: 0,
      phys: 0,
      blStart: 30,
      blFinish: 34,
      cstr: { type: 'ALAP', day: 0, p6: 'CS_ALAP' },
      preds: [{ id: 'A50', type: 'SF', lag: 2 }],
      req: { ENG: 1 },
    },
    {
      id: 'A70',
      name: 'Mandatory Safety Inspection',
      wbs: 'Phase 3 / Commissioning',
      dur: 3,
      cal: 'wd5',
      p6Type: 'TT_Task',
      status: 'NotStart',
      pct: 0,
      phys: 0,
      blStart: 35,
      blFinish: 38,
      cstr: { type: 'MSO', day: 35, p6: 'CS_MANDSTART' },
      preds: [{ id: 'A50', type: 'FS', lag: 0 }],
      req: { ENG: 1 },
    },
    {
      id: 'A80',
      name: 'Performance Test Run',
      wbs: 'Phase 3 / Commissioning',
      dur: 4,
      cal: 'all7',
      p6Type: 'TT_Task',
      status: 'NotStart',
      pct: 0,
      phys: 0,
      blStart: 38,
      blFinish: 42,
      cstr: { type: 'MFO', day: 42, p6: 'CS_MANDFIN' },
      preds: [
        { id: 'A60', type: 'FS', lag: 0 },
        { id: 'A70', type: 'FS', lag: 0 },
      ],
      req: { ENG: 2, CREW: 1 },
    },
    {
      id: 'M99',
      name: 'Ready for Handover Milestone',
      wbs: 'Phase 3 / Commissioning',
      dur: 0,
      cal: 'wd5',
      p6Type: 'TT_FinMile',
      status: 'NotStart',
      pct: 0,
      phys: 0,
      blStart: 42,
      blFinish: 42,
      preds: [{ id: 'A80', type: 'FS', lag: 0 }],
      req: {},
    },
  ];

  const resources = [
    { id: 'ENG', name: 'Process Engineer', cap: 4, rate: 960, type: 'RT_Labor' },
    { id: 'CREW', name: 'Site Construction Crew', cap: 6, rate: 640, type: 'RT_Labor' },
    { id: 'CRANE', name: 'Heavy Crawler Crane', cap: 2, rate: 2000, type: 'RT_Equip' },
    { id: 'STEEL', name: 'Structural Steel Lot', cap: 10, rate: 1200, type: 'RT_Mat' },
  ];

  return {
    name: 'Parity Interchange Showcase — Café',
    code: 'PARITY-2026',
    startDate: START_ISO,
    dataDate: 8,
    defaultCal: 'wd5',
    currency: 'USD',
    horizon: HORIZON,
    calendars: { wd5, wd6, all7 },
    resources,
    activities,
    baselines: {
      list: [
        {
          id: 'bl-01',
          name: 'Approved Baseline Rev 0',
          slot: 'project',
          createdAt: '2026-03-02T08:00:00Z',
          activities: activities.map((a) => ({ id: a.id, blStart: a.blStart, blFinish: a.blFinish, dur: a.dur })),
        },
      ],
      slots: { project: 'bl-01' },
      evmSlot: 'project',
    },
    ext: {
      F16: {
        codes: {
          M01: { Discipline: 'PM', Area: 'Plant-North' },
          A10: { Discipline: 'Engineering', Area: 'Plant-North' },
          A20: { Discipline: 'Procurement', Area: 'Plant-North' },
          A30: { Discipline: 'Civil', Area: 'Jetty' },
          A40: { Discipline: 'Structural', Area: 'Jetty' },
          A50: { Discipline: 'MEP', Area: 'Process' },
          A60: { Discipline: 'Commissioning', Area: 'Process' },
          A70: { Discipline: 'HSE', Area: 'Process' },
          A80: { Discipline: 'Commissioning', Area: 'Process' },
          M99: { Discipline: 'PM', Area: 'Plant-North' },
        },
      },
      U04: {
        notes: {
          A10: [{ id: 'n1', at: 1772438400000, text: 'Client approved FEED package rev B', by: 'Lead', src: 'Solvarium' }],
          A30: [{ id: 'n2', at: 1772438400000, text: 'Planned 2-day pause for curing & piling rig relocation', by: 'Planner', src: 'Solvarium' }],
          M99: [{ id: 'n3', at: 1772438400000, text: 'Contractual handover target with café commissioning signoff', by: 'PM', src: 'Solvarium' }],
        },
      },
    },
  };
}

function countLinks(p: Record<string, any>): number {
  return (p.activities || []).reduce((n: number, a: Record<string, any>) => n + ((a.preds && a.preds.length) || 0), 0);
}

function linkTypesOf(p: Record<string, any>): string[] {
  const s = new Set<string>();
  for (const a of p.activities || []) {
    for (const pr of a.preds || []) s.add(String((pr && pr.type) || 'FS').toUpperCase());
  }
  return [...s].sort();
}

function hasNegativeLags(p: Record<string, any>): boolean {
  let count = 0;
  for (const a of p.activities || []) {
    for (const pr of a.preds || []) if (Number(pr && pr.lag) < 0) count++;
  }
  return count >= 2;
}

function countHolidays(p: Record<string, any>): number {
  let total = 0;
  for (const c of Object.values((p.calendars || {}) as Record<string, any>)) {
    if (!c) continue;
    if (Array.isArray(c.holidays) && c.holidays.length) {
      total += c.holidays.length;
    } else if (Array.isArray(c.exceptions) && c.exceptions.length) {
      total += c.exceptions.length;
    } else if (c.isWork && c.isWork.length && Array.isArray(c.week) && c.week.length === 7) {
      const day0 = Number(c.day0 || 0);
      for (let d = 0; d < Math.min(c.isWork.length, 365); d++) {
        if (!c.isWork[d] && c.week[(day0 + d) % 7]) total++;
      }
    }
  }
  return total;
}

function countNotes(p: Record<string, any>): number {
  const raw = (p.ext && p.ext.U04) || {};
  const u04 = raw && typeof raw === 'object' && raw.notes && typeof raw.notes === 'object' ? raw.notes : raw;
  return Object.values(u04).reduce((s: number, v: any) => s + (Array.isArray(v) ? v.length : 0), 0);
}

function countCodes(p: Record<string, any>): number {
  const codes = (p.ext && p.ext.F16 && p.ext.F16.codes) || {};
  return Object.keys(codes).length;
}

function buildCsvFromProject(project: Record<string, any>): string {
  const esc = (v: unknown) => {
    const s = String(v == null ? '' : v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ['Activity ID', 'Activity Name', 'WBS', 'Original Duration', 'Predecessors', '% Complete', 'Calendar'];
  const rows = [header.map(esc).join(',')];
  for (const a of project.activities || []) {
    const preds = (a.preds || [])
      .map((pr: any) => `${pr.id}${pr.type || 'FS'}${pr.lag ? (pr.lag > 0 ? `+${pr.lag}` : String(pr.lag)) : ''}`)
      .join('; ');
    const calLabel = a.cal === 'all7' ? '7d' : a.cal === 'wd6' ? '6d' : '5d';
    rows.push([a.id, a.name, a.wbs || '', a.dur, preds, a.pct ?? 0, calLabel].map(esc).join(','));
  }
  return '\uFEFF' + rows.join('\r\n');
}

function inspectImported(
  format: ParityFormatId,
  label: string,
  src: Record<string, any>,
  srcCpm: Record<string, any>,
  imported: Record<string, any>,
  byteLength: number,
  limitations: string[],
  checkStrict: (row: FormatParityRow, imp: Record<string, any>) => void,
): FormatParityRow {
  const issues: string[] = [];
  let cpmAfter: Record<string, any> = { ok: false, makespan: -1 };
  try {
    cpmAfter = solveCPM(imported) as Record<string, any>;
  } catch (e: any) {
    issues.push(`CPM failed after re-import: ${String(e?.message || e)}`);
  }

  const acts = imported.activities || [];
  const row: FormatParityRow = {
    format,
    label,
    ok: false,
    activitiesBefore: src.activities.length,
    activitiesAfter: acts.length,
    linksBefore: countLinks(src),
    linksAfter: countLinks(imported),
    negativeLagsPreserved: hasNegativeLags(imported),
    linkTypesPreserved: linkTypesOf(imported),
    constraintsPreserved: acts.filter((a: any) => a.cstr && a.cstr.type && a.cstr.type !== 'ASAP').length,
    milestonesPreserved: acts.filter((a: any) => Number(a.dur) === 0).length,
    splitsPreserved: acts.some((a: any) => a.suspendDay != null && a.resumeDay != null) || acts.some((a: any) => Array.isArray(a.segments) && a.segments.length >= 2),
    calendarsPreserved: Object.keys(imported.calendars || {}).length,
    holidaysPreserved: countHolidays(imported),
    resourcesPreserved: (imported.resources || []).length,
    ratesPreserved: (imported.resources || []).some((r: any) => Number(r.rate) > 0),
    expensesPreserved: acts.some((a: any) => Array.isArray(a.exp) && a.exp.length > 0),
    baselinesPreserved: acts.filter((a: any) => a.blStart != null || a.tgtStart != null).length,
    actualsPreserved: acts.filter((a: any) => a.status === 'Complete' || a.status === 'Active' || Number(a.pct) > 0).length,
    codesPreserved: countCodes(imported),
    notesPreserved: countNotes(imported),
    utf8Preserved: acts.some((a: any) => String(a.name || '').includes('Café') || String(a.name || '').includes('Équipe')),
    cpmMakespanBefore: Number(srcCpm.makespan || 0),
    cpmMakespanAfter: Number(cpmAfter.makespan ?? -1),
    cpmParityOk: Boolean(cpmAfter.ok) && Number(cpmAfter.makespan) > 0,
    byteLength,
    limitations,
    issues,
  };

  if (row.activitiesAfter !== row.activitiesBefore) {
    issues.push(`Activity count drift: ${row.activitiesBefore} -> ${row.activitiesAfter}`);
  }
  if (row.linksAfter !== row.linksBefore) {
    issues.push(`Link count drift: ${row.linksBefore} -> ${row.linksAfter}`);
  }
  if (!row.negativeLagsPreserved) {
    issues.push('Negative lags (leads) were not preserved');
  }
  for (const lt of ['FF', 'FS', 'SF', 'SS']) {
    if (!row.linkTypesPreserved.includes(lt)) {
      issues.push(`Relationship type ${lt} was lost`);
    }
  }
  if (row.milestonesPreserved < 2) {
    issues.push(`Milestones lost: expected 2, got ${row.milestonesPreserved}`);
  }
  if (!row.utf8Preserved) {
    issues.push('UTF-8 accented characters were mangled');
  }
  checkStrict(row, imported);
  row.ok = issues.length === 0;
  return row;
}

/** Run the complete real-world interchange round-trip parity audit across all supported formats. */
export function runInterchangeParityAudit(): InterchangeAuditReport {
  const fixture = buildRichInterchangeFixture();
  const srcCpm = solveCPM(fixture) as Record<string, any>;
  const rows: FormatParityRow[] = [];

  // 1. Solvarium .slv (100% lossless)
  {
    const enc = encodeSlvDocument(fixture);
    const dec = decodeSlvDocument(enc.bytes);
    rows.push(
      inspectImported('slv', 'Solvarium (.slv)', fixture, srcCpm, dec.project, enc.bytes.length, [], (row, imp) => {
        if (row.constraintsPreserved !== 7) row.issues.push(`SLV constraints: expected 7, got ${row.constraintsPreserved}`);
        if (!row.splitsPreserved) row.issues.push('SLV splits dropped');
        if (row.calendarsPreserved !== 3) row.issues.push(`SLV calendars: expected 3, got ${row.calendarsPreserved}`);
        if (row.holidaysPreserved < 1) row.issues.push('SLV holiday dropped');
        if (row.resourcesPreserved !== 4 || !row.ratesPreserved) row.issues.push('SLV resources/rates dropped');
        if (!row.expensesPreserved) row.issues.push('SLV expenses dropped');
        if (row.baselinesPreserved !== 10 || !(imp.baselines && imp.baselines.list && imp.baselines.list.length === 1)) {
          row.issues.push('SLV baselines dropped');
        }
        if (row.codesPreserved !== 10) row.issues.push(`SLV activity codes: expected 10, got ${row.codesPreserved}`);
        if (row.notesPreserved !== 3) row.issues.push(`SLV notes: expected 3, got ${row.notesPreserved}`);
        if (row.cpmMakespanAfter !== row.cpmMakespanBefore) {
          row.issues.push(`SLV makespan drift: ${row.cpmMakespanBefore} -> ${row.cpmMakespanAfter}`);
        }
      }),
    );
  }

  // 2. Primavera P6 .xer
  let xerText = '';
  {
    xerText = addUserFields(projectToXER(fixture, srcCpm, { start: START_ISO, hoursPerDay: 8 }), fixture);
    const imp = xerToProject(xerText, { day0: START_ISO });
    rows.push(
      inspectImported('xer', 'Primavera P6 (.xer)', fixture, srcCpm, imp.project, utf8Len(xerText), ['Multi-segment split arrays collapse to P6 Suspend/Resume dates'], (row) => {
        if (row.constraintsPreserved !== 7) row.issues.push(`XER constraints: expected 7, got ${row.constraintsPreserved}`);
        if (!row.splitsPreserved) row.issues.push('XER suspend/resume split dropped');
        if (row.calendarsPreserved < 3) row.issues.push(`XER calendars: expected >=3, got ${row.calendarsPreserved}`);
        if (row.holidaysPreserved < 1) row.issues.push('XER holiday exception dropped');
        if (row.resourcesPreserved < 4 || !row.ratesPreserved) row.issues.push('XER resources or rates dropped');
        if (!row.expensesPreserved) row.issues.push('XER PROJCOST expenses dropped');
        if (row.baselinesPreserved < 10) row.issues.push(`XER target/baseline dates: expected 10, got ${row.baselinesPreserved}`);
        if (row.actualsPreserved < 3) row.issues.push(`XER actuals: expected >=3, got ${row.actualsPreserved}`);
        if (row.codesPreserved !== 10) row.issues.push(`XER activity codes: expected 10, got ${row.codesPreserved}`);
        if (row.notesPreserved !== 3) row.issues.push(`XER TASKMEMO notes: expected 3, got ${row.notesPreserved}`);
        if (row.cpmMakespanAfter !== row.cpmMakespanBefore) {
          row.issues.push(`XER makespan drift: ${row.cpmMakespanBefore} -> ${row.cpmMakespanAfter}`);
        }
      }),
    );
  }

  // 3. Primavera P6 XML (.xml)
  {
    const px = parseXER(xerText);
    const p6xml = writeP6XML(px);
    const imp = p6xmlToProject(p6xml, { day0: START_ISO });
    rows.push(
      inspectImported('p6xml', 'Primavera P6 XML (.xml)', fixture, srcCpm, imp.project, utf8Len(p6xml), ['Expenses (PROJCOST) are XER-only; P6 XML carries resource rates & assignment costs'], (row) => {
        if (row.constraintsPreserved !== 7) row.issues.push(`P6 XML constraints: expected 7, got ${row.constraintsPreserved}`);
        if (!row.splitsPreserved) row.issues.push('P6 XML suspend/resume split dropped');
        if (row.calendarsPreserved < 3) row.issues.push(`P6 XML calendars: expected >=3, got ${row.calendarsPreserved}`);
        if (row.holidaysPreserved < 1) row.issues.push('P6 XML holiday exception dropped');
        if (row.resourcesPreserved < 4 || !row.ratesPreserved) row.issues.push('P6 XML resources or rates dropped');
        if (row.baselinesPreserved < 10) row.issues.push(`P6 XML planned/baseline dates: expected 10, got ${row.baselinesPreserved}`);
        if (row.actualsPreserved < 3) row.issues.push(`P6 XML actuals: expected >=3, got ${row.actualsPreserved}`);
        if (row.codesPreserved !== 10) row.issues.push(`P6 XML activity codes: expected 10, got ${row.codesPreserved}`);
        if (row.notesPreserved !== 3) row.issues.push(`P6 XML ActivityNote memos: expected 3, got ${row.notesPreserved}`);
        if (row.cpmMakespanAfter !== row.cpmMakespanBefore) {
          row.issues.push(`P6 XML makespan drift: ${row.cpmMakespanBefore} -> ${row.cpmMakespanAfter}`);
        }
      }),
    );
  }

  // 4. MS Project XML (MSPDI .xml)
  {
    const px = parseXER(xerText);
    const mspXml = writeMSPXML(px);
    const imp = mspxmlToProject(mspXml, { day0: START_ISO });
    rows.push(
      inspectImported('mspdi', 'MS Project XML (MSPDI)', fixture, srcCpm, imp.project, utf8Len(mspXml), ['MSPDI maps P6 Suspend/Resume splits as continuous durations (explicitly warned)', 'Activity expenses require cost-centre export option'], (row) => {
        if (row.constraintsPreserved !== 7) row.issues.push(`MSPDI constraints: expected 7, got ${row.constraintsPreserved}`);
        if (row.calendarsPreserved < 3) row.issues.push(`MSPDI calendars: expected >=3, got ${row.calendarsPreserved}`);
        if (row.holidaysPreserved < 1) row.issues.push('MSPDI holiday exception dropped');
        if (row.resourcesPreserved < 4 || !row.ratesPreserved) row.issues.push('MSPDI resources or StandardRate dropped');
        if (row.baselinesPreserved < 10) row.issues.push(`MSPDI Baseline 0 dates: expected 10, got ${row.baselinesPreserved}`);
        if (row.actualsPreserved < 3) row.issues.push(`MSPDI actuals: expected >=3, got ${row.actualsPreserved}`);
        if (row.codesPreserved !== 10) row.issues.push(`MSPDI OutlineCode activity codes: expected 10, got ${row.codesPreserved}`);
        if (row.notesPreserved !== 3) row.issues.push(`MSPDI <Notes> dropped: expected 3, got ${row.notesPreserved}`);
        if (row.cpmMakespanAfter !== row.cpmMakespanBefore) {
          row.issues.push(`MSPDI makespan drift: ${row.cpmMakespanBefore} -> ${row.cpmMakespanAfter}`);
        }
      }),
    );
  }

  // 5. IFC 4.3 (.ifc STEP Part 21)
  {
    const written = exportProjectToIfc43(fixture, srcCpm, { startISO: START_ISO });
    const imp = importIfc43ToProject(written.ifc, { name: 'parity.ifc' });
    rows.push(
      inspectImported('ifc43', 'IFC 4.3 (.ifc)', fixture, srcCpm, imp.project, utf8Len(written.ifc), ['IFC4X3 IfcWorkSchedule task export does not carry resources, assignments, or expenses'], (row) => {
        if (row.constraintsPreserved !== 7) row.issues.push(`IFC4.3 constraints: expected 7, got ${row.constraintsPreserved}`);
        if (!row.splitsPreserved) row.issues.push('IFC4.3 suspend/resume split dropped');
        if (row.calendarsPreserved < 3) row.issues.push(`IFC4.3 calendars: expected >=3, got ${row.calendarsPreserved}`);
        if (row.holidaysPreserved < 1) row.issues.push('IFC4.3 holiday exception dropped');
        if (row.baselinesPreserved < 10) row.issues.push(`IFC4.3 baseline dates: expected 10, got ${row.baselinesPreserved}`);
        if (row.actualsPreserved < 3) row.issues.push(`IFC4.3 actuals: expected >=3, got ${row.actualsPreserved}`);
        if (row.codesPreserved !== 10) row.issues.push(`IFC4.3 activity codes: expected 10, got ${row.codesPreserved}`);
        if (row.notesPreserved !== 3) row.issues.push(`IFC4.3 notes: expected 3, got ${row.notesPreserved}`);
        if (row.cpmMakespanAfter !== row.cpmMakespanBefore) {
          row.issues.push(`IFC4.3 makespan drift: ${row.cpmMakespanBefore} -> ${row.cpmMakespanAfter}`);
        }
      }),
    );
  }

  // 6. Excel Universal Workbook (.xlsx)
  {
    const wb = buildUniversalXlsxWorkbook(fixture);
    const imp = parseUniversalXlsxWorkbook(wb.bytes);
    rows.push(
      inspectImported('xlsx', 'Excel Universal (.xlsx)', fixture, srcCpm, imp.project, wb.bytes.length, ['Activity-level expenses are summarized in cost sheets rather than universal TASKRSRC'], (row) => {
        if (row.constraintsPreserved !== 7) row.issues.push(`XLSX constraints: expected 7, got ${row.constraintsPreserved}`);
        if (!row.splitsPreserved) row.issues.push('XLSX suspend/resume split dropped');
        if (row.calendarsPreserved < 3) row.issues.push(`XLSX calendars: expected >=3, got ${row.calendarsPreserved}`);
        if (row.holidaysPreserved < 1) row.issues.push('XLSX holiday exception dropped');
        if (row.resourcesPreserved !== 4 || !row.ratesPreserved) row.issues.push('XLSX resources or rates dropped');
        if (row.baselinesPreserved !== 10) row.issues.push(`XLSX baseline dates: expected 10, got ${row.baselinesPreserved}`);
        if (row.actualsPreserved < 3) row.issues.push(`XLSX actuals: expected >=3, got ${row.actualsPreserved}`);
        if (row.codesPreserved !== 10) row.issues.push(`XLSX activity codes: expected 10, got ${row.codesPreserved}`);
        if (row.notesPreserved !== 3) row.issues.push(`XLSX notes: expected 3, got ${row.notesPreserved}`);
        if (row.cpmMakespanAfter !== row.cpmMakespanBefore) {
          row.issues.push(`XLSX makespan drift: ${row.cpmMakespanBefore} -> ${row.cpmMakespanAfter}`);
        }
      }),
    );
  }

  // 7. Flat CSV (.csv)
  {
    const csvText = buildCsvFromProject(fixture);
    const grid = parseCsvGrid(csvText);
    const analysis = analyzeTabularGrid(grid, { name: 'parity.csv', today: START_ISO });
    const built = buildTabularProject(analysis, { name: 'parity.csv', kind: 'CSV', today: START_ISO });
    rows.push(
      inspectImported('csv', 'CSV (.csv)', fixture, srcCpm, built?.project || { activities: [] }, utf8Len(csvText), ['Flat CSV carries Activity ID, Name, WBS, Duration, Predecessors (all 4 types + signed lags), % Complete, and 5d/6d/7d calendar; constraints, holidays, resources, baselines, and notes require .slv/.xer/.xml/.xlsx'], (row) => {
        if (!analysis.ok) row.issues.push(`CSV analysis failed: ${analysis.error || 'unknown'}`);
        if (row.actualsPreserved < 2) row.issues.push(`CSV % Complete dropped: expected >=2, got ${row.actualsPreserved}`);
        if (!row.cpmParityOk) row.issues.push('CSV CPM solve failed');
      }),
    );
  }

  // 8. Malformed / empty / corrupt file handling checks
  const malformedInputs: Array<{ name: string; format: string; run: () => void }> = [
    { name: 'empty.xer', format: 'XER', run: () => { xerToProject(''); } },
    { name: 'corrupt.p6.xml', format: 'P6XML', run: () => { p6xmlToProject('<APIBusinessObjects><Broken'); } },
    { name: 'empty.msp.xml', format: 'MSPDI', run: () => { mspxmlToProject('<NotProject/>'); } },
    { name: 'corrupt.ifc', format: 'IFC4.3', run: () => { importIfc43ToProject('NOT-A-STEP-FILE', { name: 'corrupt.ifc' }); } },
    { name: 'empty.slv', format: 'SLV', run: () => { decodeSlvDocument(new Uint8Array(0)); } },
    { name: 'truncated.xlsx', format: 'XLSX', run: () => { parseUniversalXlsxWorkbook(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00])); } },
  ];
  const malformedCases: MalformedCaseResult[] = malformedInputs.map((tc) => {
    try {
      tc.run();
      return { name: tc.name, format: tc.format, handledSafely: false, headline: 'Unexpectedly accepted malformed file', stepsCount: 0 };
    } catch (e: any) {
      const summary = buildImportErrorSummary(tc.name, String(e?.message || e));
      return {
        name: tc.name,
        format: tc.format,
        handledSafely: Boolean(summary.headline && summary.problem && summary.whatToDo.length >= 2),
        headline: summary.headline,
        stepsCount: summary.whatToDo.length,
      };
    }
  });

  const wbsSet = new Set(fixture.activities.map((a: any) => a.wbs).filter(Boolean));
  const allPassed = rows.every((r) => r.ok) && malformedCases.every((m) => m.handledSafely);
  return {
    fixtureSummary: {
      name: fixture.name,
      startDate: START_ISO,
      dataDate: fixture.dataDate,
      activities: fixture.activities.length,
      wbsCount: wbsSet.size,
      links: countLinks(fixture),
      negativeLags: 2,
      constraints: 7,
      milestones: 2,
      calendars: 3,
      resources: 4,
      makespan: Number(srcCpm.makespan || 0),
    },
    rows,
    malformedCases,
    allPassed,
  };
}
