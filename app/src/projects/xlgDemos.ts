// XLG-238 demo projects of the Solvarium for Excel add-in (Projects > Demos, store.js CATALOG entries with `xlg`). Synthetic: built here at
// runtime from made-up codes, never read from a file. buildXlgDemo(key) -> an engine project:
//   'vessel'   Offshore campaign (vessel workbook): vesselBook() read through the app's own XLSX import (io/readSchedule.js readWorkbook), so
//              Excel sync, the workbook view, Name map, NTP and the vessel windows (F114-F117, F145-F160) read a real book. The book itself is
//              kept with the version (sourceXlsx.js) when the demo is created, so reopening it keeps the layout.
//   'dsv'      DSV tie-in campaign: one bar per sealine of the DSV sample book's 14-FEB sheet (analysis/xlg/dsvSample.js); F118-F121 open loaded.
//   'hlvplv'   HLV and PLV campaign: the HLV sample (hlvSample.js) per platform and the PLV baseline lay per line (plvSample.js); F122-F125 open loaded,
//              F128 / F129 carry downtime rows, MWS certificates and installs.
//   'contract' Contract completion dates: the PFCC contract and the PFDD Exhibit C pack on the project (contractDemo.js) and one handover
//              milestone per open CD under its P6 code, finishing on the P6 forecast, so the open schedule is a forecast source (F130-F133).
// vesselBook() -> ArrayBuffer (.xlsm): Gantt sheet REV-08A, one row of merged bars per vessel (HLV 20, PLV 6, DSV 14 = 40 bars from day 0 =
// 2027-03-01), a Name Manager entry per bar, an NTP sheet (platform list with donor, milestone formulas through GetFirstColumnOfMerge /
// GetLastColumnOfMerge), a hidden FIELD COORDINATES sheet (UTM zone 47 N). Designed: one sequence break (ZA03 paint starts day 57, its hook-up
// ends day 59: 2 d), SIMOPS at ZA01 (PLV export line under the HLV jacket lift, days 3-6) and ZA02 (DSV tie-in under the topside lift, 33-34).
import { zipSync, strFromU8, strToU8 } from 'fflate';
import { safeUnzip } from '../io/safeZip.js';
import * as E from '../engine/engine.js';
import { readSchedule } from '../io/readSchedule.js';
import { projectToGanttWorkbook, readGanttWorkbook, isoToSerial, idxToCol, xml } from '../io/xlsxGantt.js';
import * as S from '../analysis/xlg/dsvSample.js';
import * as H from '../analysis/xlg/hlvSample.js';
import * as P from '../analysis/xlg/plvSample.js';
import { PFCC, PFDD } from '../analysis/xlg/contractDemo.js';

export interface BarSpec {
  id: string;
  name: string;
  s: number;
  e: number;
  res?: string;
  wbs: string;
  after?: string;
}

export interface BarsProjectInput {
  name: string;
  day0: string;
  resources: Record<string, any>[];
  bars: BarSpec[];
  extra?: Record<string, any>;
}

export type XlgDemoKey = 'vessel' | 'dsv' | 'hlvplv' | 'contract';

export const VESSEL_DAY0 = '2027-03-01', VESSEL_SHEET = 'REV-08A', VESSEL_FILE = 'Offshore-campaign-REV-08A.xlsm';
const DAYMS = 86400000;
const isoOfDay = (d: number): string => new Date(d * DAYMS).toISOString().slice(0, 10);
const dayOfIso = (iso: string): number => Math.round(Date.parse(iso + 'T00:00:00Z') / DAYMS);

