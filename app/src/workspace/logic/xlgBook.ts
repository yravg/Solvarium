// XLG-233 glue of the Sync and Workbook panes (F114, F145-F151): the linked vessel workbook as facts the pure cores read
// (analysis/xlg/xlgBook.js, io/xlsxNtp.js traceNtp / ntpDependents). Node-testable, no React.
//   linkedBook(app) -> { c, meta, raw } | null        the open import when it is a vessel Gantt workbook (raw = its bytes, null for a CSV)
//   writeBook({ project, res, meta, raw, base }) -> { bytes, name, report, warnings }   the F114 / F146 save: the Gantt sheet rewritten in the
//       original package with names following and milestone sheets computed (xlsxGantt.js), name = '<base>-solvarium.xlsm'
//   bookFacts(bytes) -> { sheet, bodyStart, merges, names, ntp, bars, inputs }   sheet = the Gantt sheet; merges = its body merges with the
//       bar text [{ ref, label }]; names = defined names [{ name, ref }]; ntp = the milestone sheets' formula cells [{ sheet, ref, f, v, label }]
//       (label = the nearest text to the left on the row); bars = [{ label, vessel, start, end }] (date serials); inputs = per milestone
//       sheet the evalNtp input ({ sheet, cells, names, gantt }); fmt = Map 'Sheet!A1' -> 'date' | 'number' of the Gantt and milestone
//       sheet cells with an explicit number format (numberKinds; a General cell is not in it)
//   numberKinds(stylesXml) -> Map(cellXfs index -> 'date' | 'number'); General (0) and Text (49) are left out
//   shownValue(v, kind) -> a cell value as shown: kind 'date' as yyyy-mm-dd, 'number' as the number, an error as its code; no kind (General)
//       guesses: a whole number 30000-80000 is a date serial (shortcut: General cells keep that guess, a General count in that range reads as a date)
//   stepKind(facts, sheet, step) -> the kind of a traceNtp step value: a cell step on the milestone sheet, a gantt step on the Gantt sheet,
//       a merge step is a column number; other steps have none
//   compareSections(cmp, fmt) -> report sections ({ heading, kpis, cols, rows }) of a revisionCompare result: the bar changes, the milestone deltas
//   writebackOf(raw, bytes) -> writebackDiff of the linked book against the bytes Solvarium writes
//   rowsOf(project, cpm, meta) -> [{ id, label, vessel, start, end }]   the vessel bars (xlgSync.vesselRows) flat, for ripplePreview
//   rippleOf(E, project, cpm, edited, meta) -> ripplePreview of the bars now against the edited project solved, or { error } when it does not solve
//   readersOf(ntp, name) -> the bookFacts ntp cells whose formula reads the defined name (a whole token outside strings, any case)
//   detectBook(bytes, sheet?) -> the F147 layout: { sheets, sheet, dateRow, startDate, dayCol (the first day column), bodyStart, lastRow,
//       bars, vessels, names, barNames, unnamed: [{ label, row }], ntp: [{ sheet, formulas, merge }], vba, coords }
import { strFromU8 } from 'fflate';
import { safeUnzip } from '../../io/safeZip.ts';
import { toU8, listSheets, parseSharedStrings, readGanttWorkbook, projectToGanttWorkbook, isoToSerial, serialToIso, colToIdx, idxToCol } from '../../io/xlsxGantt.js';
import { dateStyles, cellText } from './xlgView.ts';
import { parseDefinedNames } from '../../io/xlsxNames.ts';
import { ntpSheetCells } from '../../io/xlsxNtp.ts';
import { ripplePreview, writebackDiff } from '../../analysis/xlg/xlgBook.ts';
import { vesselRows } from './xlgSync.ts';

export interface LinkedBookInfo {
  c: any;
  meta: any;
  raw: any;
}

