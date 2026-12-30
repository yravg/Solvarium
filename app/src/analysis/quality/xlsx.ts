// Minimal .xlsx writer (inline strings, numbers) on fflate, already an app dependency.
import { zipSync, strToU8 } from 'fflate';
import { downloadFile } from '../../util/download.ts';

const ENT: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const x = (s: any = undefined) => String(s).replace(/[&<>"]/g, (c: any) => ENT[c]);
const col = (n: number) => { let s = ''; for (n++; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
export const sheetName = (s: any = undefined) => String(s).replace(/[[\]:*?/\\]/g, ' ').slice(0, 31) || 'Sheet';

/** sheets: [{ name, rows: [[cell…]…], fills?: { 'row,col': '#rrggbb' }, page?: 'A4' (landscape print setup) }] → Uint8Array of an .xlsx workbook. fills (0-based row and column, the header is row 0) colour a cell: signal colours in a table export. */
export function writeXlsx(sheets: any = undefined): any {
  const names: string[] = [], fillColors: string[] = []; // distinct cell fills, in order of first use (xf k + 1 = fill k)
  const files: Record<string, any> = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_: any = undefined, i: any = undefined) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_: any = undefined, i: any = undefined) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`,
  };
  sheets.forEach((sh: any = undefined, i: any = undefined) => {
    let n = sheetName(sh.name); while (names.includes(n)) n = sheetName(n.slice(0, 28) + ' ' + i);
    names.push(n);
    const sAt = (ri: any = undefined, ci: any = undefined) => { const f = sh.fills && sh.fills[ri + ',' + ci]; if (!f || !/^#[0-9a-fA-F]{6}$/.test(f)) return ''; const k = f.slice(1).toUpperCase(); let j = fillColors.indexOf(k); if (j < 0) { fillColors.push(k); j = fillColors.length - 1; } return ` s="${j + 1}"`; };
    const rows = sh.rows.map((r: any = undefined, ri: any = undefined) => `<row r="${ri + 1}">${r.map((v: any = undefined, ci: any = undefined) => v == null || v === '' ? (sAt(ri, ci) ? `<c r="${col(ci)}${ri + 1}"${sAt(ri, ci)}/>` : '') : typeof v === 'number' && isFinite(v) ? `<c r="${col(ci)}${ri + 1}"${sAt(ri, ci)}><v>${v}</v></c>` : `<c r="${col(ci)}${ri + 1}"${sAt(ri, ci)} t="inlineStr"><is><t>${x(v)}</t></is></c>`).join('')}</row>`).join('');
    files[`xl/worksheets/sheet${i + 1}.xml`] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData>${sh.page === 'A4' ? '<pageSetup paperSize="9" orientation="landscape"/>' : ''}</worksheet>`;
  });
  if (fillColors.length) { // a styles part only when a cell is coloured: a workbook without fills is byte for byte what it was
    files['[Content_Types].xml'] = files['[Content_Types].xml'].replace('</Types>', '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>');
    files['xl/_rels/workbook.xml.rels'] = files['xl/_rels/workbook.xml.rels'].replace('</Relationships>', '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
    files['xl/styles.xml'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="${fillColors.length + 2}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fillColors.map((c: any = undefined) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/><bgColor indexed="64"/></patternFill></fill>`).join('')}</fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${fillColors.length + 1}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${fillColors.map((_: any = undefined, i: any = undefined) => `<xf numFmtId="0" fontId="0" fillId="${i + 2}" borderId="0" xfId="0" applyFill="1"/>`).join('')}</cellXfs></styleSheet>`;
  }
  files['xl/workbook.xml'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n: any = undefined, i: any = undefined) => `<sheet name="${x(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`;
  return zipSync(Object.fromEntries((Object.entries(files) as [string, any][]).map(([k, v]: any = undefined) => [k, strToU8(v)])), { level: 6, mtime: new Date(2000, 0, 1) });
}

/** Browser download helper (no-op outside the DOM). */
export const download = (name: any = undefined, data: any = undefined, mime: any = undefined) => downloadFile(name, data, mime); // util/download.ts (CODE-17): stamped, no-op outside the DOM
export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