/** an engine project of bars on day offsets (e exclusive; e === s is a milestone), each tied to START by its offset, 7-day calendar */
export function barsProject({ name, day0, resources, bars, extra = {} }: BarsProjectInput): Record<string, any> {
  const H0 = Math.max(...bars.map((b) => b.e)) + 60, wd = (new Date(day0 + 'T00:00:00Z').getUTCDay() + 6) % 7;
  return {
    key: 'custom', name, unit: 'd', horizon: H0, defaultCal: 'all7', startDate: day0,
    calendars: { all7: E.makeCalendar('all7', 'Continuous', [1, 1, 1, 1, 1, 1, 1], wd, H0) }, resources,
    activities: [{ id: 'START', name: 'Project start (day 0)', dur: 0, preds: [], req: {}, cal: 'all7', crash: null, wbs: 'Milestones' },
      ...bars.map((b) => ({ id: b.id, name: b.name, dur: b.e - b.s, preds: [{ id: b.after || 'START', type: 'FS', lag: b.after ? 0 : b.s }], req: b.res ? { [b.res]: 1 } : {}, cal: 'all7', crash: null, wbs: b.wbs }))],
    dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: 'USD', ...extra,
  };
}

// ---- 'vessel': the offshore campaign workbook
// [defined name, label, first day, days] per vessel row, in row order; a row's bars never overlap (the import chains them with their gaps)
type VesselRowTuple = readonly [string, string, number, number];
const ROWS: Record<'HLV' | 'PLV' | 'DSV', readonly VesselRowTuple[]> = {
  HLV: [['RMV_ZD09', 'Remove TS ZD09', 0, 3], ['JKT_ZA01', 'ZA01 JKT', 3, 4], ['JKT_ZA02', 'ZA02 JKT', 7, 4], ['JKT_ZA03', 'ZA03 JKT', 11, 4], ['JKT_ZA04', 'ZA04 JKT', 15, 4],
    ['JKT_ZA05', 'ZA05 JKT', 19, 4], ['JKT_ZA06', 'ZA06 JKT', 23, 4], ['WOW_HLV', 'WOW', 27, 2], ['TS_ZA01', 'ZA01 TS', 29, 3], ['TS_ZA02', 'ZA02 TS', 32, 3], ['TS_ZA03', 'ZA03 TS', 35, 3],
    ['TS_ZA04', 'ZA04 TS', 38, 3], ['TS_ZA05', 'ZA05 TS', 41, 3], ['TS_ZA06', 'ZA06 TS', 44, 3], ['HKP_ZA01', 'ZA01 Hook Up', 47, 4], ['HKP_ZA02', 'ZA02 Hook Up', 51, 4],
    ['HKP_ZA03', 'ZA03 Hook Up', 55, 4], ['HKP_ZA04', 'ZA04 Hook Up', 59, 4], ['HKP_ZA05', 'ZA05 Hook Up', 63, 4], ['HKP_ZA06', 'ZA06 Hook Up', 67, 4]],
  PLV: [['PL_ZA01', 'Pipelay ZA01 export line', 3, 4], ['PL_ZA02', 'Pipelay ZA02 infield line', 8, 4], ['PL_ZA03', 'Pipelay ZA03 infield line', 13, 4],
    ['PL_ZA04', 'Pipelay ZA04 infield line', 18, 4], ['PL_ZA05', 'Pipelay ZA05 infield line', 23, 4], ['PL_ZA06', 'Pipelay ZA06 infield line', 28, 4]],
  DSV: [['TIE_ZA02', 'Tie-in ZA02', 33, 3], ['HYD_ZA02', 'Hydrotest ZA02', 36, 2], ['TIE_ZA03', 'Tie-in ZA03', 38, 3], ['HYD_ZA03', 'Hydrotest ZA03', 41, 2], ['TIE_ZA04', 'Tie-in ZA04', 43, 3],
    ['TIE_ZA05', 'Tie-in ZA05', 46, 3], ['TIE_ZA06', 'Tie-in ZA06', 49, 3], ['HYD_ZA06', 'Hydrotest ZA06', 52, 2], ['PAINT_ZA01', 'Touch Up Paint ZA01', 54, 3],
    ['PAINT_ZA03', 'Touch Up Paint ZA03', 57, 4], ['PAINT_ZA02', 'Touch Up Paint ZA02', 61, 3], ['PAINT_ZA04', 'Touch Up Paint ZA04', 64, 3], ['PAINT_ZA05', 'Touch Up Paint ZA05', 67, 3],
    ['PAINT_ZA06', 'Touch Up Paint ZA06', 71, 3]],
};
const VESSELS: readonly (readonly ['HLV' | 'DSV' | 'PLV', string, string])[] = [['HLV', 'HLV Aurora', '#4472C4'], ['DSV', 'DSV Petrel', '#70AD47'], ['PLV', 'PLB Kestrel', '#ED7D31']];
// platform, donor (the platform its topside comes from), E / N in UTM zone 47 N
export const PLATFORMS: readonly (readonly [string, string | null, number, number])[] = [['ZA01', null, 612400, 1078200], ['ZA02', null, 618900, 1081600], ['ZA03', null, 625300, 1079900], ['ZA04', 'ZD09', 631800, 1083400],
  ['ZA05', null, 638100, 1080700], ['ZA06', null, 644600, 1084100]];