export interface BookFacts {
  sheet: string;
  bodyStart: number;
  merges: Array<{ ref: string; label: string }>;
  names: Array<{ name: string; ref: string }>;
  ntp: Array<{ sheet: string; ref: string; f: string; v: any; label: string }>;
  bars: Array<{ label: string; vessel: string; start: number; end: number }>;
  inputs: any[];
  gantt: any;
  fmt: Map<string, 'date' | 'number'>;
}

export function linkedBook(app: any): LinkedBookInfo | null {
  const project = app && app.project, c = app && app._custom;
  if (!c || !project || project.key !== 'custom' || !c.meta || !c.meta.layout || !c.meta.layout.vessels) return null;
  return { c, meta: c.meta, raw: c.kind === 'XLSX' && c.raw ? c.raw : null };
}

export function writeBook({ project, res, meta, raw, base }: { project: any; res: any; meta: any; raw?: any; base?: string }): { bytes: Uint8Array; name: string; report: Record<string, any>; warnings: any[] } {
  const report: Record<string, any> = {}, warnings: any[] = [];
  const buf = projectToGanttWorkbook(project, res, { day0: meta.day0, meta, template: raw || null, report, warnings });
  return { bytes: new Uint8Array(buf), name: (base || 'schedule') + '-solvarium.xlsm', report, warnings };
}

export function numberKinds(stylesXml?: string): Map<number, 'date' | 'number'> {
  const dates = dateStyles(stylesXml || ''), out = new Map<number, 'date' | 'number'>(), xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(stylesXml || '');
  if (xfs) [...xfs[1].matchAll(/<xf\b([^>]*?)\/?>/g)].forEach((m, i) => { const id = +((/\bnumFmtId="(\d+)"/.exec(m[1]) || [])[1] || 0); if (dates.has(i)) out.set(i, 'date'); else if (id && id !== 49) out.set(i, 'number'); });
  return out;
}

export const shownValue = (v: any, kind?: string): string => (kind ? cellText({ v, date: kind === 'date' } as any)
  : v == null ? '' : typeof v === 'object' ? v.err : typeof v === 'number' && Number.isInteger(v) && v > 30000 && v < 80000 ? serialToIso(v) : String(v));

export function stepKind(facts: any, sheet: string, s: { k: string; ref?: string }): 'date' | 'number' | undefined {
  if (s.k === 'merge') return 'number';
  const at = s.k === 'cell' ? sheet : s.k === 'gantt' ? facts.sheet : null;
  return at && s.ref ? facts.fmt.get(at + '!' + s.ref.replace(/\$/g, '')) : undefined;
}

export const signed = (n: number | undefined): string => ((n ?? 0) > 0 ? '+' + (n ?? 0) : String(n ?? 0));
export function compareSections(cmp: any, fmt?: Map<string, string>): any[] {
  const c = cmp.counts, d = serialToIso, span = (b: any): string => d(b.start) + ' - ' + d(b.end);
  const rows = [...cmp.moved.map((b: any) => ['Moved', b.label, b.vessel, span(b), signed(b.delta)]), ...cmp.duration.map((b: any) => ['Duration', b.label, b.vessel, b.was + ' d -> ' + b.days + ' d', signed(b.delta)]),
    ...cmp.added.map((b: any) => ['Added', b.label, b.vessel, span(b), '']), ...cmp.removed.map((b: any) => ['Removed', b.label, b.vessel, span(b), ''])];
  const at = (n: any): string | undefined => fmt && fmt.get(n.sheet + '!' + n.ref);
  return [
    { heading: 'Revision compare', kpis: [{ label: 'Moved', value: c.moved }, { label: 'Duration changed', value: c.duration }, { label: 'Added', value: c.added }, { label: 'Removed', value: c.removed }, { label: 'Milestone cells', value: c.ntp }],
      cols: ['Change', 'Bar', 'Vessel', 'Dates', 'Delta (d)'], rows },
    ...(cmp.ntp.length ? [{ heading: 'Milestone deltas', cols: ['Cell', 'Label', 'Before', 'Now', 'Delta (d)'], rows: cmp.ntp.map((n: any) => [n.sheet + '!' + n.ref, n.label, shownValue(n.base, at(n)), shownValue(n.compare, at(n)), n.delta == null ? '' : signed(n.delta)]) }] : []),
  ];
}

