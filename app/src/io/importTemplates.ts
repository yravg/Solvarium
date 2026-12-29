// Import templates (PRD "Excel Import/Export": pre-formatted Excel templates for each import type, downloadable from the UI).
// One blank, formatted .xlsx per import type, built on the writers and readers the app already has (read-only imports):
//
//   schedule    Task / Start / End / Progress table          xlsxGantt.taskSheetToProject
//   estimates   Three-point estimates (O · ML · P)            xlsxGantt.uncertaintyToWorkbook  / readUncertaintyWorkbook
//   risks       Risk register                                 risk/register.registerToXlsx     / registerFromXlsx
//   eot         EoT register (milestones and claims)          eotToWorkbook / eotFromWorkbook  (below; checked by forensics/eot.validateRegister)
//   benchmarks  Benchmark library (the nine derived values)   benchmarkToWorkbook / benchmarkFromWorkbook (checked by quality/benchmark.importLibrary)
//   contract    Contract and cost setup                       timecost/costs.templateSheets    / readTemplate + applyTemplate
//   progress    Progress return sheet (per round)             reports/portfolio.returnTemplateCsv / proposalsFromCsv
//
//   buildImportTemplate(id, { project })    -> Uint8Array (.xlsx; header row styled and frozen, column widths, a "Read me" sheet last)
//   readImportTemplate(id, bytes, { project }) -> { ok, count, errors: [text], warnings: [text], data }   the type's own reader
//   downloadImportTemplate(id, { project })    browser download (no-op outside the DOM)
//
// A template that needs the open project (estimates, progress) lists its activities when one is passed; without one it is the
// header row alone. Nothing here changes a reader: the templates only produce files those readers already accept.
import { zipSync, strFromU8, strToU8 } from 'fflate';
import { safeUnzip } from './safeZip.ts';
import { writeXlsx, download, XLSX_MIME } from '../analysis/quality/xlsx.ts';
import { toU8, listSheets, parseSheet, parseSharedStrings, isoToSerial, serialToIso, parseTextDate, xml, taskSheetToProject, uncertaintyToWorkbook, readUncertaintyWorkbook } from './xlsxGantt.js';
import { registerToXlsx, registerFromXlsx } from '../analysis/risk/register.js';
import { templateSheets, readTemplate, applyTemplate as applyCostTemplate, emptyInputs } from '../analysis/timecost/costs.js';
import { returnTemplateCsv, proposalsFromCsv } from '../analysis/reports/portfolio.ts';
import { validateRegister } from '../analysis/forensics/eot.ts';
import { BENCH, STORE_KEY, SECTORS, CONTRACTORS, importLibrary } from '../analysis/quality/benchmark.ts';
import { tr } from '../i18n/index.ts';
import {
  wasmImportTemplatesBenchmarkFromWorkbook,
  wasmImportTemplatesBenchmarkToWorkbook,
  wasmImportTemplatesEotFromWorkbook,
  wasmImportTemplatesEotToWorkbook,
  wasmImportTemplatesGrids,
} from '../engine/ioWasmBridge.ts';

const ZIP_MTIME = new Date(2000, 0, 1);

// ------------------------------------------------------------ formatting (post-process a plain writeXlsx workbook)
// cell styles: 0 plain · 1 header (white bold on dark green, wrapped) · 2 date dd-mmm-yy · 3 read-me text (wrapped) · 4 percent 0.0%
const STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
  + '<numFmts count="1"><numFmt numFmtId="164" formatCode="dd\\-mmm\\-yy"/></numFmts>'
  + '<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><sz val="10"/><color rgb="FF3E4B41"/><name val="Calibri"/></font></fonts>'
  + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1E3A31"/><bgColor indexed="64"/></patternFill></fill></fills>'
  + '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFD8CDB8"/></left><right style="thin"><color rgb="FFD8CDB8"/></right><top style="thin"><color rgb="FFD8CDB8"/></top><bottom style="thin"><color rgb="FFD8CDB8"/></bottom><diagonal/></border></borders>'
  + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
  + '<cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
  + '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>'
  + '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
  + '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>'
  + '<xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>'
  + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