const DONORS: readonly (readonly [string, number, number])[] = [['ZD09', 652300, 1090500]];

function vesselSource(): Record<string, any> {
  const res = VESSELS.map(([id, name, color]) => ({ id, name, cap: 1, rate: 0, color }));
  const bars = VESSELS.flatMap(([v]) => ROWS[v].map(([, label, s, d], i) => ({ id: v + '-' + String(i + 1).padStart(2, '0'), name: label, s, e: s + d, res: v, wbs: v })));
  return barsProject({ name: 'Offshore campaign (vessel workbook)', day0: VESSEL_DAY0, resources: res, bars });
}

const cell = (ref: string, v: string | number | null): string => (v == null ? '' : typeof v === 'number' ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${xml(v)}</t></is></c>`);
const fcell = (ref: string, f: string, v: number): string => `<c r="${ref}"><f>${xml(f)}</f><v>${v}</v></c>`;
const sheetXml = (rows: string[][]): string => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
  + rows.map((cells, i) => `<row r="${i + 1}">${cells.join('')}</row>`).join('') + '</sheetData></worksheet>';
const utm = (e: number, n: number): string => `E ${e.toLocaleString('en-US').replace(/,/g, ' ')}.00 m\nN ${n.toLocaleString('en-US').replace(/,/g, ' ')}.00 m`;
const first = (nm: string): VesselRowTuple => [...ROWS.HLV, ...ROWS.DSV, ...ROWS.PLV].find((r) => r[0] === nm)!;

/** the NTP sheet: the platform list (read as meta.platforms) and per platform the jacket start, hook-up finish and paint start from the bars */
function ntpSheet(s0: number): string {
  const F = (nm: string) => `INDIRECT(ADDRESS(2,GetFirstColumnOfMerge(${nm}),,,sheet_name))`, L = (nm: string) => `INDIRECT(ADDRESS(2,GetLastColumnOfMerge(${nm}),,,sheet_name))`;
  const rows: string[][] = [[cell('B1', 'NTP milestones (synthetic demo)')], [], [cell('B3', 'Wellhead Platform'), cell('C3', 'Donor'), cell('D3', 'JKT start'), cell('E3', 'HKP finish'), cell('F3', 'Paint start'), cell('G3', 'Paint after HKP d')]];
  PLATFORMS.forEach(([code, donor], i) => {
    const r = 4 + i, j = first('JKT_' + code), h = first('HKP_' + code), p = first('PAINT_' + code);
    const js = s0 + j[2], hf = s0 + h[2] + h[3] - 1, ps = s0 + p[2];
    rows.push([cell('B' + r, code), cell('C' + r, donor), fcell('D' + r, F('JKT_' + code), js), fcell('E' + r, L('HKP_' + code), hf), fcell('F' + r, F('PAINT_' + code), ps), fcell('G' + r, `F${r}-E${r}`, ps - hf)]);
  });
  return sheetXml(rows);
}
function coordSheet(): string {
  return sheetXml([[cell('A1', 'PLATFORM'), cell('B1', 'COORDINATES')], ...PLATFORMS.map(([code, , e, n], i) => [cell('A' + (i + 2), code), cell('B' + (i + 2), utm(e, n))]),
    ...DONORS.map(([code, e, n], i) => [cell('A' + (PLATFORMS.length + i + 2), `ZA04 (Donor is ${code})`), cell('B' + (PLATFORMS.length + i + 2), utm(e, n))])]);
}

/** the offshore campaign workbook (.xlsm package, no macros): deterministic bytes */
export function vesselBook(): ArrayBuffer {
  const src = vesselSource();
  const plain = projectToGanttWorkbook(src, E.solveCPM(src), { day0: VESSEL_DAY0, title: 'Offshore campaign REV-08A (synthetic demo)', sheetName: VESSEL_SHEET, dateEnd: isoOfDay(dayOfIso(VESSEL_DAY0) + 79) });
  // a bar's defined name points at the first cell of its merge, found the way the import reads the sheet
  const g = readGanttWorkbook(plain), spans = new Map<string, string>(g.rows.flatMap((r: Record<string, any>) => r.spans.map((sp: Record<string, any>) => [sp.label, '$' + idxToCol(sp.col) + '$' + r.row])));
  const names: [string, string | undefined][] = [...VESSELS.flatMap(([v]) => ROWS[v].map(([nm, label]): [string, string | undefined] => [nm, spans.get(label)])), ['sheet_name', '$A$6']];
  const pkg = safeUnzip(new Uint8Array(plain)), s = (k: string) => strFromU8(pkg[k]);
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', WS = 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml';
  pkg['xl/worksheets/sheet90.xml'] = strToU8(ntpSheet(isoToSerial(VESSEL_DAY0)));
  pkg['xl/worksheets/sheet91.xml'] = strToU8(coordSheet());
  pkg['[Content_Types].xml'] = strToU8(s('[Content_Types].xml').replace('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml', 'application/vnd.ms-excel.sheet.macroEnabled.main+xml')
    .replace('</Types>', `<Override PartName="/xl/worksheets/sheet90.xml" ContentType="${WS}"/><Override PartName="/xl/worksheets/sheet91.xml" ContentType="${WS}"/></Types>`));
  pkg['xl/_rels/workbook.xml.rels'] = strToU8(s('xl/_rels/workbook.xml.rels').replace('</Relationships>', `<Relationship Id="rId90" Type="${REL}/worksheet" Target="worksheets/sheet90.xml"/><Relationship Id="rId91" Type="${REL}/worksheet" Target="worksheets/sheet91.xml"/></Relationships>`));
  const dn = names.map(([n, ref]) => `<definedName name="${n}">'${VESSEL_SHEET}'!${ref}</definedName>`).join('');
  pkg['xl/workbook.xml'] = strToU8(s('xl/workbook.xml').replace('</sheets>', `<sheet name="NTP" sheetId="90" r:id="rId90"/><sheet name="FIELD COORDINATES" sheetId="91" state="hidden" r:id="rId91"/></sheets><definedNames>${dn}</definedNames><calcPr calcId="191028"/>`));
  const z = zipSync(pkg, { level: 6, mtime: new Date('2027-03-01T00:00:00Z') });
  return z.buffer.slice(z.byteOffset, z.byteOffset + z.byteLength);
}

/** the book read the way an imported file is (io/readSchedule.js): { kind: 'XLSX', project, meta, buf, layout: 'gantt' } */
export function readVesselBook(buf: ArrayBuffer = vesselBook()): Record<string, any> {
  const read: Record<string, any> = readSchedule(buf, VESSEL_FILE);
  read.project.name = 'Offshore campaign (vessel workbook)';
  return read;
}

// ---- 'dsv': one bar per sealine of the 14-FEB sheet, the demob last
function dsvProject(): Record<string, any> {
  const rows: Record<string, any>[] = S.chainSheet(S.dsvChain(), 11), d0 = Math.floor(Math.min(...rows.map((r) => r.start)) / 1440), by = new Map<string, { s: number; e: number; n: number; loc: string }>();
  for (const r of rows) {
    const k = (/SL-0\d/.exec(r.text) || ['Demob'])[0], g = by.get(k) || { s: Infinity, e: -Infinity, n: 0, loc: r.loc };
    g.s = Math.min(g.s, r.start); g.e = Math.max(g.e, r.end); g.n++; by.set(k, g);
  }
  const bars: BarSpec[] = [...by].sort((a, b) => a[1].s - b[1].s || (a[0] < b[0] ? -1 : 1)).map(([k, g]) => ({
    id: k === 'Demob' ? 'DSV-DEMOB' : 'DSV-' + k, name: k === 'Demob' ? 'Demob to base' : `Tie-in ${k} at ${g.loc} (${g.n} steps)`, wbs: k === 'Demob' ? 'Demob' : g.loc,
    s: Math.floor(g.s / 1440) - d0, e: Math.max(Math.floor(g.s / 1440) - d0 + 1, Math.ceil(g.e / 1440) - d0), res: 'DSV',
  }));
  return barsProject({ name: 'DSV tie-in campaign', day0: isoOfDay(d0), resources: [{ id: 'DSV', name: 'DSV Petrel', cap: 1, rate: 0, color: '#70AD47' }], bars, extra: { ext: { F118: { loaded: true } } } });
}

// ---- 'hlvplv': the HLV plan rows per platform / work family, the PLV baseline lay per line
function hlvPlvProject(): Record<string, any> {
  const plan: Record<string, any>[] = H.legacyRows().filter((r: Record<string, any>) => r.kind === 'Plan' && r.id), by = new Map<string, { s: number; e: number }>();
  const key = (r: Record<string, any>) => (/^G-/.test(r.id) ? r.text.slice(0, 5) + ' installation' : /^W-/.test(r.id) ? 'PB-05 work packs' : /^O-/.test(r.id) ? 'PB-05 open items' : /^MOV/.test(r.id) ? null : r.text);
  for (const r of plan) { const k = key(r); if (!k) continue; const g = by.get(k) || { s: Infinity, e: -Infinity }; g.s = Math.min(g.s, r.start); g.e = Math.max(g.e, r.finish); by.set(k, g); }
  const lay: Record<string, any>[] = P.baseline().events.filter((e: Record<string, any>) => e.kind === 'lay'), lines = new Map<string, { s: number; e: number; j: number }>();
  for (const e of lay) { const g = lines.get(e.line) || { s: Infinity, e: -Infinity, j: 0 }; g.s = Math.min(g.s, e.t0); g.e = Math.max(g.e, e.t1); g.j += e.joints; lines.set(e.line, g); }
  const all = [...[...by.values()].map((g) => g.s), ...[...lines.values()].map((g) => g.s)], d0 = Math.floor(Math.min(...all) / 1440);
  const span = (g: { s: number; e: number }) => ({ s: Math.floor(g.s / 1440) - d0, e: Math.max(Math.floor(g.s / 1440) - d0 + 1, Math.ceil(g.e / 1440) - d0) });
  const bars: BarSpec[] = [...[...by].sort((a, b) => a[1].s - b[1].s).map(([k, g], i) => ({ id: 'HLV-' + String(i + 1).padStart(2, '0'), name: k, wbs: 'HLV Aurora', res: 'HLV', ...span(g) })),
    ...[...lines].sort((a, b) => a[1].s - b[1].s).map(([line, g]) => ({ id: 'PLV-' + line, name: `Pipelay ${line} (${g.j} joints)`, wbs: 'PLB Kestrel', res: 'PLV', ...span(g) }))];
  return barsProject({ name: 'HLV and PLV campaign', day0: isoOfDay(d0), resources: [{ id: 'HLV', name: 'HLV Aurora', cap: 1, rate: 0, color: '#4472C4' }, { id: 'PLV', name: 'PLB Kestrel', cap: 1, rate: 0, color: '#ED7D31' }],
    bars, extra: { ext: { F122: { loaded: true }, F124: { loaded: true }, F128: { downtime: FIELD_DOWNTIME }, F129: FIELD_GATES } } });
}
// field reports as the F128 / F129 pastes store them: downtime rows from the DPRs, MWS certificates and installs (PB-04 planned without its CoA: held)
const dt = (vessel: string, date: string, from: string, to: string, cause: string, critical: string, weather: string, platform: string, source: string) => ({ vessel, date, from, to, cause, critical, weather, platform, source });
const FIELD_DOWNTIME = [dt('HLV Aurora', '2025-10-14', '06:00', '12:00', 'WEATHER', 'Y', 'Agreed', 'PB-02', 'DPR-HLV-004'),
  dt('HLV Aurora', '2025-10-15', '22:00', '02:00', 'BREAKDOWN ROV', 'N', '', 'PB-02', 'DPR-HLV-005'),
  dt('PLB Kestrel', '2025-10-12', '08:00', '14:30', 'STAND BY - CPY', 'Y', 'Not agreed', 'L1', 'DPR-PLV-003'),
  dt('PLB Kestrel', '2025-10-20', '10:00', '16:00', 'TENSIONER', 'Y', '', 'L4', 'DPR-PLV-011'),
  dt('HLV Aurora', '2025-11-08', '00:00', '06:00', 'OPERATOR STANDBY', 'Y', 'Agreed', 'PB-03', 'DPR-HLV-029')];
const FIELD_GATES = {
  certs: [{ id: 'MWS-COA-PB02', type: 'MWS CoA', platform: 'PB-02', date: '2025-10-08', scan: true }, { id: 'MWS-COA-PB03', type: 'MWS CoA', platform: 'PB-03', date: '2025-11-03', scan: true }],
  installs: [{ platform: 'PB-02', planned: null, date: '2025-10-13', coa: 'MWS-COA-PB02' }, { platform: 'PB-03', planned: null, date: '2025-11-07', coa: 'MWS-COA-PB03' },
    { platform: 'PB-04', planned: '2025-12-03', date: null, coa: null }],
};

// ---- 'contract': a handover milestone per open CD (P6 code), finishing on the P6 forecast; the work before it ends the day before
function contractProject(): Record<string, any> {
  const day0 = PFCC.dataDate, d0 = dayOfIso(day0), bars: BarSpec[] = [];
  for (const [key, cd] of Object.entries(PFCC.cds) as [string, Record<string, any>][]) {
    if (cd.actual || !cd.maps || !cd.maps.p6) continue;
    const f = dayOfIso((PFCC.forecasts as Record<string, any>)[key].p6) - d0, pc = cd.maps.spider.replace('HO-PC', 'PC-');
    bars.push({ id: 'W' + cd.maps.p6.slice(1), name: `${pc} hook-up and commissioning`, wbs: key.split('/')[0], s: Math.max(0, f - 30), e: f, res: 'HUC' });
    bars.push({ id: cd.maps.p6, name: `${pc} handover (${key})`, wbs: key.split('/')[0], s: f, e: f, after: 'W' + cd.maps.p6.slice(1) });
  }
  return barsProject({ name: 'Contract completion dates', day0, resources: [{ id: 'HUC', name: 'Hook-up crew', cap: 8, rate: 0, color: '#2F6FB0' }], bars, extra: { contract: PFCC, exhibitC: PFDD } });
}

export const XLG_DEMOS: readonly XlgDemoKey[] = ['vessel', 'dsv', 'hlvplv', 'contract'];
export function buildXlgDemo(key: string): Record<string, any> {
  if (key === 'vessel') return readVesselBook().project;
  if (key === 'dsv') return dsvProject();
  if (key === 'hlvplv') return hlvPlvProject();
  if (key === 'contract') return contractProject();
  throw new Error('Unknown XLG demo ' + key);
}