const MERGE = /<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"\/>/g;
const pos = (ref: string): { row: number; col: number } => { const m = /^([A-Z]+)(\d+)$/.exec(ref)!; return { row: +m[2], col: colToIdx(m[1]) }; };
export function bookFacts(bytes: Uint8Array | ArrayBuffer): BookFacts {
  const pkg: Record<string, Uint8Array> = safeUnzip(toU8(bytes)), str = (k: string): string => (pkg[k] ? strFromU8(pkg[k]) : '');
  const g: any = readGanttWorkbook(bytes), sheets: any[] = listSheets(pkg).filter((s: any) => pkg[s.path]);
  const gs = sheets.find((s: any) => s.name === g.sheetName), sst = parseSharedStrings(str('xl/sharedStrings.xml'));
  const gx = str(gs.path), gcells: any[] = ntpSheetCells(gx, sst), byRef = new Map(gcells.map(c => [c.ref, c.v]));
  const bodyStart: number = g.meta.bodyStartRow, mergesAll = [...gx.matchAll(MERGE)];
  const merges = mergesAll.filter(m => +m[2] >= bodyStart).map(m => ({ ref: `${m[1]}${m[2]}:${m[3]}${m[4]}`, label: String(byRef.get(m[1] + m[2]) ?? '') }));
  const names = parseDefinedNames(str('xl/workbook.xml')).map((n: any) => ({ name: n.name, ref: n.ref }));
  const gantt = { sheet: gs.name, cells: gcells.filter(c => pos(c.ref).row < bodyStart).map(c => ({ ref: c.ref, v: c.v })), merges: mergesAll.map(m => ({ r1: +m[2], c1: colToIdx(m[1]), r2: +m[4], c2: colToIdx(m[3]) })) };
  const inputs: any[] = [], ntp: BookFacts['ntp'] = [], kinds = numberKinds(str('xl/styles.xml')), fmt = new Map<string, 'date' | 'number'>();
  const keep = (sheet: string, cells: any[]) => { for (const c of cells) if (kinds.has(c.s)) fmt.set(sheet + '!' + c.ref, kinds.get(c.s)!); };
  keep(gs.name, gcells.filter(c => pos(c.ref).row < bodyStart));
  for (const s of sheets) {
    const x = str(s.path);
    if (s.path === gs.path || !/ColumnOfMerge\(/i.test(x)) continue;
    const cells: any[] = ntpSheetCells(x, sst);
    keep(s.name, cells);
    inputs.push({ sheet: s.name, cells: cells.map(({ ref, f, v }) => ({ ref, f, v })), names, gantt });
    const text = new Map<string, string>(cells.filter(c => typeof c.v === 'string' && c.f == null).map(c => [c.ref, c.v]));
    for (const c of cells.filter(c => c.f != null)) {
      const p = pos(c.ref);
      let label = '';
      for (let col = p.col - 1; col >= 1 && !label; col--) label = text.get(idxToCol(col) + p.row) || '';
      ntp.push({ sheet: s.name, ref: c.ref, f: c.f, v: c.v === undefined ? null : c.v, label });
    }
  }
  const bars = g.rows.filter((r: any) => r.kind === 'vessel').flatMap((r: any) => r.spans.map((s: any) => ({ label: s.label, vessel: r.label, start: isoToSerial(s.start), end: isoToSerial(s.end) })));
  return { sheet: gs.name, bodyStart, merges, names, ntp, bars, inputs, gantt: g, fmt };
}

export function writebackOf(raw: Uint8Array | ArrayBuffer, bytes: Uint8Array | ArrayBuffer): any {
  const a = bookFacts(raw), b = bookFacts(bytes), now = new Map(b.ntp.map(c => [c.sheet + '!' + c.ref, c.v]));
  return writebackDiff({ sheet: a.sheet, before: { merges: a.merges, names: a.names }, after: { merges: b.merges, names: b.names },
    ntp: a.ntp.map(c => ({ sheet: c.sheet, ref: c.ref, f: c.f, before: c.v, after: now.has(c.sheet + '!' + c.ref) ? now.get(c.sheet + '!' + c.ref) : c.v })) });
}

export const rowsOf = (project: any, cpm: any, meta: any): Array<{ id: string; label: string; vessel: string; start: number; end: number }> => vesselRows(project, cpm, meta).flatMap((r: any) => r.bars.map((b: any) => ({ id: b.id, label: b.label, vessel: r.name, start: b.start, end: b.end })));

export function readersOf(ntp: Array<{ f?: string; [key: string]: any }>, name: string): any[] {
  const k = name.toLowerCase();
  return ntp.filter(c => (String(c.f || '').replace(/"(?:[^"]|"")*"|'(?:[^']|'')*'/g, ' ').match(/[A-Za-z_\\][A-Za-z0-9_.]*/g) || []).some(w => w.toLowerCase() === k));
}

export function rippleOf(E: any, project: any, cpm: any, edited: any, meta: any): any {
  const after = E.solveCPM(edited);
  if (!after || !after.ok) return { error: 'unsolved' };
  return ripplePreview({ before: rowsOf(project, cpm, meta), after: rowsOf(edited, after, meta) });
}

export function detectBook(bytes: Uint8Array | ArrayBuffer, sheet?: string): any {
  const pkg: Record<string, Uint8Array> = safeUnzip(toU8(bytes));
  const g: any = readGanttWorkbook(bytes, sheet ? { sheet } : {});
  const f = bookFacts(bytes);
  const vessels: any[] = g.rows.filter((r: any) => r.kind === 'vessel');
  const named = new Set<string>(), barNames: string[] = [];
  for (const n of f.names) {
    const m = /!\$?([A-Z]+)\$?(\d+)/.exec(n.ref), sh = n.ref.split('!')[0].replace(/^=?'?|'$/g, '').replace(/''/g, "'");
    if (!m || sh.toLowerCase() !== f.sheet.toLowerCase()) continue;
    const row = +m[2], col = colToIdx(m[1]);
    const bar = vessels.find(r => r.row === row && r.spans.some((s: any) => s.col <= col && col <= s.colEnd));
    if (bar) { barNames.push(n.name); named.add(row + ':' + bar.spans.find((s: any) => s.col <= col && col <= s.colEnd).col); }
  }
  const unnamed = vessels.flatMap(r => r.spans.filter((s: any) => !named.has(r.row + ':' + s.col)).map((s: any) => ({ label: s.label, row: r.row })));
  const lastRow = vessels.reduce((m, r) => Math.max(m, r.row), 0);
  return {
    sheets: listSheets(pkg).map((s: any) => s.name), sheet: g.sheetName, dateRow: g.dateHeader.row, startDate: g.dateHeader.startDate,
    dayCol: idxToCol(g.dateHeader.startCol), bodyStart: f.bodyStart, lastRow,
    bars: vessels.reduce((n, r) => n + r.spans.length, 0), vessels: vessels.length, names: f.names.length, barNames: barNames.length, unnamed,
    ntp: f.inputs.map(i => ({ sheet: i.sheet, formulas: i.cells.filter((c: any) => c.f != null).length, merge: i.cells.filter((c: any) => /ColumnOfMerge\(/i.test(c.f || '')).length })),
    vba: !!pkg['xl/vbaProject.bin'], coords: (g.meta.fieldCoords || []).length,
  };
}
