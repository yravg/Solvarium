// XLG-12 PowerPoint writer: a report model (analysis/xlg/reportModel.js, or any reportFormats report) as a 16:9 .pptx, hand-built PresentationML zipped
// with fflate (no new dependency). One title slide, then one slide per section: heading, KPI boxes, the table as a:tbl (rows cut to what fits, the
// rest counted in a note), bullets, an image placeholder box. One master, one blank layout, one theme. Fixed zip time: same model, same bytes.
//
//   toPptx(model) -> Uint8Array          pptxParts(model) -> { path: xml text } (the zip content, for tests)
import { zipSync, strToU8 } from 'fflate';

import { wasmPptxParts, wasmPptxToBytes } from '../engine/ioWasmBridge.ts';

export interface PptxKpiItem {
  label: string;
  value: string | number;
}

export interface PptxSectionModel {
  heading?: string;
  note?: string;
  kpis?: ReadonlyArray<PptxKpiItem>;
  cols?: ReadonlyArray<string>;
  rows?: ReadonlyArray<ReadonlyArray<unknown>>;
  bullets?: ReadonlyArray<string>;
  image?: { alt: string } | null;
}

export interface PptxReportModel {
  title: string;
  subtitle?: string;
  sections: ReadonlyArray<PptxSectionModel>;
}

interface RunOptions {
  b?: boolean;
  color?: string;
}

interface BoxOptions {
  bg?: string;
  line?: string;
  dash?: boolean;
  anchor?: string;
  center?: boolean;
}

const ZIP_MTIME = new Date(2000, 0, 1); // as io/xlsxGantt.js: same model, same bytes
const W = 12192000, H = 6858000, IN = 914400, M = IN / 2; // 13.333 x 7.5 in, half-inch margin
const MAX_ROWS = 14; // the DCMA 14 table fits one slide
const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
const CT = 'application/vnd.openxmlformats-officedocument.';
const ESC_MAP: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const txt = (v: unknown): string => (v == null ? '' : typeof v === 'number' ? (Number.isInteger(v) ? String(v) : String(Math.round(v * 1e6) / 1e6)) : String(v));
const x = (s: unknown): string => txt(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => ESC_MAP[c]);
const rels = (list: ReadonlyArray<readonly [string, string, string]>): string => HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + list.map(([id, type, target]) => '<Relationship Id="' + id + '" Type="' + REL + type + '" Target="' + target + '"/>').join('') + '</Relationships>';

const run = (t: unknown, sz: number, { b, color = '1F2A24' }: RunOptions = {}): string => '<a:r><a:rPr lang="en-US" sz="' + sz + '"' + (b ? ' b="1"' : '') + ' dirty="0"><a:solidFill><a:srgbClr val="' + color + '"/></a:solidFill></a:rPr><a:t>' + x(t) + '</a:t></a:r>';
const fill = (c: string | null | undefined): string => (c ? '<a:solidFill><a:srgbClr val="' + c + '"/></a:solidFill>' : '<a:noFill/>');
const xfrm = (ox: number, oy: number, cx: number, cy: number, tag = 'a'): string => '<' + tag + ':xfrm><a:off x="' + Math.round(ox) + '" y="' + Math.round(oy) + '"/><a:ext cx="' + Math.round(cx) + '" cy="' + Math.round(cy) + '"/></' + tag + ':xfrm>';
// a text box: paras = [[runs xml]], optional fill / dashed border
function box(id: number, name: string, ox: number, oy: number, cx: number, cy: number, paras: ReadonlyArray<string>, { bg, line, dash, anchor = 't', center }: BoxOptions = {}): string {
  return '<p:sp><p:nvSpPr><p:cNvPr id="' + id + '" name="' + x(name) + '"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>' + xfrm(ox, oy, cx, cy) + '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>' + fill(bg)
    + (line ? '<a:ln w="9525"><a:solidFill><a:srgbClr val="' + line + '"/></a:solidFill>' + (dash ? '<a:prstDash val="dash"/>' : '') + '</a:ln>' : '')
    + '</p:spPr><p:txBody><a:bodyPr wrap="square" lIns="91440" tIns="45720" rIns="91440" bIns="45720" anchor="' + anchor + '"><a:normAutofit/></a:bodyPr><a:lstStyle/>'
    + paras.map(r => '<a:p>' + (center ? '<a:pPr algn="ctr"/>' : '') + r + '</a:p>').join('') + '</p:txBody></p:sp>';
}
function table(id: number, ox: number, oy: number, cx: number, cols: ReadonlyArray<string>, rows: ReadonlyArray<ReadonlyArray<unknown>>): string {
  const n = Math.max(1, cols.length), rh = 300000, sz = n > 7 || rows.length > 10 ? 900 : 1100;
  const len = cols.map((c, i) => Math.min(40, Math.max(4, ...[c, ...rows.map(r => r[i])].map(v => txt(v).length)))), sum = len.reduce((a, b) => a + b, 0);
  const cws = len.map(l => Math.floor((cx * l) / sum)); // column width follows its longest text
  const cell = (v: unknown, head: boolean): string => '<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p>' + run(v, sz, { b: head, color: head ? 'FFFFFF' : '1F2A24' }) + '</a:p></a:txBody><a:tcPr marL="45720" marR="45720" marT="22860" marB="22860">' + fill(head ? '2F5347' : null) + '</a:tcPr></a:tc>';
  return '<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="' + id + '" name="Table ' + id + '"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>'
    + xfrm(ox, oy, cws.reduce((a, b) => a + b, 0), rh * (rows.length + 1), 'p') + '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1" bandRow="1"/><a:tblGrid>'
    + cws.map(w => '<a:gridCol w="' + w + '"/>').join('') + '</a:tblGrid>'
    + [cols, ...rows].map((r, i) => '<a:tr h="' + rh + '">' + cols.map((_, c) => cell(r[c], !i)).join('') + '</a:tr>').join('') + '</a:tbl></a:graphicData></a:graphic></p:graphicFrame>';
}
const slide = (shapes: string): string => HEAD + '<p:sld ' + NS + '><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>' + shapes + '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>';

