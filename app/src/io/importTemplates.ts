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
import { toU8, isoToSerial, xml, taskSheetToProject, uncertaintyToWorkbook, readUncertaintyWorkbook } from './xlsxGantt.js';
import { registerToXlsx, registerFromXlsx } from '../analysis/risk/register.ts';
import { templateSheets, readTemplate, applyTemplate as applyCostTemplate, emptyInputs } from '../analysis/timecost/costs.js';
import { returnTemplateCsv, proposalsFromCsv } from '../analysis/reports/portfolio.ts';
import { validateRegister } from '../analysis/forensics/eot.ts';
import { STORE_KEY, importLibrary } from '../analysis/quality/benchmark.ts';
import {
  requireIoWasm,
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
  const w = requireIoWasm('grids', wasmImportTemplatesGrids<Array<{ name: string; grid: any[][] }>>(toU8(input)));
  if (w.ok && Array.isArray(w.sheets)) return w.sheets;
  throw new Error(w.error || 'not an .xlsx workbook');
}
const norm = (h: unknown): string => String(h == null ? '' : h).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function normHeaderAttrs(bytes: Uint8Array): Uint8Array {
  const files: Record<string, Uint8Array> = { ...safeUnzip(bytes) };
  const s1 = files['xl/worksheets/sheet1.xml'];
  if (!s1) return bytes;
  files['xl/worksheets/sheet1.xml'] = strToU8(strFromU8(s1).replace(/<c s="1" r="([A-Z]+1)"/g, '<c r="$1" s="1"'));
  return zipSync(files, { level: 6, mtime: ZIP_MTIME });
}

export const EOT_HEAD = ['Milestone ID', 'Milestone', 'Activity ID', 'Contract date', 'Event', 'EoT claimed (wd)', 'EoT awarded (wd)', 'Notice ref', 'Notice served (days after event)', 'Notice limit (days)', 'Status'];
export function eotToWorkbook(reg: any): Uint8Array {
  return normHeaderAttrs(requireIoWasm('eotToWorkbook', wasmImportTemplatesEotToWorkbook(reg)));
}
export function eotFromWorkbook(input: any) {
  const w = requireIoWasm('eotFromWorkbook', wasmImportTemplatesEotFromWorkbook<any>(toU8(input)));
  if (!w.register) return w;
  const reg = {
    milestones: (w.register.milestones || []).map((m: any) => ({
      id: m.id,
      name: m.name,
      act: m.act,
      contract: m.contract,
      claims: (m.claims || []).map((c: any) => {
        const out: Record<string, any> = { ev: c.ev };
        for (const k of ['claimed', 'awarded', 'noticeDays', 'limitDays', 'notice', 'status']) if (c[k] != null) out[k] = c[k];
        return out;
      }),
    })),
  };
  const errors = [...(w.errors || [])];
  for (const p of validateRegister(reg) as any[]) {
    const msg = 'milestone ' + (reg.milestones[p.m] || {}).id + (p.c != null ? ' claim ' + (reg.milestones[p.m].claims[p.c] || {}).ev : '') + ': ' + p.field + ' ' + p.code.replace(/_/g, ' ');
    if (!errors.includes(msg)) errors.push(msg);
  }
  return { ...w, ok: errors.length === 0, register: reg, errors };
}
export function benchmarkToWorkbook(entries: any[]): Uint8Array {
  return normHeaderAttrs(requireIoWasm('benchmarkToWorkbook', wasmImportTemplatesBenchmarkToWorkbook(entries || [])));
}
export function benchmarkFromWorkbook(input: any) {
  const w = requireIoWasm('benchmarkFromWorkbook', wasmImportTemplatesBenchmarkFromWorkbook<any>(toU8(input)));
  const errors = [...(w.errors || [])];
  let entries = w.entries || [];
  if (!errors.length && entries.length) {
    try {
      entries = importLibrary(JSON.stringify({
        format: STORE_KEY,
        entries: entries.map((e: any) => Object.fromEntries(Object.entries(e).filter(([, v]) => v != null))),
      }));
    } catch (e: any) {
      errors.push(e.message);
    }
  }
  return { ...w, ok: errors.length === 0, entries, errors };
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
