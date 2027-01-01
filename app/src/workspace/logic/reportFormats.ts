import { publicationCss } from '../../analysis/reports/publication.ts';
// Report outputs for the c08 report windows (F46 EVA templates, F62 trend and variance templates): one small report model written as Markdown, CSV,
// Excel, Word (.docx) and a print-ready HTML page (the PDF route: the browser prints it to PDF, the same fallback the Reports packs use). No new
// dependency: Excel is analysis/quality/xlsx.ts writeXlsx, Word is a minimal WordprocessingML package zipped with fflate. Pure.
//
//   report = { title, subtitle?, sections: [{ heading?, note?, cols: [label], rows: [[cell]] }] }       (cells are text or numbers, already formatted)
//   Word and HTML also read the XLG report-model fields of a section (analysis/xlg/reportModel.js): kpis [{ label, value }], bullets [text],
//   image { alt } (a placeholder box), pageBreak; cols may then be absent (no table).
//   FORMATS                      [{ id, label, ext, mime }]  md, csv, xlsx, docx, pdf (pdf has no bytes: `printHtml`)
//   reportFromRows(title, rows)  one section from rows whose first row is the header
//   toMarkdown / toCsv / toHtml / toXlsx / toDocx(report) ; build(report, fmtId) -> { name, mime, text | bytes }
import { zipSync, strToU8 } from 'fflate';
import { writeXlsx } from '../../analysis/quality/xlsx.ts';
import { csvCell as csvQuote } from '../../util/csv.ts';

export interface ReportFormatSpec {
  id: 'docx' | 'pdf' | 'xlsx' | 'md' | 'csv';
  label: string;
  ext: string;
  mime: string;
}

export interface ReportSection {
  heading?: string;
  note?: string;
  cols?: string[];
  rows?: any[][];
  kpis?: Array<{ label: string; value: any }>;
  bullets?: string[];
  image?: { alt: string };
  pageBreak?: boolean;
}

export interface ReportModel {
  title?: string;
  subtitle?: string;
  sections?: ReportSection[];
  [k: string]: any;
}