const colLetter = (n: number): string => { let s = ''; for (n++; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

function finish(bytes: Uint8Array, specs: Array<{ widths?: number[]; date?: number[]; percent?: number[] }>, readme?: string[][]): Uint8Array {
  const files: Record<string, Uint8Array> = { ...safeUnzip(bytes) };
  const sheetPaths = Object.keys(files).filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => +(a.match(/(\d+)\.xml$/)?.[1] || 0) - +(b.match(/(\d+)\.xml$/)?.[1] || 0));
  sheetPaths.forEach((p, i) => {
    const sp = specs[i] || {};
    let x = strFromU8(files[p]);
    const colStyle = (k: number) => ((sp.date || []).includes(k) ? ' style="2"' : (sp.percent || []).includes(k) ? ' style="4"' : '');
    const cols = (sp.widths || []).map((w, k) => '<col min="' + (k + 1) + '" max="' + (k + 1) + '" width="' + w + '" customWidth="1"' + colStyle(k) + '/>').join('');
    x = x.replace(/<sheetData\b/, '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>' + (cols ? '<cols>' + cols + '</cols>' : '') + '<sheetData');
    x = x.replace(/<row r="1">([\s\S]*?)<\/row>/, (_m, inner) => '<row r="1" ht="32" customHeight="1">' + inner.replace(/(<c r="[A-Z]+\d+")/g, '$1 s="1"') + '</row>');
    for (const k of [...(sp.date || []), ...(sp.percent || [])]) {
      const L = colLetter(k), st = (sp.date || []).includes(k) ? 2 : 4;
      x = x.replace(new RegExp('(<c r="' + L + '(?:[2-9]|\\d{2,})")(>\\s*<v>)', 'g'), '$1 s="' + st + '"$2');
    }
    files[p] = strToU8(x);
  });
  files['xl/styles.xml'] = strToU8(STYLES);
  let ct = strFromU8(files['[Content_Types].xml']).replace('</Types>', '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>');
  let rels = strFromU8(files['xl/_rels/workbook.xml.rels']).replace('</Relationships>', '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  if (readme && readme.length) {
    const n = sheetPaths.length + 1;
    const rows = readme.map((r, i) => '<row r="' + (i + 1) + '">' + (r[0] === '' || r[0] == null ? '' : '<c r="A' + (i + 1) + '" s="' + (i === 0 ? 1 : 3) + '" t="inlineStr"><is><t xml:space="preserve">' + xml(r[0]) + '</t></is></c>') + '</row>').join('');
    files['xl/worksheets/sheet' + n + '.xml'] = strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="110" customWidth="1"/></cols><sheetData>' + rows + '</sheetData></worksheet>');
    ct = ct.replace('</Types>', '<Override PartName="/xl/worksheets/sheet' + n + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
    rels = rels.replace('</Relationships>', '<Relationship Id="rIdReadme" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + n + '.xml"/></Relationships>');
    files['xl/workbook.xml'] = strToU8(strFromU8(files['xl/workbook.xml']).replace('</sheets>', '<sheet name="Read me" sheetId="' + n + '" r:id="rIdReadme"/></sheets>'));
  }
  files['[Content_Types].xml'] = strToU8(ct); files['xl/_rels/workbook.xml.rels'] = strToU8(rels);
  return zipSync(files, { level: 6, mtime: ZIP_MTIME });
}

export function grids(input: any): Array<{ name: string; grid: any[][] }> {
  const u8 = toU8(input);
  const w = wasmImportTemplatesGrids<Array<{ name: string; grid: any[][] }>>(u8);
  if (w) {
    if (w.ok && Array.isArray(w.sheets)) return w.sheets;
    throw new Error(w.error || 'not an .xlsx workbook');
  }
  const pkg = safeUnzip(u8);
  if (!pkg['xl/workbook.xml']) throw new Error('not an .xlsx workbook');
  const sst = parseSharedStrings(pkg['xl/sharedStrings.xml'] ? strFromU8(pkg['xl/sharedStrings.xml']) : '');
  return listSheets(pkg).filter((s: any) => s.path && pkg[s.path]).map((s: any) => {
    const { rows } = parseSheet(strFromU8(pkg[s.path]), sst);
    const grid: any[][] = [];
    for (const [r, cells] of [...rows.entries()].sort((a: any, b: any) => a[0] - b[0])) { const row: any[] = []; for (const [c, cell] of cells) row[c - 1] = cell.v == null ? '' : cell.v; for (let i = 0; i < row.length; i++) if (row[i] === undefined) row[i] = ''; grid[r - 1] = row; }
    for (let i = 0; i < grid.length; i++) if (!grid[i]) grid[i] = [];
    return { name: s.name, grid };
  });
}
const norm = (h: unknown): string => String(h == null ? '' : h).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function findTable(sheets: Array<{ name: string; grid: any[][] }>, wanted: string[]) {
  for (const sh of sheets) {
    for (let i = 0; i < Math.min(sh.grid.length, 30); i++) {
      const h = (sh.grid[i] || []).map(norm), col: Record<string, number> = {};
      if (!wanted.every(w => { const k = h.indexOf(norm(w)); col[w] = k; return k >= 0; })) continue;
      return { name: sh.name, head: i, col, header: sh.grid[i], rows: sh.grid.slice(i + 1), at: (j: number) => i + 2 + j };
    }
  }
  return null;
}
const isoOf = (v: unknown): string | null | undefined => {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) && v > 20000 ? serialToIso(v) : undefined;
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const t = parseTextDate(s); return t == null ? undefined : serialToIso(t);
};
const numOf = (v: unknown): number | null => (v == null || v === '' ? null : Number.isFinite(+v) ? +v : NaN);

export const EOT_HEAD = ['Milestone ID', 'Milestone', 'Activity ID', 'Contract date', 'Event', 'EoT claimed (wd)', 'EoT awarded (wd)', 'Notice ref', 'Notice served (days after event)', 'Notice limit (days)', 'Status'];
export function eotToWorkbook(reg: any): Uint8Array {
  const w = wasmImportTemplatesEotToWorkbook(reg);
  if (w) return w;
  const rows: any[][] = [EOT_HEAD];
  for (const m of (reg && reg.milestones) || []) {
    const base = [m.id, m.name || '', m.act || '', m.contract ? isoToSerial(m.contract) : ''];
    if (!(m.claims || []).length) rows.push([...base, '', '', '', '', '', '', '']);
    for (const c of m.claims || []) rows.push([...base, c.ev || '', c.claimed ?? '', c.awarded ?? '', c.notice || '', c.noticeDays ?? '', c.limitDays ?? '', c.status || '']);
  }
  return finish(writeXlsx([{ name: 'EoT register', rows }]), [{ widths: [14, 30, 14, 14, 18, 14, 14, 18, 18, 14, 16], date: [3] }], [
    ['EoT register'],
    ['One row per claim. Repeat the milestone ID, name, activity and contract date on every claim of the same milestone; a milestone with no claims is a single row with the Event cell empty.'],
    ['Contract date: a date cell (or YYYY-MM-DD text). EoT claimed / awarded: contract working days; leave EoT awarded empty while the claim is pending.'],
    ['Notice served: working days after the event the notice went out; Notice limit: the contract time bar in working days. Status: leave empty, or time-barred / non-compliant to exclude a claim from the LD date.'],
    ['Import it on Forensics > EoT register. The register is checked before it is accepted: duplicate IDs, a missing contract date, a negative number or an award above the claim is refused with the row named.'],
  ]);
}
export function eotFromWorkbook(input: any) {
  const w = wasmImportTemplatesEotFromWorkbook<any>(toU8(input));
  if (w && typeof w.ok === 'boolean') return w;
  const errors: string[] = [], warnings: string[] = [];
  let sheets: Array<{ name: string; grid: any[][] }>; try { sheets = grids(input); } catch (e: any) { return { ok: false, register: null, errors: [e.message], warnings, milestones: 0, claims: 0 }; }
  const t = findTable(sheets, ['Milestone ID', 'Event', 'Contract date']);
  if (!t) return { ok: false, register: null, errors: ['no sheet with Milestone ID, Contract date and Event columns'], warnings, milestones: 0, claims: 0 };
  const C = (w: string) => t.col[w], opt = (w: string) => { const k = t.header.map(norm).indexOf(norm(w)); return k; };
  const get = (r: any[], w: string, k: number = C(w)) => (k == null || k < 0 ? '' : r[k] ?? '');
  const ms = new Map<string, any>(), reg: { milestones: any[] } = { milestones: [] };
  let claims = 0;
  t.rows.forEach((r, j) => {
    if (!r.some(v => v !== '' && v != null)) return;
    const row = t.at(j), id = String(get(r, 'Milestone ID')).trim();
    if (!id) { errors.push('row ' + row + ': Milestone ID is empty'); return; }
    let m = ms.get(id);
    const date = isoOf(get(r, 'Contract date'));
    if (date === undefined) errors.push('row ' + row + ': Contract date "' + get(r, 'Contract date') + '" is not a date');
    if (!m) { m = { id, name: String(get(r, 'Milestone', opt('Milestone'))).trim(), act: String(get(r, 'Activity ID', opt('Activity ID'))).trim(), contract: date || '', claims: [] }; ms.set(id, m); reg.milestones.push(m); }
    else if (date && m.contract && date !== m.contract) warnings.push('row ' + row + ': milestone ' + id + ' has two contract dates, the first (' + m.contract + ') is kept');
    const ev = String(get(r, 'Event')).trim();
    if (!ev) return;
    const c: Record<string, any> = { ev };
    for (const [f, h] of [['claimed', 'EoT claimed (wd)'], ['awarded', 'EoT awarded (wd)'], ['noticeDays', 'Notice served (days after event)'], ['limitDays', 'Notice limit (days)']]) {
      const v = numOf(get(r, h, opt(h))); if (Number.isNaN(v)) errors.push('row ' + row + ': ' + h + ' "' + get(r, h, opt(h)) + '" is not a number'); else if (v != null) c[f] = v;
    }
    const notice = String(get(r, 'Notice ref', opt('Notice ref'))).trim(); if (notice) c.notice = notice;
    const st = String(get(r, 'Status', opt('Status'))).trim().toLowerCase();
    if (st && st !== 'in time') { if (st === 'time-barred' || st === 'non-compliant') c.status = st; else errors.push('row ' + row + ': Status "' + st + '" is not time-barred or non-compliant'); }
    m.claims.push(c); claims++;
  });
  for (const p of validateRegister(reg) as any[]) errors.push('milestone ' + (reg.milestones[p.m] || {}).id + (p.c != null ? ' claim ' + (reg.milestones[p.m].claims[p.c] || {}).ev : '') + ': ' + p.field + ' ' + p.code.replace(/_/g, ' '));
  return { ok: errors.length === 0, register: reg, errors, warnings, milestones: reg.milestones.length, claims };
}

const BENCH_HEAD = ['Label', 'Revision', 'Sector', 'Contractor', 'Added', ...(BENCH as any[]).map((m: any) => m.name)];
export function benchmarkToWorkbook(entries: any[]): Uint8Array {
  const w = wasmImportTemplatesBenchmarkToWorkbook(entries || []);
  if (w) return w;
  const rows: any[][] = [BENCH_HEAD, ...(entries || []).map(e => [e.label || '', e.rev || '', e.sector || '', e.contractor || '', e.added ? isoToSerial(e.added) : '', ...(BENCH as any[]).map((m: any) => (e.values && e.values[m.key] != null ? e.values[m.key] : ''))])];
  const pctCols = (BENCH as any[]).map((m: any, i: number) => (m.unit === 'pct' ? 5 + i : -1)).filter((i: number) => i >= 0);
  return finish(writeXlsx([{ name: 'Benchmark library', rows }]), [{ widths: [26, 14, 14, 18, 12, ...(BENCH as any[]).map(() => 14)], date: [4], percent: pctCols }], [
    ['Benchmark library'],
    ['One row per schedule revision. Only derived values belong here: no activity names, IDs, WBS, resources, durations or dates other than the Added date.'],
    ['Label and Revision identify the row. Sector: ' + SECTORS.join(' / ') + '. Contractor: ' + CONTRACTORS.join(' / ') + ' (both optional).'],
    ['Metric columns: ' + (BENCH as any[]).map((m: any) => m.name + (m.unit === 'pct' ? ' (percent)' : m.unit === 'ratio' ? ' (ratio)' : ' (0-100)')).join(' · ') + '. Leave a cell empty when the metric could not be measured.'],
    ['Import it on Quality > Benchmark (Import library). A column that is not a metric, or a non-numeric value, is refused with the row named.'],
  ]);
}
export function benchmarkFromWorkbook(input: any) {
  const w = wasmImportTemplatesBenchmarkFromWorkbook<any>(toU8(input));
  if (w && typeof w.ok === 'boolean') return w;
  const errors: string[] = [], warnings: string[] = [];
  let sheets: Array<{ name: string; grid: any[][] }>; try { sheets = grids(input); } catch (e: any) { return { ok: false, entries: [], errors: [e.message], warnings, count: 0 }; }
  const t = findTable(sheets, ['Label', ...(BENCH as any[]).map((m: any) => m.name)]);
  if (!t) return { ok: false, entries: [], errors: ['no sheet with a Label column and the nine metric columns'], warnings, count: 0 };
  const at = (r: any[], h: string) => { const k = t.header.map(norm).indexOf(norm(h)); return k < 0 ? '' : r[k] ?? ''; };
  const entries: any[] = [];
  t.rows.forEach((r, j) => {
    if (!r.some(v => v !== '' && v != null)) return;
    const row = t.at(j), label = String(at(r, 'Label')).trim();
    if (!label) { errors.push('row ' + row + ': Label is empty'); return; }
    const e: Record<string, any> = { label, rev: String(at(r, 'Revision')).trim() || null, sector: String(at(r, 'Sector')).trim() || null, contractor: String(at(r, 'Contractor')).trim() || null, values: {} };
    const added = isoOf(at(r, 'Added')); if (added === undefined) errors.push('row ' + row + ': Added is not a date'); else if (added) e.added = added;
    if (e.sector && !(SECTORS as readonly string[]).includes(e.sector)) warnings.push('row ' + row + ': Sector "' + e.sector + '" is not one of ' + SECTORS.join(', '));
    if (e.contractor && !(CONTRACTORS as readonly string[]).includes(e.contractor)) warnings.push('row ' + row + ': Contractor "' + e.contractor + '" is not one of ' + CONTRACTORS.join(', '));
    for (const m of BENCH) { const v = numOf(at(r, m.name)); if (Number.isNaN(v)) errors.push('row ' + row + ': ' + m.name + ' "' + at(r, m.name) + '" is not a number'); else if (v != null) e.values[m.key] = v; }
    entries.push(e);
  });
  let out: any[] = entries;
  if (!errors.length) { try { out = importLibrary(JSON.stringify({ format: STORE_KEY, entries: entries.map(e => Object.fromEntries(Object.entries(e).filter(([, v]) => v != null))) })); } catch (e: any) { errors.push(e.message); } }
  return { ok: errors.length === 0, entries: out, errors, warnings, count: entries.length };
}

const SCHEDULE_SAMPLE = isoToSerial('2026-01-05');
const csvCells = (line: string): any[] => (line.match(/("([^"]|"")*"|[^,]*)(,|$)/g) || []).map(c => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"'));
const toCsv = (grid: any[][]): string => grid.map(r => r.map(c => { const s = String(c ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\n');

export interface ImportTemplateDef {
  id: string;
  file: string;
  label: string;
  needsProject?: boolean;
  build: (ctx?: Record<string, any>) => Uint8Array;
  read: (bytes: any, ctx?: Record<string, any>) => { ok: boolean; count: number; errors: string[]; warnings: string[]; data: any; blank?: boolean };
}

export const IMPORT_TEMPLATES: ImportTemplateDef[] = [
  { id: 'schedule', file: 'schedmate-template-schedule.xlsx', label: 'import.tpl_schedule',
    build: () => finish(writeXlsx([{ name: 'Schedule', rows: [
      ['Task', 'Start', 'End', 'Progress'],
      ['Example group: replace with your WBS group'],
      ['Example task 1: mobilise', SCHEDULE_SAMPLE, SCHEDULE_SAMPLE + 4, 0],
      ['Example task 2: install', SCHEDULE_SAMPLE + 5, SCHEDULE_SAMPLE + 11, 0],
      ['Example group: a second WBS group'],
      ['Example task 3: test and hand over', SCHEDULE_SAMPLE + 12, SCHEDULE_SAMPLE + 14, 0]] }]),
    [{ widths: [44, 14, 14, 12], date: [1, 2] }], [
      ['Schedule layout'],
      ['One row per task: Task name, Start date, End date (real date cells), and optionally Progress (0 to 1). A row with a name but no dates is a group heading: the tasks below it belong to that WBS group.'],
      ['The rows in the Schedule sheet are examples: overwrite or delete them. Logic follows list order (each task after the one above) until you give it real links, so treat an Excel import as a picture of the dates, not as a network.'],
      ['Import it with Import > Excel. Daily-grid vessel Gantts and P6 activity-table exports are read too; this layout is the simplest one.']]),
    read: (bytes) => { const r = taskSheetToProject(bytes); return { ok: true, count: r.project.activities.length - 1, errors: [], warnings: r.meta.warnings || [], data: r }; } },
  { id: 'estimates', file: 'schedmate-template-three-point-estimates.xlsx', label: 'import.tpl_estimates', needsProject: true,
    build: ({ project } = {}) => finish(uncertaintyToWorkbook(project || { activities: [] }, {}), [{ widths: [16, 40, 16, 9, 9, 9, 16, 22] }], [
      ['Three-point estimates'],
      ['One row per live activity (not complete, not level-of-effort, duration above zero). Fill O (optimistic), ML (most likely) and P (pessimistic) in working days with O <= ML <= P.'],
      ['Distribution: tri, pert, uniform or the others listed on Risk > Inputs (empty = triangular). Basis: free text on where the range came from. A row with O, ML and P empty stays deterministic.'],
      ['Import it on Risk > Inputs. Unknown IDs, completed activities and ranges that break O <= ML <= P are skipped and named; nothing is written until you accept the review.'],
      ['Download this template from Risk > Inputs (or with a project open) to get your activity list filled in.']]),
    read: (bytes, ctx) => { const r: any = readUncertaintyWorkbook(bytes, (ctx && ctx.project) || { activities: [] }); return { ok: r.ok, count: r.rows.length, errors: r.ok ? r.skipped.map((s: any) => 'row ' + s.row + ' ' + s.id + ': ' + s.reason + (s.detail ? ' (' + s.detail + ')' : '')) : [String(r.reason || 'invalid workbook')], warnings: [], data: r }; } },
  { id: 'risks', file: 'schedmate-template-risk-register.xlsx', label: 'import.tpl_risks',
    build: () => finish(registerToXlsx([]), [{ widths: [10, 30, 14, 14, 36, 18, 10, 10, 8, 8, 8, 12, 14, 14, 12, 30, 12] }], [
      ['Risk register'],
      ['One row per risk. id and title are required; the header row must stay as it is. acts: activity IDs separated by spaces or semicolons. prob and postProb: percent 0-100. o, ml, p: impact in working days (leave empty for a weather risk).'],
      ['status: accepted, proposed or closed (empty = accepted). cost and mitigationCost in your contract currency. due: a date as text.'],
      ['Import it on Risk > Register (Excel). The first sheet that has an id and a title column is read.']]),
    read: (bytes) => { const rows = registerFromXlsx(bytes); return { ok: true, count: rows.length, errors: [], warnings: [], data: rows }; } },
  { id: 'eot', file: 'schedmate-template-eot-register.xlsx', label: 'import.tpl_eot', build: () => eotToWorkbook({ milestones: [] }), read: (bytes) => { const r = eotFromWorkbook(bytes); return { ok: r.ok, count: r.claims, errors: r.errors, warnings: r.warnings, data: r.register }; } },
  { id: 'benchmarks', file: 'schedmate-template-benchmark-library.xlsx', label: 'import.tpl_benchmarks', build: () => benchmarkToWorkbook([]), read: (bytes) => { const r = benchmarkFromWorkbook(bytes); return { ok: r.ok, count: r.count, errors: r.errors, warnings: r.warnings, data: r.entries }; } },
  { id: 'contract', file: 'schedmate-template-contract-cost-setup.xlsx', label: 'import.tpl_contract', needsProject: true,
    build: ({ project } = {}) => finish(writeXlsx(templateSheets(emptyInputs(), project || null)), templateSheets(emptyInputs(), project || null).map(() => ({ widths: [20, 18, 18, 18, 16, 16, 16, 16, 18, 24] })), [
      ['Contract and cost setup'],
      ['Sheets: Project (indirect rate per week, the milestone the indirect cost runs to), Rates (rate per unit per resource), Spreads and Spread_Tags (day-rate spreads charged over tagged activities), LumpSums, WBSEstimate, Crash_Options (the options crashing can buy). The header row of each sheet must stay as it is.'],
      ['Activities lists the remaining activities for reference and is ignored on import. An empty sheet is fine: what is empty stays unpriced, never zero.'],
      ['Import it on Time and cost > Setup. Rows that break a rule (duplicate IDs, a spread or crash option that points nowhere) are listed with the row number and not applied.']]),
    read: (bytes, ctx) => { const r = applyCostTemplate(emptyInputs(), readTemplate(bytes), (ctx && ctx.project) || null); return { ok: r.errors.length === 0, count: (Object.values(r.counts || {}) as number[]).reduce((a, b) => a + (+b || 0), 0), errors: r.errors, warnings: r.warnings, data: r.inputs }; } },
  { id: 'progress', file: 'schedmate-template-progress-return.xlsx', label: 'import.tpl_progress', needsProject: true,
    build: ({ project, projectCode = '', round = '' } = {}) => {
      const lines = String(returnTemplateCsv(project || { activities: [] }, { projectCode, round })).split('\n');
      const hi = lines.findIndex(l => !l.startsWith('#'));
      const data = lines.slice(hi + 1).map(l => { const c = csvCells(l); if (c[3] !== '') c[3] = +c[3]; return c; });
      const tags = lines.slice(0, hi).map(l => [l]);
      const rows = [csvCells(lines[hi]), ...data, ...(tags.length ? [[], ...tags] : [])];
      return finish(writeXlsx([{ name: 'Return', rows }]), [{ widths: [16, 40, 28, 12, 12, 18] }], [
        ['Progress return'],
        ['Send this sheet to each lead. Fill Proposed % (0-100) for the activities that moved since Current % and, if you like, Lead (who is reporting). Leave Proposed % empty where nothing changed.'],
        ['Keep the Activity ID and Proposed % columns and the header row. The "# project:" and "# round:" cells below the table tie a return to one project and one progress round: a return for another project or round is refused.'],
        ['Import it on Projects > Progress returns. Nothing is written until you accept the review; unknown IDs and percentages outside 0-100 are listed and skipped.']]);
    },
    read: (bytes, ctx) => {
      const sheets = grids(bytes), sh = sheets.find(s => s.grid.some(r => r.map(norm).includes('activity id'))) || sheets[0];
      const csv = toCsv(sh.grid.filter(r => r.some(c => c !== '')));
      const project = (ctx && ctx.project) || { activities: [] };
      const dataRows = sh.grid.filter(r => r.some(c => c !== '')).length - 1;
      try { const p: any = proposalsFromCsv(csv, project, { projectCode: (ctx && ctx.projectCode) || '', round: (ctx && ctx.round) || '' }); return { ok: true, count: p.length, errors: [], warnings: (p.skipped || []).map((s: any) => s.id + ': ' + s.reason), data: p }; }
      catch (e: any) { if (e.code === 'no-known' && !(project.activities || []).length) return { ok: true, count: 0, errors: [], warnings: [], blank: true, data: [] }; if (e.code === 'no-known' && dataRows <= 0) return { ok: true, count: 0, errors: [], warnings: [], blank: true, data: [] }; return { ok: false, count: 0, errors: [e.message], warnings: [], data: [] }; }
    } },
];
const BY_ID: Record<string, ImportTemplateDef> = Object.fromEntries(IMPORT_TEMPLATES.map(t => [t.id, t]));

export function buildImportTemplate(id: string, ctx: Record<string, any> = {}): Uint8Array {
  const t = BY_ID[id]; if (!t) throw new Error('unknown import template ' + id);
  return t.build(ctx);
}
export function readImportTemplate(id: string, bytes: any, ctx: Record<string, any> = {}) {
  const t = BY_ID[id]; if (!t) throw new Error('unknown import template ' + id);
  try { return t.read(bytes, ctx); } catch (e: any) { return { ok: false, count: 0, errors: [e.message], warnings: [], data: null }; }
}
export function downloadImportTemplate(id: string, ctx: Record<string, any> = {}): void {
  const t = BY_ID[id]; if (!t) return;
  download(t.file, buildImportTemplate(id, ctx), XLSX_MIME);
}