function titleSlide(m: PptxReportModel): string {
  return slide(box(2, 'Title', M, H * 0.32, W - 2 * M, IN * 1.2, [run(m.title, 3600, { b: true })], { anchor: 'b' })
    + (m.subtitle ? box(3, 'Subtitle', M, H * 0.32 + IN * 1.3, W - 2 * M, IN * 1.2, [run(m.subtitle, 1600, { color: '4A5750' })]) : ''));
}
function sectionSlide(s: PptxSectionModel): string {
  let id = 2, y = M; const out: string[] = [];
  out.push(box(id++, 'Title', M, y, W - 2 * M, IN * 0.7, [run(s.heading || '', 2800, { b: true })], { anchor: 'b' })); y += IN * 0.8;
  if (s.note) { out.push(box(id++, 'Note', M, y, W - 2 * M, IN * 0.4, [run(s.note, 1200, { color: '4A5750' })])); y += IN * 0.45; }
  if (s.kpis && s.kpis.length) {
    const gap = IN * 0.15, k = s.kpis.length, bw = (W - 2 * M - gap * (k - 1)) / k;
    s.kpis.forEach((kp, i) => out.push(box(id++, 'KPI ' + (i + 1), M + i * (bw + gap), y, bw, IN * 0.95, [run(kp.label, 1200, { color: '4A5750' }), run(kp.value, 2400, { b: true })], { bg: 'F4EFE3', line: 'CFC6B2' })));
    y += IN * 1.1;
  }
  if (s.cols && s.cols.length) {
    const rows = (s.rows || []).slice(0, MAX_ROWS), more = (s.rows || []).length - rows.length;
    out.push(table(id++, M, y, W - 2 * M, s.cols, rows)); y += 300000 * (rows.length + 1) + IN * 0.1;
    if (more > 0) out.push(box(id++, 'More rows', M, H - IN * 0.45, W - 2 * M, IN * 0.35, [run('+' + more + ' more rows in the Word / PDF report', 1100, { color: '7A7360' })])); // at the foot: wrapped rows make the table taller than its frame
  }
  if (s.bullets && s.bullets.length) {
    out.push(box(id++, 'Bullets', M, y, W - 2 * M, Math.max(IN * 0.5, H - M - y - (s.image ? IN * 1.2 : 0)), s.bullets.map(b => run('•  ' + b, 1400))));
    y += IN * 0.5 * Math.min(s.bullets.length, 6);
  }
  if (s.image) out.push(box(id++, 'Image placeholder', M, Math.min(y, H - M - IN), W - 2 * M, IN, [run(s.image.alt, 1400, { color: '7A7360' })], { line: 'A89F88', dash: true, anchor: 'ctr', center: true }));
  return slide(out.join(''));
}

const MASTER = HEAD + '<p:sldMaster ' + NS + '><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>'
  + '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>'
  + '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>';