export const FORMATS: ReportFormatSpec[] = [
  { id: 'docx', label: 'Word (.docx)', ext: '.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  { id: 'pdf', label: 'PDF (print)', ext: '.pdf', mime: 'application/pdf' },
  { id: 'xlsx', label: 'Excel (.xlsx)', ext: '.xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  { id: 'md', label: 'Markdown (.md)', ext: '.md', mime: 'text/markdown' },
  { id: 'csv', label: 'CSV', ext: '.csv', mime: 'text/csv' },
];
export const formatOf = (id: string): ReportFormatSpec | null => FORMATS.find(f => f.id === id) || null;

const txt = (v: unknown): string => (v == null ? '' : typeof v === 'number' ? (Number.isInteger(v) ? String(v) : String(Math.round(v * 1e6) / 1e6)) : String(v));
export const reportFromRows = (title: string, rows: any[][], { subtitle = '', note = '' }: { subtitle?: string; note?: string } = {}): ReportModel => ({ title, subtitle, sections: [{ heading: '', note, cols: (rows[0] || []).map(txt), rows: rows.slice(1) }] });
const slug = (s: unknown): string => String(s || 'report').trim().replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '') || 'report';

// ---------------------------------------------------------------- Markdown and CSV
const mdCell = (v: unknown): string => txt(v).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
export function toMarkdown(rep: any): string {
  const out = ['# ' + rep.title, ''];
  if (rep.subtitle) out.push(rep.subtitle, '');
  for (const s of rep.sections || []) {
    if (s.heading) out.push('## ' + s.heading, '');
    if (s.note) out.push(s.note, '');
    const cols = s.cols || [], rows = s.rows || [];
    out.push('| ' + cols.map(mdCell).join(' | ') + ' |', '|' + cols.map(() => '---').join('|') + '|', ...rows.map((r: any) => '| ' + cols.map((_: any, i: number) => mdCell(r[i])).join(' | ') + ' |'), '');
  }
  return out.join('\n');
}
const csvCell = (v: unknown): string => csvQuote(txt(v)); // util/csv.js
export function toCsv(rep: any): string {
  const parts = (rep.sections || []).map((s: any) => ([s.heading ? [s.heading] : null, s.cols || [], ...(s.rows || [])].filter(Boolean) as any[][]).map(r => r.map(csvCell).join(',')).join('\r\n'));
  return '﻿' + parts.join('\r\n\r\n') + '\r\n';
}

// ---------------------------------------------------------------- HTML (the page the PDF is printed from)
const ESC_MAP: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (s: unknown): string => txt(s).replace(/[&<>"]/g, c => ESC_MAP[c]);
const isNum = (v: unknown): boolean => typeof v === 'number' || (typeof v === 'string' && /^[−+-]?\d[\d.,]*\s?(%|wd|d|h)?$/.test(v.trim()));
export function toHtml(rep: any): string {
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(rep.title) + '</title><style>'
    + '@page{size:A4 landscape;margin:14mm}body{font:11px/1.45 system-ui,sans-serif;color:#171717;margin:0}h1{font-size:18px;margin:0 0 4px}h2{font-size:14px;margin:18px 0 4px}p{margin:0 0 8px;color:#4a5750}'
    + 'table{border-collapse:collapse;width:100%;margin:6px 0 10px}th,td{border:1px solid #d4d4d4;padding:3px 6px;text-align:left}th{background:#f0f0f0;font-weight:700}thead{display:table-header-group}tr{page-break-inside:avoid}td.n{text-align:right;font-variant-numeric:tabular-nums}'
    + '.kpis{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 10px}.kpi{border:1px solid #d4d4d4;border-radius:4px;padding:4px 10px}.kpi b{display:block;font-size:15px}.img{border:1px dashed #a89f88;padding:18px;text-align:center;color:#7a7360;margin:6px 0 10px}section.pb{page-break-before:always}'
    + publicationCss + '</style></head><body><h1>' + esc(rep.title) + '</h1>' + (rep.subtitle ? '<p>' + esc(rep.subtitle) + '</p>' : '')
    + (rep.sections || []).map((s: any) => (s.pageBreak ? '<section class="pb">' : '') + (s.heading ? '<h2>' + esc(s.heading) + '</h2>' : '') + (s.note ? '<p>' + esc(s.note) + '</p>' : '')
      + (s.kpis ? '<div class="kpis">' + s.kpis.map((k: any) => '<div class="kpi">' + esc(k.label) + '<b>' + esc(k.value) + '</b></div>').join('') + '</div>' : '')
      + (s.cols ? '<table><thead><tr>' + s.cols.map((c: any) => '<th>' + esc(c) + '</th>').join('') + '</tr></thead><tbody>'
      + (s.rows || []).map((r: any) => '<tr>' + s.cols!.map((_: any, i: number) => '<td' + (isNum(r[i]) ? ' class="n"' : '') + '>' + esc(r[i]) + '</td>').join('') + '</tr>').join('') + '</tbody></table>' : '')
      + (s.bullets ? '<ul>' + s.bullets.map((b: any) => '<li>' + esc(b) + '</li>').join('') + '</ul>' : '') + (s.image ? '<div class="img">' + esc(s.image.alt) + '</div>' : '') + (s.pageBreak ? '</section>' : '')).join('')
    + '</body></html>';
}

// ---------------------------------------------------------------- Excel
const num = (v: unknown): any => (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()) ? +v : v);
export function toXlsx(rep: any): Uint8Array {
  const used = new Set<string>(), secs: any[] = rep.sections || [];
  const name = (s: string | undefined, i: number): string => { let n = String(s || (secs.length > 1 ? 'Section ' + (i + 1) : rep.title)).replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Sheet' + (i + 1); let k = 2; const base = n; while (used.has(n.toLowerCase())) n = base.slice(0, 28) + ' ' + k++; used.add(n.toLowerCase()); return n; };
  return writeXlsx(secs.map((s, i) => ({ name: name(s.heading, i), rows: [s.cols || [], ...(s.rows || []).map((r: any) => (s.cols || []).map((_: any, c: number) => num(r[c] == null ? '' : r[c])))] })));
}

// ---------------------------------------------------------------- Word: a minimal WordprocessingML package
const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const xesc = (s: unknown): string => txt(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => ESC_MAP[c]);
const para = (text: unknown, style?: string, bold?: boolean): string => '<w:p>' + (style ? '<w:pPr><w:pStyle w:val="' + style + '"/></w:pPr>' : '') + '<w:r>' + (bold ? '<w:rPr><w:b/></w:rPr>' : '') + '<w:t xml:space="preserve">' + xesc(text) + '</w:t></w:r></w:p>';
const cell = (text: unknown, w: number, bold?: boolean, right?: boolean): string => '<w:tc><w:tcPr><w:tcW w:w="' + w + '" w:type="dxa"/>' + (bold ? '<w:shd w:val="clear" w:color="auto" w:fill="EFE8D6"/>' : '') + '</w:tcPr><w:p>' + (right ? '<w:pPr><w:jc w:val="right"/></w:pPr>' : '') + '<w:r>' + (bold ? '<w:rPr><w:b/></w:rPr>' : '') + '<w:t xml:space="preserve">' + xesc(text) + '</w:t></w:r></w:p></w:tc>';
function table(s: ReportSection): string {
  const cols = s.cols || [], rows = s.rows || [];
  const n = Math.max(1, cols.length), w = Math.floor(15000 / n);
  return '<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="5000" w:type="pct"/></w:tblPr><w:tblGrid>' + cols.map(() => '<w:gridCol w:w="' + w + '"/>').join('') + '</w:tblGrid>'
    + '<w:tr><w:trPr><w:tblHeader/></w:trPr>' + cols.map(c => cell(c, w, true, false)).join('') + '</w:tr>'
    + rows.map(r => '<w:tr>' + cols.map((_, i) => cell(r[i], w, false, isNum(r[i]))).join('') + '</w:tr>').join('') + '</w:tbl>';
}
const run = (text: unknown, bold?: boolean): string => '<w:r>' + (bold ? '<w:rPr><w:b/></w:rPr>' : '') + '<w:t xml:space="preserve">' + xesc(text) + '</w:t></w:r>';
const kpiLine = (kpis: Array<{ label: string; value: any }>): string => '<w:p>' + kpis.map((k, i) => (i ? run('   ·   ') : '') + run(k.label + ': ') + run(k.value, true)).join('') + '</w:p>';
const PAGE_BREAK = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
export function documentXml(rep: any): string {
  const body = para(rep.title, 'Title') + (rep.subtitle ? para(rep.subtitle) : '')
    + (rep.sections || []).map((s: any) => (s.pageBreak ? PAGE_BREAK : '') + (s.heading ? para(s.heading, 'Heading1') : '') + (s.note ? para(s.note) : '') + (s.kpis ? kpiLine(s.kpis) : '')
      + (s.cols ? table(s) : '') + (s.bullets || []).map((b: any) => para('•  ' + b)).join('') + (s.image ? para('[' + s.image.alt + ']') : '') + '<w:p/>').join('');
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ' + NS + '><w:body>' + body + '<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="1000" w:right="1000" w:bottom="1000" w:left="1000" w:header="500" w:footer="500" w:gutter="0"/></w:sectPr></w:body></w:document>';
}
const STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ' + NS + '><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="20"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80"/></w:pPr></w:pPrDefault></w:docDefaults>'
  + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'
  + '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="120"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style>'
  + '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style>'
  + '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>'
  + '<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="BFB7A4"/><w:left w:val="single" w:sz="4" w:space="0" w:color="BFB7A4"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="BFB7A4"/><w:right w:val="single" w:sz="4" w:space="0" w:color="BFB7A4"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="BFB7A4"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="BFB7A4"/></w:tblBorders></w:tblPr></w:style></w:styles>';
const TYPES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>';
const RELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
const DOC_RELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
export const toDocx = (rep: any): Uint8Array => zipSync({ '[Content_Types].xml': strToU8(TYPES), '_rels/.rels': strToU8(RELS), 'word/document.xml': strToU8(documentXml(rep)), 'word/styles.xml': strToU8(STYLES), 'word/_rels/document.xml.rels': strToU8(DOC_RELS) }, { level: 6 });

/** write the report in a format: -> { name, mime, text } | { name, mime, bytes }; pdf has no bytes (the page is printed): { name, mime, html } */
export function build(rep: any, id: string, base = rep.title): { name: string; mime: string; text?: string; bytes?: Uint8Array; html?: string } {
  const f = formatOf(id); if (!f) throw new Error('unknown report format ' + id);
  const name = slug(base) + f.ext;
  if (id === 'md') return { name, mime: f.mime, text: toMarkdown(rep) };
  if (id === 'csv') return { name, mime: f.mime, text: toCsv(rep) };
  if (id === 'xlsx') return { name, mime: f.mime, bytes: new Uint8Array(toXlsx(rep)) };
  if (id === 'docx') return { name, mime: f.mime, bytes: toDocx(rep) };
  return { name, mime: f.mime, html: toHtml(rep) };
}