const LAYOUT = HEAD + '<p:sldLayout ' + NS + ' type="blank" preserve="1"><p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>';
const clr = (n: string, v: string): string => '<a:' + n + '><a:srgbClr val="' + v + '"/></a:' + n + '>';
const solid = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>', ln = (w: number): string => '<a:ln w="' + w + '"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>';
const font = (f: string): string => '<a:latin typeface="' + f + '"/><a:ea typeface=""/><a:cs typeface=""/>';
const THEME = HEAD + '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Solvarium"><a:themeElements><a:clrScheme name="Solvarium">'
  + clr('dk1', '1F2A24') + clr('lt1', 'FFFFFF') + clr('dk2', '2F5347') + clr('lt2', 'F4EFE3') + clr('accent1', '2F5347') + clr('accent2', 'D9482B') + clr('accent3', 'C88A2D')
  + clr('accent4', '3E7CB1') + clr('accent5', '2F6B4F') + clr('accent6', '7D5BA6') + clr('hlink', '3E7CB1') + clr('folHlink', '7D5BA6') + '</a:clrScheme>'
  + '<a:fontScheme name="Solvarium"><a:majorFont>' + font('Calibri') + '</a:majorFont><a:minorFont>' + font('Calibri') + '</a:minorFont></a:fontScheme>'
  + '<a:fmtScheme name="Solvarium"><a:fillStyleLst>' + solid + solid + solid + '</a:fillStyleLst><a:lnStyleLst>' + ln(6350) + ln(12700) + ln(19050) + '</a:lnStyleLst>'
  + '<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>'
  + '<a:bgFillStyleLst>' + solid + solid + solid + '</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>';

/** The package parts as text, path -> xml. */
export function pptxParts(m: PptxReportModel): Record<string, string> {
  const w = wasmPptxParts(m);
  if (w) return w;
  const slides = [titleSlide(m), ...m.sections.map(sectionSlide)], parts: Record<string, string> = {};
  parts['[Content_Types].xml'] = HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
    + '<Override PartName="/ppt/presentation.xml" ContentType="' + CT + 'presentationml.presentation.main+xml"/>'
    + '<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="' + CT + 'presentationml.slideMaster+xml"/>'
    + '<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="' + CT + 'presentationml.slideLayout+xml"/>'
    + '<Override PartName="/ppt/theme/theme1.xml" ContentType="' + CT + 'theme+xml"/>'
    + '<Override PartName="/ppt/presProps.xml" ContentType="' + CT + 'presentationml.presProps+xml"/>'
    + '<Override PartName="/ppt/viewProps.xml" ContentType="' + CT + 'presentationml.viewProps+xml"/>'
    + '<Override PartName="/ppt/tableStyles.xml" ContentType="' + CT + 'presentationml.tableStyles+xml"/>'
    + slides.map((_, i) => '<Override PartName="/ppt/slides/slide' + (i + 1) + '.xml" ContentType="' + CT + 'presentationml.slide+xml"/>').join('') + '</Types>';
  parts['_rels/.rels'] = rels([['rId1', 'officeDocument', 'ppt/presentation.xml']]);
  parts['ppt/presentation.xml'] = HEAD + '<p:presentation ' + NS + ' saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>'
    + slides.map((_, i) => '<p:sldId id="' + (256 + i) + '" r:id="rId' + (10 + i) + '"/>').join('') + '</p:sldIdLst><p:sldSz cx="' + W + '" cy="' + H + '"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>';
  parts['ppt/_rels/presentation.xml.rels'] = rels([['rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'], ['rId2', 'theme', 'theme/theme1.xml'], ['rId3', 'presProps', 'presProps.xml'],
    ['rId4', 'viewProps', 'viewProps.xml'], ['rId5', 'tableStyles', 'tableStyles.xml'], ...slides.map((_, i): readonly [string, string, string] => ['rId' + (10 + i), 'slide', 'slides/slide' + (i + 1) + '.xml'])]);
  parts['ppt/presProps.xml'] = HEAD + '<p:presentationPr ' + NS + '/>';
  parts['ppt/viewProps.xml'] = HEAD + '<p:viewPr ' + NS + '/>';
  parts['ppt/tableStyles.xml'] = HEAD + '<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>';
  parts['ppt/slideMasters/slideMaster1.xml'] = MASTER;
  parts['ppt/slideMasters/_rels/slideMaster1.xml.rels'] = rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'theme', '../theme/theme1.xml']]);
  parts['ppt/slideLayouts/slideLayout1.xml'] = LAYOUT;
  parts['ppt/slideLayouts/_rels/slideLayout1.xml.rels'] = rels([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]);
  parts['ppt/theme/theme1.xml'] = THEME;
  slides.forEach((s, i) => { parts['ppt/slides/slide' + (i + 1) + '.xml'] = s; parts['ppt/slides/_rels/slide' + (i + 1) + '.xml.rels'] = rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml']]); });
  return parts;
}

export const PPTX_MIME = CT + 'presentationml.presentation';
export const toPptx = (m: PptxReportModel): Uint8Array => {
  const w = wasmPptxToBytes(m);
  if (w) return w;
  return zipSync(Object.fromEntries(Object.entries(pptxParts(m)).map(([k, v]) => [k, strToU8(v)])), { level: 6, mtime: ZIP_MTIME });
};
